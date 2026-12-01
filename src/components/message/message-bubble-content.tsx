import { memo } from "react"
import { useTranslations } from "next-intl"
import { Code2, ExternalLink, FileArchive, FileText, Files, Music4, Video, type LucideIcon } from "lucide-react"

import { MarkdownContent } from "@/components/markdown-content"
import { splitMessageContentBlocks } from "@/lib/message-media"
import type { MarkdownEmojiItem } from "@/lib/markdown-emoji"
import { cn } from "@/lib/utils"

type AccountTranslator = ReturnType<typeof useTranslations<"account">>

function resolveMessageFilePresentation(extension: string | null, t: AccountTranslator): {
  icon: LucideIcon
  label: string
} {
  switch (extension) {
    case "zip":
    case "rar":
    case "7z":
    case "tar":
    case "gz":
      return {
        icon: FileArchive,
        label: t("messages.archiveFile"),
      }
    case "pdf":
    case "doc":
    case "docx":
    case "txt":
    case "md":
    case "rtf":
      return {
        icon: FileText,
        label: t("messages.documentFile"),
      }
    case "mp3":
    case "wav":
    case "ogg":
    case "m4a":
      return {
        icon: Music4,
        label: t("messages.audioFile"),
      }
    case "mp4":
    case "mov":
    case "avi":
    case "webm":
      return {
        icon: Video,
        label: t("messages.videoFile"),
      }
    case "json":
    case "js":
    case "jsx":
    case "ts":
    case "tsx":
    case "css":
    case "html":
    case "xml":
    case "yml":
    case "yaml":
      return {
        icon: Code2,
        label: t("messages.codeFile"),
      }
    default:
      return {
        icon: Files,
        label: t("messages.genericFile"),
      }
  }
}

interface MessageBubbleContentProps {
  content: string
  html?: string
  imageOnly?: boolean
  isMine: boolean
  markdownEmojiMap: MarkdownEmojiItem[]
}

export const MessageBubbleContent = memo(function MessageBubbleContent({
  content,
  html,
  imageOnly,
  isMine,
  markdownEmojiMap,
}: MessageBubbleContentProps) {
  const t = useTranslations("account")
  const blocks = splitMessageContentBlocks(content)

  const shouldShrinkToImage = Boolean(imageOnly && blocks.length === 1 && blocks[0]?.type === "markdown")

  return (
    <div className={cn("flex min-w-0 max-w-full flex-col gap-2.5", shouldShrinkToImage && "w-fit")}>
      {blocks.map((block, index) => {
        if (block.type === "markdown") {
          return (
            <MarkdownContent
              key={`markdown-${index}`}
              content={block.content}
              html={blocks.length === 1 ? html : undefined}
              markdownEmojiMap={markdownEmojiMap}
              expandImagesWhenImageOnly
              imageOnly={blocks.length === 1 ? imageOnly : undefined}
              className={cn(
                "message-markdown [&_p]:!my-0 [&_p]:leading-6 [&_ul]:my-1.5 [&_ol]:my-1.5 [&_li]:my-0 prose-headings:my-0 prose-blockquote:my-2 prose-pre:my-2 prose-p:text-inherit prose-headings:text-inherit prose-strong:text-inherit prose-code:text-inherit prose-blockquote:text-inherit prose-li:text-inherit prose-a:text-inherit",
                shouldShrinkToImage && "w-fit",
                isMine && "text-inherit **:text-inherit [&_.md-list]:text-inherit [&_.md-task-list_.task-list-item_label]:text-inherit [&_.md-task-list_.task-list-item:has(input[type='checkbox']:checked)]:text-inherit [&_.md-callout-title]:text-inherit",
              )}
            />
          )
        }

        const presentation = resolveMessageFilePresentation(block.extension, t)
        const Icon = presentation.icon

        return (
          <a
            key={`file-${block.url}-${index}`}
            href={block.url}
            download={block.name}
            className={cn(
              "flex w-72 max-w-full min-w-0 items-center gap-3 rounded-[18px] border px-3.5 py-3 text-left transition-colors",
              isMine
                ? "border-white/15 bg-white/10 text-inherit hover:bg-white/15"
                : "border-border/80 bg-background/80 text-foreground hover:bg-accent/80",
            )}
          >
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-2xl", isMine ? "bg-white/12" : "bg-secondary text-foreground")}>
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{block.name}</span>
              <span className={cn("mt-1 flex items-center gap-2 text-xs", isMine ? "text-background/80 dark:text-primary-foreground/80" : "text-muted-foreground")}>
                <span>{presentation.label}</span>
                {block.extension ? <span className="rounded-full border border-current/15 px-2 py-0.5 font-medium uppercase">{block.extension}</span> : null}
              </span>
            </span>
            <ExternalLink className={cn("h-4 w-4 shrink-0", isMine ? "text-background/75 dark:text-primary-foreground/75" : "text-muted-foreground")} />
          </a>
        )
      })}
    </div>
  )
})
