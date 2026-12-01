"use client"

import Link from "next/link"
import { Chrome, Github, KeyRound, Link2 } from "lucide-react"
import { useTranslations } from "next-intl"

import { buttonVariants } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import type { AddonExternalAuthEntry } from "@/lib/addon-external-auth-providers"
import { cn } from "@/lib/utils"
import type { SiteSettingsData } from "@/lib/site-settings"

interface ExternalAuthEntryProps {
  settings: Pick<SiteSettingsData, "authGithubEnabled" | "authGoogleEnabled" | "authPasskeyEnabled">
  mode: "login" | "register"
  addonEntries?: AddonExternalAuthEntry[]
  className?: string
  redirectTarget?: string
}

function EntryLink({ href, children, useDocumentNavigation = false }: { href: string; children: React.ReactNode; useDocumentNavigation?: boolean }) {
  const className = cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full min-w-0 overflow-hidden px-2")

  if (useDocumentNavigation) {
    return (
      <a
        href={href}
        className={className}
      >
        {children}
      </a>
    )
  }

  return (
    <Link
      href={href}
      className={className}
    >
      {children}
    </Link>
  )
}

function withRedirectTarget(href: string, mode: "login" | "register", redirectTarget?: string) {
  if (mode !== "login" || !redirectTarget || redirectTarget === "/") {
    return href
  }

  const separator = href.includes("?") ? "&" : "?"
  return `${href}${separator}redirectTo=${encodeURIComponent(redirectTarget)}`
}

export function ExternalAuthEntry({ settings, mode, addonEntries = [], className, redirectTarget }: ExternalAuthEntryProps) {
  const t = useTranslations("auth")
  const items = [
    settings.authGithubEnabled ? {
      key: "github",
      label: mode === "login" ? "GitHub" : "GitHub",
      href: withRedirectTarget(`/api/auth/oauth/github/start?mode=${mode}`, mode, redirectTarget),
      icon: <Github data-icon="inline-start" />,
      useDocumentNavigation: true,
    } : null,
    settings.authGoogleEnabled ? {
      key: "google",
      label: mode === "login" ? "Google" : "Google",
      href: withRedirectTarget(`/api/auth/oauth/google/start?mode=${mode}`, mode, redirectTarget),
      icon: <Chrome data-icon="inline-start" />,
      useDocumentNavigation: true,
    } : null,
    settings.authPasskeyEnabled ? {
      key: "passkey",
      label: mode === "login" ? "Passkey" : "Passkey",
      href: withRedirectTarget(`/auth/passkey?mode=${mode}`, mode, redirectTarget),
      icon: <KeyRound data-icon="inline-start" />,
      useDocumentNavigation: false,
    } : null,
    ...addonEntries.map((entry) => {
      const href = mode === "login" ? entry.loginUrl : entry.registerUrl
      if (!href) {
        return null
      }

      return {
        key: entry.provider,
        label: entry.label,
        href,
        icon: <Link2 data-icon="inline-start" />,
        useDocumentNavigation: true,
      }
    }),
  ].filter(Boolean) as Array<{ key: string; label: string; href: string; icon: React.ReactNode; useDocumentNavigation: boolean }>

  if (items.length === 0) {
    return null
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <Separator />
        <span className="shrink-0">{mode === "login" ? t("external.otherLogin") : t("external.quickRegister")}</span>
        <Separator />
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-3">
        {items.map((item) => (
          <EntryLink key={item.key} href={item.href} useDocumentNavigation={item.useDocumentNavigation}>
            {item.icon}
            <span className="min-w-0 truncate">{item.label}</span>
          </EntryLink>
        ))}
      </div>
    </div>
  )
}
