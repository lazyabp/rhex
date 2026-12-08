import { safeOutboundFetch } from "@/lib/safe-outbound-http"
import type { CollectorRawItem } from "@/lib/collector/rules"

const MESSAGE_SPLIT_PATTERN = /(<div class="tgme_widget_message_wrap[^"]*"[^>]*>)/i
const DATA_POST_PATTERN = /data-post="([^"]+)"/i
const TEXT_PATTERN = /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i
const IMAGE_PATTERN = /(?:background-image\s*:\s*url\(['"]?|src=['"])(https?:\/\/[^)'"\s]+)/gi
const VIDEO_PATTERN = /<video[^>]*\bsrc=["']([^"']+)["']/gi

function decodeEntities(value: string) {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .trim()
}

export function normalizeTelegramUrl(url: string) {
  const normalized = url.trim().replace(/\/+$/, "")
  const matched = normalized.match(/^https?:\/\/(?:www\.)?t\.me\/(?:s\/)?([A-Za-z0-9_]+)$/i)
  if (!matched) return null
  return `https://t.me/s/${matched[1]}`
}

export function parseTelegramHtml(html: string, limit: number): CollectorRawItem[] {
  const parts = html.split(MESSAGE_SPLIT_PATTERN)
  const items: CollectorRawItem[] = []

  for (let index = 1; index < parts.length; index += 2) {
    if (items.length >= limit) break

    const openTag = parts[index] ?? ""
    const block = parts[index + 1] ?? ""
    const dataPost = openTag.match(DATA_POST_PATTERN)?.[1] ?? ""
    const textMatch = block.match(TEXT_PATTERN)?.[1] ?? ""
    const content = decodeEntities(textMatch)
    if (!content) continue

    const imageUrls = Array.from(block.matchAll(IMAGE_PATTERN), (match) => match[1]).filter(Boolean)
    const videoUrls = Array.from(block.matchAll(VIDEO_PATTERN), (match) => match[1]).filter(Boolean)
    const externalId = dataPost.split("/").pop() ?? null

    items.push({
      externalId: externalId ? `tg:${externalId}` : null,
      canonicalUrl: dataPost ? `https://t.me/${dataPost}` : null,
      title: content.split("\n")[0].slice(0, 80) || "采集内容",
      content,
      contentHtml: textMatch,
      imageUrls,
      videoUrls,
      rawJson: { dataPost },
    })
  }

  return items
}

export async function collectTelegram(input: {
  url: string
  limit: number
  timeoutMs?: number
}) {
  const normalizedUrl = normalizeTelegramUrl(input.url)
  if (!normalizedUrl) {
    throw new Error("Telegram 频道 URL 不合法，请使用 https://t.me/频道名")
  }

  const response = await safeOutboundFetch(normalizedUrl, {
    signal: AbortSignal.timeout(input.timeoutMs ?? 15_000),
    headers: { "user-agent": "Mozilla/5.0 (compatible; RhexCollector/1.0)" },
  })
  if (!response.ok) {
    throw new Error(`Telegram 频道抓取失败：HTTP ${response.status}`)
  }

  return parseTelegramHtml(await response.text(), Math.max(1, input.limit))
}
