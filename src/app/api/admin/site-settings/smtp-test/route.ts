import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody, readOptionalNumberField, readOptionalStringField } from "@/lib/api-route"
import { sendSmtpTestEmail } from "@/lib/mailer"

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function extractEmailAddress(value: string) {
  return value.match(/<([^<>@\s]+@[^<>@\s]+)>/)?.[1] || value.trim()
}

export const POST = createAdminRouteHandler(async ({ request }) => {
  const body = await readJsonBody(request)
  const recipient = readOptionalStringField(body, "recipient")
  const siteName = readOptionalStringField(body, "siteName") || "站点"
  const smtpHost = readOptionalStringField(body, "smtpHost")
  const smtpPort = readOptionalNumberField(body, "smtpPort")
  const smtpUser = readOptionalStringField(body, "smtpUser")
  const smtpPass = readOptionalStringField(body, "smtpPass")
  const smtpFrom = readOptionalStringField(body, "smtpFrom")
  const smtpSecure = body.smtpSecure === true
  const resendEnabled = body.resendEnabled === true
  const resendApiKey = readOptionalStringField(body, "resendApiKey")
  const resendFrom = readOptionalStringField(body, "resendFrom")

  if (!recipient) {
    apiError(400, "请填写测试收件邮箱")
  }

  if (!isValidEmail(recipient)) {
    apiError(400, "测试收件邮箱格式不正确")
  }

  const smtpReady = Boolean(smtpHost && smtpPort && smtpUser && smtpPass && smtpFrom)
  const resendFromEmail = resendFrom ? extractEmailAddress(resendFrom) : ""
  const resendReady = Boolean(resendEnabled && resendApiKey && isValidEmail(resendFromEmail))

  if (!smtpReady && !resendReady) {
    apiError(400, "请至少完整填写 RESEND 的 API Key 和发件人地址，或完整填写 SMTP 的主机、端口、账号、密码和发件人地址")
  }

  if (resendEnabled && resendApiKey && !resendReady) {
    apiError(400, "RESEND 发件人地址格式不正确")
  }

  await sendSmtpTestEmail({
    to: recipient,
    siteName,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpFrom,
    smtpSecure,
    resendEnabled,
    resendApiKey,
    resendFrom,
  })

  return apiSuccess(undefined, `测试邮件已加入发送队列：${recipient}`)
}, {
  errorMessage: "发送测试邮件失败",
  logPrefix: "[api/admin/site-settings/smtp-test:POST] unexpected error",
  unauthorizedMessage: "无权操作",
  permission: "admin.operations.manage",
})
