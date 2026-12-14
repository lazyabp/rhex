"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Ellipsis, Languages, PenSquare, Search, Send } from "lucide-react"
import type { CSSProperties } from "react"
import { useSyncExternalStore, useState } from "react"

import { isActiveHref } from "@/components/header-top-app-navigation"
import { LevelIcon } from "@/components/level-icon"
import { MobileHeaderQuickActions } from "@/components/mobile-header-quick-actions"
import { ThemeMenuContent } from "@/components/theme-toggle"
import { Button } from "@/components/ui/rbutton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  getChineseVariantServerSnapshot,
  getChineseVariantSnapshot,
  subscribeChineseVariant,
  toggleChineseVariant,
  TRADITIONAL_LANGUAGE,
} from "@/lib/chinese-variant"
import type { SiteBoardItem } from "@/lib/boards"
import type { SiteHeaderAppLinkItem, TelegramContactSettings } from "@/lib/site-header-app-links"
import type { SiteSearchSettings } from "@/lib/site-search-settings"
import type { SiteZoneItem } from "@/lib/zones"

interface HeaderMobileMoreMenuProps {
  appLinks: SiteHeaderAppLinkItem[]
  telegramContact?: TelegramContactSettings | null
  quickActions?: {
    checkInEnabled: boolean
    appLinks: SiteHeaderAppLinkItem[]
    search?: SiteSearchSettings
    zones: SiteZoneItem[]
    boards: SiteBoardItem[]
  }
}

export function HeaderMobileMoreMenu({ appLinks, telegramContact, quickActions }: HeaderMobileMoreMenuProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [navOpen, setNavOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const language = useSyncExternalStore(
    subscribeChineseVariant,
    getChineseVariantSnapshot,
    getChineseVariantServerSnapshot,
  )
  const isTraditional = language === TRADITIONAL_LANGUAGE
  const chineseVariantLabel = isTraditional ? "切换到简体中文" : "切换到繁体中文"
  const telegramLabel = telegramContact?.label.trim() || "TG"
  const telegramIsNativeScheme = /^tg:\/\//i.test(telegramContact?.url ?? "")

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 rounded-md sm:hidden"
            aria-label="更多选项"
            title="更多选项"
          />
        }
      >
        <Ellipsis className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {quickActions ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => {
                  setSearchOpen(false)
                  setNavOpen(true)
                }}
              >
                <PenSquare aria-hidden="true" />
                <span>节点与签到</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setNavOpen(false)
                  setSearchOpen(true)
                }}
              >
                <Search aria-hidden="true" />
                <span>搜索</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {appLinks.length > 0 ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel>发帖导航</DropdownMenuLabel>
              {appLinks.map((item) => {
                const external = /^https?:\/\//i.test(item.href)
                const active = isActiveHref(pathname, searchParams, item.href)
                const foregroundColor = active ? item.activeTextColor || item.textColor : item.textColor
                const style: CSSProperties = {
                  ...(foregroundColor ? { color: foregroundColor } : {}),
                  ...(active && item.activeBackgroundColor ? { backgroundColor: item.activeBackgroundColor } : {}),
                  ...(item.bold ? { fontWeight: 700 } : {}),
                  ...(item.fontSizePx ? { fontSize: `${item.fontSizePx}px` } : {}),
                }

                return (
                  <DropdownMenuItem
                    key={item.id}
                    render={
                      <Link
                        href={item.href}
                        target={external ? "_blank" : undefined}
                        rel={external ? "noreferrer noopener" : undefined}
                      />
                    }
                    style={style}
                    aria-current={active ? "page" : undefined}
                  >
                    {item.icon.trim() ? (
                      <LevelIcon icon={item.icon} className="size-4 text-base" svgClassName="[&>svg]:block" />
                    ) : null}
                    <span className="min-w-0 truncate">{item.name}</span>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}

        <DropdownMenuGroup>
          <DropdownMenuLabel>颜色模式与显示</DropdownMenuLabel>
          <div className="px-1 pb-1.5 pt-0.5">
            <ThemeMenuContent />
          </div>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />
        <DropdownMenuItem
          data-no-translate
          onClick={() => {
            void toggleChineseVariant()
          }}
        >
          <Languages aria-hidden="true" />
          <span>{chineseVariantLabel}</span>
        </DropdownMenuItem>

        {telegramContact?.enabled && telegramContact.url ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={
                <a
                  href={telegramContact.url}
                  target={telegramIsNativeScheme ? undefined : "_blank"}
                  rel={telegramIsNativeScheme ? undefined : "noreferrer noopener"}
                />
              }
            >
              <Send aria-hidden="true" />
              <span>{telegramLabel}</span>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
      {quickActions ? (
        <MobileHeaderQuickActions
          {...quickActions}
          hideTriggers
          navOpen={navOpen}
          onNavOpenChange={setNavOpen}
          searchOpen={searchOpen}
          onSearchOpenChange={setSearchOpen}
        />
      ) : null}
    </DropdownMenu>
  )
}
