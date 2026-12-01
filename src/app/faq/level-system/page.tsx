import { LevelIcon } from "@/components/level-icon"
import { FaqPageFrame } from "@/components/faq-page-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildFaqMetadata } from "@/lib/faq"
import { getLevelDefinitions } from "@/lib/level-system"
import { getSiteSettings } from "@/lib/site-settings"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.levelsTitle"), t("faq.metadata.levelsDescription"))
}

export default async function LevelSystemFaqPage() {
  const t = await getTranslations("publicPages")
  const [levels, settings] = await Promise.all([getLevelDefinitions(), getSiteSettings()])

  return (
    <FaqPageFrame
      currentPath="/faq/level-system"
      eyebrow={t("faq.levels.eyebrow")}
      title={t("faq.levels.title")}
      description={t("faq.levels.description", { pointName: settings.pointName })}
    >
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          { title: t("faq.levels.checkIn"), description: t("faq.levels.checkInDescription") },
          { title: t("faq.levels.postCount"), description: t("faq.levels.postCountDescription") },
          { title: t("faq.levels.replyCount"), description: t("faq.levels.replyCountDescription") },
          { title: t("faq.levels.likes"), description: t("faq.levels.likesDescription") },
        ].map((item) => (
          <Card key={item.title}>
            <CardContent className="p-5">
              <p className="text-base font-semibold">{item.title}</p>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.levels.currentTable")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-sm">
              <thead className="bg-secondary/40 text-left text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">{t("faq.levels.level")}</th>
                  <th className="px-4 py-3">{t("faq.levels.name")}</th>
                  <th className="px-4 py-3">{t("faq.levels.checkInDays")}</th>
                  <th className="px-4 py-3">{t("faq.levels.posts")}</th>
                  <th className="px-4 py-3">{t("faq.levels.replies")}</th>
                  <th className="px-4 py-3">{t("faq.levels.likesReceived")}</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((level, index) => (
                  <tr key={level.id} className="border-t border-border bg-card align-middle">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold">Lv.{level.level}</td>
                    <td className="px-4 py-3">
                      <div className="flex min-w-[190px] items-center gap-3">
                        <span
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border text-lg"
                          style={{
                            color: level.color,
                            backgroundColor: `${level.color}14`,
                            borderColor: `${level.color}33`,
                          }}
                        >
                          <LevelIcon icon={level.icon} color={level.color} className="h-5 w-5 text-[18px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium" style={{ color: level.color }}>{level.name}</div>
                          <div className="text-xs text-muted-foreground">{index === 0 ? t("faq.levels.initialLevel") : t("faq.levels.autoUpgrade")}</div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{level.requireCheckInDays}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{level.requirePostCount}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{level.requireCommentCount}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{level.requireLikeCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.levels.actualUses")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm leading-7 text-muted-foreground md:grid-cols-3">
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.levels.useAccess")}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.levels.useBadges")}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.levels.useProfile")}</div>
        </CardContent>
      </Card>
    </FaqPageFrame>
  )
}
