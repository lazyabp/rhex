import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"

import {
  assertStripeCheckoutSessionMatchesOrder,
  buildStripeCheckoutSessionParams,
  constructStripeWebhookEvent,
} from "../src/lib/payment-gateway-stripe"

test("Stripe Checkout session uses the merchant order, CNY amount and an allowed expiry", () => {
  const nowSeconds = Math.floor(Date.now() / 1000)
  const params = buildStripeCheckoutSessionParams({
    merchantOrderNo: "pay_test_1",
    amountFen: 1234,
    subject: "积分充值",
    returnUrl: "https://example.test/topup/result?merchantOrderNo=pay_test_1",
    timeoutMinutes: 5,
  })

  assert.equal(params.mode, "payment")
  assert.equal(params.client_reference_id, "pay_test_1")
  assert.equal(params.metadata?.merchantOrderNo, "pay_test_1")
  assert.equal(params.line_items?.[0]?.price_data?.currency, "cny")
  assert.equal(params.line_items?.[0]?.price_data?.unit_amount, 1234)
  assert.ok(params.expires_at && params.expires_at >= nowSeconds + 30 * 60 - 1)
  assert.ok(params.expires_at && params.expires_at <= nowSeconds + 30 * 60 + 1)
  assert.match(params.success_url ?? "", /session_id=\{CHECKOUT_SESSION_ID\}/)
  assert.equal(params.cancel_url, "https://example.test/topup/result?merchantOrderNo=pay_test_1")
})

test("Stripe Checkout session validation rejects order or amount mismatches", () => {
  const session = {
    id: "cs_test_1",
    mode: "payment",
    currency: "cny",
    amount_total: 1234,
    metadata: { merchantOrderNo: "pay_test_1" },
    client_reference_id: "pay_test_1",
  }
  const input = {
    session,
    merchantOrderNo: "pay_test_1",
    amountFen: 1234,
    currency: "CNY",
  }

  assert.doesNotThrow(() => assertStripeCheckoutSessionMatchesOrder(input))
  assert.throws(() => assertStripeCheckoutSessionMatchesOrder({
    ...input,
    merchantOrderNo: "pay_test_2",
  }), /不匹配/)
  assert.throws(() => assertStripeCheckoutSessionMatchesOrder({
    ...input,
    amountFen: 1235,
  }), /不匹配/)
})

test("Stripe webhook validation requires a valid signature over the raw body", () => {
  const timestamp = Math.floor(Date.now() / 1000)
  const secret = "whsec_test_secret"
  const rawBody = JSON.stringify({
    id: "evt_test_1",
    object: "event",
    api_version: "2025-03-31.basil",
    created: timestamp,
    data: { object: { id: "cs_test_1", object: "checkout.session" } },
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type: "checkout.session.completed",
  })
  const signature = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")
  const config = {
    secretKey: "sk_test_key",
    webhookSecret: secret,
    secretKeyConfigured: true,
    webhookSecretConfigured: true,
    returnPath: "/topup/result",
    notifyPath: "/api/payments/notify/stripe",
  }

  const event = constructStripeWebhookEvent({
    rawBody,
    signature: `t=${timestamp},v1=${signature}`,
    config,
  })
  assert.equal(event.type, "checkout.session.completed")
  assert.throws(() => constructStripeWebhookEvent({
    rawBody: `${rawBody} `,
    signature: `t=${timestamp},v1=${signature}`,
    config,
  }))
})
