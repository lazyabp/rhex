import assert from "node:assert/strict"
import { mock, test } from "node:test"

mock.module("server-only", { namedExports: {} })

type EnqueueCall = {
  payload: { urls: string[]; reason: string } | null
  options: { idempotencyKey?: string } | null
}

const capturedState: EnqueueCall = { payload: null, options: null }

function captured(): EnqueueCall {
  return capturedState
}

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
      capturedState.payload = payload
      capturedState.options = options
      return {}
    },
  },
})

test("indexnow uses slug path when site link mode is SLUG", async () => {
  process.env.INDEXNOW_KEY = "b54cece9af78752f2a19b73b67d46565"
  process.env.SITE_URL = "https://example.com"
  process.env.__TEST_LINK_MODE = "SLUG"
  capturedState.payload = null
  capturedState.options = null

  const { enqueueIndexNowPostSubmit } = await import("../src/lib/indexnow")
  await enqueueIndexNowPostSubmit(
    { id: "cm1234567890", slug: "welcome-to-rhex" },
    "create",
  )

  assert.deepEqual(captured().payload?.urls, ["https://example.com/posts/welcome-to-rhex"])
})

test("indexnow uses id path when site link mode is ID", async () => {
  process.env.INDEXNOW_KEY = "b54cece9af78752f2a19b73b67d46565"
  process.env.SITE_URL = "https://example.com"
  process.env.__TEST_LINK_MODE = "ID"
  capturedState.payload = null
  capturedState.options = null

  const { enqueueIndexNowPostSubmit } = await import("../src/lib/indexnow")
  await enqueueIndexNowPostSubmit(
    { id: "cm1234567890", slug: "welcome-to-rhex" },
    "create",
  )

  assert.deepEqual(captured().payload?.urls, ["https://example.com/posts/cm1234567890"])
  assert.ok(captured().options?.idempotencyKey)
})
