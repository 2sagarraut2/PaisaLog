/**
 * Phase 3 integration: budgets with threshold notifications, recurring posting
 * (double-run protected), savings goals, and budgets RBAC.
 * Run with: npm run test:integration (requires docker compose db up)
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

jest.setTimeout(90_000);

describe('Budgets / recurring / goals (integration)', () => {
  let app: INestApplication;
  let token: string;
  let wsId: string;
  let accountId: string;
  const email = `p3-${Date.now()}@paisalog.test`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email, password: 'P3Test@12345', name: 'P3 User' })
      .expect(201);
    token = res.body.accessToken;
    wsId = res.body.workspaceId;

    const acc = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/accounts`)
      .set(auth())
      .send({ name: 'P3 Account', openingBalance: '1000000' })
      .expect(201);
    accountId = acc.body.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('fires a deduplicated notification when a budget threshold is crossed', async () => {
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/budgets`)
      .set(auth())
      .send({ name: 'Food budget', amount: '1000', thresholdPcts: [50] })
      .expect(201);

    // 60% of the budget spent -> crosses the 50% threshold.
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/transactions`)
      .set(auth())
      .send({ kind: 'EXPENSE', title: 'Groceries', amount: '600', accountId })
      .expect(201);

    const s1 = await request(app.getHttpServer())
      .get(`/v1/workspaces/${wsId}/budgets/status`)
      .set(auth())
      .expect(200);
    const food = s1.body.find((b: { name: string }) => b.name === 'Food budget');
    expect(food.pct).toBe(60);
    expect(food.remainingPaise).toBe('40000');

    // status called twice more -> exactly ONE threshold alert exists.
    await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/budgets/status`).set(auth());
    const notifs = await request(app.getHttpServer()).get('/v1/notifications').set(auth()).expect(200);
    const alerts = notifs.body.filter((n: { kind: string }) => n.kind === 'budget.threshold');
    expect(alerts).toHaveLength(1);
  });

  it('posts a due recurring rule exactly once, even if run is called twice', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/recurring`)
      .set(auth())
      .send({ kind: 'EXPENSE', title: 'Rent', amount: '15000', accountId, frequency: 'MONTHLY', nextRunAt: past })
      .expect(201);

    const run1 = await request(app.getHttpServer()).post(`/v1/workspaces/${wsId}/recurring/run`).set(auth()).expect(201);
    const run2 = await request(app.getHttpServer()).post(`/v1/workspaces/${wsId}/recurring/run`).set(auth()).expect(201);
    expect(run1.body.postedCount).toBe(1);
    expect(run2.body.postedCount).toBe(0); // idempotent: the (rule, date) pair was consumed

    const txs = await request(app.getHttpServer())
      .get(`/v1/workspaces/${wsId}/transactions?kind=EXPENSE&limit=50`)
      .set(auth())
      .expect(200);
    const rents = txs.body.items.filter((t: { title: string }) => t.title === 'Rent');
    expect(rents).toHaveLength(1);

    // rule rolled forward to next month, still active
    const rules = await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/recurring`).set(auth());
    const rent = rules.body.find((r: { title: string }) => r.title === 'Rent');
    expect(new Date(rent.nextRunAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('goal totals sum contributions exactly (BigInt)', async () => {
    const g = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/goals`)
      .set(auth())
      .send({ name: 'Emergency fund', target: '200000' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/goals/${g.body.id}/contribute`)
      .set(auth())
      .send({ amount: '50000.50' })
      .expect(201);
    const list = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/goals/${g.body.id}/contribute`)
      .set(auth())
      .send({ amount: '0.50' })
      .expect(201);

    const goal = list.body.find((x: { name: string }) => x.name === 'Emergency fund');
    expect(goal.savedPaise).toBe('5000100'); // 50000.50 + 0.50 exactly
    expect(goal.pct).toBe(25);
  });

  it('members can view budgets but not manage them (server-side RBAC)', async () => {
    // Second user, joined as Member via invitation.
    const memEmail = `p3m-${Date.now()}@paisalog.test`;
    const inv = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/members/invite`)
      .set(auth())
      .send({ email: memEmail })
      .expect(201);
    const reg = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email: memEmail, password: 'P3Member@123', name: 'P3 Member' })
      .expect(201);
    const mAuth = { Authorization: `Bearer ${reg.body.accessToken}` };
    await request(app.getHttpServer()).post('/v1/invitations/accept').set(mAuth).send({ token: inv.body.token }).expect(201);

    // budgets:view is part of the default Member permission set -> readable.
    await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/budgets/status`).set(mAuth).expect(200);
    // budgets:manage is not -> create blocked.
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/budgets`)
      .set(mAuth)
      .send({ name: 'Not allowed', amount: '100' })
      .expect(403);
  });
});
