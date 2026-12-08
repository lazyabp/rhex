import assert from "node:assert/strict"
import { mock, test } from "node:test"

type ChatMessage = { role: string; content: string }

const SOURCE_URL = "https://source.example/article/1"
const VIDEO_URL = "https://source.example/video.mp4"

let chatMessages: ChatMessage[] = []

mock.module("@/lib/collector-ai-config", {
  namedExports: {
    getServerCollectorAiConfig: async () => ({
      enabled: true,
      baseUrl: "https://ai.example/v1",
      model: "test-model",
      timeoutMs: 30_000,
      dailyMax: 0,
      autoBoardEnabled: false,
      autoPublishModeEnabled: false,
      markdownPrompt: "整理正文",
      moderationPrompt: "审核内容",
      apiKey: "test-key",
    }),
    isCollectorAiRunnable: () => true,
  },
})

mock.module("@/lib/safe-outbound-http", {
  namedExports: {
    resolveSafeOutboundTarget: async () => undefined,
  },
})

mock.module("@/lib/ai/provider", {
  namedExports: {
    resolveAiProvider: () => ({
      chat: async (messages: ChatMessage[]) => {
        chatMessages = messages
        return {
          text: JSON.stringify({
            markdown: "整理后的正文",
            riskLevel: "LOW",
            action: "ALLOW",
            reason: "",
            boardSlug: "",
            publishMode: "",
          }),
        }
      },
    }),
  },
})

mock.module("@/lib/ai/rate-limit", {
  namedExports: {
    checkAndIncrementDaily: async () => true,
  },
})

mock.module("@/lib/site-settings", {
  namedExports: {
    getSiteSettings: async () => ({
      uploadMaxFileSizeMb: 10,
      uploadAllowedImageTypes: ["image/jpeg"],
    }),
  },
})

test("collector AI prompt does not expose the canonical source", async () => {
  chatMessages = []
  const { runCollectorAi } = await import("../src/lib/collector/ai")

  const result = await runCollectorAi({
    item: {
      externalId: "web-1",
      canonicalUrl: SOURCE_URL,
      title: "采集标题",
      content: "采集正文内容",
      videoUrls: [],
    },
    options: {
      markdownEnabled: true,
      chooseBoard: false,
      choosePublishMode: false,
    },
    boards: [],
  })

  assert.ok(result)
  const systemMessage = chatMessages.find((message) => message.role === "system")?.content ?? ""
  const userMessage = chatMessages.find((message) => message.role === "user")?.content ?? ""

  assert.equal(userMessage.includes(SOURCE_URL), false)
  assert.equal(userMessage.includes("来源："), false)
  assert.match(systemMessage, /不要保留来源链接/)
  assert.match(systemMessage, /正文末尾追加来源信息/)
})

test("collector media does not append source video links to the post tail", async () => {
  const { localizeCollectorMedia } = await import("../src/lib/collector/media")

  const result = await localizeCollectorMedia({
    content: "采集正文内容",
    imageUrls: [],
    videoUrls: [VIDEO_URL],
    request: new Request("http://localhost/"),
    author: { id: 1, username: "tester" },
  })

  assert.equal(result.content, "采集正文内容")
  assert.equal(result.content.includes(VIDEO_URL), false)
  assert.equal(result.localizedCount, 0)
})
