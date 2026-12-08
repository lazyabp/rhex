import { revalidatePath } from "next/cache"

import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody, readOptionalStringField } from "@/lib/api-route"
import {
  cancelEmailQueueJob,
  clearEmailDeadLetters,
  getEmailQueueAdminData,
  retryEmailQueueJob,
} from "@/lib/email-queue-admin"
import { getRequestIp } from "@/lib/request-ip"

const ROUTE_OPTIONS = {
  errorMessage: "邮件队列管理操作失败",
  logPrefix: "[api/admin/apps/email-queue] unexpected error",
  unauthorizedMessage: "无权管理邮件队列",
  permission: "admin.apps.manage",
} as const

function revalidateEmailQueueViews() {
  revalidatePath("/admin/apps/email-queue")
  revalidatePath("/admin/apps/worker")
}

export const GET = createAdminRouteHandler(async ({ request }) => {
  const url = new URL(request.url)
  const data = await getEmailQueueAdminData({
    keyword: url.searchParams.get("keyword") ?? "",
    status: url.searchParams.get("status") ?? "ALL",
    jobsPage: Number(url.searchParams.get("jobsPage") ?? "1"),
    historyPage: Number(url.searchParams.get("historyPage") ?? "1"),
  })

  return apiSuccess(data)
}, ROUTE_OPTIONS)

export const POST = createAdminRouteHandler<unknown>(async ({ request, adminUser }) => {
  const body = await readJsonBody(request)
  const action = readOptionalStringField(body, "action")
  const ip = getRequestIp(request)

  if (action === "retry" || action === "cancel") {
    const jobId = readOptionalStringField(body, "jobId")
    if (!jobId) {
      apiError(400, "请提供邮件任务 ID")
    }

    const result = action === "retry"
      ? await retryEmailQueueJob({ jobId, adminId: adminUser.id, ip })
      : await cancelEmailQueueJob({ jobId, adminId: adminUser.id, ip })

    revalidateEmailQueueViews()
    return apiSuccess(result, action === "retry" ? "邮件任务已重新入队" : "邮件任务已取消")
  }

  if (action === "clear-dead-letters") {
    const result = await clearEmailDeadLetters({ adminId: adminUser.id, ip })
    revalidateEmailQueueViews()
    return apiSuccess(result, result.removed > 0 ? `已清理 ${result.removed} 个失败邮件任务` : "没有需要清理的失败邮件任务")
  }

  apiError(400, "不支持的邮件队列操作")
}, ROUTE_OPTIONS)
