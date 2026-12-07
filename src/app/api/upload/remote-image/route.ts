import { apiError, apiSuccess, createUserRouteHandler, readJsonBody } from "@/lib/api-route"
import { createUploadRecord, findExistingUpload } from "@/db/upload-queries"
import { getSiteSettings } from "@/lib/site-settings"
import { logRouteWriteSuccess } from "@/lib/route-metadata"
import { normalizeMarkdownMediaUrl } from "@/lib/markdown/media"
import { prepareUploadedFile, saveUploadedFile } from "@/lib/upload"
import { isAllowedUploadMimeType, normalizeUploadFolder } from "@/lib/upload-rules"
import { createRequestWriteGuardOptions } from "@/lib/write-guard-policies"
import { withRequestWriteGuard } from "@/lib/write-guard"
import { fetchRemoteImage, sanitizeRemoteImageFileName } from "@/lib/remote-image-fetch"

export const runtime = "nodejs"

type RemoteImageUploadBody = {
  url?: unknown
  folder?: unknown
  fileName?: unknown
}

export const POST = createUserRouteHandler(async ({ request, currentUser }) => {
  const body = await readJsonBody<RemoteImageUploadBody>(request)
  const url = normalizeMarkdownMediaUrl(typeof body.url === "string" ? body.url : "")

  if (!url) {
    apiError(400, "请输入有效的远程图片地址")
  }

  const folder = normalizeUploadFolder(body.folder)
  const settings = await getSiteSettings()
  const allowedExtensions = Array.from(new Set([
    ...settings.uploadAllowedImageTypes.map((item) => item.trim().toLowerCase()).filter(Boolean),
    ...(folder === "icon" ? ["svg"] : []),
  ]))
  const maxSizeMb = folder === "avatars" ? settings.uploadAvatarMaxFileSizeMb : settings.uploadMaxFileSizeMb
  const normalizedMaxSizeMb = Number.isFinite(maxSizeMb) && maxSizeMb > 0 ? maxSizeMb : 5
  const maxSizeBytes = normalizedMaxSizeMb * 1024 * 1024
  const remoteImage = await fetchRemoteImage(url, maxSizeBytes)
  const fileName = sanitizeRemoteImageFileName(body.fileName, url)
  const file = new File([remoteImage.buffer], fileName, {
    type: remoteImage.contentType || "application/octet-stream",
  })
  const preparedFile = await prepareUploadedFile(file, {
    folder,
    maxFileSizeBytes: maxSizeBytes,
    settings,
    request,
    actor: {
      id: currentUser.id,
      username: currentUser.username,
      kind: "user",
    },
  })

  if (!isAllowedUploadMimeType(preparedFile.originalMimeType, allowedExtensions)) {
    apiError(400, `仅支持上传 ${allowedExtensions.join(" / ")} 格式的图片`)
  }

  return withRequestWriteGuard(createRequestWriteGuardOptions("upload-file", {
    request,
    userId: currentUser.id,
    input: {
      folder,
      fileHash: preparedFile.fileHash,
    },
  }), async () => {
    const existing = await findExistingUpload(currentUser.id, folder, preparedFile.fileHash)
    if (existing) {
      return apiSuccess({ urlPath: existing.urlPath }, "上传成功")
    }

    const saved = await saveUploadedFile(file, preparedFile, folder, {
      request,
      actor: {
        id: currentUser.id,
        username: currentUser.username,
        kind: "user",
      },
    })

    await createUploadRecord({
      userId: currentUser.id,
      bucketType: folder,
      originalName: file.name,
      saved,
    })

    logRouteWriteSuccess({
      scope: "upload-file",
      action: "upload-remote-image",
    }, {
      userId: currentUser.id,
      targetId: saved.fileName,
      extra: {
        folder,
        sourceUrl: url.toString(),
        urlPath: saved.urlPath,
      },
    })

    return apiSuccess({ urlPath: saved.urlPath }, "上传成功")
  })
}, {
  errorMessage: "远程图片本地化失败",
  logPrefix: "[api/upload/remote-image] unexpected error",
  unauthorizedMessage: "请先登录后再上传",
  allowStatuses: ["ACTIVE", "MUTED"],
  forbiddenMessages: {
    BANNED: "账号已被拉黑，无法上传文件",
    INACTIVE: "账号未激活，无法上传文件",
  },
})
