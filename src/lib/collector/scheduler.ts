import "server-only"

import { cleanupCollectorRawContent, findDueCollectorSources } from "@/db/collector-queries"
import { enqueueBackgroundJob, registerBackgroundJobHandler } from "@/lib/background-jobs"
import { runCollectorSource } from "@/lib/collector/runner"

const COLLECTOR_SCHEDULE_INTERVAL_MS = 60_000
const COLLECTOR_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000
const COLLECTOR_RAW_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

let scheduled = false

export function registerCollectorBackgroundJobs() {
  registerBackgroundJobHandler("collector.run", async (payload) => {
    await runCollectorSource(payload.sourceId, payload.trigger)
  })

  registerBackgroundJobHandler("collector.schedule", async () => {
    try {
      const dueSources = await findDueCollectorSources(new Date())
      for (const source of dueSources) {
        await enqueueBackgroundJob("collector.run", {
          sourceId: source.id,
          trigger: "SCHEDULED",
        })
      }
    } finally {
      await enqueueBackgroundJob("collector.schedule", {}, { delayMs: COLLECTOR_SCHEDULE_INTERVAL_MS })
    }
  })

  registerBackgroundJobHandler("collector.cleanup", async () => {
    try {
      await cleanupCollectorRawContent(new Date(Date.now() - COLLECTOR_RAW_RETENTION_MS))
    } finally {
      await enqueueBackgroundJob("collector.cleanup", {}, { delayMs: COLLECTOR_CLEANUP_INTERVAL_MS })
    }
  })
}

export async function scheduleCollectorTasks() {
  if (scheduled) return
  scheduled = true

  await enqueueBackgroundJob("collector.schedule", {}, { delayMs: 1_000 })
  await enqueueBackgroundJob("collector.cleanup", {}, { delayMs: 1_000 })
}
