import { apiSuccess, createAdminRouteHandler } from "@/lib/api-route"
import { collectorFetch } from "@/lib/collector/network"

const TEST_URL = "https://example.com/"

export const POST = createAdminRouteHandler(async () => {
  const startedAt = Date.now()
  const response = await collectorFetch(TEST_URL, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; RhexCollector/1.0)" },
  })
  const text = await response.text()

  return apiSuccess({
    ok: response.ok,
    status: response.status,
    durationMs: Date.now() - startedAt,
    bytes: text.length,
  }, "网络代理测试完成")
}, {
  errorMessage: "网络代理测试失败",
  logPrefix: "[api/admin/collector/proxy-config/test:POST] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
