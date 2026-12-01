"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"
import { useTranslations } from "next-intl"

import { LevelIcon } from "@/components/level-icon"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/rbutton"
import { Tooltip } from "@/components/ui/tooltip"
import { formatCompactPointValue } from "@/lib/formatters"


interface BadgeCenterItem {
  id: string
  name: string
  code: string
  description?: string | null
  iconPath?: string | null
  iconText?: string | null
  color: string
  imageUrl?: string | null
  category?: string | null
  pointsCost: number
  grantedUserCount?: number
  rules: Array<{ id: string; ruleType: string; operator: string; value: string; extraValue?: string | null; sortOrder: number }>
  eligibility: {
    badgeId: string
    eligible: boolean
    alreadyGranted: boolean
    progressText: string
    failedRules: string[]
    pointsCost: number
    purchaseRequired: boolean
    canAffordPurchase: boolean
  }
  display: {
    isDisplayed: boolean
    displayOrder: number
    canDisplay: boolean
  }
}

interface BadgeCenterProps {
  badges: BadgeCenterItem[]
  isLoggedIn: boolean
  pointName?: string
}

const MAX_DISPLAYED_BADGES = 3

export function BadgeCenter({ badges, isLoggedIn, pointName }: BadgeCenterProps) {
  const t = useTranslations("member")
  const resolvedPointName = pointName ?? t("badgeCenter.defaultPointName")
  const router = useRouter()
  const [items, setItems] = useState(badges)
  const [activeCategory, setActiveCategory] = useState<string>("__all")
  const [feedback, setFeedback] = useState("")
  const [claimConfirmationBadge, setClaimConfirmationBadge] = useState<BadgeCenterItem | null>(null)
  const [isPending, startTransition] = useTransition()

  const categories = useMemo(() => {
    const values = Array.from(new Set(items.map((badge) => badge.category || t("badgeCenter.communityAchievement"))))
    return [t("badgeCenter.all"), ...values]
  }, [items, t])

  const displayedCount = useMemo(() => items.filter((item) => item.display.isDisplayed).length, [items])

  const filteredItems = useMemo(() => {
    if (activeCategory === "__all") {
      return items
    }

    return items.filter((badge) => (badge.category || t("badgeCenter.communityAchievement")) === activeCategory)
  }, [activeCategory, items, t])

  function handleClaim(badgeId: string) {
    setFeedback("")
    startTransition(async () => {
      const response = await fetch("/api/badges/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ badgeId }),
      })
      const result = await response.json()
      setFeedback(result.message ?? (response.ok ? t("badgeCenter.claimSuccess") : t("badgeCenter.claimFailed")))
      if (response.ok) {
        setItems((current) => current.map((item) => (item.id === badgeId ? {
          ...item,
          grantedUserCount: (item.grantedUserCount ?? 0) + 1,
          eligibility: {
            ...item.eligibility,
            alreadyGranted: true,
            eligible: true,
            progressText: t("badgeCenter.granted"),
          },
          display: {
            ...item.display,
            canDisplay: true,
          },
        } : item)))
        // A fetch does not invalidate the browser App Router cache. Refresh
        // after the local update so related surfaces see the same write.
        router.refresh()
      }
    })
  }

  function handleClaimClick(badge: BadgeCenterItem) {
    if (badge.eligibility.purchaseRequired && badge.eligibility.canAffordPurchase) {
      setClaimConfirmationBadge(badge)
      return
    }

    handleClaim(badge.id)
  }

  function handleConfirmClaim() {
    if (!claimConfirmationBadge) {
      return
    }

    const badgeId = claimConfirmationBadge.id
    setClaimConfirmationBadge(null)
    handleClaim(badgeId)
  }

  function handleToggleDisplay(badgeId: string) {
    setFeedback("")
    startTransition(async () => {
      const response = await fetch("/api/badges/display", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ badgeId }),
      })
      const result = await response.json()
      setFeedback(result.message ?? (response.ok ? t("profile.saveSuccess") : t("profile.saveFailed")))

      if (!response.ok) {
        return
      }

      const nextDisplayed = Boolean(result.data?.isDisplayed)
      const nextOrder = Number(result.data?.displayOrder ?? 0)

      setItems((current) => current.map((item) => {
        if (item.id !== badgeId) {
          return item
        }

        return {
          ...item,
          display: {
            ...item.display,
            isDisplayed: nextDisplayed,
            displayOrder: nextOrder,
          },
        }
      }))
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      <div className="rounded-[32px] border border-border bg-card p-6 shadow-soft">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-muted-foreground">{t("badgeCenter.eyebrow")}</p>
            <h1 className="mt-2 text-3xl font-semibold">{t("badgeCenter.title")}</h1>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{t("badgeCenter.description", { count: MAX_DISPLAYED_BADGES })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category === t("badgeCenter.all") ? "__all" : category)}
                className={activeCategory === category ? "rounded-full bg-foreground px-4 py-2 text-sm text-background" : "rounded-full border border-border bg-background px-4 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"}
              >
                {category}
              </button>
            ))}
          </div>
        </div>
        {isLoggedIn ? <p className="mt-4 text-xs text-muted-foreground">{t("badgeCenter.displayedCount", { current: displayedCount, maximum: MAX_DISPLAYED_BADGES })}</p> : null}
      </div>

      {!isLoggedIn ? <div className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">{t("badgeCenter.loginHint")}</div> : null}
      {feedback ? <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">{feedback}</div> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filteredItems.map((badge) => {
          const statusLabel = badge.eligibility.alreadyGranted ? t("badgeCenter.granted") : badge.eligibility.eligible ? t("badgeCenter.eligible") : t("badgeCenter.notAchieved")
          const claimButtonLabel = badge.eligibility.alreadyGranted
            ? t("badgeCenter.granted")
            : !badge.eligibility.eligible
              ? badge.eligibility.progressText
              : badge.eligibility.purchaseRequired
                ? badge.eligibility.canAffordPurchase
                  ? t("badgeCenter.payToClaim", { cost: formatCompactPointValue(badge.eligibility.pointsCost), pointName: resolvedPointName })
                  : t("badgeCenter.needPoints", { cost: formatCompactPointValue(badge.eligibility.pointsCost), pointName: resolvedPointName })
                : t("badgeCenter.claimNow")
          const claimButtonDisabled = !isLoggedIn || badge.eligibility.alreadyGranted || !badge.eligibility.eligible || isPending || (badge.eligibility.purchaseRequired && !badge.eligibility.canAffordPurchase)
          const displayButtonLabel = badge.display.isDisplayed ? t("badgeCenter.removeDisplay") : t("badgeCenter.wear")
          const displayButtonDisabled = !isLoggedIn || !badge.display.canDisplay || isPending || (!badge.display.isDisplayed && displayedCount >= MAX_DISPLAYED_BADGES)
          const displayButtonTooltip = badge.display.isDisplayed
            ? t("badgeCenter.displayedOrder", { order: badge.display.displayOrder || 1 })
            : t("badgeCenter.canDisplay", { maximum: MAX_DISPLAYED_BADGES })

          return (
            <div key={badge.id} className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-soft">
              <div className="p-4" style={{ background: `linear-gradient(135deg, ${badge.color}22 0%, transparent 100%)` }}>
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                  <Link href={`/badges/${badge.code}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div className="flex h-11 min-w-11 max-w-32 shrink-0 items-center justify-center rounded-[18px] px-2 text-2xl" style={{ color: badge.color, backgroundColor: `${badge.color}14` }}>
                      <LevelIcon icon={badge.iconText} color={badge.color} className="h-5.5 min-w-5.5 max-w-28 text-[22px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] leading-4 text-muted-foreground">{badge.category || t("badgeCenter.communityAchievement")}</p>
                      <h2 className="mt-0.5 break-words text-base font-semibold leading-5 [overflow-wrap:anywhere]">{badge.name}</h2>
                    </div>
                  </Link>
                  <span className={badge.eligibility.alreadyGranted ? "shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-700" : badge.eligibility.eligible ? "shrink-0 whitespace-nowrap rounded-full bg-orange-100 px-2 py-0.5 text-[11px] text-orange-700" : "shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600"}>{statusLabel}</span>
                </div>
                <p className="mt-3 line-clamp-3 text-[13px] leading-6 text-muted-foreground">{badge.description || t("badgeCenter.defaultDescription")}</p>
              </div>

              <div className="flex flex-1 items-center p-4 pt-3">
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {badge.display.canDisplay ? (
                      <Tooltip content={displayButtonTooltip}>
                        <Button type="button" variant={badge.display.isDisplayed ? "secondary" : "outline"} disabled={displayButtonDisabled} onClick={() => handleToggleDisplay(badge.id)} className="h-7 rounded-full px-3 text-xs">
                          {displayButtonLabel}
                        </Button>
                      </Tooltip>
                    ) : null}
                    <Button type="button" disabled={claimButtonDisabled} onClick={() => handleClaimClick(badge)} className="h-7 rounded-full px-4 text-xs">
                      {claimButtonLabel}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <AlertDialog
        open={Boolean(claimConfirmationBadge)}
        onOpenChange={(open) => {
          if (!open) {
            setClaimConfirmationBadge(null)
          }
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("badgeCenter.confirmPaidTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="leading-6">
              {t("badgeCenter.confirmPaidDescription", { cost: formatCompactPointValue(claimConfirmationBadge?.eligibility.pointsCost ?? 0), pointName: resolvedPointName, badgeName: claimConfirmationBadge?.name ?? t("badgeCenter.title") })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-w-24">{t("badgeCenter.cancel")}</AlertDialogCancel>
            <AlertDialogAction className="min-w-24" disabled={isPending} onClick={handleConfirmClaim}>
              {t("badgeCenter.confirmPayment")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
