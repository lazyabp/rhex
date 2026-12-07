import { prisma } from "@/db/client"
import { apiError } from "@/lib/api-route"
import { resolveOpenApiSensitiveConfig } from "@/lib/site-settings-sensitive-state"
import { verifyOpenApiKey } from "@/lib/open-api-security"

export async function requireOpenApiKey(request: Request) {
  const providedKey = request.headers.get("X-Open-Api-Key")?.trim() ?? ""
  const settings = await prisma.siteSetting.findFirst({
    orderBy: { createdAt: "asc" },
    select: { sensitiveStateJson: true },
  })
  const { apiKeyHash } = resolveOpenApiSensitiveConfig(settings?.sensitiveStateJson)

  if (!apiKeyHash) {
    apiError(503, "开放 API 尚未配置密钥")
  }

  if (!verifyOpenApiKey(providedKey, apiKeyHash)) {
    apiError(401, "API 密钥无效")
  }
}
