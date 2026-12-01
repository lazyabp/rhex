"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ThumbsUp } from "lucide-react"

import { toast } from "@/components/ui/toast"
import { useTranslations } from "next-intl"

interface CommentLikeButtonProps {
  commentId: string
  initialCount: number
  initialLiked?: boolean
}

export function CommentLikeButton({ commentId, initialCount, initialLiked = false }: CommentLikeButtonProps) {
  const t = useTranslations("community")
  const router = useRouter()
  const [count, setCount] = useState(initialCount)
  const [liked, setLiked] = useState(initialLiked)
  const [isPending, startTransition] = useTransition()

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        title={liked ? t("comment.unlike") : t("comment.like")}
        aria-label={liked ? t("comment.unlike") : t("comment.like")}
        disabled={isPending}
        className={liked ? "inline-flex items-center gap-1 text-primary" : "inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"}
        onClick={() => {
          startTransition(async () => {
            const response = await fetch("/api/comments/like", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ commentId }),
            })
            const result = await response.json()
            if (!response.ok) {
              toast.error(result.message ?? t("comment.likeFailed"), t("comment.likeActionFailed"))
              return
            }
            const nextLiked = Boolean(result.data?.liked)
            setLiked(nextLiked)
            setCount((current) => current + (nextLiked ? 1 : -1))
            router.refresh()
            toast.success(result.message ?? (nextLiked ? t("comment.likeSuccess") : t("comment.unlikeSuccess")), nextLiked ? t("comment.likeSuccess") : t("comment.unlikeSuccess"))
          })
        }}
      >
        <ThumbsUp className="h-4 w-4" />
      </button>
      {count > 0 ? <span>{count}</span> : null}
    </div>
  )
}
