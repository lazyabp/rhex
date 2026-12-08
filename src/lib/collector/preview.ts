import "server-only"

import { getCollectorProxyConfig } from "@/lib/collector-proxy-config"
import { collectTelegram, normalizeTelegramUrl } from "@/lib/collector/telegram"
import { collectWebsite } from "@/lib/collector/website"

export interface CollectorPreviewItem {
  title: string
  canonicalUrl: string | null
  content: string
}

export interface CollectorPreviewResult {
  fetchedCount: number
  items: CollectorPreviewItem[]
  proxyEnabled: boolean
  proxyCount: number
  durationMs: number
}

export async function buildCollectorPreview(input: {
  type: "TELEGRAM" | "WEBSITE"
  url: string
  limit: number
}): Promise<CollectorPreviewResult> {
  const proxy = await getCollectorProxyConfig()
  const startedAt = Date.now()

  try {
    const url = input.type === "TELEGRAM"
      ? normalizeTelegramUrl(input.url)
      : input.url.trim()

    if (!url || (input.type === "WEBSITE" && !/^https?:\/\//i.test(url))) {
      throw new Error("来源 URL 不合法")
    }

    const limit = Math.max(1, Math.min(50, input.limit))
    const items = input.type === "TELEGRAM"
      ? await collectTelegram({ url, limit })
      : await collectWebsite({ url, limit })

    return {
      fetchedCount: items.length,
      items: items.slice(0, 5).map((item) => ({
        title: item.title,
        canonicalUrl: item.canonicalUrl,
        content: item.content.slice(0, 160),
      })),
      proxyEnabled: proxy.enabled,
      proxyCount: proxy.proxyCount,
      durationMs: Date.now() - startedAt,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const proxyState = proxy.enabled
      ? `代理已启用（${proxy.proxyCount} 个地址）`
      : "代理未启用"
    throw new Error(`${message}；当前${proxyState}`)
  }
}
