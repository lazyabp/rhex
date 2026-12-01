"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/rbutton"
import { toast } from "@/components/ui/toast"
import { normalizeAuthRedirectTarget } from "@/lib/auth-redirect"
import type { PendingExternalAuthState } from "@/lib/external-auth-types"

interface PendingExternalAuthPanelProps {
  state: PendingExternalAuthState
}

export function PendingExternalAuthPanel({ state }: PendingExternalAuthPanelProps) {
  const t = useTranslations("auth")
  const [username, setUsername] = useState(state.usernameSuggestions[0] ?? state.usernameCandidate ?? "")
  const [inviteCode, setInviteCode] = useState("")
  const [login, setLogin] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)

  async function submitUsername() {
    setLoading(true)

    try {
      const response = await fetch("/api/auth/external/username", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ username, inviteCode }),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("pendingExternal.submitUsernameFailed"))
      }

      window.location.replace(normalizeAuthRedirectTarget(result.data?.redirectTo))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("pendingExternal.submitUsernameFailed"), t("pendingExternal.authFailureTitle"))
    } finally {
      setLoading(false)
    }
  }

  async function submitBind() {
    setLoading(true)

    try {
      const response = await fetch("/api/auth/external/bind", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ login, password }),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("pendingExternal.bindFailedFallback"))
      }

      window.location.replace(normalizeAuthRedirectTarget(result.data?.redirectTo))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("pendingExternal.bindFailedFallback"), t("pendingExternal.bindFailureTitle"))
    } finally {
      setLoading(false)
    }
  }

  if (state.kind === "email_bind_required") {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
          <p>{t("pendingExternal.conflictLine", { provider: state.providerLabel, email: state.conflictEmail })}</p>
          <p className="mt-2">{t("pendingExternal.bindDescription", { provider: state.providerLabel })}</p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("pendingExternal.loginLabel")}</p>
          <input
            value={login}
            onChange={(event) => setLogin(event.target.value)}
            className="h-11 w-full rounded-full border border-border bg-card px-4 text-sm outline-hidden"
            placeholder={t("pendingExternal.loginPlaceholder")}
          />
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("pendingExternal.passwordLabel")}</p>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="h-11 w-full rounded-full border border-border bg-card px-4 text-sm outline-hidden"
            placeholder={t("pendingExternal.passwordPlaceholder")}
          />
        </div>

        <Button className="w-full" disabled={loading} onClick={submitBind}>
          {loading ? t("pendingExternal.binding") : t("pendingExternal.bindAndContinue")}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
        <p>{t("pendingExternal.usernameUnavailable", { provider: state.providerLabel })}</p>
        <p className="mt-2">{t("pendingExternal.usernameSuggestionsDescription")}</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("pendingExternal.suggestionsLabel")}</p>
        <div className="flex flex-wrap gap-2">
          {state.usernameSuggestions.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setUsername(item)}
              className={username === item ? "rounded-full bg-foreground px-3 py-2 text-xs font-medium text-background" : "rounded-full border border-border bg-card px-3 py-2 text-xs font-medium transition-colors hover:bg-accent"}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("pendingExternal.usernameLabel")}</p>
        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="h-11 w-full rounded-full border border-border bg-card px-4 text-sm outline-hidden"
          placeholder={t("pendingExternal.usernamePlaceholder")}
        />
      </div>

      {state.inviteCodeRequired ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("pendingExternal.inviteCodeLabel")}</p>
          <input
            value={inviteCode}
            onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
            className="h-11 w-full rounded-full border border-border bg-card px-4 text-sm outline-hidden"
            placeholder={t("pendingExternal.inviteCodePlaceholder")}
          />
        </div>
      ) : null}

      <Button className="w-full" disabled={loading} onClick={submitUsername}>
        {loading ? t("pendingExternal.submitting") : t("pendingExternal.confirmUsername")}
      </Button>
    </div>
  )
}
