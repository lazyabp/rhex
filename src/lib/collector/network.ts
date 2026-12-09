import "server-only"

import { getServerCollectorProxyConfig } from "@/lib/collector-proxy-config"
import { safeOutboundFetch } from "@/lib/safe-outbound-http"

type CollectorFetchInit = Omit<RequestInit, "redirect"> & {
  redirect?: "manual"
}

const PROXY_BATCH_SIZE = 5

let proxyCursor = 0

function withTimeout(signals: Array<AbortSignal | null | undefined>, timeoutMs: number) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const active = signals.filter((signal): signal is AbortSignal => Boolean(signal))
  const aborted = [timeoutSignal, ...active].find((signal) => signal.aborted)
  if (aborted) return aborted
  if (active.length === 0) return timeoutSignal
  return AbortSignal.any([timeoutSignal, ...active])
}

function isRetryableStatus(status: number) {
  return status === 403 || status === 429 || status >= 500
}

async function drainResponse(response: Response) {
  try {
    await response.body?.cancel()
  } catch {
    // Ignore body cleanup errors; the next proxy attempt can still continue.
  }
}

export async function collectorFetch(
  input: string | URL,
  init: CollectorFetchInit = {},
  options: { timeoutMs?: number } = {},
) {
  const config = await getServerCollectorProxyConfig()
  const timeoutMs = options.timeoutMs ?? config.timeoutMs
  const proxies = config.enabled ? config.urls : []

  if (proxies.length === 0) {
    return safeOutboundFetch(input, {
      ...init,
      signal: withTimeout([init.signal], timeoutMs),
    })
  }

  const start = proxyCursor % proxies.length
  const ordered = [...proxies.slice(start), ...proxies.slice(0, start)]
  proxyCursor = (proxyCursor + 1) % proxies.length

  let lastError: unknown = null

  for (let offset = 0; offset < ordered.length; offset += PROXY_BATCH_SIZE) {
    if (init.signal?.aborted) {
      throw init.signal.reason ?? new DOMException("The operation was aborted", "AbortError")
    }

    const batch = ordered.slice(offset, offset + PROXY_BATCH_SIZE)
    const attempts = batch.map(async (proxy) => {
      const response = await safeOutboundFetch(input, {
        ...init,
        proxy,
        signal: withTimeout([init.signal], timeoutMs),
      })
      if (isRetryableStatus(response.status)) {
        await drainResponse(response)
        throw new Error(`采集请求失败：HTTP ${response.status}`)
      }
      return response
    })

    try {
      return await Promise.any(attempts)
    } catch (error) {
      lastError = error
    }
  }

  const reason = lastError instanceof AggregateError
    ? Array.from(new Set(lastError.errors.map((error) => error instanceof Error ? error.message : String(error)))).join("；")
    : lastError instanceof Error
      ? lastError.message
      : "未知错误"

  throw new Error(`网络请求失败：${reason}`)
}
