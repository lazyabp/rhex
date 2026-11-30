import { createHash, timingSafeEqual } from "node:crypto"

import { PaymentOrderStatus } from "@prisma/client"

import { parsePositiveCnyAmountFen } from "@/lib/payment-notification-validation"
import type {
  PaymentGatewayCheckoutPresentation,
  ServerPaymentGatewayEpayConfigData,
} from "@/lib/payment-gateway.types"

const EPAY_SUBMIT_URL = "https://pay.gggua.com/submit.php"
const EPAY_API_URL = "https://pay.gggua.com/api.php"

export interface CreateEpayCheckoutPresentationInput {
  channelCode: string
  merchantOrderNo: string
  amountFen: number
  subject: string
  notifyUrl: string
  returnUrl: string
  config: ServerPaymentGatewayEpayConfigData
}

export interface CreateEpayCheckoutPresentationResult {
  presentation: PaymentGatewayCheckoutPresentation
  requestPayload: Record<string, unknown>
  responsePayload: Record<string, unknown>
  providerTradeNo: null
  providerTraceId: null
}

function formatAmountFen(amountFen: number) {
  return (amountFen / 100).toFixed(2)
}

function escapeHtmlAttribute(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("\"", "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("'", "&#39;")
}

export function createEpaySignature(params: Record<string, string>, key: string) {
  const canonical = Object.entries(params)
    .filter(([name, value]) => name !== "sign" && name !== "sign_type" && value !== "")
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([name, value]) => `${name}=${value}`)
    .join("&")

  return createHash("md5").update(`${canonical}${key}`, "utf8").digest("hex")
}

export function verifyEpaySignature(params: Record<string, string>, key: string) {
  const signature = params.sign?.trim().toLowerCase() ?? ""
  if (!key || !/^[a-f0-9]{32}$/.test(signature) || params.sign_type?.toUpperCase() !== "MD5") {
    return false
  }

  const expected = createEpaySignature(params, key)
  return timingSafeEqual(Buffer.from(signature, "ascii"), Buffer.from(expected, "ascii"))
}

export function isEpayConfigRunnable(config: ServerPaymentGatewayEpayConfigData) {
  return /^\d+$/.test(config.merchantId) && Boolean(config.key)
}

export async function createEpayCheckoutPresentation(
  input: CreateEpayCheckoutPresentationInput,
): Promise<CreateEpayCheckoutPresentationResult> {
  const type = input.channelCode === "epay.alipay"
    ? "alipay"
    : input.channelCode === "epay.wxpay"
      ? "wxpay"
      : null
  if (!type) {
    throw new Error("不支持的易支付通道")
  }

  const params: Record<string, string> = {
    pid: input.config.merchantId,
    type,
    out_trade_no: input.merchantOrderNo,
    notify_url: input.notifyUrl,
    return_url: input.returnUrl,
    name: input.subject,
    money: formatAmountFen(input.amountFen),
    sign_type: "MD5",
  }
  params.sign = createEpaySignature(params, input.config.key ?? "")

  const fields = Object.entries(params)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtmlAttribute(name)}" value="${escapeHtmlAttribute(value)}">`)
    .join("")
  const html = `<form action="${EPAY_SUBMIT_URL}" method="post">${fields}</form>`

  return {
    presentation: {
      type: "HTML_FORM",
      html,
    },
    requestPayload: params,
    responsePayload: {
      submitUrl: EPAY_SUBMIT_URL,
    },
    providerTradeNo: null,
    providerTraceId: null,
  }
}

interface EpayOrderResponse {
  code?: unknown
  msg?: unknown
  pid?: unknown
  trade_no?: unknown
  out_trade_no?: unknown
  type?: unknown
  money?: unknown
  status?: unknown
  endtime?: unknown
}

function isEpayOrderResponse(value: unknown): value is EpayOrderResponse {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

export async function queryEpayOrder(input: {
  config: ServerPaymentGatewayEpayConfigData
  merchantOrderNo: string
  expectedAmountFen: number
  channelCode: string
}) {
  const url = new URL(EPAY_API_URL)
  url.searchParams.set("act", "order")
  url.searchParams.set("pid", input.config.merchantId)
  url.searchParams.set("key", input.config.key ?? "")
  url.searchParams.set("out_trade_no", input.merchantOrderNo)

  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    throw new Error(`易支付查单请求失败（HTTP ${response.status}）`)
  }

  const rawResult: unknown = await response.json()
  if (!isEpayOrderResponse(rawResult)) {
    throw new Error("易支付查单返回了无效响应")
  }
  const result = rawResult
  if (result.code !== 1 && result.code !== "1") {
    throw new Error(typeof result.msg === "string" ? result.msg : "易支付查单失败")
  }

  if (
    String(result.pid ?? "") !== input.config.merchantId
    || result.out_trade_no !== input.merchantOrderNo
  ) {
    throw new Error("易支付查单返回的商户或订单号不匹配")
  }

  const expectedType = input.channelCode === "epay.alipay" ? "alipay" : "wxpay"
  if (result.type !== expectedType) {
    throw new Error("易支付查单返回的支付方式不匹配")
  }

  const paid = result.status === 1 || result.status === "1"
  const amountFen = parsePositiveCnyAmountFen(typeof result.money === "string" ? result.money : null)
  if (paid && amountFen !== input.expectedAmountFen) {
    throw new Error("易支付查单金额与订单金额不匹配")
  }

  const paidAt = typeof result.endtime === "string" ? new Date(result.endtime.replace(" ", "T")) : null

  return {
    ok: true,
    orderStatus: paid ? PaymentOrderStatus.PAID : PaymentOrderStatus.WAIT_BUYER_PAY,
    tradeStatus: paid ? "TRADE_SUCCESS" : "WAIT_BUYER_PAY",
    paidAt: paidAt && !Number.isNaN(paidAt.getTime()) ? paidAt : null,
    closedAt: null,
    providerTradeNo: typeof result.trade_no === "string" ? result.trade_no : null,
    providerBuyerId: null,
    providerTraceId: null,
    errorCode: null,
    errorMessage: null,
    responsePayload: { ...result },
  }
}
