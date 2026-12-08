import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AdminModuleSearch } from "@/components/admin/admin-module-search"
import { AdminShell } from "@/components/admin/admin-shell"
import { CollectorAdminPage } from "@/components/admin/collector-admin-page"
import { listCollectorItems, listCollectorSources } from "@/db/collector-queries"
import { getAdminActorPermissionState } from "@/lib/admin-page-auth"
import { getCollectorAiConfig } from "@/lib/collector-ai-config"
import { getCollectorProxyConfig } from "@/lib/collector-proxy-config"
import { getSiteSettings } from "@/lib/site-settings"
import { prisma } from "@/db/client"

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  return { title: `采集中心 - ${settings.siteName}` }
}

export default async function CollectorAdminRoute() {
  const auth = await getAdminActorPermissionState("admin.operations.manage")
  if (!auth.actor) {
    redirect("/login?redirect=/admin/collector")
  }
  if (!auth.authorized) {
    redirect("/admin")
  }

  const [sources, items, config, proxyConfig, boards] = await Promise.all([
    listCollectorSources(),
    listCollectorItems(undefined, 100),
    getCollectorAiConfig(),
    getCollectorProxyConfig(),
    prisma.board.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, slug: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
  ])

  return (
    <AdminShell
      currentKey="collector"
      adminName={auth.actor.nickname ?? auth.actor.username}
      adminRole={auth.actor.role}
      adminTier={auth.tier}
      effectivePermissions={auth.effectivePermissions}
      headerDescription="配置 Telegram 频道与网站采集，按规则去重、AI 整理后发布到社区节点。"
      headerSearch={<AdminModuleSearch className="w-full" />}
      breadcrumbs={[
        { label: "后台控制台", href: "/admin" },
        { label: "采集中心" },
      ]}
    >
      <CollectorAdminPage
        initialSources={sources.map((source) => ({
          ...source,
          nextRunAt: source.nextRunAt?.toISOString() ?? null,
          lastRunAt: source.lastRunAt?.toISOString() ?? null,
        }))}
        initialItems={items.map((item) => ({
          id: item.id,
          title: item.title,
          status: item.status,
          filterReason: item.filterReason,
          aiRiskLevel: item.aiRiskLevel,
          createdAt: item.createdAt.toISOString(),
        }))}
        initialConfig={config}
        initialProxyConfig={proxyConfig}
        boards={boards}
      />
    </AdminShell>
  )
}
