import assert from "node:assert/strict"
import { mock, test } from "node:test"

mock.module("server-only", { namedExports: {} })

mock.module("@/db/client", {
  namedExports: {
    prisma: {
      post: {
        findUnique: async ({ where }: { where: { id: string } }) => (
          where.id === "post-sent"
            ? { id: "post-sent", status: "NORMAL" }
            : null
        ),
        findMany: async () => [
          {
            id: "post-failed",
            title: "失败帖子",
            slug: "1",
            status: "NORMAL",
            createdAt: new Date("2026-12-09T00:00:00.000Z"),
            author: { username: "user1", nickname: "会员一" },
          },
          {
            id: "post-sent",
            title: "已推送帖子",
            slug: "2",
            status: "NORMAL",
            createdAt: new Date("2026-12-08T00:00:00.000Z"),
            author: { username: "user2", nickname: "会员二" },
          },
          {
            id: "post-queued",
            title: "未入队帖子",
            slug: "3",
            status: "LOCKED",
            createdAt: new Date("2026-12-07T00:00:00.000Z"),
            author: { username: "user3", nickname: "" },
          },
        ],
      },
    },
  },
})

mock.module("@/db/site-settings-write-queries", {
  namedExports: {
    findSiteSettingsRecordForUpdate: async () => ({
      appStateJson: JSON.stringify({
        __siteSettings: {
          telegramPostSync: {
            enabled: true,
            chatId: "-1001234567890",
            mustKeywords: "",
            excludeKeywords: "",
            allowMember: true,
            allowApi: true,
            allowCollector: true,
          },
        },
      }),
      sensitiveStateJson: JSON.stringify({
        __siteSensitiveSettings: {
          telegramBotConfig: {
            botToken: "123456789:abcdefghijklmnopqrstuvwxyzABCDEFGHI",
          },
        },
      }),
    }),
  },
})

mock.module("@/lib/background-job-admin/queue-snapshot", {
  namedExports: {
    readDeadLetterSnapshot: async () => ({
      streamLength: 2,
      pendingCount: 0,
      delayedCount: 0,
      liveWorkers: [],
      delayedJobs: [],
      deadLetters: [
        {
          job: {
            id: "dead-1",
            name: "telegram.sync-post",
            payload: { postId: "post-failed" },
            attempt: 3,
            maxAttempts: 3,
            enqueuedAt: "2026-12-09T00:00:00.000Z",
          },
          failedAt: "2026-12-09T01:00:00.000Z",
          error: { name: "Error", message: "TG 接口网络请求失败" },
        },
      ],
    }),
  },
})

mock.module("@/lib/background-job-log-store", {
  namedExports: {
    getBackgroundJobExecutionLogPage: async () => ({
      total: 2,
      page: 1,
      pageSize: 100,
      totalPages: 1,
      hasPrevPage: false,
      hasNextPage: false,
      items: [
        {
          id: "log-sent",
          occurredAt: "2026-12-08T01:00:00.000Z",
          level: "info",
          scope: "background-job",
          action: "sent",
          userId: null,
          targetId: "post-sent",
          metadata: { jobName: "telegram.sync-post", source: "telegram-sync" },
          extra: null,
          error: null,
        },
        {
          id: "log-other-job",
          occurredAt: "2026-12-08T00:59:00.000Z",
          level: "info",
          scope: "background-job",
          action: "success",
          userId: null,
          targetId: "post-sent",
          metadata: { jobName: "email.send" },
          extra: null,
          error: null,
        },
      ],
    }),
  },
})

mock.module("@/lib/background-job-config", {
  namedExports: {
    isBackgroundJobNonProductionNodeEnv: () => false,
    readBackgroundJobWebRuntimeMode: () => "worker-only",
  },
})

mock.module("@/lib/redis", {
  namedExports: {
    hasRedisUrl: () => true,
  },
})

const enqueueCalls: Array<{ postId: string; options?: { force?: boolean } }> = []

mock.module("@/lib/telegram-post-sync", {
  namedExports: {
    enqueueTelegramPostSync: async (
      postId: string,
      _source?: string,
      options?: { force?: boolean },
    ) => {
      enqueueCalls.push({ postId, options })
      return { job: { id: "manual-job-1" } }
    },
  },
})

mock.module("@/lib/api-route", {
  namedExports: {
    apiError: (status: number, message: string) => {
      const error = new Error(message) as Error & { status?: number }
      error.status = status
      throw error
    },
    apiSuccess: (data: unknown, message?: string) => ({ code: 0, data, message }),
    createAdminRouteHandler: (
      handler: (context: { request: Request; adminUser: unknown }) => Promise<unknown>,
    ) => async (request: Request) => handler({ request, adminUser: { id: 1, role: "ADMIN" } }),
    readJsonBody: async (request: Request) => await request.json(),
  },
})

mock.module("@/lib/admin-navigation", {
  namedExports: {
    canAdminTierWithEffectivePermissions: () => true,
  },
})

mock.module("@/lib/admin-permission-overrides", {
  namedExports: {
    resolveAdminPermissionState: async () => ({
      tier: "ADMIN",
      effectivePermissions: ["admin.siteSettings.manage"],
    }),
  },
})

test("TG push admin maps queue, logs and post statuses", async () => {
  const { getTelegramPushAdminData } = await import("../src/lib/telegram-push-admin")
  const data = await getTelegramPushAdminData()

  assert.deepEqual(data.settings, {
    enabled: true,
    chatId: "-1001234567890",
    botTokenConfigured: true,
  })
  assert.equal(data.runtime.webConsumesJobs, false)
  assert.equal(data.queue.deadLetters.length, 1)
  assert.equal(data.logs.length, 1)
  assert.equal(data.logs[0]?.action, "sent")

  const failed = data.posts.find((post) => post.id === "post-failed")
  const sent = data.posts.find((post) => post.id === "post-sent")
  const queued = data.posts.find((post) => post.id === "post-queued")

  assert.equal(failed?.pushStatus, "失败")
  assert.equal(failed?.detail, "TG 接口网络请求失败")
  assert.equal(sent?.pushStatus, "已推送")
  assert.equal(queued?.pushStatus, "未入队")
})

test("TG push retry enqueues a forced job for a public post", async () => {
  const { POST } = await import("../src/app/api/admin/telegram-push/retry/route")

  const response = await POST(new Request("http://localhost/api/admin/telegram-push/retry", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ postId: "post-sent" }),
  })) as unknown as { code: number; data: { jobId: string } }

  assert.equal(response.code, 0)
  assert.equal(response.data.jobId, "manual-job-1")
  assert.deepEqual(enqueueCalls, [{ postId: "post-sent", options: { force: true } }])
})
