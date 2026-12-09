import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

// The Vercel entry caches its environment on first use, so set the job secret before importing it.
const secret = 'serverless-test-secret-0123456789abcdef';
process.env.CRON_SECRET = secret;
const { default: handler, JOBS_RUN_PATH, stripPublicPrefix } = await import('../../dist/serverless.js');

async function withHandler(check) {
  const server = createServer((req, res) => void handler(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await check(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('Vercel entry serves the Nest routes without listening itself', async () => {
  await withHandler(async (url) => {
    assert.equal((await fetch(`${url}/health/live`)).status, 200);
    const ready = await fetch(`${url}/health/ready`);
    assert.equal(ready.status, 200);
    assert.equal((await fetch(`${url}/v1/no-such-route`)).status, 404);
  });
});

test('public /api prefix is removed; internal binding paths pass unchanged', async () => {
  assert.equal(stripPublicPrefix('/api/v1/exams?x=1'), '/v1/exams?x=1');
  assert.equal(stripPublicPrefix('/api'), '/');
  assert.equal(stripPublicPrefix('/api?x=1'), '/?x=1');
  assert.equal(stripPublicPrefix('/v1/exams'), '/v1/exams');
  assert.equal(stripPublicPrefix('/apiary'), '/apiary');
  await withHandler(async (url) => {
    assert.equal((await fetch(`${url}/api/health/live`)).status, 200);
    assert.equal((await fetch(`${url}/api${JOBS_RUN_PATH}`)).status, 401);
  });
});

test('job-run endpoint rejects missing or wrong secrets and other methods', async () => {
  await withHandler(async (url) => {
    assert.equal((await fetch(`${url}${JOBS_RUN_PATH}`)).status, 401);
    const wrong = await fetch(`${url}${JOBS_RUN_PATH}`, { headers: { authorization: 'Bearer wrong-secret' } });
    assert.equal(wrong.status, 401);
    assert.ok(!(await wrong.text()).includes(secret));
    const put = await fetch(`${url}${JOBS_RUN_PATH}`, { method: 'PUT', headers: { authorization: `Bearer ${secret}` } });
    assert.equal(put.status, 405);
  });
});

test('job-run endpoint runs one bounded pass with the right secret (GET for Vercel Cron, POST for pg_cron)', async () => {
  await withHandler(async (url) => {
    for (const method of ['GET', 'POST']) {
      const response = await fetch(`${url}${JOBS_RUN_PATH}`, { method, headers: { authorization: `Bearer ${secret}` } });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.status, 'ok');
      assert.equal(typeof body.ran, 'number');
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
  });
});
