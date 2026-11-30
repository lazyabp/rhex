import { randomUUID } from "node:crypto"

import { prisma } from "@/db/client"
import { apiError, type JsonObject } from "@/lib/api-route"
import type { PaymentGatewayChannelDefinition } from "@/lib/payment-gateway.types"
import { defaultSiteSettingsCreateInput } from "@/lib/site-settings-defaults"
import { listPaymentGatewayChannelDefinitions } from "@/lib/payment-gateway-registry"
import {
  PAYMENT_GATEWAY_APP_KEY,
  PAYMENT_GATEWAY_CLIENT_TYPES,
  PAYMENT_GATEWAY_KEY_TYPES,
  PAYMENT_GATEWAY_SENSITIVE_KEY,
  PAYMENT_GATEWAY_SIGN_MODES,
  PAYMENT_CRYPTO_NETWORK_CODES,
  SITE_SETTINGS_SENSITIVE_KEY,
  type PaymentGatewayChannelToggle,
  type PaymentGatewayClientType,
  type PaymentGatewayConfigData,
  type PaymentGatewayKeyType,
  type PaymentGatewayRouteRule,
  type PaymentGatewaySignMode,
  type PaymentGatewayTopupPackage,
  type ServerPaymentGatewayConfigData,
} from "@/lib/payment-gateway.types"
import {
  calculateCryptoBaseAmountUnits,
  getCryptoNetworkDefinition,
  isSafeCryptoRpcUrl,
  normalizeCryptoReceiveAddress,
} from "@/lib/payment-gateway-crypto"

type PaymentGatewayStateRecord = {
  AppId: string
  enabled: boolean
  installedAt: string | null
  uninstalledAt: string | null
  config: Record<string, unknown>
  status: string
  version: string | null
  sourceDir: string | null
  lastActivatedAt: string | null
  lastErrorAt: string | null
  lastErrorMessage: string | null
  failureCount: number
}

async function ensureCanManagePaymentGatewayConfig() {
  const { ensureAdminActorPermission } = await import("@/lib/admin-scope-permissions")
  const { requireSiteAdminActor } = await import("@/lib/moderator-permissions")

  await ensureAdminActorPermission(
    await requireSiteAdminActor(),
    "admin.apps.manage",
    "无权限修改支付网关配置",
  )
}

export interface ResolvedPaymentGatewayConfigDraft {
  record: {
    id: string
    appStateJson: string | null
    sensitiveStateJson: string | null
  }
  config: ServerPaymentGatewayConfigData
}

const DEFAULT_ROUTES: PaymentGatewayRouteRule[] = [
  {
    id: "payment-route-desktop-default",
    scene: "*",
    description: "桌面浏览器默认走支付宝 PC 网页支付。",
    clientType: "WEB_DESKTOP",
    providerCode: "alipay",
    channelCode: "alipay.page",
    priority: 100,
    enabled: true,
  },
  {
    id: "payment-route-mobile-default",
    scene: "*",
    description: "移动浏览器默认走支付宝 H5 支付。",
    clientType: "WEB_MOBILE",
    providerCode: "alipay",
    channelCode: "alipay.wap",
    priority: 100,
    enabled: true,
  },
  {
    id: "payment-route-qr-default",
    scene: "*",
    description: "扫码场景默认走支付宝预下单二维码。",
    clientType: "QR_CODE",
    providerCode: "alipay",
    channelCode: "alipay.precreate",
    priority: 100,
    enabled: true,
  },
]

function buildDefaultChannelToggles(channelDefinitions: PaymentGatewayChannelDefinition[]): PaymentGatewayChannelToggle[] {
  return channelDefinitions.map((item) => ({
    channelCode: item.channelCode,
    enabled: false,
  }))
}

