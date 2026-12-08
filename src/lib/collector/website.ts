import { XMLParser } from "fast-xml-parser"

import type { CollectorRawItem } from "@/lib/collector/rules"
import { safeOutboundFetch } from "@/lib/safe-outbound-http"

function recordOf(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function valueAt(value: unknown, path: string[]): unknown {
  let current = value
  for (const key of path) {
    const record = recordOf(current)
    if (!record) return undefined
    current = record[key]
  }
  return current
}

function valuesAt(value: unknown, path: string[]): unknown[] {
  const current = valueAt(value, path)
  if (current === undefined || current === null) return []
  return Array.isArray(current) ? current : [current]
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value
  if (value && typeof value === "object" && "#text" in value) {
    return String((value as Record<string, unknown>)["#text"] ?? "")
  }
  return ""
}

function stripHtml(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function resolveUrl(value: string, baseUrl: string) {
  try {
    const url = new URL(value, baseUrl)
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

export function parseFeedXml(xml: string, baseUrl: string, limit: number): CollectorRawItem[] {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" })
  const doc: unknown = parser.parse(xml)
  const rawItems = [...valuesAt(doc, ["rss", "channel", "item"]), ...valuesAt(doc, ["feed", "entry"])]
  const items: CollectorRawItem[] = []

  for (const raw of rawItems) {
    if (items.length >= limit) break

    const linkValue = valueAt(raw, ["link", "@_href"]) ?? valueAt(raw, ["link"]) ?? valueAt(raw, ["guid"]) ?? ""
    const canonicalUrl = resolveUrl(textOf(linkValue), baseUrl)
    const description = textOf(valueAt(raw, ["description"]))
      || textOf(valueAt(raw, ["content:encoded"]))
      || textOf(valueAt(raw, ["summary"]))
      || textOf(valueAt(raw, ["content"]))
    const content = stripHtml(description)
    const title = stripHtml(textOf(valueAt(raw, ["title"]))) || "采集内容"
    if (!content) continue

    items.push({
      externalId: textOf(valueAt(raw, ["guid"])) || canonicalUrl || null,
      canonicalUrl,
      title,
      content,
      contentHtml: description,
      imageUrls: [],
      videoUrls: [],
      rawJson: raw,
    })
  }

  return items
}

export function parseHtmlDetail(html: string, pageUrl: string): CollectorRawItem | null {
  const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const articleMatch = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i)
    ?? html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)
    ?? html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
  const rawHtml = articleMatch?.[1] ?? html
  const content = stripHtml(rawHtml)
  if (!content) return null

  const imageUrls = Array.from(rawHtml.matchAll(/<img[^>]*\bsrc=["']([^"']+)["']/gi), (match) => resolveUrl(match[1], pageUrl)).filter((value): value is string => Boolean(value))
  const videoUrls = Array.from(rawHtml.matchAll(/<video[^>]*\bsrc=["']([^"']+)["']/gi), (match) => resolveUrl(match[1], pageUrl)).filter((value): value is string => Boolean(value))

  return {
    externalId: pageUrl,
    canonicalUrl: pageUrl,
    title: stripHtml(titleMatch?.[1] ?? "").slice(0, 120) || "采集内容",
    content,
    contentHtml: rawHtml,
    imageUrls,
    videoUrls,
    rawJson: null,
  }
}

export function parseSitemapXml(xml: string, baseUrl: string) {
  const parser = new XMLParser({ ignoreAttributes: false })
  const doc: unknown = parser.parse(xml)
  const urls = [...valuesAt(doc, ["urlset", "url"]), ...valuesAt(doc, ["sitemapindex", "sitemap"])]
  return urls
    .map((entry) => resolveUrl(textOf(valueAt(entry, ["loc"])), baseUrl))
    .filter((value): value is string => Boolean(value))
}

async function fetchText(url: string, timeoutMs: number) {
  const response = await safeOutboundFetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "user-agent": "Mozilla/5.0 (compatible; RhexCollector/1.0)" },
  })
  if (!response.ok) {
    throw new Error(`抓取失败：HTTP ${response.status}`)
  }
  return { text: await response.text(), contentType: response.headers.get("content-type") ?? "" }
}

export async function collectWebsite(input: {
  url: string
  limit: number
  timeoutMs?: number
}) {
  const baseUrl = input.url.trim()
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error("网站 URL 必须以 http:// 或 https:// 开头")
  }

  const timeoutMs = input.timeoutMs ?? 15_000
  const home = await fetchText(baseUrl, timeoutMs)
  const limit = Math.max(1, input.limit)

  if (home.contentType.includes("xml") || home.text.trimStart().startsWith("<?xml")) {
    const feedItems = parseFeedXml(home.text, baseUrl, limit)
    if (feedItems.length > 0) return feedItems
  }

  const detail = parseHtmlDetail(home.text, baseUrl)
  if (detail) return [detail]

  try {
    const sitemap = await fetchText(new URL("/sitemap.xml", baseUrl).toString(), timeoutMs)
    const urls = parseSitemapXml(sitemap.text, baseUrl).slice(0, limit)
    const items: CollectorRawItem[] = []
    for (const url of urls) {
      try {
        const page = await fetchText(url, timeoutMs)
        const parsed = parseHtmlDetail(page.text, url)
        if (parsed) items.push(parsed)
      } catch {}
    }
    return items
  } catch {
    return []
  }
}
