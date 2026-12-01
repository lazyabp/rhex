import { LeaderboardPageShell } from "@/components/leaderboards/leaderboard-page-shell"
import { getTranslations } from "next-intl/server"
import { getPointsLeaderboard, MAX_COMMUNITY_LEADERBOARD_LIMIT } from "@/lib/community-leaderboards"
import { formatCompactPointValue } from "@/lib/formatters"
import { getLeaderboardPageChromeData } from "@/lib/leaderboard-page-chrome"

export default async function PointsLeaderboardPage() {
  const chrome = await getLeaderboardPageChromeData()
  const t = await getTranslations("account")

  const leaderboard = await getPointsLeaderboard(chrome.currentUser
    ? {
        id: chrome.currentUser.id,
        username: chrome.currentUser.username,
        nickname: chrome.currentUser.nickname,
        avatarPath: chrome.currentUser.avatarPath,
        points: chrome.currentUser.points,
        status: chrome.currentUser.status,
      }
    : null, {
      limit: MAX_COMMUNITY_LEADERBOARD_LIMIT,
    })

  return (
    <LeaderboardPageShell
      eyebrow="Points Leaderboard"
      title={t("leaderboards.pointsTitle", { pointName: chrome.settings.pointName })}
      description={t("leaderboards.pointsDescription", { pointName: chrome.settings.pointName })}
      totalUsers={leaderboard.totalUsers}
      entries={leaderboard.entries}
      currentUserEntry={leaderboard.currentUserEntry}
      currentUserHint={chrome.currentUser ? t("leaderboards.pointsNotRanked", { pointName: chrome.settings.pointName }) : t("leaderboards.loginHint")}
      emptyText={t("leaderboards.pointsEmpty", { pointName: chrome.settings.pointName })}
      primaryHref="/settings?tab=points"
      primaryLabel={t("leaderboards.pointsDetail")}
      secondaryHref="/"
      secondaryLabel={t("leaderboards.home")}
      scoreColumnLabel={chrome.settings.pointName}
      tabs={[
        { href: "/leaderboards/points", label: t("leaderboards.pointsTab", { pointName: chrome.settings.pointName }), active: true },
        { href: "/leaderboards/check-in", label: t("leaderboards.checkInTab") },
      ]}
      chrome={chrome}
      renderMetric={() => (
        <>{t("leaderboards.currentBalance")}</>
      )}
      renderMetricValue={(entry) => `${formatCompactPointValue(entry.points)}`}
    />
  )
}
