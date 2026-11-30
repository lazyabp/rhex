export const PAYMENT_GATEWAY_APP_KEY = "app.payment-gateway"
export const PAYMENT_GATEWAY_SENSITIVE_KEY = "paymentGatewayConfig"
export const SITE_SETTINGS_SENSITIVE_KEY = "__siteSensitiveSettings"

export const PAYMENT_GATEWAY_CLIENT_TYPES = [
  "ANY",
  "WEB_DESKTOP",
  "WEB_MOBILE",
  "QR_CODE",
  "APP",
  "MINI_APP",
] as const

export type PaymentGatewayClientType = (typeof PAYMENT_GATEWAY_CLIENT_TYPES)[number]

export const PAYMENT_GATEWAY_SIGN_MODES = [
  "PUBLIC_KEY",
  "CERT",
] as const

export type PaymentGatewaySignMode = (typeof PAYMENT_GATEWAY_SIGN_MODES)[number]

export const PAYMENT_GATEWAY_KEY_TYPES = [
  "PKCS1",
  "PKCS8",
] as const

export type PaymentGatewayKeyType = (typeof PAYMENT_GATEWAY_KEY_TYPES)[number]
export type PaymentGatewayChannelCode = string
export type PaymentGatewayProviderCode = string
export type PaymentGatewayPresentationType = "HTML_FORM" | "QR_CODE" | "REDIRECT"

export const PAYMENT_CRYPTO_NETWORK_CODES = [
  "TRON_TRON20",
  "ETHEREUM_ERC20",
  "BSC_BEP20",
  "POLYGON",
  "SOLANA",
] as const

export type PaymentCryptoNetworkCode = (typeof PAYMENT_CRYPTO_NETWORK_CODES)[number]

export interface PaymentGatewayCheckoutMethodOption {
  id: string
  providerCode: string
  channelCode: string
  label: string
  description: string
  presentationType: PaymentGatewayPresentationType
  checkoutClientType: PaymentGatewayClientType
}

export interface PaymentGatewayRouteRule {
  id: string
  scene: string
  description: string
  clientType: PaymentGatewayClientType
  providerCode: string
  channelCode: string
  priority: number
  enabled: boolean
}

export interface PaymentGatewayTopupPackage {
  id: string
  title: string
  amountFen: number
  points: number
  bonusPoints: number
  enabled: boolean
  sortOrder: number
}

export interface PaymentGatewayChannelToggle {
  channelCode: string
  enabled: boolean
}

export interface PaymentGatewayChannelDefinition {
  channelCode: string
  providerCode: string
  label: string
  description: string
  clientTypes: PaymentGatewayClientType[]
  presentationType: PaymentGatewayPresentationType
}

export interface PaymentGatewayProviderAdminEntry {
  code: string
  label: string
  description: string
  source: "builtin" | "addon"
  addonId?: string | null
  settingsHref?: string | null
  settingsLabel?: string | null
}

export interface PaymentGatewayAlipayConfigData {
  sandbox: boolean
  signMode: PaymentGatewaySignMode
  keyType: PaymentGatewayKeyType
  appId: string
  sellerId: string
  returnPath: string
  notifyPath: string
  privateKeyConfigured: boolean
  alipayPublicKeyConfigured: boolean
  appCertConfigured: boolean
  alipayPublicCertConfigured: boolean
  alipayRootCertConfigured: boolean
}

export interface ServerPaymentGatewayAlipayConfigData extends PaymentGatewayAlipayConfigData {
  privateKey: string | null
  alipayPublicKey: string | null
  appCertContent: string | null
  alipayPublicCertContent: string | null
  alipayRootCertContent: string | null
}

export interface PaymentGatewayEpayConfigData {
  merchantId: string
  returnPath: string
  notifyPath: string
  keyConfigured: boolean
}

export interface ServerPaymentGatewayEpayConfigData extends PaymentGatewayEpayConfigData {
  key: string | null
}

