"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, type ReactNode } from "react"

import { PageNumberPagination } from "@/components/page-number-pagination"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/rbutton"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { adminPost } from "@/lib/admin-client"
import type { EmailQueueAdminData } from "@/lib/email-queue-admin"
import { formatDateTime, formatNumber } from "@/lib/formatters"

interface EmailQueueAdminPageProps {
  data: EmailQueueAdminData
  keyword: string
  status: string
  queryEntries: Array<[string, string]>
}

const STATUS_OPTIONS = [
  { value: "ALL", label: "全部状态" },
  { value: "QUEUED", label: "等待投递" },
  { value: "DELAYED", label: "延迟排队" },
  { value: "DEAD-LETTER", label: "发送失败" },
  { value: "SENT", label: "发送成功" },
  { value: "FAILED", label: "执行失败" },
  { value: "RETRYING", label: "等待重试" },
  { value: "STARTED", label: "执行中" },
]

function JobStatusBadge({ status, label }: { status: string; label: string }) {
  const tone = status === "sent" || status === "queued"
    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
    : status === "failed" || status === "dead-letter"
      ? "border-red-500/40 bg-red-500/10 text-red-700"
      : status === "delayed" || status === "retrying"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-700"
        : "border-border bg-secondary text-muted-foreground"

  return <Badge variant="outline" className={`rounded-full ${tone}`}>{label}</Badge>
}

function StatCard({ title, value, hint, tone = "default" }: {
  title: string
  value: string
  hint: string
  tone?: "default" | "danger" | "success" | "warning"
}) {
  const toneClass = tone === "danger"
    ? "text-red-600"
    : tone === "success"
      ? "text-emerald-600"
      : tone === "warning"
        ? "text-amber-600"
        : "text-foreground"

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{title}</p>
      <p className={`mt-2 text-2xl font-semibold ${toneClass}`}>{value}</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>
    </div>
  )
}

function DetailBlock({ children }: { children: ReactNode }) {
  return (
    <details className="mt-2 text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none">查看详细信息</summary>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-3 font-mono leading-5">{children}</pre>
    </details>
  )
}

function buildHref(paramKey: "jobsPage" | "historyPage", page: number, queryEntries: Array<[string, string]>) {
  const query = new URLSearchParams(queryEntries)
  if (page > 1) {
    query.set(paramKey, String(page))
  }

  const queryString = query.toString()
  return queryString ? `/admin/apps/email-queue?${queryString}` : "/admin/apps/email-queue"
}

