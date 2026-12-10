export const INDEXNOW_API_ORIGIN = "https://api.indexnow.org"
export const INDEXNOW_MAX_URLS_PER_REQUEST = 10_000

export type IndexNowSubmitReason = "create" | "update" | "delete"

export interface IndexNowConfig {
  key: string
  keyLocation: string
  endpoint: string
  batchSize: number
}

export type IndexNowStatusClass = "success" | "permanent" | "retryable"

const HEX_KEY_PATTERN = /^[0-9a-fA-F]{8,128}$/

export function normalizeIndexNowKey(value: string | null | undefined): string | null {
  const key = value?.trim() ?? ""
  return HEX_KEY_PATTERN.test(key) ? key : null
}

export function normalizeIndexNowOrigin(value: string | null | undefined): string | null {
  const raw = value?.trim()
  if (!raw) return null

  try {
    const url = new URL(raw)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (url.username || url.password) return null

    const host = url.host.toLowerCase()
    return url.origin === "null" || !host ? null : `${url.protocol}//${host}`
  } catch {
    return null
  }
}

export function buildIndexNowKeyLocation(origin: string, key: string, configuredPath?: string | null): string {
  const normalizedOrigin = normalizeIndexNowOrigin(origin) ?? ""
  const rawPath = configuredPath?.trim() || `/${key}.txt`
  const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`

  return `${normalizedOrigin}${path}`
}

export function normalizeIndexNowUrl(value: string): string | null {
  const raw = value.trim()
  if (!raw) return null

  try {
    const url: URL = new URL(raw)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (url.username || url.password) return null
    if (!url.hostname) return null

    url.hash = ""
    url.searchParams.sort()
    return url.toString()
  } catch {
    return null
  }
}

export function buildIndexNowUrls(
  origin: string | null | undefined,
  paths: string[],
): string[] | null {
  const normalizedOrigin = normalizeIndexNowOrigin(origin)
  if (!normalizedOrigin) return null

  const urls: string[] = []
  for (const path of paths) {
    const raw = path.trim()
    if (!raw) continue

    try {
      const parsed = normalizeIndexNowUrl(new URL(raw, `${normalizedOrigin}/`).toString())
      if (!parsed) return null

      const parsedUrl: URL = new URL(parsed)
      if (parsedUrl.origin !== normalizedOrigin) return null
      urls.push(parsedUrl.toString())
    } catch {
      return null
    }
  }

  return urls.length > 0 ? urls : null
}

export function chunkIndexNowUrls(urls: string[], batchSize: number): string[][] {
  const size = Number.isFinite(batchSize) ? Math.floor(batchSize) : 0
  const effectiveSize = Math.min(Math.max(size, 1), INDEXNOW_MAX_URLS_PER_REQUEST)
  const chunks: string[][] = []

  for (let index = 0; index < urls.length; index += effectiveSize) {
    chunks.push(urls.slice(index, index + effectiveSize))
  }

  return chunks
}

export function classifyIndexNowStatus(status: number): IndexNowStatusClass {
  if (status === 200 || status === 202) return "success"
  if (status === 400 || status === 401 || status === 403 || status === 422) return "permanent"
  return "retryable"
}

export function buildIndexNowRequestPayload(config: IndexNowConfig, urls: string[]) {
  const firstUrl = new URL(urls[0] ?? "")
  return {
    host: firstUrl.host,
    key: config.key,
    keyLocation: config.keyLocation,
    urlList: urls,
  }
}

export function buildIndexNowIdempotencyKey(
  postId: string,
  version: string,
  reason: IndexNowSubmitReason,
): string {
  return `indexnow:${reason}:${postId}:${version}`
}
