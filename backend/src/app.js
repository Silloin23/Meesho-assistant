import crypto from 'node:crypto';
import express from 'express';
import { getPlan } from './plans.js';

export function verifyHmacSignature(rawBodyBuffer, signatureHeader, secret) {
  if (!signatureHeader || !secret || !rawBodyBuffer) return false;
  const provided = String(signatureHeader).trim().replace(/^sha256=/i, '');
  if (!/^[a-f0-9]{64}$/i.test(provided)) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBodyBuffer)
    .digest('hex');

  const bufA = Buffer.from(provided.toLowerCase(), 'utf8');
  const bufB = Buffer.from(expected.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseAmountPaise(payload) {
  if (payload.amountPaise != null) {
    const n = Number(payload.amountPaise);
    return Number.isFinite(n) ? Math.round(n) : null;
  }
  if (payload.amount != null) {
    const rupees = Number(payload.amount);
    return Number.isFinite(rupees) ? Math.round(rupees * 100) : null;
  }
  return null;
}

export function createApp({ db, config, fetchImpl = fetch }) {
  const app = express();

  // CORS for Chrome Extension / local dev
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Gateway-Signature, X-Gateway-Delivery-Id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Webhook route MUST receive raw body BEFORE express.json()
  app.post('/api/webhooks/youpi', express.raw({ type: '*/*' }), (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''), 'utf8');
    const sigHeader = req.get('X-Gateway-Signature');

    if (!verifyHmacSignature(rawBody, sigHeader, config.webhookSecret)) {
      res.status(401).json({ error: 'Invalid X-Gateway-Signature' });
      return;
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }

    const eventType = String(payload.event || payload.eventType || req.get('X-Gateway-Event') || '').toUpperCase();
    const orderId = String(payload.orderId || payload.data?.orderId || '').trim();
    const deliveryId = String(
      req.get('X-Gateway-Delivery-Id') ||
      payload.deliveryId ||
      crypto.createHash('sha256').update(rawBody).digest('hex')
    );
    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    const nowIso = new Date().toISOString();

    // Deduplicate repeated webhook deliveries
    const existingDelivery = db
      .prepare('SELECT delivery_id, status FROM webhook_events WHERE delivery_id = ?')
      .get(deliveryId);
    if (existingDelivery) {
      res.status(200).json({ ok: true, deduplicated: true, deliveryId });
      return;
    }

    if (!orderId) {
      db.prepare(`
        INSERT INTO webhook_events (delivery_id, event_type, order_id, payload_hash, raw_payload, status, received_at)
        VALUES (?, ?, ?, ?, ?, 'REJECTED_MISSING_ORDER', ?)
      `).run(deliveryId, eventType, '', payloadHash, rawBody.toString('utf8'), nowIso);
      res.status(400).json({ error: 'Missing orderId in webhook payload' });
      return;
    }

    const order = db.prepare('SELECT * FROM orders WHERE order_id = ?').get(orderId);
    if (!order) {
      db.prepare(`
        INSERT INTO webhook_events (delivery_id, event_type, order_id, payload_hash, raw_payload, status, received_at)
        VALUES (?, ?, ?, ?, ?, 'REJECTED_UNKNOWN_ORDER', ?)
      `).run(deliveryId, eventType, orderId, payloadHash, rawBody.toString('utf8'), nowIso);
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Validate amount and currency against stored server-side order
    const incomingPaise = parseAmountPaise(payload.data || payload);
    const incomingCurrency = String(payload.currency || payload.data?.currency || 'INR').toUpperCase();
    if (incomingPaise === null || incomingPaise !== order.amount_paise || incomingCurrency !== order.currency) {
      db.prepare(`
        INSERT INTO webhook_events (delivery_id, event_type, order_id, payload_hash, raw_payload, status, received_at)
        VALUES (?, ?, ?, ?, ?, 'REJECTED_AMOUNT_MISMATCH', ?)
      `).run(deliveryId, eventType, orderId, payloadHash, rawBody.toString('utf8'), nowIso);
      res.status(400).json({ error: 'Tampered amount or currency mismatch' });
      return;
    }

    // Record valid webhook event
    db.prepare(`
      INSERT INTO webhook_events (delivery_id, event_type, order_id, payload_hash, raw_payload, status, received_at)
      VALUES (?, ?, ?, ?, ?, 'PROCESSED', ?)
    `).run(deliveryId, eventType, orderId, payloadHash, rawBody.toString('utf8'), nowIso);

    if (eventType === 'SUCCESS' || eventType === 'OBSERVED_SUCCESS' || eventType === 'RECONCILED') {
      const plan = getPlan(order.plan_id);
      const durationMs = (plan?.durationDays || 30) * 24 * 60 * 60 * 1000;
      const existingLic = db.prepare('SELECT * FROM licenses WHERE user_id = ?').get(order.user_id);
      const baseTime =
        existingLic && existingLic.active && Date.parse(existingLic.expires_at) > Date.now()
          ? Date.parse(existingLic.expires_at)
          : Date.now();
      const expiresAt = new Date(baseTime + durationMs).toISOString();

      db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE order_id = ?').run('SUCCESS', nowIso, orderId);
      db.prepare(`
        INSERT INTO licenses (user_id, active, plan, expires_at, updated_at)
        VALUES (?, 1, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          active = 1,
          plan = excluded.plan,
          expires_at = excluded.expires_at,
          updated_at = excluded.updated_at
      `).run(order.user_id, order.plan_id, expiresAt, nowIso);
    } else if (eventType === 'FAILED' || eventType === 'EXPIRED' || eventType === 'CANCELLED') {
      db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE order_id = ?').run(eventType, nowIso, orderId);
    }

    res.status(200).json({ ok: true, orderId, eventType });
  });

  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'UP', service: 'license-backend' });
  });

  // POST /api/create-payment
  app.post('/api/create-payment', async (req, res) => {
    const { userId, planId, amount, price } = req.body || {};
    if (!userId || !planId) {
      res.status(400).json({ error: 'userId and planId are required' });
      return;
    }

    const plan = getPlan(planId);
    if (!plan) {
      res.status(400).json({ error: `Unknown planId: ${planId}` });
      return;
    }

    // Reject client-supplied tampered prices/amounts
    if (amount !== undefined || price !== undefined) {
      const clientVal = Number(amount ?? price);
      if (!Number.isFinite(clientVal) || Math.round(clientVal * 100) !== plan.amountPaise) {
        res.status(400).json({ error: 'Tampered amount rejected: price is determined strictly by server.' });
        return;
      }
    }

    const orderId = `LIC_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();

    try {
      const headers = {
        'Content-Type': 'application/json',
        'X-Merchant-Id': config.youpiMerchantId,
        'Idempotency-Key': orderId
      };
      if (config.youpiMerchantKey) {
        headers['X-Merchant-Key'] = config.youpiMerchantKey;
      } else if (config.youpiAdminToken) {
        headers['Authorization'] = `Bearer ${config.youpiAdminToken}`;
      }

      const youpiRes = await fetchImpl(`${config.youpiApiUrl}/api/v1/payments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderId,
          amount: plan.amountInr,
          currency: plan.currency,
          method: 'MANUAL_UPI',
          metadata: { extensionUserId: String(userId), planId: plan.id }
        })
      });

      const data = await youpiRes.json().catch(() => ({}));
      if (!youpiRes.ok || !data.checkoutUrl) {
        res.status(502).json({
          error: data.message || data.error || `YouPI-PG returned HTTP ${youpiRes.status}`
        });
        return;
      }

      db.prepare(`
        INSERT INTO orders (order_id, user_id, plan_id, amount_paise, currency, status, youpi_payment_id, checkout_url, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)
      `).run(
        orderId,
        String(userId),
        plan.id,
        plan.amountPaise,
        plan.currency,
        data.paymentId || '',
        data.checkoutUrl,
        nowIso,
        nowIso
      );

      res.status(200).json({
        orderId,
        checkoutUrl: data.checkoutUrl,
        planId: plan.id,
        amount: plan.amountInr
      });
    } catch (err) {
      res.status(502).json({ error: `Failed to reach YouPI-PG: ${err.message}` });
    }
  });

  // GET /api/license-status?userId=...
  app.get('/api/license-status', (req, res) => {
    const userId = String(req.query.userId || '').trim();
    if (!userId) {
      res.status(400).json({ error: 'userId query parameter is required' });
      return;
    }

    const row = db.prepare('SELECT * FROM licenses WHERE user_id = ?').get(userId);
    if (!row || !row.active) {
      res.json({ active: false, plan: 'free', expiresAt: null });
      return;
    }

    const isStillValid = Date.parse(row.expires_at) > Date.now();
    res.json({
      active: isStillValid,
      plan: isStillValid ? row.plan : 'free',
      expiresAt: row.expires_at
    });
  });

  return app;
}
