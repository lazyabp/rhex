import { apiSuccess, createRouteHandler } from "@/lib/api-route"
import { listOpenApiBoards } from "@/lib/open-api-boards"
import { requireOpenApiKey } from "@/lib/open-api-auth"

export const runtime = "nodejs"

export const GET = createRouteHandler(async ({ request }) => {
  await requireOpenApiKey(request)

  return apiSuccess({ boards: await listOpenApiBoards() })
}, {
  errorMessage: "获取节点列表失败",
  logPrefix: "[api/open/v1/boards:GET] unexpected error",
})
