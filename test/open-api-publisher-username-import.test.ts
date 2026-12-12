import assert from "node:assert/strict"
import { mock, test } from "node:test"

const createdRecords: Array<{ username: string; nickname: string; isVirtual: boolean }> = []
let aiMessages: Array<{ role: string; content: string }> = []

const transactionClient = {
  $executeRaw: async () => 0,
  user: {
    findMany: async ({ where }: { where?: Record<string, unknown> }) => {
      if (where?.OR) {
        return [{ username: "Existing_User" }]
      }
      if (where?.nickname) {
        return []
      }
      return []
    },
    createMany: async ({ data }: { data: Array<{ username: string; nickname: string; isVirtual: boolean }> }) => {
      createdRecords.push(...data)
      return { count: data.length }
    },
  },
}

mock.module("@/db/client", {
  namedExports: {
    prisma: {
      $transaction: async (callback: (tx: typeof transactionClient) => Promise<unknown>) => (
        await callback(transactionClient)
      ),
      user: transactionClient.user,
    },
  },
})

mock.module("@/lib/ai-reply-config", {
  namedExports: {
    getServerAiReplyConfig: async () => ({
      enabled: true,
      model: "test-model",
      baseUrl: "https://ai.example.com/v1",
      apiKey: "test-key",
      timeoutMs: 10_000,
    }),
  },
})

mock.module("@/lib/ai/provider", {
  namedExports: {
    resolveAiProvider: () => ({}),
  },
})

mock.module("@/lib/safe-outbound-http", {
  namedExports: {
    resolveSafeOutboundTarget: async () => undefined,
  },
})

mock.module("@/lib/ai/service", {
  namedExports: {
    runAiTask: async (input: { messages: Array<{ role: string; content: string }> }) => {
      aiMessages = input.messages
      return {
        text: JSON.stringify([{
          nickname: "林间来信",
          bio: "喜欢读书和散步，记录日常里的小发现。",
          signature: "慢慢来，比较快。",
          gender: "unknown",
        }]),
      }
    },
  },
})

test("imported usernames are stored unchanged and existing accounts are skipped", async () => {
  const { createVirtualPublisherAccountsFromUsernames } = await import("../src/lib/open-api-publisher-pool")

  const result = await createVirtualPublisherAccountsFromUsernames(
    "Existing_User\r\nNew_User\r\n bad name \r\nnew_user",
  )

  assert.deepEqual(result, {
    createdCount: 1,
    skippedCount: 2,
    skippedUsernames: ["Existing_User", " bad name "],
  })
  assert.equal(createdRecords.length, 1)
  assert.equal(createdRecords[0]?.username, "New_User")
  assert.equal(createdRecords[0]?.isVirtual, true)
  assert.ok(aiMessages.some((message) => message.content.includes("New_User")))
  assert.ok(aiMessages[0]?.content.includes("昵称要结合对应账号"))
})
