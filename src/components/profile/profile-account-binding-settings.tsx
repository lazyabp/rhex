"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser"
import { Chrome, Github, KeyRound, Link2 } from "lucide-react"

import { Button } from "@/components/ui/rbutton"
import { toast } from "@/components/ui/toast"
import { clearAccountBindingFlashOnClient, readAccountBindingFlashOnClient } from "@/lib/account-binding-flash"
import { formatDateTime } from "@/lib/formatters"
import { useTranslations } from "next-intl"

type MemberTranslator = ReturnType<typeof useTranslations<"member">>

interface ProviderBindingItem {
  provider: string
  label: string
  accountId: string | null
  connected: boolean
  connectMode: "url" | "connected-only"
  loginUrl: string | null
  registerUrl: string | null
  connectUrl: string | null
  providerUsername: string | null
  providerEmail: string | null
  providerLabel: string | null
  displayName: string | null
  avatarUrl: string | null
  connectedAt: string | null
}

interface PasskeyBindingItem {
  id: string
  name: string
  deviceType: string | null
  backedUp: boolean
  lastUsedAt: string | null
  createdAt: string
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

interface ProfileAccountBindingSettingsProps {
  providers: ProviderBindingItem[]
  passkey: {
    enabled: boolean
    items: PasskeyBindingItem[]
  }
}

const ACCOUNT_BINDINGS_REDIRECT_PATH = "/settings?tab=profile&profileTab=accounts"

function formatBindingDateTime(value: string | null, t: MemberTranslator) {
  if (!value) {
    return t("bindings.unrecorded")
  }

  return formatDateTime(value)
}

function buildProviderMeta(binding: ProviderBindingItem, t: MemberTranslator) {
  return binding.displayName?.trim()
    || binding.providerUsername?.trim()
    || binding.providerEmail?.trim()
    || t("bindings.bound")
}

function isBuiltinProvider(provider: ProviderBindingItem["provider"]): provider is "github" | "google" {
  return provider === "github" || provider === "google"
}

function getProviderIcon(provider: ProviderBindingItem["provider"]) {
  if (provider === "github") {
    return <Github className="h-4 w-4" />
  }

  if (provider === "google") {
    return <Chrome className="h-4 w-4" />
  }

  return <Link2 className="h-4 w-4" />
}

export function ProfileAccountBindingSettings({ providers, passkey }: ProfileAccountBindingSettingsProps) {
  const t = useTranslations("member")
  const router = useRouter()
  const supportPasskey = useSyncExternalStore(
    subscribeToWebAuthnSupport,
    getWebAuthnSupportSnapshot,
    getServerWebAuthnSupportSnapshot,
  )
  const [activeProvider, setActiveProvider] = useState<string | null>(null)
  const [bindingPasskey, setBindingPasskey] = useState(false)
  const [unlinkingPasskeyId, setUnlinkingPasskeyId] = useState<string | null>(null)
  const [flash, setFlash] = useState<{ type: "success" | "error"; message: string } | null>(null)
  const hasProviders = providers.length > 0
  const showPasskeySection = passkey.enabled
  const showEmptyState = !hasProviders && !showPasskeySection


  useEffect(() => {
    let cancelled = false

    queueMicrotask(() => {
      if (cancelled) {
        return
      }

      const nextFlash = readAccountBindingFlashOnClient()
      if (!nextFlash) {
        return
      }

      setFlash(nextFlash)
      clearAccountBindingFlashOnClient()

      if (nextFlash.type === "success") {
        toast.success(nextFlash.message, t("bindings.title"))
        return
      }

      toast.error(nextFlash.message, t("bindings.title"))
    })

    return () => {
      cancelled = true
    }
  }, [t])

  async function unlinkProvider(provider: string, label: string) {
    setActiveProvider(provider)

    try {
      const response = await fetch("/api/profile/account-bindings/oauth/unlink", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ provider }),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("bindings.unbindFailed", { label }))
      }

