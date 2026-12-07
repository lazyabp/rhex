import { updateSiteSettingsRecord } from "@/db/site-settings-write-queries"
import { apiError, readOptionalStringField, type JsonObject } from "@/lib/api-route"
import { finalizeSiteSettingsUpdate, type SiteSettingsRecord } from "@/lib/admin-site-settings-shared"
import { mergeAttachmentFeatureSettings, mergeImageWatermarkSettings, mergeMarkdownImageUploadSettings, mergeUploadImageProcessingSettings, mergeUploadObjectStorageSettings, normalizeUploadImageDimension, resolveAttachmentFeatureSettings, resolveImageWatermarkSettings, resolveMarkdownImageUploadSettings, resolveUploadImageProcessingSettings, resolveUploadObjectStorageSettings, type ImageWatermarkPosition } from "@/lib/site-settings-app-state"
import { normalizeNonNegativeInteger, normalizePositiveInteger } from "@/lib/shared/normalizers"
import { mergeUploadStorageSensitiveConfig, resolveUploadStorageSensitiveConfig } from "@/lib/site-settings-sensitive-state"
import { normalizeUploadLocalPath } from "@/lib/upload-path"
import { normalizeUploadProvider } from "@/lib/upload-provider"
import { normalizeWatermarkFontAssets, resolveKnownWatermarkFontFamily, WATERMARK_TEXT_MAX_LENGTH } from "@/lib/watermark-lib"

