"use client"

import { useLocale, useTranslations } from "next-intl"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import { useCurrentUser } from "@/components/current-user-provider"
import { isAppLocale, localeCookieName, localizedPathname, parseLocalePathname, type AppLocale } from "@/i18n/routing"

type LocaleOption = {
  code: AppLocale
  displayName: string
}

export function LanguageSwitcher({ availableLocales }: { availableLocales: LocaleOption[] }) {
  const locale = useLocale()
  const t = useTranslations("common")
  const router = useRouter()
  const { user } = useCurrentUser()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const preferredLocale = user?.preferredLocale
    if (!isAppLocale(preferredLocale) || !availableLocales.some((item) => item.code === preferredLocale) || preferredLocale === locale) {
      return
    }

    const { locale: explicitLocale } = parseLocalePathname(window.location.pathname)
    if (explicitLocale) {
      return
    }

    const secure = window.location.protocol === "https:" ? "; Secure" : ""
    document.cookie = `${localeCookieName}=${preferredLocale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
    const destination = localizedPathname(window.location.pathname, preferredLocale)
    router.replace(`${destination}${window.location.search}${window.location.hash}`)
  }, [availableLocales, locale, router, user?.preferredLocale])

  async function handleLocaleChange(value: string) {
    if (!isAppLocale(value) || !availableLocales.some((item) => item.code === value) || value === locale || saving) {
      return
    }

    setSaving(true)
    try {
      if (user) {
        const response = await fetch("/api/profile/locale", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ locale: value }),
        })
        const result = await response.json() as { code?: number }
        if (!response.ok || result.code !== 0) {
          throw new Error(t("error"))
        }
      }

      const secure = window.location.protocol === "https:" ? "; Secure" : ""
      document.cookie = `${localeCookieName}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
      const destination = localizedPathname(window.location.pathname, value)
      router.push(`${destination}${window.location.search}${window.location.hash}`)
    } catch (error) {
      console.error("Failed to update language preference", error)
      toast.error(t("error"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <select
        aria-label={t("language")}
        className="h-8 max-w-24 rounded-md border border-border bg-background px-2 text-xs"
        disabled={saving}
        onChange={(event) => {
          void handleLocaleChange(event.currentTarget.value)
        }}
        value={locale}
      >
        {availableLocales.map((supportedLocale) => (
          <option key={supportedLocale.code} value={supportedLocale.code}>
            {supportedLocale.displayName}
          </option>
        ))}
      </select>
    </div>
  )
}
