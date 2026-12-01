import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, Compass, HeartHandshake, LibraryBig, MessageSquareText, Sparkles } from "lucide-react"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { CustomPageRenderer } from "@/components/custom-page-renderer"
import { ForumPageShell } from "@/components/forum/forum-page-shell"
import { buildHomeSidebarCurrentUserSettings, HomeSidebarPanels } from "@/components/home/home-sidebar-panels"
import { SiteHeader } from "@/components/site-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getHomeAnnouncements } from "@/lib/announcements"

import { getBoards } from "@/lib/boards"
import { getPublishedCustomPageByPath } from "@/lib/custom-pages"
import { stripCustomPageHtmlToText } from "@/lib/custom-page-types"
import { getHomeSidebarHotTopics } from "@/lib/home-sidebar"
import { getSiteSettings } from "@/lib/site-settings"
import { getZones } from "@/lib/zones"
import { getTranslations } from "next-intl/server"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publicPages")
  const [settings, customPage] = await Promise.all([
    getSiteSettings(),
    getPublishedCustomPageByPath("/about"),
  ])

  if (customPage) {
    const description = stripCustomPageHtmlToText(customPage.htmlContent, 120) || settings.siteDescription

    return {
      title: `${customPage.title} - ${settings.siteName}`,
      description,
      openGraph: {
        title: `${customPage.title} - ${settings.siteName}`,
        description,
        type: "website",
      },
    }
  }

  return {
    title: t("about.metadataTitle", { siteName: settings.siteName }),
    description: t("about.metadataDescription", { siteName: settings.siteName }),
    openGraph: {
      title: t("about.metadataTitle", { siteName: settings.siteName }),
      description: settings.siteDescription,
      type: "website",
    },
  }
}

export default async function AboutPage() {
  const customPage = await getPublishedCustomPageByPath("/about")
  if (customPage) {
    return <CustomPageRenderer page={customPage} routePath="/about" />
  }

  const t = await getTranslations("publicPages")
  const settingsPromise = getSiteSettings()
  const [settings, boards, zones, hotTopics,announcements] = await Promise.all([
    settingsPromise,
    getBoards(),
    getZones(),
    settingsPromise.then((settings) => getHomeSidebarHotTopics(settings.homeSidebarHotTopicsCount)),
    getHomeAnnouncements(3),
  ])
  const principles = [
    { icon: Compass, title: t("about.principles.interest"), description: t("about.principles.interestDescription") },
    { icon: LibraryBig, title: t("about.principles.experience"), description: t("about.principles.experienceDescription") },
    { icon: HeartHandshake, title: t("about.principles.respect"), description: t("about.principles.respectDescription") },
  ]
  const highlights = [
    { icon: Sparkles, title: t("about.highlights.people"), description: t("about.highlights.peopleDescription") },
    { icon: MessageSquareText, title: t("about.highlights.action"), description: t("about.highlights.actionDescription") },
  ]

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <div className="mx-auto max-w-[1200px] px-1">
        <ForumPageShell
          zones={zones}
          boards={boards}
          main={(
            <main className="py-1 pb-12 mt-6">
              <div className="space-y-6 ">
          <AddonSlotRenderer slot="about.page.before" />
          <AddonSurfaceRenderer surface="about.page" props={{ settings }}>
            <>
          <AddonSlotRenderer slot="about.hero.before" />
          <AddonSurfaceRenderer surface="about.hero" props={{ settings }}>
            <section className="rounded-xl border border-border bg-card px-5 py-6 shadow-xs sm:px-7 sm:py-8">
            <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
              <div className="max-w-3xl">
                <div className="inline-flex items-center rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
                  {t("about.eyebrow", { siteName: settings.siteName })}
                </div>
                <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
                  {t("about.title")}
                </h1>
                <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base">
                  {t("about.description", { siteName: settings.siteName, siteDescription: settings.siteDescription })}
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
                >
                  {t("about.join")}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/funs"
                  className="inline-flex items-center justify-center rounded-full border border-border bg-background px-5 py-3 text-sm font-medium transition-colors hover:bg-accent"
                >
                  {t("about.browse")}
                </Link>
              </div>
            </div>
          </section>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="about.hero.after" />

          <AddonSlotRenderer slot="about.highlights.before" />
          <AddonSurfaceRenderer surface="about.highlights" props={{ highlights, settings }}>
            <section className="grid gap-5 2xl:grid-cols-[1.05fr_0.95fr]">
            <Card className="shadow-xs">
              <CardHeader>
                <CardTitle className="text-xl">{t("about.communityTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm leading-7 text-muted-foreground">
                <p>
                  {t("about.communityParagraph1", { siteName: settings.siteName })}
                </p>
                <p>
                  {t("about.communityParagraph2")}
                </p>
                <div className="rounded-[18px] border border-dashed border-border bg-background p-4 text-foreground">
                  <div className="text-sm font-medium">{t("about.oneLine")}</div>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">
                    {t("about.oneLineDescription", { siteName: settings.siteName })}
                  </p>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-4">
              {highlights.map((item) => {
                const Icon = item.icon
                return (
                  <Card key={item.title} className="shadow-xs">
                    <CardContent className="p-5">
                      <div className="flex items-start gap-4">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-foreground">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="text-base font-semibold">{item.title}</h2>
                          <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </section>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="about.highlights.after" />

          <AddonSlotRenderer slot="about.principles.before" />
          <AddonSurfaceRenderer surface="about.principles" props={{ principles, settings }}>
            <section className="space-y-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">{t("about.principlesTitle")}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("about.principlesDescription")}
              </p>
            </div>
            <div className="grid gap-4 xl:grid-cols-3">
              {principles.map((item) => {
                const Icon = item.icon
                return (
                  <Card key={item.title} className="shadow-xs">
                    <CardContent className="p-5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent text-foreground">
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="mt-4 font-semibold">{item.title}</h3>
                      <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </section>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="about.principles.after" />
            </>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="about.page.after" />

    
              </div>
            </main>
          )}
          rightSidebar={(
            <aside className="mt-4 hidden pb-12 lg:block">
              <AddonSlotRenderer slot="about.sidebar.before" />
              <AddonSurfaceRenderer surface="about.sidebar" props={{ announcements, hotTopics, settings }}>
                <HomeSidebarPanels user={null} currentUserSettings={buildHomeSidebarCurrentUserSettings(settings)} hotTopics={hotTopics} announcements={announcements}
                  showAnnouncements={settings.homeSidebarAnnouncementsEnabled} siteName={settings.siteName} siteDescription={settings.siteDescription} siteLogoPath={settings.siteLogoPath} siteIconPath={settings.siteIconPath} />
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="about.sidebar.after" />
            </aside>
          )}
        />
      </div>
    </div>
  )
}
