-- CreateEnum
CREATE TYPE "CollectorSourceType" AS ENUM ('TELEGRAM', 'WEBSITE');
CREATE TYPE "CollectorSourceStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ERROR');
CREATE TYPE "CollectorItemStatus" AS ENUM ('COLLECTED', 'FILTERED', 'DUPLICATE', 'AI_BLOCKED', 'PENDING_REVIEW', 'PUBLISHED', 'FAILED');
CREATE TYPE "CollectorRunTrigger" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateTable
CREATE TABLE "collector_source" (
    "id" TEXT NOT NULL,
    "type" "CollectorSourceType" NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "intervalMinutes" INTEGER NOT NULL DEFAULT 60,
    "nextRunAt" TIMESTAMPTZ(3),
    "lastRunAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "status" "CollectorSourceStatus" NOT NULL DEFAULT 'ACTIVE',
    "targetBoardId" TEXT,
    "publishMode" TEXT,
    "mustKeywords" TEXT,
    "excludeKeywords" TEXT,
    "removeFragments" TEXT,
    "minContentLength" INTEGER NOT NULL DEFAULT 20,
    "maxItemsPerRun" INTEGER NOT NULL DEFAULT 30,
    "filterContactInfo" BOOLEAN NOT NULL DEFAULT true,
    "filterEmojiOnly" BOOLEAN NOT NULL DEFAULT true,
    "aiMarkdownEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "collector_source_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "collector_item" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalId" TEXT,
    "canonicalUrl" TEXT,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contentHtml" TEXT,
    "imageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "videoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rawJson" JSONB,
    "contentHash" TEXT NOT NULL,
    "status" "CollectorItemStatus" NOT NULL DEFAULT 'COLLECTED',
    "postId" TEXT,
    "boardId" TEXT,
    "publishMode" TEXT,
    "aiRiskLevel" TEXT,
    "aiReason" TEXT,
    "aiMarkdown" TEXT,
    "filterReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "collector_item_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "collector_dedupe" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collector_dedupe_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "collector_run_log" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "trigger" "CollectorRunTrigger" NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),
    "fetchedCount" INTEGER NOT NULL DEFAULT 0,
    "filteredCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "aiBlockedCount" INTEGER NOT NULL DEFAULT 0,
    "publishedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "errorSummary" TEXT,

    CONSTRAINT "collector_run_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "collector_source_enabled_nextRunAt_idx" ON "collector_source"("enabled", "nextRunAt");
CREATE INDEX "collector_source_type_status_idx" ON "collector_source"("type", "status");
CREATE INDEX "collector_item_sourceId_status_idx" ON "collector_item"("sourceId", "status");
CREATE INDEX "collector_item_sourceId_createdAt_idx" ON "collector_item"("sourceId", "createdAt");
CREATE UNIQUE INDEX "collector_dedupe_sourceId_dedupeKey_key" ON "collector_dedupe"("sourceId", "dedupeKey");
CREATE INDEX "collector_dedupe_sourceId_contentHash_idx" ON "collector_dedupe"("sourceId", "contentHash");
CREATE INDEX "collector_run_log_sourceId_startedAt_idx" ON "collector_run_log"("sourceId", "startedAt");

-- AddForeignKey
ALTER TABLE "collector_source" ADD CONSTRAINT "collector_source_targetBoardId_fkey" FOREIGN KEY ("targetBoardId") REFERENCES "Board"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "collector_item" ADD CONSTRAINT "collector_item_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "collector_source"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "collector_dedupe" ADD CONSTRAINT "collector_dedupe_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "collector_source"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "collector_run_log" ADD CONSTRAINT "collector_run_log_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "collector_source"("id") ON DELETE CASCADE ON UPDATE CASCADE;
