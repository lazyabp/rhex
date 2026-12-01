import Link from "next/link"
import { ArrowRight, BadgeCheck, Crown, Flame, ShieldCheck, Sparkles } from "lucide-react"

import { FaqPageFrame } from "@/components/faq-page-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FAQ_TABS, buildFaqMetadata } from "@/lib/faq"
import { getSiteSettings } from "@/lib/site-settings"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.overviewTitle"), t("faq.metadata.overviewDescription"))
}

export default async function FaqPage() {
  const t = await getTranslations("publicPages")
  const settings = await getSiteSettings()
  const topicTabs = FAQ_TABS.filter((tab) => tab.href !== "/faq").map((tab) => {
    const key = {
      "/faq/level-system": "levels",
      "/faq/badge-system": "badges",
      "/faq/post-heat": "heat",
      "/faq/points-system": "points",
      "/faq/red-packet-jackpot": "rewards",
      "/faq/verification-system": "verification",
      "/faq/social-system": "social",
      "/faq/rss-guide": "rss",
    }[tab.href] as "levels" | "badges" | "heat" | "points" | "rewards" | "verification" | "social" | "rss"

    return {
      ...tab,
      label: t(`faq.tabs.${key}.label`),
      description: t(`faq.tabs.${key}.description`),
    }
  })

  return (
    <FaqPageFrame
      currentPath="/faq"
      eyebrow={t("faq.overview.eyebrow")}
      title={t("faq.overview.title")}
      description={t("faq.overview.description")}
    >
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {topicTabs.map((tab) => (
          <Link key={tab.href} href={tab.href} className="group rounded-xl border border-border bg-card p-5 transition-colors hover:bg-accent/40">
            <p className="text-lg font-semibold text-foreground">{tab.label}</p>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{tab.description}</p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-foreground">
              {t("faq.overview.enterTopic")}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-4">
        {[
          {
            title: t("faq.overview.featureAccess"),
            description: t("faq.overview.featureAccessDescription", { pointName: settings.pointName }),
            icon: ShieldCheck,
          },
          {
            title: t("faq.overview.growthIdentity"),
            description: t("faq.overview.growthIdentityDescription"),
            icon: Sparkles,
          },
          {
            title: t("faq.overview.engagementHeat"),
            description: t("faq.overview.engagementHeatDescription"),
            icon: Flame,
          },
          {
            title: t("faq.overview.benefitsSocial"),
            description: t("faq.overview.benefitsSocialDescription"),
            icon: Crown,
          },
        ].map((item) => {
          const Icon = item.icon
          return (
            <Card key={item.title}>
              <CardContent className="p-5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-secondary text-foreground">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 font-semibold">{item.title}</h2>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
              </CardContent>
            </Card>
          )
        })}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("faq.overview.readingOrder")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {[ 
              { step: "1", title: t("faq.overview.stepPoints"), description: t("faq.overview.stepPointsDescription", { pointName: settings.pointName }) },
              { step: "2", title: t("faq.overview.stepLevels"), description: t("faq.overview.stepLevelsDescription") },
              { step: "3", title: t("faq.overview.stepHeat"), description: t("faq.overview.stepHeatDescription") },
              { step: "4", title: t("faq.overview.stepSocial"), description: t("faq.overview.stepSocialDescription") },
            ].map((item) => (
              <div key={item.step} className="rounded-xl bg-secondary/50 p-4">
                <p className="text-xs font-medium text-muted-foreground">{t("faq.overview.step", { number: item.step })}</p>
                <p className="mt-2 font-semibold">{item.title}</p>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("faq.overview.faqContents")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-7 text-muted-foreground">
            <div className="flex gap-3">
              <BadgeCheck className="mt-1 h-4 w-4 text-emerald-500" />
              <p>{t("faq.overview.contentOne")}</p>
            </div>
            <div className="flex gap-3">
              <BadgeCheck className="mt-1 h-4 w-4 text-emerald-500" />
              <p>{t("faq.overview.contentTwo")}</p>
            </div>
            <div className="flex gap-3">
              <BadgeCheck className="mt-1 h-4 w-4 text-emerald-500" />
              <p>{t("faq.overview.contentThree")}</p>
            </div>
          </CardContent>
        </Card>
      </section>
    </FaqPageFrame>
  )
}
