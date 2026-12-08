import { fetchRemoteImage, sanitizeRemoteImageFileName } from "@/lib/remote-image-fetch"
import { getSiteSettings } from "@/lib/site-settings"
import { createUploadWithinDailyQuota } from "@/lib/user-upload-quota"
import { prepareUploadedFile, saveUploadedFile } from "@/lib/upload"
import { isAllowedUploadMimeType } from "@/lib/upload-rules"
import { normalizeMarkdownMediaUrl } from "@/lib/markdown/media"

const MARKDOWN_IMAGE_PATTERN = /!\[([^\]]*)]\(([^)\s]+)\)/g

function uniqueUrls(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)))
}

export async function localizeCollectorMedia(input: {
  content: string
  imageUrls: string[]
  videoUrls: string[]
  request: Request
  author: { id: number; username: string }
}) {
  const settings = await getSiteSettings()
  const maxSizeBytes = Math.max(1, settings.uploadMaxFileSizeMb) * 1024 * 1024
  const allowedTypes = settings.uploadAllowedImageTypes.map((item) => item.trim().toLowerCase()).filter(Boolean)
  const imageUrls = uniqueUrls([
    ...input.imageUrls,
    ...Array.from(input.content.matchAll(MARKDOWN_IMAGE_PATTERN), (match) => match[2]),
  ]).filter((url) => Boolean(normalizeMarkdownMediaUrl(url)))

  const localized = new Map<string, string>()

  for (const url of imageUrls) {
    try {
      const parsedUrl = normalizeMarkdownMediaUrl(url)
      if (!parsedUrl) continue

      const remoteImage = await fetchRemoteImage(parsedUrl, maxSizeBytes)
      const file = new File([remoteImage.buffer], sanitizeRemoteImageFileName("", parsedUrl), {
        type: remoteImage.contentType || "application/octet-stream",
      })
      const prepared = await prepareUploadedFile(file, {
        folder: "posts",
        maxFileSizeBytes: maxSizeBytes,
        settings,
        request: input.request,
        actor: { id: input.author.id, username: input.author.username, kind: "user" },
      })
      if (!isAllowedUploadMimeType(prepared.originalMimeType, allowedTypes)) {
        continue
      }

      const upload = await createUploadWithinDailyQuota({
        userId: input.author.id,
        bucketType: "posts",
        originalName: file.name,
        fileHash: prepared.fileHash,
        fileSize: prepared.fileSize,
        save: () => saveUploadedFile(file, prepared, "posts", {
          request: input.request,
          actor: { id: input.author.id, username: input.author.username, kind: "user" },
        }),
      })

      localized.set(url, upload.upload.urlPath)
    } catch {
      // 图片本地化失败时丢弃图片，不影响正文发布。
    }
  }

  let content = input.content.replace(MARKDOWN_IMAGE_PATTERN, (match, alt: string, url: string) => {
    const localUrl = localized.get(url)
    if (localUrl) return `![${alt}](${localUrl})`
    return alt.trim() ? alt.trim() : ""
  })

  const appendedImages = input.imageUrls
    .map((url) => localized.get(url))
    .filter((url): url is string => Boolean(url))
    .filter((url) => !content.includes(url))

  if (appendedImages.length > 0) {
    content = `${content.trim()}\n\n${appendedImages.map((url) => `![](${url})`).join("\n")}`.trim()
  }

  const videos = uniqueUrls(input.videoUrls)
  if (videos.length > 0) {
    content = `${content.trim()}\n\n${videos.map((url) => `[视频](${url})`).join("\n")}`.trim()
  }

  return { content, localizedCount: localized.size }
}
