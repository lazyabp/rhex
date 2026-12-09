import { revalidateSiteSettingsCache } from "@/lib/admin-site-settings-shared"
import { canAdminTierWithEffectivePermissions } from "@/lib/admin-navigation"
import { apiError, apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { resolveAdminPermissionState } from "@/lib/admin-permission-overrides"
import type { AdminPermissionKey } from "@/lib/admin-permission-policy"
import {
  getNetworkProxyConfig,
  updateNetworkProxyConfigFromAdminInput,
} from "@/lib/network-proxy-config"

const NETWORK_PROXY_PERMISSIONS = [
  "admin.operations.manage",
  "admin.siteSettings.manage",
] satisfies AdminPermissionKey[]

async function ensureNetworkProxyAccess(adminUser: Parameters<typeof resolveAdminPermissionState>[0]) {
  const permissionState = await resolveAdminPermissionState(adminUser)
  const effectivePermissions = new Set(permissionState.effectivePermissions)
  const allowed = NETWORK_PROXY_PERMISSIONS.some((permission) =>
    canAdminTierWithEffectivePermissions(permissionState.tier, permission, effectivePermissions),
  )

  if (!allowed) {
    apiError(403, "无权配置网络代理")
  }
}

export const GET = createAdminRouteHandler(async ({ adminUser }) => {
  await ensureNetworkProxyAccess(adminUser)
  return apiSuccess({ config: await getNetworkProxyConfig() })
}, {
  errorMessage: "读取网络代理配置失败",
  logPrefix: "[api/admin/network-proxy:GET] unexpected error",
  unauthorizedMessage: "无权访问",
})

export const POST = createAdminRouteHandler(async ({ request, adminUser }) => {
  await ensureNetworkProxyAccess(adminUser)
  const config = await updateNetworkProxyConfigFromAdminInput(await readJsonBody(request))
  revalidateSiteSettingsCache()
  return apiSuccess({ config }, "网络代理配置已保存")
}, {
  errorMessage: "保存网络代理配置失败",
  logPrefix: "[api/admin/network-proxy:POST] unexpected error",
  unauthorizedMessage: "无权操作",
})
