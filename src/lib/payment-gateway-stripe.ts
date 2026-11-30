import Stripe from "stripe"
import { PaymentOrderStatus } from "@prisma/client"

import type {
  PaymentGatewayCheckoutPresentation,
  ServerPaymentGatewayStripeConfigData,
} from "@/lib/payment-gateway.types"

export interface CreateStripeCheckoutPresentationInput {
  merchantOrderNo: string
  amountFen: number
  subject: string
  returnUrl: string
  timeoutMinutes: number
  config: ServerPaymentGatewayStripeConfigData
}

export interface CreateStripeCheckoutPresentationResult {
  presentation: PaymentGatewayCheckoutPresentation
  requestPayload: Stripe.Checkout.SessionCreateParams
  responsePayload: Record<string, unknown>
  providerTradeNo: string
  providerTraceId: null
  redirectUrl: string
}

export function isStripeConfigRunnable(config: ServerPaymentGatewayStripeConfigData) {
  return Boolean(config.secretKey && config.webhookSecret)
}

export function constructStripeWebhookEvent(input: {
  rawBody: string
  signature: string
  config: ServerPaymentGatewayStripeConfigData
}) {
  const secretKey = input.config.secretKey
  const webhookSecret = input.config.webhookSecret
  if (!secretKey || !webhookSecret) {
    throw new Error("Stripe 配置不完整，无法验证 Webhook")
  }

  return new Stripe(secretKey).webhooks.constructEvent(
    input.rawBody,
    input.signature,
    webhookSecret,
  )
}

function buildSuccessUrl(returnUrl: string) {
  const url = new URL(returnUrl)
  url.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}")
  return url.toString().replace("%7BCHECKOUT_SESSION_ID%7D", "{CHECKOUT_SESSION_ID}")
}

export function buildStripeCheckoutSessionParams(input: Omit<CreateStripeCheckoutPresentationInput, "config">) {
  const expiresInMinutes = Math.max(30, Math.min(1440, Math.trunc(input.timeoutMinutes)))

  return {
    mode: "payment",
    client_reference_id: input.merchantOrderNo,
    metadata: {
      merchantOrderNo: input.merchantOrderNo,
    },
    payment_intent_data: {
      metadata: {
        merchantOrderNo: input.merchantOrderNo,
      },
    },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "cny",
          unit_amount: input.amountFen,
          product_data: {
            name: input.subject,
          },
        },
      },
    ],
    success_url: buildSuccessUrl(input.returnUrl),
    cancel_url: input.returnUrl,
    expires_at: Math.floor(Date.now() / 1000) + expiresInMinutes * 60,
  } satisfies Stripe.Checkout.SessionCreateParams
}

export async function createStripeCheckoutPresentation(
  input: CreateStripeCheckoutPresentationInput,
): Promise<CreateStripeCheckoutPresentationResult> {
  if (!isStripeConfigRunnable(input.config)) {
    throw new Error("Stripe 密钥或 Webhook 签名密钥未配置")
  }

  const secretKey = input.config.secretKey
  if (!secretKey) {
    throw new Error("Stripe 密钥未配置")
  }
  const requestPayload = buildStripeCheckoutSessionParams(input)
  const session = await new Stripe(secretKey).checkout.sessions.create(requestPayload)
  if (!session.url) {
    throw new Error("Stripe Checkout 未返回支付跳转地址")
  }

  return {
    presentation: {
      type: "REDIRECT",
      redirectUrl: session.url,
    },
    requestPayload,
    responsePayload: {
      id: session.id,
      url: session.url,
      expires_at: session.expires_at,
    },
    providerTradeNo: session.id,
    providerTraceId: null,
    redirectUrl: session.url,
  }
}

export function assertStripeCheckoutSessionMatchesOrder(input: {
  session: Pick<Stripe.Checkout.Session, "id" | "mode" | "currency" | "amount_total" | "metadata" | "client_reference_id">
  merchantOrderNo: string
  amountFen: number
  currency: string
}) {
  const { session } = input
  if (
    session.mode !== "payment"
    || session.metadata?.merchantOrderNo !== input.merchantOrderNo
    || session.client_reference_id !== input.merchantOrderNo
    || session.amount_total !== input.amountFen
    || session.currency?.toUpperCase() !== input.currency.toUpperCase()
  ) {
    throw new Error("Stripe Checkout 返回的订单、金额或币种与本地订单不匹配")
  }
}

export async function queryStripeCheckoutSession(input: {
  config: ServerPaymentGatewayStripeConfigData
  sessionId: string
  merchantOrderNo: string
  amountFen: number
  currency: string
}) {
  if (!isStripeConfigRunnable(input.config)) {
    throw new Error("Stripe 配置不完整，无法查询订单")
  }

  const secretKey = input.config.secretKey
  if (!secretKey) {
    throw new Error("Stripe 密钥未配置")
  }
  const session = await new Stripe(secretKey).checkout.sessions.retrieve(input.sessionId)
  assertStripeCheckoutSessionMatchesOrder({
    session,
    merchantOrderNo: input.merchantOrderNo,
    amountFen: input.amountFen,
    currency: input.currency,
  })

  const isPaid = session.payment_status === "paid"
  const isExpired = session.status === "expired"
  return {
    ok: true as const,
    orderStatus: isPaid
      ? PaymentOrderStatus.PAID
      : isExpired
        ? PaymentOrderStatus.CLOSED
        : PaymentOrderStatus.WAIT_BUYER_PAY,
    tradeStatus: isPaid ? "paid" : isExpired ? "expired" : "unpaid",
    paidAt: null,
    closedAt: isExpired ? new Date(session.expires_at * 1000) : null,
    providerTradeNo: session.id,
    providerBuyerId: null,
    providerTraceId: null,
    errorCode: null,
    errorMessage: null,
    responsePayload: {
      id: session.id,
      status: session.status,
      payment_status: session.payment_status,
      amount_total: session.amount_total,
      currency: session.currency,
      payment_intent: session.payment_intent,
      metadata: session.metadata,
    },
  }
}
