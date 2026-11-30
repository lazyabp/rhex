import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AdminModuleSearch } from "@/components/admin/admin-module-search"
import { AdminShell } from "@/components/admin/admin-shell"
import { PaymentGatewayCryptoAdminPage } from "@/components/admin/payment-gateway-crypto-admin-page"
import { getAdminActorPermissionState } from "@/lib/admin-page-auth"
import { getPaymentGatewayAdminData } from "@/lib/payment-gateway"
import { getSiteSettings } from "@/lib/site-settings"

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  return { title: `USDT / USDC - ${settings.siteName}` }
}

export default async function PaymentGatewayCryptoAdminRoute() {
  const auth = await getAdminActorPermissionState("admin.apps.manage")
  if (!auth.actor) {
    redirect("/login?redirect=/admin/apps/payment-gateway/crypto")
  }
  if (!auth.authorized) {
    redirect("/admin")
  }
  const { actor: admin, tier: adminTier } = auth
  const initialData = await getPaymentGatewayAdminData()

  return (
    <AdminShell
      currentKey="apps"
      adminName={admin.nickname ?? admin.username}
      adminRole={admin.role}
      adminTier={adminTier}
      effectivePermissions={auth.effectivePermissions}
      headerDescription="维护稳定币收款地址、链上 RPC 接入和固定人民币汇率。"
      headerSearch={<div className="space-y-3"><AdminModuleSearch className="w-full" /></div>}
      breadcrumbs={[
        { label: "后台控制台", href: "/admin" },
        { label: "内置应用", href: "/admin/apps" },
        { label: "支付网关", href: "/admin/apps/payment-gateway" },
        { label: "USDT / USDC" },
      ]}
    >
      <PaymentGatewayCryptoAdminPage initialData={initialData} />
    </AdminShell>
  )
}
