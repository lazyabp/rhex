import "server-only"

import { findSiteSettingsRecordForUpdate } from "@/db/site-settings-write-queries"
import { prisma } from "@/db/client"
import { getServerCollectorProxyConfig } from "@/lib/collector-proxy-config"
import { logInfo } from "@/lib/logger"
import {
  BackgroundJobPermanentError,
  enqueueBackgroundJob,
  registerBackgroundJobHandler,
} from "@/lib/background-jobs"
import { getCanonicalPostPath } from "@/lib/post-links"
import { getPublicPostContentText } from "@/lib/post-content"
import { resolvePostCoverImage } from "@/lib/post-cover"
import { safeOutboundFetch } from "@/lib/safe-outbound-http"
import { resolveTelegramBotSensitiveConfig } from "@/lib/site-settings-sensitive-state"
import { getConfiguredSiteOrigin } from "@/lib/site-origin-config"
import {
  buildTelegramPostMessage,
  truncateTelegramText,
} from "@/lib/telegram-post-sync-message"
import {
  isTelegramPostSyncSourceAllowed,
  matchesTelegramPostSyncKeywords,
  resolveTelegramPostSyncSettings,
  type TelegramPostSyncSource,
} from "@/lib/telegram-post-sync-settings"

const TELEGRAM_SYNC_JOB_NAME = "telegram.sync-post"
const TELEGRAM_API_ORIGIN = "https://api.telegram.org"
const TELEGRAM_MESSAGE_LIMIT = 4096
const TELEGRAM_REQUEST_TIMEOUT_MS = 20_000
const TELEGRAM_PROXY_BATCH_SIZE = 5
const MIN_REQUEST_INTERVAL_MS = 1_100
const TOKEN_PATTERN = /^\d{5,}:[A-Za-z0-9_-]{20,}$/

type TelegramFetchInit = Omit<RequestInit, "redirect"> & {
  redirect?: "manual"
  proxy?: string | URL
}

const telegramRequestChains = new Map<string, Promise<unknown>>()
const lastTelegramRequestAt = new Map<string, number>()
let telegramProxyCursor = 0

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function sanitizeTelegramError(message: string, token: string) {
  return message.split(token).join("[redacted]").slice(0, 500)
}

function logTelegramSync(
  postId: string,
  action: string,
  metadata: Record<string, unknown> = {},
) {
  logInfo({
    scope: "background-job",
    action,
    targetId: postId,
    metadata: { jobName: TELEGRAM_SYNC_JOB_NAME, source: "telegram-sync", ...metadata },
  })
}

function validateBotToken(token: string | null | undefined) {
  if (!token || !TOKEN_PATTERN.test(token.trim())) {
    throw new BackgroundJobPermanentError("TG Bot Token 未配置或格式不正确")
  }
  return token.trim()
}

function getTelegramApiUrl(token: string, method: string) {
  return `${TELEGRAM_API_ORIGIN}/bot${token}/${method}`
}

async function drainResponse(response: Response) {
  try {
    await response.body?.cancel()
  } catch {
    // Ignore response cleanup errors; the next proxy attempt can continue.
  }
}

async function requestTelegramApi(
  url: string,
  init: TelegramFetchInit,
  proxies: string[],
  timeoutMs: number,
) {
  if (proxies.length === 0) {
    return safeOutboundFetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    })
  }

  const start = telegramProxyCursor % proxies.length
  const ordered = [...proxies.slice(start), ...proxies.slice(0, start)]
  telegramProxyCursor = (start + 1) % proxies.length

  let lastError: unknown = null

  for (let offset = 0; offset < ordered.length; offset += TELEGRAM_PROXY_BATCH_SIZE) {
    const batch = ordered.slice(offset, offset + TELEGRAM_PROXY_BATCH_SIZE)
    let settled = false

    const attempts = batch.map(async (proxy) => {
      const response = await safeOutboundFetch(url, {
        ...init,
        proxy,
        signal: AbortSignal.timeout(timeoutMs),
      })

      if (response.status >= 500) {
        await drainResponse(response)
        throw new Error("TG 代理返回服务端错误")
      }

      if (settled) {
        await drainResponse(response)
        throw new Error("TG 代理响应未采用")
      }

      settled = true
      return response
    })

    try {
      return await Promise.any(attempts)
    } catch (error) {
      lastError = error
    }
  }

  void lastError
  throw new Error("TG 接口网络请求失败，请检查出网代理配置")
}

