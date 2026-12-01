import { FaqPageFrame } from "@/components/faq-page-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildFaqMetadata } from "@/lib/faq"
import { getSiteSettings } from "@/lib/site-settings"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.rewardsTitle"), t("faq.metadata.rewardsDescription"))
}

export default async function RedPacketJackpotFaqPage() {
  const t = await getTranslations("publicPages")
  const settings = await getSiteSettings()

  const comparisonItems = [
    {
      title: t("faq.rewards.postRedPacket"),
      description: t("faq.rewards.redPacketDescription", { pointName: settings.pointName }),
    },
    {
      title: t("faq.rewards.jackpot"),
      description: t("faq.rewards.jackpotDescription", { pointName: settings.pointName }),
    },
    {
      title: t("faq.rewards.mutuallyExclusive"),
      description: t("faq.rewards.mutuallyExclusiveDescription"),
    },
  ]

  const redPacketRules = [
    t("faq.rewards.redPacketEnabled", { state: settings.postRedPacketEnabled ? t("faq.rewards.enabled") : t("faq.rewards.disabled") }),
    t("faq.rewards.packetTriggers"),
    t("faq.rewards.packetMaxSingle", { maximum: settings.postRedPacketMaxPoints, pointName: settings.pointName }),
    t("faq.rewards.packetMaxTotal", { maximum: settings.postRedPacketMaxPoints, pointName: settings.pointName }),
    t("faq.rewards.packetDailyLimit", { limit: settings.postRedPacketDailyLimit, pointName: settings.pointName }),
    settings.postRedPacketRandomClaimProbability > 0
      ? t("faq.rewards.randomFixed", { probability: settings.postRedPacketRandomClaimProbability })
      : t("faq.rewards.randomEven"),
    t("faq.rewards.oneClaim"),
  ]

  const jackpotRules = [
    t("faq.rewards.jackpotEnabled", { state: settings.postJackpotEnabled ? t("faq.rewards.enabled") : t("faq.rewards.disabled") }),
    t("faq.rewards.jackpotInitial", { pointName: settings.pointName, minimum: settings.postJackpotMinInitialPoints, maximum: settings.postJackpotMaxInitialPoints }),
    t("faq.rewards.jackpotFirstReply", { points: settings.postJackpotReplyIncrementPoints, pointName: settings.pointName }),
    t("faq.rewards.jackpotLaterReply", { points: settings.postJackpotReplyIncrementPoints }),
    settings.postJackpotHitProbability >= 100
      ? t("faq.rewards.jackpotGuaranteed")
      : t("faq.rewards.jackpotProbability", { probability: settings.postJackpotHitProbability }),
    settings.postJackpotHitProbability >= 100
      ? t("faq.rewards.jackpotRepeatGuaranteed")
      : t("faq.rewards.jackpotRepeatProbability"),
    t("faq.rewards.jackpotOwner"),
    t("faq.rewards.jackpotEmpty"),
    t("faq.rewards.jackpotPayout", { pointName: settings.pointName }),
  ]

  const auditItems = [
    t("faq.rewards.audit1", { pointName: settings.pointName }),
    t("faq.rewards.audit2", { pointName: settings.pointName }),
    t("faq.rewards.audit3"),
  ]

  return (
    <FaqPageFrame
      currentPath="/faq/red-packet-jackpot"
      eyebrow={t("faq.rewards.eyebrow")}
      title={t("faq.rewards.title")}
      description={t("faq.rewards.description")}
    >
      <section className="grid gap-4 lg:grid-cols-3">
        {comparisonItems.map((item) => (
          <Card key={item.title}>
            <CardContent className="p-5">
              <p className="font-semibold">{item.title}</p>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("faq.rewards.redPacketRules")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {redPacketRules.map((item) => (
              <div key={item} className="rounded-xl bg-secondary/40 p-4 text-sm leading-7 text-muted-foreground">
                {item}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("faq.rewards.jackpotRules")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {jackpotRules.map((item) => (
              <div key={item} className="rounded-xl bg-secondary/40 p-4 text-sm leading-7 text-muted-foreground">
                {item}
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.rewards.currentValues")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-border px-4 py-4">
            <p className="text-xs text-muted-foreground">{t("faq.rewards.packetSingleLimit")}</p>
            <p className="mt-2 font-semibold">{settings.postRedPacketMaxPoints} {settings.pointName}</p>
          </div>
          <div className="rounded-xl border border-border px-4 py-4">
            <p className="text-xs text-muted-foreground">{t("faq.rewards.packetDailyLimitLabel")}</p>
            <p className="mt-2 font-semibold">{settings.postRedPacketDailyLimit} {settings.pointName}</p>
          </div>
          <div className="rounded-xl border border-border px-4 py-4">
            <p className="text-xs text-muted-foreground">{t("faq.rewards.jackpotRange")}</p>
            <p className="mt-2 font-semibold">{settings.postJackpotMinInitialPoints} - {settings.postJackpotMaxInitialPoints} {settings.pointName}</p>
          </div>
  
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.rewards.fundAudit")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {auditItems.map((item) => (
            <div key={item} className="rounded-xl bg-secondary/40 p-4 text-sm leading-7 text-muted-foreground">
              {item}
            </div>
          ))}
        </CardContent>
      </Card>
    </FaqPageFrame>
  )
}
