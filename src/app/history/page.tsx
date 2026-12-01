import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { ReadingHistoryPanel } from "@/components/post/reading-history-panel"
import { SiteHeader } from "@/components/site-header"
import { getSiteSettings } from "@/lib/site-settings"

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  const t = await getTranslations("community")

  return {
    title: `${settings.siteName} - ${t("history.title")}`,
    description: t("history.metadataDescription"),
  }
}

export default async function ReadingHistoryPage() {
  const t = await getTranslations("community")
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <main className="mx-auto max-w-[1200px] px-1 py-6">
        <AddonSlotRenderer slot="history.page.before" />
        <AddonSurfaceRenderer surface="history.page">
          <div className="space-y-4">
            <ReadingHistoryPanel
              variant="page"
              surface="history.panel"
              beforeContent={<AddonSlotRenderer slot="history.panel.before" />}
              afterContent={<AddonSlotRenderer slot="history.panel.after" />}
              title={t("history.title")}
              showClearButton
              emptyDescription={t("history.emptyDescription")}
            />
          </div>
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="history.page.after" />
      </main>
    </div>
  )
}
