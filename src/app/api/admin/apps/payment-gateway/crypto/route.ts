import { revalidatePath } from "next/cache"

import { apiSuccess, createAdminRouteHandler, readJsonBody } from "@/lib/api-route"
import { revalidateSiteSettingsCache } from "@/lib/admin-site-settings-shared"
import { getPaymentGatewayAdminData } from "@/lib/payment-gateway"
import { updatePaymentGatewayCryptoConfigFromAdminInput } from "@/lib/payment-gateway-config"

export const dynamic = "force-dynamic"

export const GET = createAdminRouteHandler(async () => {
  return apiSuccess(await getPaymentGatewayAdminData())
}, {
  errorMessage: "稳定币支付后台数据读取失败",
  logPrefix: "[api/admin/apps/payment-gateway/crypto:GET] unexpected error",
  unauthorizedMessage: "无权访问",
  permission: "admin.apps.manage",
})

export const POST = createAdminRouteHandler(async ({ request }) => {
  const body = await readJsonBody(request)
  await updatePaymentGatewayCryptoConfigFromAdminInput(body)
  revalidateSiteSettingsCache()
  revalidatePath("/admin/apps/payment-gateway")
  revalidatePath("/admin/apps/payment-gateway/crypto")
  revalidatePath("/admin/apps")

  return apiSuccess(await getPaymentGatewayAdminData(), "稳定币支付配置已保存")
}, {
  errorMessage: "稳定币支付配置保存失败",
  logPrefix: "[api/admin/apps/payment-gateway/crypto:POST] unexpected error",
  unauthorizedMessage: "无权操作",
  permission: "admin.apps.manage",
})
