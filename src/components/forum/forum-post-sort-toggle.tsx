"use client"

import Link from "next/link"
import { useTranslations } from "next-intl"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { TaxonomyPostSortLinks } from "@/lib/forum-taxonomy-sort"

export function ForumPostSortToggle({ currentSort, latestHref, newHref, featuredHref }: TaxonomyPostSortLinks) {
  const t = useTranslations("community")
  return (
    <ToggleGroup
      value={[currentSort]}
      size="sm"
      spacing={1}
      aria-label={t("home.sortAria")}
      className="rounded-full border border-border bg-background p-1"
    >
      <ToggleGroupItem value="latest" nativeButton={false} render={<Link href={latestHref} />} className="rounded-full px-3">
        {t("home.latestComment")}
      </ToggleGroupItem>
      <ToggleGroupItem value="new" nativeButton={false} render={<Link href={newHref} />} className="rounded-full px-3">
        {t("home.latestPost")}
      </ToggleGroupItem>
      <ToggleGroupItem value="featured" nativeButton={false} render={<Link href={featuredHref} />} className="rounded-full px-3">
        {t("home.featuredPost")}
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
