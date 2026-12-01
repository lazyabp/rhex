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
import { UserAvatar } from "@/components/user/user-avatar"
import { getHomeAnnouncements } from "@/lib/announcements"
import { getCurrentUser } from "@/lib/auth"
import { buildLoginHrefWithRedirect } from "@/lib/auth-redirect"
import { getBoards } from "@/lib/boards"
import { formatCompactNumber, formatCompactPointValue, formatNumber } from "@/lib/formatters"
import { getHomeSidebarHotTopics, resolveSidebarUser } from "@/lib/home-sidebar"
import { readSearchParam } from "@/lib/search-params"
import { getSiteSettings } from "@/lib/site-settings"
import { getVerificationTypeDetailBySlug } from "@/lib/verifications"
import { getZones } from "@/lib/zones"
import { getLocaleAlternates } from "@/lib/i18n/metadata"
import profilePublicZhCN from "@/i18n/messages/profilePublic.zh-CN"
import profilePublicEn from "@/i18n/messages/profilePublic.en"

export const dynamic = "force-dynamic"

type VerificationDetailPageProps = {
  params: Promise<{
    slug: string
  }>
  searchParams?: Promise<{
    user?: string | string[]
  }>
}

export async function generateMetadata(props: VerificationDetailPageProps): Promise<Metadata> {
  const { slug } = await props.params
  const locale = await getLocale()
  const catalog = locale === "en" ? profilePublicEn : profilePublicZhCN
  const t = createTranslator({ locale, messages: catalog, namespace: "profilePublic.verification" })
  const [settings, verification] = await Promise.all([
    getSiteSettings(),
    getVerificationTypeDetailBySlug(slug),
  ])

  if (!verification) {
    return {
      title: `${t("notFound")} - ${settings.siteName}`,
      alternates: await getLocaleAlternates(`/verifications/${slug}`),
    }
  }

  const localeAlternates = await getLocaleAlternates(`/verifications/${verification.slug}`)
  return {
    title: `${verification.name} - ${settings.siteName}`,
    description: verification.description?.trim() || t("metaDescription", { name: verification.name }),
    alternates: localeAlternates,
  }
}

export default async function VerificationDetailPage(props: VerificationDetailPageProps) {
  const { slug } = await props.params
  const locale = await getLocale()
  const catalog = locale === "en" ? profilePublicEn : profilePublicZhCN
  const t = createTranslator({ locale, messages: catalog, namespace: "profilePublic.verification" })
  const searchParams = props.searchParams ? await props.searchParams : undefined
  const requestedUsername = readSearchParam(searchParams?.user)?.trim() || null
  const settingsPromise = getSiteSettings()
  const currentUserPromise = getCurrentUser()
  const verificationPromise = getVerificationTypeDetailBySlug(slug, { username: requestedUsername })
  const [settings, boards, zones, currentUser, announcements, verification] = await Promise.all([
    settingsPromise,
    getBoards(),
    getZones(),
    currentUserPromise,
    getHomeAnnouncements(3),
    verificationPromise,
  ])

  if (!verification) {
    notFound()
  }

  const [sidebarUser, hotTopics] = await Promise.all([
    resolveSidebarUser(currentUser, settings),
    getHomeSidebarHotTopics(settings.homeSidebarHotTopicsCount),
  ])
  const settingsHref = "/settings?tab=verifications"
  const applyHref = currentUser
    ? settingsHref
    : buildLoginHrefWithRedirect(settingsHref)
  const applicationCost = verification.pointsCost > 0
    ? `${formatCompactPointValue(verification.pointsCost)} ${settings.pointName}`
    : t("free")
  const verificationSlotProps = {
    slug: verification.slug,
    verificationId: verification.id,
    verificationName: verification.name,
    requestedUsername,
    currentUserId: currentUser?.id ?? null,
    hasFeaturedApplication: Boolean(verification.featuredApplication),
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <div className="mx-auto max-w-[1200px] px-1">
        <AddonSlotRenderer slot="verification.page.before" props={verificationSlotProps} />
        <AddonSurfaceRenderer surface="verification.page" props={{ ...verificationSlotProps, verification }}>
        <ForumPageShell
          zones={zones}
          boards={boards}
          main={(
            <main className="mt-6 pb-12">
              <div className="flex flex-col gap-6">
                <AddonSlotRenderer slot="verification.hero.before" props={verificationSlotProps} />
                <AddonSurfaceRenderer surface="verification.hero" props={{ ...verificationSlotProps, verification }}>
                <section className="rounded-xl border border-border bg-card px-5 py-6 shadow-xs sm:px-7 sm:py-8">
                  <div className="mx-auto max-w-3xl text-center">
                    <p className="text-xs uppercase tracking-[0.24em] text-muted-foreground">
                      {t("detail")}
                    </p>
                    <div
                      className="mx-auto mt-5 flex h-28 w-fit min-w-28 max-w-full items-center justify-center rounded-[32px] px-5 text-6xl sm:h-32 sm:min-w-32 sm:px-6"
                      style={{
                        color: verification.color,
                        background: `linear-gradient(180deg, ${verification.color}20, ${verification.color}10)`,
                      }}
                    >
                      <LevelIcon
                        icon={verification.iconText}
                        color={verification.color}
                        className="h-14 min-w-14 max-w-full text-[56px] sm:h-16 sm:min-w-16 sm:text-[64px]"
                        emojiClassName="text-inherit"
                        svgClassName="[&>svg]:block"
                      />
                    </div>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
                        {t("identifier", { slug: verification.slug })}
                      </span>
                      <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
                        {verification.status ? t("open") : t("disabled")}
                      </span>
                    </div>
                    <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
                      {verification.name}
                    </h1>
                    <p className="mt-4 text-sm leading-7 text-muted-foreground sm:text-base">
                      {verification.description?.trim() || t("defaultDescription")}
                    </p>
                    <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
                      <VerificationStatCard
                        label={t("approvedCount")}
                        value={<span title={t("approvedCountValue", { count: formatNumber(verification.approvedUserCount) })}>{t("approvedCountValue", { count: formatCompactNumber(verification.approvedUserCount) })}</span>}
                      />
                      <VerificationStatCard label={t("applicationCost")} value={applicationCost} />
                      <VerificationStatCard label={t("publicDisplay")} value={t("personalDescription")} />
                    </div>
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <Link href={applyHref}>
                        <Button className="rounded-full px-5">
                          {currentUser ? t("goCenter") : t("loginApply")}
                        </Button>
                      </Link>
                      <Link href="/faq/verification-system">
                        <Button variant="outline" className="rounded-full px-5">
                          {t("rules")}
                        </Button>
                      </Link>
                    </div>
                  </div>
                </section>
                </AddonSurfaceRenderer>
                <AddonSlotRenderer slot="verification.hero.after" props={verificationSlotProps} />
                {verification.featuredApplication || requestedUsername ? (
                  <>
                    <AddonSlotRenderer slot="verification.application.before" props={verificationSlotProps} />
                    <AddonSurfaceRenderer
                      surface="verification.application"
                      props={{ ...verificationSlotProps, application: verification.featuredApplication ?? null }}
                    >
                      {verification.featuredApplication ? (
                        <VerificationApplicationCard
                          verification={{
                            name: verification.name,
                            color: verification.color,
                            iconText: verification.iconText,
                          }}
                          application={verification.featuredApplication}
                          labels={{
                            userVerification: t("userVerification"),
                            personalDescription: t("personalDescription"),
                            personalDescriptionEmpty: t("personalDescriptionEmpty"),
                            title: t("userVerificationTitle", { displayName: verification.featuredApplication.user.displayName, name: verification.name }),
                          }}
                        />
                      ) : (
                        <section className="rounded-xl border border-border bg-card px-5 py-5 shadow-xs sm:px-6">
                          <div className="flex flex-col gap-1">
                            <h2 className="text-base font-semibold text-foreground">{t("notFoundUser")}</h2>
                            <p className="text-sm leading-6 text-muted-foreground">
                              {t("notFoundUserDescription", { username: requestedUsername ?? "", name: verification.name })}
                            </p>
                          </div>
                        </section>
                      )}
                    </AddonSurfaceRenderer>
                    <AddonSlotRenderer slot="verification.application.after" props={verificationSlotProps} />
                  </>
                ) : null}
              </div>
            </main>
          )}
          rightSidebar={(
            <aside className="mt-4 hidden pb-12 lg:block">
              <AddonSlotRenderer slot="verification.sidebar.before" props={verificationSlotProps} />
              <AddonSurfaceRenderer surface="verification.sidebar" props={{ ...verificationSlotProps, announcements, hotTopics, settings }}>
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
              <AddonSlotRenderer slot="verification.sidebar.after" props={verificationSlotProps} />
            </aside>
          )}
        />
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="verification.page.after" props={verificationSlotProps} />
      </div>
    </div>
  )
}

