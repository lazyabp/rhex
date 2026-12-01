import type { Metadata } from "next"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { SiteHeader } from "@/components/site-header"
import { PointsTopupCard } from "@/components/points-topup-card"
import { RedeemCodeCard } from "@/components/redeem-code-card"
import { Card, CardContent } from "@/components/ui/card"
import { getCurrentUser } from "@/lib/auth"
import { getEnabledPointTopupPackages, inferCheckoutClientType } from "@/lib/payment-gateway"
import { buildMetadataKeywords } from "@/lib/seo"
import { getSiteSettings } from "@/lib/site-settings"

export async function generateMetadata(): Promise<Metadata> {
  const [settings, t] = await Promise.all([
    getSiteSettings(),
    getTranslations("payments"),
  ])

  return {
    title: t("topup.metadataTitle", { siteName: settings.siteName }),
    description: t("topup.metadataDescription", { siteName: settings.siteName, pointName: settings.pointName }),
    keywords: buildMetadataKeywords(settings.siteSeoKeywords, t("topup.metadataKeywords", { pointName: settings.pointName }).split(",")),
  }
}

export default async function TopupPage() {
  const t = await getTranslations("payments")
  const headerStore = await headers()
  const initialRuntimeClientType = inferCheckoutClientType(headerStore.get("user-agent")) === "WEB_MOBILE"
    ? "WEB_MOBILE"
    : "WEB_DESKTOP"

  const [currentUser, settings, pointTopup] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getEnabledPointTopupPackages(),
  ])

  if (!currentUser) {
    redirect("/login?redirect=/topup")
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-[1200px] px-1 py-8">
        <div className="space-y-6">
          <AddonSlotRenderer slot="topup.page.before" />
          <AddonSurfaceRenderer surface="topup.page" props={{ currentUser, initialRuntimeClientType, pointTopup, settings }}>
            <>
              <AddonSlotRenderer slot="topup.payment.before" />
              <AddonSurfaceRenderer surface="topup.payment" props={{ initialRuntimeClientType, pointTopup, settings }}>
                {pointTopup.enabled ? (
                  <PointsTopupCard
                    enabled={pointTopup.enabled}
                    pointName={settings.pointName}
                    packages={pointTopup.packages}
                    paymentMethods={pointTopup.paymentMethods}
                    initialRuntimeClientType={initialRuntimeClientType}
                    customAmountEnabled={pointTopup.customAmountEnabled}
                    customMinAmountFen={pointTopup.customMinAmountFen}
                    customMaxAmountFen={pointTopup.customMaxAmountFen}
                    customPointsPerYuan={pointTopup.customPointsPerYuan}
                    heading={t("topup.heading")}
                    description={t("topup.description")}
                  />
                ) : (
                  <Card>
                    <CardContent className="p-6 text-sm text-muted-foreground">
                      {t("topup.unavailable", { pointName: settings.pointName })}
                    </CardContent>
                  </Card>
                )}
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="topup.payment.after" />

              <AddonSlotRenderer slot="topup.redeem.before" />
              <AddonSurfaceRenderer surface="topup.redeem" props={{ currentUser, settings }}>
                <RedeemCodeCard
                  pointName={settings.pointName}
                  currentPoints={currentUser.points}
                  helpLinkEnabled={settings.redeemCodeHelpEnabled}
                  helpLinkTitle={settings.redeemCodeHelpTitle}
                  helpLinkUrl={settings.redeemCodeHelpUrl}
                />
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="topup.redeem.after" />
            </>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="topup.page.after" />
        </div>
      </main>
    </div>
  )
}