export function EmailQueueAdminPage({ data, keyword, status, queryEntries }: EmailQueueAdminPageProps) {
  const router = useRouter()
  const [busyAction, setBusyAction] = useState<string | null>(null)

  async function runAction(action: "retry" | "cancel" | "clear-dead-letters", jobId?: string) {
    if (action === "cancel" && !window.confirm("确认取消该邮件任务？任务会从队列或死信列表中移除。")) {
      return
    }

    if (
      action === "clear-dead-letters"
      && !window.confirm(`确认清理当前列表中的 ${formatNumber(data.summary.deadLetter)} 个失败邮件任务？此操作不可撤销。`)
    ) {
      return
    }

    setBusyAction(`${action}:${jobId ?? "all"}`)

    try {
      const result = await adminPost<{ message?: string }>(
        "/api/admin/apps/email-queue",
        { action, jobId },
        {
          defaultSuccessMessage: "邮件队列操作成功",
          defaultErrorMessage: "邮件队列操作失败",
        },
      )
      toast.success(result.message ?? "邮件队列操作成功", "操作成功")
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "邮件队列操作失败", "操作失败")
    } finally {
      setBusyAction(null)
    }
  }

  const successRate = data.summary.total24h > 0
    ? `${Math.round(data.summary.sent24h / data.summary.total24h * 100)}%`
    : "N/A"

  return (
    <div className="space-y-6">
      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="等待投递" value={formatNumber(data.summary.queued)} hint="已进入队列，等待 worker 消费" />
        <StatCard title="延迟排队" value={formatNumber(data.summary.delayed)} hint="尚未到可执行时间" tone="warning" />
        <StatCard title="失败死信" value={formatNumber(data.summary.deadLetter)} hint="重试耗尽，需要人工介入" tone="danger" />
        <StatCard title="24 小时发送成功率" value={successRate} hint={`成功 ${formatNumber(data.summary.sent24h)} / 事件 ${formatNumber(data.summary.total24h)}`} tone="success" />
      </section>

      <Card>
        <CardHeader className="border-b">
          <CardTitle>筛选邮件队列</CardTitle>
          <CardDescription>
            当前队列模式：{data.runtime.transportLabel}。发送记录来自 {data.runtime.logWindow}；验证码与收件人按后台任务脱敏规则展示。
          </CardDescription>
        </CardHeader>
        <CardContent className="py-4">
          <form method="get" className="grid gap-3 md:grid-cols-[minmax(0,1fr)_200px_auto_auto] md:items-end">
            <label className="space-y-2">
              <span className="text-sm font-medium">关键词</span>
              <input
                name="keyword"
                defaultValue={keyword}
                placeholder="任务 ID / 任务名 / 收件人（脱敏后）"
                className="h-11 w-full rounded-xl border border-border bg-background px-4 text-sm outline-hidden"
              />
            </label>
            <label className="space-y-2">
              <span className="text-sm font-medium">状态</span>
              <select
                name="status"
                defaultValue={status}
                className="h-11 w-full rounded-xl border border-border bg-background px-4 text-sm outline-hidden"
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <Button type="submit" variant="outline">应用筛选</Button>
            <Link href="/admin/apps/email-queue" className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm transition-colors hover:bg-accent/40">重置</Link>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 border-b">
          <div>
            <CardTitle>队列中的邮件任务</CardTitle>
            <CardDescription>可在任务重入队前取消排队任务，或对失败死信执行重新投递。</CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={busyAction !== null || data.summary.deadLetter === 0}
            onClick={() => void runAction("clear-dead-letters")}
          >
            {busyAction === "clear-dead-letters:all" ? "清理中..." : "清理失败邮件"}
          </Button>
        </CardHeader>
        <CardContent className="px-0 py-0">
          {data.jobs.items.length === 0 ? (
            <div className="px-6 py-10 text-sm text-muted-foreground">当前筛选条件下没有邮件任务。</div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-[120px]">状态</TableHead>
                    <TableHead>任务</TableHead>
                    <TableHead className="w-[220px]">收件人 / 主题</TableHead>
                    <TableHead className="w-[100px]">尝试</TableHead>
                    <TableHead className="w-[180px]">时间</TableHead>
                    <TableHead className="w-[210px]">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.jobs.items.map((job) => (
                    <TableRow key={job.id}>
                      <TableCell className="align-top"><JobStatusBadge status={job.status} label={job.statusLabel} /></TableCell>
                      <TableCell className="align-top">
                        <p className="text-sm font-medium">{job.jobLabel}</p>
                        <p className="mt-1 break-all text-xs text-muted-foreground">{job.jobName}</p>
                        <p className="mt-1 text-xs text-muted-foreground">ID {job.id}</p>
                        <p className="mt-1 truncate text-xs text-muted-foreground">{job.payloadSummary}</p>
                        <DetailBlock>{job.payloadPreview}</DetailBlock>
                        {job.errorMessage ? <p className="mt-2 text-xs text-red-600">{job.errorName}: {job.errorMessage}</p> : null}
                      </TableCell>
                      <TableCell className="align-top text-xs">
                        <p className="break-all">{job.recipient ?? "—"}</p>
                        <p className="mt-1 text-muted-foreground">{job.subject ?? "无主题字段"}</p>
                      </TableCell>
                      <TableCell className="align-top text-xs text-muted-foreground">{job.attempt} / {job.maxAttempts}</TableCell>
                      <TableCell className="align-top text-xs text-muted-foreground">
                        <p>入队 {formatDateTime(job.enqueuedAt)}</p>
                        {job.availableAt ? <p className="mt-1">可用 {formatDateTime(job.availableAt)}</p> : null}
                        {job.failedAt ? <p className="mt-1">失败 {formatDateTime(job.failedAt)}</p> : null}
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyAction !== null}
                            onClick={() => void runAction("retry", job.id)}
                          >
                            {busyAction === `retry:${job.id}` ? "处理中..." : "重新入队"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyAction !== null}
                            onClick={() => void runAction("cancel", job.id)}
                          >
                            {busyAction === `cancel:${job.id}` ? "处理中..." : "取消任务"}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="px-6 py-4">
                <PageNumberPagination
                  page={data.jobs.pagination.page}
                  totalPages={data.jobs.pagination.totalPages}
                  hasPrevPage={data.jobs.pagination.hasPrevPage}
                  hasNextPage={data.jobs.pagination.hasNextPage}
                  buildHref={(page) => buildHref("jobsPage", page, queryEntries)}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b">
          <CardTitle>执行记录</CardTitle>
          <CardDescription>
            24 小时内成功 {formatNumber(data.summary.sent24h)} 次、失败 {formatNumber(data.summary.failed24h)} 次、安排重试 {formatNumber(data.summary.retrying24h)} 次。
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 py-0">
          {data.history.items.length === 0 ? (
            <div className="px-6 py-10 text-sm text-muted-foreground">当前筛选条件下没有执行记录。</div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-[120px]">结果</TableHead>
                    <TableHead>任务</TableHead>
                    <TableHead>事件</TableHead>
                    <TableHead className="w-[200px]">时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.history.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="align-top"><JobStatusBadge status={item.status} label={item.statusLabel} /></TableCell>
                      <TableCell className="align-top">
                        <p className="text-sm font-medium">{item.jobLabel}</p>
                        <p className="mt-1 break-all text-xs text-muted-foreground">{item.jobName}</p>
                        <p className="mt-1 text-xs text-muted-foreground">任务 ID {item.jobId ?? "—"}</p>
                        <p className="mt-1 text-xs text-muted-foreground">收件人 {item.recipient ?? "—"}</p>
                        <DetailBlock>{item.metadataPreview}</DetailBlock>
                      </TableCell>
                      <TableCell className="align-top">
                        <p className="text-sm">{item.eventLabel}</p>
                        {item.errorMessage ? <p className="mt-1 text-xs text-red-600">{item.errorName}: {item.errorMessage}</p> : null}
                        {item.subject ? <p className="mt-1 text-xs text-muted-foreground">主题 {item.subject}</p> : null}
                      </TableCell>
                      <TableCell className="align-top text-xs text-muted-foreground">{formatDateTime(item.occurredAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="px-6 py-4">
                <PageNumberPagination
                  page={data.history.pagination.page}
                  totalPages={data.history.pagination.totalPages}
                  hasPrevPage={data.history.pagination.hasPrevPage}
                  hasNextPage={data.history.pagination.hasNextPage}
                  buildHref={(page) => buildHref("historyPage", page, queryEntries)}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
