"use client"

import { useEffect, useMemo, useState, useTransition } from "react"

import { Button } from "@/components/ui/rbutton"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"
import { formatInteractivePageMessage, useInteractivePageMessages } from "@/i18n/interactive-pages"
import { useContentSafety } from "@/hooks/use-content-safety"
import { formatCompactPointValue } from "@/lib/formatters"
import { formatYinYangChallengeTime, type YinYangChallengeCard, type YinYangLobbyData, type YinYangLeaderboardUser } from "@/lib/yinyang-contract-shared"

type ApiResponse<T> = { code: number; message?: string; data?: T }
type ResultFxState = null | { type: "win" | "lose"; title: string; detail: string }
type EarnerTab = "today-profit" | "today-loss" | "total-profit" | "total-loss"
const RANDOM_CHALLENGE_CORRECT_OPTIONS = [
  "A", "B", "A", "A", "B", "B", "A", "B", "A", "A",
  "A", "B", "B", "A", "A", "B", "A", "B", "A", "A",
  "A", "A", "A", "B", "A", "B", "A", "A", "A", "A",
] as const

interface YinYangContractPageProps {
  initialData: YinYangLobbyData
  canPlay: boolean
}

export function YinYangContractPage({ initialData, canPlay }: YinYangContractPageProps) {
  const messages = useInteractivePageMessages().yinyang
  const [data, setData] = useState(initialData)
  const [question, setQuestion] = useState("")
  const [optionA, setOptionA] = useState("")
  const [optionB, setOptionB] = useState("")
  const [correctOption, setCorrectOption] = useState<"A" | "B">("A")
  const [stakePoints, setStakePoints] = useState(String(initialData.config.maxStakePoints))
  const [selectedChallenge, setSelectedChallenge] = useState<YinYangChallengeCard | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [winnerLeaderboardOpen, setWinnerLeaderboardOpen] = useState(false)
  const [earnerLeaderboardOpen, setEarnerLeaderboardOpen] = useState(false)
  const [resultFx, setResultFx] = useState<ResultFxState>(null)
  const [isPending, startTransition] = useTransition()

  const questionSafety = useContentSafety(question, { maxLength: 120 })
  const optionASafety = useContentSafety(optionA, { maxLength: 40 })
  const optionBSafety = useContentSafety(optionB, { maxLength: 40 })
  const createFormValid = questionSafety.valid && optionASafety.valid && optionBSafety.valid

  const myOpenChallengeIds = useMemo(() => new Set(data.recentChallenges.filter((item) => item.status === "OPEN").map((item) => item.id)), [data.recentChallenges])


  useEffect(() => {
    if (!resultFx) {
      return
    }
    const timer = window.setTimeout(() => setResultFx(null), 2600)
    return () => window.clearTimeout(timer)
  }, [resultFx])

  async function submit(action: "create" | "accept", payload: Record<string, unknown>) {
    if (!canPlay) {
      toast.error(messages.loginToPlay, messages.notLoggedIn)
      return
    }

    startTransition(async () => {
      const response = await fetch("/api/yinyang-contract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      })
      const result = await response.json() as ApiResponse<YinYangLobbyData>
      if (!response.ok || !result.data) {
        toast.error(result.message ?? messages.actionFailed, messages.appName)
        return
      }

      const previousPoints = data.summary.points
      const nextPoints = result.data.summary.points
      const pointsDelta = nextPoints - previousPoints

      setData(result.data)
      toast.success(result.message ?? messages.actionSucceeded, messages.appName)

      if (action === "accept") {
        setSelectedChallenge(null)
        if (pointsDelta > 0) {
          setResultFx({ type: "win", title: messages.challengeWon, detail: formatInteractivePageMessage(messages.winDetail, { amount: formatCompactPointValue(pointsDelta), pointName: result.data.summary.pointName }) })
        } else if (pointsDelta < 0) {
          setResultFx({ type: "lose", title: messages.challengeLost, detail: formatInteractivePageMessage(messages.lossDetail, { amount: formatCompactPointValue(Math.abs(pointsDelta)), pointName: result.data.summary.pointName }) })
        }
      }

      if (action === "create") {
        setQuestion("")
        setOptionA("")
        setOptionB("")
        setCorrectOption("A")
        setCreateModalOpen(false)
      }
    })
  }

  function handleCreate() {
    submit("create", {
      question,
      optionA,
      optionB,
      correctOption,
      stakePoints: Number(stakePoints || 0),
    })
  }

  function refreshLobby() {
    if (!canPlay) {
      toast.error(messages.loginToRefresh, messages.notLoggedIn)
      return
    }

    startTransition(async () => {
      const response = await fetch("/api/yinyang-contract", {
        method: "GET",
        cache: "no-store",
      })
      const result = await response.json() as ApiResponse<YinYangLobbyData>
      if (!response.ok || !result.data) {
        toast.error(result.message ?? messages.refreshFailed, messages.appName)
        return
      }
      setData(result.data)
      toast.success(messages.lobbyRefreshed, messages.appName)
    })
  }

  function rollRandomChallenge() {
    const presetIndex = Math.floor(Math.random() * messages.presets.length)
    const preset = messages.presets[presetIndex]
    if (!preset) return
    setQuestion(preset.question)
    setOptionA(preset.optionA)
    setOptionB(preset.optionB)
    setCorrectOption(RANDOM_CHALLENGE_CORRECT_OPTIONS[presetIndex] ?? "A")
    toast.success(messages.randomChallengeGenerated, messages.appName)
  }

  return (
    <div className="relative space-y-6">
      <ResultFxOverlay state={resultFx} onClose={() => setResultFx(null)} />
      <CreateChallengeModal
        open={createModalOpen}
        canPlay={canPlay}
        isPending={isPending}
        question={question}
        optionA={optionA}
        optionB={optionB}
        correctOption={correctOption}
        stakePoints={stakePoints}
        minStakePoints={data.config.minStakePoints}
        maxStakePoints={data.config.maxStakePoints}
        taxRateBps={data.config.taxRateBps}
        dailyCreateLimit={data.summary.dailyCreateLimit}
        dailyAcceptLimit={data.summary.dailyAcceptLimit}
        questionSafety={questionSafety}
        optionASafety={optionASafety}
        optionBSafety={optionBSafety}
        createFormValid={createFormValid}
        onClose={() => setCreateModalOpen(false)}

        onQuestionChange={setQuestion}
        onOptionAChange={setOptionA}
        onOptionBChange={setOptionB}
        onCorrectOptionChange={setCorrectOption}
        onStakePointsChange={setStakePoints}
        onRollRandom={rollRandomChallenge}
        onSubmit={handleCreate}
      />
      <ChallengeAcceptModal
        challenge={selectedChallenge}
        pointName={data.config.pointName}
        disabled={isPending || !canPlay}
        onClose={() => setSelectedChallenge(null)}
        onAccept={(selectedOption) => selectedChallenge ? submit("accept", { challengeId: selectedChallenge.id, selectedOption }) : undefined}
      />
      <RecentChallengesModal open={historyModalOpen} challenges={data.recentChallenges} currentUserId={data.summary.userId} onClose={() => setHistoryModalOpen(false)} />
      <WinnerLeaderboardModal open={winnerLeaderboardOpen} items={data.winnerLeaderboard} onClose={() => setWinnerLeaderboardOpen(false)} />
      <EarnerLeaderboardModal open={earnerLeaderboardOpen} items={data.earnerLeaderboard} onClose={() => setEarnerLeaderboardOpen(false)} />

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.35fr]">
        <div className="space-y-3">
          <Card className="rounded-xl">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="text-base">{messages.myOverview}</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">{messages.overviewDescription}</p>
              </div>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => setHistoryModalOpen(true)}>{messages.recentChallenges}</Button>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <StatCard label={messages.currentPoints} value={`${formatCompactPointValue(data.summary.points)} ${data.summary.pointName}`} />
                <StatCard label={messages.winsLosses} value={`${data.summary.winCount} / ${data.summary.loseCount}`} />
                <StatCard label={messages.todayProfit} value={formatCompactPointValue(data.summary.todayProfitPoints)} tone="green" />
                <StatCard label={messages.todayLoss} value={formatCompactPointValue(data.summary.todayLossPoints)} tone="red" />
                <StatCard label={messages.totalProfit} value={formatCompactPointValue(data.summary.totalProfitPoints)} tone="green" />
                <StatCard label={messages.totalLoss} value={formatCompactPointValue(data.summary.totalLossPoints)} tone="red" />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button type="button" variant="outline" className="rounded-full" onClick={() => setWinnerLeaderboardOpen(true)}>{messages.winnerLeaderboard}</Button>
                <Button type="button" variant="outline" className="rounded-full" onClick={() => setEarnerLeaderboardOpen(true)}>{messages.earnerLeaderboard}</Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-3">
          <Card className="rounded-xl">
            <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="text-base">{messages.openLobby}</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">{messages.lobbyDescription}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" className="rounded-full" disabled={isPending || !canPlay} onClick={refreshLobby}>{messages.refresh}</Button>
                <Button type="button" className="rounded-full" disabled={!canPlay} onClick={() => setCreateModalOpen(true)}>{messages.createChallenge}</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.openChallenges.length === 0 ? <EmptyState text={messages.noOpenChallenges} /> : data.openChallenges.map((challenge) => (
                <ChallengeListItem
                  key={challenge.id}
                  challenge={challenge}
                  pointName={data.config.pointName}
                  isMine={myOpenChallengeIds.has(challenge.id)}
                  onOpen={() => setSelectedChallenge(challenge)}
                />
              ))}
            </CardContent>
          </Card>
          <AnimatedCardTitle previousKing={data.kings.previousKing} currentKing={data.kings.currentKing} />
        </div>
      </div>
    </div>
  )
}

