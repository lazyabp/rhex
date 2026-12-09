import "server-only"

import { apiError, type JsonObject } from "@/lib/api-route"
import { getAiAppConfig, isRecord, updateAiAppConfig } from "@/lib/ai/config"
import { normalizeProxyUrl } from "@/lib/safe-outbound-http"

const COLLECTOR_PROXY_APP_KEY = "app.collector.proxy"
const COLLECTOR_PROXY_SENSITIVE_KEY = "collectorProxyConfig"

const DEFAULTS = {
  enabled: false,
  timeoutMs: 30_000,
}

const MAX_PROXIES = 20
const MAX_URL_LENGTH = 500

export interface ServerCollectorProxyConfigData {
  enabled: boolean
  timeoutMs: number
  urls: string[]
}

export interface CollectorProxyConfigData {
  enabled: boolean
  timeoutMs: number
  proxyConfigured: boolean
  proxyCount: number
  proxyUrls: string[]
}

function normalizeBoolean(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") return value
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase()
    if (["1", "true", "yes", "on"].includes(normalized)) return true
    if (["0", "false", "no", "off"].includes(normalized)) return false
  }
  return fallback
}

function normalizeInt(value: unknown, fallback: number, min: number, max: number) {
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value ?? "").trim())
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(parsed)))
}

export function normalizeCollectorProxyUrls(value: unknown): string[] {
  const candidates = Array.isArray(value)
    ? value
    : typeof value === "string" && value.trim()
      ? value.split(/\r?\n/)
      : []
  const seen = new Set<string>()
  const urls: string[] = []

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue
    const url = candidate.trim()
    if (!url || url.length > MAX_URL_LENGTH || !normalizeProxyUrl(url)) continue
    if (seen.has(url)) continue
    seen.add(url)
    urls.push(url)
    if (urls.length >= MAX_PROXIES) break
  }

  return urls
}

function resolveProxyUrls(
  appStateEntry: Record<string, unknown> | null,
  sensitiveEntry: Record<string, unknown>,
): string[] {
  const appStateUrls = normalizeCollectorProxyUrls(appStateEntry?.urls)
  if (appStateUrls.length > 0) {
    return appStateUrls
  }
  return normalizeCollectorProxyUrls(sensitiveEntry.urls)
}

function normalizeConfig(entry: Record<string, unknown> | null, urls: string[]): ServerCollectorProxyConfigData {
  const cfg = entry ?? {}
  return {
    enabled: normalizeBoolean(cfg.enabled, DEFAULTS.enabled),
    timeoutMs: normalizeInt(cfg.timeoutMs, DEFAULTS.timeoutMs, 5_000, 120_000),
    urls,
  }
}

export async function getServerCollectorProxyConfig(): Promise<ServerCollectorProxyConfigData> {
  const snapshot = await getAiAppConfig(COLLECTOR_PROXY_APP_KEY, {
    sensitiveKey: COLLECTOR_PROXY_SENSITIVE_KEY,
  })
  const { appStateEntry } = snapshot
  const urls = resolveProxyUrls(appStateEntry, snapshot.sensitiveEntry)
  return normalizeConfig(appStateEntry, urls)
}

export async function getCollectorProxyConfig(): Promise<CollectorProxyConfigData> {
  const { urls, enabled, timeoutMs } = await getServerCollectorProxyConfig()
  return {
    enabled,
    timeoutMs,
    proxyConfigured: urls.length > 0,
    proxyCount: urls.length,
    proxyUrls: urls,
  }
}

export async function updateCollectorProxyConfigFromAdminInput(body: JsonObject) {
  const snapshot = await getAiAppConfig(COLLECTOR_PROXY_APP_KEY, {
    sensitiveKey: COLLECTOR_PROXY_SENSITIVE_KEY,
  })
  const input = isRecord(body.networkProxyConfig)
    ? body.networkProxyConfig
    : isRecord(body.collectorProxyConfig)
      ? body.collectorProxyConfig
      : body
  const secretInput = isRecord(body.secret) ? body.secret : {}
  const current = normalizeConfig(
    snapshot.appStateEntry,
    resolveProxyUrls(snapshot.appStateEntry, snapshot.sensitiveEntry),
  )

  const clearProxyUrls = body.clearProxyUrls === true || secretInput.clearProxyUrls === true
  let urls = current.urls

  if (clearProxyUrls) {
    urls = []
  } else if (Object.prototype.hasOwnProperty.call(secretInput, "proxyUrls")) {
    const raw = secretInput.proxyUrls
    const hasInput = Array.isArray(raw)
      ? raw.length > 0
      : typeof raw === "string" && raw.trim().length > 0

    if (hasInput) {
      const parsed = normalizeCollectorProxyUrls(raw)
      if (parsed.length === 0) {
        apiError(400, "网络代理地址无效，仅支持 http/https/socks5 代理")
      }
      urls = parsed
    }
  }

  const next = normalizeConfig({
    enabled: input.enabled ?? current.enabled,
    timeoutMs: input.timeoutMs ?? current.timeoutMs,
  }, urls)

  if (next.enabled && next.urls.length === 0) {
    apiError(400, "启用网络代理前请先配置至少一个代理地址")
  }

  await updateAiAppConfig(COLLECTOR_PROXY_APP_KEY, {
    record: snapshot.record,
    sensitiveKey: COLLECTOR_PROXY_SENSITIVE_KEY,
    appStateEntry: {
      ...(snapshot.appStateEntry ?? {}),
      enabled: next.enabled,
      timeoutMs: next.timeoutMs,
      urls: next.urls,
    },
  })

  // Proxy URLs are intentionally stored in plain app state so administrators can
  // review and edit them. Clear any legacy copy from sensitive state.
  await updateAiAppConfig(COLLECTOR_PROXY_APP_KEY, {
    record: snapshot.record,
    sensitiveKey: COLLECTOR_PROXY_SENSITIVE_KEY,
    sensitiveEntry: null,
  })

  return getCollectorProxyConfig()
}
