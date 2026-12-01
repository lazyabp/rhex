export const supportedLocales = ["zh-CN", "en"] as const
export type AppLocale = (typeof supportedLocales)[number]

export const defaultLocale: AppLocale = "zh-CN"
export const localeCookieName = "rhex_locale"

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === "string" && supportedLocales.some((locale) => locale === value)
}

export function parseLocalePathname(pathname: string) {
  const firstSegment = pathname.split("/")[1]
  if (!isAppLocale(firstSegment)) {
    return { locale: null, pathname }
  }

  return {
    locale: firstSegment,
    pathname: pathname.slice(firstSegment.length + 1) || "/",
  }
}

export function localizedPathname(pathname: string, locale: AppLocale) {
  const normalizedPathname = pathname.startsWith("/") ? pathname : `/${pathname}`
  const prefixedLocale = supportedLocales.find((supportedLocale) => (
    normalizedPathname === `/${supportedLocale}`
    || normalizedPathname.startsWith(`/${supportedLocale}/`)
  ))
  const pathWithoutLocale = prefixedLocale
    ? normalizedPathname.slice(prefixedLocale.length + 1) || "/"
    : normalizedPathname

  if (locale === defaultLocale) {
    return pathWithoutLocale
  }

  return pathWithoutLocale === "/" ? `/${locale}` : `/${locale}${pathWithoutLocale}`
}
