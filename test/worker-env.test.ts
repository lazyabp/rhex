import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import { backfillEmptySiteUrlEnv } from "../scripts/worker-env"

const SITE_URL_KEYS = ["SITE_URL", "APP_URL", "NEXT_PUBLIC_SITE_URL"] as const

function withEnvSnapshot(run: () => void) {
  const original = new Map(SITE_URL_KEYS.map((key) => [key, process.env[key]]))
  try {
    run()
  } finally {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test("worker backfills empty site URL variables from .env", () => {
  const cwd = mkdtempSync(join(tmpdir(), "rhex-worker-env-"))
  writeFileSync(join(cwd, ".env"), [
    "SITE_URL=https://site.example",
    "APP_URL=https://app.example",
    "NEXT_PUBLIC_SITE_URL=https://public.example",
  ].join("\n"))

  withEnvSnapshot(() => {
    process.env.SITE_URL = ""
    process.env.APP_URL = "   "
    delete process.env.NEXT_PUBLIC_SITE_URL

    backfillEmptySiteUrlEnv(cwd)

    assert.equal(process.env.SITE_URL, "https://site.example")
    assert.equal(process.env.APP_URL, "https://app.example")
    assert.equal(process.env.NEXT_PUBLIC_SITE_URL, "https://public.example")
  })

  rmSync(cwd, { force: true, recursive: true })
})

test("worker keeps explicitly configured site URL variables", () => {
  const cwd = mkdtempSync(join(tmpdir(), "rhex-worker-env-"))
  writeFileSync(join(cwd, ".env"), "SITE_URL=https://from-dot-env.example\nAPP_URL=https://app.example")

  withEnvSnapshot(() => {
    process.env.SITE_URL = "https://from-runtime.example"
    process.env.APP_URL = ""

    backfillEmptySiteUrlEnv(cwd)

    assert.equal(process.env.SITE_URL, "https://from-runtime.example")
    assert.equal(process.env.APP_URL, "https://app.example")
  })

  rmSync(cwd, { force: true, recursive: true })
})
