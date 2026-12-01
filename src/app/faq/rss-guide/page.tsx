
import { FaqPageFrame } from "@/components/faq-page-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { resolveSiteOrigin } from "@/lib/site-origin"
import { buildFaqMetadata } from "@/lib/faq"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.rssTitle"), t("faq.metadata.rssDescription"))
}

function buildAbsoluteUrl(origin: string, path: string) {
  return new URL(path, `${origin}/`).toString()
}

export default async function FaqRssGuidePage() {
  const t = await getTranslations("publicPages")
  const [origin] = await Promise.all([
    resolveSiteOrigin()
  ])

  const globalFeeds = [
    {
      label: t("faq.rss.latestPosts"),
      path: "/rss.xml",
      description: t("faq.rss.latestPostsDescription"),
    },
  ]

  return (
    <FaqPageFrame
      currentPath="/faq/rss-guide"
      eyebrow={t("faq.rss.eyebrow")}
      title={t("faq.rss.title")}
      description={t("faq.rss.description")}
    >

      <section className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("faq.rss.fixedFeeds")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {globalFeeds.map((feed) => (
              <div key={feed.path} className="rounded-xl border border-border bg-secondary/30 p-4">
                <p className="font-semibold text-foreground">{feed.label}</p>
                <p className="mt-2 break-all font-mono text-xs text-foreground">{buildAbsoluteUrl(origin, feed.path)}</p>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{feed.description}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("faq.rss.dynamicFeeds")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {[
              {
                label: t("faq.rss.zoneFeed"),
                rule: `${origin}/zones/{zone-slug}/rss.xml`,
                description: t("faq.rss.zoneFeedDescription"),
              },
              {
                label: t("faq.rss.boardFeed"),
                rule: `${origin}/boards/{board-slug}/rss.xml`,
                description: t("faq.rss.boardFeedDescription"),
              },
              {
                label: t("faq.rss.tagFeed"),
                rule: `${origin}/tags/{tag-slug}/rss.xml`,
                description: t("faq.rss.tagFeedDescription"),
              },
              {
                label: t("faq.rss.userFeed"),
                rule: `${origin}/users/{username}/rss.xml`,
                description: t("faq.rss.userFeedDescription"),
              },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-border bg-card p-4">
                <p className="font-semibold text-foreground">{item.label}</p>
                <p className="mt-2 break-all font-mono text-xs text-foreground">{item.rule}</p>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>


    </FaqPageFrame>
  )
}
