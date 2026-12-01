import type { Metadata } from "next"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { AnnouncementPageContent } from "@/components/announcement-page-content"
import { SiteHeader } from "@/components/site-header"
import { getAnnouncementPageData } from "@/lib/announcements"
import { getSiteSettings } from "@/lib/site-settings"
import { getTranslations } from "next-intl/server"

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  const t = await getTranslations("publicPages")

  return {
    title: t("announcements.metadataTitle", { siteName: settings.siteName }),
    description: t("announcements.metadataDescription"),
  }
}

export default async function AnnouncementsPage() {
  const [data] = await Promise.all([getAnnouncementPageData(), getSiteSettings()])

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-[1200px] px-1 py-6">
        <AddonSlotRenderer slot="announcements.page.before" />
        <AddonSurfaceRenderer surface="announcements.page" props={{ items: data.items }}>
          <AnnouncementPageContent items={data.items} />
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="announcements.page.after" />
      </main>
    </div>
  )
}
