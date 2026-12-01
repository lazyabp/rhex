import type { Metadata } from "next"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { SiteHeader } from "@/components/site-header"
import { formatInteractivePageMessage, getInteractivePageMessages } from "@/i18n/interactive-pages"
import { getLocale } from "next-intl/server"
import { getCurrentUser } from "@/lib/auth"
import { getSiteSettings } from "@/lib/site-settings"
import { buildMetadataKeywords } from "@/lib/seo"
import { getYinYangLobbyData, YinYangContractPage } from "@/lib/yinyang-contract"

export async function generateMetadata(): Promise<Metadata> {
  const [settings, locale] = await Promise.all([getSiteSettings(), getLocale()])
  const messages = getInteractivePageMessages(locale)
  return {
    title: formatInteractivePageMessage(messages.yinyang.metaTitle, { siteName: settings.siteName }),
    description: formatInteractivePageMessage(messages.yinyang.metaDescription, { siteName: settings.siteName }),
    keywords: buildMetadataKeywords(settings.siteSeoKeywords, messages.yinyang.keywords),
  }
}

export default async function YinYangContractFunPage() {
  const [user, locale] = await Promise.all([getCurrentUser(), getLocale()])
  const messages = getInteractivePageMessages(locale)
  const initialData = await getYinYangLobbyData(user)
  const funsAppSlotProps = {
    appId: "yinyang-contract",
    appName: messages.yinyang.appName,
    isAuthenticated: Boolean(user),
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto mt-8 max-w-[1200px] px-1 py-8">
        <AddonSlotRenderer slot="funs.app.page.before" props={funsAppSlotProps} />
        <AddonSurfaceRenderer surface="funs.app.page" props={funsAppSlotProps}>
          <AddonSlotRenderer slot="funs.app.content.before" props={funsAppSlotProps} />
          <AddonSurfaceRenderer surface="funs.app.content" props={funsAppSlotProps}>
            <YinYangContractPage initialData={initialData} canPlay={Boolean(user)} />
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="funs.app.content.after" props={funsAppSlotProps} />
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="funs.app.page.after" props={funsAppSlotProps} />
      </div>
    </div>
  )
}
