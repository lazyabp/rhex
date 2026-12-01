import type { Metadata } from "next"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { SiteHeader } from "@/components/site-header"
import { formatInteractivePageMessage, getInteractivePageMessages } from "@/i18n/interactive-pages"
import { getLocale } from "next-intl/server"
import { getCurrentUser } from "@/lib/auth"
import { getGobangAppConfig } from "@/lib/app-config"
import { getGobangPlayerSummary, type GobangMatch, type GobangPlayerSummary, GobangPage, listGobangMatches } from "@/lib/gobang"

import { buildMetadataKeywords } from "@/lib/seo"
import { getSiteSettings } from "@/lib/site-settings"

export async function generateMetadata(): Promise<Metadata> {
  const [settings, locale] = await Promise.all([getSiteSettings(), getLocale()])
  const messages = getInteractivePageMessages(locale)

  return {
    title: formatInteractivePageMessage(messages.gobang.metaTitle, { siteName: settings.siteName }),
    description: formatInteractivePageMessage(messages.gobang.metaDescription, { siteName: settings.siteName }),
    keywords: buildMetadataKeywords(settings.siteSeoKeywords, messages.gobang.keywords),
  }
}

export default async function GobangFunPage() {
  const [config, user, locale] = await Promise.all([
    getGobangAppConfig(),
    getCurrentUser(),
    getLocale(),
  ])
  const messages = getInteractivePageMessages(locale)

  const fallbackSummary: GobangPlayerSummary = {
    pointName: messages.gobang.pointName,
    points: 0,
    freeTotal: 0,
    freeUsed: 0,
    freeRemaining: 0,
    paidTotal: 0,
    paidUsed: 0,
    paidRemaining: 0,
    challengeStatus: "not_started",
  }

  const [initialMatches, initialSummary]: [GobangMatch[], GobangPlayerSummary] = user
    ? await Promise.all([
      listGobangMatches(user.id),
      getGobangPlayerSummary(user),
    ])
    : [[], fallbackSummary]
  const funsAppSlotProps = {
    appId: "gobang",
    appName: messages.gobang.appName,
    isAuthenticated: Boolean(user),
  }


  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="mx-auto max-w-[1200px] px-1 py-8">
        <AddonSlotRenderer slot="funs.app.page.before" props={funsAppSlotProps} />
        <AddonSurfaceRenderer surface="funs.app.page" props={funsAppSlotProps}>
          <div className="space-y-6">
            <AddonSlotRenderer slot="funs.app.content.before" props={funsAppSlotProps} />
            <AddonSurfaceRenderer surface="funs.app.content" props={funsAppSlotProps}>
              <GobangPage config={config} initialMatches={initialMatches} initialSummary={initialSummary} />
            </AddonSurfaceRenderer>
            <AddonSlotRenderer slot="funs.app.content.after" props={funsAppSlotProps} />
          </div>
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="funs.app.page.after" props={funsAppSlotProps} />
      </div>
    </div>
  )
}

