import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AdminModuleSearch } from "@/components/admin/admin-module-search"
import { AdminShell } from "@/components/admin/admin-shell"
import { TelegramPushAdminPanel } from "@/components/admin/telegram-push-admin-panel"
import { canAdminTierWithEffectivePermissions } from "@/lib/admin-navigation"
import type { AdminPermissionKey } from "@/lib/admin-permission-policy"
import { resolveAdminPermissionState } from "@/lib/admin-permission-overrides"
import { getSiteSettings } from "@/lib/site-settings"
import { getTelegramPushAdminData } from "@/lib/telegram-push-admin"
import { requireAdminActor } from "@/lib/moderator-permissions"

const TELEGRAM_PUSH_PERMISSIONS = [
  "admin.siteSettings.manage",
  "admin.operations.manage",
] satisfies AdminPermissionKey[]

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  return { title: `TG 推送中心 - ${settings.siteName}` }
}

export default async function TelegramPushAdminPage() {
  const admin = await requireAdminActor()
  if (!admin) {
    redirect("/login?redirect=/admin/apps/telegram-push")
  }

  const permissionState = await resolveAdminPermissionState(admin)
  const effectivePermissions = new Set(permissionState.effectivePermissions)
  const allowed = TELEGRAM_PUSH_PERMISSIONS.some((permission) =>
    canAdminTierWithEffectivePermissions(permissionState.tier, permission, effectivePermissions),
  )
  if (!allowed) {
    redirect("/admin")
  }

  const data = await getTelegramPushAdminData()

  return (
    <AdminShell
      currentKey="settings"
      adminName={admin.nickname ?? admin.username}
      adminRole={admin.role}
      adminTier={permissionState.tier}
      effectivePermissions={permissionState.effectivePermissions}
      headerDescription="查看帖子推送到 Telegram 的入队、执行、重试与失败情况，并可手动补推。"
      headerSearch={<AdminModuleSearch className="w-full" />}
      breadcrumbs={[
        { label: "后台控制台", href: "/admin" },
        { label: "TG 推送中心" },
      ]}
    >
      <TelegramPushAdminPanel data={data} />
    </AdminShell>
  )
}
