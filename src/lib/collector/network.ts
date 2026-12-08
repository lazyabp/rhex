import "server-only"

import { getServerCollectorProxyConfig } from "@/lib/collector-proxy-config"
import { safeOutboundFetch } from "@/lib/safe-outbound-http"

type CollectorFetchInit = Omit<RequestInit, "redirect"> & {
  redirect?: "manual"
}

let proxyCursor = 0

function combineSignals(signal: AbortSignal | null | undefined, timeoutMs: number) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  if (!signal) return timeoutSignal
  if (signal.aborted) return signal
  return AbortSignal.any([signal, timeoutSignal])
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
      signal: combineSignals(init.signal, timeoutMs),
    })
  }

  const start = proxyCursor % proxies.length
  const ordered = [...proxies.slice(start), ...proxies.slice(0, start)]
  proxyCursor = (proxyCursor + 1) % proxies.length

  let lastError: unknown = null

  for (const proxy of ordered) {
    try {
      const response = await safeOutboundFetch(input, {
        ...init,
        proxy,
        signal: combineSignals(init.signal, timeoutMs),
      })

      if (!isRetryableStatus(response.status)) {
        return response
      }

      await drainResponse(response)
      lastError = new Error(`采集请求失败：HTTP ${response.status}`)
    } catch (error) {
      lastError = error
    }
  }

  throw lastError instanceof Error ? lastError : new Error("采集请求失败")
}
