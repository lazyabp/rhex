import "server-only"

import { prisma } from "@/db/client"
import {
  claimCollectorDedupe,
  createCollectorItem,
  createCollectorRunLog,
  findCollectorSource,
  finishCollectorRunLog,
  hasCollectorDedupe,
  updateCollectorItem,
  updateCollectorSource,
} from "@/db/collector-queries"
import { getCollectorProxyConfig } from "@/lib/collector-proxy-config"
import { enforceSensitiveText } from "@/lib/content-safety"
import { runCollectorAi, type CollectorAiBoardOption } from "@/lib/collector/ai"
import { localizeCollectorMedia } from "@/lib/collector/media"
import { evaluateCollectorRules, type CollectorRawItem } from "@/lib/collector/rules"
import { collectTelegram } from "@/lib/collector/telegram"
import { collectWebsite } from "@/lib/collector/website"
import { getRandomVirtualPublisher } from "@/lib/open-api-publisher-pool"
import { executePostCreation } from "@/lib/post-create-execution"

function buildDedupeKeys(item: CollectorRawItem, contentHash: string) {
  return [
    item.externalId ? `id:${item.externalId}` : "",
    item.canonicalUrl ? `url:${item.canonicalUrl}` : "",
    `hash:${contentHash}`,
  ].filter(Boolean)
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 500) : "未知错误"
}

