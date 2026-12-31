import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase } from '../src/db.js';
import { createApp } from '../src/app.js';

function sign(bodyStr, secret) {
  const sig = crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');
  return `sha256=${sig}`;
}

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lic-test-'));
  const db = initDatabase(path.join(tmpDir, 'test.sqlite'));
  const secret = 'test_webhook_secret_64_chars_long_1234567890abcdef';
  const app = createApp({
    db,
    config: {
      youpiApiUrl: 'http://localhost:6100',
      youpiMerchantId: '00000000-0000-0000-0000-000000000001',
      youpiAdminToken: 'test-admin-token',
      webhookSecret: secret
    },
    fetchImpl: async (_url, opts) => {
      const parsed = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          paymentId: 'pay_mock_123',
          orderId: parsed.orderId,
          checkoutUrl: `http://localhost:7000/checkout/pay_mock_123`
        })
      };
    }
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  return { server, baseUrl: `http://127.0.0.1:${port}`, secret, db };
}

test('License Backend security, webhook HMAC, deduplication, and license activation', async () => {
  const { server, baseUrl, secret } = await startTestServer();
  try {
    // 1. Reject tampered client amount
    const tamperedRes = await fetch(`${baseUrl}/api/create-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user_1', planId: 'pro_monthly', amount: '1.00' })
    });
    assert.equal(tamperedRes.status, 400);

    // 2. Create valid payment order (server-side price)
    const createRes = await fetch(`${baseUrl}/api/create-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user_1', planId: 'pro_monthly' })
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.ok(created.orderId);
    assert.equal(created.amount, '199.00');
    assert.ok(created.checkoutUrl.includes('http://localhost:7000/checkout/'));

    // 3. Reject invalid X-Gateway-Signature
    const badSigBody = JSON.stringify({ event: 'SUCCESS', orderId: created.orderId, amount: '199.00', currency: 'INR' });
    const badSigRes = await fetch(`${baseUrl}/api/webhooks/youpi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Gateway-Signature': 'sha256=' + '0'.repeat(64) },
      body: badSigBody
    });
    assert.equal(badSigRes.status, 401);

    // 4. Reject tampered amount in webhook even if signed
    const tamperedHookBody = JSON.stringify({ event: 'SUCCESS', orderId: created.orderId, amount: '1.00', currency: 'INR' });
    const tamperedHookRes = await fetch(`${baseUrl}/api/webhooks/youpi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': sign(tamperedHookBody, secret),
        'X-Gateway-Delivery-Id': 'del_tamper_1'
      },
      body: tamperedHookBody
    });
    assert.equal(tamperedHookRes.status, 400);

    // 5. Valid signed SUCCESS webhook activates license
    const validBody = JSON.stringify({ event: 'SUCCESS', orderId: created.orderId, amount: '199.00', currency: 'INR' });
    const validSig = sign(validBody, secret);
    const okRes = await fetch(`${baseUrl}/api/webhooks/youpi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': validSig,
        'X-Gateway-Delivery-Id': 'del_ok_1'
      },
      body: validBody
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);

    // 6. Deduplicate repeated delivery
    const dupRes = await fetch(`${baseUrl}/api/webhooks/youpi`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': validSig,
        'X-Gateway-Delivery-Id': 'del_ok_1'
      },
      body: validBody
    });
    assert.equal(dupRes.status, 200);
    const dupJson = await dupRes.json();
    assert.equal(dupJson.deduplicated, true);

    // 7. License status is now active
    const licRes = await fetch(`${baseUrl}/api/license-status?userId=user_1`);
    assert.equal(licRes.status, 200);
    const lic = await licRes.json();
    assert.equal(lic.active, true);
    assert.equal(lic.plan, 'pro_monthly');
    assert.ok(Date.parse(lic.expiresAt) > Date.now());
  } finally {
    server.close();
  }
});
