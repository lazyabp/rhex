import { prisma } from "@/db/client"
import { apiError, apiSuccess, createRouteHandler } from "@/lib/api-route"
import { isPublicRouteError } from "@/lib/public-route-error"
import { createUploadWithinDailyQuota } from "@/lib/user-upload-quota"
import { getRandomVirtualPublisher } from "@/lib/open-api-publisher-pool"
import { getHomepagePosts } from "@/lib/posts"
import { PUBLIC_READABLE_POST_STATUSES } from "@/lib/post-types"
import { requireOpenApiKey } from "@/lib/open-api-auth"
import { countMarkdownRemoteImages, localizeMarkdownRemoteImages } from "@/lib/open-api-post-content"
import { executePostCreation } from "@/lib/post-create-execution"
import { normalizeMarkdownMediaUrl } from "@/lib/markdown/media"
import { fetchRemoteImage, sanitizeRemoteImageFileName } from "@/lib/remote-image-fetch"
import { getSiteSettings } from "@/lib/site-settings"
import { prepareBinaryUploadedFile, prepareUploadedFile, saveUploadedFile } from "@/lib/upload"
import {
  getPrimaryUploadExtensionForMimeType,
  isAllowedUploadMimeType,
  normalizeUploadExtension,
} from "@/lib/upload-rules"
import { isUploadRequestContentLengthWithinLimit } from "@/lib/upload-limit-policy"
import { resolvePostAttachmentUploadPermission } from "@/lib/post-attachments"
import { validatePostPayload } from "@/lib/validators"

export const runtime = "nodejs"

const MAX_POST_ATTACHMENTS = 10
const MAX_REMOTE_IMAGES = 20
const MAX_REQUEST_SIZE_BYTES = 200 * 1024 * 1024
const REMOTE_CONTENT_KEYS = [
  "content",
  "authorOnlyContent",
  "loginUnlockContent",
  "replyUnlockContent",
  "purchaseUnlockContent",
] as const

type PostPayload = Record<string, unknown>

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function parsePostPayload(value: FormDataEntryValue | null): PostPayload {
  if (typeof value !== "string" || !value.trim()) {
    apiError(400, "multipart 请求必须包含 post JSON 字段")
  }

  try {
    const parsed: unknown = JSON.parse(value)
    if (!isRecord(parsed)) {
      apiError(400, "post 字段必须是 JSON 对象")
    }
    if (parsed.attachments !== undefined) {
      apiError(400, "附件请通过 multipart 的 attachments 文件字段上传")
    }
    return parsed
  } catch (error) {
    if (isPublicRouteError(error)) {
      throw error
    }
    apiError(400, "post 字段不是有效的 JSON")
  }
}

function toFileEntries(values: FormDataEntryValue[]) {
  if (values.some((value) => !(value instanceof File))) {
    apiError(400, "attachments 字段必须全部为文件")
  }

  const files = values as File[]
  if (files.length > MAX_POST_ATTACHMENTS) {
    apiError(400, `单次最多上传 ${MAX_POST_ATTACHMENTS} 个附件`)
  }
  return files
}

async function storeUpload(params: {
  request: Request
  userId: number
  username: string
  file: File
  folder: string
  prepared: Awaited<ReturnType<typeof prepareUploadedFile>>
}) {
  const result = await createUploadWithinDailyQuota({
    userId: params.userId,
    bucketType: params.folder,
    originalName: params.file.name,
    fileHash: params.prepared.fileHash,
    fileSize: params.prepared.fileSize,
    save: () => saveUploadedFile(params.file, params.prepared, params.folder, {
      request: params.request,
      actor: { id: params.userId, username: params.username, kind: "user" },
    }),
  })

  return result.upload
}

async function localizeRemoteImage(params: {
  url: URL
  folder: "posts" | "post-covers"
  request: Request
  userId: number
  username: string
  settings: Awaited<ReturnType<typeof getSiteSettings>>
}) {
  const maxSizeBytes = Math.max(1, params.settings.uploadMaxFileSizeMb) * 1024 * 1024
  const remoteImage = await fetchRemoteImage(params.url, maxSizeBytes)
  const file = new File([remoteImage.buffer], sanitizeRemoteImageFileName("", params.url), {
    type: remoteImage.contentType || "application/octet-stream",
  })
  const prepared = await prepareUploadedFile(file, {
    folder: params.folder,
    maxFileSizeBytes: maxSizeBytes,
    settings: params.settings,
    request: params.request,
    actor: { id: params.userId, username: params.username, kind: "user" },
  })
  const allowedTypes = params.settings.uploadAllowedImageTypes
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)

  if (!isAllowedUploadMimeType(prepared.originalMimeType, allowedTypes)) {
    apiError(400, "远程地址返回的图片格式不在站点允许范围内")
  }

  const upload = await storeUpload({
    request: params.request,
    userId: params.userId,
    username: params.username,
    file,
    folder: params.folder,
    prepared,
  })

  return upload.urlPath
}

