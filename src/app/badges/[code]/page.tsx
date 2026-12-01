import Link from "next/link"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"
import { getLocale } from "next-intl/server"
import { createTranslator } from "use-intl/core"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { ForumPageShell } from "@/components/forum/forum-page-shell"
import { HomeSidebarPanels } from "@/components/home/home-sidebar-panels"
import { LevelIcon } from "@/components/level-icon"
import { SiteHeader } from "@/components/site-header"
import { Button } from "@/components/ui/rbutton"
import { Tooltip } from "@/components/ui/tooltip"
import { getHomeAnnouncements } from "@/lib/announcements"
import { getCurrentUser } from "@/lib/auth"
import { buildLoginHrefWithRedirect } from "@/lib/auth-redirect"
import { describeBadgeRule, getBadgeCenterData } from "@/lib/badges"
import { getBoards } from "@/lib/boards"
import { formatCompactPointValue } from "@/lib/formatters"
import { getHomeSidebarHotTopics, resolveSidebarUser } from "@/lib/home-sidebar"
import { getSiteSettings } from "@/lib/site-settings"
import { getZones } from "@/lib/zones"
import { getLocaleAlternates } from "@/lib/i18n/metadata"
import profilePublicZhCN from "@/i18n/messages/profilePublic.zh-CN"
import profilePublicEn from "@/i18n/messages/profilePublic.en"

export const dynamic = "force-dynamic"

interface BadgeDetailPageProps {
  params: Promise<{
    code: string
  }>
}

export async function generateMetadata(props: BadgeDetailPageProps): Promise<Metadata> {
  const { code } = await props.params
  const locale = await getLocale()
  const catalog = locale === "en" ? profilePublicEn : profilePublicZhCN
  const t = createTranslator({ locale, messages: catalog, namespace: "profilePublic.badge" })
  const settingsPromise = getSiteSettings()
  const [settings, badges] = await Promise.all([
    settingsPromise,
    getBadgeCenterData(null),
  ])
  const badge = badges.find((item) => item.code === code)

  if (!badge) {
    return {
      title: `${t("notFound")} - ${settings.siteName}`,
      alternates: await getLocaleAlternates(`/badges/${code}`),
    }
  }

  const localeAlternates = await getLocaleAlternates(`/badges/${badge.code}`)
  return {
    title: `${badge.name} - ${settings.siteName}`,
    description: badge.description?.trim() || t("metaDescription", { name: badge.name }),
    alternates: localeAlternates,
  }
}