function buildDefaultServerConfig(channelDefinitions: PaymentGatewayChannelDefinition[]): ServerPaymentGatewayConfigData {
  return {
    enabled: false,
    orderExpireMinutes: 30,
    defaultCurrency: "CNY",
    defaultReturnPath: "/settings",
    paymentSuccessEmailNotificationEnabled: false,
    paymentSuccessEmailRecipient: "",
    topupEnabled: false,
    topupPackages: [
      {
        id: "points-topup-1000",
        title: "新手包",
        amountFen: 1000,
        points: 100,
        bonusPoints: 0,
        enabled: true,
        sortOrder: 10,
      },
      {
        id: "points-topup-3000",
        title: "常用包",
        amountFen: 3000,
        points: 330,
        bonusPoints: 30,
        enabled: true,
        sortOrder: 20,
      },
      {
        id: "points-topup-10000",
        title: "进阶包",
        amountFen: 10000,
        points: 1200,
        bonusPoints: 200,
        enabled: true,
        sortOrder: 30,
      },
    ],
    topupCustomAmountEnabled: false,
    topupCustomMinAmountFen: 1000,
    topupCustomMaxAmountFen: 100000,
    topupCustomPointsPerYuan: 10,
    channels: buildDefaultChannelToggles(channelDefinitions),
    routes: DEFAULT_ROUTES,
    alipay: {
      sandbox: true,
      signMode: "PUBLIC_KEY",
      keyType: "PKCS1",
      appId: "",
      sellerId: "",
      returnPath: "/settings",
      notifyPath: "/api/payments/notify/alipay",
      privateKey: null,
      alipayPublicKey: null,
      appCertContent: null,
      alipayPublicCertContent: null,
      alipayRootCertContent: null,
      privateKeyConfigured: false,
      alipayPublicKeyConfigured: false,
      appCertConfigured: false,
      alipayPublicCertConfigured: false,
      alipayRootCertConfigured: false,
    },
    epay: {
      merchantId: "",
      returnPath: "/topup/result",
      notifyPath: "/api/payments/notify/epay",
      key: null,
      keyConfigured: false,
    },
    stripe: {
      returnPath: "/topup/result",
      notifyPath: "/api/payments/notify/stripe",
      secretKey: null,
      webhookSecret: null,
      secretKeyConfigured: false,
      webhookSecretConfigured: false,
    },
    crypto: {
      usdtCnyRate: "0",
      usdcCnyRate: "0",
      networks: PAYMENT_CRYPTO_NETWORK_CODES.map((networkCode) => ({
        networkCode,
        enabled: false,
        receiveAddress: "",
        rpcUrl: "",
        apiKey: null,
        receiveAddressConfigured: false,
        rpcUrlConfigured: false,
        apiKeyConfigured: false,
      })),
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function parseJsonRoot(raw: string | null | undefined) {
  if (!raw) {
    return {}
  }

  try {
    const parsed = JSON.parse(raw) as unknown
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function readPaymentGatewayStateRecord(appStateJson: string | null | undefined): PaymentGatewayStateRecord | null {
  const root = parseJsonRoot(appStateJson)
  const record = root[PAYMENT_GATEWAY_APP_KEY]
  if (!isRecord(record)) {
    return null
  }

  return {
    AppId: typeof record.AppId === "string" ? record.AppId : PAYMENT_GATEWAY_APP_KEY,
    enabled: typeof record.enabled === "boolean" ? record.enabled : Boolean(record.enabled),
    installedAt: typeof record.installedAt === "string" ? record.installedAt : null,
    uninstalledAt: typeof record.uninstalledAt === "string" ? record.uninstalledAt : null,
    config: isRecord(record.config) ? record.config : {},
    status: typeof record.status === "string" ? record.status : "active",
    version: typeof record.version === "string" ? record.version : null,
    sourceDir: typeof record.sourceDir === "string" ? record.sourceDir : null,
    lastActivatedAt: typeof record.lastActivatedAt === "string" ? record.lastActivatedAt : null,
    lastErrorAt: typeof record.lastErrorAt === "string" ? record.lastErrorAt : null,
    lastErrorMessage: typeof record.lastErrorMessage === "string" ? record.lastErrorMessage : null,
    failureCount: typeof record.failureCount === "number" && Number.isFinite(record.failureCount)
      ? Math.max(0, Math.trunc(record.failureCount))
      : 0,
  }
}

function readSensitiveState(raw: string | null | undefined) {
  const root = parseJsonRoot(raw)
  const state = root[SITE_SETTINGS_SENSITIVE_KEY]
  return isRecord(state) ? state : {}
}

function normalizeBoolean(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") {
    return value
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase()
    if (["1", "true", "yes", "on"].includes(normalized)) {
      return true
    }
    if (["0", "false", "no", "off"].includes(normalized)) {
      return false
    }
  }

  return fallback
}

function normalizeNullableSecret(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function normalizeString(value: unknown, fallback: string, maxLength: number) {
  const resolved = typeof value === "string" ? value.trim() : fallback
  const sliced = resolved.slice(0, maxLength)
  return sliced || fallback
}

function normalizeOptionalString(value: unknown, fallback = "", maxLength = 500) {
  return normalizeString(value, fallback, maxLength)
}

function isValidEmailAddress(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function normalizeCurrency(value: unknown, fallback: string) {
  const resolved = normalizeString(value, fallback, 8).toUpperCase()
  return resolved || fallback
}

function normalizeCryptoRate(value: unknown, fallback: string) {
  const resolved = typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : typeof value === "string"
      ? value.trim()
      : fallback
  return /^(?:0|[1-9]\d{0,7})(?:\.\d{1,6})?$/.test(resolved)
    ? resolved
    : fallback
}

function normalizePathOrUrl(value: unknown, fallback: string) {
  const resolved = normalizeOptionalString(value, fallback, 500)
  if (!resolved) {
    return fallback
  }

  if (/^https?:\/\//i.test(resolved)) {
    return resolved
  }

  return resolved.startsWith("/") ? resolved : `/${resolved}`
}

function normalizeClientType(value: unknown, fallback: PaymentGatewayClientType): PaymentGatewayClientType {
  return PAYMENT_GATEWAY_CLIENT_TYPES.includes(value as PaymentGatewayClientType)
    ? value as PaymentGatewayClientType
    : fallback
}

function normalizeSignMode(value: unknown, fallback: PaymentGatewaySignMode): PaymentGatewaySignMode {
  return PAYMENT_GATEWAY_SIGN_MODES.includes(value as PaymentGatewaySignMode)
    ? value as PaymentGatewaySignMode
    : fallback
}

function normalizeKeyType(value: unknown, fallback: PaymentGatewayKeyType): PaymentGatewayKeyType {
  return PAYMENT_GATEWAY_KEY_TYPES.includes(value as PaymentGatewayKeyType)
    ? value as PaymentGatewayKeyType
    : fallback
}

function normalizeChannelToggles(
  value: unknown,
  fallback: PaymentGatewayChannelToggle[],
  channelDefinitions: PaymentGatewayChannelDefinition[],
) {
  const source = Array.isArray(value) ? value : []
  const enabledMap = new Map<string, boolean>()
  const channelDefinitionMap = new Map(channelDefinitions.map((item) => [item.channelCode, item]))

  for (const item of source) {
    if (!isRecord(item)) {
      continue
    }

    const channelCode = typeof item.channelCode === "string" ? item.channelCode.trim() : ""
    if (!channelDefinitionMap.has(channelCode)) {
      continue
    }

    enabledMap.set(channelCode, normalizeBoolean(item.enabled, false))
  }

  return channelDefinitions.map((item) => ({
    channelCode: item.channelCode,
    enabled: enabledMap.has(item.channelCode)
      ? enabledMap.get(item.channelCode) ?? false
      : fallback.find((entry) => entry.channelCode === item.channelCode)?.enabled ?? false,
  }))
}

function normalizeRouteRules(
  value: unknown,
  fallback: PaymentGatewayRouteRule[],
  channelDefinitions: PaymentGatewayChannelDefinition[],
  options?: { allowEmpty?: boolean },
) {
  if (!Array.isArray(value)) {
    return fallback
  }

  const next: PaymentGatewayRouteRule[] = []
  const channelDefinitionMap = new Map(channelDefinitions.map((item) => [item.channelCode, item]))

  for (const item of value) {
    if (!isRecord(item)) {
      continue
    }

    const channelCode = typeof item.channelCode === "string" ? item.channelCode.trim() : ""
    const channelDefinition = channelDefinitionMap.get(channelCode)
    if (!channelDefinition) {
      continue
    }

    next.push({
      id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `payment-route-${randomUUID()}`,
      scene: normalizeOptionalString(item.scene, "*", 120) || "*",
      description: normalizeOptionalString(item.description, "", 200),
      clientType: normalizeClientType(item.clientType, "ANY"),
      providerCode: channelDefinition.providerCode,
      channelCode: channelDefinition.channelCode,
      priority: typeof item.priority === "number" && Number.isFinite(item.priority)
        ? Math.max(0, Math.min(9999, Math.trunc(item.priority)))
        : 100,
      enabled: normalizeBoolean(item.enabled, true),
    })
  }

  if (next.length === 0 && !options?.allowEmpty) {
    return fallback
  }

  return next
}

function normalizeTopupPackages(
  value: unknown,
  fallback: PaymentGatewayTopupPackage[],
  options?: { allowEmpty?: boolean },
) {
  if (!Array.isArray(value)) {
    return fallback
  }

  const next: PaymentGatewayTopupPackage[] = []

  for (const item of value) {
    if (!isRecord(item)) {
      continue
    }

    const amountFen = typeof item.amountFen === "number" && Number.isFinite(item.amountFen)
      ? Math.max(1, Math.min(100_000_000, Math.trunc(item.amountFen)))
      : 0
    const points = typeof item.points === "number" && Number.isFinite(item.points)
      ? Math.max(1, Math.min(10_000_000, Math.trunc(item.points)))
      : 0
    const bonusPoints = typeof item.bonusPoints === "number" && Number.isFinite(item.bonusPoints)
      ? Math.max(0, Math.min(10_000_000, Math.trunc(item.bonusPoints)))
      : 0

    if (!amountFen || !points) {
      continue
    }

    next.push({
      id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `topup-${randomUUID()}`,
      title: normalizeOptionalString(item.title, "积分充值", 80) || "积分充值",
      amountFen,
      points,
      bonusPoints,
      enabled: normalizeBoolean(item.enabled, true),
      sortOrder: typeof item.sortOrder === "number" && Number.isFinite(item.sortOrder)
        ? Math.max(0, Math.min(9999, Math.trunc(item.sortOrder)))
        : 100,
    })
  }

  if (next.length === 0 && !options?.allowEmpty) {
    return fallback
  }

  return next.sort((left, right) => {
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder
    }

    return left.id.localeCompare(right.id)
  })
}

function normalizeServerConfig(
  record: PaymentGatewayStateRecord | null,
  sensitiveStateJson: string | null | undefined,
  channelDefinitions: PaymentGatewayChannelDefinition[],
): ServerPaymentGatewayConfigData {
  const defaultConfig = buildDefaultServerConfig(channelDefinitions)
  const config = record?.config ?? {}
  const alipayConfig = isRecord(config.alipay) ? config.alipay : {}
  const epayConfig = isRecord(config.epay) ? config.epay : {}
  const stripeConfig = isRecord(config.stripe) ? config.stripe : {}
  const cryptoConfig = isRecord(config.crypto) ? config.crypto : {}
  const sensitiveState = readSensitiveState(sensitiveStateJson)
  const paymentSensitiveState = isRecord(sensitiveState[PAYMENT_GATEWAY_SENSITIVE_KEY])
    ? sensitiveState[PAYMENT_GATEWAY_SENSITIVE_KEY]
    : {}
  const alipaySensitiveConfig = isRecord(paymentSensitiveState.alipay)
    ? paymentSensitiveState.alipay
    : {}
  const epaySensitiveConfig = isRecord(paymentSensitiveState.epay)
    ? paymentSensitiveState.epay
    : {}
  const stripeSensitiveConfig = isRecord(paymentSensitiveState.stripe)
    ? paymentSensitiveState.stripe
    : {}
  const cryptoSensitiveConfig = isRecord(paymentSensitiveState.crypto)
    ? paymentSensitiveState.crypto
    : {}
  const cryptoSensitiveNetworks = isRecord(cryptoSensitiveConfig.networks)
    ? cryptoSensitiveConfig.networks
    : {}
  const cryptoNetworkConfig = new Map(
    (Array.isArray(cryptoConfig.networks) ? cryptoConfig.networks : [])
      .filter(isRecord)
      .map((item) => [item.networkCode, item]),
  )

  const privateKey = normalizeNullableSecret(alipaySensitiveConfig.privateKey)
  const alipayPublicKey = normalizeNullableSecret(alipaySensitiveConfig.alipayPublicKey)
  const appCertContent = normalizeNullableSecret(alipaySensitiveConfig.appCertContent)
  const alipayPublicCertContent = normalizeNullableSecret(alipaySensitiveConfig.alipayPublicCertContent)
  const alipayRootCertContent = normalizeNullableSecret(alipaySensitiveConfig.alipayRootCertContent)
  const epayKey = normalizeNullableSecret(epaySensitiveConfig.key)
  const stripeSecretKey = normalizeNullableSecret(stripeSensitiveConfig.secretKey)
  const stripeWebhookSecret = normalizeNullableSecret(stripeSensitiveConfig.webhookSecret)
  const cryptoNetworks = PAYMENT_CRYPTO_NETWORK_CODES.map((networkCode) => {
    const networkConfig = cryptoNetworkConfig.get(networkCode) ?? {}
    const sensitiveNetwork = isRecord(cryptoSensitiveNetworks[networkCode])
      ? cryptoSensitiveNetworks[networkCode]
      : {}
    const receiveAddress = normalizeOptionalString(sensitiveNetwork.receiveAddress, "", 200)
    const rpcUrl = normalizeOptionalString(sensitiveNetwork.rpcUrl, "", 1000)
    const apiKey = normalizeNullableSecret(sensitiveNetwork.apiKey)

    return {
      networkCode,
      enabled: normalizeBoolean(networkConfig.enabled, false),
      receiveAddress,
      rpcUrl,
      apiKey,
      receiveAddressConfigured: Boolean(receiveAddress),
      rpcUrlConfigured: Boolean(rpcUrl),
      apiKeyConfigured: Boolean(apiKey),
    }
  })

  return {
    enabled: normalizeBoolean(record?.enabled, defaultConfig.enabled),
    orderExpireMinutes: typeof config.orderExpireMinutes === "number" && Number.isFinite(config.orderExpireMinutes)
      ? Math.max(5, Math.min(1440, Math.trunc(config.orderExpireMinutes)))
      : defaultConfig.orderExpireMinutes,
    defaultCurrency: normalizeCurrency(config.defaultCurrency, defaultConfig.defaultCurrency),
    defaultReturnPath: normalizePathOrUrl(config.defaultReturnPath, defaultConfig.defaultReturnPath),
    paymentSuccessEmailNotificationEnabled: normalizeBoolean(config.paymentSuccessEmailNotificationEnabled, defaultConfig.paymentSuccessEmailNotificationEnabled),
    paymentSuccessEmailRecipient: normalizeOptionalString(config.paymentSuccessEmailRecipient, defaultConfig.paymentSuccessEmailRecipient, 160),
    topupEnabled: normalizeBoolean(config.topupEnabled, defaultConfig.topupEnabled),
    topupPackages: normalizeTopupPackages(config.topupPackages, defaultConfig.topupPackages),
    topupCustomAmountEnabled: normalizeBoolean(config.topupCustomAmountEnabled, defaultConfig.topupCustomAmountEnabled),
    topupCustomMinAmountFen: typeof config.topupCustomMinAmountFen === "number" && Number.isFinite(config.topupCustomMinAmountFen)
      ? Math.max(100, Math.min(100_000_000, Math.trunc(config.topupCustomMinAmountFen)))
      : defaultConfig.topupCustomMinAmountFen,
    topupCustomMaxAmountFen: typeof config.topupCustomMaxAmountFen === "number" && Number.isFinite(config.topupCustomMaxAmountFen)
      ? Math.max(100, Math.min(100_000_000, Math.trunc(config.topupCustomMaxAmountFen)))
      : defaultConfig.topupCustomMaxAmountFen,
    topupCustomPointsPerYuan: typeof config.topupCustomPointsPerYuan === "number" && Number.isFinite(config.topupCustomPointsPerYuan)
      ? Math.max(1, Math.min(1_000_000, Math.trunc(config.topupCustomPointsPerYuan)))
      : defaultConfig.topupCustomPointsPerYuan,
    channels: normalizeChannelToggles(config.channels, defaultConfig.channels, channelDefinitions),
    routes: normalizeRouteRules(config.routes, defaultConfig.routes, channelDefinitions),
    alipay: {
      sandbox: normalizeBoolean(alipayConfig.sandbox, defaultConfig.alipay.sandbox),
      signMode: normalizeSignMode(alipayConfig.signMode, defaultConfig.alipay.signMode),
      keyType: normalizeKeyType(alipayConfig.keyType, defaultConfig.alipay.keyType),
      appId: normalizeOptionalString(alipayConfig.appId, defaultConfig.alipay.appId, 64),
      sellerId: normalizeOptionalString(alipayConfig.sellerId, defaultConfig.alipay.sellerId, 64),
      returnPath: normalizePathOrUrl(alipayConfig.returnPath, defaultConfig.alipay.returnPath),
      notifyPath: normalizePathOrUrl(alipayConfig.notifyPath, defaultConfig.alipay.notifyPath),
      privateKey,
      alipayPublicKey,
      appCertContent,
      alipayPublicCertContent,
      alipayRootCertContent,
      privateKeyConfigured: Boolean(privateKey),
      alipayPublicKeyConfigured: Boolean(alipayPublicKey),
      appCertConfigured: Boolean(appCertContent),
      alipayPublicCertConfigured: Boolean(alipayPublicCertContent),
      alipayRootCertConfigured: Boolean(alipayRootCertContent),
    },
    epay: {
      merchantId: normalizeOptionalString(epayConfig.merchantId, defaultConfig.epay.merchantId, 32),
      returnPath: normalizePathOrUrl(epayConfig.returnPath, defaultConfig.epay.returnPath),
      notifyPath: normalizePathOrUrl(epayConfig.notifyPath, defaultConfig.epay.notifyPath),
      key: epayKey,
      keyConfigured: Boolean(epayKey),
    },
    stripe: {
      returnPath: normalizePathOrUrl(stripeConfig.returnPath, defaultConfig.stripe.returnPath),
      notifyPath: normalizePathOrUrl(stripeConfig.notifyPath, defaultConfig.stripe.notifyPath),
      secretKey: stripeSecretKey,
      webhookSecret: stripeWebhookSecret,
      secretKeyConfigured: Boolean(stripeSecretKey),
      webhookSecretConfigured: Boolean(stripeWebhookSecret),
    },
    crypto: {
      usdtCnyRate: normalizeCryptoRate(cryptoConfig.usdtCnyRate, defaultConfig.crypto.usdtCnyRate),
      usdcCnyRate: normalizeCryptoRate(cryptoConfig.usdcCnyRate, defaultConfig.crypto.usdcCnyRate),
      networks: cryptoNetworks,
    },
  }
}

function toPublicConfig(config: ServerPaymentGatewayConfigData): PaymentGatewayConfigData {
  return {
    enabled: config.enabled,
    orderExpireMinutes: config.orderExpireMinutes,
    defaultCurrency: config.defaultCurrency,
    defaultReturnPath: config.defaultReturnPath,
    paymentSuccessEmailNotificationEnabled: config.paymentSuccessEmailNotificationEnabled,
    paymentSuccessEmailRecipient: config.paymentSuccessEmailRecipient,
    topupEnabled: config.topupEnabled,
    topupPackages: config.topupPackages,
    topupCustomAmountEnabled: config.topupCustomAmountEnabled,
    topupCustomMinAmountFen: config.topupCustomMinAmountFen,
    topupCustomMaxAmountFen: config.topupCustomMaxAmountFen,
    topupCustomPointsPerYuan: config.topupCustomPointsPerYuan,
    channels: config.channels,
    routes: config.routes,
    alipay: {
      sandbox: config.alipay.sandbox,
      signMode: config.alipay.signMode,
      keyType: config.alipay.keyType,
      appId: config.alipay.appId,
      sellerId: config.alipay.sellerId,
      returnPath: config.alipay.returnPath,
      notifyPath: config.alipay.notifyPath,
      privateKeyConfigured: config.alipay.privateKeyConfigured,
      alipayPublicKeyConfigured: config.alipay.alipayPublicKeyConfigured,
      appCertConfigured: config.alipay.appCertConfigured,
      alipayPublicCertConfigured: config.alipay.alipayPublicCertConfigured,
      alipayRootCertConfigured: config.alipay.alipayRootCertConfigured,
    },
    epay: {
      merchantId: config.epay.merchantId,
      returnPath: config.epay.returnPath,
      notifyPath: config.epay.notifyPath,
      keyConfigured: config.epay.keyConfigured,
    },
    stripe: {
      returnPath: config.stripe.returnPath,
      notifyPath: config.stripe.notifyPath,
      secretKeyConfigured: config.stripe.secretKeyConfigured,
      webhookSecretConfigured: config.stripe.webhookSecretConfigured,
    },
    crypto: {
      usdtCnyRate: config.crypto.usdtCnyRate,
      usdcCnyRate: config.crypto.usdcCnyRate,
      networks: config.crypto.networks.map((network) => ({
        networkCode: network.networkCode,
        enabled: network.enabled,
        receiveAddressConfigured: network.receiveAddressConfigured,
        rpcUrlConfigured: network.rpcUrlConfigured,
        apiKeyConfigured: network.apiKeyConfigured,
      })),
    },
  }
}

async function getOrCreatePaymentGatewaySettingsRecord() {
  const existing = await prisma.siteSetting.findFirst({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      appStateJson: true,
      sensitiveStateJson: true,
    },
  })

  if (existing) {
    return existing
  }

  return prisma.siteSetting.create({
    data: defaultSiteSettingsCreateInput,
    select: {
      id: true,
      appStateJson: true,
      sensitiveStateJson: true,
    },
  })
}

export async function getServerPaymentGatewayConfig(): Promise<ServerPaymentGatewayConfigData> {
  const [record, channelDefinitions] = await Promise.all([
    getOrCreatePaymentGatewaySettingsRecord(),
    listPaymentGatewayChannelDefinitions(),
  ])
  const stateRecord = readPaymentGatewayStateRecord(record.appStateJson)
  return normalizeServerConfig(stateRecord, record.sensitiveStateJson, channelDefinitions)
}

export async function getPaymentGatewayConfig(): Promise<PaymentGatewayConfigData> {
  return toPublicConfig(await getServerPaymentGatewayConfig())
}

function buildNextStateRecord(existing: PaymentGatewayStateRecord | null, config: ServerPaymentGatewayConfigData): PaymentGatewayStateRecord {
  const installedAt = existing?.installedAt ?? new Date().toISOString()

  return {
    AppId: PAYMENT_GATEWAY_APP_KEY,
    enabled: config.enabled,
    installedAt,
    uninstalledAt: null,
    config: {
      orderExpireMinutes: config.orderExpireMinutes,
      defaultCurrency: config.defaultCurrency,
      defaultReturnPath: config.defaultReturnPath,
      paymentSuccessEmailNotificationEnabled: config.paymentSuccessEmailNotificationEnabled,
      paymentSuccessEmailRecipient: config.paymentSuccessEmailRecipient,
      topupEnabled: config.topupEnabled,
      topupPackages: config.topupPackages,
      topupCustomAmountEnabled: config.topupCustomAmountEnabled,
      topupCustomMinAmountFen: config.topupCustomMinAmountFen,
      topupCustomMaxAmountFen: config.topupCustomMaxAmountFen,
      topupCustomPointsPerYuan: config.topupCustomPointsPerYuan,
      channels: config.channels,
      routes: config.routes,
      alipay: {
        sandbox: config.alipay.sandbox,
        signMode: config.alipay.signMode,
        keyType: config.alipay.keyType,
        appId: config.alipay.appId,
        sellerId: config.alipay.sellerId,
        returnPath: config.alipay.returnPath,
        notifyPath: config.alipay.notifyPath,
      },
      epay: {
        merchantId: config.epay.merchantId,
        returnPath: config.epay.returnPath,
        notifyPath: config.epay.notifyPath,
      },
      stripe: {
        returnPath: config.stripe.returnPath,
        notifyPath: config.stripe.notifyPath,
      },
      crypto: {
        usdtCnyRate: config.crypto.usdtCnyRate,
        usdcCnyRate: config.crypto.usdcCnyRate,
        networks: config.crypto.networks.map(({ networkCode, enabled }) => ({ networkCode, enabled })),
      },
    },
    status: "active",
    version: existing?.version ?? "hosted",
    sourceDir: existing?.sourceDir ?? "src",
    lastActivatedAt: new Date().toISOString(),
    lastErrorAt: null,
    lastErrorMessage: null,
    failureCount: 0,
  }
}

function mergePaymentGatewayAppState(
  appStateJson: string | null | undefined,
  config: ServerPaymentGatewayConfigData,
) {
  const root = parseJsonRoot(appStateJson)
  const existing = readPaymentGatewayStateRecord(appStateJson)
  root[PAYMENT_GATEWAY_APP_KEY] = buildNextStateRecord(existing, config)
  return JSON.stringify(root)
}

function mergePaymentGatewaySensitiveState(
  sensitiveStateJson: string | null | undefined,
  config: ServerPaymentGatewayConfigData,
) {
  const root = parseJsonRoot(sensitiveStateJson)
  const state = readSensitiveState(sensitiveStateJson)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    [PAYMENT_GATEWAY_SENSITIVE_KEY]: {
      ...(isRecord(state[PAYMENT_GATEWAY_SENSITIVE_KEY]) ? state[PAYMENT_GATEWAY_SENSITIVE_KEY] : {}),
      alipay: {
        privateKey: normalizeNullableSecret(config.alipay.privateKey),
        alipayPublicKey: normalizeNullableSecret(config.alipay.alipayPublicKey),
        appCertContent: normalizeNullableSecret(config.alipay.appCertContent),
        alipayPublicCertContent: normalizeNullableSecret(config.alipay.alipayPublicCertContent),
        alipayRootCertContent: normalizeNullableSecret(config.alipay.alipayRootCertContent),
      },
      epay: {
        key: normalizeNullableSecret(config.epay.key),
      },
      stripe: {
        secretKey: normalizeNullableSecret(config.stripe.secretKey),
        webhookSecret: normalizeNullableSecret(config.stripe.webhookSecret),
      },
      crypto: {
        networks: Object.fromEntries(config.crypto.networks.map((network) => [
          network.networkCode,
          {
            receiveAddress: network.receiveAddress,
            rpcUrl: network.rpcUrl,
            apiKey: normalizeNullableSecret(network.apiKey),
          },
        ])),
      },
    },
  }

  return JSON.stringify(root)
}

function hasEffectiveAlipayRoute(config: ServerPaymentGatewayConfigData) {
  const enabledChannels = new Set(
    config.channels
      .filter((item) => item.enabled && item.channelCode.startsWith("alipay."))
      .map((item) => item.channelCode),
  )

  if (enabledChannels.size === 0) {
    return false
  }

  return config.routes.some((item) => item.enabled && item.providerCode === "alipay" && enabledChannels.has(item.channelCode))
}

function hasEffectiveEpayRoute(config: ServerPaymentGatewayConfigData) {
  const enabledChannels = new Set(
    config.channels
      .filter((item) => item.enabled && item.channelCode.startsWith("epay."))
      .map((item) => item.channelCode),
  )

  return config.routes.some((item) => item.enabled && item.providerCode === "epay" && enabledChannels.has(item.channelCode))
}

function hasEffectiveStripeRoute(config: ServerPaymentGatewayConfigData) {
  const enabledChannels = new Set(
    config.channels
      .filter((item) => item.enabled && item.channelCode.startsWith("stripe."))
      .map((item) => item.channelCode),
  )

  return config.routes.some((item) => item.enabled && item.providerCode === "stripe" && enabledChannels.has(item.channelCode))
}

function hasEffectiveCryptoRoute(config: ServerPaymentGatewayConfigData) {
  const enabledChannels = new Set(
    config.channels
      .filter((item) => item.enabled && item.channelCode.startsWith("crypto."))
      .map((item) => item.channelCode),
  )

  return config.routes.some((item) => item.enabled && item.providerCode === "crypto" && enabledChannels.has(item.channelCode))
}

function assertRuntimeConfig(config: ServerPaymentGatewayConfigData) {
  if (config.paymentSuccessEmailNotificationEnabled && !config.paymentSuccessEmailRecipient) {
    apiError(400, "开启支付成功邮件通知时，必须填写接收邮箱")
  }

  if (config.paymentSuccessEmailRecipient && !isValidEmailAddress(config.paymentSuccessEmailRecipient)) {
    apiError(400, "支付成功邮件通知邮箱格式不正确")
  }

  if (!config.enabled) {
    return
  }

  if (hasEffectiveAlipayRoute(config)) {
    if (!config.alipay.appId) {
      apiError(400, "支付宝 AppId 不能为空")
    }

    if (!config.alipay.privateKey) {
      apiError(400, "支付宝应用私钥不能为空")
    }

    if (config.alipay.signMode === "PUBLIC_KEY" && !config.alipay.alipayPublicKey) {
      apiError(400, "公钥模式下必须填写支付宝公钥")
    }

    if (config.alipay.signMode === "CERT" && (!config.alipay.appCertContent || !config.alipay.alipayPublicCertContent || !config.alipay.alipayRootCertContent)) {
      apiError(400, "证书模式下必须完整填写应用公钥证书、支付宝公钥证书和支付宝根证书")
    }
  }

  if (hasEffectiveEpayRoute(config)) {
    if (!/^\d+$/.test(config.epay.merchantId)) {
      apiError(400, "易支付商户 ID 必须为数字")
    }

    if (!config.epay.key) {
      apiError(400, "易支付商户密钥不能为空")
    }
  }

  if (hasEffectiveStripeRoute(config)) {
    if (config.defaultCurrency !== "CNY") {
      apiError(400, "Stripe Checkout 当前仅支持人民币订单")
    }

    if (!config.stripe.secretKey) {
      apiError(400, "Stripe 密钥不能为空")
    }

    if (!config.stripe.webhookSecret) {
      apiError(400, "Stripe Webhook 签名密钥不能为空")
    }
  }

  if (hasEffectiveCryptoRoute(config)) {
    if (config.defaultCurrency !== "CNY") {
      apiError(400, "USDT / USDC 固定汇率支付当前仅支持人民币订单")
    }

    for (const route of config.routes.filter((item) => item.enabled && item.providerCode === "crypto")) {
      const channelEnabled = config.channels.some((item) => item.channelCode === route.channelCode && item.enabled)
      if (!channelEnabled) {
        continue
      }

      const [providerCode, networkSlug, asset] = route.channelCode.split(".")
      const network = PAYMENT_CRYPTO_NETWORK_CODES.find((item) => item.toLowerCase() === networkSlug)
      const definition = network ? getCryptoNetworkDefinition(network) : null
      const networkConfig = network
        ? config.crypto.networks.find((item) => item.networkCode === network)
        : null
      const rate = asset === "usdt" ? config.crypto.usdtCnyRate : config.crypto.usdcCnyRate

      if (!network || !definition || providerCode !== "crypto" || !definition.tokens.some((item) => item.asset.toLowerCase() === asset)) {
        apiError(400, `不支持的稳定币支付通道：${route.channelCode}`)
      }
      if (!networkConfig?.enabled || !networkConfig.receiveAddress || !networkConfig.rpcUrl) {
        apiError(400, `请先配置并启用 ${definition.label} 的收款地址与 RPC 地址`)
      }
      if (!isSafeCryptoRpcUrl(networkConfig.rpcUrl)) {
        apiError(400, `${definition.label} RPC 地址必须是有效的 HTTPS 公网地址`)
      }
      try {
        normalizeCryptoReceiveAddress(network, networkConfig.receiveAddress)
      } catch {
        apiError(400, `${definition.label} 收款地址格式无效`)
      }
      try {
        calculateCryptoBaseAmountUnits(100, rate)
      } catch {
        apiError(400, `${asset.toUpperCase()} 人民币汇率必须是大于 0 的有效数字`)
      }
    }
  }
}

export async function resolvePaymentGatewayConfigDraftFromAdminInput(body: JsonObject): Promise<ResolvedPaymentGatewayConfigDraft> {
  const [record, current, channelDefinitions] = await Promise.all([
    getOrCreatePaymentGatewaySettingsRecord(),
    getServerPaymentGatewayConfig(),
    listPaymentGatewayChannelDefinitions(),
  ])

  const rawConfig = body.config
  const rawSecret = body.secret
  const configInput = isRecord(rawConfig) ? rawConfig : {}
  const secretInput = isRecord(rawSecret) ? rawSecret : {}
  const alipayConfigInput = isRecord(configInput.alipay) ? configInput.alipay : {}

  const channels = normalizeChannelToggles(
    configInput.channels,
    current.channels,
    channelDefinitions,
  )
  const routes = normalizeRouteRules(
    configInput.routes,
    current.routes,
    channelDefinitions,
    { allowEmpty: Array.isArray(configInput.routes) },
  )

  const nextConfig: ServerPaymentGatewayConfigData = {
    enabled: normalizeBoolean(configInput.enabled, current.enabled),
    orderExpireMinutes: typeof configInput.orderExpireMinutes === "number" && Number.isFinite(configInput.orderExpireMinutes)
      ? Math.max(5, Math.min(1440, Math.trunc(configInput.orderExpireMinutes)))
      : current.orderExpireMinutes,
    defaultCurrency: normalizeCurrency(configInput.defaultCurrency, current.defaultCurrency),
    defaultReturnPath: normalizePathOrUrl(configInput.defaultReturnPath, current.defaultReturnPath),
    paymentSuccessEmailNotificationEnabled: normalizeBoolean(configInput.paymentSuccessEmailNotificationEnabled, current.paymentSuccessEmailNotificationEnabled),
    paymentSuccessEmailRecipient: normalizeOptionalString(configInput.paymentSuccessEmailRecipient, current.paymentSuccessEmailRecipient, 160),
    topupEnabled: normalizeBoolean(configInput.topupEnabled, current.topupEnabled),
    topupPackages: normalizeTopupPackages(
      configInput.topupPackages,
      current.topupPackages,
      { allowEmpty: Array.isArray(configInput.topupPackages) },
    ),
    topupCustomAmountEnabled: normalizeBoolean(configInput.topupCustomAmountEnabled, current.topupCustomAmountEnabled),
    topupCustomMinAmountFen: typeof configInput.topupCustomMinAmountFen === "number" && Number.isFinite(configInput.topupCustomMinAmountFen)
      ? Math.max(100, Math.min(100_000_000, Math.trunc(configInput.topupCustomMinAmountFen)))
      : current.topupCustomMinAmountFen,
    topupCustomMaxAmountFen: typeof configInput.topupCustomMaxAmountFen === "number" && Number.isFinite(configInput.topupCustomMaxAmountFen)
      ? Math.max(100, Math.min(100_000_000, Math.trunc(configInput.topupCustomMaxAmountFen)))
      : current.topupCustomMaxAmountFen,
    topupCustomPointsPerYuan: typeof configInput.topupCustomPointsPerYuan === "number" && Number.isFinite(configInput.topupCustomPointsPerYuan)
      ? Math.max(1, Math.min(1_000_000, Math.trunc(configInput.topupCustomPointsPerYuan)))
      : current.topupCustomPointsPerYuan,
    channels,
    routes,
    alipay: {
      sandbox: normalizeBoolean(alipayConfigInput.sandbox, current.alipay.sandbox),
      signMode: normalizeSignMode(alipayConfigInput.signMode, current.alipay.signMode),
      keyType: normalizeKeyType(alipayConfigInput.keyType, current.alipay.keyType),
      appId: normalizeOptionalString(alipayConfigInput.appId, current.alipay.appId, 64),
      sellerId: normalizeOptionalString(alipayConfigInput.sellerId, current.alipay.sellerId, 64),
      returnPath: normalizePathOrUrl(alipayConfigInput.returnPath, current.alipay.returnPath),
      notifyPath: normalizePathOrUrl(alipayConfigInput.notifyPath, current.alipay.notifyPath),
      privateKey: current.alipay.privateKey,
      alipayPublicKey: current.alipay.alipayPublicKey,
      appCertContent: current.alipay.appCertContent,
      alipayPublicCertContent: current.alipay.alipayPublicCertContent,
      alipayRootCertContent: current.alipay.alipayRootCertContent,
      privateKeyConfigured: current.alipay.privateKeyConfigured,
      alipayPublicKeyConfigured: current.alipay.alipayPublicKeyConfigured,
      appCertConfigured: current.alipay.appCertConfigured,
      alipayPublicCertConfigured: current.alipay.alipayPublicCertConfigured,
      alipayRootCertConfigured: current.alipay.alipayRootCertConfigured,
    },
    epay: current.epay,
    stripe: current.stripe,
    crypto: current.crypto,
  }

  const secretUpdates = {
    privateKey: normalizeNullableSecret(secretInput.privateKey),
    alipayPublicKey: normalizeNullableSecret(secretInput.alipayPublicKey),
    appCertContent: normalizeNullableSecret(secretInput.appCertContent),
    alipayPublicCertContent: normalizeNullableSecret(secretInput.alipayPublicCertContent),
    alipayRootCertContent: normalizeNullableSecret(secretInput.alipayRootCertContent),
  }

  const clearSecretFlags = {
    privateKey: normalizeBoolean(secretInput.clearPrivateKey, false),
    alipayPublicKey: normalizeBoolean(secretInput.clearAlipayPublicKey, false),
    appCertContent: normalizeBoolean(secretInput.clearAppCertContent, false),
    alipayPublicCertContent: normalizeBoolean(secretInput.clearAlipayPublicCertContent, false),
    alipayRootCertContent: normalizeBoolean(secretInput.clearAlipayRootCertContent, false),
  }

  nextConfig.alipay.privateKey = clearSecretFlags.privateKey
    ? null
    : (secretUpdates.privateKey || current.alipay.privateKey)
  nextConfig.alipay.alipayPublicKey = clearSecretFlags.alipayPublicKey
    ? null
    : (secretUpdates.alipayPublicKey || current.alipay.alipayPublicKey)
  nextConfig.alipay.appCertContent = clearSecretFlags.appCertContent
    ? null
    : (secretUpdates.appCertContent || current.alipay.appCertContent)
  nextConfig.alipay.alipayPublicCertContent = clearSecretFlags.alipayPublicCertContent
    ? null
    : (secretUpdates.alipayPublicCertContent || current.alipay.alipayPublicCertContent)
  nextConfig.alipay.alipayRootCertContent = clearSecretFlags.alipayRootCertContent
    ? null
    : (secretUpdates.alipayRootCertContent || current.alipay.alipayRootCertContent)
  nextConfig.alipay.privateKeyConfigured = Boolean(nextConfig.alipay.privateKey)
  nextConfig.alipay.alipayPublicKeyConfigured = Boolean(nextConfig.alipay.alipayPublicKey)
  nextConfig.alipay.appCertConfigured = Boolean(nextConfig.alipay.appCertContent)
  nextConfig.alipay.alipayPublicCertConfigured = Boolean(nextConfig.alipay.alipayPublicCertContent)
  nextConfig.alipay.alipayRootCertConfigured = Boolean(nextConfig.alipay.alipayRootCertContent)

  if (nextConfig.topupCustomMaxAmountFen < nextConfig.topupCustomMinAmountFen) {
    apiError(400, "自定义充值最大金额不能小于最小金额")
  }

  assertRuntimeConfig(nextConfig)

  return {
    record,
    config: nextConfig,
  }
}

async function persistResolvedPaymentGatewayConfigDraft(resolved: ResolvedPaymentGatewayConfigDraft) {
  await prisma.siteSetting.update({
    where: { id: resolved.record.id },
    data: {
      appStateJson: mergePaymentGatewayAppState(resolved.record.appStateJson, resolved.config),
      sensitiveStateJson: mergePaymentGatewaySensitiveState(resolved.record.sensitiveStateJson, resolved.config),
    },
  })

  return getPaymentGatewayConfig()
}

export async function resolvePaymentGatewayBaseConfigDraftFromAdminInput(body: JsonObject): Promise<ResolvedPaymentGatewayConfigDraft> {
  const [record, current, channelDefinitions] = await Promise.all([
    getOrCreatePaymentGatewaySettingsRecord(),
    getServerPaymentGatewayConfig(),
    listPaymentGatewayChannelDefinitions(),
  ])

  const rawConfig = body.config
  const configInput = isRecord(rawConfig) ? rawConfig : {}

  const channels = normalizeChannelToggles(
    configInput.channels,
    current.channels,
    channelDefinitions,
  )
  const routes = normalizeRouteRules(
    configInput.routes,
    current.routes,
    channelDefinitions,
    { allowEmpty: Array.isArray(configInput.routes) },
  )

  const nextConfig: ServerPaymentGatewayConfigData = {
    ...current,
    enabled: normalizeBoolean(configInput.enabled, current.enabled),
    orderExpireMinutes: typeof configInput.orderExpireMinutes === "number" && Number.isFinite(configInput.orderExpireMinutes)
      ? Math.max(5, Math.min(1440, Math.trunc(configInput.orderExpireMinutes)))
      : current.orderExpireMinutes,
    defaultCurrency: normalizeCurrency(configInput.defaultCurrency, current.defaultCurrency),
    defaultReturnPath: normalizePathOrUrl(configInput.defaultReturnPath, current.defaultReturnPath),
    paymentSuccessEmailNotificationEnabled: normalizeBoolean(configInput.paymentSuccessEmailNotificationEnabled, current.paymentSuccessEmailNotificationEnabled),
    paymentSuccessEmailRecipient: normalizeOptionalString(configInput.paymentSuccessEmailRecipient, current.paymentSuccessEmailRecipient, 160),
    topupEnabled: normalizeBoolean(configInput.topupEnabled, current.topupEnabled),
    topupPackages: normalizeTopupPackages(
      configInput.topupPackages,
      current.topupPackages,
      { allowEmpty: Array.isArray(configInput.topupPackages) },
    ),
    topupCustomAmountEnabled: normalizeBoolean(configInput.topupCustomAmountEnabled, current.topupCustomAmountEnabled),
    topupCustomMinAmountFen: typeof configInput.topupCustomMinAmountFen === "number" && Number.isFinite(configInput.topupCustomMinAmountFen)
      ? Math.max(100, Math.min(100_000_000, Math.trunc(configInput.topupCustomMinAmountFen)))
      : current.topupCustomMinAmountFen,
    topupCustomMaxAmountFen: typeof configInput.topupCustomMaxAmountFen === "number" && Number.isFinite(configInput.topupCustomMaxAmountFen)
      ? Math.max(100, Math.min(100_000_000, Math.trunc(configInput.topupCustomMaxAmountFen)))
      : current.topupCustomMaxAmountFen,
    topupCustomPointsPerYuan: typeof configInput.topupCustomPointsPerYuan === "number" && Number.isFinite(configInput.topupCustomPointsPerYuan)
      ? Math.max(1, Math.min(1_000_000, Math.trunc(configInput.topupCustomPointsPerYuan)))
      : current.topupCustomPointsPerYuan,
    channels,
    routes,
  }

  if (nextConfig.topupCustomMaxAmountFen < nextConfig.topupCustomMinAmountFen) {
    apiError(400, "自定义充值最大金额不能小于最小金额")
  }

  assertRuntimeConfig(nextConfig)

  return {
    record,
    config: nextConfig,
  }
}

export async function resolvePaymentGatewayAlipayConfigDraftFromAdminInput(body: JsonObject): Promise<ResolvedPaymentGatewayConfigDraft> {
  const record = await getOrCreatePaymentGatewaySettingsRecord()
  const current = await getServerPaymentGatewayConfig()

  const rawConfig = body.config
  const rawSecret = body.secret
  const configInput = isRecord(rawConfig) ? rawConfig : {}
  const secretInput = isRecord(rawSecret) ? rawSecret : {}
  const alipayConfigInput = isRecord(configInput.alipay) ? configInput.alipay : {}

  const nextConfig: ServerPaymentGatewayConfigData = {
    ...current,
    alipay: {
      ...current.alipay,
      sandbox: normalizeBoolean(alipayConfigInput.sandbox, current.alipay.sandbox),
      signMode: normalizeSignMode(alipayConfigInput.signMode, current.alipay.signMode),
      keyType: normalizeKeyType(alipayConfigInput.keyType, current.alipay.keyType),
      appId: normalizeOptionalString(alipayConfigInput.appId, current.alipay.appId, 64),
      sellerId: normalizeOptionalString(alipayConfigInput.sellerId, current.alipay.sellerId, 64),
      returnPath: normalizePathOrUrl(alipayConfigInput.returnPath, current.alipay.returnPath),
      notifyPath: normalizePathOrUrl(alipayConfigInput.notifyPath, current.alipay.notifyPath),
    },
  }

  const secretUpdates = {
    privateKey: normalizeNullableSecret(secretInput.privateKey),
    alipayPublicKey: normalizeNullableSecret(secretInput.alipayPublicKey),
    appCertContent: normalizeNullableSecret(secretInput.appCertContent),
    alipayPublicCertContent: normalizeNullableSecret(secretInput.alipayPublicCertContent),
    alipayRootCertContent: normalizeNullableSecret(secretInput.alipayRootCertContent),
  }

  const clearSecretFlags = {
    privateKey: normalizeBoolean(secretInput.clearPrivateKey, false),
    alipayPublicKey: normalizeBoolean(secretInput.clearAlipayPublicKey, false),
    appCertContent: normalizeBoolean(secretInput.clearAppCertContent, false),
    alipayPublicCertContent: normalizeBoolean(secretInput.clearAlipayPublicCertContent, false),
    alipayRootCertContent: normalizeBoolean(secretInput.clearAlipayRootCertContent, false),
  }

  nextConfig.alipay.privateKey = clearSecretFlags.privateKey
    ? null
    : (secretUpdates.privateKey || current.alipay.privateKey)
  nextConfig.alipay.alipayPublicKey = clearSecretFlags.alipayPublicKey
    ? null
    : (secretUpdates.alipayPublicKey || current.alipay.alipayPublicKey)
  nextConfig.alipay.appCertContent = clearSecretFlags.appCertContent
    ? null
    : (secretUpdates.appCertContent || current.alipay.appCertContent)
  nextConfig.alipay.alipayPublicCertContent = clearSecretFlags.alipayPublicCertContent
    ? null
    : (secretUpdates.alipayPublicCertContent || current.alipay.alipayPublicCertContent)
  nextConfig.alipay.alipayRootCertContent = clearSecretFlags.alipayRootCertContent
    ? null
    : (secretUpdates.alipayRootCertContent || current.alipay.alipayRootCertContent)
  nextConfig.alipay.privateKeyConfigured = Boolean(nextConfig.alipay.privateKey)
  nextConfig.alipay.alipayPublicKeyConfigured = Boolean(nextConfig.alipay.alipayPublicKey)
  nextConfig.alipay.appCertConfigured = Boolean(nextConfig.alipay.appCertContent)
  nextConfig.alipay.alipayPublicCertConfigured = Boolean(nextConfig.alipay.alipayPublicCertContent)
  nextConfig.alipay.alipayRootCertConfigured = Boolean(nextConfig.alipay.alipayRootCertContent)

  assertRuntimeConfig(nextConfig)

  return {
    record,
    config: nextConfig,
  }
}

export async function resolvePaymentGatewayEpayConfigDraftFromAdminInput(body: JsonObject): Promise<ResolvedPaymentGatewayConfigDraft> {
  const record = await getOrCreatePaymentGatewaySettingsRecord()
  const current = await getServerPaymentGatewayConfig()

  const rawConfig = body.config
  const rawSecret = body.secret
  const configInput = isRecord(rawConfig) ? rawConfig : {}
  const secretInput = isRecord(rawSecret) ? rawSecret : {}
  const epayConfigInput = isRecord(configInput.epay) ? configInput.epay : {}

  const nextConfig: ServerPaymentGatewayConfigData = {
    ...current,
    epay: {
      ...current.epay,
      merchantId: normalizeOptionalString(epayConfigInput.merchantId, current.epay.merchantId, 32),
      returnPath: normalizePathOrUrl(epayConfigInput.returnPath, current.epay.returnPath),
      notifyPath: normalizePathOrUrl(epayConfigInput.notifyPath, current.epay.notifyPath),
    },
  }
  const keyUpdate = normalizeNullableSecret(secretInput.key)
  nextConfig.epay.key = normalizeBoolean(secretInput.clearKey, false)
    ? null
    : (keyUpdate || current.epay.key)
  nextConfig.epay.keyConfigured = Boolean(nextConfig.epay.key)

  assertRuntimeConfig(nextConfig)

  return {
    record,
    config: nextConfig,
  }
}

export async function resolvePaymentGatewayStripeConfigDraftFromAdminInput(body: JsonObject): Promise<ResolvedPaymentGatewayConfigDraft> {
  const record = await getOrCreatePaymentGatewaySettingsRecord()
  const current = await getServerPaymentGatewayConfig()

  const rawConfig = body.config
  const rawSecret = body.secret
  const configInput = isRecord(rawConfig) ? rawConfig : {}
  const secretInput = isRecord(rawSecret) ? rawSecret : {}
  const stripeConfigInput = isRecord(configInput.stripe) ? configInput.stripe : {}

  const nextConfig: ServerPaymentGatewayConfigData = {
    ...current,
    stripe: {
      ...current.stripe,
      returnPath: normalizePathOrUrl(stripeConfigInput.returnPath, current.stripe.returnPath),
      notifyPath: normalizePathOrUrl(stripeConfigInput.notifyPath, current.stripe.notifyPath),
    },
  }
  nextConfig.stripe.secretKey = normalizeBoolean(secretInput.clearSecretKey, false)
    ? null
    : (normalizeNullableSecret(secretInput.secretKey) || current.stripe.secretKey)
  nextConfig.stripe.webhookSecret = normalizeBoolean(secretInput.clearWebhookSecret, false)
    ? null
    : (normalizeNullableSecret(secretInput.webhookSecret) || current.stripe.webhookSecret)
  nextConfig.stripe.secretKeyConfigured = Boolean(nextConfig.stripe.secretKey)
  nextConfig.stripe.webhookSecretConfigured = Boolean(nextConfig.stripe.webhookSecret)

  assertRuntimeConfig(nextConfig)

  return {
    record,
    config: nextConfig,
  }
}

export async function resolvePaymentGatewayCryptoConfigDraftFromAdminInput(body: JsonObject): Promise<ResolvedPaymentGatewayConfigDraft> {
  const record = await getOrCreatePaymentGatewaySettingsRecord()
  const current = await getServerPaymentGatewayConfig()
  const configInput = isRecord(body.config) ? body.config : {}
  const secretInput = isRecord(body.secret) ? body.secret : {}
  const cryptoConfigInput = isRecord(configInput.crypto) ? configInput.crypto : {}
  const secretCryptoInput = isRecord(secretInput.crypto) ? secretInput.crypto : {}
  const rawNetworkConfigs = Array.isArray(cryptoConfigInput.networks) ? cryptoConfigInput.networks : []
  const networkConfigMap = new Map(
    rawNetworkConfigs.filter(isRecord).map((item) => [item.networkCode, item]),
  )
  const rawSensitiveNetworks = isRecord(secretCryptoInput.networks) ? secretCryptoInput.networks : {}

  const nextConfig: ServerPaymentGatewayConfigData = {
    ...current,
    crypto: {
      ...current.crypto,
      usdtCnyRate: normalizeCryptoRate(cryptoConfigInput.usdtCnyRate, current.crypto.usdtCnyRate),
      usdcCnyRate: normalizeCryptoRate(cryptoConfigInput.usdcCnyRate, current.crypto.usdcCnyRate),
      networks: current.crypto.networks.map((network) => {
        const networkInput = networkConfigMap.get(network.networkCode) ?? {}
        const sensitiveNetworkInput = rawSensitiveNetworks[network.networkCode]
        const sensitiveInput = isRecord(sensitiveNetworkInput)
          ? sensitiveNetworkInput
          : {}
        const apiKeyUpdate = normalizeNullableSecret(sensitiveInput.apiKey)
        const clearReceiveAddress = normalizeBoolean(sensitiveInput.clearReceiveAddress, false)
        const clearRpcUrl = normalizeBoolean(sensitiveInput.clearRpcUrl, false)

        return {
          ...network,
          enabled: normalizeBoolean(networkInput.enabled, network.enabled),
          receiveAddress: clearReceiveAddress
            ? ""
            : normalizeOptionalString(sensitiveInput.receiveAddress, network.receiveAddress, 200),
          rpcUrl: clearRpcUrl
            ? ""
            : normalizeOptionalString(sensitiveInput.rpcUrl, network.rpcUrl, 1000),
          apiKey: normalizeBoolean(sensitiveInput.clearApiKey, false)
            ? null
            : (apiKeyUpdate || network.apiKey),
          receiveAddressConfigured: clearReceiveAddress
            ? false
            : Boolean(normalizeOptionalString(sensitiveInput.receiveAddress, network.receiveAddress, 200)),
          rpcUrlConfigured: clearRpcUrl
            ? false
            : Boolean(normalizeOptionalString(sensitiveInput.rpcUrl, network.rpcUrl, 1000)),
          apiKeyConfigured: Boolean(normalizeBoolean(sensitiveInput.clearApiKey, false) ? null : apiKeyUpdate || network.apiKey),
        }
      }),
    },
  }

  assertRuntimeConfig(nextConfig)

  return {
    record,
    config: nextConfig,
  }
}

export async function updatePaymentGatewayConfigFromAdminInput(body: JsonObject) {
  await ensureCanManagePaymentGatewayConfig()

  return persistResolvedPaymentGatewayConfigDraft(await resolvePaymentGatewayConfigDraftFromAdminInput(body))
}

export async function updatePaymentGatewayBaseConfigFromAdminInput(body: JsonObject) {
  await ensureCanManagePaymentGatewayConfig()

  return persistResolvedPaymentGatewayConfigDraft(await resolvePaymentGatewayBaseConfigDraftFromAdminInput(body))
}

export async function updatePaymentGatewayAlipayConfigFromAdminInput(body: JsonObject) {
  await ensureCanManagePaymentGatewayConfig()

  return persistResolvedPaymentGatewayConfigDraft(await resolvePaymentGatewayAlipayConfigDraftFromAdminInput(body))
}

export async function updatePaymentGatewayEpayConfigFromAdminInput(body: JsonObject) {
  await ensureCanManagePaymentGatewayConfig()

  return persistResolvedPaymentGatewayConfigDraft(await resolvePaymentGatewayEpayConfigDraftFromAdminInput(body))
}

export async function updatePaymentGatewayStripeConfigFromAdminInput(body: JsonObject) {
  await ensureCanManagePaymentGatewayConfig()

  return persistResolvedPaymentGatewayConfigDraft(await resolvePaymentGatewayStripeConfigDraftFromAdminInput(body))
}

export async function updatePaymentGatewayCryptoConfigFromAdminInput(body: JsonObject) {
  await ensureCanManagePaymentGatewayConfig()

  return persistResolvedPaymentGatewayConfigDraft(await resolvePaymentGatewayCryptoConfigDraftFromAdminInput(body))
}