function VerificationApplicationCard({
  verification,
  application,
  labels,
}: {
  verification: {
    name: string
    color: string
    iconText: string
  }
  application: NonNullable<Awaited<ReturnType<typeof getVerificationTypeDetailBySlug>>>["featuredApplication"]
  labels: {
    userVerification: string
    personalDescription: string
    personalDescriptionEmpty: string
    title: string
  }
}) {
  if (!application) {
    return null
  }

  const effectiveIcon = application.customIconText?.trim() || verification.iconText
  const customDescription = application.customDescription?.trim()

  return (
    <section className="rounded-xl border border-border bg-card px-5 py-6 shadow-xs sm:px-7">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <UserAvatar
              name={application.user.displayName}
              avatarPath={application.user.avatarPath}
              size="lg"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                {labels.userVerification}
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">
                {labels.title}
              </h2>
              <Link
                href={`/users/${application.user.username}`}
                className="mt-1 inline-flex text-sm text-muted-foreground transition-colors hover:text-foreground hover:underline"
              >
                @{application.user.username}
              </Link>
            </div>
          </div>
          <div
            className="flex size-16 shrink-0 items-center justify-center rounded-2xl border text-[34px]"
            style={{
              color: verification.color,
              borderColor: `${verification.color}40`,
              backgroundColor: `${verification.color}10`,
            }}
          >
            <LevelIcon
              icon={effectiveIcon}
              color={verification.color}
              className="h-10 min-w-10 max-w-full text-[34px]"
              emojiClassName="text-inherit"
              svgClassName="[&>svg]:block"
            />
          </div>
        </div>

        {customDescription ? (
          <div className="rounded-xl border border-border bg-background/70 px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              {labels.personalDescription}
            </p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-foreground">
              {customDescription}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-background/70 px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              {labels.personalDescription}
            </p>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">
              {labels.personalDescriptionEmpty}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}

function VerificationStatCard({
  label,
  value,
}: {
  label: string
  value: ReactNode
}) {
  return (
    <div className="rounded-xl border border-border bg-background/70 px-4 py-4">
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-2 text-base font-semibold text-foreground">
        {value}
      </div>
    </div>
  )
}
