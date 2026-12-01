import { LeaderboardPageShell } from "@/components/leaderboards/leaderboard-page-shell"
import { getTranslations } from "next-intl/server"
import { getCheckInLeaderboard, MAX_COMMUNITY_LEADERBOARD_LIMIT } from "@/lib/community-leaderboards"
import { formatCompactNumber, formatNumber } from "@/lib/formatters"
import { getLeaderboardPageChromeData } from "@/lib/leaderboard-page-chrome"

export default async function CheckInLeaderboardPage() {
  const chrome = await getLeaderboardPageChromeData()
  const t = await getTranslations("account")

  const leaderboard = await getCheckInLeaderboard(chrome.currentUser
    ? {
        id: chrome.currentUser.id,
        username: chrome.currentUser.username,
        nickname: chrome.currentUser.nickname,
        avatarPath: chrome.currentUser.avatarPath,
        status: chrome.currentUser.status,
      }
    : null, {
      limit: MAX_COMMUNITY_LEADERBOARD_LIMIT,
    })

  return (
    <LeaderboardPageShell
      eyebrow="Check-in Leaderboard"
      title={t("leaderboards.checkInTitle")}
      description={t("leaderboards.checkInDescription")}
      totalUsers={leaderboard.totalUsers}
      entries={leaderboard.entries}
      currentUserEntry={leaderboard.currentUserEntry}
      currentUserHint={chrome.currentUser ? t("leaderboards.checkInNotRanked") : t("leaderboards.loginHint")}
      emptyText={t("leaderboards.checkInEmpty")}
      primaryHref="/"
      primaryLabel={t("leaderboards.home")}
      secondaryHref="/settings?tab=level"
      secondaryLabel={t("leaderboards.levelProgress")}
      scoreColumnLabel={t("leaderboards.totalCheckIns")}
      tabs={[
        { href: "/leaderboards/points", label: t("leaderboards.pointsTab", { pointName: chrome.settings.pointName }) },
        { href: "/leaderboards/check-in", label: t("leaderboards.checkInTab"), active: true },
      ]}
      chrome={chrome}
      renderMetric={(entry) => (
        <span title={`连签 ${formatNumber(entry.currentCheckInStreak)} 天 · 最长 ${formatNumber(entry.maxCheckInStreak)} 天`}>
          {t("leaderboards.currentStreak", { current: formatCompactNumber(entry.currentCheckInStreak), maximum: formatCompactNumber(entry.maxCheckInStreak) })}
        </span>
      )}
      renderMetricValue={(entry) => t("leaderboards.days", { count: formatCompactNumber(entry.checkInDays) })}
      renderMeta={(entry) => <span title={t("leaderboards.longest", { count: formatNumber(entry.maxCheckInStreak) })}>{t("leaderboards.longest", { count: formatCompactNumber(entry.maxCheckInStreak) })}</span>}
    />
  )
}
