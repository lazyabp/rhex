import assert from "node:assert/strict"
import test from "node:test"

import en from "../src/i18n/messages/interactivePages.en"
import zhCN from "../src/i18n/messages/interactivePages.zh-CN"

type MessageTree = {
  [key: string]: string | MessageTree | Array<string | MessageTree>
}

function flattenMessages(messages: MessageTree, prefix = ""): Map<string, string> {
  const flattened = new Map<string, string>()

  for (const [key, value] of Object.entries(messages)) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    if (typeof value === "string") {
      flattened.set(fullKey, value)
    } else if (Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (typeof entry === "string") {
          flattened.set(`${fullKey}.${index}`, entry)
          return
        }
        for (const [nestedKey, nestedValue] of flattenMessages(entry, `${fullKey}.${index}`)) {
          flattened.set(nestedKey, nestedValue)
        }
      })
    } else {
      for (const [nestedKey, nestedValue] of flattenMessages(value, fullKey)) {
        flattened.set(nestedKey, nestedValue)
      }
    }
  }

  return flattened
}

function placeholders(value: string) {
  return [...new Set([...value.matchAll(/\{([A-Za-z][\w]*)/g)].map((match) => match[1]))].sort()
}

test("interactive page catalogs contain matching keys and interpolation placeholders", () => {
  const english = flattenMessages(en)
  const chinese = flattenMessages(zhCN)

  assert.deepEqual([...english.keys()].sort(), [...chinese.keys()].sort())

  for (const [key, englishValue] of english) {
    assert.deepEqual(placeholders(englishValue), placeholders(chinese.get(key) ?? ""), `placeholder mismatch for ${key}`)
  }
})
