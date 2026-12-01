import type { Metadata } from "next"
import Link from "next/link"
import { BookCheck, Crown, FileText, MessageSquareText, Scale, ShieldAlert } from "lucide-react"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { CustomPageRenderer } from "@/components/custom-page-renderer"
import { ForumPageShell } from "@/components/forum/forum-page-shell"
import { buildHomeSidebarCurrentUserSettings, HomeSidebarPanels } from "@/components/home/home-sidebar-panels"
import { SiteHeader } from "@/components/site-header"
import { Card, CardContent } from "@/components/ui/card"
import { getBoards } from "@/lib/boards"
import { getPublishedCustomPageByPath } from "@/lib/custom-pages"
import { stripCustomPageHtmlToText } from "@/lib/custom-page-types"
import { getHomeSidebarHotTopics } from "@/lib/home-sidebar"
import { getSiteSettings } from "@/lib/site-settings"
import { getZones } from "@/lib/zones"
import { getHomeAnnouncements } from "@/lib/announcements"
import { getTranslations } from "next-intl/server"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publicPages")
  const [settings, customPage] = await Promise.all([
    getSiteSettings(),
    getPublishedCustomPageByPath("/terms"),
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
    title: t("terms.metadataTitle", { siteName: settings.siteName }),
    description: t("terms.metadataDescription", { siteName: settings.siteName }),
    openGraph: {
      title: t("terms.metadataTitle", { siteName: settings.siteName }),
      description: settings.siteDescription,
      type: "website",
    },
  }
}

