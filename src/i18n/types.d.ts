import type en from "@/i18n/messages/en"
import type { AppLocale } from "@/i18n/routing"

declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale
    Messages: typeof en
  }
}
