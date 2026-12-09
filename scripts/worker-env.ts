import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { parse as parseDotenv } from "dotenv"

const SITE_URL_ENV_KEYS = ["SITE_URL", "APP_URL", "NEXT_PUBLIC_SITE_URL"] as const

export function backfillEmptySiteUrlEnv(cwd = process.cwd()) {
  let parsed: Record<string, string>
  try {
    parsed = parseDotenv(readFileSync(resolve(cwd, ".env")))
  } catch {
    return
  }

  for (const key of SITE_URL_ENV_KEYS) {
    if (!process.env[key]?.trim() && parsed[key]?.trim()) {
      process.env[key] = parsed[key].trim()
    }
  }
}
