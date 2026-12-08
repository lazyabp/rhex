import { Prisma } from "@/db/types"

import { prisma } from "@/db/client"

export interface CollectorSourceRecord {
  id: string
  type: "TELEGRAM" | "WEBSITE"
  name: string
  url: string
  enabled: boolean
  intervalMinutes: number
  nextRunAt: Date | null
  lastRunAt: Date | null
  lastError: string | null
  status: "ACTIVE" | "PAUSED" | "ERROR"
  targetBoardId: string | null
  publishMode: string | null
  mustKeywords: string | null
  excludeKeywords: string | null
  removeFragments: string | null
  minContentLength: number
  maxItemsPerRun: number
  filterContactInfo: boolean
  filterEmojiOnly: boolean
  aiMarkdownEnabled: boolean
  createdAt: Date
  updatedAt: Date
}

export interface CollectorItemRecord {
  id: string
  sourceId: string
  externalId: string | null
  canonicalUrl: string | null
  title: string
  content: string
  contentHtml: string | null
  imageUrls: string[]
  videoUrls: string[]
  contentHash: string
  status: string
  postId: string | null
  boardId: string | null
  publishMode: string | null
  aiRiskLevel: string | null
  aiReason: string | null
  aiMarkdown: string | null
  filterReason: string | null
  createdAt: Date
  updatedAt: Date
}

const SOURCE_COLUMNS = new Set([
  "name", "url", "enabled", "intervalMinutes", "nextRunAt", "lastRunAt", "lastError", "status",
  "targetBoardId", "publishMode", "mustKeywords", "excludeKeywords", "removeFragments",
  "minContentLength", "maxItemsPerRun", "filterContactInfo", "filterEmojiOnly", "aiMarkdownEnabled",
])

const ITEM_COLUMNS = new Set([
  "status", "postId", "boardId", "publishMode", "aiRiskLevel", "aiReason", "aiMarkdown", "filterReason",
  "rawJson", "content", "contentHtml", "title",
])

function buildAssignment(
  patch: Record<string, unknown>,
  allowed: Set<string>,
  castColumns: Record<string, string> = {},
) {
  return Object.entries(patch)
    .filter(([key, value]) => allowed.has(key) && value !== undefined)
    .map(([key, value]) => {
      const column = Prisma.raw(`"${key}"`)
      const castType = castColumns[key]
      return castType
        ? Prisma.sql`${column} = ${value as never}::${Prisma.raw(`"${castType}"`)}`
        : Prisma.sql`${column} = ${value as never}`
    })
}

const SOURCE_CAST_COLUMNS = { status: "CollectorSourceStatus" }
const ITEM_CAST_COLUMNS = { status: "CollectorItemStatus", rawJson: "jsonb" }

export function listCollectorSources() {
  return prisma.$queryRaw<CollectorSourceRecord[]>(Prisma.sql`
    SELECT * FROM "collector_source" ORDER BY "createdAt" DESC
  `)
}

export function findDueCollectorSources(now: Date, limit = 20) {
  return prisma.$queryRaw<CollectorSourceRecord[]>(Prisma.sql`
    SELECT * FROM "collector_source"
    WHERE "enabled" = true AND ("nextRunAt" IS NULL OR "nextRunAt" <= ${now})
    ORDER BY "nextRunAt" ASC NULLS FIRST LIMIT ${limit}
  `)
}

export function findCollectorSource(id: string) {
  return prisma.$queryRaw<CollectorSourceRecord[]>(Prisma.sql`
    SELECT * FROM "collector_source" WHERE "id" = ${id} LIMIT 1
  `).then((rows) => rows[0] ?? null)
}

export async function createCollectorSource(input: {
  type: "TELEGRAM" | "WEBSITE"
  name: string
  url: string
  intervalMinutes: number
  targetBoardId?: string | null
  publishMode?: string | null
  mustKeywords?: string | null
  excludeKeywords?: string | null
  removeFragments?: string | null
  minContentLength?: number
  maxItemsPerRun?: number
  filterContactInfo?: boolean
  filterEmojiOnly?: boolean
  aiMarkdownEnabled?: boolean
  nextRunAt?: Date | null
}) {
  const rows = await prisma.$queryRaw<CollectorSourceRecord[]>(Prisma.sql`
    INSERT INTO "collector_source" (
      "id", "type", "name", "url", "intervalMinutes", "targetBoardId", "publishMode",
      "mustKeywords", "excludeKeywords", "removeFragments", "minContentLength",
      "maxItemsPerRun", "filterContactInfo", "filterEmojiOnly", "aiMarkdownEnabled", "nextRunAt", "updatedAt"
    ) VALUES (
      ${`collector_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`},
      ${input.type}::"CollectorSourceType", ${input.name}, ${input.url}, ${input.intervalMinutes},
      ${input.targetBoardId ?? null}, ${input.publishMode ?? null},
      ${input.mustKeywords ?? null}, ${input.excludeKeywords ?? null}, ${input.removeFragments ?? null},
      ${input.minContentLength ?? 20}, ${input.maxItemsPerRun ?? 30},
      ${input.filterContactInfo ?? true}, ${input.filterEmojiOnly ?? true}, ${input.aiMarkdownEnabled ?? true},
      ${input.nextRunAt ?? null}, NOW()
    ) RETURNING *
  `)
  return rows[0]
}

export async function updateCollectorSource(id: string, patch: Record<string, unknown>) {
  const assignments = buildAssignment(patch, SOURCE_COLUMNS, SOURCE_CAST_COLUMNS)
  if (assignments.length === 0) {
    return findCollectorSource(id)
  }

  const rows = await prisma.$queryRaw<CollectorSourceRecord[]>(Prisma.sql`
    UPDATE "collector_source"
    SET ${Prisma.join(assignments)}, "updatedAt" = NOW()
    WHERE "id" = ${id} RETURNING *
  `)
  return rows[0] ?? null
}