function ChallengeListItem({ challenge, pointName, isMine, onOpen }: {
  challenge: YinYangChallengeCard
  pointName: string
  isMine: boolean
  onOpen: () => void
}) {
  const messages = useInteractivePageMessages().yinyang

  return (
    <button type="button" onClick={onOpen} className="w-full rounded-xl border border-border bg-background p-4 text-left transition-colors hover:bg-accent/40">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-medium text-foreground">{challenge.question}</div>
          <div className="mt-1 text-xs text-muted-foreground">{formatInteractivePageMessage(messages.challengeCreator, { name: challenge.creatorName, time: formatYinYangChallengeTime(challenge.createdAt) })}</div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{formatInteractivePageMessage(messages.stake, { amount: formatCompactPointValue(challenge.stakePoints), pointName })}</div>
          <span className={`text-xs ${isMine ? "text-amber-600" : "text-muted-foreground"}`}>{isMine ? messages.yourChallenge : messages.acceptChallenge}</span>
        </div>
      </div>
    </button>
  )
}

function CreateChallengeModal({ open, canPlay, isPending, question, optionA, optionB, correctOption, stakePoints, minStakePoints, maxStakePoints, taxRateBps, dailyCreateLimit, dailyAcceptLimit, questionSafety, optionASafety, optionBSafety, createFormValid, onClose, onQuestionChange, onOptionAChange, onOptionBChange, onCorrectOptionChange, onStakePointsChange, onRollRandom, onSubmit }: {
  open: boolean
  canPlay: boolean
  isPending: boolean
  question: string
  optionA: string
  optionB: string
  correctOption: "A" | "B"
  stakePoints: string
  minStakePoints: number
  maxStakePoints: number
  taxRateBps: number
  dailyCreateLimit: number
  dailyAcceptLimit: number
  questionSafety: ReturnType<typeof useContentSafety>
  optionASafety: ReturnType<typeof useContentSafety>
  optionBSafety: ReturnType<typeof useContentSafety>
  createFormValid: boolean
  onClose: () => void
  onQuestionChange: (value: string) => void
  onOptionAChange: (value: string) => void
  onOptionBChange: (value: string) => void
  onCorrectOptionChange: (value: "A" | "B") => void
  onStakePointsChange: (value: string) => void
  onRollRandom: () => void
  onSubmit: () => void
}) {
  const messages = useInteractivePageMessages().yinyang

  if (!open) return null

  return (
    <ModalShell title={messages.createModalTitle} description={messages.createModalDescription} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <Field label={messages.question} action={<Button type="button" variant="outline" className="h-8 rounded-full px-3 text-xs" onClick={onRollRandom}>{messages.dice}</Button>} hint={<span className={`inline-flex text-xs ${questionSafety.overLimit ? "text-rose-500" : "text-muted-foreground"}`}>{questionSafety.length}/120</span>}>
          <textarea value={question} onChange={(event) => onQuestionChange(event.target.value)} className={`min-h-[110px] w-full rounded-[16px] border bg-background px-4 py-3 text-sm outline-hidden ${questionSafety.overLimit ? "border-rose-400 focus-visible:border-rose-500" : "border-border"}`} placeholder={messages.questionPlaceholder} />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={messages.answerA} hint={<span className={`inline-flex text-xs ${optionASafety.overLimit ? "text-rose-500" : "text-muted-foreground"}`}>{optionASafety.length}/40</span>}>
            <input value={optionA} onChange={(event) => onOptionAChange(event.target.value)} className={`h-11 w-full rounded-[16px] border bg-background px-4 text-sm outline-hidden ${optionASafety.overLimit ? "border-rose-400 focus-visible:border-rose-500" : "border-border"}`} placeholder={messages.answerAPlaceholder} />
          </Field>
          <Field label={messages.answerB} hint={<span className={`inline-flex text-xs ${optionBSafety.overLimit ? "text-rose-500" : "text-muted-foreground"}`}>{optionBSafety.length}/40</span>}>
            <input value={optionB} onChange={(event) => onOptionBChange(event.target.value)} className={`h-11 w-full rounded-[16px] border bg-background px-4 text-sm outline-hidden ${optionBSafety.overLimit ? "border-rose-400 focus-visible:border-rose-500" : "border-border"}`} placeholder={messages.answerBPlaceholder} />
          </Field>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label={messages.correctAnswer}>
            <select value={correctOption} onChange={(event) => onCorrectOptionChange(event.target.value === "B" ? "B" : "A")} className="h-11 w-full rounded-[16px] border border-border bg-background px-4 text-sm outline-hidden">
              <option value="A">{messages.answerAOption}</option>
              <option value="B">{messages.answerBOption}</option>
            </select>
          </Field>
          <Field label={formatInteractivePageMessage(messages.stakeRange, { min: minStakePoints, max: maxStakePoints })}>
            <input value={stakePoints} onChange={(event) => onStakePointsChange(event.target.value)} className="h-11 w-full rounded-[16px] border border-border bg-background px-4 text-sm outline-hidden" inputMode="numeric" />
          </Field>
        </div>
        <div className="rounded-[16px] bg-muted p-4 text-xs leading-6 text-muted-foreground">
          <p>{messages.escrowDescription}</p>
          <p>{formatInteractivePageMessage(messages.taxAndLimits, { rate: (taxRateBps / 100).toFixed(2), createLimit: dailyCreateLimit, acceptLimit: dailyAcceptLimit })}</p>
        </div>
        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="outline" className="rounded-full" onClick={onClose}>{messages.close}</Button>
          <Button type="button" className="rounded-full" disabled={isPending || !canPlay || !createFormValid} onClick={onSubmit}>{isPending ? messages.submitting : messages.confirmCreate}</Button>

        </div>
      </div>
    </ModalShell>
  )
}

