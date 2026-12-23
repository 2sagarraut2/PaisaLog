/**
 * Integration test: the full Nest app against the real Postgres (docker compose).
 * Covers the blueprint's non-negotiables: atomic transfers, idempotency, split
 * validation, reversal accounting, and transfer exclusion from totals.
 * Run with: npm run test:integration  (requires `docker compose up -d db`)
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';

jest.setTimeout(60_000);

describe('Financial core (integration)', () => {
  let app: INestApplication;
  let token: string;
  let wsId: string;
  const email = `itest-${Date.now()}@paisalog.test`;
  const password = 'ITest@12345';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email, password, name: 'ITest User' })
      .expect(201);
    token = res.body.accessToken;
    wsId = res.body.workspaceId;
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  async function createAccount(name: string, opening: string) {
    const res = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/accounts`)
      .set(auth())
      .send({ name, openingBalance: opening })
      .expect(201);
    return res.body as { id: string; currentBalance: string };
  }

  it('rejects a transfer where source + destination are the same account', async () => {
    const a = await createAccount('A-same', '1000');
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/transfers`)
      .set(auth())
      .send({ fromAccountId: a.id, toAccountId: a.id, amount: '10' })
      .expect(400);
  });

  it('atomic transfer: both balances move by exactly the amount', async () => {
    const a = await createAccount('A', '50000');
    const b = await createAccount('B', '10000');
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/transfers`)
      .set(auth())
      .send({ fromAccountId: a.id, toAccountId: b.id, amount: '10000.00' })
      .expect(201);
    const accts = await request(app.getHttpServer())
      .get(`/v1/workspaces/${wsId}/accounts`)
      .set(auth())
      .expect(200);
    const a1 = accts.body.find((x: { id: string }) => x.id === a.id);
    const b1 = accts.body.find((x: { id: string }) => x.id === b.id);
    expect(a1.currentBalance).toBe('4000000');
    expect(b1.currentBalance).toBe('2000000');
  });

  it('idempotency key replay does not post twice', async () => {
    const a = await createAccount('Idem-A', '10000');
    const b = await createAccount('Idem-B', '0');
    const body = { fromAccountId: a.id, toAccountId: b.id, amount: '500', idempotencyKey: `itest-${Date.now()}` };
    const r1 = await request(app.getHttpServer()).post(`/v1/workspaces/${wsId}/transfers`).set(auth()).send(body).expect(201);
    const r2 = await request(app.getHttpServer()).post(`/v1/workspaces/${wsId}/transfers`).set(auth()).send(body).expect(201);
    expect(r2.body.id).toBe(r1.body.id);
    const accts = await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/accounts`).set(auth());
    expect(accts.body.find((x: { id: string }) => x.id === b.id).currentBalance).toBe('50000');
  });

  it('splits must sum to the total; reversals restore balances exactly', async () => {
    const a = await createAccount('Split-A', '100000');
    const cats = await request(app.getHttpServer())
      .get(`/v1/workspaces/${wsId}/categories?type=EXPENSE`)
      .set(auth())
      .expect(200);
    const c1 = cats.body[0].id;
    const c2 = cats.body[1].id;

    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/transactions`)
      .set(auth())
      .send({ kind: 'EXPENSE', title: 'bad', amount: '100', accountId: a.id, splits: [{ categoryId: c1, amount: '60' }] })
      .expect(400);

    const ok = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/transactions`)
      .set(auth())
      .send({
        kind: 'EXPENSE', title: 'split ok', amount: '2500', accountId: a.id,
        splits: [{ categoryId: c1, amount: '1800' }, { categoryId: c2, amount: '500' }, { categoryId: c1, amount: '200' }],
      })
      .expect(201);
    expect(ok.body.splits).toHaveLength(3);

    const before = (await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/accounts`).set(auth()))
      .body.find((x: { id: string }) => x.id === a.id).currentBalance;

    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/transactions/${ok.body.id}/reverse`)
      .set(auth())
      .expect(201);

    const after = (await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/accounts`).set(auth()))
      .body.find((x: { id: string }) => x.id === a.id).currentBalance;
    // Reversal adds back exactly the reversed amount (2500.00 = 250000 paise).
    expect(BigInt(after) - BigInt(before)).toBe(250000n);
  });

  it('monthly summary keeps transfers out of income/expense totals', async () => {
    const sum = await request(app.getHttpServer())
      .get(`/v1/workspaces/${wsId}/summary`)
      .set(auth())
      .expect(200);
    // Only the 2500 expense + 45.50-less reversals exist in this fresh workspace;
    // transfers (10000 + 500 + 500) must NOT appear in monthExpensePaise.
    const expense = BigInt(sum.body.monthExpensePaise);
    expect(expense % 100n).toBe(0n);
    expect(expense).toBeLessThan(1050000n); // < ₹10,500 => the ₹10,000 transfer was excluded
  });
});
