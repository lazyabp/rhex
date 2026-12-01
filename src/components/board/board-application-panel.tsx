"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { useTranslations } from "next-intl"
import { CornerDownRight, Plus, ShieldCheck, Sparkles } from "lucide-react"

import { FormModal } from "@/components/ui/modal"
import { Button } from "@/components/ui/rbutton"
import { showConfirm } from "@/components/ui/alert-dialog"
import { toast } from "@/components/ui/toast"
import { buildLoginHrefWithRedirect } from "@/lib/auth-redirect"
import { formatCompactPointValue, formatDateTime } from "@/lib/formatters"

interface BoardApplicationPanelProps {
  pointName: string
  currentUser: {
    id: number
    username: string
    displayName: string
    status: "ACTIVE" | "MUTED" | "BANNED" | "INACTIVE"
  } | null
  zones: Array<{
    id: string
    name: string
    slug: string
  }>
  items: Array<{
    id: string
    name: string
    slug: string
    description: string
    icon: string
    reason: string
    status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"
    reviewNote: string
    reviewedAt: string | null
    createdAt: string
    zone: {
      id: string
      name: string
      slug: string
    }
    board: {
      id: string
      name: string
      slug: string
      treasuryPoints: number
      canWithdrawTreasury: boolean
    } | null
  }>
  pendingCount: number
}

const INITIAL_FORM = {
  zoneId: "",
  name: "",
  slug: "",
  icon: "💬",
  description: "",
  reason: "",
}