function ChallengeAcceptModal({ challenge, pointName, disabled, onClose, onAccept }: {
  challenge: YinYangChallengeCard | null
  pointName: string
  disabled: boolean
  onClose: () => void
  onAccept: (selectedOption: "A" | "B") => void
}) {
  const messages = useInteractivePageMessages().yinyang

  if (!challenge) return null

  return (
    <ModalShell title={messages.acceptModalTitle} description={messages.acceptModalDescription} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div className="rounded-[16px] bg-muted p-4">
          <div className="font-medium text-foreground">{challenge.question}</div>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>{formatInteractivePageMessage(messages.challengeCreatorName, { name: challenge.creatorName })}</span>
            <span>{formatInteractivePageMessage(messages.challengeStake, { amount: `${formatCompactPointValue(challenge.stakePoints)} ${pointName}` })}</span>
            <span>{formatInteractivePageMessage(messages.reward, { amount: formatCompactPointValue(challenge.rewardPoints), pointName })}</span>
          </div>
        </div>
        <div className="grid gap-3">
          <Button type="button" variant="outline" disabled={disabled} className="h-auto justify-start rounded-[18px] px-4 py-4 text-left" onClick={() => onAccept("A")}>{formatInteractivePageMessage(messages.selectAnswerA, { option: challenge.optionA })}</Button>
          <Button type="button" variant="outline" disabled={disabled} className="h-auto justify-start rounded-[18px] px-4 py-4 text-left" onClick={() => onAccept("B")}>{formatInteractivePageMessage(messages.selectAnswerB, { option: challenge.optionB })}</Button>
        </div>
      </div>
    </ModalShell>
  )
}