export async function runCollectorSource(sourceId: string, trigger: "MANUAL" | "SCHEDULED") {
  const source = await findCollectorSource(sourceId)
  if (!source) return null

  const logId = await createCollectorRunLog(sourceId, trigger)
  if (!logId) return null

  const stats = {
    fetchedCount: 0,
    filteredCount: 0,
    duplicateCount: 0,
    aiBlockedCount: 0,
    publishedCount: 0,
    failedCount: 0,
  }
  let errorSummary: string | null = null

  try {
    const rawItems = source.type === "TELEGRAM"
      ? await collectTelegram({ url: source.url, limit: source.maxItemsPerRun })
      : await collectWebsite({ url: source.url, limit: source.maxItemsPerRun })
    const limitedItems = rawItems.slice(0, Math.max(1, source.maxItemsPerRun))
    stats.fetchedCount = limitedItems.length

    const boardRows = await prisma.board.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, slug: true, name: true },
      orderBy: { sortOrder: "asc" },
    })
    const boards: CollectorAiBoardOption[] = boardRows
    const siteUrl = process.env.SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000"
    const request = new Request(`${siteUrl}/collector`, { method: "POST" })

    for (const raw of limitedItems) {
      const evaluation = evaluateCollectorRules(raw, source)
      const dedupeKeys = buildDedupeKeys(raw, evaluation.contentHash)

      if (!evaluation.allowed) {
        stats.filteredCount += 1
        await createCollectorItem({
          sourceId,
          externalId: raw.externalId,
          canonicalUrl: raw.canonicalUrl,
          title: evaluation.title,
          content: evaluation.content,
          contentHtml: raw.contentHtml ?? null,
          imageUrls: raw.imageUrls ?? [],
          videoUrls: raw.videoUrls ?? [],
          rawJson: raw.rawJson ?? null,
          contentHash: evaluation.contentHash,
          status: "FILTERED",
          filterReason: evaluation.reason,
        })
        continue
      }

      if (await hasCollectorDedupe(sourceId, dedupeKeys)) {
        stats.duplicateCount += 1
        continue
      }
      await claimCollectorDedupe({ sourceId, dedupeKeys, contentHash: evaluation.contentHash })

      const needsAi = source.aiMarkdownEnabled || !source.targetBoardId || !source.publishMode
      const ai = needsAi
        ? await runCollectorAi({
            item: { ...raw, title: evaluation.title, content: evaluation.content },
            options: {
              markdownEnabled: source.aiMarkdownEnabled,
              chooseBoard: !source.targetBoardId,
              choosePublishMode: !source.publishMode,
            },
            boards,
          })
        : null

      if (ai && (ai.action === "BLOCK" || ai.riskLevel === "HIGH")) {
        stats.aiBlockedCount += 1
        await createCollectorItem({
          sourceId,
          externalId: raw.externalId,
          canonicalUrl: raw.canonicalUrl,
          title: evaluation.title,
          content: evaluation.content,
          contentHtml: raw.contentHtml ?? null,
          imageUrls: raw.imageUrls ?? [],
          videoUrls: raw.videoUrls ?? [],
          rawJson: raw.rawJson ?? null,
          contentHash: evaluation.contentHash,
          status: "AI_BLOCKED",
          filterReason: ai.reason || "AI 判定为高风险内容",
        })
        continue
      }

      if (ai?.action === "REVIEW" || ai?.riskLevel === "MEDIUM") {
        stats.aiBlockedCount += 1
        await createCollectorItem({
          sourceId,
          externalId: raw.externalId,
          canonicalUrl: raw.canonicalUrl,
          title: evaluation.title,
          content: evaluation.content,
          contentHtml: raw.contentHtml ?? null,
          imageUrls: raw.imageUrls ?? [],
          videoUrls: raw.videoUrls ?? [],
          rawJson: raw.rawJson ?? null,
          contentHash: evaluation.contentHash,
          status: "PENDING_REVIEW",
          filterReason: ai.reason || "AI 建议人工复核",
          aiRiskLevel: ai.riskLevel,
          aiReason: ai.reason,
        })
        continue
      }

      const chosenBoard = source.targetBoardId
        ? boards.find((board) => board.id === source.targetBoardId)
        : boards.find((board) => board.slug === ai?.boardSlug)
      if (!chosenBoard) {
        stats.failedCount += 1
        continue
      }

      const publishMode = source.publishMode === "PENDING" || source.publishMode === "PUBLISHED"
        ? source.publishMode
        : (ai?.publishMode ?? "PENDING")
      const markdown = ai?.markdown?.trim() ? ai.markdown : evaluation.content

      try {
        await enforceSensitiveText({ scene: "post.content", text: markdown })
      } catch (error) {
        stats.filteredCount += 1
        await createCollectorItem({
          sourceId,
          externalId: raw.externalId,
          canonicalUrl: raw.canonicalUrl,
          title: evaluation.title,
          content: evaluation.content,
          contentHtml: raw.contentHtml ?? null,
          imageUrls: raw.imageUrls ?? [],
          videoUrls: raw.videoUrls ?? [],
          rawJson: raw.rawJson ?? null,
          contentHash: evaluation.contentHash,
          status: "FILTERED",
          filterReason: errorText(error),
        })
        continue
      }

      const author = await getRandomVirtualPublisher()
      if (!author) {
        stats.failedCount += 1
        continue
      }

      let finalContent = markdown
      try {
        const media = await localizeCollectorMedia({
          content: markdown,
          imageUrls: raw.imageUrls ?? [],
          videoUrls: raw.videoUrls ?? [],
          request,
          author,
        })
        finalContent = media.content
      } catch {
        // 媒体处理失败不阻断正文。
      }

      const item = await createCollectorItem({
        sourceId,
        externalId: raw.externalId,
        canonicalUrl: raw.canonicalUrl,
        title: evaluation.title,
        content: finalContent,
        contentHtml: raw.contentHtml ?? null,
        imageUrls: raw.imageUrls ?? [],
        videoUrls: raw.videoUrls ?? [],
        rawJson: raw.rawJson ?? null,
        contentHash: evaluation.contentHash,
        status: publishMode === "PENDING" ? "PENDING_REVIEW" : "PUBLISHED",
      })
      if (!item) {
        stats.failedCount += 1
        continue
      }

      try {
        const result = await executePostCreation({
          title: evaluation.title,
          content: finalContent,
          boardSlug: chosenBoard.slug,
        }, {
          request,
          author,
          statusMode: publishMode === "PUBLISHED" ? "PUBLISHED" : "PENDING",
          skipPostInterval: true,
          telegramSource: "COLLECTOR",
          log: {
            scope: "collector",
            action: "publish",
            extra: { sourceId, itemId: item.id },
          },
        })

        await updateCollectorItem(item.id, {
          status: publishMode === "PENDING" ? "PENDING_REVIEW" : "PUBLISHED",
          postId: result.post.id,
          boardId: chosenBoard.id,
          publishMode,
          aiRiskLevel: ai?.riskLevel ?? null,
          aiReason: ai?.reason ?? null,
          aiMarkdown: ai?.markdown?.trim() ? ai.markdown : null,
        })
        stats.publishedCount += 1
      } catch (error) {
        stats.failedCount += 1
        await updateCollectorItem(item.id, { status: "FAILED", filterReason: errorText(error) })
      }
    }
  } catch (error) {
    const proxy = await getCollectorProxyConfig().catch(() => null)
    const proxyState = proxy
      ? `；代理${proxy.enabled ? `已启用（${proxy.proxyCount} 个）` : "未启用"}`
      : ""
    errorSummary = `${errorText(error)}${proxyState}`
  }

  await finishCollectorRunLog(logId, { ...stats, errorSummary })
  await updateCollectorSource(sourceId, {
    lastRunAt: new Date(),
    nextRunAt: new Date(Date.now() + Math.max(1, source.intervalMinutes) * 60_000),
    lastError: errorSummary,
    status: errorSummary ? "ERROR" : "ACTIVE",
  })

  return stats
}
