const SITE_SETTINGS_SENSITIVE_KEY = "__siteSensitiveSettings"

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function parseSensitiveStateRoot(raw: string | null | undefined): Record<string, unknown> {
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

function readSensitiveSiteSettingsState(raw: string | null | undefined) {
  const root = parseSensitiveStateRoot(raw)
  const state = root[SITE_SETTINGS_SENSITIVE_KEY]
  return isRecord(state) ? state : {}
}

export interface AuthProviderSensitiveConfig {
  githubClientId: string | null
  githubClientSecret: string | null
  googleClientId: string | null
  googleClientSecret: string | null
  passkeyRpId: string | null
  passkeyRpName: string | null
  passkeyOrigin: string | null
}

export interface CaptchaSensitiveConfig {
  turnstileSecretKey: string | null
}

export interface UploadStorageSensitiveConfig {
  accessKeyId: string | null
  secretAccessKey: string | null
}

export interface OpenApiSensitiveConfig {
  apiKeyHash: string | null
}

export interface CollectorAiSensitiveConfig {
  apiKey: string | null
}

export interface CollectorProxySensitiveConfig {
  urls: string[]
}

export interface SmsSensitiveConfig {
  aliyunAccessKeyId: string | null
  aliyunAccessKeySecret: string | null
  tencentSecretId: string | null
  tencentSecretKey: string | null
}

export interface ResendSensitiveConfig {
  apiKey: string | null
  from: string | null
}

export interface TelegramBotSensitiveConfig {
  botToken: string | null
}

function normalizeNullableString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

export function resolveAuthProviderSensitiveConfig(sensitiveStateJson?: string | null): AuthProviderSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const authProviderConfig = isRecord(state.authProviderConfig)
    ? state.authProviderConfig
    : {}

  return {
    githubClientId: normalizeNullableString(authProviderConfig.githubClientId),
    githubClientSecret: normalizeNullableString(authProviderConfig.githubClientSecret),
    googleClientId: normalizeNullableString(authProviderConfig.googleClientId),
    googleClientSecret: normalizeNullableString(authProviderConfig.googleClientSecret),
    passkeyRpId: normalizeNullableString(authProviderConfig.passkeyRpId),
    passkeyRpName: normalizeNullableString(authProviderConfig.passkeyRpName),
    passkeyOrigin: normalizeNullableString(authProviderConfig.passkeyOrigin),
  }
}

export function resolveCaptchaSensitiveConfig(sensitiveStateJson?: string | null): CaptchaSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const captchaConfig = isRecord(state.captchaConfig)
    ? state.captchaConfig
    : {}

  return {
    turnstileSecretKey: normalizeNullableString(captchaConfig.turnstileSecretKey),
  }
}

export function resolveUploadStorageSensitiveConfig(sensitiveStateJson?: string | null): UploadStorageSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const uploadStorageConfig = isRecord(state.uploadStorageConfig)
    ? state.uploadStorageConfig
    : {}

  return {
    accessKeyId: normalizeNullableString(uploadStorageConfig.accessKeyId),
    secretAccessKey: normalizeNullableString(uploadStorageConfig.secretAccessKey),
  }
}

export function resolveOpenApiSensitiveConfig(sensitiveStateJson?: string | null): OpenApiSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const openApiConfig = isRecord(state.openApiConfig) ? state.openApiConfig : {}

  return {
    apiKeyHash: normalizeNullableString(openApiConfig.apiKeyHash),
  }
}

export function resolveCollectorAiSensitiveConfig(sensitiveStateJson?: string | null): CollectorAiSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const config = isRecord(state.collectorAiConfig) ? state.collectorAiConfig : {}
  return { apiKey: normalizeNullableString(config.apiKey) }
}

export function mergeCollectorAiSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: CollectorAiSensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    collectorAiConfig: { apiKey: normalizeNullableString(input.apiKey) },
  }
  return JSON.stringify(root)
}

export function resolveCollectorProxySensitiveConfig(sensitiveStateJson?: string | null): CollectorProxySensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const config = isRecord(state.collectorProxyConfig) ? state.collectorProxyConfig : {}
  return {
    urls: Array.isArray(config.urls)
      ? config.urls.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      : [],
  }
}