function RecentChallengesModal({ open, challenges, onClose, currentUserId }: { open: boolean; challenges: YinYangChallengeCard[]; onClose: () => void; currentUserId: number | null }) {
  const messages = useInteractivePageMessages().yinyang

  if (!open) return null

  return (
    <ModalShell title={messages.recentChallenges} description={messages.recentDescription} onClose={onClose} size="lg">
      <div className="space-y-3 text-sm">
        {challenges.length === 0 ? <EmptyState text={messages.noChallenges} /> : challenges.map((challenge) => {
          const opponentName = currentUserId === challenge.creatorId
            ? (challenge.challengerName ?? messages.noOpponent)
            : currentUserId === challenge.challengerId
              ? challenge.creatorName
              : (challenge.challengerName ?? challenge.creatorName)

          return (
            <div key={challenge.id} className="rounded-xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{challenge.question}</div>
                <span className="text-xs text-muted-foreground">{formatYinYangChallengeTime(challenge.settledAt ?? challenge.createdAt)}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span>{formatInteractivePageMessage(messages.opponent, { name: opponentName })}</span>
                <span>{formatInteractivePageMessage(messages.status, { status: resolveStatusText(challenge.status, messages) })}</span>
                <span>{formatInteractivePageMessage(messages.challengeStake, { amount: formatCompactPointValue(challenge.stakePoints) })}</span>
                <span>{formatInteractivePageMessage(messages.challengeReward, { amount: formatCompactPointValue(challenge.rewardPoints) })}</span>
                {challenge.selectedOption ? <span>{formatInteractivePageMessage(messages.selectedAnswer, { option: challenge.selectedOption })}</span> : null}
                {challenge.correctOption ? <span>{formatInteractivePageMessage(messages.correctAnswerRecord, { option: challenge.correctOption })}</span> : null}
              </div>
            </div>
          )
        })}
      </div>
    </ModalShell>
  )
}

