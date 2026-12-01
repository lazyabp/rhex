import { FaqPageFrame } from "@/components/faq-page-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildFaqMetadata } from "@/lib/faq"
import { getSiteSettings } from "@/lib/site-settings"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.pointsTitle"), t("faq.metadata.pointsDescription"))
}

export default async function PointsSystemFaqPage() {
  const t = await getTranslations("publicPages")
  const settings = await getSiteSettings()
  const spendItems = [
    { label: t("faq.points.rewardCheckIn"), value: `${settings.checkInRewardText} ${settings.pointName}` },
    { label: t("faq.points.rewardVipCheckIn"), value: `${settings.checkInVip1RewardText} / ${settings.checkInVip2RewardText} / ${settings.checkInVip3RewardText} ${settings.pointName}` },
    { label: t("faq.points.priceMakeUp"), value: `${settings.checkInMakeUpCardPrice} / ${settings.checkInVip1MakeUpCardPrice} / ${settings.checkInVip2MakeUpCardPrice} / ${settings.checkInVip3MakeUpCardPrice}` },
    { label: t("faq.points.priceNickname"), value: `${settings.nicknameChangePointCost} / ${settings.nicknameChangeVip1PointCost} / ${settings.nicknameChangeVip2PointCost} / ${settings.nicknameChangeVip3PointCost}` },
    { label: t("faq.points.priceAvatar"), value: `${settings.avatarChangePointCost} / ${settings.avatarChangeVip1PointCost} / ${settings.avatarChangeVip2PointCost} / ${settings.avatarChangeVip3PointCost}` },
    { label: t("faq.points.priceInvite"), value: `${settings.inviteCodePrice} / ${settings.inviteCodeVip1Price} / ${settings.inviteCodeVip2Price} / ${settings.inviteCodeVip3Price}` },
    { label: t("faq.points.priceOfflinePost"), value: `${settings.postOfflinePrice} / ${settings.postOfflineVip1Price} / ${settings.postOfflineVip2Price} / ${settings.postOfflineVip3Price}` },
  ]

  return (
    <FaqPageFrame
      currentPath="/faq/points-system"
      eyebrow={t("faq.points.eyebrow")}
      title={t("faq.points.title", { pointName: settings.pointName })}
      description={t("faq.points.description", { pointName: settings.pointName })}
    >
      <section className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="font-semibold">{t("faq.points.whatControls")}</p>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{t("faq.points.controlsDescription")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="font-semibold">{t("faq.points.whatBuys")}</p>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{t("faq.points.buysDescription", { pointName: settings.pointName })}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="font-semibold">{t("faq.points.whatAffects")}</p>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{t("faq.points.affectsDescription", { pointName: settings.pointName })}</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.points.earnWays")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl bg-secondary/40 p-4 text-sm leading-7 text-muted-foreground">{t("faq.points.earnCheckIn")}</div>
          <div className="rounded-xl bg-secondary/40 p-4 text-sm leading-7 text-muted-foreground">{t("faq.points.earnInvite")}</div>
          <div className="rounded-xl bg-secondary/40 p-4 text-sm leading-7 text-muted-foreground">{t("faq.points.earnPost")}</div>
          <div className="rounded-xl bg-secondary/40 p-4 text-sm leading-7 text-muted-foreground">{t("faq.points.earnOther")}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.points.currentValues")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {spendItems.map((item) => (
            <div key={item.label} className="flex items-start justify-between gap-3 rounded-xl border border-border px-4 py-4">
              <p className="font-medium">{item.label}</p>
              <p className="text-sm text-muted-foreground">{item.value}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.points.relatedSystems")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm leading-7 text-muted-foreground md:grid-cols-3">
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.points.pointsVsLevels", { pointName: settings.pointName })}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.points.pointsVip", { pointName: settings.pointName })}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.points.pointsHistory", { pointName: settings.pointName })}</div>
        </CardContent>
      </Card>
    </FaqPageFrame>
  )
}
