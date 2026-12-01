import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Pin } from "lucide-react"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { MarkdownContent } from "@/components/markdown-content"
import { SiteHeader } from "@/components/site-header"
import { getPublishedSiteDocumentBySlug } from "@/lib/site-documents"
import { getSiteSettings } from "@/lib/site-settings"
import { getTranslations } from "next-intl/server"

interface AnnouncementDocumentPageProps {
  params: Promise<{ slug: string[] }>
}

export async function generateMetadata({ params }: AnnouncementDocumentPageProps): Promise<Metadata> {
  const { slug } = await params
  const t = await getTranslations("publicPages")
  const [settings, item] = await Promise.all([
    getSiteSettings(),
    getPublishedSiteDocumentBySlug("ANNOUNCEMENT", slug),
  ])

  return {
    title: item ? `${item.title} - ${t("announcements.detailTitle")} - ${settings.siteName}` : `${t("announcements.detailTitle")} - ${settings.siteName}`,
    description: item?.content.slice(0, 120) || t("announcements.detailDescription"),
  }
}

export default async function AnnouncementDocumentPage({ params }: AnnouncementDocumentPageProps) {
  const { slug } = await params
  const t = await getTranslations("publicPages")
  const item = await getPublishedSiteDocumentBySlug("ANNOUNCEMENT", slug)

  if (!item || item.sourceType !== "DOCUMENT") {
    notFound()
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-[1200px] px-1 py-6">
        <AddonSlotRenderer slot="announcement.page.before" />
        <AddonSurfaceRenderer surface="announcement.page" props={{ item }}>
        <article className="rounded-xl border border-border bg-card p-6">
          <AddonSlotRenderer slot="announcement.hero.before" />
          <AddonSurfaceRenderer surface="announcement.hero" props={{ item }}>
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {item.isPinned ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                    <Pin className="h-3 w-3" />
                    {t("announcements.pinned")}
                  </span>
                ) : null}
                <span>{item.publishedAtText}</span>
                <span>·</span>
                <span>{item.creatorName}</span>
              </div>

              <h1 style={{ color: item.titleColor ?? undefined }} className={item.titleBold ? "mt-4 text-3xl font-semibold" : "mt-4 text-3xl font-medium"}>
                {item.title}
              </h1>
            </>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="announcement.hero.after" />

          <AddonSlotRenderer slot="announcement.content.before" />
          <AddonSurfaceRenderer surface="announcement.content" props={{ item }}>
            <div className="mt-6 rounded-xl border border-border/70 bg-background px-5 py-4">
              <MarkdownContent content={item.content} emptyText={t("announcements.emptyContent")} className="markdown-body prose prose-sm max-w-none prose-p:my-3 prose-ul:my-3 prose-ol:my-3 prose-li:my-1" />
            </div>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="announcement.content.after" />

          <div className="mt-6 text-sm text-muted-foreground">
            <Link href="/announcements" className="transition hover:text-foreground">{t("announcements.backToList")}</Link>
          </div>
        </article>
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="announcement.page.after" />
      </main>
    </div>
  )
}
