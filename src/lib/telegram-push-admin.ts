import "server-only"

import { prisma } from "@/db/client"
import { readDeadLetterSnapshot } from "@/lib/background-job-admin/queue-snapshot"
import {
  isBackgroundJobNonProductionNodeEnv,
  readBackgroundJobWebRuntimeMode,
} from "@/lib/background-job-config"
import { getBackgroundJobExecutionLogPage } from "@/lib/background-job-log-store"
import { findSiteSettingsRecordForUpdate } from "@/db/site-settings-write-queries"
import { hasRedisUrl } from "@/lib/redis"
import { resolveTelegramBotSensitiveConfig } from "@/lib/site-settings-sensitive-state"
import { resolveTelegramPostSyncSettings } from "@/lib/telegram-post-sync-settings"

export const TELEGRAM_SYNC_JOB_NAME = "telegram.sync-post"

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function resolveWebConsumesJobs() {
  const mode = readBackgroundJobWebRuntimeMode() || "auto"
  if (["1", "true", "on", "enabled", "hybrid"].includes(mode)) return true
  if (["0", "false", "off", "disabled", "worker-only"].includes(mode)) return false
  return isBackgroundJobNonProductionNodeEnv()
}

function readJobPostId(payload: unknown) {
  return isRecord(payload) && typeof payload.postId === "string" ? payload.postId : null
}

function extractPostId(metadata: Record<string, unknown> | null, targetId: string | null) {
  return readJobPostId(metadata?.payload) ?? targetId
}

function extractJobName(metadata: Record<string, unknown> | null) {
  const jobName = metadata?.jobName
  return typeof jobName === "string" ? jobName : null
}

function resolvePushStatus(action: string | null, level: "info" | "error", reason: string | null) {
  if (action === "dead-letter") return "失败"
  if (reason === "disabled") return "同步未启用"
  if (action === "success" || action === "sent") return "已推送"
  if (level === "error" || action === "retry") return "重试中"
  if (action === "idempotent-skip" || action === "skip") return "已跳过"
  if (action === "start") return "处理中"
  return "有记录"
}

export interface TelegramPushAdminData {
  settings: {
    enabled: boolean
    chatId: string
    botTokenConfigured: boolean
  }
  runtime: {
    transport: "redis" | "in-memory"
    webConsumesJobs: boolean
    redisEnabled: boolean
    streamLength: number | null
    pendingCount: number | null
    delayedCount: number | null
    liveWorkerCount: number | null
  }
  queue: {
    delayed: Array<{
      id: string
      postId: string | null
      attempt: number
      maxAttempts: number
      availableAt: string | null
    }>
    deadLetters: Array<{
      id: string
      postId: string | null
      failedAt: string
      attempt: number
      error: string
    }>
  }
  logs: Array<{
    id: string
    occurredAt: string
    action: string | null
    level: "info" | "error"
    postId: string | null
    reason: string | null
    summary: string
    detail: string | null
    error: string | null
  }>
  posts: Array<{
    id: string
    title: string
    slug: string
    author: string
    status: string
    createdAt: string
    pushStatus: string
    detail: string | null
  }>
}

export async function getTelegramPushAdminData(): Promise<TelegramPushAdminData> {
  const [record, snapshot, logPage, posts] = await Promise.all([
    findSiteSettingsRecordForUpdate(),
    readDeadLetterSnapshot({
      delayedPage: 1,
      delayedPageSize: 100,
      deadLetterPage: 1,
      deadLetterPageSize: 100,
    }),
    getBackgroundJobExecutionLogPage({ page: 1, pageSize: 100 }),
    prisma.post.findMany({
      where: { status: { in: ["NORMAL", "LOCKED"] } },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        createdAt: true,
        author: { select: { username: true, nickname: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ])

  const settings = resolveTelegramPostSyncSettings(record?.appStateJson)
  const botTokenConfigured = Boolean(resolveTelegramBotSensitiveConfig(record?.sensitiveStateJson).botToken)

  const telegramLogs = logPage.items
    .filter((item) => extractJobName(item.metadata) === TELEGRAM_SYNC_JOB_NAME)
    .map((item) => {
      const reason = isRecord(item.metadata) && typeof item.metadata.reason === "string"
        ? item.metadata.reason
        : null
      return {
        id: item.id,
        occurredAt: item.occurredAt,
        action: item.action,
        level: item.level,
        postId: extractPostId(item.metadata, item.targetId),
        reason,
        summary: reason ? `${item.action ?? item.level}: ${reason}` : (item.error?.message || item.action || item.level),
        detail: item.error?.message ?? reason,
        error: item.error?.message ?? null,
      }
    })

  const latestByPostId = new Map<string, (typeof telegramLogs)[number]>()
  for (const item of telegramLogs) {
    if (item.postId && !latestByPostId.has(item.postId)) {
      latestByPostId.set(item.postId, item)
    }
  }

  const delayedJobs = snapshot.delayedJobs
    .filter((item) => item.job.name === TELEGRAM_SYNC_JOB_NAME)
    .map((item) => ({
      id: item.job.id,
      postId: readJobPostId(item.job.payload),
      attempt: item.job.attempt,
      maxAttempts: item.job.maxAttempts,
      availableAt: item.job.availableAt ?? null,
    }))

  const deadLetters = snapshot.deadLetters
    .filter((item) => item.job.name === TELEGRAM_SYNC_JOB_NAME)
    .map((item) => ({
      id: item.job.id,
      postId: readJobPostId(item.job.payload),
      failedAt: item.failedAt,
      attempt: item.job.attempt,
      error: item.error.message,
    }))

  const delayedPostIds = new Set(delayedJobs.map((item) => item.postId).filter(Boolean) as string[])
  const failedPostIds = new Set(deadLetters.map((item) => item.postId).filter(Boolean) as string[])

  return {
    settings: {
      enabled: settings.enabled,
      chatId: settings.chatId,
      botTokenConfigured,
    },
    runtime: {
      transport: hasRedisUrl() ? "redis" : "in-memory",
      webConsumesJobs: resolveWebConsumesJobs(),
      redisEnabled: hasRedisUrl(),
      streamLength: snapshot.streamLength,
      pendingCount: snapshot.pendingCount,
      delayedCount: snapshot.delayedCount,
      liveWorkerCount: snapshot.liveWorkers.length,
    },
    queue: {
      delayed: delayedJobs,
      deadLetters,
    },
    logs: telegramLogs.slice(0, 50),
    posts: posts.map((post) => {
      const latest = latestByPostId.get(post.id)
      if (failedPostIds.has(post.id)) {
        return { ...post, author: post.author.nickname || post.author.username, createdAt: post.createdAt.toISOString(), pushStatus: "失败", detail: deadLetters.find((item) => item.postId === post.id)?.error ?? null }
      }
      if (delayedPostIds.has(post.id)) {
        return { ...post, author: post.author.nickname || post.author.username, createdAt: post.createdAt.toISOString(), pushStatus: "等待重试", detail: latest?.error ?? null }
      }
      if (latest) {
        return {
          ...post,
          author: post.author.nickname || post.author.username,
          createdAt: post.createdAt.toISOString(),
          pushStatus: resolvePushStatus(latest.action, latest.level, latest.reason),
          detail: latest.detail,
        }
      }
      return {
        ...post,
        author: post.author.nickname || post.author.username,
        createdAt: post.createdAt.toISOString(),
        pushStatus: settings.enabled ? "未入队" : "同步未启用",
        detail: settings.enabled ? null : "请先在 TG Bot 推送配置中启用同步",
      }
    }),
  }
}
