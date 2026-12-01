"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"

import { PageNumberPagination } from "@/components/page-number-pagination"
import { Button } from "@/components/ui/rbutton"
import { showConfirm } from "@/components/ui/alert-dialog"
import { toast } from "@/components/ui/toast"
import { formatCompactNumber, formatNumber } from "@/lib/formatters"

type FavoriteCollectionManageData = {
  collections: Array<{
    id: string
    title: string
    description: string | null
    visibility: "PUBLIC" | "PRIVATE"
    allowOtherUsersToContribute: boolean
    requireContributionApproval: boolean
    postCount: number
    pendingSubmissionCount: number
    createdAt: string
    updatedAt: string
  }>
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
    hasPrevPage: boolean
    hasNextPage: boolean
    prevCursor: string | null
    nextCursor: string | null
  }
}

type Draft = {
  title: string
  description: string
  visibility: "PUBLIC" | "PRIVATE"
  allowOtherUsersToContribute: boolean
  requireContributionApproval: boolean
}

function createEmptyDraft(): Draft {
  return {
    title: "",
    description: "",
    visibility: "PRIVATE",
    allowOtherUsersToContribute: false,
    requireContributionApproval: false,
  }
}

function createDraftFromItem(item: FavoriteCollectionManageData["collections"][number]): Draft {
  return {
    title: item.title,
    description: item.description ?? "",
    visibility: item.visibility,
    allowOtherUsersToContribute: item.allowOtherUsersToContribute,
    requireContributionApproval: item.requireContributionApproval,
  }
}

async function submitCollectionAction(payload: Record<string, unknown>, fallbackMessage: string) {
  const response = await fetch("/api/favorite-collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.message ?? fallbackMessage)
  }

  return result
}

