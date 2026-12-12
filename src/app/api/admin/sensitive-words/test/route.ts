import { apiSuccess, createAdminRouteHandler, readJsonBody, requireStringField } from "@/lib/api-route"
import { getSensitiveWordRules, scanSensitiveText } from "@/lib/content-safety"

export const POST = createAdminRouteHandler(async ({ request }) => {
  const body = await readJsonBody(request)
  const text = requireStringField(body, "text", "请输入需要检测的文本")
  const rules = await getSensitiveWordRules()
  const result = await scanSensitiveText({ scene: "post.content", text }, rules)

  return apiSuccess({
    scene: result.scene,
    text: result.originalText,
    hits: result.hits,
    shouldReject: result.shouldReject,
    wasReplaced: result.wasReplaced,
    sanitizedText: result.sanitizedText,
    ruleCount: rules.length,
    invalidRules: rules
      .filter((rule) => rule.matchType === "REGEX" && !rule.matcher)
      .map((rule) => rule.word),
  })
}, {
  errorMessage: "敏感词命中测试失败",
  logPrefix: "[api/admin/sensitive-words/test:POST] unexpected error",
  unauthorizedMessage: "无权执行后台操作",
  permission: "admin.operations.manage",
})