export function mergeCollectorProxySensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: CollectorProxySensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    collectorProxyConfig: { urls: input.urls },
  }
  return JSON.stringify(root)
}

export function resolveSmsSensitiveConfig(sensitiveStateJson?: string | null): SmsSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const smsConfig = isRecord(state.smsConfig)
    ? state.smsConfig
    : {}

  return {
    aliyunAccessKeyId: normalizeNullableString(smsConfig.aliyunAccessKeyId),
    aliyunAccessKeySecret: normalizeNullableString(smsConfig.aliyunAccessKeySecret),
    tencentSecretId: normalizeNullableString(smsConfig.tencentSecretId),
    tencentSecretKey: normalizeNullableString(smsConfig.tencentSecretKey),
  }
}

export function resolveResendSensitiveConfig(sensitiveStateJson?: string | null): ResendSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const resendConfig = isRecord(state.resendConfig) ? state.resendConfig : {}

  return {
    apiKey: normalizeNullableString(resendConfig.apiKey),
    from: normalizeNullableString(resendConfig.from),
  }
}

export function mergeResendSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: ResendSensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    resendConfig: {
      apiKey: normalizeNullableString(input.apiKey),
      from: normalizeNullableString(input.from),
    },
  }

  return JSON.stringify(root)
}

export function resolveTelegramBotSensitiveConfig(sensitiveStateJson?: string | null): TelegramBotSensitiveConfig {
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const config = isRecord(state.telegramBotConfig) ? state.telegramBotConfig : {}

  return {
    botToken: normalizeNullableString(config.botToken),
  }
}

/**
 * `undefined` keeps the currently stored token, an empty string clears it,
 * and any non-empty string replaces it. The token is never returned to the UI.
 */
export function mergeTelegramBotSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  botToken: string | undefined | null,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)
  const current = normalizeNullableString(
    isRecord(state.telegramBotConfig) ? state.telegramBotConfig.botToken : null,
  )
  const next = botToken === undefined || botToken === null
    ? current
    : normalizeNullableString(botToken)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    telegramBotConfig: { botToken: next },
  }

  return JSON.stringify(root)
}

export function mergeAuthProviderSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: AuthProviderSensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    authProviderConfig: {
      githubClientId: normalizeNullableString(input.githubClientId),
      githubClientSecret: normalizeNullableString(input.githubClientSecret),
      googleClientId: normalizeNullableString(input.googleClientId),
      googleClientSecret: normalizeNullableString(input.googleClientSecret),
      passkeyRpId: normalizeNullableString(input.passkeyRpId),
      passkeyRpName: normalizeNullableString(input.passkeyRpName),
      passkeyOrigin: normalizeNullableString(input.passkeyOrigin),
    },
  }

  return JSON.stringify(root)
}

export function mergeCaptchaSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: CaptchaSensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    captchaConfig: {
      turnstileSecretKey: normalizeNullableString(input.turnstileSecretKey),
    },
  }

  return JSON.stringify(root)
}

export function mergeUploadStorageSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: UploadStorageSensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    uploadStorageConfig: {
      accessKeyId: normalizeNullableString(input.accessKeyId),
      secretAccessKey: normalizeNullableString(input.secretAccessKey),
    },
  }

  return JSON.stringify(root)
}

export function mergeOpenApiSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: OpenApiSensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    openApiConfig: {
      apiKeyHash: normalizeNullableString(input.apiKeyHash),
    },
  }

  return JSON.stringify(root)
}

export function mergeSmsSensitiveConfig(
  sensitiveStateJson: string | null | undefined,
  input: SmsSensitiveConfig,
) {
  const root = parseSensitiveStateRoot(sensitiveStateJson)
  const state = readSensitiveSiteSettingsState(sensitiveStateJson)

  root[SITE_SETTINGS_SENSITIVE_KEY] = {
    ...state,
    smsConfig: {
      aliyunAccessKeyId: normalizeNullableString(input.aliyunAccessKeyId),
      aliyunAccessKeySecret: normalizeNullableString(input.aliyunAccessKeySecret),
      tencentSecretId: normalizeNullableString(input.tencentSecretId),
      tencentSecretKey: normalizeNullableString(input.tencentSecretKey),
    },
  }

  return JSON.stringify(root)
}
