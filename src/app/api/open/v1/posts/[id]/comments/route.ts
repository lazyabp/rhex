import { prisma } from "@/db/client"
import { apiError, apiSuccess, createRouteHandler, readJsonBody } from "@/lib/api-route"
import { executeCommentCreation } from "@/lib/comment-create-execution"
import { normalizeOpenApiCommentInputs } from "@/lib/open-api-comments"
import { requireOpenApiKey } from "@/lib/open-api-auth"
import { getRandomVirtualPublishers } from "@/lib/open-api-publisher-pool"

export const runtime = "nodejs"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const POST = createRouteHandler(async ({ request, routeContext }) => {
  await requireOpenApiKey(request)

  const { id: postId } = await (routeContext as RouteContext | undefined)?.params ?? { id: "" }
  if (!postId) apiError(400, "缺少帖子 ID")

  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true },
  })
  if (!post) apiError(404, "帖子不存在")

  const comments = normalizeOpenApiCommentInputs(await readJsonBody(request))
  const authors = await getRandomVirtualPublishers(comments.length)
  if (authors.length < comments.length) {
    apiError(503, "会员池可用用户不足，无法为每条评论分配不同作者")
  }

  const created: Array<Record<string, unknown>> = []
  const failed: Array<Record<string, unknown>> = []

  for (let index = 0; index < comments.length; index += 1) {
    const author = authors[index]
    if (!author) continue

    try {
      const result = await executeCommentCreation({
        ...comments[index],
        postId,
      }, {
        request,
        author: {
          id: author.id,
          username: author.username,
          nickname: author.nickname,
          status: author.status,
        },
        log: {
          scope: "open-api",
          action: "comment-create",
          extra: { postId },
        },
      })

      created.push({
        index: index + 1,
        id: result.created.id,
        status: result.created.status,
        reviewRequired: result.reviewRequired,
        author: {
          id: author.id,
          username: author.username,
          nickname: author.nickname,
        },
        navigation: {
          page: result.targetPage,
          sort: "oldest",
          view: result.commentView,
          anchor: `comment-${result.created.id}`,
        },
      })
    } catch (error) {
      failed.push({
        index: index + 1,
        message: error instanceof Error ? error.message : "评论提交失败",
      })
    }
  }

  return apiSuccess({
    postId,
    createdCount: created.length,
    failedCount: failed.length,
    created,
    failed,
  }, failed.length > 0 ? "部分评论提交失败" : "评论提交成功")
}, {
  errorMessage: "提交评论失败",
  logPrefix: "[api/open/v1/posts/[id]/comments:POST] unexpected error",
})
