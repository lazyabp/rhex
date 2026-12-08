import nodemailer from "nodemailer"

import { enqueueBackgroundJob } from "@/lib/background-jobs"
import { isEmailBusinessSwitchEnabled, type EmailBusinessSwitchKey } from "@/lib/email-business-switches"
import { renderEmailTemplate } from "@/lib/email-template-settings"
import { getServerSiteSettings } from "@/lib/site-settings"

type MailerSettings = Awaited<ReturnType<typeof getServerSiteSettings>>

export interface MailerTransportConfig {
  siteName?: string | null
  smtpHost?: string | null
  smtpPort?: number | null
  smtpUser?: string | null
  smtpPass?: string | null
  smtpFrom?: string | null
  smtpSecure?: boolean
  resendEnabled?: boolean
  resendApiKey?: string | null
  resendFrom?: string | null
}

interface ResendTransportConfig {
  apiKey: string
  from: string
}

interface MailerContext {
  settings: MailerSettings
  transporter: ReturnType<typeof nodemailer.createTransport> | null
  smtpFrom: string | null
  resend: ResendTransportConfig | null
}

interface OutboundEmailMessage {
  to: string
  subject: string
  text: string
  html: string
}

const RESEND_API_URL = "https://api.resend.com/emails"
const RESEND_TIMEOUT_MS = 15_000

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function hasSmtpTransportConfig(settings: MailerTransportConfig) {
  return Boolean(settings.smtpHost && settings.smtpPort && settings.smtpUser && settings.smtpPass && settings.smtpFrom)
}

function hasResendTransportConfig(settings: MailerTransportConfig) {
  return Boolean(settings.resendApiKey && settings.resendFrom)
}

export function hasConfiguredMailer(settings: MailerSettings) {
  return hasResendTransportConfig(settings) && settings.resendEnabled
    || hasSmtpTransportConfig(settings) && Boolean(settings.smtpEnabled)
}

export async function canSendEmail() {
  const settings = await getServerSiteSettings()
  return hasConfiguredMailer(settings)
}

export async function canSendBusinessEmail(key: EmailBusinessSwitchKey) {
  const settings = await getServerSiteSettings()
  return hasConfiguredMailer(settings) && isEmailBusinessSwitchEnabled(settings.emailBusinessSwitches, key)
}

async function shouldDeliverBusinessEmail(key: EmailBusinessSwitchKey) {
  return canSendBusinessEmail(key)
}

async function createMailerContext(config?: MailerTransportConfig): Promise<MailerContext> {
  const siteSettings = await getServerSiteSettings()
  const settings = config ?? siteSettings

  const resendReady = hasResendTransportConfig(settings)
    && (config ? config.resendEnabled !== false : Boolean(siteSettings.resendEnabled))
  const smtpReady = hasSmtpTransportConfig(settings) && (config ? true : Boolean(siteSettings.smtpEnabled))

  if (!resendReady && !smtpReady) {
    throw new Error("当前未启用可用的邮件发送通道，请先到后台基础设置中启用并配置 RESEND 或 SMTP")
  }

  const smtpHost = settings.smtpHost
  const smtpPort = settings.smtpPort
  const smtpUser = settings.smtpUser
  const smtpPass = settings.smtpPass
  const smtpFrom = settings.smtpFrom
  const transporter = smtpReady && smtpHost && smtpPort && smtpUser && smtpPass && smtpFrom
    ? nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: settings.smtpSecure ?? false,
      auth: { user: smtpUser, pass: smtpPass },
    })
    : null

  return {
    settings: {
      ...siteSettings,
      ...settings,
      siteName: settings.siteName || siteSettings.siteName,
    } as MailerSettings,
    transporter,
    smtpFrom: smtpFrom ?? null,
    resend: resendReady && settings.resendApiKey && settings.resendFrom
      ? { apiKey: settings.resendApiKey, from: settings.resendFrom }
      : null,
  }
}

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

async function sendResendEmail(config: ResendTransportConfig, message: OutboundEmailMessage) {
  let response: Response
  try {
    response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    })
  } catch (error) {
    throw new Error(`RESEND 请求失败：${describeError(error)}`)
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).trim().slice(0, 300)
    throw new Error(`RESEND 发送失败（HTTP ${response.status}）${detail ? `：${detail}` : ""}`)
  }
}

