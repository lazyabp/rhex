import { getRequestConfig } from "next-intl/server"
import { headers } from "next/headers"

import { getLocaleMessages } from "@/lib/i18n/server"
import { RHEX_LOCALE_HEADER } from "@/lib/request-context-headers"
import { defaultLocale, isAppLocale } from "@/i18n/routing"

export default getRequestConfig(async () => {
  const requestHeaders = await headers()
  const requestedLocale = requestHeaders.get(RHEX_LOCALE_HEADER)
  const locale = isAppLocale(requestedLocale) ? requestedLocale : defaultLocale

  return {
    locale,
    messages: await getLocaleMessages(locale),
  }
})
