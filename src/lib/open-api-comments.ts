import { apiError, type JsonObject } from "@/lib/api-route"

export const MAX_OPEN_API_COMMENTS_PER_REQUEST = 50

export interface OpenApiCommentInput {
  content: string
  parentId?: number
  replyToCommentId?: string
  replyToUserName?: string
  privateRecipientUserId?: number
  useAnonymousIdentity?: boolean
  commentView?: "tree" | "flat"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function readPositiveInteger(value: unknown, name: string) {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? "").trim(), 10)
  if (!Number.isInteger(parsed) || parsed < 1) {
    apiError(400, `${name} 必须是正整数`)
  }
  return parsed
}

export function normalizeOpenApiCommentInputs(body: JsonObject): OpenApiCommentInput[] {
  if (body.comments === undefined) {
    if (typeof body.content !== "string" || !body.content.trim()) {
      apiError(400, "缺少评论内容")
    }
    return [{ content: body.content }]
  }

  if (!Array.isArray(body.comments) || body.comments.length === 0) {
    apiError(400, "comments 必须是非空数组")
  }
  if (body.comments.length > MAX_OPEN_API_COMMENTS_PER_REQUEST) {
    apiError(400, `单次最多提交 ${MAX_OPEN_API_COMMENTS_PER_REQUEST} 条评论`)
  }

  return body.comments.map((item, index) => {
    const label = `第 ${index + 1} 条评论`
    if (typeof item === "string") {
      if (!item.trim()) apiError(400, `${label}内容不能为空`)
      return { content: item }
    }
    if (!isRecord(item) || typeof item.content !== "string" || !item.content.trim()) {
      apiError(400, `${label}的 content 必须是非空字符串`)
    }

    const input: OpenApiCommentInput = { content: item.content }
    if (item.parentId !== undefined && item.parentId !== null && item.parentId !== "") {
      input.parentId = readPositiveInteger(item.parentId, `${label}的 parentId`)
    }
    if (item.replyToCommentId !== undefined && item.replyToCommentId !== null && item.replyToCommentId !== "") {
      if (typeof item.replyToCommentId !== "string" || !item.replyToCommentId.trim()) {
        apiError(400, `${label}的 replyToCommentId 必须是字符串`)
      }
      input.replyToCommentId = item.replyToCommentId.trim()
    }
    if (item.replyToUserName !== undefined && item.replyToUserName !== null && item.replyToUserName !== "") {
      if (typeof item.replyToUserName !== "string" || !item.replyToUserName.trim()) {
        apiError(400, `${label}的 replyToUserName 必须是字符串`)
      }
      input.replyToUserName = item.replyToUserName.trim()
    }
    if (item.privateRecipientUserId !== undefined && item.privateRecipientUserId !== null && item.privateRecipientUserId !== "") {
      input.privateRecipientUserId = readPositiveInteger(item.privateRecipientUserId, `${label}的 privateRecipientUserId`)
    }
    if (item.useAnonymousIdentity === true) {
      input.useAnonymousIdentity = true
    }
    if (item.commentView === "tree" || item.commentView === "flat") {
      input.commentView = item.commentView
    }
    return input
  })
}
