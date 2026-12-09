import { prisma } from "@/db/client"
import { canAdminTierWithEffectivePermissions } from "@/lib/admin-navigation"
import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { resolveAdminPermissionState } from "@/lib/admin-permission-overrides"
import type { AdminPermissionKey } from "@/lib/admin-permission-policy"
import { enqueueTelegramPostSync } from "@/lib/telegram-post-sync"

const TELEGRAM_PUSH_PERMISSIONS = [
  "admin.siteSettings.manage",
  "admin.operations.manage",
] satisfies AdminPermissionKey[]

export const POST = createAdminRouteHandler(async ({ request, adminUser }) => {
  const permissionState = await resolveAdminPermissionState(adminUser)
  const effectivePermissions = new Set(permissionState.effectivePermissions)
  const allowed = TELEGRAM_PUSH_PERMISSIONS.some((permission) =>
    canAdminTierWithEffectivePermissions(permissionState.tier, permission, effectivePermissions),
  )
  if (!allowed) {
    apiError(403, "无权补推 TG 消息")
  }

  const body = await readJsonBody(request)
  const postId = typeof body.postId === "string" ? body.postId.trim() : ""
  if (!postId) {
    apiError(400, "缺少帖子 ID")
  }

  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, status: true },
  })
  if (!post || (post.status !== "NORMAL" && post.status !== "LOCKED")) {
    apiError(404, "帖子不存在或尚未公开")
  }

  const job = await enqueueTelegramPostSync(postId, undefined, { force: true })
  if (!job) {
    apiError(500, "补推任务入队失败")
  }

  return apiSuccess({ jobId: job.job.id }, "已加入 TG 补推队列")
}, {
  errorMessage: "TG 补推失败",
  logPrefix: "[api/admin/telegram-push/retry:POST] unexpected error",
  unauthorizedMessage: "无权操作",
})
