import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowRight, CheckCircle2, Crown, Flame, Heart, MessageSquareText, Sparkles } from "lucide-react"

import { LevelBadge } from "@/components/level-badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildSettingsHref } from "@/app/settings/settings-page-loader"
import { formatCompactNumber, formatNumber } from "@/lib/formatters"
import type { SettingsPageData } from "@/app/settings/settings-page-loader"
import { getTranslations } from "next-intl/server"

export async function LevelSettingsSection({ data }: { data: SettingsPageData }) {
  const t = await getTranslations("member")
  const { levelView, route, settings } = data

  if (!levelView) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">{t("level.loadFailed")}</CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden border-none bg-[linear-gradient(135deg,rgba(37,99,235,0.10),rgba(124,58,237,0.10),rgba(249,115,22,0.08))] shadow-soft">
        <CardContent className="p-6 md:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/60 bg-white/70 px-3 py-1 text-[11px] font-medium text-slate-700 backdrop-blur-sm dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                <Sparkles className="h-3.5 w-3.5" />
                {t("level.badge")}
              </div>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight">{t("level.current", { level: levelView.currentLevel.level })}</h2>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{t("level.description")}</p>
            </div>

            <div className="rounded-xl border border-white/60 bg-white/75 p-5 shadow-xs backdrop-blur-sm dark:border-white/10 dark:bg-white/5">
              <LevelBadge
                level={levelView.currentLevel.level}
                name={levelView.currentLevel.name}
                color={levelView.currentLevel.color}
                icon={levelView.currentLevel.icon}
                size="large"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title={t("level.postCount")} value={levelView.snapshot.postCount} hint={t("level.postHint")} icon={<Flame className="h-4 w-4" />} />
        <StatCard title={t("level.replyCount")} value={levelView.snapshot.commentCount} hint={t("level.replyHint")} icon={<MessageSquareText className="h-4 w-4" />} />
        <StatCard title={t("level.likedCount")} value={levelView.snapshot.likeReceivedCount} hint={t("level.likedHint")} icon={<Heart className="h-4 w-4" />} />
        <StatCard title={t("level.checkInCount")} value={levelView.snapshot.checkInDays} hint={t("level.checkInHint")} icon={<CheckCircle2 className="h-4 w-4" />} />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <StatCard
          title={t("level.currentStreak")}
          value={levelView.snapshot.currentCheckInStreak}
          hint={levelView.streakSettings.makeUpCountsTowardStreak ? t("level.makeUpIncluded") : t("level.makeUpExcluded")}
          icon={<Sparkles className="h-4 w-4" />}
        />
        <StatCard title={t("level.maxStreak")} value={levelView.snapshot.maxCheckInStreak} hint={t("level.maxStreakHint")} icon={<Crown className="h-4 w-4" />} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{levelView.nextLevel ? t("level.upgradeTitle", { level: levelView.nextLevel.level, name: levelView.nextLevel.name }) : t("level.highestTitle")}</CardTitle>
        </CardHeader>

        <CardContent className="space-y-5">
          {levelView.nextLevel ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <LevelBadge
                  level={levelView.nextLevel.level}
                  name={levelView.nextLevel.name}
                  color={levelView.nextLevel.color}
                  icon={levelView.nextLevel.icon}
                />
                <span className="text-sm text-muted-foreground">{t("level.upgradeHint")}</span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <ProgressItem title={t("level.checkInDays")} current={levelView.completion?.checkInDays.current ?? 0} required={levelView.completion?.checkInDays.required ?? 0} remaining={levelView.completion?.checkInDays.remaining ?? 0} completed={Boolean(levelView.completion?.checkInDays.completed)} />
                <ProgressItem title={t("level.postAmount")} current={levelView.completion?.postCount.current ?? 0} required={levelView.completion?.postCount.required ?? 0} remaining={levelView.completion?.postCount.remaining ?? 0} completed={Boolean(levelView.completion?.postCount.completed)} />
                <ProgressItem title={t("level.replyAmount")} current={levelView.completion?.commentCount.current ?? 0} required={levelView.completion?.commentCount.required ?? 0} remaining={levelView.completion?.commentCount.remaining ?? 0} completed={Boolean(levelView.completion?.commentCount.completed)} />
                <ProgressItem title={t("level.likedAmount")} current={levelView.completion?.likeReceivedCount.current ?? 0} required={levelView.completion?.likeReceivedCount.required ?? 0} remaining={levelView.completion?.likeReceivedCount.remaining ?? 0} completed={Boolean(levelView.completion?.likeReceivedCount.completed)} />
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <Crown className="mx-auto h-8 w-8 text-amber-500" />
              <p className="mt-3 text-base font-semibold">{t("level.highest")}</p>
              <p className="mt-2 text-sm text-muted-foreground">{t("level.highestHint")}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("level.quickLinks")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          <QuickLink href="/write" title={t("level.goPost")} description={t("level.goPostHint")} />
          <QuickLink href={buildSettingsHref(route, { tab: "points" })} title={t("level.pointDetail", { pointName: settings.pointName })} description={t("level.pointDetailHint", { pointName: settings.pointName })} />
          <QuickLink href={buildSettingsHref(route, { tab: "badges" })} title={t("level.badges")} description={t("level.badgesHint")} />
        </CardContent>
      </Card>
    </div>
  )
}

function QuickLink({ href, title, description }: { href: string; title: string; description: string }) {
  return (
    <Link href={href} className="rounded-xl border border-border bg-card px-5 py-4 transition-colors hover:bg-accent/40">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium">{title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <ArrowRight className="h-4 w-4 text-muted-foreground" />
      </div>
    </Link>
  )
}

function StatCard({ title, value, hint, icon }: { title: string; value: number; hint: string; icon: ReactNode }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums" title={formatNumber(value)}>{formatCompactNumber(value)}</p>
            <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">{icon}</div>
        </div>
      </CardContent>
    </Card>
  )
}

async function ProgressItem({ title, current, required, remaining, completed }: { title: string; current: number; required: number; remaining: number; completed: boolean }) {
  const t = await getTranslations("member")
  const progress = required > 0 ? Math.min(100, Math.round((current / required) * 100)) : 100

  return (
    <div className="rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-medium">{title}</p>
        <span className={completed ? "rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700" : "rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground"}>
          {completed ? t("level.completed") : t("level.remaining", { count: formatCompactNumber(remaining) })}
        </span>
      </div>
      <div className="mt-4 h-2 rounded-full bg-secondary">
        <div className="h-2 rounded-full bg-foreground transition-all" style={{ width: `${progress}%` }} />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        <span title={`${formatNumber(current)} / ${formatNumber(required)}`}>{formatCompactNumber(current)} / {formatCompactNumber(required)}</span>
      </p>
    </div>
  )
}
