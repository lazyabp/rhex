const TELEGRAM_MESSAGE_LIMIT = 4096
const TELEGRAM_CAPTION_LIMIT = 1024

export function truncateTelegramText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+$/g, "")
  if (normalized.length <= maxLength) {
    return normalized
  }
  if (maxLength <= 1) {
    return normalized.slice(0, maxLength)
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`
}

export function buildTelegramPostMessage(input: {
  title: string
  content: string
  authorName: string
  postUrl: string
  coverUrl?: string | null
}) {
  const hasCover = Boolean(input.coverUrl)
  const limit = hasCover ? TELEGRAM_CAPTION_LIMIT : TELEGRAM_MESSAGE_LIMIT
  const title = truncateTelegramText(input.title.trim() || "未命名帖子", hasCover ? 180 : 500)
  const authorName = truncateTelegramText(input.authorName.trim() || "匿名会员", 80)
  const postUrl = input.postUrl.trim()
  const header = [`标题：${title}`, `作者：${authorName}`, `原帖：${postUrl}`].filter(Boolean).join("\n")
  const available = Math.max(0, limit - header.length - 2)
  const excerpt = truncateTelegramText(input.content.trim(), available)

  return {
    text: truncateTelegramText([header, excerpt].filter(Boolean).join("\n\n"), limit),
  }
}
