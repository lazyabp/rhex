import { normalizeMarkdownMediaUrl } from "@/lib/markdown/media"

const MARKDOWN_REMOTE_IMAGE_PATTERN = /!\[([^\]]*)\]\(\s*(?:<([^>\r\n]+)>|((?:https?:\/\/|\/\/)[^\s)]*))(?:\s+["'][^)]*["'])?\s*\)/g

export async function localizeMarkdownRemoteImages(
  content: string,
  localize: (url: URL) => Promise<string | null>,
  maxImages = 20,
) {
  const matches = Array.from(content.matchAll(MARKDOWN_REMOTE_IMAGE_PATTERN))
  if (matches.length > maxImages) {
    throw new Error(`单个帖子最多本地化 ${maxImages} 张远程图片`)
  }

  const localizedUrls = new Map<string, string | null>()
  for (const match of matches) {
    const rawUrl = (match[2] ?? match[3] ?? "").trim()
    const url = normalizeMarkdownMediaUrl(rawUrl)
    const key = url?.toString() ?? rawUrl
    if (localizedUrls.has(key)) {
      continue
    }

    if (!url) {
      localizedUrls.set(key, null)
      continue
    }

    try {
      localizedUrls.set(key, await localize(url))
    } catch {
      localizedUrls.set(key, null)
    }
  }

  let localizedCount = 0
  let failedCount = 0
  let result = content

  for (const match of matches.reverse()) {
    const rawUrl = (match[2] ?? match[3] ?? "").trim()
    const url = normalizeMarkdownMediaUrl(rawUrl)
    if (typeof match.index !== "number") {
      continue
    }

    const localizedUrl = localizedUrls.get(url?.toString() ?? rawUrl) ?? null
    const altText = match[1] ?? ""
    const replacement = localizedUrl
      ? `![${altText}](${localizedUrl})`
      : altText || "图片下载失败，已忽略"
    if (localizedUrl) {
      localizedCount += 1
    } else {
      failedCount += 1
    }

    result = `${result.slice(0, match.index)}${replacement}${result.slice(match.index + match[0].length)}`
  }

  return { content: result, localizedCount, failedCount }
}

export function countMarkdownRemoteImages(content: string) {
  return Array.from(content.matchAll(MARKDOWN_REMOTE_IMAGE_PATTERN)).length
}
