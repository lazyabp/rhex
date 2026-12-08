import { apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { revalidateSiteSettingsCache } from "@/lib/admin-site-settings-shared"
import { getCollectorProxyConfig, updateCollectorProxyConfigFromAdminInput } from "@/lib/collector-proxy-config"

export const GET = createAdminRouteHandler(async () => {
  return apiSuccess({ config: await getCollectorProxyConfig() })
}, {
  errorMessage: "读取采集代理配置失败",
  logPrefix: "[api/admin/collector/proxy-config:GET] unexpected error",
  unauthorizedMessage: "无权访问采集中心",
  permission: "admin.operations.manage",
})

export const POST = createAdminRouteHandler(async ({ request }) => {
  const config = await updateCollectorProxyConfigFromAdminInput(await readJsonBody(request))
  revalidateSiteSettingsCache()
  return apiSuccess({ config }, "采集代理配置已保存")
}, {
  errorMessage: "保存采集代理配置失败",
  logPrefix: "[api/admin/collector/proxy-config:POST] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
