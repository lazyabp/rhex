import { InviteCodePurchaseCard } from "@/components/invite-code-purchase-card"
import { InviteLinkCopyButton } from "@/components/invite-link-copy-button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatCompactPointValue } from "@/lib/formatters"
import type { SettingsPageData } from "@/app/settings/settings-page-loader"
import { getTranslations } from "next-intl/server"

export async function InviteSettingsSection({ data }: { data: SettingsPageData }) {
  const t = await getTranslations("member")
  const { profile, settings, invitePath, inviteCodePrice, inviteCodePriceDescription } = data
  const showInviteLink = !settings.registrationRequireInviteCode

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("invite.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl bg-secondary/60 p-4">
            <p className="text-2xl font-semibold">{profile.inviteCount}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("invite.registered")}</p>
          </div>
          <div className="rounded-xl bg-secondary/60 p-4">
            <p className="text-2xl font-semibold">{profile.inviterUsername ?? "-"}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("invite.inviter")}</p>
          </div>
          <div className="rounded-xl bg-secondary/60 p-4">
            <p className="text-2xl font-semibold">{formatCompactPointValue(settings.inviteRewardInviter)}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("invite.reward", { pointName: settings.pointName })}</p>
          </div>
        </div>

        {showInviteLink ? (
          <div className="space-y-3 rounded-xl border border-border px-4 py-4 text-sm">
            <div>
              <p className="font-medium">{t("invite.linkTitle")}</p>
              <div className="mt-2 break-all text-muted-foreground">
                <InviteLinkCopyButton path={invitePath} />
              </div>
              <p className="mt-2 text-xs leading-6 text-muted-foreground">{t("invite.linkHint")}</p>
            </div>
          </div>
        ) : null}

        <InviteCodePurchaseCard
          enabled={settings.inviteCodePurchaseEnabled}
          price={inviteCodePrice}
          priceDescription={inviteCodePriceDescription}
          pointName={settings.pointName}
        />
      </CardContent>
    </Card>
  )
}
