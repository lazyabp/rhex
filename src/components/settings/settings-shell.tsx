"use client"

import type { ReactNode } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronLeft } from "lucide-react"
import { useTranslations } from "next-intl"

import { AddonSurfaceClientRenderer } from "@/addons-host/client/addon-surface-client-renderer"
import { SettingsSidebarNav, type SettingsNavItem } from "@/components/settings/settings-sidebar-nav"
import { Button } from "@/components/ui/rbutton"

interface SettingsShellProps {
  profile: {
    displayName: string
    username: string
    avatarPath?: string | null
    level: number
    levelName?: string
    points: number
    inviteCount: number
  }
  pointName: string
  boardApplicationEnabled: boolean
  oauthApplicationsVisible: boolean
  sidebarTop?: ReactNode
  sidebarBottom?: ReactNode
  contentBefore?: ReactNode
  contentAfter?: ReactNode
  children: ReactNode
}

export function SettingsShell({
  children,
  pointName,
  boardApplicationEnabled,
  oauthApplicationsVisible,
  sidebarTop,
  sidebarBottom,
  contentBefore,
  contentAfter,
}: SettingsShellProps) {
  const t = useTranslations("member")
  const router = useRouter()
  const searchParams = useSearchParams()
  const currentTab = searchParams.get("tab") ?? "profile"
  const mobileView = searchParams.get("mobile")
  const showMobileDetail = mobileView === "detail"
  const navItems: SettingsNavItem[] = [
    { key: "profile", label: t("nav.profile.label"), description: t("nav.profile.description") },
    { key: "invite", label: t("nav.invite.label"), description: t("nav.invite.description") },
    { key: "post-management", label: t("nav.posts.label"), description: t("nav.posts.description") },
    ...(boardApplicationEnabled ? [{ key: "board-applications", label: t("nav.boardApplications.label"), description: t("nav.boardApplications.description") }] : []),
    { key: "level", label: t("nav.level.label"), description: t("nav.level.description") },
    { key: "badges", label: t("nav.badges.label"), description: t("nav.badges.description") },
    { key: "verifications", label: t("nav.verifications.label"), description: t("nav.verifications.description") },
    { key: "points", label: t("nav.points.label", { pointName }), description: t("nav.points.description", { pointName }) },
    { key: "follows", label: t("nav.follows.label"), description: t("nav.follows.description") },
    { key: "tasks", label: t("nav.tasks.label"), description: t("nav.tasks.description"), href: "/tasks" },
    ...(oauthApplicationsVisible ? [{ key: "oauth-apps", label: t("nav.oauthApps.label"), description: t("nav.oauthApps.description") }] : []),
  ] satisfies SettingsNavItem[]
  const currentItem = navItems.find((item) => item.key === currentTab) ?? navItems[0]

  const contentSection = (className?: string) => (
    <section className={className}>
      {contentBefore}
      <AddonSurfaceClientRenderer
        surface="settings.content"
        surfaceProps={{
          boardApplicationEnabled,
          oauthApplicationsVisible,
          currentItem,
          currentTab,
          pointName,
          showMobileDetail,
        }}
        fallback={children}
      />
      {contentAfter}
    </section>
  )

  const fallback = (
    <div className="flex flex-col gap-6">
      <div className="lg:hidden">
        {showMobileDetail ? (
          <div className="flex flex-col gap-4">
            <div className="sticky top-16 z-20 -mx-4 border-b border-border/70 bg-background/95 px-4 py-3 backdrop-blur-sm supports-backdrop-filter:bg-background/80">
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9 rounded-full px-3"
                  onClick={() => router.push(`/settings?tab=${currentItem.key}`)}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  {t("backToSettings")}
                </Button>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{currentItem.label}</p>
                  <p className="truncate text-xs text-muted-foreground">{currentItem.description}</p>
                </div>
              </div>
            </div>

            {contentSection("min-w-0")}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {sidebarTop}
       

            <SettingsSidebarNav
              items={navItems}
              title={t("settings")}
              showDescriptions
              buildHref={(item) => `/settings?tab=${item.key}&mobile=detail`}
              className="p-3 mt-2"
            />
            {sidebarBottom}
          </div>
        )}
      </div>

      <div className="hidden gap-5 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[236px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:self-start">
          {sidebarTop}
          <SettingsSidebarNav items={navItems} />
          {sidebarBottom}
        </aside>

        {contentSection("min-w-0 lg:min-h-[720px]")}
      </div>
    </div>
  )

  return (
    <AddonSurfaceClientRenderer
      surface="settings.page"
      surfaceProps={{
        boardApplicationEnabled,
        oauthApplicationsVisible,
        currentItem,
        currentTab,
        navItems,
        pointName,
        showMobileDetail,
        sidebarBottom,
        sidebarTop,
      }}
      fallback={fallback}
    />
  )
}
