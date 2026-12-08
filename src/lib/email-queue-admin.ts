import { createAdminLogEntry } from "@/db/admin-log-queries"
import { ensureAdminActorPermission } from "@/lib/admin-scope-permissions"
import { readDeadLetterSnapshot } from "@/lib/background-job-admin/queue-snapshot"
import {
  buildPagination,
  normalizeRequestedWorkerLogPage,
  serializeOptionalDateTime,
  stringifyJsonPreview,
  summarizeBackgroundJobPayload,
  summarizeExecutionLog,
  type PaginationInfo,
} from "@/lib/background-job-admin/format-helpers"
import { getBackgroundJobExecutionLogRecords, type BackgroundJobExecutionLogRecord } from "@/lib/background-job-log-store"
import {
  deleteBackgroundJobById,
  enqueueBackgroundJob,
  findBackgroundJobById,
  listBackgroundJobs,
  redactBackgroundJobPayload,
  type BackgroundJobEnvelope,
  type BackgroundJobPayloadMap,
} from "@/lib/background-jobs"
import { apiError } from "@/lib/api-route"
import { requireSiteAdminActor } from "@/lib/moderator-permissions"
import { hasRedisUrl } from "@/lib/redis"

const EMAIL_JOB_LABELS = {
  "email.register-verification": "注册验证码邮件",
  "email.reset-password-verification": "找回密码验证码",
  "email.password-change-verification": "修改密码验证码",
  "email.login-ip-change-alert": "登录安全提醒",
  "email.payment-gateway-order-success": "支付成功通知",
  "email.generic": "业务邮件",
  "email.smtp-test": "后台测试邮件",
  "notification.dispatch-email": "站内通知邮件",
} as const

type EmailQueueJobName = keyof typeof EMAIL_JOB_LABELS

export type EmailQueueJobStatus = "queued" | "delayed" | "dead-letter"
export type EmailQueueHistoryStatus = "sent" | "failed" | "retrying" | "started" | "other"

export interface EmailQueueJobItem {
  id: string
  jobName: string
  jobLabel: string
  status: EmailQueueJobStatus
  statusLabel: string
  recipient: string | null
  subject: string | null
  payloadSummary: string
  payloadPreview: string
  enqueuedAt: string
  availableAt: string | null
  failedAt: string | null
  attempt: number
  maxAttempts: number
  errorName: string | null
  errorMessage: string | null
  retryable: boolean
}

export interface EmailQueueHistoryItem {
  id: string
  jobId: string | null
  jobName: string | null
  jobLabel: string
  occurredAt: string
  status: EmailQueueHistoryStatus
  statusLabel: string
  eventLabel: string
  recipient: string | null
  subject: string | null
  payloadSummary: string | null
  metadataPreview: string | null
  errorName: string | null
  errorMessage: string | null
}

export interface EmailQueueAdminData {
  runtime: {
    transport: "redis" | "in-memory"
    transportLabel: string
    logWindow: string
  }
  summary: {
    queued: number
    delayed: number
    deadLetter: number
    sent24h: number
    failed24h: number
    retrying24h: number
    total24h: number
  }
  jobs: {
    items: EmailQueueJobItem[]
    pagination: PaginationInfo
  }
  history: {
    items: EmailQueueHistoryItem[]
    pagination: PaginationInfo
  }
}

const EMAIL_JOB_STATUSES = new Set(Object.keys(EMAIL_JOB_LABELS))

export function isEmailQueueJobName(name: string): name is EmailQueueJobName {
  return EMAIL_JOB_STATUSES.has(name)
}

function matchesEmailQueueJob(job: BackgroundJobEnvelope) {
  return isEmailQueueJobName(job.name)
}

function getJobLabel(name: string | null | undefined) {
  return name && isEmailQueueJobName(name) ? EMAIL_JOB_LABELS[name] : name || "未知邮件任务"
}

function readRecordString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function readPayloadString(payload: unknown, key: string) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null
  }

  return readRecordString((payload as Record<string, unknown>)[key])
}

function getJobRecipientAndSubject(payload: unknown) {
  return {
    recipient: readPayloadString(payload, "to"),
    subject: readPayloadString(payload, "subject"),
  }
}

function getJobStatus(
  job: BackgroundJobEnvelope,
  deadLetterIds: Set<string>,
  delayedIds: Set<string>,
): EmailQueueJobStatus {
  if (deadLetterIds.has(job.id)) {
    return "dead-letter"
  }

  if (delayedIds.has(job.id) || (job.availableAt && Date.parse(job.availableAt) > Date.now())) {
    return "delayed"
  }

  return "queued"
}

const JOB_STATUS_LABELS: Record<EmailQueueJobStatus, string> = {
  queued: "等待投递",
  delayed: "延迟排队",
  "dead-letter": "发送失败",
}

const HISTORY_STATUS_LABELS: Record<EmailQueueHistoryStatus, string> = {
  sent: "发送成功",
  failed: "发送失败",
  retrying: "等待重试",
  started: "执行中",
  other: "其他事件",
}

