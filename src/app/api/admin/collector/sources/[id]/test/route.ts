import { apiError, apiSuccess, createAdminRouteHandler } from "@/lib/api-route"
import { findCollectorSource } from "@/db/collector-queries"
import { buildCollectorPreview } from "@/lib/collector/preview"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const POST = createAdminRouteHandler(async ({ routeContext }) => {
  const { id } = await (routeContext as RouteContext | undefined)?.params ?? { id: "" }
  if (!id) apiError(400, "缺少采集来源 ID")

  const source = await findCollectorSource(id)
  if (!source) apiError(404, "采集来源不存在")

  const preview = await buildCollectorPreview({
    type: source.type,
    url: source.url,
    limit: Math.min(20, source.maxItemsPerRun),
  })

  return apiSuccess({ preview }, "测试采集完成")
}, {
  errorMessage: "测试采集失败",
  logPrefix: "[api/admin/collector/sources/[id]/test:POST] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
