#!/usr/bin/env node
/**
 * Zero-dependency load test for the PaisaLog API (Node >= 22, global fetch).
 *
 * N virtual users run a closed workload for a duration:
 *   GET /summary → GET /transactions → POST /transactions (unique idempotency key)
 * Latency is recorded per phase (connect+TLS excluded — plain HTTP loopback).
 *
 * A correctness check runs at the end: every posted expense is exactly ₹100,
 * so each user's projected balance must equal
 *   openingBalance − 10000p × (successful POSTs). Any drift = lost/double-posted write.
 *
 * Rate limiting is a deliberate prod feature — raise it for the test window only:
 *   THROTTLE_LIMIT=100000 node dist/main.js
 * Then:
 *   node scripts/loadtest.js [--users 20] [--seconds 20] [--base http://localhost:3000]
 */
'use strict';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i].startsWith('--')) args[process.argv[i].slice(2)] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true;
}
const BASE = args.base ?? 'http://localhost:3000';
const USERS = Number(args.users ?? 20);
const SECONDS = Number(args.seconds ?? 20);

const latencies = [];
const errors = new Map();
let postedOk = 0;
let readOk = 0;

function pct(sorted, p) {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0;
}

async function api(path, { method = 'GET', token, body } = {}) {
  const t0 = performance.now();
  const res = await fetch(`${BASE}/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ms = performance.now() - t0;
  latencies.push(ms);
  if (res.status === 429) errors.set('429', (errors.get('429') ?? 0) + 1);
  else if (res.status >= 400) errors.set(String(res.status), (errors.get(res.status) ?? 0) + 1);
  return { res, json: () => res.json().catch(() => ({})) };
}

async function provision(i) {
  const email = `load-${Date.now()}-${i}@paisalog.test`;
  const reg = await api('/auth/register', { method: 'POST', body: { email, password: 'Load@123456', name: `LT ${i}` } });
  if (reg.res.status !== 201) throw new Error(`register failed: ${reg.res.status}`);
  const { accessToken, workspaceId } = await reg.json();
  const acc = await api(`/workspaces/${workspaceId}/accounts`, {
    method: 'POST',
    token: accessToken,
    body: { name: 'LoadCash', openingBalance: '100000' }, // ₹100,000.00 = 10,000,000p
  });
  if (acc.res.status !== 201) throw new Error(`account failed: ${acc.res.status}`);
  const cats = await (await api(`/workspaces/${workspaceId}/categories`, { token: accessToken })).json();
  const expense = cats.find((c) => c.type === 'EXPENSE');
  return { i, accessToken, workspaceId, accountId: (await acc.json()).id, categoryId: expense?.id, posts: 0 };
}

async function vu(u, deadline) {
  let n = 0;
  while (Date.now() < deadline) {
    const ws = `/workspaces/${u.workspaceId}`;
    const s = await api(`${ws}/summary`, { token: u.accessToken });
    const t = await api(`${ws}/transactions?limit=20`, { token: u.accessToken });
    if (s.res.ok && t.res.ok) readOk += 1;
    const p = await api(`${ws}/transactions`, {
      method: 'POST',
      token: u.accessToken,
      body: {
        kind: 'EXPENSE',
        title: `load burst ${++n}`,
        amount: '100.00',
        accountId: u.accountId,
        categoryId: u.categoryId,
        idempotencyKey: `load-${u.i}-${n}`,
      },
    });
    if (p.res.status === 201) {
      postedOk += 1;
      u.posts += 1;
    } else if (!p.res.ok) {
      errors.set(`post:${p.res.status}`, (errors.get(`post:${p.res.status}`) ?? 0) + 1);
    }
  }
}

async function verify(u) {
  const sum = await (await api(`/workspaces/${u.workspaceId}/summary`, { token: u.accessToken })).json();
  const cash = sum.accounts.find((a) => a.name === 'LoadCash');
  const expected = String(10_000_000n - 10_000n * BigInt(u.posts));
  return { user: u.i, posts: u.posts, balance: cash?.currentBalance, expected, ok: cash?.currentBalance === expected };
}

(async () => {
  console.log(`Provisioning ${USERS} users (auth routes throttle to 10/min by design — batches of 8, 62s between)…`);
  const vus = [];
  for (let i = 0; i < USERS; i++) {
    if (i > 0 && i % 8 === 0 && i < USERS) await new Promise((r) => setTimeout(r, 62_000));
    vus.push(await provision(i));
  }

  const start = Date.now();
  console.log(`Running ${SECONDS}s closed workload, ${USERS} concurrent virtual users…`);
  await Promise.all(vus.map((u) => vu(u, start + SECONDS * 1000)));
  const elapsed = (Date.now() - start) / 1000;

  const drift = (await Promise.all(vus.map(verify))).filter((v) => !v.ok);
  const sorted = latencies.sort((a, b) => a - b);
  const total = latencies.length;

  console.log('\n=== RESULT ===');
  console.log(`requests          ${total} (${(total / elapsed).toFixed(0)} req/s over ${elapsed.toFixed(1)}s)`);
  console.log(`reads ok          ${readOk}`);
  console.log(`posts created     ${postedOk}`);
  console.log(`latency p50/p95/p99/max  ${pct(sorted, 50).toFixed(1)} / ${pct(sorted, 95).toFixed(1)} / ${pct(sorted, 99).toFixed(1)} / ${sorted[sorted.length - 1].toFixed(1)} ms`);
  console.log(`errors            ${errors.size ? [...errors].map(([k, v]) => `${k}×${v}`).join(', ') : 'none'}`);
  console.log(`ledger drift      ${drift.length === 0 ? 'NONE — every posted expense reflected exactly once' : JSON.stringify(drift)}`);
  process.exit(drift.length ? 1 : 0);
})().catch((e) => {
  console.error('loadtest failed:', e.message);
  process.exit(1);
});