      toast.success(result.message ?? t("bindings.unbound", { label }), t("bindings.title"))
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("bindings.unbindFailed", { label }), t("bindings.title"))
    } finally {
      setActiveProvider(null)
    }
  }

  function connectProvider(binding: ProviderBindingItem) {
    if (!binding.connectUrl) {
      return
    }

    setActiveProvider(binding.provider)
    const separator = binding.connectUrl.includes("?") ? "&" : "?"
    window.location.assign(`${binding.connectUrl}${separator}redirectTo=${encodeURIComponent(ACCOUNT_BINDINGS_REDIRECT_PATH)}`)
  }

  async function bindPasskey() {
    setBindingPasskey(true)

    try {
      const optionsResponse = await fetch("/api/profile/account-bindings/passkey/options", {
        method: "POST",
      })
      const optionsResult = await optionsResponse.json()

      if (!optionsResponse.ok) {
        throw new Error(optionsResult.message ?? t("bindings.getPasskeyOptionsFailed"))
      }

      const registration = await startRegistration({
        optionsJSON: optionsResult.data.options,
      })

      const verifyResponse = await fetch("/api/profile/account-bindings/passkey/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ response: registration }),
      })
      const verifyResult = await verifyResponse.json()

      if (!verifyResponse.ok) {
        throw new Error(verifyResult.message ?? t("bindings.bindPasskeyFailed"))
      }

      toast.success(verifyResult.message ?? t("bindings.bound"), t("bindings.title"))
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("bindings.bindPasskeyFailed"), t("bindings.title"))
    } finally {
      setBindingPasskey(false)
    }
  }

  async function unlinkPasskey(id: string) {
    setUnlinkingPasskeyId(id)

    try {
      const response = await fetch("/api/profile/account-bindings/passkey/unlink", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ credentialId: id }),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("bindings.unbindPasskeyFailed"))
      }

      toast.success(result.message ?? t("bindings.unbound", { label: "Passkey" }), t("bindings.title"))
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("bindings.unbindPasskeyFailed"), t("bindings.title"))
    } finally {
      setUnlinkingPasskeyId(null)
    }
  }

  return (
    <div className="space-y-5">
      {flash?.type === "error" ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {flash.message}
        </div>
      ) : null}
      {flash?.type === "success" ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {flash.message}
        </div>
      ) : null}

      {hasProviders ? (
        <div className="rounded-xl bg-card p-5 ">
          <div className="flex items-start gap-3 ">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
              <Link2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t("bindings.connectedTitle")}</p>
              <p className="mt-2 text-xs leading-6 text-muted-foreground">
                {t("bindings.bindingHint")}
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {providers.map((binding) => (
              <div key={binding.provider} className="rounded-xl bg-background p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{binding.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {binding.connected ? buildProviderMeta(binding, t) : t("bindings.notBound")}
                    </p>
                  </div>
                  <span className={binding.connected ? "rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700" : "rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground"}>
                    {binding.connected ? t("bindings.bound") : t("bindings.notBound")}
                  </span>
                </div>

                {binding.connected ? (
                  <div className="mt-4 space-y-1 text-xs leading-6 text-muted-foreground">
                    {binding.providerUsername ? <p>{t("bindings.username", { username: binding.providerUsername })}</p> : null}
                    {binding.providerEmail ? <p>{t("bindings.email", { email: binding.providerEmail })}</p> : null}
                    {!isBuiltinProvider(binding.provider) ? <p>{t("bindings.channel", { provider: binding.provider })}</p> : null}
                    <p>{t("bindings.boundAt", { date: formatBindingDateTime(binding.connectedAt, t) })}</p>
                  </div>
                ) : null}

                <div className="mt-4">
                  {binding.connected ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full gap-2"
                      disabled={activeProvider === binding.provider}
                      onClick={() => void unlinkProvider(binding.provider, binding.label)}
                    >
                      {getProviderIcon(binding.provider)}
                      {activeProvider === binding.provider ? t("bindings.unbinding") : t("bindings.unbind", { label: binding.label })}
                    </Button>
                  ) : binding.connectMode === "url" && binding.connectUrl ? (
                    <Button
                      type="button"
                      className="w-full gap-2"
                      disabled={activeProvider === binding.provider}
                      onClick={() => connectProvider(binding)}
                    >
                      {getProviderIcon(binding.provider)}
                      {activeProvider === binding.provider ? t("bindings.redirecting") : t("bindings.bind", { label: binding.label })}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full gap-2"
                      disabled
                    >
                      {getProviderIcon(binding.provider)}
                      {t("bindings.displayOnly")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {showPasskeySection ? (
        <div className="rounded-xl bg-card p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
              <KeyRound className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Passkey</p>
              <p className="mt-2 text-xs leading-6 text-muted-foreground">
                {t("bindings.passkeyHint")}
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl bg-background p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold">{t("bindings.passkeyList")}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("bindings.passkeyCount", { count: passkey.items.length })}
                </p>
              </div>
              <Button type="button" className="gap-2 sm:min-w-[140px]" disabled={!supportPasskey || bindingPasskey} onClick={() => void bindPasskey()}>
                <KeyRound className="h-4 w-4" />
                {bindingPasskey ? t("bindings.redirecting") : t("bindings.addPasskey")}
              </Button>
            </div>

            {!supportPasskey ? (
              <p className="mt-4 rounded-[18px] border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-700">
                {t("bindings.webauthnUnsupported")}
              </p>
            ) : null}

            <div className="mt-4 space-y-3">
              {passkey.items.length === 0 ? (
                <div className="rounded-[18px] border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
                  {t("bindings.noPasskeys")}
                </div>
              ) : passkey.items.map((item) => (
                <div key={item.id} className="rounded-[18px] px-4 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{item.name}</p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-6 text-muted-foreground">
                        <span>{t("bindings.device", { device: item.deviceType || t("bindings.unknownDevice") })}</span>
                        <span>{t("bindings.backup", { status: item.backedUp ? t("bindings.backedUp") : t("bindings.notBackedUp") })}</span>
                        <span>{t("bindings.created", { date: formatBindingDateTime(item.createdAt, t) })}</span>
                        <span>{t("bindings.lastUsed", { date: formatBindingDateTime(item.lastUsedAt, t) })}</span>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="gap-2 sm:min-w-[120px]"
                      disabled={unlinkingPasskeyId === item.id}
                      onClick={() => void unlinkPasskey(item.id)}
                    >
                      <KeyRound className="h-4 w-4" />
                      {unlinkingPasskeyId === item.id ? t("bindings.unbinding") : t("bindings.removePasskey")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {showEmptyState ? (
        <div className="rounded-xl bg-card p-5">
          <div className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
            {t("bindings.noMethods")}
          </div>
        </div>
      ) : null}
    </div>
  )
}
