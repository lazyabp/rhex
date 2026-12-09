import { Send } from "lucide-react"

import type { TelegramContactSettings } from "@/lib/site-header-app-links"

export function HeaderTelegramContact({ contact }: { contact?: TelegramContactSettings | null }) {
  if (!contact?.enabled || !contact.url) {
    return null
  }

  const label = contact.label.trim() || "TG"
  const isNativeScheme = /^tg:\/\//i.test(contact.url)

  return (
    <a
      href={contact.url}
      target={isNativeScheme ? undefined : "_blank"}
      rel={isNativeScheme ? undefined : "noreferrer noopener"}
      aria-label={`TG 联系方式：${contact.url}`}
      title={`TG 联系方式：${contact.url}`}
      className="inline-flex h-9 max-w-36 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
    >
      <Send className="size-4 shrink-0" aria-hidden="true" />
      <span className="hidden max-w-24 truncate sm:inline">{label}</span>
    </a>
  )
}