export default async function BadgeDetailPage(props: BadgeDetailPageProps) {
  const { code } = await props.params
  const locale = await getLocale()
  const catalog = locale === "en" ? profilePublicEn : profilePublicZhCN
  const t = createTranslator({ locale, messages: catalog, namespace: "profilePublic.badge" })
  const settingsPromise = getSiteSettings()
  const currentUserPromise = getCurrentUser()
  const [settings, boards, zones, currentUser, announcements] = await Promise.all([
    settingsPromise,
    getBoards(),
    getZones(),
    currentUserPromise,
    getHomeAnnouncements(3),
  ])
  const [sidebarUser, hotTopics, badges] = await Promise.all([
    resolveSidebarUser(currentUser, settings),
    getHomeSidebarHotTopics(settings.homeSidebarHotTopicsCount),
    getBadgeCenterData(currentUser?.id ?? null),
  ])

  const badge = badges.find((item) => item.code === code)

  if (!badge) {
    notFound()
  }

  const badgeRules = badge.rules.map((rule) => ({
    id: rule.id,
    text: describeBadgeRule(rule),
  }))
  const alreadyGranted = badge.eligibility.alreadyGranted
  const eligibleNow = badge.eligibility.eligible
  const canDisplay = badge.display.canDisplay
  const isDisplayed = badge.display.isDisplayed
  const currentStatusLabel = alreadyGranted
    ? t("alreadyGranted")
    : eligibleNow
      ? badge.eligibility.purchaseRequired
        ? badge.eligibility.canAffordPurchase
          ? t("purchaseCost", { cost: formatCompactPointValue(badge.eligibility.pointsCost), pointName: settings.pointName })
          : t("insufficientPoints", { pointName: settings.pointName })
        : t("eligibleNow")
      : t("ineligible")
  const personalStatusSummary = !currentUser
    ? t("loginView")
    : alreadyGranted
      ? t("granted")
      : eligibleNow
        ? t("eligible")
        : t("unmet")
  const effectSummary = badge.effects.length > 0 ? t("effects", { count: badge.effects.length }) : t("noEffects")
  const visibilitySummary = `${badge.status ? t("enabled") : t("disabled")} · ${badge.isHidden ? t("hidden") : t("public")}`

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <div className="mx-auto max-w-[1200px] px-1">
        <AddonSlotRenderer slot="badge.page.before" />
        <AddonSurfaceRenderer surface="badge.page" props={{ badge, settings }}>
        <ForumPageShell
          zones={zones}
          boards={boards}
          main={(
            <main className="mt-6 pb-12">
              <div className="space-y-6">
                <AddonSlotRenderer slot="badge.hero.before" />
                <AddonSurfaceRenderer surface="badge.hero" props={{ badge, badgeRules, settings }}>
                <section className="rounded-xl border border-border bg-card px-5 py-6 shadow-xs sm:px-7 sm:py-8">
                  <div className="mx-auto max-w-3xl text-center">
                    <p className="text-xs uppercase tracking-[0.24em] text-muted-foreground">
                      {t("detail")}
                    </p>
                    <div
                      className="mx-auto mt-5 flex h-28 w-fit min-w-28 max-w-full items-center justify-center rounded-[32px] px-5 text-6xl sm:h-32 sm:min-w-32 sm:px-6"
                      style={{
                        color: badge.color,
                        background: `linear-gradient(180deg, ${badge.color}20, ${badge.color}10)`,
                      }}
                    >
                      <LevelIcon
                        icon={badge.iconText}
                        color={badge.color}
                        className="h-14 min-w-14 max-w-full text-[56px] sm:h-16 sm:min-w-16 sm:text-[64px]"
                        emojiClassName="text-inherit"
                        svgClassName="[&>svg]:block"
                      />
                    </div>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
                        {badge.category || t("communityAchievement")}
                      </span>
                      <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
                        {t("code", { code: badge.code })}
                      </span>
                    </div>
                    <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
                      {badge.name}
                    </h1>
                    <p className="mt-4 text-sm leading-7 text-muted-foreground sm:text-base">
                      {badge.description?.trim() || t("defaultDescription")}
                    </p>
                    <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
                      <BadgeStatCard label={t("grantCount")} value={t("grantCountValue", { count: badge.grantedUserCount ?? 0 })} />
                      <BadgeStatCard label={t("grantCost")} value={badge.pointsCost > 0 ? `${formatCompactPointValue(badge.pointsCost)} ${settings.pointName}` : t("free")} />
                      <BadgeStatCard
                        label={t("grantRequirement")}
                        value={badgeRules.length === 0 ? (
                          <p>{t("loginRequirement")}</p>
                        ) : (
                          <div className="space-y-1">
                            {badgeRules.map((rule) => (
                              <p key={rule.id}>{rule.text}</p>
                            ))}
                          </div>
                        )}
                        valueClassName="mt-2 text-sm leading-6 text-foreground"
                      />
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <DetailHoverChip
                        label={t("status")}
                        value={visibilitySummary}
                        tooltip={(
                          <div className="space-y-2">
                            <p className="text-sm font-semibold">{t("status")}</p>
                            <p className="text-[12px] leading-5">
                              {badge.status ? t("statusEnabled") : t("statusDisabled")}
                            </p>
                            <p className="text-[12px] leading-5">
                              {badge.isHidden ? t("statusHidden") : t("statusPublic")}
                            </p>
                          </div>
                        )}
                      />
                      <DetailHoverChip
                        label={t("myStatus")}
                        value={personalStatusSummary}
                        tooltip={(
                          <div className="space-y-2">
                            <p className="text-sm font-semibold">{t("myStatus")}</p>
                            {currentUser ? (
                              <>
                                <p className="text-[12px] leading-5">{currentStatusLabel}</p>
                                <p className="text-[12px] leading-5">
                                  {canDisplay
                                    ? isDisplayed
                                      ? t("displayCurrent", { order: badge.display.displayOrder || 1 })
                                      : t("displayEligible")
                                    : t("displayUnavailable")}
                                </p>
                              </>
                            ) : (
                              <p className="text-[12px] leading-5">{t("loginStatusHint")}</p>
                            )}
                          </div>
                        )}
                      />
                      <DetailHoverChip
                        label={t("effect")}
                        value={effectSummary}
                        tooltip={(
                          <div className="space-y-2">
                            <p className="text-sm font-semibold">{t("effect")}</p>
                            {badge.effects.length > 0 ? (
                              <div className="space-y-1.5">
                                {badge.effects.map((effect) => (
                                  <div key={effect.id} className="text-[12px] leading-5">
                                    <div className="font-medium text-background">{effect.name}</div>
                                    <div className="text-background/75">
                                      {effect.description?.trim() || t("effectFallback")}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[12px] leading-5">{t("noEffect")}</p>
                            )}
                          </div>
                        )}
                      />
                    </div>
      
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <Link href="/settings?tab=badges">
                        <Button variant="outline" className="rounded-full px-5">
                          {t("badgeCenter")}
                        </Button>
                      </Link>
                      {currentUser ? (
                        <span className="rounded-full bg-secondary px-4 py-2 text-sm text-muted-foreground">
                          {currentStatusLabel}
                        </span>
                      ) : (
                        <Link href={buildLoginHrefWithRedirect(`/badges/${badge.code}`)}>
                          <Button className="rounded-full px-5">
                            {t("loginStatus")}
                          </Button>
                        </Link>
                      )}
                    </div>
                  </div>
                </section>
                </AddonSurfaceRenderer>
                <AddonSlotRenderer slot="badge.hero.after" />
              </div>
            </main>
          )}
          rightSidebar={(
            <aside className="mt-4 hidden pb-12 lg:block">
              <AddonSlotRenderer slot="badge.sidebar.before" />
              <AddonSurfaceRenderer surface="badge.sidebar" props={{ announcements, hotTopics, settings }}>
                <HomeSidebarPanels
                  user={sidebarUser}
                  hotTopics={hotTopics}
                  announcements={announcements}
                  showAnnouncements={settings.homeSidebarAnnouncementsEnabled}
                  siteName={settings.siteName}
                  siteDescription={settings.siteDescription}
                  siteLogoPath={settings.siteLogoPath}
                  siteIconPath={settings.siteIconPath}
                />
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="badge.sidebar.after" />
            </aside>
          )}
        />
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="badge.page.after" />
      </div>
    </div>
  )
}

function BadgeStatCard({
  label,
  value,
  valueClassName,
}: {
  label: string
  value: ReactNode
  valueClassName?: string
}) {
  return (
    <div className="rounded-xl border border-border bg-background/70 px-4 py-4">
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <div className={valueClassName ?? "mt-2 text-base font-semibold text-foreground"}>
        {value}
      </div>
    </div>
  )
}

function DetailHoverChip({
  label,
  value,
  tooltip,
}: {
  label: string
  value: string
  tooltip: React.ReactNode
}) {
  return (
    <Tooltip
      content={tooltip}
      contentClassName="max-w-[320px] items-start px-3 py-2 text-left"
    >
      <span className="inline-flex cursor-help items-center gap-2 rounded-full border border-border bg-background/80 px-3 py-2 text-xs text-foreground">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{value}</span>
      </span>
    </Tooltip>
  )
}
