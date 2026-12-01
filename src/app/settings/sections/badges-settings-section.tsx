import Link from "next/link"

import { BadgeCenter } from "@/components/badge-center"
import { Card, CardContent } from "@/components/ui/card"
import type { SettingsPageData } from "@/app/settings/settings-page-loader"
import { getTranslations } from "next-intl/server"

export async function BadgesSettingsSection({ data }: { data: SettingsPageData }) {
  const t = await getTranslations("member")
  return (
    <div className="space-y-6">
      <BadgeCenter isLoggedIn badges={data.badgeDisplayItems} pointName={data.settings.pointName} />

      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-xl font-semibold">{t("badges.howTo")}</h2>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{t("badges.description")}</p>
            </div>

            <Link href="/write" className="inline-flex rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90">
              {t("badges.participate")}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
