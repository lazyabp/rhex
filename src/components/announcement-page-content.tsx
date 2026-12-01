import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { ExternalLink, Megaphone, Pin } from "lucide-react"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { MarkdownContent } from "@/components/markdown-content"
import type { AnnouncementItem } from "@/lib/announcements"

interface AnnouncementPageContentProps {
  items: AnnouncementItem[]
}

export async function AnnouncementPageContent({ items }: AnnouncementPageContentProps) {
  const t = await getTranslations("publicPages")
  return (
    <div className="space-y-6">
      <AddonSlotRenderer slot="announcements.hero.before" />
      <AddonSurfaceRenderer surface="announcements.hero" props={{ items }}>
        <section className="rounded-xl border border-border bg-card p-6 shadow-xs shadow-black/5 dark:shadow-black/30">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-sky-500" />
              <h1 className="text-2xl font-semibold">{t("announcements.pageTitle")}</h1>
            </div>
            <Link href="/" className="inline-flex shrink-0 items-center justify-center rounded-full border border-border px-4 py-2 text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground">
              {t("announcements.backHome")}
            </Link>
          </div>

        </section>
      </AddonSurfaceRenderer>
      <AddonSlotRenderer slot="announcements.hero.after" />

      <AddonSlotRenderer slot="announcements.content.before" />
      <AddonSurfaceRenderer surface="announcements.content" props={{ items }}>
        <section className="space-y-4">
          {items.map((item) => (
            <article key={item.id} id={item.id} className="rounded-xl border border-border bg-card p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-700 dark:bg-sky-500/15 dark:text-sky-200">{item.sourceTypeLabel}</span>
                {item.isPinned ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                    <Pin className="h-3 w-3" />
                    {t("announcements.pinnedLabel")}
                  </span>
                ) : null}
                <span>{item.publishedAtText}</span>
                <span>·</span>
                <span>{item.creatorName}</span>
              </div>
              <h2 style={{ color: item.titleColor ?? undefined }} className={item.titleBold ? "mt-3 text-xl font-semibold" : "mt-3 text-xl font-medium"}>
                {item.title}
              </h2>

              {item.sourceType === "DOCUMENT" ? (
                <div className="mt-4 rounded-xl border border-border/70 bg-background px-5 py-4">
                  <MarkdownContent content={item.content} emptyText={t("announcements.emptyDocument")} className="markdown-body prose prose-sm max-w-none prose-p:my-3 prose-ul:my-3 prose-ol:my-3 prose-li:my-1" />
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-border/70 bg-background px-5 py-4">
                  <p className="text-sm leading-7 text-muted-foreground">{t("announcements.redirectDescription")}</p>
                  <div className="mt-4">
                    {item.isExternal ? (
                      <a href={item.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent">
                        {t("announcements.openLink")}
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    ) : (
                      <Link href={item.href} className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent">
                        {t("announcements.openLink")}
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </article>
          ))}

          {items.length === 0 ? (
            <section className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
              {t("announcements.emptyList")}
            </section>
          ) : null}
        </section>
      </AddonSurfaceRenderer>
      <AddonSlotRenderer slot="announcements.content.after" />
    </div>
  )
}
