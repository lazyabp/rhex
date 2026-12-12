"use client"

import { useState } from "react"

import { Button } from "@/components/ui/button"

interface OpenApiOverview {
  apiKeyConfigured: boolean
  poolMemberCount: number
}

interface ApiResponse<T> {
  code: number
  message?: string
  data?: T
}

async function readApiResponse<T>(response: Response) {
  const result = await response.json() as ApiResponse<T>
  if (!response.ok || result.code !== 0 || typeof result.data === "undefined") {
    throw new Error(result.message || "请求失败")
  }
  return { ...result, data: result.data }
}

export function AdminOpenApiSettingsPanel({ initialOverview }: { initialOverview: OpenApiOverview }) {
  const [overview, setOverview] = useState<OpenApiOverview>(initialOverview)
  const [generatedKey, setGeneratedKey] = useState("")
  const [usernamesInput, setUsernamesInput] = useState("")
  const [message, setMessage] = useState("")
  const [errorMessage, setErrorMessage] = useState("")
  const [skippedUsernames, setSkippedUsernames] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  async function submit(action: string, payload: Record<string, unknown> = {}) {
    setBusy(true)
    setErrorMessage("")
    setMessage("")
    setSkippedUsernames([])

    try {
      const response = await fetch("/api/admin/open-api-settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      })
      const result = await readApiResponse<OpenApiOverview & {
        apiKey?: string
        createdCount?: number
        skippedUsernames?: string[]
      }>(response)
      setOverview(result.data)
      setGeneratedKey(result.data?.apiKey ?? "")
      setSkippedUsernames(result.data?.skippedUsernames ?? [])
      setMessage(result.message ?? "操作成功")
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "操作失败")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-semibold">密钥鉴权</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          发布接口不要求论坛登录，只校验请求头 <code>X-Open-Api-Key</code>。密钥只在生成时显示一次，数据库仅保存哈希。
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="text-sm">
            状态：
            <strong className="ml-1">{overview.apiKeyConfigured ? "已配置" : "未配置"}</strong>
          </span>
          <Button type="button" disabled={busy} onClick={() => void submit("rotate-key")}>
            {overview.apiKeyConfigured ? "重新生成密钥" : "生成密钥"}
          </Button>
          {overview.apiKeyConfigured ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void submit("revoke-key")}>
              撤销密钥
            </Button>
          ) : null}
        </div>
        {generatedKey ? (
          <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
            <p className="text-sm font-medium">请立即复制并妥善保存，此密钥离开此页面后无法再次查看。</p>
            <code className="mt-2 block break-all select-all text-sm">{generatedKey}</code>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-semibold">会员池</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          当前可用会员：{overview.poolMemberCount}。发布接口会从会员池中随机选择作者；会员资料按正常注册用户填写，包含昵称、简介、签名和性别。站点启用并配置 AI 时优先由 AI 完善资料，否则使用本地拟真资料。
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void submit("generate-publishers", { count: 5 })}>
            生成 5 个会员
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void submit("generate-publishers", { count: 20 })}>
            生成 20 个会员
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void submit("generate-publishers", { count: 50 })}>
            生成 50 个会员
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void submit("generate-publishers", { count: 100 })}>
            生成 100 个会员
          </Button>
        </div>
        <div className="mt-6 space-y-2 border-t pt-5">
          <label className="block space-y-2" htmlFor="provided-publisher-usernames">
            <span className="text-sm font-medium">按指定账号生成</span>
            <textarea
              id="provided-publisher-usernames"
              className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              rows={6}
              placeholder={"john_doe\nMary_2026\nchen123"}
              value={usernamesInput}
              onChange={(event) => setUsernamesInput(event.target.value)}
            />
            <span className="block text-xs text-muted-foreground">
              每行一个账号，最多 100 个。账号会原样保存，不修改大小写、空格或任何字符；已存在或格式不合法的账号会自动跳过，其余资料仍由 AI 生成。
            </span>
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !usernamesInput}
            onClick={() => void submit("generate-publishers-from-usernames", { usernames: usernamesInput })}
          >
            按账号生成会员
          </Button>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-semibold">接口请求格式</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          使用 <code>POST /api/open/v1/posts</code>，请求类型为 <code>multipart/form-data</code>；字段 <code>post</code> 放帖子 JSON，字段 <code>attachments</code> 可重复上传附件。正文中的远程 Markdown 图片和封面会尝试本地化，下载失败的图片会移除但不阻止发帖。
        </p>
      </section>

      {message ? <p role="status" className="text-sm text-emerald-600">{message}</p> : null}
      {skippedUsernames.length > 0 ? (
        <p role="status" className="text-sm text-amber-600">
          已跳过账号：{skippedUsernames.join("、")}
        </p>
      ) : null}
      {errorMessage ? <p role="alert" className="text-sm text-destructive">{errorMessage}</p> : null}
    </div>
  )
}