export async function deleteCollectorSource(id: string) {
  await prisma.$executeRaw(Prisma.sql`DELETE FROM "collector_source" WHERE "id" = ${id}`)
}

export async function hasCollectorDedupe(sourceId: string, dedupeKeys: string[]) {
  if (dedupeKeys.length === 0) return false

  const rows = await prisma.$queryRaw<Array<{ exists: boolean }>>(Prisma.sql`
    SELECT EXISTS(
      SELECT 1 FROM "collector_dedupe"
      WHERE "sourceId" = ${sourceId} AND "dedupeKey" IN (${Prisma.join(dedupeKeys)})
    ) AS "exists"
  `)
  return rows[0]?.exists ?? false
}

export async function claimCollectorDedupe(params: {
  sourceId: string
  dedupeKeys: string[]
  contentHash: string
}) {
  const claimed: string[] = []
  for (const key of params.dedupeKeys) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      INSERT INTO "collector_dedupe" ("id", "sourceId", "dedupeKey", "contentHash")
      VALUES (${`cdp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`}, ${params.sourceId}, ${key}, ${params.contentHash})
      ON CONFLICT ("sourceId", "dedupeKey") DO NOTHING RETURNING "id"
    `)
    if (rows.length > 0) {
      claimed.push(key)
    }
  }
  return claimed
}

export async function createCollectorItem(input: {
  sourceId: string
  externalId: string | null
  canonicalUrl: string | null
  title: string
  content: string
  contentHtml: string | null
  imageUrls: string[]
  videoUrls: string[]
  rawJson: unknown
  contentHash: string
  status: string
  filterReason?: string | null
  aiRiskLevel?: string | null
  aiReason?: string | null
}) {
  const rows = await prisma.$queryRaw<CollectorItemRecord[]>(Prisma.sql`
    INSERT INTO "collector_item" (
      "id", "sourceId", "externalId", "canonicalUrl", "title", "content", "contentHtml",
      "imageUrls", "videoUrls", "rawJson", "contentHash", "status", "filterReason",
      "aiRiskLevel", "aiReason", "updatedAt"
    ) VALUES (
      ${`cit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`},
      ${input.sourceId}, ${input.externalId}, ${input.canonicalUrl}, ${input.title}, ${input.content},
      ${input.contentHtml}, ${input.imageUrls}, ${input.videoUrls},
      ${JSON.stringify(input.rawJson ?? null) as never}::JSONB, ${input.contentHash}, ${input.status}::"CollectorItemStatus",
      ${input.filterReason ?? null}, ${input.aiRiskLevel ?? null}, ${input.aiReason ?? null}, NOW()
    ) RETURNING *
  `)
  return rows[0]
}

export async function updateCollectorItem(id: string, patch: Record<string, unknown>) {
  const assignments = buildAssignment(patch, ITEM_COLUMNS, ITEM_CAST_COLUMNS)
  if (assignments.length === 0) {
    return
  }

  await prisma.$executeRaw(Prisma.sql`
    UPDATE "collector_item" SET ${Prisma.join(assignments)}, "updatedAt" = NOW() WHERE "id" = ${id}
  `)
}

export function listCollectorItems(sourceId?: string, limit = 100) {
  return prisma.$queryRaw<Array<CollectorItemRecord & { rawJson: unknown }>>(Prisma.sql`
    SELECT "id", "sourceId", "externalId", "canonicalUrl", "title", "content", "contentHtml",
      "imageUrls", "videoUrls", "rawJson", "contentHash", "status", "postId", "boardId",
      "publishMode", "aiRiskLevel", "aiReason", "aiMarkdown", "filterReason", "createdAt", "updatedAt"
    FROM "collector_item"
    WHERE ${sourceId ? Prisma.sql`"sourceId" = ${sourceId}` : Prisma.sql`true`}
    ORDER BY "createdAt" DESC LIMIT ${limit}
  `)
}

export async function createCollectorRunLog(sourceId: string, trigger: "MANUAL" | "SCHEDULED") {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    INSERT INTO "collector_run_log" ("id", "sourceId", "trigger")
    VALUES (${`crl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`}, ${sourceId}, ${trigger}::"CollectorRunTrigger")
    RETURNING "id"
  `)
  return rows[0]?.id ?? null
}

export async function finishCollectorRunLog(id: string, stats: {
  fetchedCount: number
  filteredCount: number
  duplicateCount: number
  aiBlockedCount: number
  publishedCount: number
  failedCount: number
  errorSummary?: string | null
}) {
  await prisma.$executeRaw(Prisma.sql`
    UPDATE "collector_run_log" SET
      "finishedAt" = NOW(), "fetchedCount" = ${stats.fetchedCount}, "filteredCount" = ${stats.filteredCount},
      "duplicateCount" = ${stats.duplicateCount}, "aiBlockedCount" = ${stats.aiBlockedCount},
      "publishedCount" = ${stats.publishedCount}, "failedCount" = ${stats.failedCount},
      "errorSummary" = ${stats.errorSummary ?? null}
    WHERE "id" = ${id}
  `)
}

export async function cleanupCollectorRawContent(cutoff: Date) {
  const result = await prisma.$executeRaw(Prisma.sql`
    UPDATE "collector_item"
    SET "rawJson" = NULL, "contentHtml" = NULL, "content" = '', "imageUrls" = ARRAY[]::TEXT[], "videoUrls" = ARRAY[]::TEXT[]
    WHERE "createdAt" < ${cutoff} AND ("rawJson" IS NOT NULL OR "content" <> '')
  `)
  return result
}