async function prepareAttachments(params: {
  files: File[]
  request: Request
  userId: number
  username: string
  settings: Awaited<ReturnType<typeof getSiteSettings>>
}) {
  const maxSizeBytes = Math.max(1, params.settings.attachmentMaxFileSizeMb) * 1024 * 1024
  const allowedExtensions = params.settings.attachmentAllowedExtensions
    .map((item) => item.trim().toLowerCase().replace(/^\./, ""))
    .filter(Boolean)
  const preparedFiles: Array<{
    file: File
    prepared: Awaited<ReturnType<typeof prepareBinaryUploadedFile>>
  }> = []

  for (const file of params.files) {
    if (file.size <= 0) {
      apiError(400, `附件 ${file.name} 不能为空`)
    }
    if (file.size > maxSizeBytes) {
      apiError(413, `附件 ${file.name} 超过 ${params.settings.attachmentMaxFileSizeMb}MB 限制`)
    }

    const extension = normalizeUploadExtension(file.name)
    if (!extension || !allowedExtensions.includes(extension)) {
      apiError(400, `附件 ${file.name} 的格式不在允许范围内`)
    }

    const prepared = await prepareBinaryUploadedFile(file, {
      folder: "attachments",
      maxFileSizeBytes: maxSizeBytes,
      settings: params.settings,
      request: params.request,
      actor: { id: params.userId, username: params.username, kind: "user" },
    })
    const storedExtension = getPrimaryUploadExtensionForMimeType(prepared.detectedMime) ?? extension
    if (!allowedExtensions.includes(storedExtension)) {
      apiError(400, `附件 ${file.name} 处理后的格式 ${storedExtension} 不在允许范围内`)
    }

    preparedFiles.push({ file, prepared })
  }

  const attachments: Array<Record<string, unknown>> = []
  for (const { file, prepared } of preparedFiles) {
    const upload = await storeUpload({
      request: params.request,
      userId: params.userId,
      username: params.username,
      file,
      folder: "attachments",
      prepared,
    })

    attachments.push({
      sourceType: "UPLOAD",
      uploadId: upload.id,
      name: upload.originalName,
      minDownloadLevel: 0,
      minDownloadVipLevel: 0,
      pointsCost: 0,
      requireReplyUnlock: false,
    })
  }

  return attachments
}

export function readPaginationParam(value: string | null, fallback: number, min: number, max: number, name: string) {
  if (value === null || value.trim() === "") return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    apiError(400, `${name} 必须是 ${min} 到 ${max} 之间的整数`)
  }
  return parsed
}

export const GET = createRouteHandler(async ({ request }) => {
  await requireOpenApiKey(request)

  const params = new URL(request.url).searchParams
  const page = readPaginationParam(params.get("page"), 1, 1, 1_000_000, "page")
  const pageSize = readPaginationParam(params.get("pageSize"), 20, 1, 50, "pageSize")

  const [posts, total] = await Promise.all([
    getHomepagePosts(page, pageSize),
    prisma.post.count({
      where: { status: { in: [...PUBLIC_READABLE_POST_STATUSES] } },
    }),
  ])
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return apiSuccess({
    posts: posts.map((post) => ({
      id: post.id,
      slug: post.slug,
      title: post.title,
      description: post.description,
      excerpt: post.excerpt,
      contentMarkdown: post.contentMarkdown,
      board: post.board,
      boardSlug: post.boardSlug ?? null,
      author: post.author,
      authorId: post.authorId ?? null,
      authorUsername: post.authorUsername ?? null,
      type: post.type,
      status: post.status,
      isPinned: post.isPinned,
      isFeatured: post.isFeatured,
      coverImage: post.coverImage ?? null,
      hasAttachments: post.hasAttachments ?? false,
      publishedAt: post.publishedAtRaw ?? post.publishedAt,
      lastRepliedAt: post.lastRepliedAtRaw ?? post.lastRepliedAt ?? null,
      createdAt: post.createdAt ?? null,
    })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
      hasPrevPage: page > 1,
      hasNextPage: page < totalPages,
    },
  })
}, {
  errorMessage: "获取帖子列表失败",
  logPrefix: "[api/open/v1/posts:GET] unexpected error",
})

