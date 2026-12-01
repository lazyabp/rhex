import { FaqPageFrame } from "@/components/faq-page-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildFaqMetadata } from "@/lib/faq"
import { calculatePostHeatScore, resolvePostHeatStyle } from "@/lib/post-heat"
import { getSiteSettings } from "@/lib/site-settings"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.heatTitle"), t("faq.metadata.heatDescription"))
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-2 text-xl font-semibold">{value}</p>
    </div>
  )
}

export default async function PostHeatFaqPage() {
  const t = await getTranslations("publicPages")
  const settings = await getSiteSettings()
  const sampleInput = {
    views: 120,
    comments: 18,
    likes: 12,
    tipCount: 4,
    tipPoints: 160,
  }
  const score = calculatePostHeatScore(sampleInput, settings)
  const preview = resolvePostHeatStyle(sampleInput, settings)

  return (
    <FaqPageFrame
      currentPath="/faq/post-heat"
      eyebrow={t("faq.heat.eyebrow")}
      title={t("faq.heat.title")}
      description={t("faq.heat.description")}
    >
      <Card>
        <CardHeader>
          <CardTitle>{t("faq.heat.formula")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl bg-secondary/40 px-4 py-4 text-sm leading-7">
            {t("faq.heat.formulaText")}
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <Metric label={t("faq.heat.viewWeight")} value={settings.heatViewWeight} />
            <Metric label={t("faq.heat.replyWeight")} value={settings.heatCommentWeight} />
            <Metric label={t("faq.heat.likeWeight")} value={settings.heatLikeWeight} />
            <Metric label={t("faq.heat.tipCountWeight")} value={settings.heatTipCountWeight} />
            <Metric label={t("faq.heat.tipPointsWeight")} value={settings.heatTipPointsWeight} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.heat.colorStages")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            {settings.heatStageColors.map((color, index) => (
              <div key={`${color}-${index}`} className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm">
                <span className="inline-block h-3.5 w-3.5 rounded-full" style={{ backgroundColor: color }} />
                <span>{t("faq.heat.stage", { number: index + 1 })}</span>
                <span className="text-muted-foreground">≥ {settings.heatStageThresholds[index] ?? 0}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.heat.preview")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[220px_minmax(0,1fr)]">
            <div className="rounded-xl border border-border bg-card px-4 py-4">
              <p className="text-xs text-muted-foreground">{t("faq.heat.sampleScore")}</p>
              <p className="mt-2 text-3xl font-semibold">{score}</p>
              <p className="mt-2 text-xs text-muted-foreground">{t("faq.heat.stageResult", { number: preview.stageIndex + 1 })}</p>
            </div>
            <div className="rounded-xl border border-border bg-card px-4 py-4">
              <p className="text-xs text-muted-foreground">{t("faq.heat.replyButton")}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium" style={{ backgroundColor: `${preview.color}14`, color: preview.color }}>
                  💬 {sampleInput.comments}
                </span>
                <span className="text-sm text-muted-foreground">{t("faq.heat.currentColor", { color: preview.color })}</span>
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-secondary/40 px-4 py-4 text-sm leading-7 text-muted-foreground">
            {t("faq.heat.sampleInput", { views: sampleInput.views, replies: sampleInput.comments, likes: sampleInput.likes, tips: sampleInput.tipCount, points: sampleInput.tipPoints })}
          </div>
        </CardContent>
      </Card>
    </FaqPageFrame>
  )
}
