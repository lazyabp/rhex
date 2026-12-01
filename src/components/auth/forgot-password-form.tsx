"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"

import { SmsCaptchaDialog, type SmsCaptchaPayload } from "@/components/auth/sms-captcha-dialog"
import { Button } from "@/components/ui/rbutton"
import { TextField } from "@/components/ui/text-field"
import { toast } from "@/components/ui/toast"
import type { SiteSettingsData } from "@/lib/site-settings"
import { SMS_CODE_COOLDOWN_SECONDS } from "@/lib/sms-verification"

export function ForgotPasswordForm({
  settings,
  smsAvailable,
}: {
  settings: SiteSettingsData
  smsAvailable: boolean
}) {
  const router = useRouter()
  const t = useTranslations("auth")
  const [channel, setChannel] = useState<"EMAIL" | "PHONE">("EMAIL")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [message, setMessage] = useState("")
  const [sending, setSending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [smsCaptchaOpen, setSmsCaptchaOpen] = useState(false)

  useEffect(() => {
    if (countdown <= 0) {
      return
    }

    const timer = window.setInterval(() => {
      setCountdown((current) => Math.max(0, current - 1))
    }, 1000)

    return () => window.clearInterval(timer)
  }, [countdown])

  async function sendCode(captchaPayload: SmsCaptchaPayload = {}) {
    const target = channel === "EMAIL" ? email.trim() : phone.trim()

    if (!target) {
      const errorMessage = channel === "EMAIL" ? t("forgotPassword.enterEmail") : t("forgotPassword.enterPhone")
      setMessage(errorMessage)
      toast.warning(errorMessage, t("forgotPassword.sendTitle"))
      return
    }

    if (channel === "PHONE" && !smsAvailable) {
      const errorMessage = t("forgotPassword.smsUnavailable")
      setMessage(errorMessage)
      toast.warning(errorMessage, t("forgotPassword.sendTitle"))
      return
    }

    setSending(true)
    setMessage("")

    try {
      const response = await fetch("/api/auth/forgot-password/send-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(channel === "EMAIL" ? { channel, email } : { channel, phone, ...captchaPayload }),
      })

      const result = await response.json()

      if (!response.ok) {
        const errorMessage = result.message ?? t("forgotPassword.sendFailed")
        setMessage(errorMessage)
        toast.error(errorMessage, t("forgotPassword.sendTitle"))
        setSmsCaptchaOpen(false)
        return
      }

      const successMessage = result.message ?? (channel === "EMAIL" ? t("forgotPassword.sentEmail") : t("forgotPassword.sentPhone"))
      setMessage(successMessage)
      toast.success(successMessage, t("forgotPassword.sendTitle"))
      setSmsCaptchaOpen(false)
      setCountdown(Number(result.data?.cooldownSeconds ?? SMS_CODE_COOLDOWN_SECONDS))
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : t("forgotPassword.sendFailed")
      setMessage(errorMessage)
      toast.error(errorMessage, t("forgotPassword.sendTitle"))
      setSmsCaptchaOpen(false)
    } finally {
      setSending(false)
    }
  }

  function handleSendCode() {
    if (sending || countdown > 0) {
      return
    }

    if (channel !== "PHONE" || settings.smsCaptchaMode === "OFF") {
      void sendCode()
      return
    }

    if (!phone.trim()) {
      setMessage(t("forgotPassword.enterPhone"))
      toast.warning(t("forgotPassword.enterPhone"), t("forgotPassword.sendTitle"))
      return
    }

    if (!smsAvailable) {
      setMessage(t("forgotPassword.smsUnavailable"))
      toast.warning(t("forgotPassword.smsUnavailable"), t("forgotPassword.sendTitle"))
      return
    }

    setSmsCaptchaOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!(channel === "EMAIL" ? email.trim() : phone.trim()) || !code.trim() || !password || !confirmPassword) {
      const errorMessage = t("forgotPassword.incomplete")
      setMessage(errorMessage)
      toast.warning(errorMessage, t("forgotPassword.sendTitle"))
      return
    }

    if (password !== confirmPassword) {
      const errorMessage = t("forgotPassword.passwordMismatch")
      setMessage(errorMessage)
      toast.warning(errorMessage, t("forgotPassword.sendTitle"))
      return
    }

    setSubmitting(true)
    setMessage("")

    const response = await fetch("/api/auth/forgot-password/reset", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        channel,
        email: channel === "EMAIL" ? email : undefined,
        phone: channel === "PHONE" ? phone : undefined,
        code,
        password,
        confirmPassword,
      }),
    })

    const result = await response.json()

    if (!response.ok) {
      const errorMessage = result.message ?? t("forgotPassword.resetFailed")
      setMessage(errorMessage)
      toast.error(errorMessage, t("forgotPassword.sendTitle"))
      setSubmitting(false)
      return
    }

    const successMessage = result.message ?? t("forgotPassword.resetSuccess")
    setMessage(successMessage)
    toast.success(successMessage, t("forgotPassword.sendTitle"))
    setSubmitting(false)
    router.push("/login")
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex gap-2">
        <Button type="button" variant={channel === "EMAIL" ? "default" : "outline"} onClick={() => setChannel("EMAIL")}>{t("forgotPassword.emailTab")}</Button>
        {smsAvailable ? (
          <Button type="button" variant={channel === "PHONE" ? "default" : "outline"} onClick={() => setChannel("PHONE")}>{t("forgotPassword.phoneTab")}</Button>
        ) : null}
      </div>

      {channel === "EMAIL" ? (
        <TextField label={t("forgotPassword.emailLabel")} value={email} onChange={setEmail} placeholder={t("forgotPassword.emailPlaceholder")} type="email" required background="card" />
      ) : (
        <TextField label={t("forgotPassword.phoneLabel")} value={phone} onChange={setPhone} placeholder={t("forgotPassword.phonePlaceholder")} type="tel" required background="card" />
      )}

      <div className="flex flex-col gap-3 rounded-xl">
        <TextField label={channel === "EMAIL" ? t("forgotPassword.emailCodeLabel") : t("forgotPassword.phoneCodeLabel")} value={code} onChange={setCode} placeholder={t("forgotPassword.codePlaceholder")} required background="card" />
        <Button type="button" variant="outline" onClick={() => void handleSendCode()} disabled={sending || countdown > 0} className="w-full sm:w-auto">
          {sending ? t("forgotPassword.sending") : countdown > 0 ? t("forgotPassword.resendIn", { count: countdown }) : t("forgotPassword.sendCode")}
        </Button>
      </div>

      <TextField label={t("forgotPassword.newPasswordLabel")} value={password} onChange={setPassword} placeholder={t("forgotPassword.newPasswordPlaceholder")} type="password" required background="card" />
      <TextField label={t("forgotPassword.confirmPasswordLabel")} value={confirmPassword} onChange={setConfirmPassword} placeholder={t("forgotPassword.confirmPasswordPlaceholder")} type="password" required background="card" />

      <Button className="w-full" disabled={submitting}>
        {submitting ? t("forgotPassword.submitLoading") : t("forgotPassword.submit")}
      </Button>

      <div className="rounded-2xl border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
        {smsAvailable ? t("forgotPassword.smsHelp") : t("forgotPassword.emailHelp")}
      </div>

      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}

      <SmsCaptchaDialog
        open={smsCaptchaOpen}
        mode={settings.smsCaptchaMode}
        siteKey={settings.turnstileSiteKey}
        sending={sending}
        onClose={() => setSmsCaptchaOpen(false)}
        onVerified={(payload) => sendCode(payload)}
      />
    </form>
  )
}