export const POST = createRouteHandler(async ({ request }) => {
  await requireOpenApiKey(request)

  if (!request.headers.get("content-type")?.toLowerCase().includes("multipart/form-data")) {
    apiError(415, "请求类型必须为 multipart/form-data")
  }

  if (!isUploadRequestContentLengthWithinLimit(request.headers.get("content-length"), MAX_REQUEST_SIZE_BYTES)) {
    apiError(413, "请求大小超过开放 API 限制")
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    apiError(400, "multipart 请求格式无效")
  }

  const body = parsePostPayload(formData.get("post"))
  const attachmentFiles = toFileEntries(formData.getAll("attachments"))
  const coverFileValue = formData.get("cover")
  if (coverFileValue !== null && !(coverFileValue instanceof File)) {
    apiError(400, "cover 字段必须为图片文件")
  }
  const totalFileSize = attachmentFiles.reduce((total, file) => total + file.size, 0)
    + (coverFileValue instanceof File ? coverFileValue.size : 0)
  if (totalFileSize > MAX_REQUEST_SIZE_BYTES) {
    apiError(413, "上传文件总大小超过开放 API 限制")
  }

  const settings = await getSiteSettings()
  const preflight = validatePostPayload(body, {
    titleMinLength: settings.postTitleMinLength,
    titleMaxLength: settings.postTitleMaxLength,
    contentMinLength: settings.postContentMinLength,
    contentMaxLength: settings.postContentMaxLength,
  })
  if (!preflight.success) {
    apiError(400, preflight.message ?? "帖子参数错误")
  }

  const author = await getRandomVirtualPublisher()
  if (!author) {
    apiError(503, "当前没有可用的发布会员，请稍后重试")
  }

  const remoteImages = REMOTE_CONTENT_KEYS.reduce((count, key) => {
    const value = body[key]
    return count + (typeof value === "string" ? countMarkdownRemoteImages(value) : 0)
  }, 0)
  if (remoteImages > MAX_REMOTE_IMAGES) {
    apiError(400, `单个帖子最多包含 ${MAX_REMOTE_IMAGES} 张远程图片`)
  }

  if (coverFileValue instanceof File && body.coverPath) {
    apiError(400, "cover 文件和 post.coverPath 不能同时提供")
  }

  if (attachmentFiles.length > 0) {
    const uploadPermission = resolvePostAttachmentUploadPermission({
      settings,
      user: author,
    })
    if (!settings.attachmentUploadEnabled && !uploadPermission.canBypassPermission) {
      apiError(403, "当前站点未开启附件上传功能")
    }
    if (!uploadPermission.canAddAttachments) {
      apiError(403, "当前发布会员不满足附件上传等级要求")
    }
  }

  let uploadedCoverPath: string | null = null
  if (coverFileValue instanceof File) {
    const maxSizeBytes = Math.max(1, settings.uploadMaxFileSizeMb) * 1024 * 1024
    if (coverFileValue.size <= 0 || coverFileValue.size > maxSizeBytes) {
      apiError(413, `封面图片大小不能超过 ${settings.uploadMaxFileSizeMb}MB`)
    }
    const prepared = await prepareUploadedFile(coverFileValue, {
      folder: "post-covers",
      maxFileSizeBytes: maxSizeBytes,
      settings,
      request,
      actor: { id: author.id, username: author.username, kind: "user" },
    })
    const allowedTypes = settings.uploadAllowedImageTypes.map((item) => item.trim().toLowerCase()).filter(Boolean)
    if (!isAllowedUploadMimeType(prepared.originalMimeType, allowedTypes)) {
      apiError(400, "封面图片格式不在站点允许范围内")
    }
    const upload = await storeUpload({
      request,
      userId: author.id,
      username: author.username,
      file: coverFileValue,
      folder: "post-covers",
      prepared,
    })
    uploadedCoverPath = upload.urlPath
    body.coverPath = uploadedCoverPath
  }

  for (const key of REMOTE_CONTENT_KEYS) {
    const content = body[key]
    if (typeof content !== "string") {
      continue
    }

    const localized = await localizeMarkdownRemoteImages(
      content,
      (url) => localizeRemoteImage({
          url,
          folder: "posts",
          request,
          userId: author.id,
          username: author.username,
          settings,
        }),
      MAX_REMOTE_IMAGES,
    )
    body[key] = localized.content
    if (localized.failedCount > 0) {
      console.warn("[api/open/v1/posts] remote images skipped", {
        authorId: author.id,
        failedCount: localized.failedCount,
      })
    }
  }

  // 已通过 multipart 上传的封面不要再当成远程图片二次下载：S3/CDN 的
  // urlPath 是绝对地址，重新抓取失败时会把刚上传成功的封面清空。
  if (!uploadedCoverPath) {
    const coverPath = typeof body.coverPath === "string" ? body.coverPath.trim() : ""
    const remoteCoverUrl = normalizeMarkdownMediaUrl(coverPath)
    if (remoteCoverUrl) {
      try {
        body.coverPath = await localizeRemoteImage({
          url: remoteCoverUrl,
          folder: "post-covers",
          request,
          userId: author.id,
          username: author.username,
          settings,
        })
      } catch {
        body.coverPath = null
        console.warn("[api/open/v1/posts] remote cover skipped", {
          authorId: author.id,
          host: remoteCoverUrl.hostname,
        })
      }
    }
  }

  body.attachments = await prepareAttachments({
    files: attachmentFiles,
    request,
    userId: author.id,
    username: author.username,
    settings,
  })

  const result = await executePostCreation(body, {
    request,
    author,
    skipPostInterval: true,
    telegramSource: "API",
    log: {
      scope: "open-api-posts",
      action: "create-post",
      extra: { isVirtualAuthor: author.isVirtual },
    },
  })

  return apiSuccess({
    id: result.post.id,
    slug: result.post.slug,
    status: result.post.status,
    coverPath: result.post.coverPath,
    author: {
      id: result.author.id,
      username: result.author.username,
      nickname: result.author.nickname,
    },
  }, result.shouldPending ? "帖子已提交审核" : "发布成功")
}, {
  errorMessage: "开放 API 发帖失败",
  logPrefix: "[api/open/v1/posts] unexpected error",
})