export interface PaymentGatewayStripeConfigData {
  returnPath: string
  notifyPath: string
  secretKeyConfigured: boolean
  webhookSecretConfigured: boolean
}

export interface ServerPaymentGatewayStripeConfigData extends PaymentGatewayStripeConfigData {
  secretKey: string | null
  webhookSecret: string | null
}

export interface PaymentGatewayCryptoNetworkConfigData {
  networkCode: PaymentCryptoNetworkCode
  enabled: boolean
  receiveAddressConfigured: boolean
  rpcUrlConfigured: boolean
  apiKeyConfigured: boolean
}

export interface ServerPaymentGatewayCryptoNetworkConfigData extends PaymentGatewayCryptoNetworkConfigData {
  receiveAddress: string
  rpcUrl: string
  apiKey: string | null
}

export interface PaymentGatewayCryptoConfigData {
  usdtCnyRate: string
  usdcCnyRate: string
  networks: PaymentGatewayCryptoNetworkConfigData[]
}

export interface ServerPaymentGatewayCryptoConfigData extends Omit<PaymentGatewayCryptoConfigData, "networks"> {
  networks: ServerPaymentGatewayCryptoNetworkConfigData[]
}

export interface PaymentGatewayCryptoPaymentDetails {
  networkCode: PaymentCryptoNetworkCode
  asset: "USDT" | "USDC"
  tokenAddress: string
  receiveAddress: string
  amount: string
  expiresAt: string
}

export interface PaymentGatewayConfigData {
  enabled: boolean
  orderExpireMinutes: number
  defaultCurrency: string
  defaultReturnPath: string
  paymentSuccessEmailNotificationEnabled: boolean
  paymentSuccessEmailRecipient: string
  topupEnabled: boolean
  topupPackages: PaymentGatewayTopupPackage[]
  topupCustomAmountEnabled: boolean
  topupCustomMinAmountFen: number
  topupCustomMaxAmountFen: number
  topupCustomPointsPerYuan: number
  channels: PaymentGatewayChannelToggle[]
  routes: PaymentGatewayRouteRule[]
  alipay: PaymentGatewayAlipayConfigData
  epay: PaymentGatewayEpayConfigData
  stripe: PaymentGatewayStripeConfigData
  crypto: PaymentGatewayCryptoConfigData
}

export interface ServerPaymentGatewayConfigData extends Omit<PaymentGatewayConfigData, "alipay" | "epay" | "stripe" | "crypto"> {
  alipay: ServerPaymentGatewayAlipayConfigData
  epay: ServerPaymentGatewayEpayConfigData
  stripe: ServerPaymentGatewayStripeConfigData
  crypto: ServerPaymentGatewayCryptoConfigData
}

export interface PaymentGatewayCheckoutPresentation {
  type: PaymentGatewayPresentationType
  html?: string
  qrCode?: string
  redirectUrl?: string
  cryptoPayment?: PaymentGatewayCryptoPaymentDetails
}

export interface PaymentGatewayCheckoutResult {
  orderId: string
  merchantOrderNo: string
  status: string
  providerCode: string
  channelCode: string
  presentation: PaymentGatewayCheckoutPresentation
}

export interface PaymentGatewayAdminOrderItem {
  id: string
  merchantOrderNo: string
  bizScene: string
  bizOrderId: string | null
  subject: string
  amountFen: number
  currency: string
  clientType: string
  providerCode: string
  channelCode: string
  status: string
  fulfillmentStatus: string
  providerTradeNo: string | null
  lastErrorCode: string | null
  lastErrorMessage: string | null
  paidAt: string | null
  fulfilledAt: string | null
  createdAt: string
  userDisplayName: string
}

export interface PaymentGatewayAdminData {
  config: PaymentGatewayConfigData
  channelDefinitions: PaymentGatewayChannelDefinition[]
  providerEntries: PaymentGatewayProviderAdminEntry[]
  recentOrdersPagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
    hasPrevPage: boolean
    hasNextPage: boolean
  }
  recentOrders: PaymentGatewayAdminOrderItem[]
  clearableRecentOrderCount: number
}
