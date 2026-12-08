import { apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { getCollectorAiConfig, updateCollectorAiConfigFromAdminInput } from "@/lib/collector-ai-config"
import { revalidateSiteSettingsCache } from "@/lib/admin-site-settings-shared"

export const GET = createAdminRouteHandler(async () => {
  return apiSuccess({ config: await getCollectorAiConfig() })
}, {
  errorMessage: "读取采集 AI 配置失败",
  logPrefix: "[api/admin/collector/ai-config:GET] unexpected error",
  unauthorizedMessage: "无权访问采集中心",
  permission: "admin.operations.manage",
})

export const POST = createAdminRouteHandler(async ({ request }) => {
  const config = await updateCollectorAiConfigFromAdminInput(await readJsonBody(request))
  revalidateSiteSettingsCache()
  return apiSuccess({ config }, "采集 AI 配置已保存")
}, {
  errorMessage: "保存采集 AI 配置失败",
  logPrefix: "[api/admin/collector/ai-config:POST] unexpected error",
  unauthorizedMessage: "无权操作采集中心",
  permission: "admin.operations.manage",
})
