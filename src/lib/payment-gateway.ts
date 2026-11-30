import { randomUUID } from "node:crypto"

import { PaymentAttemptStatus, PaymentFulfillmentStatus, PaymentOrderStatus, Prisma } from "@prisma/client"

import { prisma } from "@/db/client"
import { ensureAdminActorPermission } from "@/lib/admin-scope-permissions"
import { apiError } from "@/lib/api-route"
import {
  createAlipayCheckoutPresentation,
  isAlipayConfigRunnable,
  queryAlipayTradeStatus,
  readAlipayNotifyTradeStatus,
  readAlipayNotifyTradeTime,
  toAlipayResultError,
  verifyAlipayNotifySignature,
} from "@/lib/payment-gateway-alipay"
import {
  createEpayCheckoutPresentation,
  isEpayConfigRunnable,
  queryEpayOrder,
  verifyEpaySignature,
} from "@/lib/payment-gateway-epay"
import {
  assertStripeCheckoutSessionMatchesOrder,
  constructStripeWebhookEvent,
  createStripeCheckoutPresentation,
  isStripeConfigRunnable,
  queryStripeCheckoutSession,
} from "@/lib/payment-gateway-stripe"
import {
  buildCryptoPaymentUri,
  calculateCryptoBaseAmountUnits,
  formatCryptoAmountUnits,
  parseCryptoPaymentChannel,
  toCryptoAtomicAmount,
  type CryptoAsset,
} from "@/lib/payment-gateway-crypto"
import { getPaymentGatewayConfig, getServerPaymentGatewayConfig } from "@/lib/payment-gateway-config"
import { PaymentCallbackUrlError, resolvePaymentCallbackUrl } from "@/lib/payment-callback-origin"
import { getPaymentOrderTransitionSourceStatuses } from "@/lib/payment-order-transition"
import { matchesConfiguredPaymentIdentity, parsePositiveCnyAmountFen, validatePaidNotificationAmount } from "@/lib/payment-notification-validation"
import { maybeEnqueuePaymentGatewayOrderSuccessEmail, type PaymentGatewayOrderSuccessEmailSnapshot } from "@/lib/payment-gateway-email-notifications"
import {
  createAddonPaymentCheckout,
  getAddonPaymentProviderDefaultPaths,
  handleAddonPaymentNotification,
  isAddonPaymentProviderRunnable,
  queryAddonPaymentOrder,
} from "@/lib/payment-gateway-provider-adapters"
import {
  findPaymentGatewayChannelDefinition,
  listPaymentGatewayChannelDefinitions,
  listPaymentGatewayProviderAdminEntries,
} from "@/lib/payment-gateway-registry"
import { toPrismaJsonValue } from "@/lib/shared/prisma-json"
import { executeAddonActionHook } from "@/addons-host/runtime/hooks"
import { POINT_LOG_EVENT_TYPES } from "@/lib/point-log-events"
import { applyPointDelta } from "@/lib/point-center"
import type {
  PaymentGatewayAdminData,
  PaymentGatewayCheckoutPresentation,
  PaymentGatewayCheckoutResult,
  PaymentGatewayCheckoutMethodOption,
  PaymentGatewayClientType,
  PaymentGatewayRouteRule,
  ServerPaymentGatewayConfigData,
  PaymentCryptoNetworkCode,
} from "@/lib/payment-gateway.types"
import { getSiteSettings } from "@/lib/site-settings"
import { revalidateUserSurfaceCache } from "@/lib/user-surface"
import { requireSiteAdminActor } from "@/lib/moderator-permissions"

const PAYMENT_GATEWAY_ADMIN_RECENT_ORDERS_PAGE_SIZE = 12
const CRYPTO_PAYMENT_UNIQUE_AMOUNT_SLOTS = BigInt(1000)

export interface CryptoPaymentTransfer {
  networkCode: PaymentCryptoNetworkCode
  asset: CryptoAsset
  transferId: string
  transactionHash: string
  receiveAddress: string
  amountAtomic: string
  blockTime: Date
  payload: unknown
}

async function ensureCanManagePaymentGatewayAdmin() {
  await ensureAdminActorPermission(
    await requireSiteAdminActor(),
    "admin.apps.manage",
    "无权限访问支付网关后台",
  )
}

function formatUserDisplayName(user: { username: string; nickname: string | null } | null) {
  if (!user) {
    return "匿名 / 系统"
  }

  return user.nickname ?? user.username
}

function buildRouteWeight(route: PaymentGatewayRouteRule, scene: string, clientType: PaymentGatewayClientType) {
  let score = 0

  if (route.scene === scene) {
    score += 100
  } else if (route.scene === "*") {
    score += 10
  } else {
    return -1
  }

  if (route.clientType === clientType) {
    score += 20
  } else if (route.clientType === "ANY") {
    score += 1
  } else {
    return -1
  }

  return score
}

function buildRouteSceneWeight(route: PaymentGatewayRouteRule, scene: string) {
  if (route.scene === scene) {
    return 100
  }

  if (route.scene === "*") {
    return 10
  }

  return -1
}

async function isProviderRunnable(config: ServerPaymentGatewayConfigData, providerCode: string) {
  if (providerCode === "alipay") {
    return isAlipayConfigRunnable(config.alipay)
  }
  if (providerCode === "epay") {
    return isEpayConfigRunnable(config.epay)
  }
  if (providerCode === "stripe") {
    return isStripeConfigRunnable(config.stripe)
  }
  if (providerCode === "crypto") {
    return config.crypto.networks.some((network) => (
      network.enabled
      && network.receiveAddress
      && network.rpcUrl
      && (Number(config.crypto.usdtCnyRate) > 0 || Number(config.crypto.usdcCnyRate) > 0)
    ))
  }

  try {
    return await isAddonPaymentProviderRunnable(providerCode)
  } catch {
    return false
  }
}

function getCryptoChannelConfig(config: ServerPaymentGatewayConfigData, channelCode: string) {
  const parsed = parseCryptoPaymentChannel(channelCode)
  if (!parsed) {
    return null
  }
  const networkConfig = config.crypto.networks.find((item) => item.networkCode === parsed.network.networkCode)
  const rateCny = parsed.token.asset === "USDT"
    ? config.crypto.usdtCnyRate
    : config.crypto.usdcCnyRate

  if (
    !networkConfig?.enabled
    || !networkConfig.receiveAddress
    || !networkConfig.rpcUrl
    || !Number.isFinite(Number(rateCny))
    || Number(rateCny) <= 0
  ) {
    return null
  }

  return {
    ...parsed,
    networkConfig,
    rateCny,
  }
}

async function listCheckoutMethodOptionsForScene(config: ServerPaymentGatewayConfigData, scene: string): Promise<PaymentGatewayCheckoutMethodOption[]> {
  const enabledChannels = new Set(
    config.channels
      .filter((item) => item.enabled)
      .map((item) => item.channelCode),
  )
  const [channelDefinitions, runnableProviderMap] = await Promise.all([
    listPaymentGatewayChannelDefinitions(),
    (async () => {
      const uniqueProviderCodes = [...new Set(config.routes.map((item) => item.providerCode))]
      const entries = await Promise.all(uniqueProviderCodes.map(async (providerCode) => ([
        providerCode,
        await isProviderRunnable(config, providerCode),
      ] as const)))

      return new Map(entries)
    })(),
  ])
  const definitionMap = new Map(channelDefinitions.map((item) => [item.channelCode, item]))
  const methodMap = new Map<string, PaymentGatewayCheckoutMethodOption & { sceneWeight: number; priority: number }>()

  for (const route of config.routes) {
    const sceneWeight = buildRouteSceneWeight(route, scene)
    if (
      !route.enabled
      || sceneWeight < 0
      || !enabledChannels.has(route.channelCode)
      || !runnableProviderMap.get(route.providerCode)
      || (route.providerCode === "crypto" && !getCryptoChannelConfig(config, route.channelCode))
    ) {
      continue
    }

    const definition = definitionMap.get(route.channelCode)
    if (!definition) {
      continue
    }

    const concreteClientTypes = route.clientType === "ANY"
      ? definition.clientTypes.filter((item) => item !== "ANY")
      : (definition.clientTypes.includes(route.clientType) ? [route.clientType] : [])

    for (const checkoutClientType of concreteClientTypes) {
      const key = `${definition.channelCode}:${checkoutClientType}`
      const current = methodMap.get(key)
      const next = {
        id: key,
        providerCode: definition.providerCode,
        channelCode: definition.channelCode,
        label: definition.label,
        description: route.description.trim() || definition.description,
        presentationType: definition.presentationType,
        checkoutClientType,
        sceneWeight,
        priority: route.priority,
      }

      if (!current || next.sceneWeight > current.sceneWeight || (next.sceneWeight === current.sceneWeight && next.priority < current.priority)) {
        methodMap.set(key, next)
      }
    }
  }

  return [...methodMap.values()]
    .sort((left, right) => {
      if (right.sceneWeight !== left.sceneWeight) {
        return right.sceneWeight - left.sceneWeight
      }
      if (left.priority !== right.priority) {
        return left.priority - right.priority
      }
      return left.label.localeCompare(right.label, "zh-CN")
    })
    .map((item) => ({
      id: item.id,
      providerCode: item.providerCode,
      channelCode: item.channelCode,
      label: item.label,
      description: item.description,
      presentationType: item.presentationType,
      checkoutClientType: item.checkoutClientType,
    }))
}

