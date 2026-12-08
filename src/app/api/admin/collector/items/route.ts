import { apiSuccess, createAdminRouteHandler } from "@/lib/api-route"
import { listCollectorItems } from "@/db/collector-queries"

export const GET = createAdminRouteHandler(async ({ request }) => {
  const sourceId = new URL(request.url).searchParams.get("sourceId")?.trim() || undefined
  return apiSuccess({ items: await listCollectorItems(sourceId, 100) })
}, {
  errorMessage: "读取采集条目失败",
  logPrefix: "[api/admin/collector/items:GET] unexpected error",
  unauthorizedMessage: "无权访问采集中心",
  permission: "admin.operations.manage",
})