function WinnerLeaderboardModal({ open, items, onClose }: { open: boolean; items: YinYangLeaderboardUser[]; onClose: () => void }) {
  const messages = useInteractivePageMessages().yinyang

  if (!open) return null

  return (
    <ModalShell title={messages.winnerLeaderboard} description={messages.winnerDescription} onClose={onClose} size="lg">
      <LeaderboardList items={items} getMetric={(item) => formatInteractivePageMessage(messages.winMetric, { wins: item.winCount, losses: item.loseCount, rate: (item.winRate * 100).toFixed(1) })} />
    </ModalShell>
  )
}

function EarnerLeaderboardModal({ open, items, onClose }: { open: boolean; items: YinYangLeaderboardUser[]; onClose: () => void }) {
  if (!open) return null

  return <EarnerLeaderboardModalBody items={items} onClose={onClose} />
}

function EarnerLeaderboardModalBody({ items, onClose }: { items: YinYangLeaderboardUser[]; onClose: () => void }) {
  const messages = useInteractivePageMessages().yinyang
  const [activeTab, setActiveTab] = useState<EarnerTab>("today-profit")

  const tabConfig: Array<{ id: EarnerTab; label: string }> = [
    { id: "today-profit", label: messages.todayProfit },
    { id: "today-loss", label: messages.todayLoss },
    { id: "total-profit", label: messages.totalProfit },
    { id: "total-loss", label: messages.totalLoss },
  ]

  const sortedItems = [...items].sort((left, right) => {
    if (activeTab === "today-profit") return right.todayProfitPoints - left.todayProfitPoints || left.todayLossPoints - right.todayLossPoints
    if (activeTab === "today-loss") return right.todayLossPoints - left.todayLossPoints || right.loseCount - left.loseCount
    if (activeTab === "total-profit") return right.totalProfitPoints - left.totalProfitPoints || left.totalLossPoints - right.totalLossPoints
    return right.totalLossPoints - left.totalLossPoints || right.loseCount - left.loseCount
  })

  const metricText = (item: YinYangLeaderboardUser) => {
    if (activeTab === "today-profit") return formatInteractivePageMessage(messages.todayProfitMetric, { amount: formatCompactPointValue(item.todayProfitPoints) })
    if (activeTab === "today-loss") return formatInteractivePageMessage(messages.todayLossMetric, { amount: formatCompactPointValue(item.todayLossPoints) })
    if (activeTab === "total-profit") return formatInteractivePageMessage(messages.totalProfitMetric, { amount: formatCompactPointValue(item.totalProfitPoints) })
    return formatInteractivePageMessage(messages.totalLossMetric, { amount: formatCompactPointValue(item.totalLossPoints) })
  }

  return (
    <ModalShell title={messages.earnerLeaderboard} description={messages.earnerDescription} onClose={onClose} size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {tabConfig.map((tab) => (
            <Button key={tab.id} type="button" variant={activeTab === tab.id ? "default" : "outline"} className="rounded-full" onClick={() => setActiveTab(tab.id)}>{tab.label}</Button>
          ))}
        </div>
        <LeaderboardList items={sortedItems} getMetric={metricText} />
      </div>
    </ModalShell>
  )
}

