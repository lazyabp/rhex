"use client"

import { useState, useSyncExternalStore } from "react"
import { useTranslations } from "next-intl"
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser"

import { Button } from "@/components/ui/rbutton"
import { toast } from "@/components/ui/toast"
import { normalizeAuthRedirectTarget } from "@/lib/auth-redirect"

export interface PasskeyAuthPanelProps {
  mode: "login" | "register"
  redirectTarget?: string
}

function isValidUsername(value: string) {
  return /^[a-zA-Z0-9_]{3,20}$/.test(value)
}

function subscribeToWebAuthnSupport() {
  return () => undefined
}

function getWebAuthnSupportSnapshot() {
  return browserSupportsWebAuthn()
}

function getServerWebAuthnSupportSnapshot() {
  return true
}

export function PasskeyAuthPanel({ mode, redirectTarget = "/" }: PasskeyAuthPanelProps) {
  const t = useTranslations("auth")
  const supported = useSyncExternalStore(
    subscribeToWebAuthnSupport,
    getWebAuthnSupportSnapshot,
    getServerWebAuthnSupportSnapshot,
  )
  const [loading, setLoading] = useState(false)
  const [username, setUsername] = useState("")
  const [email, setEmail] = useState("")


  async function handleLogin() {
    setLoading(true)

    try {
      const optionsResponse = await fetch("/api/auth/passkey/login/options", {
        method: "POST",
      })
      const optionsResult = await optionsResponse.json()

      if (!optionsResponse.ok) {
        throw new Error(optionsResult.message ?? t("passkey.loginOptionsFailed"))
      }

      const authentication = await startAuthentication({
        optionsJSON: optionsResult.data.options,
      })

      const verifyResponse = await fetch("/api/auth/passkey/login/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ response: authentication }),
      })
      const verifyResult = await verifyResponse.json()

      if (!verifyResponse.ok) {
        throw new Error(verifyResult.message ?? t("passkey.loginFailedFallback"))
      }

      window.location.replace(normalizeAuthRedirectTarget(redirectTarget || verifyResult.data?.redirectTo))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("passkey.loginFailedFallback"), t("passkey.loginFailureTitle"))
    } finally {
      setLoading(false)
    }
  }

  async function handleRegister() {
    if (!isValidUsername(username)) {
      toast.warning(t("passkey.usernameInvalid"), t("passkey.validationTitle"))
      return
    }

    setLoading(true)

    try {
      const optionsResponse = await fetch("/api/auth/passkey/register/options", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username,
          email,
        }),
      })
      const optionsResult = await optionsResponse.json()

      if (!optionsResponse.ok) {
        throw new Error(optionsResult.message ?? t("passkey.registerOptionsFailed"))
      }

      const registration = await startRegistration({
        optionsJSON: optionsResult.data.options,
      })

      const verifyResponse = await fetch("/api/auth/passkey/register/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ response: registration }),
      })
      const verifyResult = await verifyResponse.json()

      if (!verifyResponse.ok) {
        throw new Error(verifyResult.message ?? t("passkey.registerFailedFallback"))
      }

      window.location.replace(normalizeAuthRedirectTarget(verifyResult.data?.redirectTo))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("passkey.registerFailedFallback"), t("passkey.authFailureTitle"))
    } finally {
      setLoading(false)
    }
  }

  if (!supported) {
    return (
      <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
        {t("passkey.unsupported")}
      </div>
    )
  }

  if (mode === "login") {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
          {t("passkey.loginDescription")}
        </div>
        <Button className="w-full" disabled={loading} onClick={handleLogin}>
          {loading ? t("passkey.verifying") : t("passkey.loginButton")}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
        {t("passkey.registerDescription")}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("passkey.usernameLabel")}</p>
        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="h-11 w-full rounded-full border border-border bg-card px-4 text-sm outline-hidden"
          placeholder={t("passkey.usernamePlaceholder")}
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("passkey.emailLabel")}</p>
        <input
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="h-11 w-full rounded-full border border-border bg-card px-4 text-sm outline-hidden"
          placeholder={t("passkey.emailPlaceholder")}
        />
      </div>

      <Button className="w-full" disabled={loading} onClick={handleRegister}>
        {loading ? t("passkey.processing") : t("passkey.registerButton")}
      </Button>
    </div>
  )
}