async function callTelegramApi(
  token: string,
  method: "getMe" | "sendMessage" | "sendPhoto",
  body: Record<string, unknown>,
  chatKey: string,
) {
  return withTelegramRateLimit(chatKey, async () => {
    const proxyConfig = await getServerCollectorProxyConfig()
    const proxies = proxyConfig.enabled ? proxyConfig.urls : []
    const timeoutMs = Math.min(TELEGRAM_REQUEST_TIMEOUT_MS, proxyConfig.timeoutMs)
    const url = getTelegramApiUrl(token, method)
    const requestInit: TelegramFetchInit = {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await requestTelegramApi(url, requestInit, proxies, timeoutMs)

      const payload = await response.json().catch(() => null) as {
        ok?: boolean
        result?: { message_id?: number }
        description?: string
        parameters?: { retry_after?: number }
      } | null

      if (response.ok && payload?.ok) {
        return payload
      }

      const description = sanitizeTelegramError(
        payload?.description || `Telegram API 返回 ${response.status}`,
        token,
      )

      if (response.status === 429) {
        const retryAfterSeconds = Math.max(0, Math.min(30, Number(payload?.parameters?.retry_after) || 0))
        if (attempt === 0 && retryAfterSeconds > 0 && retryAfterSeconds <= 5) {
          await sleep(retryAfterSeconds * 1000)
          continue
        }
        throw new Error(`TG 接口请求过于频繁：${description}`)
      }

      if (response.status >= 400 && response.status < 500) {
        throw new BackgroundJobPermanentError(`TG 接口拒绝请求：${description}`)
      }

      throw new Error(`TG 接口暂时不可用：${description}`)
    }

    throw new Error("TG 接口请求失败")
  })
}

async function withTelegramRateLimit<T>(chatKey: string, task: () => Promise<T>): Promise<T> {
  const previous = telegramRequestChains.get(chatKey) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(async () => {
    const waitMs = MIN_REQUEST_INTERVAL_MS - (Date.now() - (lastTelegramRequestAt.get(chatKey) ?? 0))
    if (waitMs > 0) {
      await sleep(waitMs)
    }
    lastTelegramRequestAt.set(chatKey, Date.now())
    return task()
  })

  telegramRequestChains.set(chatKey, next)
  try {
    return await next
  } finally {
    if (telegramRequestChains.get(chatKey) === next) {
      telegramRequestChains.delete(chatKey)
    }
  }
}

export { buildTelegramPostMessage } from "@/lib/telegram-post-sync-message"

function resolveAbsoluteImageUrl(value: string | null | undefined) {
  const normalized = String(value ?? "").trim()
  if (!normalized) {
    return null
  }

  try {
    const parsed = new URL(normalized)
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString()
    }
    return null
  } catch {
    const origin = getConfiguredSiteOrigin()
    if (!origin) {
      return null
    }
    return new URL(normalized.startsWith("/") ? normalized : `/${normalized}`, origin).toString()
  }
}

export async function verifyTelegramBotToken(botToken: string | null | undefined) {
  const token = validateBotToken(botToken)
  const result = await callTelegramApi(token, "getMe", {}, "verification")
  return Boolean(result.result)
}

export async function sendTelegramTestMessage(input: {
  botToken: string | null | undefined
  chatId: string
  text?: string
}) {
  const token = validateBotToken(input.botToken)
  const chatId = input.chatId.trim()
  if (!chatId) {
    throw new BackgroundJobPermanentError("请先配置目标频道或群组 Chat ID")
  }

  const result = await callTelegramApi(token, "sendMessage", {
    chat_id: chatId,
    text: truncateTelegramText(input.text?.trim() || "TG Bot 同步测试消息", TELEGRAM_MESSAGE_LIMIT),
  }, chatId)

  return { messageId: result.result?.message_id ?? null }
}

