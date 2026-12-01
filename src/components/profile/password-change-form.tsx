"use client"

import { useState } from "react"

import { Button } from "@/components/ui/rbutton"
import { toast } from "@/components/ui/toast"
import { useTranslations } from "next-intl"

type MemberTranslator = ReturnType<typeof useTranslations<"member">>

interface PasswordChangeFormProps {
  embedded?: boolean
  requireEmailVerification?: boolean
  emailDeliveryEnabled?: boolean
  currentEmail?: string | null
  currentEmailVerified?: boolean
}

function resolvePasswordChangeBlockReason(input: {
  requireEmailVerification: boolean
  emailDeliveryEnabled: boolean
  currentEmail: string
  currentEmailVerified: boolean
}, t: MemberTranslator) {
  if (!input.requireEmailVerification) {
    return ""
  }

  if (!input.emailDeliveryEnabled) {
    return t("password.smtpUnavailable")
  }

  if (!input.currentEmail) {
    return t("password.emailNotBound")
  }

  if (!input.currentEmailVerified) {
    return t("password.emailNotVerified")
  }

  return ""
}

export function PasswordChangeForm({
  embedded = false,
  requireEmailVerification = false,
  emailDeliveryEnabled = false,
  currentEmail = null,
  currentEmailVerified = false,
}: PasswordChangeFormProps) {
  const t = useTranslations("member")
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [emailCode, setEmailCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [sendingCode, setSendingCode] = useState(false)
  const normalizedEmail = currentEmail?.trim() ?? ""
  const blockedReason = resolvePasswordChangeBlockReason({
    requireEmailVerification,
    emailDeliveryEnabled,
    currentEmail: normalizedEmail,
    currentEmailVerified,
  }, t)
  const submitDisabled = loading || Boolean(blockedReason)

  async function handleSendCode() {
    if (blockedReason) {
      toast.warning(blockedReason, t("password.title"))
      return
    }

    setSendingCode(true)

    try {
      const response = await fetch("/api/profile/password/send-code", {
        method: "POST",
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("password.codeFailed"))
      }

      toast.success(result.message ?? t("password.codeSent"), t("password.title"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("password.codeFailed"), t("password.title"))
    } finally {
      setSendingCode(false)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (blockedReason) {
      toast.warning(blockedReason, t("password.title"))
      return
    }

    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.warning(t("password.incomplete"), t("password.title"))
      return
    }

    if (newPassword !== confirmPassword) {
      toast.warning(t("password.mismatch"), t("password.title"))
      return
    }

    if (requireEmailVerification && !emailCode) {
      toast.warning(t("password.codeRequired"), t("password.title"))
      return
    }

    setLoading(true)
    const response = await fetch("/api/profile/password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        currentPassword,
        newPassword,
        emailCode: requireEmailVerification ? emailCode : "",
      }),
    })
    const result = await response.json()
    setLoading(false)

    if (!response.ok) {
      toast.error(result.message ?? t("password.changeFailed"), t("password.changeFailedTitle"))
      return
    }

    toast.success(result.message ?? t("password.updated"), t("password.changeSuccess"))
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
    setEmailCode("")
  }

  return (
    <form onSubmit={handleSubmit} className={embedded ? "space-y-4" : "space-y-4 rounded-xl border border-border bg-card p-5"}>
      {requireEmailVerification ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium">{t("password.emailSecurity")}</p>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">{t("password.emailSecurityHint")}</p>
          </div>
          {normalizedEmail ? (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">{t("password.currentEmail")}</p>
              <p className="text-sm font-medium">{normalizedEmail}</p>
            </div>
          ) : null}
          {blockedReason ? (
            <div className="rounded-[16px] border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-800">
              {blockedReason}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <p className="text-sm font-medium">{t("password.emailCode")}</p>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <input
                    value={emailCode}
                    onChange={(event) => setEmailCode(event.target.value)}
                    className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden"
                    placeholder={t("password.codePlaceholder")}
                  />
                  <Button type="button" variant="outline" disabled={sendingCode} onClick={handleSendCode}>
                    {sendingCode ? t("password.sending") : t("password.sendCode")}
                  </Button>
                </div>
              </div>
              <p className="text-xs leading-6 text-muted-foreground">{t("password.resendHint")}</p>
            </>
          )}
        </div>
      ) : null}
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("password.currentPassword")}</p>
        <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("password.newPassword")}</p>
        <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("password.confirmPassword")}</p>
        <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" />
      </div>
      <Button disabled={submitDisabled}>{loading ? t("password.saving") : t("password.title")}</Button>
    </form>
  )
}
