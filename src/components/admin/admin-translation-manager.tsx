"use client"

import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { defaultLocale, isAppLocale, supportedLocales, type AppLocale } from "@/i18n/routing"

type LocaleItem = {
  code: AppLocale
  displayName: string
  enabled: boolean
  isDefault: boolean
  sortOrder: number
}

type TranslationStatus = "MISSING" | "NEEDS_REVIEW" | "DRAFT" | "REVIEWED"
type TranslationEntry = {
  namespace: string
  key: string
  source: string
  sourceHash: string
  translation: string
  status: TranslationStatus
}
type ApiResult<T> = {
  code: number
  message?: string
  data?: T
}
type SiteTextField =
  | "siteName"
  | "siteSlogan"
  | "siteDescription"
  | "siteLogoText"
  | "siteSeoKeywords"
  | "pointName"
  | "footerCopyrightText"
  | "friendLinkAnnouncement"
type SiteTextValues = Record<SiteTextField, string>

const siteTextFields: Array<{ key: SiteTextField; label: string }> = [
  { key: "siteName", label: "站点名称" },
  { key: "siteSlogan", label: "站点标语" },
  { key: "siteDescription", label: "站点描述" },
  { key: "siteLogoText", label: "Logo 文字" },
  { key: "siteSeoKeywords", label: "SEO 关键词（逗号分隔）" },
  { key: "pointName", label: "积分名称" },
  { key: "footerCopyrightText", label: "页脚版权信息" },
  { key: "friendLinkAnnouncement", label: "友情链接说明" },
]

const statusLabels: Record<TranslationStatus, string> = {
  MISSING: "缺失",
  NEEDS_REVIEW: "待复核",
  DRAFT: "草稿",
  REVIEWED: "已审核",
}

async function readApiResult<T>(response: Response) {
  const result = await response.json() as ApiResult<T>
  if (!response.ok || result.code !== 0 || !result.data) {
    throw new Error(result.message ?? "请求失败")
  }
  return result.data
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "操作失败，请重试。"
}

