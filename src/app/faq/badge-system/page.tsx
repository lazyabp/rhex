import { FaqPageFrame } from "@/components/faq-page-frame"
import { LevelIcon } from "@/components/level-icon"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { describeBadgeRules, getAllBadges } from "@/lib/badges"
import { buildFaqMetadata } from "@/lib/faq"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.badgesTitle"), t("faq.metadata.badgesDescription"))
}

export default async function BadgeSystemFaqPage() {
  const t = await getTranslations("publicPages")
  const enabledBadges = (await getAllBadges()).filter((badge) => badge.status).sort((left, right) => left.sortOrder - right.sortOrder)
  const categories = Array.from(
    enabledBadges.reduce((map, badge) => {
      const key = badge.category?.trim() || t("faq.badges.noCategory")
      map.set(key, (map.get(key) ?? 0) + 1)
      return map
    }, new Map<string, number>()),
  )



  return (
    <FaqPageFrame
      currentPath="/faq/badge-system"
      eyebrow={t("faq.badges.eyebrow")}
      title={t("faq.badges.title")}
      description={t("faq.badges.description")}
    >
      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="p-5 text-sm leading-7 text-muted-foreground">
            <p className="font-semibold text-foreground">{t("faq.badges.claimMethod")}</p>
            <p className="mt-2">{t("faq.badges.claimDescription")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-sm leading-7 text-muted-foreground">
            <p className="font-semibold text-foreground">{t("faq.badges.displayMethod")}</p>
            <p className="mt-2">{t("faq.badges.displayDescription")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-sm leading-7 text-muted-foreground">
            <p className="font-semibold text-foreground">{t("faq.badges.ruleSource")}</p>
            <p className="mt-2">{t("faq.badges.ruleDescription")}</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.badges.categories")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {categories.length > 0 ? categories.map(([category, count]) => (
            <div key={category} className="rounded-xl bg-secondary/50 p-4">
              <p className="text-xs text-muted-foreground">{category}</p>
              <p className="mt-2 text-2xl font-semibold">{count}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("faq.badges.categoryEnabledCount")}</p>
            </div>
          )          ) : <p className="text-sm text-muted-foreground">{t("faq.badges.noEnabledCategory")}</p>}
        </CardContent>
      </Card>



      <Card>
        <CardHeader>
          <CardTitle>{t("faq.badges.enabledBadges")}</CardTitle>
        </CardHeader>
        <CardContent>
          {enabledBadges.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("faq.badges.noEnabledBadges")}</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {enabledBadges.map((badge) => (
                <div key={badge.id} className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-xl" style={{ backgroundColor: `${badge.color}18`, color: badge.color }}>
                      <LevelIcon icon={badge.iconText ?? "🏅"} color={badge.color} className="h-6 w-6 text-[22px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-semibold">{badge.name}</p>
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] text-secondary-foreground">{badge.category || t("faq.badges.noCategory")}</span>
                      </div>
                      {badge.description ? <p className="mt-2 text-sm leading-7 text-muted-foreground">{badge.description}</p> : null}
                      <div className="mt-3 rounded-[18px] bg-secondary/40 p-3">
                        <p className="text-xs font-medium text-foreground">{t("faq.badges.claimConditions")}</p>
                        <p className="mt-2 text-sm leading-7 text-muted-foreground">{describeBadgeRules(badge.rules)}</p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </FaqPageFrame>
  )
}
