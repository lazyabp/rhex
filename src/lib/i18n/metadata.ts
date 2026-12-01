import { getLocale } from "next-intl/server"

import { getConfiguredSiteOrigin } from "@/lib/site-origin"
import { getAvailableLocales } from "@/lib/i18n/server"
import { defaultLocale, isAppLocale, localizedPathname, type AppLocale } from "@/i18n/routing"

export async function getLocaleAlternates(pathname: string, requestedLocale?: AppLocale) {
  const resolvedLocale = requestedLocale ?? await getLocale()
  if (!isAppLocale(resolvedLocale)) {
    throw new Error(`Unsupported request locale for metadata: ${resolvedLocale}`)
  }

  const configuredOrigin = getConfiguredSiteOrigin()
  const buildLocaleUrl = (targetLocale: AppLocale) => {
    const path = localizedPathname(pathname, targetLocale)
    return configuredOrigin ? new URL(path, `${configuredOrigin}/`).toString() : path
  }

  return {
    canonical: buildLocaleUrl(resolvedLocale),
    languages: {
      "x-default": buildLocaleUrl(defaultLocale),
      ...Object.fromEntries(
        (await getAvailableLocales())
          .filter((item) => item.enabled)
          .map((item) => [item.code, buildLocaleUrl(item.code)]),
      ),
    },
  }
}
