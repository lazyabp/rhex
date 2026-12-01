"use client"

import { Palette, Settings2 } from "lucide-react"
import { ArrowDownUp, Compass, ExternalLink, EyeOff, MessageSquareText, Sparkles, type LucideIcon } from "lucide-react"
import { useState, useSyncExternalStore } from "react"

import { CustomThemeModal } from "@/components/custom-theme-modal"
import {
  DEFAULT_BROWSING_PREFERENCES,
  readBrowsingPreferencesSnapshot,
  subscribeBrowsingPreferences,
  updateBrowsingPreferences,
} from "@/lib/browsing-preferences"
import { DEFAULT_THEME_LOCAL_SETTINGS_SNAPSHOT, readThemeLocalSettingsSnapshot, subscribeThemeSettings } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { useTranslations } from "next-intl"

export function BrowsingSettingsPanel() {
  const t = useTranslations("member")
  const preferences = useSyncExternalStore(
    subscribeBrowsingPreferences,
    readBrowsingPreferencesSnapshot,
    () => DEFAULT_BROWSING_PREFERENCES,
  )
  const [themeModalOpen, setThemeModalOpen] = useState(false)
  const themeSettings = useSyncExternalStore(
    subscribeThemeSettings,
    readThemeLocalSettingsSnapshot,
    () => DEFAULT_THEME_LOCAL_SETTINGS_SNAPSHOT,
  )
  const customTypography = themeSettings.customThemeConfig.typography
  const customFontLabel = customTypography.fontFamily.split(",")[0]?.replace(/["']/g, "").trim() || t("profile.defaultFont")
  const customThemeSummary = themeSettings.preset === "custom"
    ? `${t("profile.enabled")} · ${themeSettings.preference === "system" ? t("browsing.followSystem") : themeSettings.preference === "dark" ? t("browsing.dark") : t("browsing.light")} / ${customFontLabel} / ${customTypography.fontSize}`
    : t("profile.notEnabled")

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-300">
            <Compass className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold">{t("browsing.title")}</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{t("browsing.localHint")}</p>
          </div>
        </div>

        <div className="space-y-3">
          <PreferenceRow
            icon={EyeOff}
            title={t("browsing.titleReadMark")}
            description={t("browsing.readMarkDescription")}
            checked={preferences.dimReadPostTitles}
            onChange={(checked) => updateBrowsingPreferences({ dimReadPostTitles: checked })}
          />
          <PreferenceRow
            icon={ExternalLink}
            title={t("browsing.titleNewTab")}
            description={t("browsing.newTabDescription")}
            checked={preferences.openPostLinksInNewTab}
            onChange={(checked) => updateBrowsingPreferences({ openPostLinksInNewTab: checked })}
          />
          <ChoiceRow
            icon={MessageSquareText}
            title={t("browsing.titleCommentView")}
            description={t("browsing.commentViewDescription")}
            value={preferences.commentThreadDisplayMode}
            options={[
              { value: "tree", label: t("browsing.tree") },
              { value: "flat", label: t("browsing.flat") },
            ]}
            onChange={(value) => updateBrowsingPreferences({ commentThreadDisplayMode: value })}
          />
          <ChoiceRow
            icon={ArrowDownUp}
            title={t("browsing.commentSort")}
            description={t("browsing.commentDescription")}
            value={preferences.commentThreadSort}
            options={[
              { value: "oldest", label: t("browsing.oldest") },
              { value: "newest", label: t("browsing.newest") },
            ]}
            onChange={(value) => updateBrowsingPreferences({ commentThreadSort: value })}
          />
          <ChoiceRow
            icon={Sparkles}
            title={t("browsing.rewardTitle")}
            description={t("browsing.rewardDescription")}
            value={preferences.rewardPoolIntroAnimationMode}
            options={[
              { value: "always", label: t("browsing.rewardAlways") },
              { value: "once-per-tab", label: t("browsing.rewardOnce") },
              { value: "never", label: t("browsing.rewardNever") },
            ]}
            onChange={(value) => updateBrowsingPreferences({ rewardPoolIntroAnimationMode: value })}
          />
          <ActionRow
            icon={Palette}
            title={t("browsing.customTheme")}
            description={t("browsing.themeDescription")}
            summary={customThemeSummary}
            actionLabel={t("browsing.openSettings")}
            onAction={() => setThemeModalOpen(true)}
          />
        </div>
      </div>
      <CustomThemeModal open={themeModalOpen} onClose={() => setThemeModalOpen(false)} />
    </>
  )
}

function ChoiceRow<T extends string>({
  icon: Icon,
  title,
  description,
  value,
  options,
  onChange,
}: {
  icon: LucideIcon
  title: string
  description: string
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/20 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium">{title}</div>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">{description}</p>
        </div>
      </div>

      <div className="flex w-full flex-wrap justify-start gap-2 pl-11 sm:w-auto sm:shrink-0 sm:justify-end sm:pl-0">
        {options.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => onChange(item.value)}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-full px-3 text-xs font-medium transition-colors",
              item.value === value
                ? "bg-foreground text-background"
                : "border border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function PreferenceRow({
  icon: Icon,
  title,
  description,
  checked,
  onChange,
}: {
  icon: LucideIcon
  title: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const t = useTranslations("member")
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-border bg-secondary/20 px-4 py-3 transition-colors hover:bg-accent/40">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium">{title}</div>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">{description}</p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={(event) => {
          event.preventDefault()
          onChange(!checked)
        }}
        className={cn(
          "inline-flex h-8 shrink-0 items-center rounded-full px-3 text-xs font-medium transition-colors",
          checked
            ? "bg-foreground text-background"
            : "border border-border bg-background text-muted-foreground",
        )}
      >
        {checked ? t("profile.enabled") : t("profile.disabled")}
      </button>
    </label>
  )
}

function ActionRow({
  icon: Icon,
  title,
  description,
  summary,
  actionLabel,
  onAction,
}: {
  icon: LucideIcon
  title: string
  description: string
  summary: string
  actionLabel: string
  onAction: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-secondary/20 px-4 py-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-sm font-medium">{title}</div>
            <span className="rounded-full bg-background px-2 py-0.5 text-[10px] text-muted-foreground">{summary}</span>
          </div>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">{description}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onAction}
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
      >
        <Settings2 className="h-3.5 w-3.5" />
        <span>{actionLabel}</span>
      </button>
    </div>
  )
}