export function FavoriteCollectionManager({ initialData }: { initialData: FavoriteCollectionManageData | null }) {
  const t = useTranslations("member")
  const searchParams = useSearchParams()
  const [data, setData] = useState<FavoriteCollectionManageData>(initialData ?? {
    collections: [],
    pagination: {
      page: 1,
      pageSize: 8,
      total: 0,
      totalPages: 1,
      hasPrevPage: false,
      hasNextPage: false,
      prevCursor: null,
      nextCursor: null,
    },
  })
  const [draft, setDraft] = useState<Draft>(createEmptyDraft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState("")
  const [isPending, startTransition] = useTransition()

  function resetDraft() {
    setEditingId(null)
    setDraft(createEmptyDraft())
  }

  async function refreshData(page = data.pagination.page) {
    const response = await fetch(`/api/favorite-collections?view=owned&page=${page}`, {
      method: "GET",
      cache: "no-store",
    })
    const result = await response.json()
    if (!response.ok) {
      throw new Error(result.message ?? t("collections.loadFailed"))
    }

    const nextData = result.data as FavoriteCollectionManageData
    setData(nextData)
  }

  function buildCollectionPageHref(page: number) {
    const nextSearchParams = new URLSearchParams(searchParams.toString())
    nextSearchParams.set("tab", "post-management")
    nextSearchParams.set("postTab", "collections")
    nextSearchParams.set("collectionPage", String(page))
    nextSearchParams.delete("listAfter")
    nextSearchParams.delete("listBefore")
    const queryString = nextSearchParams.toString()

    return queryString ? `/settings?${queryString}` : "/settings?tab=post-management&postTab=collections"
  }

  function submitCreateOrUpdate() {
    setFeedback("")
    startTransition(async () => {
      try {
        const payload = {
          action: editingId ? "update" : "create",
          collectionId: editingId,
          collection: {
            title: draft.title,
            description: draft.description,
            visibility: draft.visibility,
            allowOtherUsersToContribute: draft.visibility === "PUBLIC" ? draft.allowOtherUsersToContribute : false,
            requireContributionApproval: draft.visibility === "PUBLIC" && draft.allowOtherUsersToContribute ? draft.requireContributionApproval : false,
          },
        }
        const result = await submitCollectionAction(payload, t("collections.actionFailed"))
        setFeedback(String(result.message ?? (editingId ? t("collections.saveSuccess") : t("collections.createSuccess"))))
        await refreshData()
        resetDraft()
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : t("collections.saveFailed"))
      }
    })
  }

  function startEditing(item: FavoriteCollectionManageData["collections"][number]) {
    setEditingId(item.id)
    setDraft(createDraftFromItem(item))
    setFeedback("")
  }

  async function deleteCollection(collectionId: string) {
    const confirmed = await showConfirm({
      title: t("collections.deleteTitle"),
      description: t("collections.deleteDescription"),
      confirmText: t("collections.delete"),
      cancelText: t("boardApplications.cancel"),
      variant: "danger",
    })

    if (!confirmed) {
      return
    }

    startTransition(async () => {
      try {
        const result = await submitCollectionAction({
          action: "delete",
          collectionId,
        }, t("collections.actionFailed"))
        toast.success(String(result.message ?? t("collections.deleteSuccess")), t("collections.actionSuccess"))
        await refreshData()
        if (editingId === collectionId) {
          resetDraft()
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("collections.saveFailed"), t("collections.actionFailed"))
      }
    })
  }

  if (!initialData) {
    return <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">{t("collections.loadFailed")}</div>
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold">{t("collections.title")}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t("collections.description")}</p>
          </div>
          <Link href="/collections" className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground">
            {t("collections.browse")}
          </Link>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="rounded-xl border border-border bg-secondary/10 p-4">
            <h4 className="text-sm font-semibold">{editingId ? t("collections.edit") : t("collections.create")}</h4>
            <div className="mt-4 space-y-3">
              <label className="block space-y-2 text-sm">
                <span className="font-medium">{t("collections.name")}</span>
                <input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden transition-colors focus:border-foreground/30" placeholder={t("collections.namePlaceholder")} />
              </label>
              <label className="block space-y-2 text-sm">
                <span className="font-medium">{t("collections.descriptionLabel")}</span>
                <textarea value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} className="min-h-[100px] w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-hidden transition-colors focus:border-foreground/30" placeholder={t("collections.descriptionPlaceholder")} />
              </label>
              <label className="block space-y-2 text-sm">
                <span className="font-medium">{t("collections.visibility")}</span>
                <select value={draft.visibility} onChange={(event) => setDraft((current) => ({ ...current, visibility: event.target.value === "PUBLIC" ? "PUBLIC" : "PRIVATE", allowOtherUsersToContribute: event.target.value === "PUBLIC" ? current.allowOtherUsersToContribute : false, requireContributionApproval: event.target.value === "PUBLIC" ? current.requireContributionApproval : false }))} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden transition-colors focus:border-foreground/30">
                  <option value="PRIVATE">{t("collections.private")}</option>
                  <option value="PUBLIC">{t("collections.public")}</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-3 rounded-[18px] border border-border bg-background px-4 py-3 text-sm">
                <span>{t("collections.allowContributions")}</span>
                <input type="checkbox" checked={draft.visibility === "PUBLIC" && draft.allowOtherUsersToContribute} disabled={draft.visibility !== "PUBLIC"} onChange={(event) => setDraft((current) => ({ ...current, allowOtherUsersToContribute: event.target.checked, requireContributionApproval: event.target.checked ? current.requireContributionApproval : false }))} />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-[18px] border border-border bg-background px-4 py-3 text-sm">
                <span>{t("collections.requireApproval")}</span>
                <input type="checkbox" checked={draft.visibility === "PUBLIC" && draft.allowOtherUsersToContribute && draft.requireContributionApproval} disabled={draft.visibility !== "PUBLIC" || !draft.allowOtherUsersToContribute} onChange={(event) => setDraft((current) => ({ ...current, requireContributionApproval: event.target.checked }))} />
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" disabled={isPending || !draft.title.trim()} onClick={submitCreateOrUpdate}>
                  {isPending ? t("collections.submitting") : editingId ? t("collections.save") : t("collections.createAction")}
                </Button>
                <Button type="button" variant="ghost" disabled={isPending} onClick={resetDraft}>
                  {editingId ? t("collections.cancelEdit") : t("collections.clear")}
                </Button>
              </div>
              {feedback ? <p className="text-xs text-muted-foreground">{feedback}</p> : null}
            </div>
          </div>

          <div className="space-y-3">
            {data.collections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-sm text-muted-foreground">{t("collections.empty")}</div>
            ) : data.collections.map((item) => (
              <div key={item.id} className="rounded-xl border border-border bg-card px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-medium">{item.title}</h4>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">{item.visibility === "PUBLIC" ? t("collections.public") : t("collections.private")}</span>
                      {item.allowOtherUsersToContribute ? <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">{item.requireContributionApproval ? t("collections.contributionReview") : t("collections.contributionOpen")}</span> : null}
                      {item.pendingSubmissionCount > 0 ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-700 tabular-nums">{t("collections.pending", { count: formatCompactNumber(item.pendingSubmissionCount) })}</span> : null}
                    </div>
                    {item.description ? <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{item.description}</p> : null}
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      <span title={t("collections.posts", { count: formatNumber(item.postCount) })}>{t("collections.posts", { count: formatCompactNumber(item.postCount) })}</span>
                      <span>{t("collections.updated", { date: new Date(item.updatedAt).toLocaleString() })}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/collections/${item.id}`} className="inline-flex h-9 items-center justify-center rounded-full border border-border bg-background px-3 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground">{t("collections.details")}</Link>
                    <Button type="button" variant="outline" className="h-9 px-3 text-xs" onClick={() => startEditing(item)}>{t("collections.editAction")}</Button>
                    <Button type="button" variant="ghost" className="h-9 px-3 text-xs text-red-600 hover:text-red-500" disabled={isPending} onClick={() => void deleteCollection(item.id)}>{t("collections.delete")}</Button>
                  </div>
                </div>
              </div>
            ))}

            {data.pagination.total > 0 ? (
              <PageNumberPagination
                page={data.pagination.page}
                totalPages={data.pagination.totalPages}
                hasPrevPage={data.pagination.hasPrevPage}
                hasNextPage={data.pagination.hasNextPage}
                buildHref={buildCollectionPageHref}
                labels={{ previous: t("posts.prevPage"), next: t("posts.nextPage"), navigation: t("posts.paginationNav") }}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

