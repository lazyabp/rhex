import { canAdminTierWithEffectivePermissions } from "@/lib/admin-navigation"
import { apiError, apiSuccess, createAdminRouteHandler } from "@/lib/api-route"
import { resolveAdminPermissionState } from "@/lib/admin-permission-overrides"
import type { AdminPermissionKey } from "@/lib/admin-permission-policy"
import { collectorFetch } from "@/lib/collector/network"

const TEST_URLS = {
  http: "http://example.com/",
  https: "https://example.com/",
}
const NETWORK_PROXY_PERMISSIONS = [
  "admin.operations.manage",
  "admin.siteSettings.manage",
] satisfies AdminPermissionKey[]

interface ProbeResult {
  ok: boolean
  status: number | null
  durationMs: number
  bytes: number
  error: string | null
}

async function probe(url: string): Promise<ProbeResult> {
  const startedAt = Date.now()
  try {
    const response = await collectorFetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; RhexNetworkProxyTest/1.0)" },
    })
    const text = await response.text()
    return {
      ok: response.ok,
      status: response.status,
      durationMs: Date.now() - startedAt,
      bytes: text.length,
      error: response.ok ? null : `HTTP ${response.status}`,
    }
  } catch (error) {
    return {
      ok: false,
      status: null,
      durationMs: Date.now() - startedAt,
      bytes: 0,
      error: error instanceof Error ? error.message.slice(0, 300) : "请求失败",
    }
  }
}

export const POST = createAdminRouteHandler(async ({ adminUser }) => {
  const permissionState = await resolveAdminPermissionState(adminUser)
  const effectivePermissions = new Set(permissionState.effectivePermissions)
  const allowed = NETWORK_PROXY_PERMISSIONS.some((permission) =>
    canAdminTierWithEffectivePermissions(permissionState.tier, permission, effectivePermissions),
  )
  if (!allowed) {
    apiError(403, "无权测试网络代理")
  }

  const [http, https] = await Promise.all([
    probe(TEST_URLS.http),
    probe(TEST_URLS.https),
  ])

  return apiSuccess({
    http,
    https,
    ok: http.ok && https.ok,
  }, http.ok && https.ok ? "网络代理测试完成" : "网络代理部分测试失败")
}, {
  errorMessage: "网络代理测试失败",
  logPrefix: "[api/admin/network-proxy/test:POST] unexpected error",
  unauthorizedMessage: "无权操作",
})
