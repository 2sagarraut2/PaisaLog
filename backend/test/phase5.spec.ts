/**
 * Phase 5 integration: deterministic NL parser (confirmation-gated, read-only),
 * receipt stub, and credit-card statement math.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

jest.setTimeout(90_000);

describe('AI parse + credit cards (integration)', () => {
  let app: INestApplication;
  let token: string;
  let wsId: string;
  const email = `p5-${Date.now()}@paisalog.test`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email, password: 'P5Test@12345', name: 'P5' })
      .expect(201);
    token = res.body.accessToken;
    wsId = res.body.workspaceId;
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const parse = async (text: string) =>
    (await request(app.getHttpServer()).post(`/v1/workspaces/${wsId}/ai/parse`).set(auth()).send({ text }).expect(201)).body;

  it('parses amount, direction and relative date exactly', async () => {
    const p = await parse('spent 2450.50 on groceries yesterday');
    expect(p.kind).toBe('EXPENSE');
    expect(p.amountPaise).toBe('245050');
    const yest = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    expect(p.occurredAt.startsWith(yest)).toBe(true);
  });

  it('detects income keywords and never writes to the ledger', async () => {
    const p = await parse('received salary 95000 today');
    expect(p.kind).toBe('INCOME');
    expect(p.amountPaise).toBe('9500000');

    const txs = await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/transactions`).set(auth()).expect(200);
    expect(txs.body.total).toBe(0); // parse is proposal-only
  });

  it('does not mistake date digits for amounts, flags missing amounts', async () => {
    const p1 = await parse('paid the wifi bill 3 days ago');
    expect(p1.amountPaise).not.toBe('300');
    const p2 = await parse('bought coffee');
    expect(p2.amountPaise).toBeNull();
    expect(p2.needs.amount).toBe(true);
  });

  it('rejects an empty parse with 400', async () => {
    await request(app.getHttpServer()).post(`/v1/workspaces/${wsId}/ai/parse`).set(auth()).send({ text: '' }).expect(400);
  });

  it('receipt intake returns 501 until an OCR provider is configured', async () => {
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/ai/receipt`)
      .set(auth())
      .send({ imageBase64: 'AAAA' })
      .expect(501);
  });

  it('credit card: owed, utilisation, cycle spend and 5% min due are exact', async () => {
    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/accounts`)
      .set(auth())
      .send({ name: 'Bad CC', type: 'CREDIT_CARD', creditLimit: '100000', billDay: 33 })
      .expect(400);

    const cc = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/accounts`)
      .set(auth())
      .send({ name: 'iCert', type: 'CREDIT_CARD', creditLimit: '100000', billDay: 5, dueDay: 20 })
      .expect(201);

    const acc = (await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/accounts`).set(auth()))
      .body.find((a: { id: string }) => a.id === cc.body.id);
    expect(acc.credit).not.toBeNull();
    expect(acc.credit.utilizationPct).toBe(0);
    expect(acc.credit.owedPaise).toBe('0');

    const accRes = await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/accounts`)
      .set(auth())
      .send({ name: 'Cash for payoff', openingBalance: '500000' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/v1/workspaces/${wsId}/transactions`)
      .set(auth())
      .send({ kind: 'EXPENSE', title: 'Laptop', amount: '30000.10', accountId: cc.body.id })
      .expect(201);

    const after = (await request(app.getHttpServer()).get(`/v1/workspaces/${wsId}/accounts`).set(auth()))
      .body.find((a: { id: string }) => a.id === cc.body.id);
    expect(after.currentBalance).toBe('-3000010');
    expect(after.credit.owedPaise).toBe('3000010');
    expect(after.credit.utilizationPct).toBe(30); // 30.0001% floored
    expect(after.credit.cycleSpendPaise).toBe('3000010');
    expect(after.credit.minDuePaise).toBe('150001'); // 5% rounded up
    expect(accRes.body.id).toBeTruthy();
  });
});
