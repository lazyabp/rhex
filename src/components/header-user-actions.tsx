"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Gem, LayoutDashboard, LogOut, Medal, MessageSquareMore, Settings, TrendingUp, User, Wallet } from "lucide-react"

import { useInboxRealtime } from "@/components/inbox-realtime-provider"
import { useCurrentUser, type CurrentUserClient } from "@/components/current-user-provider"
import { HeaderNotificationsPopover } from "@/components/notification/header-notifications-popover"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/rbutton"
import { UserAvatar } from "@/components/user/user-avatar"
import { buildLoginHrefWithRedirect, getCurrentBrowserAuthRedirectTarget } from "@/lib/auth-redirect"
import { getPublicUidLabel } from "@/lib/user-presentation"
import { cn } from "@/lib/utils"
import { getVipLevel, isVipActive } from "@/lib/vip-status"
import { useTranslations } from "next-intl"

interface HeaderUserActionsProps {
  user?: (CurrentUserClient & { canAccessAdmin?: boolean }) | null
  messageEnabled?: boolean
}

type UserMenuSettingsTab = "level" | "points" | "badges"

function formatUnreadBadge(count: number) {
  if (count <= 0) {
    return null
  }

  return count > 99 ? "99+" : String(count)
}

function HeaderUnreadBadge({ count, className }: { count: number; className?: string }) {
  const label = formatUnreadBadge(count)

  if (!label) {
    return null
  }

  const isOverflowLabel = label.length > 2

  return (
    <span
      className={cn(
        "absolute flex min-h-4 min-w-4 items-center justify-center whitespace-nowrap rounded-full border border-background bg-rose-500 px-1.5 text-[10px] font-semibold leading-none tabular-nums text-white shadow-[0_4px_12px_rgba(244,63,94,0.22)] dark:border-background dark:bg-rose-300 dark:text-rose-950 dark:shadow-none",
        className,
        isOverflowLabel && "min-w-6 translate-x-1",
      )}
    >
      {label}
    </span>
  )
}

function HeaderUserActionsSkeleton({ messageEnabled }: { messageEnabled: boolean }) {
  const t = useTranslations("global")
  return (
    <>
      <div className="flex items-center gap-1 sm:hidden" aria-busy="true" aria-label={t("header.loadingUser")}>
        <Skeleton className="size-8 rounded-md" />
        {messageEnabled ? <Skeleton className="size-8 rounded-md" /> : null}
        <Skeleton className="size-8 rounded-md" />
      </div>

      <div className="hidden items-center gap-1.5 sm:flex" aria-busy="true" aria-label={t("header.loadingUser")}>
        <Skeleton className="size-8 rounded-md" />
        {messageEnabled ? <Skeleton className="h-8 w-12 rounded-md" /> : null}
        <Skeleton className="size-8 rounded-full" />
      </div>
    </>
  )
}

