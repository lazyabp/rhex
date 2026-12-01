import assert from "node:assert/strict"
import test from "node:test"

import en from "../src/i18n/messages/en"
import zhCN from "../src/i18n/messages/zh-CN"

type MessageTree = {
  [key: string]: string | MessageTree
}

function flattenMessages(messages: MessageTree, prefix = ""): Map<string, string> {
  const flattened = new Map<string, string>()

  for (const [key, value] of Object.entries(messages)) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    if (typeof value === "string") {
      flattened.set(fullKey, value)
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

test("English and Chinese catalogs contain matching keys and interpolation placeholders", () => {
  const english = flattenMessages(en)
  const chinese = flattenMessages(zhCN)

  assert.deepEqual([...english.keys()].sort(), [...chinese.keys()].sort())

  for (const [key, englishValue] of english) {
    assert.deepEqual(placeholders(englishValue), placeholders(chinese.get(key) ?? ""), `placeholder mismatch for ${key}`)
  }
})
