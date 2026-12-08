import { apiError, apiSuccess, createAdminRouteHandler } from "@/lib/api-route"
import { findCollectorSource, listCollectorItems } from "@/db/collector-queries"
import { getCollectorProxyConfig } from "@/lib/collector-proxy-config"
import { runCollectorSource } from "@/lib/collector/runner"

interface RouteContext {
  params: Promise<{ id: string }>
}

export const POST = createAdminRouteHandler(async ({ routeContext }) => {
  const { id } = await (routeContext as RouteContext | undefined)?.params ?? { id: "" }
  if (!id) apiError(400, "缺少采集来源 ID")

  const source = await findCollectorSource(id)
  if (!source) apiError(404, "采集来源不存在")

  const stats = await runCollectorSource(id, "MANUAL")
  const proxy = await getCollectorProxyConfig()
  return apiSuccess({
    stats,
    items: await listCollectorItems(id, 20),
    network: { proxyEnabled: proxy.enabled, proxyCount: proxy.proxyCount },
  }, "手动采集已完成")
}, {
  errorMessage: "手动采集失败",
  logPrefix: "[api/admin/collector/sources/[id]/run:POST] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
