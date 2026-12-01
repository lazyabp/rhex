import { useLocale } from "next-intl"

import en from "@/i18n/messages/interactivePages.en"
import zhCN from "@/i18n/messages/interactivePages.zh-CN"

export function getInteractivePageMessages(locale: string) {
  return locale === "en" ? en : zhCN
}

export function useInteractivePageMessages() {
  return getInteractivePageMessages(useLocale())
}

export function formatInteractivePageMessage(template: string, values: Record<string, string | number>) {
  return template.replace(/\{([A-Za-z][\w]*)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder))
}