export default async function TermsPage() {
  const customPage = await getPublishedCustomPageByPath("/terms")
  if (customPage) {
    return <CustomPageRenderer page={customPage} routePath="/terms" />
  }

  const t = await getTranslations("publicPages")
  const settingsPromise = getSiteSettings()
  const [settings, boards, zones, hotTopics, announcements] = await Promise.all([
    settingsPromise,
    getBoards(),
    getZones(),
    settingsPromise.then((settings) => getHomeSidebarHotTopics(settings.homeSidebarHotTopicsCount)),
    getHomeAnnouncements(3)
  ])

  const sections = [
    {
      id: "general",
      title: t("terms.sections.general.title"),
      content: [
        t("terms.sections.general.p1", { siteName: settings.siteName }),
        t("terms.sections.general.p2"),
      ],
    },
    {
      id: "account",
      title: t("terms.sections.account.title"),
      content: [
        t("terms.sections.account.p1"),
        t("terms.sections.account.p2"),
        t("terms.sections.account.p3"),
      ],
    },
    {
      id: "content",
      title: t("terms.sections.content.title"),
      content: [
        t("terms.sections.content.p1"),
        t("terms.sections.content.p2"),
        t("terms.sections.content.p3"),
      ],
    },
    {
      id: "moderation",
      title: t("terms.sections.moderation.title"),
      content: [
        t("terms.sections.moderation.p1"),
        t("terms.sections.moderation.p2"),
        t("terms.sections.moderation.p3"),
      ],
    },
    {
      id: "growth",
      title: t("terms.sections.growth.title"),
      content: [
        t("terms.sections.growth.p1", { pointName: settings.pointName }),
        t("terms.sections.growth.p2", { pointName: settings.pointName }),
        t("terms.sections.growth.p3"),
      ],
    },
    {
      id: "privacy",
      title: t("terms.sections.privacy.title"),
      content: [
        t("terms.sections.privacy.p1"),
        t("terms.sections.privacy.p2"),
        t("terms.sections.privacy.p3"),
      ],
    },
    {
      id: "rights",
      title: t("terms.sections.rights.title"),
      content: [
        t("terms.sections.rights.p1"),
        t("terms.sections.rights.p2"),
        t("terms.sections.rights.p3"),
      ],
    },
    {
      id: "update",
      title: t("terms.sections.update.title"),
      content: [
        t("terms.sections.update.p1"),
        t("terms.sections.update.p2"),
      ],
    },
  ]
  const highlights = [
    { icon: BookCheck, title: t("terms.highlights.rules"), description: t("terms.highlights.rulesDescription") },
    { icon: ShieldAlert, title: t("terms.highlights.responsibility"), description: t("terms.highlights.responsibilityDescription") },
    { icon: Scale, title: t("terms.highlights.governance"), description: t("terms.highlights.governanceDescription") },
  ]

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <div className="mx-auto max-w-[1200px] px-1">
        <AddonSlotRenderer slot="terms.page.before" />
        <AddonSurfaceRenderer surface="terms.page" props={{ sections, settings }}>
        <ForumPageShell
          zones={zones}
          boards={boards}
          main={(
            <main className="py-1 pb-12 mt-6">
              <div className="space-y-6">
          <AddonSlotRenderer slot="terms.hero.before" />
          <AddonSurfaceRenderer surface="terms.hero" props={{ settings }}>
          <section className="rounded-xl border border-border bg-card px-5 py-6 shadow-xs sm:px-7 sm:py-8">
            <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
              <div className="max-w-3xl">
                <div className="inline-flex items-center rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
                  {t("terms.eyebrow")}
                </div>
                <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
                  {t("terms.title", { siteName: settings.siteName })}
                </h1>
        
              </div>


            </div>
          </section>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="terms.hero.after" />

          <AddonSlotRenderer slot="terms.content.before" />
          <AddonSurfaceRenderer surface="terms.content" props={{ highlights, sections, settings }}>
          <>
          <section className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {highlights.map((item) => {
              const Icon = item.icon
              return (
                <Card key={item.title} className="shadow-xs">
                  <CardContent className="p-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-foreground">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 font-semibold">{item.title}</h2>
                    <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
                  </CardContent>
                </Card>
              )
            })}
          </section>

          <section className="rounded-xl border border-border bg-card p-4 shadow-xs">
            <div className="flex flex-wrap gap-2.5">
              {sections.map((section) => (
                <a key={section.id} href={`#${section.id}`} className="inline-flex items-center gap-2 rounded-full border border-transparent bg-transparent px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-border/70 hover:bg-accent hover:text-foreground">
                  <FileText className="h-4 w-4" />
                  {section.title}
                </a>
              ))}
            </div>
          </section>

          <section className="space-y-4">
            {sections.map((section) => (
              <Card key={section.id} id={section.id} className="shadow-xs">
                <CardContent className="p-5 sm:p-6">
                  <div className="flex items-start gap-4">
                    <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-foreground">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
                      <ul className="mt-4 space-y-2.5 text-sm leading-7 text-muted-foreground sm:text-[15px]">
                        {section.content.map((paragraph) => (
                          <li key={paragraph} className="flex gap-2">
                            <span className="mt-[0.7rem] h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/45" />
                            <span>{paragraph}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </section>

          <section className="grid gap-4 xl:grid-cols-2">
            <Card className="shadow-xs">
              <CardContent className="p-5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-foreground">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-xl font-semibold">{t("terms.helpRelation")}</h2>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">
                  {t("terms.helpRelationDescription")}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/help" className="inline-flex rounded-full border border-border bg-background px-4 py-2 text-sm transition-colors hover:bg-accent">{t("terms.helpCenter")}</Link>
                  <Link href="/faq" className="inline-flex rounded-full border border-border bg-background px-4 py-2 text-sm transition-colors hover:bg-accent">{t("terms.faq")}</Link>
                  <Link href="/prison" className="inline-flex rounded-full border border-border bg-background px-4 py-2 text-sm transition-colors hover:bg-accent">{t("terms.prison")}</Link>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardContent className="p-5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-foreground">
                  <Crown className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-xl font-semibold">{t("terms.continuedUse")}</h2>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">
                  {t("terms.continuedUseDescription")}
                </p>
                <div className="mt-4 rounded-xl border border-dashed border-border bg-background px-4 py-4 text-sm leading-7 text-muted-foreground">
                  {t("terms.disagree")}
                </div>
              </CardContent>
            </Card>
          </section>
          </>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="terms.content.after" />

              </div>
            </main>
          )}
          rightSidebar={(
            <aside className="mt-4 hidden pb-12 lg:block">
              <AddonSlotRenderer slot="terms.sidebar.before" />
              <AddonSurfaceRenderer surface="terms.sidebar" props={{ announcements, hotTopics, settings }}>
                <HomeSidebarPanels user={null} currentUserSettings={buildHomeSidebarCurrentUserSettings(settings)} hotTopics={hotTopics} announcements={announcements}
                  showAnnouncements={settings.homeSidebarAnnouncementsEnabled} siteName={settings.siteName} siteDescription={settings.siteDescription} siteLogoPath={settings.siteLogoPath} siteIconPath={settings.siteIconPath} />
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="terms.sidebar.after" />
            </aside>
          )}
        />
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="terms.page.after" />
      </div>
    </div>
  )
}
