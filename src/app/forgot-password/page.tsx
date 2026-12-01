import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { SiteHeader } from "@/components/site-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getCurrentUser } from "@/lib/auth"
import { getSiteSettings } from "@/lib/site-settings"
import { canSendSms } from "@/lib/sms"

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  const t = await getTranslations("auth")

  return {
    title: t("forgotPassword.metaTitle", { siteName: settings.siteName }),
  }
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth")
  const [user, settings, smsAvailable] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    canSendSms(),
  ])

  if (user) {
    redirect("/")
  }

  return (
    <div className="min-h-screen ">
      <SiteHeader />
      <main className="mx-auto max-w-[560px] px-4 py-10 lg:px-6">
        <AddonSlotRenderer slot="auth.forgot-password.page.before" />
        <AddonSurfaceRenderer surface="auth.forgot-password.page">
          <>
            <AddonSlotRenderer slot="auth.forgot-password.panel.before" />
            <AddonSurfaceRenderer surface="auth.forgot-password.panel">
              <Card>
                <CardHeader>
                  <CardTitle>{t("forgotPassword.panelTitle")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ForgotPasswordForm settings={settings} smsAvailable={smsAvailable} />
                  <p className="mt-4 text-center text-sm text-muted-foreground">
                    {t("forgotPassword.backPrompt")}<Link href="/login" className="font-medium text-foreground hover:underline">{t("forgotPassword.backLink")}</Link>
                  </p>
                </CardContent>
              </Card>
            </AddonSurfaceRenderer>
            <AddonSlotRenderer slot="auth.forgot-password.panel.after" />
          </>
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="auth.forgot-password.page.after" />
      </main>
    </div>
  )
}