export function BoardApplicationPanel({ pointName, currentUser, zones, items, pendingCount }: BoardApplicationPanelProps) {
  const t = useTranslations("member")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [withdrawingBoardId, setWithdrawingBoardId] = useState<string | null>(null)
  const [form, setForm] = useState(() => ({
    ...INITIAL_FORM,
    zoneId: zones[0]?.id ?? "",
  }))

  const canApply = currentUser?.status === "ACTIVE"
  const canSubmit = useMemo(
    () => Boolean(canApply && form.zoneId.trim() && form.name.trim() && !submitting),
    [canApply, form.name, form.zoneId, submitting],
  )

  function closeDialog() {
    if (submitting) {
      return
    }

    setOpen(false)
  }

  function updateField<K extends keyof typeof INITIAL_FORM>(key: K, value: (typeof INITIAL_FORM)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleWithdrawTreasury(board: NonNullable<(typeof items)[number]["board"]>) {
    if (withdrawingBoardId) {
      return
    }

    const confirmed = await showConfirm({
      title: t("boardApplications.withdrawTitle"),
      description: t("boardApplications.withdrawDescription", { board: board.name, amount: formatCompactPointValue(board.treasuryPoints), pointName }),
      confirmText: t("boardApplications.confirmWithdraw"),
    })

    if (!confirmed) {
      return
    }

    setWithdrawingBoardId(board.id)

    try {
      const response = await fetch("/api/board-applications/treasury", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId: board.id }),
      })
      const result = await response.json().catch(() => null) as { message?: string } | null

      if (!response.ok) {
        toast.error(result?.message ?? t("boardApplications.withdrawFailed"), t("boardApplications.withdrawFailed"))
        return
      }

        toast.success(result?.message ?? t("boardApplications.withdrawSuccess", { pointName }), t("boardApplications.title"))
      router.refresh()
    } catch {
      toast.error(t("boardApplications.withdrawFailedRetry"), t("boardApplications.withdrawFailed"))
    } finally {
      setWithdrawingBoardId(null)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) {
      return
    }

    setSubmitting(true)

    try {
      const response = await fetch("/api/board-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const result = await response.json().catch(() => null) as { message?: string } | null

      if (!response.ok) {
        toast.error(result?.message ?? t("boardApplications.submitFailed"), t("boardApplications.submitFailed"))
        return
      }

      toast.success(result?.message ?? t("boardApplications.submitted"), t("boardApplications.title"))
      setForm({
        ...INITIAL_FORM,
        zoneId: zones[0]?.id ?? "",
      })
      setOpen(false)
      router.refresh()
    } catch {
      toast.error(t("boardApplications.submitFailedRetry"), t("boardApplications.submitFailed"))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
              <Sparkles className="h-4 w-4" />
              {t("boardApplications.title")}
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">{t("boardApplications.applyTitle")}</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">
              {t("boardApplications.description")}
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span className="rounded-full bg-secondary/70 px-3 py-1">{t("boardApplications.pendingCount", { count: pendingCount })}</span>
              <span className="rounded-full bg-secondary/70 px-3 py-1">{t("boardApplications.recentCount", { count: items.length })}</span>
            </div>
          </div>
          <div className="flex w-full flex-col gap-3 lg:w-auto lg:min-w-[220px]">
            {currentUser ? (
              <Button type="button" onClick={() => setOpen(true)} disabled={!canApply || zones.length === 0} className="rounded-full px-5">
                <Plus className="mr-2 h-4 w-4" />
                {t("boardApplications.applyTitle")}
              </Button>
            ) : (
              <Link href={buildLoginHrefWithRedirect("/settings?tab=board-applications")} className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                {t("boardApplications.loginToApply")}
              </Link>
            )}
            {!currentUser ? (
              <p className="text-xs leading-6 text-muted-foreground">{t("boardApplications.loginHint")}</p>
            ) : currentUser.status !== "ACTIVE" ? (
              <p className="text-xs leading-6 text-rose-600">{t("boardApplications.statusHint", { status: currentUser.status === "MUTED" ? t("boardApplications.muted") : currentUser.status === "BANNED" ? t("boardApplications.banned") : t("boardApplications.inactive") })}</p>
            ) : zones.length === 0 ? (
              <p className="text-xs leading-6 text-muted-foreground">{t("boardApplications.noZones")}</p>
            ) : (
              <p className="text-xs leading-6 text-muted-foreground">{t("boardApplications.accountHint", { username: currentUser.username })}{currentUser.displayName !== currentUser.username ? ` (${currentUser.displayName})` : ""}</p>
            )}
          </div>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-3">
          <InfoCard
            icon={<ShieldCheck className="h-4 w-4" />}
            title={t("boardApplications.reviewCreateTitle")}
            description={t("boardApplications.reviewCreateDescription")}
          />
          <InfoCard
            icon={<CornerDownRight className="h-4 w-4" />}
            title={t("boardApplications.moderatorTitle")}
            description={t("boardApplications.moderatorDescription")}
          />
          <InfoCard
            icon={<Sparkles className="h-4 w-4" />}
            title={t("boardApplications.duplicateTitle")}
            description={t("boardApplications.duplicateDescription")}
          />
        </div>

        <div className="mt-6 rounded-xl border border-border bg-background/70 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">{t("boardApplications.recordsTitle")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("boardApplications.recordsDescription")}</p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {items.map((item) => (
              <article key={item.id} className="rounded-xl border border-border bg-card px-4 py-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg">{item.icon}</span>
                      <span className="text-sm font-semibold">{item.name}</span>
                      <BoardApplicationStatusBadge status={item.status} />
                      <span className="text-xs text-muted-foreground">{item.zone.name}</span>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      /{item.slug} · {t("boardApplications.submittedAt", { date: formatDateTime(item.createdAt) })}
                    </p>
                    {item.description ? <p className="mt-2 text-sm text-muted-foreground">{item.description}</p> : null}
                    {item.reason ? <p className="mt-2 text-sm text-muted-foreground">{t("boardApplications.reason", { reason: item.reason })}</p> : null}
                    {item.reviewNote ? <p className="mt-2 text-sm text-muted-foreground">{t("boardApplications.reviewNote", { note: item.reviewNote })}</p> : null}
                    {item.board ? <p className="mt-2 text-sm text-muted-foreground">{t("boardApplications.treasury", { amount: formatCompactPointValue(item.board.treasuryPoints) })} {pointName}</p> : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {item.board ? (
                      <Link href={`/boards/${item.board.slug}`} className="inline-flex h-8 items-center justify-center rounded-full border border-border bg-card px-3 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground">
                        {t("boardApplications.enterBoard")}
                      </Link>
                    ) : null}
                    {item.board?.canWithdrawTreasury ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 rounded-full px-3 text-xs"
                        disabled={item.board.treasuryPoints <= 0 || withdrawingBoardId === item.board.id}
                        onClick={() => handleWithdrawTreasury(item.board!)}
                      >
                        {withdrawingBoardId === item.board.id ? t("boardApplications.withdrawing") : item.board.treasuryPoints > 0 ? t("boardApplications.withdrawTreasury") : t("boardApplications.emptyTreasury")}
                      </Button>
                    ) : null}
                    {item.status !== "PENDING" && item.reviewedAt ? (
                      <span className="text-xs text-muted-foreground">{t("boardApplications.processedAt", { date: formatDateTime(item.reviewedAt) })}</span>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                {t("boardApplications.noApplications")}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <FormModal
        open={open}
        onClose={closeDialog}
        closeDisabled={submitting}
        closeOnEscape={!submitting}
        size="lg"
        title={t("boardApplications.applyTitle")}
        description={t("boardApplications.modalDescription")}
        onSubmit={handleSubmit}
        formClassName="space-y-4"
        footer={({ formId }) => (
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={closeDialog} disabled={submitting} className="w-full sm:w-auto">
              {t("boardApplications.cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={!canSubmit} className="w-full sm:w-auto">
              {submitting ? t("boardApplications.submitting") : t("boardApplications.submit")}
            </Button>
          </div>
        )}
      >
        <Field label={t("boardApplications.zone")} hint={t("boardApplications.zoneHint")}>
          <select value={form.zoneId} onChange={(event) => updateField("zoneId", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden">
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>{zone.name}</option>
            ))}
          </select>
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label={t("boardApplications.name")} hint={t("boardApplications.nameHint")}>
            <input value={form.name} onChange={(event) => updateField("name", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("boardApplications.namePlaceholder")} maxLength={40} />
          </Field>
          <Field label={t("boardApplications.icon")} hint={t("boardApplications.iconHint")}>
            <input value={form.icon} onChange={(event) => updateField("icon", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("boardApplications.iconPlaceholder")} maxLength={20} />
          </Field>
        </div>

        <Field label="slug" hint={t("boardApplications.slugHint")}>
          <input value={form.slug} onChange={(event) => updateField("slug", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("boardApplications.slugPlaceholder")} maxLength={60} />
        </Field>

        <Field label={t("boardApplications.boardDescription")} hint={t("boardApplications.boardDescriptionHint")}>
          <textarea value={form.description} onChange={(event) => updateField("description", event.target.value)} className="min-h-[110px] w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-hidden" placeholder={t("boardApplications.boardDescriptionPlaceholder")} maxLength={3000} />
        </Field>

        <Field label={t("boardApplications.applicationReason")} hint={t("boardApplications.applicationReasonHint")}>
          <textarea value={form.reason} onChange={(event) => updateField("reason", event.target.value)} className="min-h-[120px] w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-hidden" placeholder={t("boardApplications.applicationReasonPlaceholder")} maxLength={2000} />
        </Field>
      </FormModal>
    </>
  )
}

function Field({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-2 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      <p className="text-xs leading-6 text-muted-foreground">{hint}</p>
      {children}
    </label>
  )
}

function InfoCard({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="rounded-xl border border-border bg-background/70 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
    </div>
  )
}

function BoardApplicationStatusBadge({ status }: { status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" }) {
  const t = useTranslations("member")
  const className = status === "APPROVED"
    ? "rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] text-emerald-700"
    : status === "REJECTED"
      ? "rounded-full bg-rose-100 px-2.5 py-1 text-[11px] text-rose-700"
      : status === "CANCELLED"
        ? "rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-700"
        : "rounded-full bg-amber-100 px-2.5 py-1 text-[11px] text-amber-700"

  const label = status === "APPROVED" ? t("boardApplications.approved")
    : status === "REJECTED" ? t("boardApplications.rejected")
      : status === "CANCELLED" ? t("boardApplications.cancelled")
        : t("boardApplications.awaitingReview")
  return <span className={className}>{label}</span>
}

