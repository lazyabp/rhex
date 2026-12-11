import assert from "node:assert/strict"
import { mock, test } from "node:test"

mock.module("server-only", { namedExports: {} })

let enqueuedPayload: { urls: string[]; reason: string } | null = null
let enqueueOptions: { idempotencyKey?: string } | null = null

mock.module("@/lib/site-settings", {
  namedExports: {
    getSiteSettings: async () => ({
      postLinkDisplayMode: process.env.__TEST_LINK_MODE === "ID" ? "ID" : "SLUG",
    }),
  },
})

mock.module("@/lib/background-jobs", {
  namedExports: {
    BackgroundJobPermanentError: class BackgroundJobPermanentError extends Error {},
    registerBackgroundJobHandler: () => undefined,
    enqueueBackgroundJob: async (
      _name: string,
      payload: { urls: string[]; reason: string },
      options: { idempotencyKey?: string },
    ) => {
      enqueuedPayload = payload
      enqueueOptions = options
      return {}
    },
  },
})

test("indexnow uses slug path when site link mode is SLUG", async () => {
  process.env.INDEXNOW_KEY = "b54cece9af78752f2a19b73b67d46565"
  process.env.SITE_URL = "https://example.com"
  process.env.__TEST_LINK_MODE = "SLUG"
  enqueuedPayload = null
  enqueueOptions = null

  const { enqueueIndexNowPostSubmit } = await import("../src/lib/indexnow")
  await enqueueIndexNowPostSubmit(
    { id: "cm1234567890", slug: "welcome-to-rhex" },
    "create",
  )

  assert.deepEqual(enqueuedPayload?.urls, ["https://example.com/posts/welcome-to-rhex"])
})

test("indexnow uses id path when site link mode is ID", async () => {
  process.env.INDEXNOW_KEY = "b54cece9af78752f2a19b73b67d46565"
  process.env.SITE_URL = "https://example.com"
  process.env.__TEST_LINK_MODE = "ID"
  enqueuedPayload = null
  enqueueOptions = null

  const { enqueueIndexNowPostSubmit } = await import("../src/lib/indexnow")
  await enqueueIndexNowPostSubmit(
    { id: "cm1234567890", slug: "welcome-to-rhex" },
    "create",
  )

  assert.deepEqual(enqueuedPayload?.urls, ["https://example.com/posts/cm1234567890"])
  assert.ok(enqueueOptions?.idempotencyKey)
})