export async function updateUploadSiteSettingsSection(existing: SiteSettingsRecord, body: JsonObject, section: string) {
  if (section !== "upload") {
    return null
  }

  const uploadProvider = normalizeUploadProvider(readOptionalStringField(body, "uploadProvider"))
  let uploadLocalPath = "uploads"
  try {
    uploadLocalPath = normalizeUploadLocalPath(readOptionalStringField(body, "uploadLocalPath"))
  } catch (error) {
    apiError(400, error instanceof Error ? error.message : "本地上传目录配置不合法")
  }
  const uploadBaseUrl = readOptionalStringField(body, "uploadBaseUrl") || null
  const uploadOssBucket = readOptionalStringField(body, "uploadOssBucket") || null
  const uploadOssRegion = readOptionalStringField(body, "uploadOssRegion") || null
  const uploadOssEndpoint = readOptionalStringField(body, "uploadOssEndpoint") || null
  const uploadS3AccessKeyId = readOptionalStringField(body, "uploadS3AccessKeyId") || null
  const uploadS3SecretAccessKey = readOptionalStringField(body, "uploadS3SecretAccessKey") || null
  const uploadRequireLogin = Boolean(body.uploadRequireLogin)
  const uploadAllowedImageTypes = Array.from(new Set(readOptionalStringField(body, "uploadAllowedImageTypes").split(/[，,\s]+/).map((item) => item.trim().toLowerCase().replace(/^\./, "")).filter(Boolean)))
  const uploadMaxFileSizeMb = normalizePositiveInteger(body.uploadMaxFileSizeMb, 5)
  const uploadAvatarMaxFileSizeMb = normalizePositiveInteger(body.uploadAvatarMaxFileSizeMb, 2)
  const existingMarkdownImageUploadSettings = resolveMarkdownImageUploadSettings({
    appStateJson: existing.appStateJson,
    enabledFallback: true,
  })
  const existingImageWatermarkSettings = resolveImageWatermarkSettings({
    appStateJson: existing.appStateJson,
    enabledFallback: false,
    textFallback: "",
    positionFallback: "BOTTOM_RIGHT",
    tiledFallback: false,
    opacityFallback: 22,
    fontSizeFallback: 24,
    fontFamilyFallback: "",
    marginFallback: 24,
    colorFallback: "#FFFFFF",
    logoPathFallback: "",
    logoScalePercentFallback: 16,
  })
  const existingAttachmentFeatureSettings = resolveAttachmentFeatureSettings({
    appStateJson: existing.appStateJson,
    uploadEnabledFallback: false,
    downloadEnabledFallback: false,
    minUploadLevelFallback: 0,
    minUploadVipLevelFallback: 0,
    allowedExtensionsFallback: ["zip", "rar", "7z", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt"],
    maxFileSizeMbFallback: 20,
  })
  const existingUploadObjectStorageSettings = resolveUploadObjectStorageSettings({
    appStateJson: existing.appStateJson,
    forcePathStyleFallback: true,
  })
  const existingUploadImageProcessingSettings = resolveUploadImageProcessingSettings({
    appStateJson: existing.appStateJson,
  })
  const uploadImageMaxWidthPx = body.uploadImageMaxWidthPx === undefined
    ? existingUploadImageProcessingSettings.maxWidthPx
    : normalizeUploadImageDimension(body.uploadImageMaxWidthPx, existingUploadImageProcessingSettings.maxWidthPx)
  const uploadImageMaxHeightPx = body.uploadImageMaxHeightPx === undefined
    ? existingUploadImageProcessingSettings.maxHeightPx
    : normalizeUploadImageDimension(body.uploadImageMaxHeightPx, existingUploadImageProcessingSettings.maxHeightPx)
  const markdownImageUploadEnabled = body.markdownImageUploadEnabled === undefined
    ? existingMarkdownImageUploadSettings.enabled
    : Boolean(body.markdownImageUploadEnabled)
  const imageWatermarkEnabled = body.imageWatermarkEnabled === undefined
    ? existingImageWatermarkSettings.enabled
    : Boolean(body.imageWatermarkEnabled)
  const imageWatermarkTextEnabled = body.imageWatermarkTextEnabled === undefined
    ? existingImageWatermarkSettings.textEnabled
    : Boolean(body.imageWatermarkTextEnabled)
  const imageWatermarkText = body.imageWatermarkText === undefined
    ? existingImageWatermarkSettings.text
    : readOptionalStringField(body, "imageWatermarkText")
  const imageWatermarkTextPosition = (readOptionalStringField(body, "imageWatermarkTextPosition") || readOptionalStringField(body, "imageWatermarkPosition") || existingImageWatermarkSettings.textPosition) as ImageWatermarkPosition
  const imageWatermarkTextTiled = body.imageWatermarkTextTiled === undefined
    ? body.imageWatermarkTiled === undefined
      ? existingImageWatermarkSettings.textTiled
      : Boolean(body.imageWatermarkTiled)
    : Boolean(body.imageWatermarkTextTiled)
  const imageWatermarkTextOpacity = normalizeNonNegativeInteger(body.imageWatermarkTextOpacity ?? body.imageWatermarkOpacity, existingImageWatermarkSettings.textOpacity)
  const imageWatermarkTextFontSize = normalizePositiveInteger(body.imageWatermarkTextFontSize ?? body.imageWatermarkFontSize, existingImageWatermarkSettings.textFontSize)
  const submittedImageWatermarkFontAssets = body.imageWatermarkFontAssets === undefined
    ? existingImageWatermarkSettings.fontAssets
    : normalizeWatermarkFontAssets(body.imageWatermarkFontAssets)
  const existingImageWatermarkFontAssetIds = new Set(existingImageWatermarkSettings.fontAssets.map((asset) => asset.id))
  const imageWatermarkFontAssets = [
    ...existingImageWatermarkSettings.fontAssets,
    ...submittedImageWatermarkFontAssets.filter((asset) => existingImageWatermarkFontAssetIds.has(asset.id)),
  ].filter((asset, index, assets) => assets.findIndex((item) => item.id === asset.id) === index)
  const imageWatermarkTextFontFamily = body.imageWatermarkTextFontFamily === undefined
    ? body.imageWatermarkFontFamily === undefined
      ? existingImageWatermarkSettings.textFontFamily
      : readOptionalStringField(body, "imageWatermarkFontFamily")
    : readOptionalStringField(body, "imageWatermarkTextFontFamily")
  const resolvedImageWatermarkTextFontFamily = resolveKnownWatermarkFontFamily(imageWatermarkTextFontFamily, imageWatermarkFontAssets)
  const imageWatermarkTextMargin = normalizeNonNegativeInteger(body.imageWatermarkTextMargin ?? body.imageWatermarkMargin, existingImageWatermarkSettings.textMargin)
  const imageWatermarkTextColor = readOptionalStringField(body, "imageWatermarkTextColor") || readOptionalStringField(body, "imageWatermarkColor") || existingImageWatermarkSettings.textColor
  const imageWatermarkLogoEnabled = body.imageWatermarkLogoEnabled === undefined
    ? existingImageWatermarkSettings.logoEnabled
    : Boolean(body.imageWatermarkLogoEnabled)
  const imageWatermarkLogoPath = body.imageWatermarkLogoPath === undefined
    ? existingImageWatermarkSettings.logoPath
    : readOptionalStringField(body, "imageWatermarkLogoPath")
  const imageWatermarkLogoPosition = (readOptionalStringField(body, "imageWatermarkLogoPosition") || existingImageWatermarkSettings.logoPosition) as ImageWatermarkPosition
  const imageWatermarkLogoTiled = body.imageWatermarkLogoTiled === undefined
    ? existingImageWatermarkSettings.logoTiled
    : Boolean(body.imageWatermarkLogoTiled)
  const imageWatermarkLogoOpacity = normalizeNonNegativeInteger(body.imageWatermarkLogoOpacity, existingImageWatermarkSettings.logoOpacity)
  const imageWatermarkLogoMargin = normalizeNonNegativeInteger(body.imageWatermarkLogoMargin, existingImageWatermarkSettings.logoMargin)
  const imageWatermarkLogoScalePercent = normalizePositiveInteger(body.imageWatermarkLogoScalePercent, existingImageWatermarkSettings.logoScalePercent)
  const attachmentUploadEnabled = body.attachmentUploadEnabled === undefined
    ? existingAttachmentFeatureSettings.uploadEnabled
    : Boolean(body.attachmentUploadEnabled)
  const attachmentDownloadEnabled = body.attachmentDownloadEnabled === undefined
    ? existingAttachmentFeatureSettings.downloadEnabled
    : Boolean(body.attachmentDownloadEnabled)
  const attachmentMinUploadLevel = normalizeNonNegativeInteger(body.attachmentMinUploadLevel, existingAttachmentFeatureSettings.minUploadLevel)
  const attachmentMinUploadVipLevel = normalizeNonNegativeInteger(body.attachmentMinUploadVipLevel, existingAttachmentFeatureSettings.minUploadVipLevel)
  const attachmentAllowedExtensions = Array.from(new Set(readOptionalStringField(body, "attachmentAllowedExtensions").split(/[，,\s]+/).map((item) => item.trim().toLowerCase().replace(/^\./, "")).filter(Boolean)))
  const attachmentMaxFileSizeMb = normalizePositiveInteger(body.attachmentMaxFileSizeMb, existingAttachmentFeatureSettings.maxFileSizeMb)
  const uploadS3ForcePathStyle = body.uploadS3ForcePathStyle === undefined
    ? existingUploadObjectStorageSettings.forcePathStyle
    : Boolean(body.uploadS3ForcePathStyle)

  if (uploadAllowedImageTypes.length === 0) {
    apiError(400, "请至少配置一种允许上传的图片格式")
  }

  if (uploadAvatarMaxFileSizeMb > uploadMaxFileSizeMb) {
    apiError(400, "头像上传大小限制不能大于通用上传大小限制")
  }

  if (attachmentAllowedExtensions.length === 0) {
    apiError(400, "请至少配置一种允许上传的附件格式")
  }

  if (imageWatermarkEnabled && imageWatermarkTextEnabled && !imageWatermarkText.trim()) {
    apiError(400, "启用文字水印时请填写水印文字")
  }

  if (imageWatermarkEnabled && imageWatermarkLogoEnabled && !imageWatermarkLogoPath.trim()) {
    apiError(400, "启用图片水印时请上传或填写水印图片")
  }

  if (imageWatermarkEnabled && !imageWatermarkTextEnabled && !imageWatermarkLogoEnabled) {
    apiError(400, "启用水印时请至少开启文字水印或图片水印")
  }

  if (imageWatermarkText.length > WATERMARK_TEXT_MAX_LENGTH) {
    apiError(400, `水印文字长度不能超过 ${WATERMARK_TEXT_MAX_LENGTH} 个字符`)
  }

  const appStateWithMarkdownImageUpload = mergeMarkdownImageUploadSettings(existing.appStateJson, {
    enabled: markdownImageUploadEnabled,
  })
  const appStateWithImageWatermark = mergeImageWatermarkSettings(appStateWithMarkdownImageUpload, {
    enabled: imageWatermarkEnabled,
    fontAssets: imageWatermarkFontAssets,
    textEnabled: imageWatermarkTextEnabled,
    text: imageWatermarkText,
    textPosition: imageWatermarkTextPosition,
    textTiled: imageWatermarkTextTiled,
    textOpacity: imageWatermarkTextOpacity,
    textFontSize: imageWatermarkTextFontSize,
    textFontFamily: resolvedImageWatermarkTextFontFamily,
    textMargin: imageWatermarkTextMargin,
    textColor: imageWatermarkTextColor,
    logoEnabled: imageWatermarkLogoEnabled,
    logoPath: imageWatermarkLogoPath,
    logoPosition: imageWatermarkLogoPosition,
    logoTiled: imageWatermarkLogoTiled,
    logoOpacity: imageWatermarkLogoOpacity,
    logoMargin: imageWatermarkLogoMargin,
    logoScalePercent: imageWatermarkLogoScalePercent,
    position: imageWatermarkTextPosition,
    tiled: imageWatermarkTextTiled,
    opacity: imageWatermarkTextOpacity,
    fontSize: imageWatermarkTextFontSize,
    fontFamily: resolvedImageWatermarkTextFontFamily,
    margin: imageWatermarkTextMargin,
    color: imageWatermarkTextColor,
  })
  const appStateWithAttachmentFeature = mergeAttachmentFeatureSettings(appStateWithImageWatermark, {
    uploadEnabled: attachmentUploadEnabled,
    downloadEnabled: attachmentDownloadEnabled,
    minUploadLevel: attachmentMinUploadLevel,
    minUploadVipLevel: attachmentMinUploadVipLevel,
    allowedExtensions: attachmentAllowedExtensions,
    maxFileSizeMb: attachmentMaxFileSizeMb,
  })
  const appStateWithImageProcessing = mergeUploadImageProcessingSettings(appStateWithAttachmentFeature, {
    maxWidthPx: uploadImageMaxWidthPx,
    maxHeightPx: uploadImageMaxHeightPx,
  })
  const appStateJson = mergeUploadObjectStorageSettings(appStateWithImageProcessing, {
    forcePathStyle: uploadS3ForcePathStyle,
  })
  const currentSensitiveStateJson = ("sensitiveStateJson" in existing ? existing.sensitiveStateJson : null) ?? null
  const existingUploadSensitiveConfig = resolveUploadStorageSensitiveConfig(currentSensitiveStateJson)
  const nextUploadS3AccessKeyId = uploadProvider === "s3"
    ? (uploadS3AccessKeyId || existingUploadSensitiveConfig.accessKeyId)
    : null
  const nextUploadS3SecretAccessKey = uploadProvider === "s3"
    ? (uploadS3SecretAccessKey || existingUploadSensitiveConfig.secretAccessKey)
    : null

  if (uploadProvider === "s3" && (!uploadOssBucket || !uploadOssEndpoint || !nextUploadS3AccessKeyId || !nextUploadS3SecretAccessKey)) {
    apiError(400, "对象存储模式下必须完整填写 Bucket、Endpoint、Access Key ID 和 Secret Access Key")
  }

  const sensitiveStateJson = mergeUploadStorageSensitiveConfig(currentSensitiveStateJson, {
    accessKeyId: nextUploadS3AccessKeyId,
    secretAccessKey: nextUploadS3SecretAccessKey,
  })

  const settings = await updateSiteSettingsRecord(existing.id, {
    uploadProvider,
    uploadLocalPath,
    uploadBaseUrl,
    uploadOssBucket,
    uploadOssRegion,
    uploadOssEndpoint,
    uploadRequireLogin,
    uploadAllowedImageTypes: uploadAllowedImageTypes.join(","),
    uploadMaxFileSizeMb,
    uploadAvatarMaxFileSizeMb,
    appStateJson,
    sensitiveStateJson,
  })
  const savedUploadCredentials = resolveUploadStorageSensitiveConfig(settings.sensitiveStateJson)
  const uploadS3CredentialsConfigured = Boolean(
    savedUploadCredentials.accessKeyId && savedUploadCredentials.secretAccessKey,
  )

  if (uploadProvider === "s3" && !uploadS3CredentialsConfigured) {
    apiError(500, "对象存储密钥保存失败，请重新填写并保存")
  }

  return finalizeSiteSettingsUpdate({
    settings: { uploadS3CredentialsConfigured },
    message: "上传设置已保存",
  })
}