async function resolveProviderDefaultPaths(config: ServerPaymentGatewayConfigData, providerCode: string) {
  if (providerCode === "alipay") {
    return {
      notifyPath: config.alipay.notifyPath,
      returnPath: config.alipay.returnPath,
    }
  }
  if (providerCode === "epay") {
    return {
      notifyPath: config.epay.notifyPath,
      returnPath: config.epay.returnPath,
    }
  }
  if (providerCode === "stripe") {
    return {
      notifyPath: config.stripe.notifyPath,
      returnPath: config.stripe.returnPath,
    }
    if (providerCode === "crypto") {
      return {
        notifyPath: null,
        returnPath: config.defaultReturnPath,
      }
    }
  }

  return getAddonPaymentProviderDefaultPaths(providerCode)
}

function resolvePaymentRoute(
  config: ServerPaymentGatewayConfigData,
  scene: string,
  clientType: PaymentGatewayClientType,
  preferredChannelCode?: string | null,
) {
  const enabledChannels = new Set(
    config.channels
      .filter((item) => item.enabled)
      .map((item) => item.channelCode),
  )

  const candidates = config.routes
    .filter((route) => route.enabled)
    .filter((route) => enabledChannels.has(route.channelCode))
    .filter((route) => !preferredChannelCode || route.channelCode === preferredChannelCode)
    .map((route) => ({
      route,
      weight: buildRouteWeight(route, scene, clientType),
    }))
    .filter((item) => item.weight >= 0)
    .sort((a, b) => {
      if (b.weight !== a.weight) {
        return b.weight - a.weight
      }

      if (a.route.priority !== b.route.priority) {
        return a.route.priority - b.route.priority
      }

      return a.route.id.localeCompare(b.route.id)
    })

  return candidates[0]?.route ?? null
}