function LeaderboardList({ items, getMetric }: { items: YinYangLeaderboardUser[]; getMetric: (item: YinYangLeaderboardUser) => string }) {
  const messages = useInteractivePageMessages().yinyang

  if (items.length === 0) {
    return <EmptyState text={messages.noLeaderboard} />
  }

  return (
    <div className="space-y-3 text-sm">
      {items.map((item, index) => {
        const isTopThree = index < 3
        const medal = index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : null
        return (
          <div
            key={`leaderboard-${item.userId}-${index}`}
            className={`flex items-center justify-between gap-3 rounded-[18px] px-4 py-3 ${
              isTopThree
                ? "border border-amber-200/70 bg-linear-to-r from-amber-50 via-background to-amber-50 shadow-[0_10px_30px_rgba(245,158,11,0.08)] dark:border-amber-400/28 dark:from-amber-500/16 dark:via-slate-950 dark:to-orange-400/12 dark:shadow-[0_18px_44px_rgba(245,158,11,0.16)]"
                : "border border-border/70 bg-muted/90 dark:bg-muted/75"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${
                  isTopThree
                    ? "bg-amber-100 text-amber-700 dark:bg-amber-400/18 dark:text-amber-50 dark:ring-1 dark:ring-amber-300/30"
                    : "bg-background text-muted-foreground dark:bg-background/80 dark:text-foreground/70"
                }`}
              >
                {medal ?? `#${index + 1}`}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className={`font-medium ${isTopThree ? "dark:text-amber-50" : ""}`}>{item.userName}</span>
                  {item.badge ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        isTopThree
                          ? "bg-amber-100 text-amber-700 dark:bg-amber-400/18 dark:text-amber-50 dark:ring-1 dark:ring-amber-300/25"
                          : "bg-background text-muted-foreground dark:bg-background/80 dark:text-foreground/70"
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </div>
                <div className={`mt-1 text-xs ${isTopThree ? "text-amber-800/80 dark:text-amber-100/80" : "text-muted-foreground"}`}>
                  {getMetric(item)}
                </div>
              </div>
            </div>
            {isTopThree ? (
              <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-amber-600 dark:text-amber-200">Top {index + 1}</div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function ModalShell({ title, description, children, onClose, size = "md" }: { title: string; description: string; children: React.ReactNode; onClose: () => void; size?: "md" | "lg" }) {
  const messages = useInteractivePageMessages().yinyang

  return (
    <div className="fixed inset-0 z-65 flex items-center justify-center bg-slate-950/55 px-4 backdrop-blur-sm">
      <div className={`w-full rounded-xl border border-border bg-background shadow-[0_30px_80px_rgba(15,23,42,0.24)] ${size === "lg" ? "max-w-3xl" : "max-w-xl"}`}>
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5">
          <div>
            <h3 className="text-lg font-semibold text-foreground">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
          <Button type="button" variant="ghost" className="rounded-full" onClick={onClose}>{messages.close}</Button>
        </div>
        <div className="max-h-[78vh] overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  )
}

function StatCard({ label, value, tone = "default" }: { label: string; value: string; tone?: "default" | "green" | "red" }) {
  const className = tone === "green" ? "text-emerald-600" : tone === "red" ? "text-rose-600" : "text-foreground"
  return (
    <div className="rounded-[16px] bg-muted p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-sm font-semibold ${className}`}>{value}</div>
    </div>
  )
}

function Field({ label, children, action, hint }: { label: string; children: React.ReactNode; action?: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <label className="space-y-2">
      <span className="flex items-center justify-between gap-3 text-sm font-medium text-foreground">
        <span>{label}</span>
        <span className="flex items-center gap-3">
          {hint}
          {action}
        </span>
      </span>
      {children}
    </label>
  )
}





function EmptyState({ text }: { text: string }) {
  return <div className="rounded-[16px] bg-muted p-4 text-sm text-muted-foreground">{text}</div>
}

function AnimatedCardTitle({ previousKing, currentKing }: { previousKing: string | null; currentKing: string | null }) {
  const messages = useInteractivePageMessages().yinyang

  return (
    <div className="relative overflow-hidden rounded-[18px] border border-amber-200/60 bg-linear-to-r from-slate-950 via-slate-900 to-slate-950 px-4 py-3 shadow-[0_16px_40px_rgba(15,23,42,0.18)]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(251,191,36,0.28),transparent_45%),radial-gradient(circle_at_bottom,rgba(96,165,250,0.22),transparent_40%)]" />
      <div className="absolute inset-y-0 left-[-20%] w-1/3 skew-x-[-20deg] animate-[pulse_2.4s_ease-in-out_infinite] bg-linear-to-r from-transparent via-white/10 to-transparent" />
      <div className="relative space-y-2 text-center">
        <div className="flex items-center justify-center gap-2 text-sm font-semibold tracking-[0.24em] text-amber-100">
          <span className="text-amber-300 animate-[pulse_1.8s_ease-in-out_infinite]">✦</span>
          <span className="bg-linear-to-r from-amber-200 via-white to-sky-200 bg-clip-text text-transparent">{messages.pageTitle}</span>
          <span className="text-sky-300 animate-[pulse_1.8s_ease-in-out_infinite]">✦</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-200/90">
          <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1">{formatInteractivePageMessage(messages.previousKing, { name: previousKing ?? messages.noKing })}</span>
          <span className="rounded-full border border-sky-300/30 bg-sky-300/10 px-3 py-1">{formatInteractivePageMessage(messages.currentKing, { name: currentKing ?? messages.noKing })}</span>
        </div>
      </div>
    </div>
  )
}

function ResultFxOverlay({ state, onClose }: { state: ResultFxState; onClose: () => void }) {
  if (!state) {
    return null
  }

  const isWin = state.type === "win"

  return (
    <div className="pointer-events-none fixed inset-0 z-70 flex items-center justify-center overflow-hidden">
      <div className={`absolute inset-0 ${isWin ? "bg-emerald-500/18" : "bg-slate-950/30"} backdrop-blur-[2px]`} />
      <div className="absolute inset-0 overflow-hidden">
        {isWin ? Array.from({ length: 18 }).map((_, index) => (
          <span
            key={`win-${index}`}
            className="absolute h-3 w-3 animate-[ping_1.8s_ease-in-out_infinite] rounded-full bg-amber-300/80 shadow-[0_0_18px_rgba(251,191,36,0.9)]"
            style={{ left: `${6 + (index * 5) % 88}%`, top: `${8 + (index * 11) % 78}%`, animationDelay: `${index * 80}ms` }}
          />
        )) : Array.from({ length: 12 }).map((_, index) => (
          <span
            key={`lose-${index}`}
            className="absolute h-10 w-10 animate-bounce rounded-full border border-sky-200/30 bg-sky-100/10"
            style={{ left: `${10 + (index * 7) % 80}%`, top: `${12 + (index * 9) % 70}%`, animationDuration: `${1.8 + (index % 3) * 0.15}s`, animationDelay: `${index * 90}ms` }}
          />
        ))}
      </div>
      <div className={`relative mx-4 w-full max-w-md rounded-xl border px-6 py-7 text-center shadow-[0_28px_80px_rgba(15,23,42,0.28)] ${isWin ? "border-emerald-200/70 bg-linear-to-br from-emerald-50 via-white to-amber-50" : "border-slate-300/70 bg-linear-to-br from-slate-50 via-white to-sky-50"}`}>
        <button type="button" className="pointer-events-auto absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background/80 text-sm text-muted-foreground" onClick={onClose}>×</button>
        <div className={`mx-auto flex h-24 w-24 items-center justify-center rounded-full text-5xl shadow-inner ${isWin ? "bg-emerald-100 text-emerald-600 animate-[pulse_1.1s_ease-in-out_infinite]" : "bg-sky-100 text-sky-500 animate-[bounce_1.6s_ease-in-out_infinite]"}`}>{isWin ? "✦" : "☾"}</div>
        <h3 className={`mt-5 text-2xl font-black tracking-tight ${isWin ? "text-emerald-700" : "text-slate-700"}`}>{state.title}</h3>
        <p className={`mt-2 text-sm ${isWin ? "text-emerald-700/80" : "text-slate-600"}`}>{state.detail}</p>
        <div className={`mx-auto mt-4 h-1.5 w-28 rounded-full ${isWin ? "bg-linear-to-r from-emerald-400 via-amber-300 to-emerald-500" : "bg-linear-to-r from-slate-300 via-sky-200 to-slate-400"}`} />
      </div>
    </div>
  )
}

function resolveStatusText(status: YinYangChallengeCard["status"], messages: ReturnType<typeof useInteractivePageMessages>["yinyang"]) {
  if (status === "OPEN") return messages.statusOpen
  if (status === "LOCKED") return messages.statusLocked
  if (status === "SETTLED") return messages.statusSettled
  return messages.statusCancelled
}
