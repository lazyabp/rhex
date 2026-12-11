import "server-only"

import {
  BackgroundJobPermanentError,
  enqueueBackgroundJob,
  registerBackgroundJobHandler,
} from "@/lib/background-jobs"
import {
  buildIndexNowIdempotencyKey,
  buildIndexNowKeyLocation,
  buildIndexNowRequestPayload,
  buildIndexNowUrls,
  chunkIndexNowUrls,
  classifyIndexNowStatus,
  INDEXNOW_API_ORIGIN,
  normalizeIndexNowKey,
  normalizeIndexNowOrigin,
  type IndexNowConfig,
  type IndexNowSubmitReason,
} from "@/lib/indexnow-core"
import { logError, logInfo } from "@/lib/logger"
import { getPostPath } from "@/lib/post-links"
import { safeOutboundFetch } from "@/lib/safe-outbound-http"
import { getConfiguredSiteOrigin } from "@/lib/site-origin-config"
import { getSiteSettings } from "@/lib/site-settings"

const INDEXNOW_JOB_NAME = "indexnow.submit"
const INDEXNOW_REQUEST_TIMEOUT_MS = 20_000
const DEFAULT_INDEXNOW_BATCH_SIZE = 1_000
const DEFAULT_MIN_REQUEST_INTERVAL_MS = 1_100

let lastRequestAt = 0
let requestChain: Promise<unknown> = Promise.resolve()

function readPositiveIntEnv(name: string, fallback: number, max: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10)
  if (!Number.isFinite(parsed) || parsed < 1) return fallback
  return Math.min(parsed, max)
}

export function resolveIndexNowConfig(): IndexNowConfig | null {
  const key = normalizeIndexNowKey(process.env.INDEXNOW_KEY)
  const origin = normalizeIndexNowOrigin(getConfiguredSiteOrigin())
  if (!key || !origin) return null

  const endpoint = normalizeIndexNowOrigin(process.env.INDEXNOW_ENDPOINT) ?? INDEXNOW_API_ORIGIN
  const defaultPath = `/${key}.txt`
  const keyLocation = buildIndexNowKeyLocation(
    origin,
    key,
    process.env.INDEXNOW_KEY_FILE_PATH || defaultPath,
  )

  return {
    key,
    keyLocation,
    endpoint: `${endpoint.replace(/\/$/, "")}/indexnow`,
    batchSize: readPositiveIntEnv("INDEXNOW_BATCH_SIZE", DEFAULT_INDEXNOW_BATCH_SIZE, 10_000),
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function sanitizeIndexNowError(message: string, key: string) {
  return message.split(key).join("[redacted]").slice(0, 500)
}

async function submitIndexNowBatch(config: IndexNowConfig, urls: string[]): Promise<void> {
  const minimumInterval = readPositiveIntEnv(
    "INDEXNOW_MIN_REQUEST_INTERVAL_MS",
    DEFAULT_MIN_REQUEST_INTERVAL_MS,
    60_000,
  )

  const previousChain = requestChain
  let releaseChain: () => void = () => undefined
  requestChain = new Promise<void>((resolve) => {
    releaseChain = resolve
  })

  try {
    await previousChain
    const elapsed = Date.now() - lastRequestAt
    if (elapsed < minimumInterval) {
      await sleep(minimumInterval - elapsed)
    }

    const response = await safeOutboundFetch(config.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(buildIndexNowRequestPayload(config, urls)),
      signal: AbortSignal.timeout(INDEXNOW_REQUEST_TIMEOUT_MS),
      redirect: "manual",
    })
    lastRequestAt = Date.now()

    const statusClass = classifyIndexNowStatus(response.status)
    if (statusClass === "success") {
      logInfo({
        scope: "background-job",
        action: "indexnow.submit",
        metadata: { jobName: INDEXNOW_JOB_NAME, count: urls.length, status: response.status },
      })
      return
    }

    const detail = sanitizeIndexNowError((await response.text()).slice(0, 300), config.key)
    const error = new Error(`IndexNow HTTP ${response.status}: ${detail}`)

    if (statusClass === "permanent") {
      throw new BackgroundJobPermanentError(error.message)
    }
    throw error
  } finally {
    releaseChain()
  }
}

export function registerIndexNowBackgroundJob() {
  registerBackgroundJobHandler(INDEXNOW_JOB_NAME, async (payload) => {
    const config = resolveIndexNowConfig()
    if (!config) {
      throw new BackgroundJobPermanentError("IndexNow 未配置 INDEXNOW_KEY 或 SITE_URL / APP_URL")
    }

    const origin = normalizeIndexNowOrigin(getConfiguredSiteOrigin())
    const urls = payload.urls
      .map((url) => url.trim())
      .filter((url) => url.length > 0)

    if (!origin || urls.length === 0) {
      throw new BackgroundJobPermanentError("IndexNow 任务缺少有效 URL 或站点 origin")
    }

    for (const url of urls) {
      const parsed = new URL(url)
      if (parsed.origin !== origin) {
        throw new BackgroundJobPermanentError(`IndexNow URL 不属于站点 host: ${parsed.host}`)
      }
    }

    const batches = chunkIndexNowUrls(urls, config.batchSize)
    for (const batch of batches) {
      try {
        await submitIndexNowBatch(config, batch)
      } catch (error) {
        logError({
          scope: "background-job",
          action: "indexnow.submit",
          metadata: { jobName: INDEXNOW_JOB_NAME, count: batch.length },
        }, error)
        throw error
      }
    }
  })
}

export async function enqueueIndexNowPostSubmit(
  post: { id: string; slug: string },
  reason: IndexNowSubmitReason,
  options?: {
    version?: string | Date | null
    force?: boolean
  },
): Promise<unknown> {
  const config = resolveIndexNowConfig()
  if (!config) return null

  let path: string
  try {
    const settings = await getSiteSettings()
    path = getPostPath(post, { mode: settings.postLinkDisplayMode })
  } catch (error) {
    console.warn("[indexnow] failed to resolve post link mode", error)
    return null
  }

  const urls = buildIndexNowUrls(getConfiguredSiteOrigin(), [path])
  if (!urls) return null

  const parsedVersion = options?.version ? new Date(options.version) : null
  const version = parsedVersion && !Number.isNaN(parsedVersion.getTime())
    ? parsedVersion.toISOString()
    : reason === "delete" ? "deleted" : Date.now().toString()

  return enqueueBackgroundJob(INDEXNOW_JOB_NAME, {
    urls,
    reason,
  }, {
    idempotencyKey: options?.force
      ? buildIndexNowIdempotencyKey(post.id, `${version}:${Date.now()}`, reason)
      : buildIndexNowIdempotencyKey(post.id, version, reason),
  }).catch((error) => {
    console.warn("[indexnow] failed to enqueue post", error)
    return null
  })
}

registerIndexNowBackgroundJob()