async function deliverThroughConfiguredMailer(context: MailerContext, message: OutboundEmailMessage) {
  if (context.resend) {
    try {
      await sendResendEmail(context.resend, message)
      return
    } catch (error) {
      if (!context.transporter || !context.smtpFrom) {
        throw error
      }
      console.warn(`[mailer] RESEND 发送失败，尝试 SMTP 发送：${describeError(error)}`)
    }
  }

  if (!context.transporter || !context.smtpFrom) {
    throw new Error("当前没有可用的邮件发送通道")
  }

  await context.transporter.sendMail({
    from: context.smtpFrom,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  })
}


export function sendRegisterVerificationEmail(input: { to: string; code: string }) {
  return enqueueBackgroundJob("email.register-verification", input)
}

export async function deliverRegisterVerificationEmail(input: { to: string; code: string }) {
  if (!(await shouldDeliverBusinessEmail("registerVerification"))) {
    return
  }
  const context = await createMailerContext()
  const variables = {
    siteName: context.settings.siteName,
    code: input.code,
    username: "",
  }

  await deliverThroughConfiguredMailer(context, {
    to: input.to,
    subject: renderEmailTemplate(context.settings.registrationEmailTemplates.registerVerification.subject, variables),
    text: renderEmailTemplate(context.settings.registrationEmailTemplates.registerVerification.text, variables),
    html: renderEmailTemplate(context.settings.registrationEmailTemplates.registerVerification.html, variables),
  })
}

export function sendResetPasswordVerificationEmail(input: { to: string; code: string; username: string }) {
  return enqueueBackgroundJob("email.reset-password-verification", input)
}

export async function deliverResetPasswordVerificationEmail(input: { to: string; code: string; username: string }) {
  if (!(await shouldDeliverBusinessEmail("resetPasswordVerification"))) {
    return
  }
  const context = await createMailerContext()
  const variables = {
    siteName: context.settings.siteName,
    code: input.code,
    username: input.username,
  }

  await deliverThroughConfiguredMailer(context, {
    to: input.to,
    subject: renderEmailTemplate(context.settings.registrationEmailTemplates.resetPasswordVerification.subject, variables),
    text: renderEmailTemplate(context.settings.registrationEmailTemplates.resetPasswordVerification.text, variables),
    html: renderEmailTemplate(context.settings.registrationEmailTemplates.resetPasswordVerification.html, variables),
  })
}

export function sendPasswordChangeVerificationEmail(input: { to: string; code: string; username: string }) {
  return enqueueBackgroundJob("email.password-change-verification", input)
}

export async function deliverPasswordChangeVerificationEmail(input: { to: string; code: string; username: string }) {
  if (!(await shouldDeliverBusinessEmail("passwordChangeVerification"))) {
    return
  }
  const context = await createMailerContext()
  const variables = {
    siteName: context.settings.siteName,
    code: input.code,
    username: input.username,
  }

  await deliverThroughConfiguredMailer(context, {
    to: input.to,
    subject: renderEmailTemplate(context.settings.registrationEmailTemplates.passwordChangeVerification.subject, variables),
    text: renderEmailTemplate(context.settings.registrationEmailTemplates.passwordChangeVerification.text, variables),
    html: renderEmailTemplate(context.settings.registrationEmailTemplates.passwordChangeVerification.html, variables),
  })
}

export function sendLoginIpChangeAlertEmail(input: {
  to: string
  username: string
  displayName?: string | null
  previousIp: string
  currentIp: string
  loginAt: string
  userAgent?: string | null
}) {
  return enqueueBackgroundJob("email.login-ip-change-alert", input)
}

export async function deliverLoginIpChangeAlertEmail(input: {
  to: string
  username: string
  displayName?: string | null
  previousIp: string
  currentIp: string
  loginAt: string
  userAgent?: string | null
}) {
  if (!(await shouldDeliverBusinessEmail("loginIpChangeAlert"))) {
    return
  }
  const context = await createMailerContext()
  const accountName = input.displayName?.trim() || input.username
  const userAgent = input.userAgent?.trim() || "未知设备"
  const safeAccountName = escapeHtml(accountName)
  const safeUsername = escapeHtml(input.username)
  const safeCurrentIp = escapeHtml(input.currentIp)
  const safePreviousIp = escapeHtml(input.previousIp)
  const safeLoginAt = escapeHtml(input.loginAt)
  const safeUserAgent = escapeHtml(userAgent)
  const textVariables = {
    siteName: context.settings.siteName,
    displayName: accountName,
    username: input.username,
    currentIp: input.currentIp,
    previousIp: input.previousIp,
    loginAt: input.loginAt,
    userAgent,
  }
  const htmlVariables = {
    siteName: escapeHtml(context.settings.siteName),
    displayName: safeAccountName,
    username: safeUsername,
    currentIp: safeCurrentIp,
    previousIp: safePreviousIp,
    loginAt: safeLoginAt,
    userAgent: safeUserAgent,
  }

  await deliverThroughConfiguredMailer(context, {
    to: input.to,
    subject: renderEmailTemplate(context.settings.registrationEmailTemplates.loginIpChangeAlert.subject, textVariables),
    text: renderEmailTemplate(context.settings.registrationEmailTemplates.loginIpChangeAlert.text, textVariables),
    html: renderEmailTemplate(context.settings.registrationEmailTemplates.loginIpChangeAlert.html, htmlVariables),
  })
}

