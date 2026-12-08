import assert from "node:assert/strict"
import test from "node:test"

import { getPostIntervalWaitSeconds } from "../src/lib/post-create-service"

const NOW = 1_800_000_000_000

test("post interval blocks a recent post but respects the skip switch", () => {
  const lastPostAt = new Date(NOW - 10_000)

  assert.equal(getPostIntervalWaitSeconds({
    lastPostAt,
    intervalSeconds: 60,
    now: NOW,
  }), 50)

  assert.equal(getPostIntervalWaitSeconds({
    lastPostAt,
    intervalSeconds: 60,
    now: NOW,
    skip: true,
  }), 0)
})

test("post interval is disabled when no previous post or no interval", () => {
  assert.equal(getPostIntervalWaitSeconds({
    lastPostAt: null,
    intervalSeconds: 60,
    now: NOW,
  }), 0)

  assert.equal(getPostIntervalWaitSeconds({
    lastPostAt: new Date(NOW - 10_000),
    intervalSeconds: 0,
    now: NOW,
  }), 0)

  assert.equal(getPostIntervalWaitSeconds({
    lastPostAt: new Date(NOW - 120_000),
    intervalSeconds: 60,
    now: NOW,
  }), 0)
})