function UserMenuContent({
  user,
  showIdentity,
  includeVip,
  includeAdminEntry,
  buildSettingsHref,
  onLogout,
  className,
}: {
  user: NonNullable<HeaderUserActionsProps["user"]>
  showIdentity?: boolean
  includeVip?: boolean
  includeAdminEntry?: boolean
  buildSettingsHref?: (tab?: UserMenuSettingsTab) => string
  onLogout: () => Promise<void>
  className?: string
}) {
  const t = useTranslations("global")
  const userDisplayName = user.displayName ?? user.nickname ?? user.username
  const publicUidLabel = getPublicUidLabel(user)
  const resolveSettingsHref = buildSettingsHref ?? ((tab?: UserMenuSettingsTab) => (tab ? `/settings?tab=${tab}` : "/settings"))

  return (
    <DropdownMenuContent align="end" className={className}>
      {showIdentity ? (
        <>
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2 py-1.5">
              <div className="flex flex-col gap-0.5">
                <span className="truncate">{userDisplayName}</span>
                <span className="truncate">UID:{publicUidLabel} @{user.username}</span>
              </div>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
        </>
      ) : null}
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href={`/users/${user.username}`} />}>
          <User />
          {t("header.profile")}
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href={resolveSettingsHref("level")} />}>
          <TrendingUp />
          {t("header.level")}
        </DropdownMenuItem>

        <DropdownMenuItem render={<Link href={resolveSettingsHref("points")} />}>
          <Wallet />
          {t("header.points")}
          <DropdownMenuShortcut>{t("header.bill")}</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href={resolveSettingsHref()} />}>
          <Settings />
          {t("header.settings")}
        </DropdownMenuItem>
        {includeVip ? (
          <DropdownMenuItem render={<Link href="/vip" />}>
            <Gem />
            {t("header.vip")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem render={<Link href={resolveSettingsHref("badges")} />}>
          <Medal />
          {t("header.badges")}
        </DropdownMenuItem>
        {includeAdminEntry ? (
          <DropdownMenuItem render={<Link href="/admin" />}>
            <LayoutDashboard />
            {t("header.admin")}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            void onLogout()
          }}
        >
          <LogOut />
          {t("header.logout")}
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  )
}

export function HeaderUserActions({ user: userOverride, messageEnabled = true }: HeaderUserActionsProps = {}) {
  const t = useTranslations("global")
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user: currentUser, loading, refresh } = useCurrentUser()
  const user = userOverride ?? (currentUser
    ? {
        ...currentUser,
        canAccessAdmin: currentUser.role === "ADMIN" || currentUser.role === "MODERATOR",
      }
    : null)
  const { unreadMessageCount, unreadNotificationCount } = useInboxRealtime()
  const buildMobileSettingsHref = (tab?: UserMenuSettingsTab) => (
    tab ? `/settings?tab=${tab}&mobile=detail` : "/settings"
  )
  const currentSearch = searchParams.toString()
  const currentPath = `${pathname}${currentSearch ? `?${currentSearch}` : ""}`
  const loginHref = buildLoginHrefWithRedirect(currentPath)

  async function handleLogout() {
    const redirectTarget = getCurrentBrowserAuthRedirectTarget()
    await fetch("/api/auth/logout", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ redirect: redirectTarget }),
    })
    await refresh()
    router.replace(redirectTarget)
    router.refresh()
  }

  if (!user && loading) {
    return <HeaderUserActionsSkeleton messageEnabled={messageEnabled} />
  }

  if (!user) {
    return (
      <>
        <Link href={loginHref} className="block sm:hidden">
          <Button variant="ghost" size="icon" className="size-8 rounded-md" aria-label={t("header.login")}>
            <User className="h-4 w-4" />
          </Button>
        </Link>
        <div className="hidden items-center gap-2 sm:flex">
          <Link
            href="/register"
            className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {t("header.register")}
          </Link>
          <Link
            href={loginHref}
            className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {t("header.login")}
          </Link>
        </div>
      </>
    )
  }

  const vipActive = isVipActive(user)
  const vipLevel = getVipLevel(user)
  const canAccessAdmin = Boolean(user.canAccessAdmin)
  const userDisplayName = user.displayName ?? user.nickname ?? user.username

  return (
    <>
      <div className="flex items-center gap-1 sm:hidden">
        <HeaderNotificationsPopover unreadCount={unreadNotificationCount} badgeClassName="right-0.5 top-0.5" />

        {messageEnabled ? (
          <Link href="/messages" className="relative">
            <Button variant="ghost" size="icon" className="size-8 rounded-md" aria-label={t("header.messages")}>
              <MessageSquareMore className={unreadMessageCount > 0 ? "h-4 w-4 text-rose-600 dark:text-rose-300" : "h-4 w-4"} />
            </Button>
            <HeaderUnreadBadge count={unreadMessageCount} className="right-0.5 top-0.5" />
          </Link>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" className="h-8 rounded-md px-1.5" aria-label={t("header.openUserMenu")} />}
          >
            <UserAvatar name={userDisplayName} avatarPath={user.avatarPath} size="sm" isVip={vipActive} vipLevel={vipLevel} />
          </DropdownMenuTrigger>
          <UserMenuContent
            user={user}
            includeVip
            includeAdminEntry={canAccessAdmin}
            buildSettingsHref={buildMobileSettingsHref}
            onLogout={handleLogout}
            className="w-48"
          />
        </DropdownMenu>
      </div>

      <div className="hidden items-center gap-1.5 sm:flex">
        <HeaderNotificationsPopover unreadCount={unreadNotificationCount} badgeClassName="right-0.5 top-0.5" />

        {messageEnabled ? (
          <Link href="/messages" className="relative">
            <Button variant="ghost" className="h-8 rounded-md px-3 gap-1.5" aria-label={t("header.messages")}>
              <MessageSquareMore className={unreadMessageCount > 0 ? "h-4 w-4 text-rose-600 dark:text-rose-300" : "h-4 w-4"} />
            </Button>
            <HeaderUnreadBadge count={unreadMessageCount} className="right-1 top-0.5" />
          </Link>
        ) : null}

  

  
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon" className="size-8 rounded-md p-0" aria-label={t("header.openUserMenu")} />}
          >
            <UserAvatar name={userDisplayName} avatarPath={user.avatarPath} size="sm" isVip={vipActive} vipLevel={vipLevel} />
          </DropdownMenuTrigger>
          <UserMenuContent
            user={user}
            showIdentity
            includeVip
            includeAdminEntry={canAccessAdmin}
            onLogout={handleLogout}
            className="w-56"
          />
        </DropdownMenu>
      </div>
    </>
  )
}
