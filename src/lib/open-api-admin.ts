import "server-only"

import { prisma } from "@/db/client"
import { resolveOpenApiSensitiveConfig } from "@/lib/site-settings-sensitive-state"

export async function getOpenApiSettingsOverview() {
  const settings = await prisma.siteSetting.findFirst({
    orderBy: { createdAt: "asc" },
    select: { sensitiveStateJson: true },
  })
  const { apiKeyHash } = resolveOpenApiSensitiveConfig(settings?.sensitiveStateJson)
  const virtualPublisherCount = await prisma.user.count({
    where: { isVirtual: true, status: "ACTIVE" },
  })

  return {
    apiKeyConfigured: Boolean(apiKeyHash),
    virtualPublisherCount,
  }
}