function getHistoryStatus(record: BackgroundJobExecutionLogRecord): EmailQueueHistoryStatus {
  switch (record.action) {
    case "success":
      return "sent"
    case "retry":
      return "retrying"
    case "run":
    case "dead-letter":
    case "decode":
      return "failed"
    case "start":
      return "started"
    default:
      return "other"
  }
}

function getLogJobName(record: BackgroundJobExecutionLogRecord) {
  const jobName = readRecordString(record.metadata?.jobName)
  return jobName && isEmailQueueJobName(jobName) ? jobName : null
}

function matchesKeyword(keyword: string, values: Array<string | null | undefined>) {
  if (!keyword) {
    return true
  }

  return values.some((value) => typeof value === "string" && value.toLowerCase().includes(keyword))
}

export async function getEmailQueueAdminData(options?: {
  keyword?: string
  status?: string
  jobsPage?: number
  historyPage?: number
}): Promise<EmailQueueAdminData> {
  await ensureAdminActorPermission(
    await requireSiteAdminActor(),
    "admin.apps.manage",
    "无权限管理邮件队列",
  )

  const keyword = (options?.keyword ?? "").trim().toLowerCase()
  const status = (options?.status ?? "ALL").trim().toUpperCase()
  const requestedJobsPage = normalizeRequestedWorkerLogPage(options?.jobsPage)
  const requestedHistoryPage = normalizeRequestedWorkerLogPage(options?.historyPage)

  const [snapshot, allEmailJobs, logRecords] = await Promise.all([
    readDeadLetterSnapshot({
      delayedPage: 1,
      delayedPageSize: 200,
      deadLetterPage: 1,
      deadLetterPageSize: 200,
    }),
    listBackgroundJobs({ match: matchesEmailQueueJob }),
    getBackgroundJobExecutionLogRecords({
      limit: 2_000,
      filter: (record) => Boolean(getLogJobName(record)),
    }),
  ])

  const deadLetterMap = new Map(snapshot.deadLetters
    .filter((record) => matchesEmailQueueJob(record.job))
    .map((record) => [record.job.id, record]))
  const delayedIds = new Set(snapshot.delayedJobs
    .filter((item) => matchesEmailQueueJob(item.job))
    .map((item) => item.job.id))
  const deadLetterIds = new Set(deadLetterMap.keys())

  const allJobItems = allEmailJobs
    .filter(matchesEmailQueueJob)
    .map((job) => {
      const redactedPayload = redactBackgroundJobPayload(job) as Record<string, unknown>
      const { recipient, subject } = getJobRecipientAndSubject(redactedPayload)
      const deadLetter = deadLetterMap.get(job.id)
      const jobStatus = getJobStatus(job, deadLetterIds, delayedIds)

      return {
        id: job.id,
        jobName: job.name,
        jobLabel: getJobLabel(job.name),
        status: jobStatus,
        statusLabel: JOB_STATUS_LABELS[jobStatus],
        recipient,
        subject,
        payloadSummary: summarizeBackgroundJobPayload(redactedPayload),
        payloadPreview: stringifyJsonPreview(redactedPayload),
        enqueuedAt: serializeOptionalDateTime(job.enqueuedAt) ?? job.enqueuedAt,
        availableAt: serializeOptionalDateTime(job.availableAt) ?? null,
        failedAt: deadLetter ? serializeOptionalDateTime(deadLetter.failedAt) ?? deadLetter.failedAt : null,
        attempt: job.attempt,
        maxAttempts: job.maxAttempts,
        errorName: deadLetter?.error.name ?? null,
        errorMessage: deadLetter?.error.message ?? null,
        retryable: deadLetter?.retryable ?? true,
      } satisfies EmailQueueJobItem
    })

  const historyItems = logRecords.map((record) => {
    const jobName = getLogJobName(record)
    const payload = record.metadata?.payload
    const { recipient, subject } = getJobRecipientAndSubject(payload)
    const historyStatus = getHistoryStatus(record)

    return {
      id: record.id,
      jobId: readRecordString(record.metadata?.jobId),
      jobName,
      jobLabel: getJobLabel(jobName),
      occurredAt: serializeOptionalDateTime(record.occurredAt) ?? record.occurredAt,
      status: historyStatus,
      statusLabel: HISTORY_STATUS_LABELS[historyStatus],
      eventLabel: summarizeExecutionLog(record),
      recipient,
      subject,
      payloadSummary: payload === undefined ? null : summarizeBackgroundJobPayload(payload),
      metadataPreview: stringifyJsonPreview({ ...(record.metadata ?? {}), ...(record.extra ?? {}) }),
      errorName: record.error?.name ?? null,
      errorMessage: record.error?.message ?? null,
    } satisfies EmailQueueHistoryItem
  })

  const jobStatusFilter = status === "QUEUED" || status === "DELAYED" || status === "DEAD-LETTER"
    ? status.toLowerCase()
    : null
  const historyStatusFilter = status === "SENT" || status === "FAILED" || status === "RETRYING" || status === "STARTED"
    ? status.toLowerCase()
    : null

  const filteredJobs = allJobItems
    .filter((item) => !jobStatusFilter || item.status === jobStatusFilter)
    .filter((item) => matchesKeyword(keyword, [
      item.id,
      item.jobName,
      item.jobLabel,
      item.recipient,
      item.subject,
      item.errorMessage,
      item.payloadSummary,
    ]))
    .sort((left, right) => right.enqueuedAt.localeCompare(left.enqueuedAt))

  const filteredHistory = historyItems
    .filter((item) => !historyStatusFilter || item.status === historyStatusFilter)
    .filter((item) => matchesKeyword(keyword, [
      item.id,
      item.jobId,
      item.jobName,
      item.jobLabel,
      item.recipient,
      item.subject,
      item.errorMessage,
      item.eventLabel,
    ]))
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))

  const jobPagination = buildPagination(filteredJobs.length, requestedJobsPage, 10)
  const historyPagination = buildPagination(filteredHistory.length, requestedHistoryPage, 10)
  const jobStart = (jobPagination.page - 1) * jobPagination.pageSize
  const historyStart = (historyPagination.page - 1) * historyPagination.pageSize

  return {
    runtime: {
      transport: hasRedisUrl() ? "redis" : "in-memory",
      transportLabel: hasRedisUrl() ? "Redis 队列" : "进程内内存队列",
      logWindow: "最近 24 小时（最多读取 2000 条执行日志）",
    },
    summary: {
      queued: allJobItems.filter((item) => item.status === "queued").length,
      delayed: allJobItems.filter((item) => item.status === "delayed").length,
      deadLetter: deadLetterMap.size,
      sent24h: historyItems.filter((item) => item.status === "sent").length,
      failed24h: historyItems.filter((item) => item.status === "failed").length,
      retrying24h: historyItems.filter((item) => item.status === "retrying").length,
      total24h: historyItems.length,
    },
    jobs: {
      items: filteredJobs.slice(jobStart, jobStart + jobPagination.pageSize),
      pagination: jobPagination,
    },
    history: {
      items: filteredHistory.slice(historyStart, historyStart + historyPagination.pageSize),
      pagination: historyPagination,
    },
  }
}

