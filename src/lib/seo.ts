import { executeAddonWaterfallHook } from "@/addons-host/runtime/hooks"

export function buildMetadataKeywords(siteKeywords: string[], ...keywordGroups: Array<Array<string | null | undefined> | string | null | undefined>) {
  const normalizedGroups = keywordGroups.flatMap((group) => {
    if (Array.isArray(group)) {
      return group
    }

    return [group]
  })

  return [...siteKeywords, ...normalizedGroups]
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .filter((item, index, items) => items.findIndex((candidate) => candidate.toLowerCase() === item.toLowerCase()) === index)
}

export function serializeJsonLd(value: unknown) {
  // Post titles and bodies are user-generated; escape "<" so a literal
  // "</script>" can never break out of the inline JSON-LD block.
  return JSON.stringify(value).replace(/</g, "\\u003c")
}

export async function buildDiscussionForumPostingJsonLd({
  title,
  description,
  text,
  publishedAt,
  dateModified,
  authorName,
  authorUrl,
  url,
  siteName,
  siteUrl,
  logoUrl,
  boardName,
  boardUrl,
  coverImageUrl,
}: {
  title: string
  description: string
  text: string
  publishedAt: string
  dateModified?: string | null
  authorName: string
  authorUrl: string
  url: string
  siteName: string
  siteUrl: string
  logoUrl?: string | null
  boardName?: string | null
  boardUrl?: string | null
  coverImageUrl?: string | null
}) {
  const [titleResult, descriptionResult] = await Promise.all([
    executeAddonWaterfallHook("seo.meta.title", title),
    executeAddonWaterfallHook("seo.meta.description", description),
  ])

  const websiteId = `${siteUrl}#website`
  const organizationId = `${siteUrl}#organization`
  const webPageId = `${url}#webpage`
  const postingId = `${url}#posting`

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": websiteId,
        url: siteUrl,
        name: siteName,
        publisher: { "@id": organizationId },
      },
      {
        "@type": "Organization",
        "@id": organizationId,
        name: siteName,
        url: siteUrl,
        ...(logoUrl ? { logo: { "@type": "ImageObject", url: logoUrl } } : {}),
      },
      {
        "@type": "WebPage",
        "@id": webPageId,
        url,
        name: titleResult.value,
        isPartOf: { "@id": websiteId },
        mainEntity: { "@id": postingId },
      },
      {
        "@type": "DiscussionForumPosting",
        "@id": postingId,
        url,
        headline: titleResult.value,
        description: descriptionResult.value,
        text: text || descriptionResult.value,
        datePublished: publishedAt,
        ...(dateModified ? { dateModified } : {}),
        author: {
          "@type": "Person",
          name: authorName,
          url: authorUrl,
        },
        publisher: { "@id": organizationId },
        mainEntityOfPage: { "@id": webPageId },
        ...(coverImageUrl ? { image: coverImageUrl } : {}),
        ...(boardName && boardUrl
          ? { isPartOf: { "@type": "Collection", name: boardName, url: boardUrl } }
          : {}),
      },
    ],
  }
}

