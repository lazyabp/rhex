import path from "node:path"

import { apiError } from "@/lib/api-route"
import { safeOutboundFetch } from "@/lib/safe-outbound-http"

const REMOTE_IMAGE_FETCH_TIMEOUT_MS = 12_000
const REMOTE_IMAGE_MAX_REDIRECTS = 5

export function sanitizeRemoteImageFileName(value: unknown, url: URL) {
  const explicitName = typeof value === "string" ? value.trim() : ""
  const urlName = path.posix.basename(url.pathname).trim()
  const fallbackName = explicitName || urlName || "remote-image"

  return fallbackName
    .replace(/[/\\\r\n\t]+/g, "_")
    .replace(/[^\w .()-]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
    || "remote-image"
}

export async function fetchRemoteImage(url: URL, maxSizeBytes: number) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REMOTE_IMAGE_FETCH_TIMEOUT_MS)
  let currentUrl = url

  try {
    for (let redirectCount = 0; redirectCount <= REMOTE_IMAGE_MAX_REDIRECTS; redirectCount += 1) {
      if (!["http:", "https:"].includes(currentUrl.protocol)) {
        apiError(400, "远程图片仅支持 http 或 https 地址")
      }

      const response = await safeOutboundFetch(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8",
          "User-Agent": "Rhex image localizer",
        },
      })

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location")
        if (!location) {
          apiError(400, "远程图片跳转地址无效")
        }

        currentUrl = new URL(location, currentUrl)
        continue
      }

      if (!response.ok) {
        apiError(400, `远程图片下载失败：HTTP ${response.status}`)
      }

      const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? ""
      if (contentType && !contentType.startsWith("image/")) {
        apiError(400, "远程地址返回的不是图片文件")
      }

      const contentLength = Number(response.headers.get("content-length") ?? 0)
      if (contentLength > maxSizeBytes) {
        apiError(400, "远程图片大小超过站点上传限制")
      }

      const chunks: Uint8Array[] = []
      let receivedBytes = 0
      const reader = response.body?.getReader()
      if (!reader) {
        apiError(400, "远程图片响应内容为空")
      }

      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }

        receivedBytes += value.byteLength
        if (receivedBytes > maxSizeBytes) {
          apiError(400, "远程图片大小超过站点上传限制")
        }
        chunks.push(value)
      }

      return {
        buffer: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))),
        contentType,
      }
    }

    apiError(400, "远程图片跳转次数过多")
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      apiError(408, "远程图片下载超时")
    }
    if (
      error instanceof Error
      && /^(仅允许|禁止访问|目标主机解析)/.test(error.message)
    ) {
      apiError(400, error.message)
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
  }
}