export function AdminTranslationManager() {
  const [locales, setLocales] = useState<LocaleItem[]>([])
  const [selectedLocale, setSelectedLocale] = useState<AppLocale>("en")
  const [entries, setEntries] = useState<TranslationEntry[]>([])
  const [siteSource, setSiteSource] = useState<SiteTextValues | null>(null)
  const [siteTranslation, setSiteTranslation] = useState<SiteTextValues | null>(null)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<TranslationStatus | "ALL">("ALL")
  const [loadingLocales, setLoadingLocales] = useState(true)
  const [loadingEntries, setLoadingEntries] = useState(false)
  const [savingLocales, setSavingLocales] = useState(false)
  const [savingEntries, setSavingEntries] = useState(false)
  const [loadingSiteText, setLoadingSiteText] = useState(false)
  const [savingSiteText, setSavingSiteText] = useState(false)

  useEffect(() => {
    let active = true
    async function loadLocales() {
      try {
        const response = await fetch("/api/admin/locales", { cache: "no-store" })
        const data = await readApiResult<{ locales: LocaleItem[] }>(response)
        if (active) {
          setLocales(data.locales)
        }
      } catch (error) {
        console.error("Failed to load locale settings", error)
        toast.error(getErrorMessage(error))
      } finally {
        if (active) {
          setLoadingLocales(false)
        }
      }
    }

    void loadLocales()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    async function loadEntries() {
      setLoadingEntries(true)
      try {
        const response = await fetch(`/api/admin/translations?locale=${encodeURIComponent(selectedLocale)}`, {
          cache: "no-store",
        })
        const data = await readApiResult<{ entries: TranslationEntry[] }>(response)
        if (active) {
          setEntries(data.entries)
        }
      } catch (error) {
        console.error("Failed to load translations", error)
        toast.error(getErrorMessage(error))
      } finally {
        if (active) {
          setLoadingEntries(false)
        }
      }
    }

    void loadEntries()
    return () => {
      active = false
    }
  }, [selectedLocale])

  useEffect(() => {
    let active = true
    async function loadSiteText() {
      setLoadingSiteText(true)
      try {
        const response = await fetch(`/api/admin/site-setting-translations?locale=${encodeURIComponent(selectedLocale)}`, {
          cache: "no-store",
        })
        const data = await readApiResult<{ source: SiteTextValues; translation: SiteTextValues }>(response)
        if (active) {
          setSiteSource(data.source)
          setSiteTranslation(data.translation)
        }
      } catch (error) {
        console.error("Failed to load localized site settings", error)
        toast.error(getErrorMessage(error))
      } finally {
        if (active) {
          setLoadingSiteText(false)
        }
      }
    }

    void loadSiteText()
    return () => {
      active = false
    }
  }, [selectedLocale])

  const visibleEntries = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase()
    return entries.filter((entry) => {
      const matchesStatus = statusFilter === "ALL" || entry.status === statusFilter
      const matchesSearch = !normalizedSearch
        || `${entry.namespace}.${entry.key} ${entry.source} ${entry.translation}`.toLocaleLowerCase().includes(normalizedSearch)
      return matchesStatus && matchesSearch
    })
  }, [entries, search, statusFilter])

  const reviewedCount = entries.filter((entry) => entry.status === "REVIEWED" && entry.translation.trim()).length

  async function saveLocaleSettings() {
    setSavingLocales(true)
    try {
      const response = await fetch("/api/admin/locales", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locales }),
      })
      const data = await readApiResult<{ locales: LocaleItem[] }>(response)
      setLocales(data.locales)
      toast.success("语言设置已保存")
    } catch (error) {
      console.error("Failed to save locale settings", error)
      toast.error(getErrorMessage(error))
    } finally {
      setSavingLocales(false)
    }
  }

  function updateEntry(index: number, patch: Partial<TranslationEntry>) {
    setEntries((current) => current.map((entry, entryIndex) => (
      entryIndex === index ? { ...entry, ...patch } : entry
    )))
  }

  async function saveTranslations(items = entries) {
    setSavingEntries(true)
    try {
      const payloadEntries = items
        .filter((entry) => entry.translation.trim() || entry.status !== "MISSING")
        .map((entry) => ({
          namespace: entry.namespace,
          key: entry.key,
          value: entry.translation,
          sourceHash: entry.sourceHash,
          status: entry.status === "REVIEWED" ? "REVIEWED" as const : "DRAFT" as const,
        }))
      const response = await fetch("/api/admin/translations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: selectedLocale, entries: payloadEntries }),
      })
      const data = await readApiResult<{ entries: TranslationEntry[] }>(response)
      setEntries(data.entries)
      toast.success("翻译已保存")
    } catch (error) {
      console.error("Failed to save translations", error)
      toast.error(getErrorMessage(error))
    } finally {
      setSavingEntries(false)
    }
  }

  async function saveSiteText() {
    if (!siteTranslation) {
      return
    }

    setSavingSiteText(true)
    try {
      const response = await fetch("/api/admin/site-setting-translations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: selectedLocale, translation: siteTranslation }),
      })
      await readApiResult<{ saved: boolean }>(response)
      toast.success("站点内容翻译已保存")
    } catch (error) {
      console.error("Failed to save localized site settings", error)
      toast.error(getErrorMessage(error))
    } finally {
      setSavingSiteText(false)
    }
  }

  function exportTranslations() {
    const content = JSON.stringify({
      locale: selectedLocale,
      exportedAt: new Date().toISOString(),
      entries: entries.map(({ namespace, key, source, sourceHash, translation, status }) => ({
        namespace,
        key,
        source,
        sourceHash,
        value: translation,
        status: status === "REVIEWED" ? "REVIEWED" : "DRAFT",
      })),
    }, null, 2)
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `translations-${selectedLocale}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function importTranslations(file: File | undefined) {
    if (!file) {
      return
    }

    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("导入文件格式无效")
      }

      const imported = parsed as { locale?: unknown; entries?: unknown }
      if (imported.locale !== selectedLocale || !Array.isArray(imported.entries)) {
        throw new Error("导入文件语言与当前选择不一致")
      }

      const importedEntries: TranslationEntry[] = imported.entries.map((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error("导入条目格式无效")
        }

        const entry = item as Record<string, unknown>
        if (
          typeof entry.namespace !== "string"
          || typeof entry.key !== "string"
          || typeof entry.value !== "string"
          || typeof entry.sourceHash !== "string"
          || (entry.status !== "DRAFT" && entry.status !== "REVIEWED")
        ) {
          throw new Error("导入条目格式无效")
        }

        return {
          namespace: entry.namespace,
          key: entry.key,
          source: typeof entry.source === "string" ? entry.source : "",
          sourceHash: entry.sourceHash,
          translation: entry.value,
          status: entry.status,
        }
      })
      await saveTranslations(importedEntries)
    } catch (error) {
      console.error("Failed to import translations", error)
      toast.error(getErrorMessage(error))
    }
  }

  if (loadingLocales) {
    return <p className="text-sm text-muted-foreground">正在加载语言配置...</p>
  }

  return (
    <div className="space-y-6">
      <label className="flex items-center gap-2 text-sm">
        当前编辑语言
        <select
          className="h-9 rounded-md border bg-background px-2"
          onChange={(event) => {
            const value = event.currentTarget.value
            if (isAppLocale(value) && value !== defaultLocale) {
              setSelectedLocale(value)
            }
          }}
          value={selectedLocale}
        >
          {supportedLocales.filter((locale) => locale !== defaultLocale).map((locale) => (
            <option key={locale} value={locale}>{locales.find((item) => item.code === locale)?.displayName ?? locale}</option>
          ))}
        </select>
      </label>

      <section className="rounded-xl border bg-card p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">站点内容翻译</h2>
            <p className="mt-1 text-sm text-muted-foreground">留空的字段会回退到简体中文。富文本字段仍按现有安全渲染流程输出。</p>
          </div>
          <Button type="button" onClick={() => void saveSiteText()} disabled={savingSiteText || loadingSiteText || !siteTranslation}>
            {savingSiteText ? "保存中..." : "保存站点翻译"}
          </Button>
        </div>
        {loadingSiteText || !siteSource || !siteTranslation ? (
          <p className="py-6 text-center text-sm text-muted-foreground">正在加载站点内容...</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {siteTextFields.map(({ key, label }) => (
              <label key={key} className="space-y-2 text-sm">
                <span className="font-medium">{label}</span>
                <div className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">{siteSource[key] || "（空）"}</div>
                <textarea
                  aria-label={`${label}译文`}
                  className="min-h-20 w-full rounded-md border bg-background p-2"
                  onChange={(event) => {
                    const value = event.currentTarget.value
                    setSiteTranslation((current) => current ? { ...current, [key]: value } : current)
                  }}
                  value={siteTranslation[key]}
                />
              </label>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border bg-card p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">语言管理</h2>
            <p className="mt-1 text-sm text-muted-foreground">默认语言固定为简体中文；停用的语言无法通过语言前缀访问。</p>
          </div>
          <Button type="button" onClick={() => void saveLocaleSettings()} disabled={savingLocales}>
            {savingLocales ? "保存中..." : "保存语言设置"}
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {locales.map((item) => (
            <div key={item.code} className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div>
                <p className="text-xs text-muted-foreground">{item.code}{item.isDefault ? " · 默认语言" : ""}</p>
                <Input
                  aria-label={`${item.code}显示名称`}
                  className="mt-2 h-8"
                  maxLength={60}
                  onChange={(event) => {
                    const displayName = event.currentTarget.value
                    setLocales((current) => current.map((locale) => (
                      locale.code === item.code ? { ...locale, displayName } : locale
                    )))
                  }}
                  value={item.displayName}
                />
                <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  排序
                  <input
                    aria-label={`${item.code}排序`}
                    className="h-7 w-16 rounded-md border bg-background px-2 text-sm text-foreground"
                    max={1000}
                    min={0}
                    onChange={(event) => {
                      const sortOrder = Number(event.currentTarget.value)
                      setLocales((current) => current.map((locale) => (
                        locale.code === item.code ? { ...locale, sortOrder } : locale
                      )))
                    }}
                    type="number"
                    value={item.sortOrder}
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={item.enabled}
                  disabled={item.isDefault}
                  onChange={(event) => {
                    const enabled = event.currentTarget.checked
                    setLocales((current) => current.map((locale) => (
                      locale.code === item.code ? { ...locale, enabled } : locale
                    )))
                  }}
                />
                启用
              </label>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">UI 翻译工作台</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              已审核 {reviewedCount} / {entries.length} 条。仅当前源文案版本已审核的译文会展示在前台。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={exportTranslations}>导出 JSON</Button>
            <label className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm hover:bg-muted">
              导入 JSON
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(event) => {
                  void importTranslations(event.currentTarget.files?.[0])
                  event.currentTarget.value = ""
                }}
              />
            </label>
            <Button type="button" onClick={() => void saveTranslations()} disabled={savingEntries || loadingEntries}>
              {savingEntries ? "保存中..." : "保存翻译"}
            </Button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            className="max-w-sm"
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder="搜索 key、源文案或译文"
            value={search}
          />
          <select
            aria-label="按翻译状态筛选"
            className="h-9 rounded-md border bg-background px-2 text-sm"
            onChange={(event) => setStatusFilter(event.currentTarget.value as TranslationStatus | "ALL")}
            value={statusFilter}
          >
            <option value="ALL">全部状态</option>
            {Object.entries(statusLabels).map(([status, label]) => (
              <option key={status} value={status}>{label}</option>
            ))}
          </select>
        </div>

        {loadingEntries ? (
          <p className="py-8 text-center text-sm text-muted-foreground">正在加载翻译...</p>
        ) : visibleEntries.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">没有符合条件的翻译条目。</p>
        ) : (
          <div className="space-y-4">
            {visibleEntries.map((entry) => {
              const entryIndex = entries.indexOf(entry)
              return (
                <div key={`${entry.namespace}:${entry.key}`} className="grid gap-3 rounded-lg border p-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="space-y-2">
                    <code className="break-all text-xs text-muted-foreground">{entry.namespace}.{entry.key}</code>
                    <p className="whitespace-pre-wrap text-sm">{entry.source}</p>
                    <span className="inline-flex rounded-full border px-2 py-0.5 text-xs">{statusLabels[entry.status]}</span>
                  </div>
                  <textarea
                    aria-label={`译文：${entry.namespace}.${entry.key}`}
                    className="min-h-24 w-full resize-y rounded-md border bg-background p-2 text-sm"
                    onChange={(event) => updateEntry(entryIndex, {
                      translation: event.currentTarget.value,
                      status: event.currentTarget.value.trim() ? "DRAFT" : "MISSING",
                    })}
                    value={entry.translation}
                  />
                  <div className="flex items-start gap-2">
                    <select
                      aria-label={`审核状态：${entry.namespace}.${entry.key}`}
                      className="h-9 rounded-md border bg-background px-2 text-sm"
                      onChange={(event) => updateEntry(entryIndex, {
                        status: event.currentTarget.value as "DRAFT" | "REVIEWED",
                      })}
                      value={entry.status === "REVIEWED" ? "REVIEWED" : "DRAFT"}
                    >
                      <option value="DRAFT">草稿</option>
                      <option value="REVIEWED" disabled={!entry.translation.trim()}>已审核</option>
                    </select>
                    <p className="break-all text-xs text-muted-foreground">源版本：{entry.sourceHash.slice(0, 12)}</p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
