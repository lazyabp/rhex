"use client"

import { useState } from "react"

import { SettingsSection } from "@/components/admin/admin-settings-fields"
import { Button } from "@/components/ui/button"
import type { TelegramPushAdminData } from "@/lib/telegram-push-admin"

interface ApiResponse {
  code: number
  message?: string
  data?: { jobId?: string }
}

function formatDate(value: string | null) {
  if (!value) return "-"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function statusClass(status: string) {
  if (status === "已推送") return "text-emerald-600"
  if (["失败", "同步未启用"].includes(status)) return "text-destructive"
  if (["等待重试", "重试中", "处理中"].includes(status)) return "text-amber-600"
  return "text-muted-foreground"
}

export function TelegramPushAdminPanel({ data }: { data: TelegramPushAdminData }) {
  const [busyPostId, setBusyPostId] = useState<string | null>(null)
  const [message, setMessage] = useState("")
  const [errorMessage, setErrorMessage] = useState("")

  async function retry(postId: string) {
    setBusyPostId(postId)
    setMessage("")
    setErrorMessage("")

    try {
      const response = await fetch("/api/admin/telegram-push/retry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ postId }),
      })
      const result = await response.json() as ApiResponse
      if (!response.ok || result.code !== 0) {
        throw new Error(result.message || "补推失败")
      }
      setMessage(result.message ?? "已加入 TG 补推队列")
      window.location.reload()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "补推失败")
      setBusyPostId(null)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsSection title="运行状态" description="TG 推送依赖后台 worker 消费队列；这里显示队列与 worker 的实时状态。">
        <div className="grid gap-3 text-sm md:grid-cols-3">
          <p>同步开关：<strong className={data.settings.enabled ? "text-emerald-600" : "text-destructive"}>{data.settings.enabled ? "已启用" : "未启用"}</strong></p>
          <p>目标 Chat ID：<strong>{data.settings.chatId || "未配置"}</strong></p>
          <p>Bot Token：<strong>{data.settings.botTokenConfigured ? "已配置" : "未配置"}</strong></p>
          <p>队列传输：<strong>{data.runtime.transport}</strong></p>
          <p>Web 消费任务：<strong>{data.runtime.webConsumesJobs ? "开启" : "关闭"}</strong></p>
          <p>在线 worker：<strong>{data.runtime.liveWorkerCount ?? "未知"}</strong></p>
          <p>待消费任务：<strong>{data.runtime.pendingCount ?? "未知"}</strong></p>
          <p>延迟任务：<strong>{data.runtime.delayedCount ?? "未知"}</strong></p>
          <p>TG 死信：<strong>{data.queue.deadLetters.length}</strong></p>
        </div>
        {!data.settings.enabled ? (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-700">
            当前总开关未启用，正常发帖不会触发 TG 推送。可在“站点设置 → TG Bot 推送”启用；下方“补推”会强制入队。
          </p>
        ) : null}
        {data.runtime.transport === "redis" && !data.runtime.webConsumesJobs && (data.runtime.liveWorkerCount ?? 0) === 0 ? (
          <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            没有检测到在线 worker。请启动 `pnpm run worker`，否则任务会留在队列中不会被推送。
          </p>
        ) : null}
      </SettingsSection>

      <SettingsSection title="最近公开帖子" description="展示最近 50 个公开帖子的 TG 推送状态。状态来自队列日志和死信记录。">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-4">帖子</th>
                <th className="py-2 pr-4">作者</th>
                <th className="py-2 pr-4">发布时间</th>
                <th className="py-2 pr-4">推送状态</th>
                <th className="py-2 pr-4">详情</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {data.posts.map((post) => (
                <tr key={post.id} className="border-b border-border/60 align-top">
                  <td className="py-3 pr-4">
                    <a className="font-medium hover:underline" href={`/posts/${post.slug}`} target="_blank" rel="noreferrer">{post.title}</a>
                  </td>
                  <td className="py-3 pr-4">{post.author}</td>
                  <td className="py-3 pr-4">{formatDate(post.createdAt)}</td>
                  <td className={`py-3 pr-4 font-medium ${statusClass(post.pushStatus)}`}>{post.pushStatus}</td>
                  <td className="py-3 pr-4 text-xs text-muted-foreground">{post.detail ?? "-"}</td>
                  <td className="py-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyPostId === post.id}
                      onClick={() => void retry(post.id)}
                    >
                      {busyPostId === post.id ? "处理中" : "补推"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.posts.length === 0 ? <p className="py-4 text-sm text-muted-foreground">暂无公开帖子。</p> : null}
        </div>
      </SettingsSection>

      <SettingsSection title="延迟与失败任务" description="下面只显示 TG 推送任务。">
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold">延迟队列</h3>
            {data.queue.delayed.map((job) => (
              <p key={job.id} className="border-b py-2 text-xs">
                帖子 {job.postId ?? "-"} · 第 {job.attempt}/{job.maxAttempts} 次 · 可执行 {formatDate(job.availableAt)}
              </p>
            ))}
            {data.queue.delayed.length === 0 ? <p className="text-sm text-muted-foreground">无延迟任务。</p> : null}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">死信</h3>
            {data.queue.deadLetters.map((job) => (
              <p key={job.id} className="border-b py-2 text-xs">
                帖子 {job.postId ?? "-"} · 第 {job.attempt} 次 · {job.error}
              </p>
            ))}
            {data.queue.deadLetters.length === 0 ? <p className="text-sm text-muted-foreground">无死信。</p> : null}
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="最近执行日志" description="只显示 TG 推送相关日志，最多 50 条。">
        <div className="space-y-2">
          {data.logs.map((log) => (
            <div key={log.id} className="rounded-lg border px-3 py-2 text-xs">
              <p>{formatDate(log.occurredAt)} · {log.summary} · 帖子 {log.postId ?? "-"}</p>
              {log.detail ? <p className={log.error ? "mt-1 text-destructive" : "mt-1 text-muted-foreground"}>{log.detail}</p> : null}
            </div>
          ))}
          {data.logs.length === 0 ? <p className="text-sm text-muted-foreground">暂无 TG 推送日志。</p> : null}
        </div>
      </SettingsSection>

      {message ? <p role="status" className="text-sm text-emerald-600">{message}</p> : null}
      {errorMessage ? <p role="alert" className="text-sm text-destructive">{errorMessage}</p> : null}
    </div>
  )
}