async function syncPostToTelegramInternal(input: {
  postId: string
  source?: TelegramPostSyncSource
  force?: boolean
}) {
  const record = await findSiteSettingsRecordForUpdate()
  if (!record) {
    logTelegramSync(input.postId, "skip", { reason: "site-settings-missing" })
    return { sent: false, reason: "site-settings-missing" as const }
  }

  const settings = resolveTelegramPostSyncSettings(record.appStateJson)
  const { botToken } = resolveTelegramBotSensitiveConfig(record.sensitiveStateJson)

  if (!settings.enabled && !input.force) {
    logTelegramSync(input.postId, "skip", { reason: "disabled" })
    return { sent: false, reason: "disabled" as const }
  }
  if (!settings.chatId) {
    logTelegramSync(input.postId, "skip", { reason: "chat-id-missing" })
    return { sent: false, reason: "chat-id-missing" as const }
  }
  if (!botToken) {
    logTelegramSync(input.postId, "skip", { reason: "token-missing" })
    return { sent: false, reason: "token-missing" as const }
  }

  const post = await prisma.post.findUnique({
    where: { id: input.postId },
    select: {
      id: true,
      slug: true,
      title: true,
      content: true,
      coverPath: true,
      status: true,
      isAnonymous: true,
      author: {
        select: {
          nickname: true,
          username: true,
          isVirtual: true,
        },
      },
    },
  })

  if (!post || (post.status !== "NORMAL" && post.status !== "LOCKED")) {
    logTelegramSync(input.postId, "skip", { reason: "post-not-public" })
    return { sent: false, reason: "post-not-public" as const }
  }

  let source = input.source
  if (!source) {
    const collectorItem = await prisma.collectorItem.findFirst({
      where: { postId: post.id },
      select: { id: true },
    })
    source = collectorItem ? "COLLECTOR" : post.author.isVirtual ? "API" : "MEMBER"
  }

  if (!isTelegramPostSyncSourceAllowed(settings, source)) {
    logTelegramSync(input.postId, "skip", { reason: "source-blocked", source })
    return { sent: false, reason: "source-blocked" as const, source }
  }

  const publicContent = getPublicPostContentText(post.content)
  if (!matchesTelegramPostSyncKeywords(settings, `${post.title}\n${publicContent}`)) {
    logTelegramSync(input.postId, "skip", { reason: "keywords-filtered", source })
    return { sent: false, reason: "keywords-filtered" as const, source }
  }

  const canonicalPath = getCanonicalPostPath(post, record.postLinkDisplayMode === "ID" ? "ID" : "SLUG")
  const origin = getConfiguredSiteOrigin()
  if (!origin) {
    throw new BackgroundJobPermanentError("未配置 SITE_URL / APP_URL，无法生成 TG 原帖完整链接")
  }
  const postUrl = new URL(canonicalPath, `${origin}/`).toString()
  const coverUrl = resolveAbsoluteImageUrl(resolvePostCoverImage(post.content, post.coverPath))
  const authorName = post.isAnonymous
    ? "匿名会员"
    : post.author.nickname || post.author.username || "会员"
  const { text } = buildTelegramPostMessage({
    title: post.title,
    content: publicContent,
    authorName,
    postUrl,
    coverUrl,
  })

  const result = coverUrl
    ? await callTelegramApi(botToken, "sendPhoto", {
        chat_id: settings.chatId,
        photo: coverUrl,
        caption: text,
      }, settings.chatId)
    : await callTelegramApi(botToken, "sendMessage", {
        chat_id: settings.chatId,
        text,
      }, settings.chatId)

  const messageId = result.result?.message_id ?? null
  logTelegramSync(input.postId, "sent", {
    source,
    usedCover: Boolean(coverUrl),
    messageId,
    forced: Boolean(input.force),
  })

  return {
    sent: true,
    source,
    usedCover: Boolean(coverUrl),
    messageId,
  }
}

export function registerTelegramPostSyncBackgroundJob() {
  registerBackgroundJobHandler("telegram.sync-post", async (payload) => {
    await syncPostToTelegramInternal(payload)
  })
}

export function enqueueTelegramPostSync(
  postId: string,
  source?: TelegramPostSyncSource,
  options?: { force?: boolean },
) {
  return enqueueBackgroundJob("telegram.sync-post", {
    postId,
    ...(source ? { source } : {}),
    ...(options?.force ? { force: true } : {}),
  }, {
    idempotencyKey: options?.force
      ? `telegram-post-sync:manual:${postId}:${Date.now()}`
      : `telegram-post-sync:${postId}`,
  }).catch((error) => {
    console.warn("[telegram-post-sync] failed to enqueue post", error)
    return null
  })
}

registerTelegramPostSyncBackgroundJob()