export function sendPaymentGatewayOrderSuccessEmail(input: {
  to: string
  merchantOrderNo: string
  bizScene: string
  orderSubject: string
  amountFen: number
  currency: string
  providerCode: string
  channelCode: string
  paidAt: string
  username: string
  pointName?: string | null
  points?: number | null
  bonusPoints?: number | null
  totalPoints?: number | null
}) {
  return enqueueBackgroundJob("email.payment-gateway-order-success", input)
}

export async function deliverPaymentGatewayOrderSuccessEmail(input: {
  to: string
  merchantOrderNo: string
  bizScene: string
  orderSubject: string
  amountFen: number
  currency: string
  providerCode: string
  channelCode: string
  paidAt: string
  username: string
  pointName?: string | null
  points?: number | null
  bonusPoints?: number | null
  totalPoints?: number | null
}) {
  if (!(await shouldDeliverBusinessEmail("paymentOrderSuccess"))) {
    return
  }
  const context = await createMailerContext()
  const variables = {
    siteName: context.settings.siteName,
    merchantOrderNo: input.merchantOrderNo,
    bizScene: input.bizScene,
    orderSubject: input.orderSubject,
    amount: `${input.currency} ${(input.amountFen / 100).toFixed(2)}`,
    currency: input.currency,
    providerCode: input.providerCode,
    channelCode: input.channelCode,
    paidAt: input.paidAt,
    username: input.username,
    pointName: input.pointName ?? "",
    points: typeof input.points === "number" ? String(input.points) : "",
    bonusPoints: typeof input.bonusPoints === "number" ? String(input.bonusPoints) : "",
    totalPoints: typeof input.totalPoints === "number" ? String(input.totalPoints) : "",
  }

  await deliverThroughConfiguredMailer(context, {
    to: input.to,
    subject: renderEmailTemplate(context.settings.registrationEmailTemplates.paymentOrderSuccessNotification.subject, variables),
    text: renderEmailTemplate(context.settings.registrationEmailTemplates.paymentOrderSuccessNotification.text, variables),
    html: renderEmailTemplate(context.settings.registrationEmailTemplates.paymentOrderSuccessNotification.html, variables),
  })
}

export function sendUserNotificationEmail(input: {
  to: string
  subject: string
  text: string
  html: string
  businessKey?: EmailBusinessSwitchKey
}) {
  return enqueueBackgroundJob("email.generic", input)
}

export async function deliverUserNotificationEmail(input: {
  to: string
  subject: string
  text: string
  html: string
  businessKey?: EmailBusinessSwitchKey
}) {
  if (input.businessKey && !(await shouldDeliverBusinessEmail(input.businessKey))) {
    return
  }
  const context = await createMailerContext()

  await deliverThroughConfiguredMailer(context, {
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  })
}

export function sendSmtpTestEmail(input: MailerTransportConfig & { to: string }) {
  return enqueueBackgroundJob("email.smtp-test", input)
}

export async function deliverSmtpTestEmail(input: MailerTransportConfig & { to: string }) {
  const context = await createMailerContext({
    siteName: input.siteName,
    smtpHost: input.smtpHost,
    smtpPort: input.smtpPort,
    smtpUser: input.smtpUser,
    smtpPass: input.smtpPass,
    smtpFrom: input.smtpFrom,
    smtpSecure: input.smtpSecure,
    resendEnabled: input.resendEnabled,
    resendApiKey: input.resendApiKey,
    resendFrom: input.resendFrom,
  })

  const siteName = context.settings.siteName
  await deliverThroughConfiguredMailer(context, {
    to: input.to,
    subject: `${siteName} 邮件发送测试`,
    text: `这是一封来自 ${siteName} 的测试邮件。若你收到此邮件，说明当前邮件发送通道可正常工作。`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.7;color:#111"><h2>${escapeHtml(siteName)} 邮件发送测试</h2><p>这是一封后台手动触发的测试邮件。</p><p>如果你收到这封邮件，说明当前邮件发送通道可以正常发送。</p></div>`,
  })
}
