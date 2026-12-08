import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { EmailQueueAdminPage } from "@/components/admin/email-queue-admin-page"
import { AdminModuleSearch } from "@/components/admin/admin-module-search"
import { AdminShell } from "@/components/admin/admin-shell"
import { getAdminActorPermissionState } from "@/lib/admin-page-auth"
import { getEmailQueueAdminData } from "@/lib/email-queue-admin"
import { readSearchParam } from "@/lib/search-params"
import { getSiteSettings } from "@/lib/site-settings"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()

  return {
    title: `邮件队列 - ${settings.siteName}`,
  }
}

export default async function EmailQueueAdminPageRoute(props: PageProps<"/admin/apps/email-queue">) {
  const searchParams = await props.searchParams
  const keyword = readSearchParam(searchParams?.keyword) ?? ""
  const status = readSearchParam(searchParams?.status) ?? "ALL"
  const jobsPage = Math.max(1, Number(readSearchParam(searchParams?.jobsPage) ?? "1") || 1)
  const historyPage = Math.max(1, Number(readSearchParam(searchParams?.historyPage) ?? "1") || 1)

  const auth = await getAdminActorPermissionState("admin.apps.manage")
  if (!auth.actor) {
    redirect("/login?redirect=/admin/apps/email-queue")
  }
  if (!auth.authorized) {
    redirect("/admin")
  }
  const { actor: admin, tier: adminTier } = auth

  const data = await getEmailQueueAdminData({ keyword, status, jobsPage, historyPage })
  const queryEntries = Object.entries(searchParams ?? {})
    .flatMap(([key, value]) => {
      if (key === "jobsPage" || key === "historyPage") {
        return []
      }

      const resolvedValue = readSearchParam(value)
      return resolvedValue ? [[key, resolvedValue] as [string, string]] : []
    })

  return (
    <AdminShell
      currentKey="apps"
      adminName={admin.nickname ?? admin.username}
      adminRole={admin.role}
      adminTier={adminTier}
      effectivePermissions={auth.effectivePermissions}
      headerDescription="查看邮件队列积压、投递结果与失败原因，取消待发任务，重新入队失败邮件并批量清理死信。"
      headerSearch={<AdminModuleSearch className="w-full" />}
      breadcrumbs={[
        { label: "后台控制台", href: "/admin" },
        { label: "内置应用", href: "/admin/apps" },
        { label: "邮件队列" },
      ]}
    >
      <EmailQueueAdminPage
        data={data}
        keyword={keyword}
        status={status}
        queryEntries={queryEntries}
      />
    </AdminShell>
  )
}