async function createCryptoPaymentCheckoutPresentation(input: {
  orderId: string
  channelCode: string
  merchantOrderNo: string
  amountFen: number
  expiresAt: Date
  config: ServerPaymentGatewayConfigData
}) {
  const channelConfig = getCryptoChannelConfig(input.config, input.channelCode)
  if (!channelConfig) {
    throw new Error("稳定币收款地址、RPC 地址或固定汇率未配置")
  }

  const { network, token, networkConfig, rateCny } = channelConfig
  const receiveAddress = network.kind === "EVM"
    ? networkConfig.receiveAddress.toLowerCase()
    : networkConfig.receiveAddress
  const baseUnits = calculateCryptoBaseAmountUnits(input.amountFen, rateCny)
  const quote = await prisma.$transaction(async (tx) => {
    const quoteLockKey = `${network.networkCode}:${token.asset}:${receiveAddress}`
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${quoteLockKey}))`
    const existingInvoices = await tx.cryptoPaymentInvoice.findMany({
      where: {
        network: network.networkCode,
        asset: token.asset,
        receiveAddress,
        expiresAt: { gt: new Date() },
        paymentOrder: {
          status: { in: [PaymentOrderStatus.PENDING, PaymentOrderStatus.WAIT_BUYER_PAY] },
        },
      },
      select: { amountAtomic: true },
    })
    const usedAmountUnits = new Set(
      existingInvoices.map((invoice) => BigInt(invoice.amountAtomic) / (BigInt(10) ** BigInt(token.decimals - 6))),
    )

    let amountUnits: bigint | null = null
    for (let suffix = BigInt(1); suffix <= CRYPTO_PAYMENT_UNIQUE_AMOUNT_SLOTS; suffix += BigInt(1)) {
      const candidate = baseUnits + suffix
      if (!usedAmountUnits.has(candidate)) {
        amountUnits = candidate
        break
      }
    }
    if (amountUnits === null) {
      throw new Error("当前相同金额的待支付订单过多，请稍后重试")
    }

    const amountAtomic = toCryptoAtomicAmount(amountUnits, token.decimals)
    const amountDisplay = formatCryptoAmountUnits(amountUnits)
    await tx.cryptoPaymentInvoice.create({
      data: {
        paymentOrderId: input.orderId,
        network: network.networkCode,
        asset: token.asset,
        receiveAddress,
        tokenAddress: token.contractAddress,
        amountAtomic: amountAtomic.toString(),
        amountDisplay,
        rateCny,
        expiresAt: input.expiresAt,
      },
    })
    return { amountAtomic, amountDisplay }
  })
  const { amountAtomic, amountDisplay } = quote
  const transferUri = buildCryptoPaymentUri({
    network,
    token,
    receiveAddress: networkConfig.receiveAddress,
    amount: amountDisplay,
    amountAtomic: amountAtomic.toString(),
  })

  const presentation: PaymentGatewayCheckoutPresentation = {
    type: "QR_CODE" as const,
    qrCode: transferUri,
    cryptoPayment: {
      networkCode: network.networkCode,
      asset: token.asset,
      tokenAddress: token.contractAddress,
      receiveAddress: networkConfig.receiveAddress,
      amount: amountDisplay,
      expiresAt: input.expiresAt.toISOString(),
    },
  }

  return {
    presentation,
    requestPayload: {
      merchantOrderNo: input.merchantOrderNo,
      network: network.networkCode,
      asset: token.asset,
      tokenAddress: token.contractAddress,
      receiveAddress: networkConfig.receiveAddress,
      amountAtomic: amountAtomic.toString(),
      rateCny,
    },
    responsePayload: {
      amount: amountDisplay,
      network: network.networkCode,
      asset: token.asset,
    },
    providerTradeNo: null,
    providerTraceId: null,
  }
}

function createMerchantOrderNo() {
  return `pay_${Date.now()}_${randomUUID().replaceAll("-", "").slice(0, 20)}`
}

function toJsonValue(value: unknown): Prisma.InputJsonValue | undefined {
  return toPrismaJsonValue(value)
}

function mapTradeStatusToOrderStatus(tradeStatus: string): PaymentOrderStatus | null {
  switch (tradeStatus) {
    case "WAIT_BUYER_PAY":
      return PaymentOrderStatus.WAIT_BUYER_PAY
    case "TRADE_SUCCESS":
    case "TRADE_FINISHED":
      return PaymentOrderStatus.PAID
    case "TRADE_CLOSED":
      // A generic closed callback is not a refund ledger. In particular it
      // must never turn an already-fulfilled top-up into REFUNDED.
      return PaymentOrderStatus.CLOSED
    default:
      return null
  }
}

async function advancePaymentOrderStatus(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string
    requestedStatus: PaymentOrderStatus
    data: Omit<Prisma.PaymentOrderUpdateManyMutationInput, "status">
  },
) {
  const sourceStatuses = getPaymentOrderTransitionSourceStatuses(input.requestedStatus)
  if (sourceStatuses.length === 0) {
    return false
  }

  const result = await tx.paymentOrder.updateMany({
    where: {
      id: input.orderId,
      status: {
        in: [...sourceStatuses] as PaymentOrderStatus[],
      },
    },
    data: {
      ...input.data,
      status: input.requestedStatus,
    },
  })

  return result.count === 1
}

function resolvePaymentAbsoluteUrl(target: string) {
  // Do not use toAbsoluteSiteUrl here: its development fallback trusts request
  // Host headers, which must never determine a payment provider callback URL.
  const configuredOrigin = process.env.SITE_URL?.trim() || process.env.APP_URL?.trim() || null

  try {
    return resolvePaymentCallbackUrl(target, configuredOrigin)
  } catch (error) {
    if (error instanceof PaymentCallbackUrlError) {
      if (error.code === "MISSING_CANONICAL_ORIGIN" || error.code === "INVALID_CANONICAL_ORIGIN") {
        apiError(500, "Payment gateway requires SITE_URL or APP_URL to be a pathless HTTP(S) canonical origin")
      }

      apiError(400, "Payment callback and return URLs must belong to the configured canonical site origin")
    }

    throw error
  }
}

function normalizeRuntimeClientType(value: unknown): PaymentGatewayClientType {
  if (value === "WEB_MOBILE" || value === "QR_CODE" || value === "APP" || value === "MINI_APP") {
    return value
  }

  return "WEB_DESKTOP"
}

function readPointTopupMetadata(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null
  }

  const root = value as Record<string, unknown>
  if (root.kind !== "points.topup") {
    return null
  }

  const points = typeof root.points === "number" && Number.isFinite(root.points)
    ? Math.max(0, Math.trunc(root.points))
    : 0
  const bonusPoints = typeof root.bonusPoints === "number" && Number.isFinite(root.bonusPoints)
    ? Math.max(0, Math.trunc(root.bonusPoints))
    : 0
  const totalPoints = typeof root.totalPoints === "number" && Number.isFinite(root.totalPoints)
    ? Math.max(0, Math.trunc(root.totalPoints))
    : points + bonusPoints

  return {
    kind: "points.topup" as const,
    packageId: typeof root.packageId === "string" ? root.packageId : "",
    title: typeof root.title === "string" ? root.title : "积分充值",
    points,
    bonusPoints,
    totalPoints,
  }
}

async function createCheckoutAttempt(params: {
  orderId: string
  providerCode: string
  channelCode: string
  attemptNo: number
  action: string
  status: PaymentAttemptStatus
  presentationType?: string | null
  requestPayloadJson?: Prisma.InputJsonValue
  responsePayloadJson?: Prisma.InputJsonValue
  providerTraceId?: string | null
  formHtml?: string | null
  qrCode?: string | null
  providerTradeNo?: string | null
  errorCode?: string | null
  errorMessage?: string | null
}) {
  return prisma.paymentAttempt.create({
    data: {
      orderId: params.orderId,
      providerCode: params.providerCode,
      channelCode: params.channelCode,
      attemptNo: params.attemptNo,
      action: params.action,
      status: params.status,
      presentationType: params.presentationType ?? null,
      requestPayloadJson: params.requestPayloadJson,
      responsePayloadJson: params.responsePayloadJson,
      providerTraceId: params.providerTraceId ?? null,
      formHtml: params.formHtml ?? null,
      qrCode: params.qrCode ?? null,
      providerTradeNo: params.providerTradeNo ?? null,
      errorCode: params.errorCode ?? null,
      errorMessage: params.errorMessage ?? null,
    },
  })
}

function normalizePaymentGatewayAdminOrdersPage(value: number | null | undefined) {
  return Number.isInteger(value) && Number(value) > 0 ? Number(value) : 1
}

async function emitAddonPaymentPaidEvent(input: {
  orderId: string
  merchantOrderNo: string
  bizScene: string
  providerCode: string
  channelCode: string
  userId: number | null
  amountFen: number
  currency: string
  request?: Request
}) {
  if (input.request) {
    const requestUrl = new URL(input.request.url)
    await executeAddonActionHook("payment.paid.before", {
      orderId: input.orderId,
      merchantOrderNo: input.merchantOrderNo,
      bizScene: input.bizScene,
      providerCode: input.providerCode,
      channelCode: input.channelCode,
      userId: input.userId,
      amountFen: input.amountFen,
      currency: input.currency,
    }, {
      request: input.request,
      pathname: requestUrl.pathname,
      searchParams: requestUrl.searchParams,
    })
  } else {
    await executeAddonActionHook("payment.paid.before", {
      orderId: input.orderId,
      merchantOrderNo: input.merchantOrderNo,
      bizScene: input.bizScene,
      providerCode: input.providerCode,
      channelCode: input.channelCode,
      userId: input.userId,
      amountFen: input.amountFen,
      currency: input.currency,
    })
  }

  await executeAddonActionHook("payment.paid.after", {
    orderId: input.orderId,
    merchantOrderNo: input.merchantOrderNo,
    bizScene: input.bizScene,
    providerCode: input.providerCode,
    channelCode: input.channelCode,
    userId: input.userId,
    amountFen: input.amountFen,
    currency: input.currency,
  }, input.request
    ? {
        request: input.request,
        pathname: new URL(input.request.url).pathname,
        searchParams: new URL(input.request.url).searchParams,
      }
    : undefined)
}

export async function getPaymentGatewayAdminData(options?: { page?: number | null }): Promise<PaymentGatewayAdminData> {
  await ensureCanManagePaymentGatewayAdmin()

  const [config, channelDefinitions, providerEntries, totalRecentOrders, clearableRecentOrderCount] = await Promise.all([
    getPaymentGatewayConfig(),
    listPaymentGatewayChannelDefinitions(),
    listPaymentGatewayProviderAdminEntries(),
    prisma.paymentOrder.count(),
    prisma.paymentOrder.count({
      where: {
        OR: [
          { status: PaymentOrderStatus.FAILED },
          { status: PaymentOrderStatus.CLOSED },
          { status: PaymentOrderStatus.REFUNDED },
          {
            status: PaymentOrderStatus.PAID,
            fulfillmentStatus: {
              in: [PaymentFulfillmentStatus.SUCCEEDED, PaymentFulfillmentStatus.FAILED],
            },
          },
        ],
      },
    }),
  ])

  const pageSize = PAYMENT_GATEWAY_ADMIN_RECENT_ORDERS_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(totalRecentOrders / pageSize))
  const page = Math.min(normalizePaymentGatewayAdminOrdersPage(options?.page), totalPages)

  const orders = await prisma.paymentOrder.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        merchantOrderNo: true,
        bizScene: true,
        bizOrderId: true,
        subject: true,
        amountFen: true,
        currency: true,
        clientType: true,
        providerCode: true,
        channelCode: true,
        status: true,
        fulfillmentStatus: true,
        providerTradeNo: true,
        lastErrorCode: true,
        lastErrorMessage: true,
        paidAt: true,
        fulfilledAt: true,
        createdAt: true,
        user: {
          select: {
            username: true,
            nickname: true,
          },
        },
      },
    })

  return {
    config,
    channelDefinitions,
    providerEntries,
    recentOrdersPagination: {
      page,
      pageSize,
      total: totalRecentOrders,
      totalPages,
      hasPrevPage: page > 1,
      hasNextPage: page < totalPages,
    },
    recentOrders: orders.map((item) => ({
      id: item.id,
      merchantOrderNo: item.merchantOrderNo,
      bizScene: item.bizScene,
      bizOrderId: item.bizOrderId,
      subject: item.subject,
      amountFen: item.amountFen,
      currency: item.currency,
      clientType: item.clientType,
      providerCode: item.providerCode,
      channelCode: item.channelCode,
      status: item.status,
      fulfillmentStatus: item.fulfillmentStatus,
      providerTradeNo: item.providerTradeNo,
      lastErrorCode: item.lastErrorCode,
      lastErrorMessage: item.lastErrorMessage,
      paidAt: item.paidAt ? item.paidAt.toISOString() : null,
      fulfilledAt: item.fulfilledAt ? item.fulfilledAt.toISOString() : null,
      createdAt: item.createdAt.toISOString(),
      userDisplayName: formatUserDisplayName(item.user),
    })),
    clearableRecentOrderCount,
  }
}

export async function clearPaymentGatewayAdminLogs() {
  await ensureCanManagePaymentGatewayAdmin()

  const deletableOrders = await prisma.paymentOrder.findMany({
    where: {
      OR: [
        { status: PaymentOrderStatus.FAILED },
        { status: PaymentOrderStatus.CLOSED },
        { status: PaymentOrderStatus.REFUNDED },
        {
          status: PaymentOrderStatus.PAID,
          fulfillmentStatus: {
            in: [PaymentFulfillmentStatus.SUCCEEDED, PaymentFulfillmentStatus.FAILED],
          },
        },
      ],
    },
    select: {
      id: true,
    },
  })

  if (deletableOrders.length === 0) {
    return 0
  }

  const orderIds = deletableOrders.map((item) => item.id)

  await prisma.$transaction([
    prisma.paymentNotification.deleteMany({
      where: {
        orderId: {
          in: orderIds,
        },
      },
    }),
    prisma.paymentOrder.deleteMany({
      where: {
        id: {
          in: orderIds,
        },
      },
    }),
  ])

  return deletableOrders.length
}

export async function getEnabledPointTopupPackages() {
  const config = await getServerPaymentGatewayConfig()
  const paymentMethods = config.enabled && config.topupEnabled
    ? await listCheckoutMethodOptionsForScene(config, "points.topup")
    : []

  return {
    enabled: config.enabled && config.topupEnabled,
    packages: config.topupPackages
      .filter((item) => item.enabled)
      .sort((left, right) => {
        if (left.sortOrder !== right.sortOrder) {
          return left.sortOrder - right.sortOrder
        }

        return left.id.localeCompare(right.id)
      }),
    customAmountEnabled: config.enabled && config.topupEnabled && config.topupCustomAmountEnabled,
    customMinAmountFen: config.topupCustomMinAmountFen,
    customMaxAmountFen: config.topupCustomMaxAmountFen,
    customPointsPerYuan: config.topupCustomPointsPerYuan,
    paymentMethods,
  }
}

function findEnabledTopupPackage(config: ServerPaymentGatewayConfigData, packageId: string) {
  return config.topupPackages.find((item) => item.id === packageId && item.enabled) ?? null
}

export async function createPaymentCheckout(input: {
  userId: number
  scene: string
  bizOrderId?: string | null
  subject: string
  body?: string | null
  amountFen: number
  clientType: PaymentGatewayClientType
  preferredChannelCode?: string | null
  returnPath?: string | null
  returnPathTemplate?: string | null
  metadata?: Record<string, unknown> | null
  requestIp?: string | null
}): Promise<PaymentGatewayCheckoutResult> {
  const scene = input.scene.trim()
  if (!scene) {
    apiError(400, "支付场景不能为空")
  }

  const subject = input.subject.trim()
  if (!subject) {
    apiError(400, "订单标题不能为空")
  }

  if (!Number.isInteger(input.amountFen) || input.amountFen <= 0) {
    apiError(400, "支付金额必须大于 0")
  }

  const config = await getServerPaymentGatewayConfig()
  if (!config.enabled) {
    apiError(400, "当前支付网关未启用")
  }

  const preferredChannelCode = input.preferredChannelCode?.trim() || null
  if (preferredChannelCode && !(await findPaymentGatewayChannelDefinition(preferredChannelCode))) {
    apiError(400, "所选支付方式不存在")
  }

  const route = resolvePaymentRoute(config, scene, input.clientType, preferredChannelCode)
  if (!route) {
    apiError(400, preferredChannelCode ? "当前所选支付方式暂不可用，请重新选择" : "当前支付场景未配置可用路由，请联系管理员")
  }

  const providerRunnable = await isProviderRunnable(config, route.providerCode)
  const cryptoChannelRunnable = route.providerCode !== "crypto"
    || Boolean(getCryptoChannelConfig(config, route.channelCode))
  if (!providerRunnable || !cryptoChannelRunnable) {
    apiError(400, route.providerCode === "alipay"
      ? "支付宝配置不完整，请联系管理员补全密钥或证书"
      : route.providerCode === "epay"
        ? "易支付配置不完整，请联系管理员检查商户 ID 和密钥"
        : route.providerCode === "stripe"
          ? "Stripe 配置不完整，请联系管理员检查 API 密钥和 Webhook 签名密钥"
          : route.providerCode === "crypto"
            ? "当前稳定币网络未完成收款地址、RPC 地址或汇率配置"
      : `支付提供方 ${route.providerCode} 尚未完成配置，请联系管理员检查插件设置`)
  }

  if (input.bizOrderId) {
    const existingPaidOrder = await prisma.paymentOrder.findFirst({
      where: {
        bizScene: scene,
        bizOrderId: input.bizOrderId,
        status: {
          in: [PaymentOrderStatus.PAID, PaymentOrderStatus.REFUNDING, PaymentOrderStatus.REFUNDED],
        },
      },
      select: {
        merchantOrderNo: true,
      },
    })

    if (existingPaidOrder) {
      apiError(409, `该业务订单已完成支付，支付单号：${existingPaidOrder.merchantOrderNo}`)
    }
  }

  const merchantOrderNo = createMerchantOrderNo()
  const orderExpireMinutes = route.providerCode === "stripe"
    ? Math.max(31, Math.min(1439, config.orderExpireMinutes))
    : config.orderExpireMinutes
  const expiredAt = new Date(Date.now() + orderExpireMinutes * 60_000)
  const providerPaths = await resolveProviderDefaultPaths(config, route.providerCode)
  const effectiveReturnTarget = input.returnPathTemplate?.trim()
    ? input.returnPathTemplate.trim().replaceAll("{merchantOrderNo}", encodeURIComponent(merchantOrderNo))
    : (input.returnPath?.trim()
        ? input.returnPath.trim()
        : providerPaths.returnPath || config.defaultReturnPath)

  // Validate before creating an order: a bad canonical origin is a deployment
  // configuration error, not a payment attempt to preserve as FAILED.
  const notifyTarget = providerPaths.notifyPath?.trim()
  if (!notifyTarget && route.providerCode !== "crypto") {
    apiError(400, `支付提供方 ${route.providerCode} 未提供异步通知地址`)
  }

  const notifyUrl = notifyTarget ? resolvePaymentAbsoluteUrl(notifyTarget) : ""
  const returnUrl = resolvePaymentAbsoluteUrl(effectiveReturnTarget)

  const order = await prisma.paymentOrder.create({
    data: {
      merchantOrderNo,
      bizScene: scene,
      bizOrderId: input.bizOrderId?.trim() || null,
      userId: input.userId,
      subject,
      body: input.body?.trim() || null,
      clientType: input.clientType,
      amountFen: input.amountFen,
      currency: config.defaultCurrency,
      providerCode: route.providerCode,
      channelCode: route.channelCode,
      routeSnapshotJson: route as unknown as Prisma.InputJsonValue,
      status: PaymentOrderStatus.PENDING,
      expiredAt,
      metadataJson: toJsonValue(input.metadata ?? undefined),
    },
    select: {
      id: true,
      merchantOrderNo: true,
      status: true,
      providerCode: true,
      channelCode: true,
    },
  })

  try {
    const presentation = route.providerCode === "alipay"
      ? await createAlipayCheckoutPresentation({
          channelCode: route.channelCode as "alipay.page" | "alipay.wap" | "alipay.precreate",
          merchantOrderNo,
          amountFen: input.amountFen,
          subject,
          body: input.body?.trim() || null,
          notifyUrl,
          returnUrl,
          requestIp: input.requestIp,
          timeoutMinutes: config.orderExpireMinutes,
          config: config.alipay,
        })
      : route.providerCode === "epay"
        ? await createEpayCheckoutPresentation({
            channelCode: route.channelCode,
            merchantOrderNo,
            amountFen: input.amountFen,
            subject,
            notifyUrl,
            returnUrl,
            config: config.epay,
          })
        : route.providerCode === "stripe"
          ? await createStripeCheckoutPresentation({
              merchantOrderNo,
              amountFen: input.amountFen,
              subject,
              returnUrl,
              timeoutMinutes: orderExpireMinutes,
              config: config.stripe,
            })
          : route.providerCode === "crypto"
            ? await createCryptoPaymentCheckoutPresentation({
                orderId: order.id,
                channelCode: route.channelCode,
                merchantOrderNo,
                amountFen: input.amountFen,
                expiresAt: expiredAt,
                config,
              })
      : await createAddonPaymentCheckout(route.providerCode, {
          merchantOrderNo,
          channelCode: route.channelCode,
          amountFen: input.amountFen,
          subject,
          body: input.body?.trim() || null,
          notifyUrl,
          returnUrl,
          requestIp: input.requestIp,
          timeoutMinutes: orderExpireMinutes,
        })

    await prisma.$transaction(async (tx) => {
      const updateData = {
        status: PaymentOrderStatus.WAIT_BUYER_PAY,
        providerTradeNo: presentation.providerTradeNo,
        lastErrorCode: null,
        lastErrorMessage: null,
      }
      if (route.providerCode === "crypto") {
        const transitioned = await tx.paymentOrder.updateMany({
          where: { id: order.id, status: PaymentOrderStatus.PENDING },
          data: updateData,
        })
        if (transitioned.count === 0) {
          const currentOrder = await tx.paymentOrder.findUnique({
            where: { id: order.id },
            select: { status: true },
          })
          if (!currentOrder || currentOrder.status !== PaymentOrderStatus.PAID) {
            throw new Error("稳定币支付订单状态已发生变化，请重新查询订单")
          }
        }
      } else {
        await tx.paymentOrder.update({
          where: { id: order.id },
          data: updateData,
        })
      }
      await tx.paymentAttempt.create({
        data: {
          orderId: order.id,
          attemptNo: 1,
          action: "checkout",
          providerCode: route.providerCode,
          channelCode: route.channelCode,
          status: PaymentAttemptStatus.SUCCEEDED,
          presentationType: presentation.presentation.type,
          requestPayloadJson: toJsonValue(presentation.requestPayload),
          responsePayloadJson: toJsonValue(presentation.responsePayload),
          providerTraceId: presentation.providerTraceId,
          redirectUrl: "redirectUrl" in presentation ? presentation.redirectUrl ?? null : null,
          formHtml: presentation.presentation.html ?? null,
          qrCode: presentation.presentation.qrCode ?? null,
          providerTradeNo: presentation.providerTradeNo,
        },
      })
    })

    return {
      orderId: order.id,
      merchantOrderNo: order.merchantOrderNo,
      status: PaymentOrderStatus.WAIT_BUYER_PAY,
      providerCode: order.providerCode,
      channelCode: order.channelCode,
      presentation: presentation.presentation,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "创建支付订单失败"
    await prisma.$transaction([
      prisma.paymentOrder.update({
        where: { id: order.id },
        data: {
          status: PaymentOrderStatus.FAILED,
          lastErrorCode: "CHECKOUT_FAILED",
          lastErrorMessage: message,
        },
      }),
      prisma.paymentAttempt.create({
        data: {
          orderId: order.id,
          attemptNo: 1,
          action: "checkout",
          providerCode: route.providerCode,
          channelCode: route.channelCode,
          status: PaymentAttemptStatus.FAILED,
          errorCode: "CHECKOUT_FAILED",
          errorMessage: message,
        },
      }),
    ])

    throw error
  }
}

async function fulfillPointTopupOrder(orderId: string) {
  const settings = await getSiteSettings()
  let successEmailSnapshot: PaymentGatewayOrderSuccessEmailSnapshot | null = null
  let fulfilledUserId: number | null = null

  const promoted = await prisma.paymentOrder.updateMany({
    where: {
      id: orderId,
      status: PaymentOrderStatus.PAID,
      fulfillmentStatus: {
        in: [PaymentFulfillmentStatus.PENDING, PaymentFulfillmentStatus.FAILED],
      },
      fulfilledAt: null,
    },
    data: {
      fulfillmentStatus: PaymentFulfillmentStatus.PROCESSING,
      fulfillmentErrorMessage: null,
    },
  })

  if (promoted.count === 0) {
    return
  }

  try {
    await prisma.$transaction(async (tx) => {
      const order = await tx.paymentOrder.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          userId: true,
          merchantOrderNo: true,
          bizScene: true,
          subject: true,
          amountFen: true,
          currency: true,
          providerCode: true,
          channelCode: true,
          paidAt: true,
          metadataJson: true,
          fulfillmentStatus: true,
          user: {
            select: {
              username: true,
              nickname: true,
            },
          },
        },
      })

      if (!order) {
        apiError(404, "支付订单不存在")
      }

      const topup = readPointTopupMetadata(order.metadataJson)
      if (!topup) {
        await tx.paymentOrder.update({
          where: { id: orderId },
          data: {
            fulfillmentStatus: PaymentFulfillmentStatus.SUCCEEDED,
            fulfilledAt: new Date(),
            fulfillmentErrorMessage: null,
          },
        })

        successEmailSnapshot = {
          merchantOrderNo: order.merchantOrderNo,
          bizScene: order.bizScene,
          orderSubject: order.subject,
          amountFen: order.amountFen,
          currency: order.currency,
          providerCode: order.providerCode,
          channelCode: order.channelCode,
          paidAt: order.paidAt?.toISOString() ?? new Date().toISOString(),
          username: formatUserDisplayName(order.user),
          pointName: null,
          points: null,
          bonusPoints: null,
          totalPoints: null,
        }
        fulfilledUserId = order.userId
        return
      }

      if (!order.userId) {
        apiError(400, "积分充值订单缺少用户信息")
      }

      const user = await tx.user.findUnique({
        where: { id: order.userId },
        select: {
          id: true,
          points: true,
        },
      })

      if (!user) {
        apiError(404, "用户不存在")
      }

      await applyPointDelta({
        tx,
        userId: user.id,
        beforeBalance: user.points,
        prepared: {
          scopeKey: "POINTS_TOPUP",
          baseDelta: topup.totalPoints,
          finalDelta: topup.totalPoints,
          appliedRules: [],
        },
        pointName: settings.pointName,
        reason: `积分充值到账（${topup.title} / +${topup.totalPoints}${settings.pointName}）`,
        eventType: POINT_LOG_EVENT_TYPES.POINTS_TOPUP,
        eventData: {
          kind: "points.topup",
          merchantOrderNo: order.merchantOrderNo,
          packageId: topup.packageId,
          title: topup.title,
          points: topup.points,
          bonusPoints: topup.bonusPoints,
          totalPoints: topup.totalPoints,
        },
      })

      await tx.paymentOrder.update({
        where: { id: orderId },
        data: {
          fulfillmentStatus: PaymentFulfillmentStatus.SUCCEEDED,
          fulfilledAt: new Date(),
          fulfillmentErrorMessage: null,
        },
      })

      successEmailSnapshot = {
        merchantOrderNo: order.merchantOrderNo,
        bizScene: order.bizScene,
        orderSubject: order.subject,
        amountFen: order.amountFen,
        currency: order.currency,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        paidAt: order.paidAt?.toISOString() ?? new Date().toISOString(),
        username: formatUserDisplayName(order.user),
        pointName: settings.pointName,
        points: topup.points,
        bonusPoints: topup.bonusPoints,
        totalPoints: topup.totalPoints,
      }
      fulfilledUserId = user.id
    })

    if (fulfilledUserId) {
      revalidateUserSurfaceCache(fulfilledUserId)
    }

    if (successEmailSnapshot) {
      await maybeEnqueuePaymentGatewayOrderSuccessEmail(successEmailSnapshot)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "积分充值履约失败"
    await prisma.paymentOrder.update({
      where: { id: orderId },
      data: {
        fulfillmentStatus: PaymentFulfillmentStatus.FAILED,
        fulfillmentErrorMessage: message,
      },
    })
    throw error
  }
}

async function fulfillPaymentOrderIfNeeded(orderId: string) {
  const order = await prisma.paymentOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      metadataJson: true,
    },
  })

  if (!order) {
    return
  }

  const topup = readPointTopupMetadata(order.metadataJson)
  if (topup) {
    await fulfillPointTopupOrder(order.id)
  }
}

export async function syncPaymentOrderStatusByQuery(merchantOrderNo: string) {
  const order = await prisma.paymentOrder.findUnique({
    where: { merchantOrderNo },
    select: {
      id: true,
      merchantOrderNo: true,
      bizScene: true,
      userId: true,
      amountFen: true,
      currency: true,
      status: true,
      fulfillmentStatus: true,
      fulfilledAt: true,
      providerCode: true,
      channelCode: true,
      providerTradeNo: true,
    },
  })

  if (!order) {
    apiError(404, "支付订单不存在")
  }
  if (order.providerCode === "crypto") {
    apiError(400, "稳定币订单由链上扫描器自动确认")
  }

  const attemptNo = await prisma.paymentAttempt.count({
    where: {
      orderId: order.id,
    },
  }) + 1

  if (order.providerCode === "alipay") {
    const config = await getServerPaymentGatewayConfig()
    if (!isAlipayConfigRunnable(config.alipay)) {
      apiError(400, "支付宝配置不完整，无法查询订单")
    }

    const result = await queryAlipayTradeStatus({
      config: config.alipay,
      merchantOrderNo,
    })

    if (result.code !== "10000") {
      const errorMeta = toAlipayResultError(result)
      await createCheckoutAttempt({
        orderId: order.id,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        attemptNo,
        action: "query",
        status: PaymentAttemptStatus.FAILED,
        responsePayloadJson: toJsonValue(result),
        providerTraceId: typeof result.traceId === "string" ? result.traceId : null,
        errorCode: errorMeta.code,
        errorMessage: errorMeta.message,
      })
      return result
    }

    const tradeStatus = typeof result.tradeStatus === "string" ? result.tradeStatus : ""
    const requestedStatus = mapTradeStatusToOrderStatus(tradeStatus)
    // The synchronous query path can fulfill an order before its callback is
    // delivered, so it must enforce the same exact amount binding as callbacks.
    const totalAmountFen = parsePositiveCnyAmountFen(
      typeof result.totalAmount === "string" ? result.totalAmount : null,
    )
    const amountError = requestedStatus === PaymentOrderStatus.PAID
      ? validatePaidNotificationAmount(totalAmountFen, order.amountFen)
      : null

    if (amountError) {
      await createCheckoutAttempt({
        orderId: order.id,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        attemptNo,
        action: "query",
        status: PaymentAttemptStatus.FAILED,
        responsePayloadJson: toJsonValue(result),
        providerTraceId: typeof result.traceId === "string" ? result.traceId : null,
        providerTradeNo: typeof result.tradeNo === "string" ? result.tradeNo : null,
        errorCode: "AMOUNT_MISMATCH",
        errorMessage: amountError,
      })
      return result
    }

    const paidAt = typeof result.sendPayDate === "string"
      ? new Date(result.sendPayDate.replace(" ", "T"))
      : null

    const transitionedToPaid = await prisma.$transaction(async (tx) => {
      const didTransition = requestedStatus
        ? await advancePaymentOrderStatus(tx, {
            orderId: order.id,
            requestedStatus,
            data: {
              providerTradeNo: typeof result.tradeNo === "string" ? result.tradeNo : null,
              providerBuyerId: typeof result.buyerUserId === "string"
                ? result.buyerUserId
                : (typeof result.buyerOpenId === "string" ? result.buyerOpenId : null),
              paidAt: requestedStatus === PaymentOrderStatus.PAID && paidAt && !Number.isNaN(paidAt.getTime())
                ? paidAt
                : undefined,
              closedAt: requestedStatus === PaymentOrderStatus.CLOSED ? new Date() : undefined,
              rawSuccessPayloadJson: toJsonValue(result),
              lastErrorCode: null,
              lastErrorMessage: null,
            },
          })
        : false

      await tx.paymentAttempt.create({
        data: {
          orderId: order.id,
          attemptNo,
          action: "query",
          providerCode: order.providerCode,
          channelCode: order.channelCode,
          status: PaymentAttemptStatus.SUCCEEDED,
          responsePayloadJson: toJsonValue(result),
          providerTraceId: typeof result.traceId === "string" ? result.traceId : null,
          providerTradeNo: typeof result.tradeNo === "string" ? result.tradeNo : null,
        },
      })

      return didTransition
    })

    if (requestedStatus === PaymentOrderStatus.PAID) {
      await fulfillPaymentOrderIfNeeded(order.id)
      if (transitionedToPaid) {
        await emitAddonPaymentPaidEvent({
          orderId: order.id,
          merchantOrderNo: order.merchantOrderNo,
          bizScene: order.bizScene,
          providerCode: order.providerCode,
          channelCode: order.channelCode,
          userId: order.userId,
          amountFen: order.amountFen,
          currency: order.currency,
        })
      }
    }

    return result
  }

  let result: Awaited<ReturnType<typeof queryAddonPaymentOrder>>
  if (order.providerCode === "epay") {
    const config = await getServerPaymentGatewayConfig()
    if (!isEpayConfigRunnable(config.epay)) {
      apiError(400, "易支付配置不完整，无法查询订单")
    }
    result = await queryEpayOrder({
      config: config.epay,
      merchantOrderNo,
      expectedAmountFen: order.amountFen,
      channelCode: order.channelCode,
    })
  } else if (order.providerCode === "stripe") {
    const config = await getServerPaymentGatewayConfig()
    if (!isStripeConfigRunnable(config.stripe)) {
      apiError(400, "Stripe 配置不完整，无法查询订单")
    }
    if (!order.providerTradeNo) {
      apiError(400, "Stripe Checkout Session 不存在，无法查询订单")
    }
    result = await queryStripeCheckoutSession({
      config: config.stripe,
      sessionId: order.providerTradeNo,
      merchantOrderNo,
      amountFen: order.amountFen,
      currency: order.currency,
    })
  } else {
    result = await queryAddonPaymentOrder(order.providerCode, {
      merchantOrderNo,
      currentStatus: order.status,
    })
  }

  if (!result.ok) {
    await createCheckoutAttempt({
      orderId: order.id,
      providerCode: order.providerCode,
      channelCode: order.channelCode,
      attemptNo,
      action: "query",
      status: PaymentAttemptStatus.FAILED,
      responsePayloadJson: toJsonValue(result.responsePayload ?? undefined),
      providerTraceId: result.providerTraceId,
      providerTradeNo: result.providerTradeNo,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage ?? "查询支付订单失败",
    })
    return result.responsePayload ?? result
  }

  const requestedStatus = result.orderStatus
  const transitionedToPaid = await prisma.$transaction(async (tx) => {
    const didTransition = requestedStatus
      ? await advancePaymentOrderStatus(tx, {
          orderId: order.id,
          requestedStatus,
          data: {
            providerTradeNo: result.providerTradeNo,
            providerBuyerId: result.providerBuyerId,
            paidAt: requestedStatus === PaymentOrderStatus.PAID ? (result.paidAt ?? new Date()) : undefined,
            closedAt: requestedStatus === PaymentOrderStatus.CLOSED ? (result.closedAt ?? new Date()) : undefined,
            rawSuccessPayloadJson: toJsonValue(result.responsePayload ?? undefined),
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        })
      : false

    await tx.paymentAttempt.create({
      data: {
        orderId: order.id,
        attemptNo,
        action: "query",
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        status: PaymentAttemptStatus.SUCCEEDED,
        responsePayloadJson: toJsonValue(result.responsePayload ?? undefined),
        providerTraceId: result.providerTraceId,
        providerTradeNo: result.providerTradeNo,
      },
    })

    return didTransition
  })

  if (requestedStatus === PaymentOrderStatus.PAID) {
    await fulfillPaymentOrderIfNeeded(order.id)
    if (transitionedToPaid) {
      await emitAddonPaymentPaidEvent({
        orderId: order.id,
        merchantOrderNo: order.merchantOrderNo,
        bizScene: order.bizScene,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        userId: order.userId,
        amountFen: order.amountFen,
        currency: order.currency,
      })
    }
  }

  return result.responsePayload ?? result
}

export async function handleAlipayPaymentNotification(payload: Record<string, string>) {
  const config = await getServerPaymentGatewayConfig()
  const verified = verifyAlipayNotifySignature(config.alipay, payload)
  const merchantOrderNo = payload.out_trade_no?.trim() || null

  const order = merchantOrderNo
    ? await prisma.paymentOrder.findUnique({
        where: { merchantOrderNo },
        select: {
          id: true,
          merchantOrderNo: true,
          bizScene: true,
          userId: true,
          amountFen: true,
          currency: true,
          status: true,
          fulfillmentStatus: true,
          providerCode: true,
          channelCode: true,
        },
      })
    : null

  const notification = await prisma.paymentNotification.create({
    data: {
      orderId: order?.id ?? null,
      providerCode: "alipay",
      channelCode: order?.channelCode ?? null,
      notifyType: payload.notify_type?.trim() || null,
      notifyId: payload.notify_id?.trim() || null,
      merchantOrderNo,
      providerTradeNo: payload.trade_no?.trim() || null,
      tradeStatus: payload.trade_status?.trim() || null,
      verified,
      handled: false,
      payloadJson: toJsonValue(payload) ?? Prisma.JsonNull,
    },
    select: {
      id: true,
    },
  })

  if (!verified) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "支付宝异步通知验签失败",
      },
    })
    return false
  }

  if (!order) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "未找到对应支付订单",
      },
    })
    return false
  }

  if (order.providerCode !== "alipay") {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "异步通知的支付提供方与订单记录不匹配",
      },
    })
    return false
  }

  const appId = payload.app_id?.trim() || ""
  if (!matchesConfiguredPaymentIdentity(config.alipay.appId, appId)) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "异步通知 app_id 与当前配置不匹配",
      },
    })
    return false
  }

  const sellerId = payload.seller_id?.trim() || ""
  if (!matchesConfiguredPaymentIdentity(config.alipay.sellerId, sellerId)) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "异步通知 seller_id 与当前配置不匹配",
      },
    })
    return false
  }

  const totalAmountFen = parsePositiveCnyAmountFen(payload.total_amount)
  const tradeStatus = readAlipayNotifyTradeStatus(payload)
  const requestedStatus = mapTradeStatusToOrderStatus(tradeStatus)
  const amountError = requestedStatus === PaymentOrderStatus.PAID
    ? validatePaidNotificationAmount(totalAmountFen, order.amountFen)
    : null
  if (amountError) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "异步通知金额与订单金额不匹配",
      },
    })
    return false
  }

  const tradeTime = readAlipayNotifyTradeTime(payload)

  const transitionedToPaid = await prisma.$transaction(async (tx) => {
    const didTransition = requestedStatus
      ? await advancePaymentOrderStatus(tx, {
          orderId: order.id,
          requestedStatus,
          data: {
            providerTradeNo: payload.trade_no?.trim() || null,
            providerBuyerId: payload.buyer_id?.trim() || payload.buyer_open_id?.trim() || null,
            paidAt: requestedStatus === PaymentOrderStatus.PAID
              ? (tradeTime ?? new Date())
              : undefined,
            closedAt: requestedStatus === PaymentOrderStatus.CLOSED
              ? (tradeTime ?? new Date())
              : undefined,
            rawSuccessPayloadJson: toJsonValue(payload),
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        })
      : false

    await tx.paymentNotification.update({
      where: { id: notification.id },
      data: {
        handled: true,
        handledAt: new Date(),
        errorMessage: requestedStatus ? null : "Unsupported payment status",
      },
    })

    return didTransition
  })

  if (requestedStatus === PaymentOrderStatus.PAID) {
    await fulfillPaymentOrderIfNeeded(order.id)
    if (transitionedToPaid) {
      await emitAddonPaymentPaidEvent({
        orderId: order.id,
        merchantOrderNo: order.merchantOrderNo,
        bizScene: order.bizScene,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        userId: order.userId,
        amountFen: order.amountFen,
        currency: order.currency,
      })
    }
  }

  return true
}

function getEpayNotificationPayload(request: Request) {
  if (request.method === "GET") {
    return Object.fromEntries(new URL(request.url).searchParams.entries())
  }

  return request.text().then((body) => Object.fromEntries(new URLSearchParams(body).entries()))
}

function readEpayNotificationTime(value: string | undefined) {
  const normalized = value?.trim() ?? ""
  if (!normalized) {
    return null
  }
  const parsed = new Date(normalized.replace(" ", "T"))
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export async function handleEpayPaymentNotification(request: Request) {
  const [config, payload] = await Promise.all([
    getServerPaymentGatewayConfig(),
    getEpayNotificationPayload(request),
  ])
  const verified = verifyEpaySignature(payload, config.epay.key ?? "")
    && payload.pid === config.epay.merchantId
  const channelCode = payload.type === "alipay"
    ? "epay.alipay"
    : payload.type === "wxpay"
      ? "epay.wxpay"
      : null
  const merchantOrderNo = payload.out_trade_no?.trim() || null

  const order = merchantOrderNo
    ? await prisma.paymentOrder.findUnique({
        where: { merchantOrderNo },
        select: {
          id: true,
          merchantOrderNo: true,
          bizScene: true,
          userId: true,
          amountFen: true,
          currency: true,
          status: true,
          providerCode: true,
          channelCode: true,
        },
      })
    : null

  const notification = await prisma.paymentNotification.create({
    data: {
      orderId: order?.id ?? null,
      providerCode: "epay",
      channelCode: channelCode ?? order?.channelCode ?? null,
      notifyType: payload.trade_status?.trim() || null,
      notifyId: payload.trade_no?.trim() || null,
      merchantOrderNo,
      providerTradeNo: payload.trade_no?.trim() || null,
      tradeStatus: payload.trade_status?.trim() || null,
      verified,
      handled: false,
      payloadJson: toJsonValue(payload) ?? Prisma.JsonNull,
    },
    select: { id: true },
  })

  if (!verified) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: { errorMessage: "易支付异步通知验签失败或商户 ID 不匹配" },
    })
    return false
  }
  if (!order) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: { errorMessage: "未找到对应支付订单" },
    })
    return false
  }
  if (order.providerCode !== "epay" || !channelCode || order.channelCode !== channelCode) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: { errorMessage: "异步通知的支付提供方或通道与订单记录不匹配" },
    })
    return false
  }

  const requestedStatus = mapTradeStatusToOrderStatus(payload.trade_status?.trim() ?? "")
  const amountError = requestedStatus === PaymentOrderStatus.PAID
    ? validatePaidNotificationAmount(parsePositiveCnyAmountFen(payload.money), order.amountFen)
    : null
  if (amountError) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: { errorMessage: "异步通知金额与订单金额不匹配" },
    })
    return false
  }

  const tradeTime = readEpayNotificationTime(payload.endtime)
  const transitionedToPaid = await prisma.$transaction(async (tx) => {
    const didTransition = requestedStatus
      ? await advancePaymentOrderStatus(tx, {
          orderId: order.id,
          requestedStatus,
          data: {
            providerTradeNo: payload.trade_no?.trim() || null,
            paidAt: requestedStatus === PaymentOrderStatus.PAID ? (tradeTime ?? new Date()) : undefined,
            closedAt: requestedStatus === PaymentOrderStatus.CLOSED ? (tradeTime ?? new Date()) : undefined,
            rawSuccessPayloadJson: toJsonValue(payload),
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        })
      : false

    await tx.paymentNotification.update({
      where: { id: notification.id },
      data: {
        handled: true,
        handledAt: new Date(),
        errorMessage: requestedStatus ? null : "Unsupported payment status",
      },
    })

    return didTransition
  })

  if (requestedStatus === PaymentOrderStatus.PAID) {
    await fulfillPaymentOrderIfNeeded(order.id)
    if (transitionedToPaid) {
      await emitAddonPaymentPaidEvent({
        orderId: order.id,
        merchantOrderNo: order.merchantOrderNo,
        bizScene: order.bizScene,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        userId: order.userId,
        amountFen: order.amountFen,
        currency: order.currency,
      })
    }
  }

  return true
}

export async function handleStripePaymentNotification(request: Request) {
  const config = await getServerPaymentGatewayConfig()
  const signature = request.headers.get("stripe-signature")
  if (!signature) {
    return false
  }

  const event = constructStripeWebhookEvent({
    rawBody: await request.text(),
    signature,
    config: config.stripe,
  })
  const session = event.data.object.object === "checkout.session"
    ? event.data.object
    : null
  const merchantOrderNo = session?.metadata?.merchantOrderNo?.trim()
    || session?.client_reference_id?.trim()
    || null
  const order = merchantOrderNo
    ? await prisma.paymentOrder.findUnique({
        where: { merchantOrderNo },
        select: {
          id: true,
          merchantOrderNo: true,
          bizScene: true,
          userId: true,
          amountFen: true,
          currency: true,
          status: true,
          providerCode: true,
          channelCode: true,
          providerTradeNo: true,
        },
      })
    : null

  const notification = await prisma.paymentNotification.create({
    data: {
      orderId: order?.id ?? null,
      providerCode: "stripe",
      channelCode: order?.channelCode ?? null,
      notifyType: event.type,
      notifyId: event.id,
      merchantOrderNo,
      providerTradeNo: session?.id ?? null,
      tradeStatus: session?.payment_status ?? session?.status ?? null,
      verified: true,
      handled: false,
      payloadJson: toJsonValue(event) ?? Prisma.JsonNull,
    },
    select: { id: true },
  })

  const shouldProcessPayment = event.type === "checkout.session.completed"
    || event.type === "checkout.session.async_payment_succeeded"
  const shouldCloseOrder = event.type === "checkout.session.expired"
  if (!shouldProcessPayment && !shouldCloseOrder) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: { handled: true, handledAt: new Date() },
    })
    return true
  }

  if (!session || !order) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: { errorMessage: "Stripe Webhook 未关联到支付订单" },
    })
    return false
  }
  if (
    order.providerCode !== "stripe"
    || order.channelCode !== "stripe.checkout"
    || order.providerTradeNo !== session.id
    || session.metadata?.merchantOrderNo !== order.merchantOrderNo
    || session.client_reference_id !== order.merchantOrderNo
  ) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: { errorMessage: "Stripe Checkout Session 与本地订单不匹配" },
    })
    return false
  }

  try {
    assertStripeCheckoutSessionMatchesOrder({
      session,
      merchantOrderNo: order.merchantOrderNo,
      amountFen: order.amountFen,
      currency: order.currency,
    })
  } catch (error) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: error instanceof Error ? error.message : "Stripe Checkout Session 与本地订单不匹配",
      },
    })
    return false
  }

  const requestedStatus = shouldCloseOrder
    ? PaymentOrderStatus.CLOSED
    : session.payment_status === "paid"
      ? PaymentOrderStatus.PAID
      : null
  const transitionedToPaid = await prisma.$transaction(async (tx) => {
    const didTransition = requestedStatus
      ? await advancePaymentOrderStatus(tx, {
          orderId: order.id,
          requestedStatus,
          data: {
            providerTradeNo: session.id,
            paidAt: requestedStatus === PaymentOrderStatus.PAID ? new Date(event.created * 1000) : undefined,
            closedAt: requestedStatus === PaymentOrderStatus.CLOSED ? new Date(event.created * 1000) : undefined,
            rawSuccessPayloadJson: toJsonValue(event),
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        })
      : false

    await tx.paymentNotification.update({
      where: { id: notification.id },
      data: {
        handled: true,
        handledAt: new Date(),
        errorMessage: requestedStatus || (shouldProcessPayment && session.payment_status !== "paid")
          ? null
          : "Unsupported Stripe Checkout status",
      },
    })

    return didTransition
  })

  if (requestedStatus === PaymentOrderStatus.PAID) {
    await fulfillPaymentOrderIfNeeded(order.id)
    if (transitionedToPaid) {
      await emitAddonPaymentPaidEvent({
        orderId: order.id,
        merchantOrderNo: order.merchantOrderNo,
        bizScene: order.bizScene,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        userId: order.userId,
        amountFen: order.amountFen,
        currency: order.currency,
      })
    }
  }

  return true
}

export async function processCryptoPaymentTransfer(input: CryptoPaymentTransfer) {
  const channelCode = `crypto.${input.networkCode.toLowerCase()}.${input.asset.toLowerCase()}`
  const previousNotification = await prisma.paymentNotification.findFirst({
    where: {
      providerCode: "crypto",
      notifyId: input.transferId,
    },
    select: { id: true },
  })
  if (previousNotification) {
    return
  }

  const matchingInvoices = await prisma.cryptoPaymentInvoice.findMany({
    where: {
      network: input.networkCode,
      asset: input.asset,
      receiveAddress: input.receiveAddress,
      amountAtomic: input.amountAtomic,
      createdAt: { lte: input.blockTime },
      expiresAt: { gte: input.blockTime },
      transferId: null,
      paymentOrder: {
        providerCode: "crypto",
        channelCode,
        status: { in: [PaymentOrderStatus.PENDING, PaymentOrderStatus.WAIT_BUYER_PAY] },
      },
    },
    take: 2,
    select: {
      id: true,
      paymentOrderId: true,
      transferId: true,
      paymentOrder: {
        select: {
          merchantOrderNo: true,
          bizScene: true,
          userId: true,
          amountFen: true,
          currency: true,
          status: true,
          providerCode: true,
          channelCode: true,
        },
      },
    },
  })

  if (matchingInvoices.length !== 1) {
    await prisma.paymentNotification.create({
      data: {
        providerCode: "crypto",
        channelCode,
        notifyType: input.networkCode,
        notifyId: input.transferId,
        providerTradeNo: input.transactionHash,
        tradeStatus: "confirmed",
        verified: true,
        handled: false,
        payloadJson: toJsonValue(input.payload) ?? Prisma.JsonNull,
        errorMessage: matchingInvoices.length > 1
          ? "链上转账金额匹配多个待支付订单，需要人工核对"
          : "未找到金额和有效期均匹配的待支付订单",
      },
    })
    return
  }

  const invoice = matchingInvoices[0]
  const order = invoice.paymentOrder
  const result = await prisma.$transaction(async (tx) => {
    const transitionedToPaid = await advancePaymentOrderStatus(tx, {
      orderId: invoice.paymentOrderId,
      requestedStatus: PaymentOrderStatus.PAID,
      data: {
        providerTradeNo: input.transferId,
        paidAt: input.blockTime,
        rawSuccessPayloadJson: toJsonValue(input.payload),
        lastErrorCode: null,
        lastErrorMessage: null,
      },
    })
    if (!transitionedToPaid) {
      return false
    }

    const invoiceClaim = await tx.cryptoPaymentInvoice.updateMany({
      where: {
        id: invoice.id,
        transferId: null,
      },
      data: {
        transferId: input.transferId,
        transactionHash: input.transactionHash,
        paidAt: input.blockTime,
      },
    })
    if (invoiceClaim.count !== 1) {
      throw new Error("稳定币支付发票已被其他转账占用")
    }

    await tx.paymentNotification.create({
      data: {
        orderId: invoice.paymentOrderId,
        providerCode: "crypto",
        channelCode,
        notifyType: input.networkCode,
        notifyId: input.transferId,
        merchantOrderNo: order.merchantOrderNo,
        providerTradeNo: input.transactionHash,
        tradeStatus: "confirmed",
        verified: true,
        handled: true,
        handledAt: new Date(),
        payloadJson: toJsonValue(input.payload) ?? Prisma.JsonNull,
      },
    })
    return true
  })

  if (!result) {
    return
  }

  await fulfillPaymentOrderIfNeeded(invoice.paymentOrderId)
  await emitAddonPaymentPaidEvent({
    orderId: invoice.paymentOrderId,
    merchantOrderNo: order.merchantOrderNo,
    bizScene: order.bizScene,
    providerCode: order.providerCode,
    channelCode: order.channelCode,
    userId: order.userId,
    amountFen: order.amountFen,
    currency: order.currency,
  })
}

export async function handleAddonPaymentProviderNotification(providerCode: string, request: Request) {
  const notificationResult = await handleAddonPaymentNotification(providerCode, request)
  const merchantOrderNo = notificationResult.merchantOrderNo

  const order = merchantOrderNo
    ? await prisma.paymentOrder.findUnique({
        where: { merchantOrderNo },
        select: {
          id: true,
          merchantOrderNo: true,
          bizScene: true,
          userId: true,
          amountFen: true,
          currency: true,
          status: true,
          providerCode: true,
          channelCode: true,
        },
      })
    : null

  const notification = await prisma.paymentNotification.create({
    data: {
      orderId: order?.id ?? null,
      providerCode,
      channelCode: notificationResult.channelCode ?? order?.channelCode ?? null,
      notifyType: notificationResult.notifyType,
      notifyId: notificationResult.notifyId,
      merchantOrderNo,
      providerTradeNo: notificationResult.providerTradeNo,
      tradeStatus: notificationResult.tradeStatus,
      verified: notificationResult.verified,
      handled: false,
      payloadJson: toJsonValue(notificationResult.payload) ?? Prisma.JsonNull,
    },
    select: {
      id: true,
    },
  })

  if (!notificationResult.verified) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: notificationResult.errorMessage ?? `${providerCode} 异步通知验签失败`,
      },
    })
    return false
  }

  if (!order) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "未找到对应支付订单",
      },
    })
    return false
  }

  if (order.providerCode !== providerCode) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "异步通知的支付提供方与订单记录不匹配",
      },
    })
    return false
  }

  if (notificationResult.channelCode && notificationResult.channelCode !== order.channelCode) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "异步通知的支付通道与订单记录不匹配",
      },
    })
    return false
  }

  const amountError = notificationResult.orderStatus === PaymentOrderStatus.PAID
    ? validatePaidNotificationAmount(notificationResult.amountFen, order.amountFen)
    : null
  if (amountError) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: "异步通知金额与订单金额不匹配",
      },
    })
    return false
  }

  if (notificationResult.errorMessage) {
    await prisma.paymentNotification.update({
      where: { id: notification.id },
      data: {
        errorMessage: notificationResult.errorMessage,
      },
    })
    return false
  }

  const requestedStatus = notificationResult.orderStatus
  const transitionedToPaid = await prisma.$transaction(async (tx) => {
    const didTransition = requestedStatus
      ? await advancePaymentOrderStatus(tx, {
          orderId: order.id,
          requestedStatus,
          data: {
            providerTradeNo: notificationResult.providerTradeNo,
            providerBuyerId: notificationResult.providerBuyerId,
            paidAt: requestedStatus === PaymentOrderStatus.PAID
              ? (notificationResult.paidAt ?? new Date())
              : undefined,
            closedAt: requestedStatus === PaymentOrderStatus.CLOSED
              ? (notificationResult.closedAt ?? new Date())
              : undefined,
            rawSuccessPayloadJson: toJsonValue(notificationResult.payload),
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        })
      : false

    await tx.paymentNotification.update({
      where: { id: notification.id },
      data: {
        handled: true,
        handledAt: new Date(),
        errorMessage: requestedStatus ? null : "Unsupported payment status",
      },
    })

    return didTransition
  })

  if (requestedStatus === PaymentOrderStatus.PAID) {
    await fulfillPaymentOrderIfNeeded(order.id)
    if (transitionedToPaid) {
      await emitAddonPaymentPaidEvent({
        orderId: order.id,
        merchantOrderNo: order.merchantOrderNo,
        bizScene: order.bizScene,
        providerCode: order.providerCode,
        channelCode: order.channelCode,
        userId: order.userId,
        amountFen: order.amountFen,
        currency: order.currency,
        request,
      })
    }
  }

  return true
}

export async function createPointTopupCheckout(input: {
  userId: number
  packageId?: string | null
  customAmountFen?: number | null
  clientType: PaymentGatewayClientType
  preferredChannelCode?: string | null
  requestIp?: string | null
}) {
  const config = await getServerPaymentGatewayConfig()
  if (!config.enabled || !config.topupEnabled) {
    apiError(400, "当前未开放积分充值")
  }

  let amountFen = 0
  let title = ""
  let points = 0
  let bonusPoints = 0
  let packageId: string | null = null

  if (input.packageId?.trim()) {
    const selectedPackage = findEnabledTopupPackage(config, input.packageId.trim())
    if (!selectedPackage) {
      apiError(404, "充值套餐不存在或已下线")
    }
    amountFen = selectedPackage.amountFen
    title = selectedPackage.title
    points = selectedPackage.points
    bonusPoints = selectedPackage.bonusPoints
    packageId = selectedPackage.id
  } else {
    if (!config.topupCustomAmountEnabled) {
      apiError(400, "当前未开放自定义金额充值")
    }
    if (!Number.isInteger(input.customAmountFen) || (input.customAmountFen ?? 0) <= 0) {
      apiError(400, "自定义充值金额不正确")
    }
    if ((input.customAmountFen ?? 0) < config.topupCustomMinAmountFen || (input.customAmountFen ?? 0) > config.topupCustomMaxAmountFen) {
      apiError(400, "自定义充值金额不在允许范围内")
    }

    amountFen = input.customAmountFen ?? 0
    points = Math.max(1, Math.floor((amountFen / 100) * config.topupCustomPointsPerYuan))
    bonusPoints = 0
    title = `自定义充值 ${((amountFen / 100)).toFixed(2)} 元`
  }

  const totalPoints = points + bonusPoints
  const settings = await getSiteSettings()

  return createPaymentCheckout({
    userId: input.userId,
    scene: "points.topup",
    bizOrderId: null,
    subject: `${title} · ${totalPoints}${settings.pointName}`,
    body: `${points}${settings.pointName}${bonusPoints > 0 ? ` + 赠送 ${bonusPoints}${settings.pointName}` : ""}`,
    amountFen,
    clientType: input.clientType,
    preferredChannelCode: input.preferredChannelCode,
    returnPathTemplate: "/topup/result?merchantOrderNo={merchantOrderNo}",
    metadata: {
      kind: "points.topup",
      packageId,
      title,
      points,
      bonusPoints,
      totalPoints,
    },
    requestIp: input.requestIp,
  })
}

export async function getPaymentOrderStatusForUser(userId: number, merchantOrderNo: string) {
  const order = await prisma.paymentOrder.findUnique({
    where: { merchantOrderNo },
    select: {
      id: true,
      userId: true,
      merchantOrderNo: true,
      bizScene: true,
      amountFen: true,
      currency: true,
      status: true,
      fulfillmentStatus: true,
      fulfilledAt: true,
      providerCode: true,
      channelCode: true,
      paidAt: true,
      createdAt: true,
      metadataJson: true,
      lastErrorCode: true,
      lastErrorMessage: true,
      user: {
        select: {
          points: true,
        },
      },
    },
  })

  if (!order || order.userId !== userId) {
    apiError(404, "支付订单不存在")
  }

  if (
    (order.status === PaymentOrderStatus.PENDING || order.status === PaymentOrderStatus.WAIT_BUYER_PAY)
    && order.providerCode !== "crypto"
  ) {
    try {
      await syncPaymentOrderStatusByQuery(order.merchantOrderNo)
    } catch {
      // Ignore query failures here and fallback to the last persisted state.
    }
  }

  const refreshed = await prisma.paymentOrder.findUnique({
    where: { merchantOrderNo },
    select: {
      merchantOrderNo: true,
      bizScene: true,
      amountFen: true,
      currency: true,
      status: true,
      fulfillmentStatus: true,
      fulfilledAt: true,
      providerCode: true,
      channelCode: true,
      paidAt: true,
      createdAt: true,
      metadataJson: true,
      lastErrorCode: true,
      lastErrorMessage: true,
      user: {
        select: {
          points: true,
        },
      },
    },
  })

  if (!refreshed) {
    apiError(404, "支付订单不存在")
  }

  const topup = readPointTopupMetadata(refreshed.metadataJson)

  return {
    merchantOrderNo: refreshed.merchantOrderNo,
    bizScene: refreshed.bizScene,
    amountFen: refreshed.amountFen,
    currency: refreshed.currency,
    status: refreshed.status,
    fulfillmentStatus: refreshed.fulfillmentStatus,
    fulfilledAt: refreshed.fulfilledAt ? refreshed.fulfilledAt.toISOString() : null,
    providerCode: refreshed.providerCode,
    channelCode: refreshed.channelCode,
    paidAt: refreshed.paidAt ? refreshed.paidAt.toISOString() : null,
    createdAt: refreshed.createdAt.toISOString(),
    lastErrorCode: refreshed.lastErrorCode,
    lastErrorMessage: refreshed.lastErrorMessage,
    userBalance: refreshed.user?.points ?? null,
    topup,
  }
}

export function inferCheckoutClientType(userAgent: string | null | undefined, explicitClientType?: string | null) {
  if (explicitClientType) {
    return normalizeRuntimeClientType(explicitClientType)
  }

  const normalizedUserAgent = userAgent?.toLowerCase() ?? ""
  return /android|iphone|ipad|mobile/.test(normalizedUserAgent)
    ? "WEB_MOBILE"
    : "WEB_DESKTOP"
}
