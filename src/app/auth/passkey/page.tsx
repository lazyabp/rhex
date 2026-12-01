import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { PasskeyAuthPanelLoader } from "@/components/auth/passkey-auth-panel-loader"
import { SiteHeader } from "@/components/site-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getInteractivePageMessages } from "@/i18n/interactive-pages"
import { getLocale } from "next-intl/server"
import { getCurrentUser } from "@/lib/auth"
import { normalizeAuthRedirectTarget } from "@/lib/auth-redirect"
import { readSearchParam } from "@/lib/search-params"
import { getSiteSettings } from "@/lib/site-settings"

export async function generateMetadata(): Promise<Metadata> {
  const [settings, locale] = await Promise.all([getSiteSettings(), getLocale()])
  const messages = getInteractivePageMessages(locale)

  return {
    title: messages.auth.passkeyMetaTitle.replace("{siteName}", settings.siteName),
  }
}

interface PasskeyPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

export default async function PasskeyPage(props: PasskeyPageProps) {
  const searchParams = await props.searchParams
  const locale = await getLocale()
  const messages = getInteractivePageMessages(locale)
  const [currentUser, settings] = await Promise.all([getCurrentUser(), getSiteSettings()])
  const mode = readSearchParam(searchParams?.mode) === "register" ? "register" : "login"
  const redirectTarget = normalizeAuthRedirectTarget(readSearchParam(searchParams?.redirectTo))

  if (!settings.authPasskeyEnabled) {
    redirect(`/login?authError=${encodeURIComponent(messages.auth.registrationClosedError)}`)
  }

  if (currentUser) {
    redirect(redirectTarget)
  }

  if (mode === "register" && !settings.registrationEnabled) {
    return (
      <div className="min-h-screen">
        <SiteHeader />
        <main className="mx-auto max-w-[560px] px-4 py-10 lg:px-6">
          <AddonSlotRenderer slot="auth.passkey.page.before" />
          <AddonSurfaceRenderer surface="auth.passkey.page" props={{ mode, settings }}>
            <>
              <AddonSlotRenderer slot="auth.passkey.panel.before" />
              <AddonSurfaceRenderer surface="auth.passkey.panel" props={{ mode, settings }}>
                <Card>
                  <CardHeader>
                    <CardTitle>{messages.auth.passkeyRegisterClosedTitle}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm text-muted-foreground">
                    <p>{messages.auth.passkeyRegisterClosedDescription}</p>
                    <p>
                      <Link href="/auth/passkey?mode=login" className="font-medium text-foreground hover:underline">{messages.auth.passkeyLoginLink}</Link>
                    </p>
                  </CardContent>
                </Card>
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="auth.passkey.panel.after" />
            </>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="auth.passkey.page.after" />
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-[560px] px-4 py-10 lg:px-6">
        <AddonSlotRenderer slot="auth.passkey.page.before" />
        <AddonSurfaceRenderer surface="auth.passkey.page" props={{ mode, settings }}>
          <>
            <AddonSlotRenderer slot="auth.passkey.panel.before" />
            <AddonSurfaceRenderer surface="auth.passkey.panel" props={{ mode, settings }}>
              <Card>
                <CardHeader>
                  <CardTitle>{mode === "register" ? messages.auth.passkeyRegisterTitle : messages.auth.passkeyLoginTitle}</CardTitle>
                </CardHeader>
                <CardContent>
                  <PasskeyAuthPanelLoader mode={mode} redirectTarget={redirectTarget} />
                  <p className="mt-4 text-center text-sm text-muted-foreground">
                    {mode === "register"
                      ? <Link href="/login" className="font-medium text-foreground hover:underline">{messages.auth.existingAccountLogin}</Link>
                      : <Link href="/register" className="font-medium text-foreground hover:underline">{messages.auth.noAccountRegister}</Link>}
                  </p>
                </CardContent>
              </Card>
            </AddonSurfaceRenderer>
            <AddonSlotRenderer slot="auth.passkey.panel.after" />
          </>
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="auth.passkey.page.after" />
      </main>
    </div>
  )
}