export async function retryEmailQueueJob(input: {
  jobId: string
  adminId: number
  ip?: string | null
}) {
  await ensureAdminActorPermission(
    await requireSiteAdminActor(),
    "admin.apps.manage",
    "无权限管理邮件队列",
  )

  const job = await findBackgroundJobById(input.jobId, { match: matchesEmailQueueJob })
  if (!job) {
    apiError(404, "邮件任务不存在或已被处理")
  }

  const retried = await enqueueBackgroundJob(
    job.name as EmailQueueJobName,
    job.payload as BackgroundJobPayloadMap[EmailQueueJobName],
    { maxAttempts: job.maxAttempts },
  )
  await deleteBackgroundJobById(input.jobId, { match: matchesEmailQueueJob })
  await createAdminLogEntry({
    adminId: input.adminId,
    action: "email-queue.retry",
    targetType: "BackgroundJob",
    targetId: input.jobId,
    detail: `重新入队邮件任务 ${getJobLabel(job.name)}（${job.name}），新任务 ${retried.job.id}`,
    ip: input.ip,
  })

  return { jobId: retried.job.id, originalJobId: input.jobId }
}

export async function cancelEmailQueueJob(input: {
  jobId: string
  adminId: number
  ip?: string | null
}) {
  await ensureAdminActorPermission(
    await requireSiteAdminActor(),
    "admin.apps.manage",
    "无权限管理邮件队列",
  )

  const result = await deleteBackgroundJobById(input.jobId, { match: matchesEmailQueueJob })
  if (!result.removed) {
    apiError(404, "邮件任务不存在或已被处理")
  }

  await createAdminLogEntry({
    adminId: input.adminId,
    action: "email-queue.cancel",
    targetType: "BackgroundJob",
    targetId: input.jobId,
    detail: `取消邮件队列任务，移除位置：${result.removedFrom.join("、")}`,
    ip: input.ip,
  })

  return { removedFrom: result.removedFrom }
}

export async function clearEmailDeadLetters(input: {
  adminId: number
  ip?: string | null
}) {
  await ensureAdminActorPermission(
    await requireSiteAdminActor(),
    "admin.apps.manage",
    "无权限管理邮件队列",
  )

  const snapshot = await readDeadLetterSnapshot({ deadLetterPage: 1, deadLetterPageSize: 200 })
  const jobIds = Array.from(new Set(snapshot.deadLetters
    .filter((record) => matchesEmailQueueJob(record.job))
    .map((record) => record.job.id)))

  let removed = 0
  for (const jobId of jobIds) {
    const result = await deleteBackgroundJobById(jobId, { match: matchesEmailQueueJob })
    if (result.removed) {
      removed += 1
    }
  }

  if (removed > 0) {
    await createAdminLogEntry({
      adminId: input.adminId,
      action: "email-queue.clear-dead-letters",
      targetType: "BackgroundJob",
      targetId: "email-dead-letters",
      detail: `批量清理失败邮件任务 ${removed} 个`,
      ip: input.ip,
    })
  }

  return { removed, scanned: jobIds.length }
}
