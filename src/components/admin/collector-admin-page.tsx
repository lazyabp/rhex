"use client"

import { useState } from "react"

import { Button } from "@/components/ui/button"

interface SourceView {
  id: string
  type: "TELEGRAM" | "WEBSITE"
  name: string
  url: string
  enabled: boolean
  intervalMinutes: number
  nextRunAt: string | null
  lastRunAt: string | null
  lastError: string | null
  status: string
  targetBoardId: string | null
  publishMode: string | null
  mustKeywords: string | null
  excludeKeywords: string | null
  removeFragments: string | null
  minContentLength: number
  maxItemsPerRun: number
  filterContactInfo: boolean
  filterEmojiOnly: boolean
  aiMarkdownEnabled: boolean
}

interface PreviewItemView {
  title: string
  canonicalUrl: string | null
  content: string
}

interface PreviewResultView {
  fetchedCount: number
  items: PreviewItemView[]
  proxyEnabled: boolean
  proxyCount: number
  durationMs: number
}

interface ItemView {
  id: string
  title: string
  status: string
  filterReason: string | null
  aiRiskLevel: string | null
  createdAt: string
}

interface AiConfigView {
  enabled: boolean
  baseUrl: string
  model: string
  timeoutMs: number
  dailyMax: number
  autoBoardEnabled: boolean
  autoPublishModeEnabled: boolean
  markdownPrompt: string
  moderationPrompt: string
  apiKeyConfigured: boolean
}

interface ProxyConfigView {
  enabled: boolean
  timeoutMs: number
  proxyConfigured: boolean
  proxyCount: number
}

interface BoardOption {
  id: string
  slug: string
  name: string
}

type Tab = "tasks" | "telegram" | "website" | "ai" | "proxy" | "items"

const TABS: Array<{ key: Tab; label: string }> = [
  { key: "tasks", label: "定时任务" },
  { key: "telegram", label: "TG 采集" },
  { key: "website", label: "网站采集" },
  { key: "ai", label: "采集 AI" },
  { key: "proxy", label: "采集代理" },
  { key: "items", label: "采集记录" },
]

async function readJson<T>(response: Response | Promise<Response>): Promise<T> {
  const settled = await response
  const result = await settled.json() as { code?: number; message?: string; data?: T }
  if (!settled.ok || result.code !== 0 || !result.data) {
    throw new Error(result.message ?? "请求失败")
  }
  return result.data
}

const emptyForm = {
  name: "",
  url: "",
  targetBoardId: "",
  publishMode: "",
  mustKeywords: "",
  excludeKeywords: "",
  removeFragments: "",
  minContentLength: "20",
  maxItemsPerRun: "30",
  intervalMinutes: "60",
  filterContactInfo: true,
  filterEmojiOnly: true,
  aiMarkdownEnabled: true,
}

type SourceForm = typeof emptyForm

function formFromSource(source: SourceView): SourceForm {
  return {
    name: source.name,
    url: source.url,
    targetBoardId: source.targetBoardId ?? "",
    publishMode: source.publishMode ?? "",
    mustKeywords: source.mustKeywords ?? "",
    excludeKeywords: source.excludeKeywords ?? "",
    removeFragments: source.removeFragments ?? "",
    minContentLength: String(source.minContentLength),
    maxItemsPerRun: String(source.maxItemsPerRun),
    intervalMinutes: String(source.intervalMinutes),
    filterContactInfo: source.filterContactInfo,
    filterEmojiOnly: source.filterEmojiOnly,
    aiMarkdownEnabled: source.aiMarkdownEnabled,
  }
}

export function CollectorAdminPage({ initialSources, initialItems, initialConfig, initialProxyConfig, boards }: {
  initialSources: SourceView[]
  initialItems: ItemView[]
  initialConfig: AiConfigView
  initialProxyConfig: ProxyConfigView
  boards: BoardOption[]
}) {
  const [tab, setTab] = useState<Tab>("tasks")
  const [sources, setSources] = useState(initialSources)
  const [items, setItems] = useState(initialItems)
  const [config, setConfig] = useState(initialConfig)
  const [apiKey, setApiKey] = useState("")
  const [proxyConfig, setProxyConfig] = useState(initialProxyConfig)
  const [proxyUrls, setProxyUrls] = useState("")
  const [clearProxyUrls, setClearProxyUrls] = useState(false)
  const [proxyTest, setProxyTest] = useState("")
  const [form, setForm] = useState({ ...emptyForm })
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewResultView | null>(null)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function refresh() {
    const [sourceData, itemData] = await Promise.all([
      fetch("/api/admin/collector/sources").then(readJson<{ sources: SourceView[] }>),
      fetch("/api/admin/collector/items").then(readJson<{ items: ItemView[] }>),
    ])
    setSources(sourceData.sources)
    setItems(itemData.items)
  }

  function updateForm(key: keyof typeof emptyForm, value: string | boolean) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function resetSourceForm() {
    setEditingSourceId(null)
    setForm({ ...emptyForm })
    setPreview(null)
  }

  function startEditSource(source: SourceView) {
    setError("")
    setMessage("")
    setPreview(null)
    setEditingSourceId(source.id)
    setForm(formFromSource(source))
    setTab(source.type === "TELEGRAM" ? "telegram" : "website")
  }

  async function saveSource(type: "TELEGRAM" | "WEBSITE") {
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const endpoint = editingSourceId
        ? `/api/admin/collector/sources/${editingSourceId}`
        : "/api/admin/collector/sources"
      await readJson(fetch(endpoint, {
        method: editingSourceId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, type }),
      }))
      await refresh()
      setMessage(editingSourceId ? "采集来源已更新" : "采集来源已创建，可先测试采集")
      resetSourceForm()
      setTab("tasks")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败")
    } finally {
      setBusy(false)
    }
  }

  async function testSource(type: "TELEGRAM" | "WEBSITE") {
    setBusy(true)
    setError("")
    setMessage("")
    setPreview(null)
    try {
      const data = await readJson<{ preview: PreviewResultView }>(fetch("/api/admin/collector/sources/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, type, limit: form.maxItemsPerRun }),
      }))
      setPreview(data.preview)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "测试失败")
    } finally {
      setBusy(false)
    }
  }

  async function testExistingSource(source: SourceView) {
    setBusy(true)
    setError("")
    setMessage("")
    setPreview(null)
    try {
      const data = await readJson<{ preview: PreviewResultView }>(
        fetch(`/api/admin/collector/sources/${source.id}/test`, { method: "POST" }),
      )
      setPreview(data.preview)
      setTab(source.type === "TELEGRAM" ? "telegram" : "website")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "测试失败")
    } finally {
      setBusy(false)
    }
  }

  async function runSource(id: string) {
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const data = await readJson<{ network: { proxyEnabled: boolean; proxyCount: number } }>(
        fetch(`/api/admin/collector/sources/${id}/run`, { method: "POST" }),
      )
      await refresh()
      const proxyState = data.network.proxyEnabled
        ? `代理已启用（${data.network.proxyCount} 个）`
        : "代理未启用"
      setMessage(`手动采集已完成 · ${proxyState}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "采集失败")
    } finally {
      setBusy(false)
    }
  }

  async function toggleSource(source: SourceView) {
    setBusy(true)
    setError("")
    try {
      await readJson(fetch(`/api/admin/collector/sources/${source.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: !source.enabled }),
      }))
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败")
    } finally {
      setBusy(false)
    }
  }

  async function saveAiConfig() {
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const data = await readJson<{ config: AiConfigView }>(fetch("/api/admin/collector/ai-config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ collectorAiConfig: config, secret: { apiKey } }),
      }))
      setConfig(data.config)
      setApiKey("")
      setMessage("采集 AI 配置已保存")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败")
    } finally {
      setBusy(false)
    }
  }

  async function saveProxyConfig() {
    setBusy(true)
    setError("")
    setMessage("")
    setProxyTest("")
    try {
      const data = await readJson<{ config: ProxyConfigView }>(fetch("/api/admin/collector/proxy-config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          collectorProxyConfig: proxyConfig,
          secret: { proxyUrls },
          clearProxyUrls,
        }),
      }))
      setProxyConfig(data.config)
      setProxyUrls("")
      setClearProxyUrls(false)
      setMessage("采集代理配置已保存")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败")
    } finally {
      setBusy(false)
    }
  }

  async function testProxyConfig() {
    setBusy(true)
    setError("")
    setMessage("")
    setProxyTest("")
    try {
      const data = await readJson<{ ok: boolean; status: number; durationMs: number; bytes: number }>(
        fetch("/api/admin/collector/proxy-config/test", { method: "POST" }),
      )
      setProxyTest(`HTTP ${data.status} · ${data.durationMs}ms · ${data.bytes} 字节`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "测试失败")
    } finally {
      setBusy(false)
    }
  }

  const sourceForm = (
    <div className="grid gap-4 md:grid-cols-2">
      <label className="space-y-1">
        <span className="text-sm font-medium">来源名称</span>
        <input className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.name} onChange={(event) => updateForm("name", event.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">目标节点（留空由 AI 选择）</span>
        <select className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.targetBoardId} onChange={(event) => updateForm("targetBoardId", event.target.value)}>
          <option value="">由 AI 自动选择</option>
          {boards.map((board) => <option key={board.id} value={board.id}>{board.name}（{board.slug}）</option>)}
        </select>
      </label>
      <label className="space-y-1 md:col-span-2">
        <span className="text-sm font-medium">{tab === "telegram" ? "Telegram 频道 URL" : "网站 URL"}</span>
        <input className="w-full rounded-lg border bg-background px-3 py-2 text-sm" placeholder={tab === "telegram" ? "https://t.me/channel" : "https://example.com/"} value={form.url} onChange={(event) => updateForm("url", event.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">发布状态（留空由 AI 判断）</span>
        <select className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.publishMode} onChange={(event) => updateForm("publishMode", event.target.value)}>
          <option value="">由 AI 判断</option>
          <option value="PENDING">进入审核</option>
          <option value="PUBLISHED">直接发布</option>
        </select>
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">执行间隔（分钟）</span>
        <input type="number" min={1} className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.intervalMinutes} onChange={(event) => updateForm("intervalMinutes", event.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">必须包含关键词（任一命中，逗号/换行分隔）</span>
        <textarea className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.mustKeywords} onChange={(event) => updateForm("mustKeywords", event.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">过滤关键词（逗号/换行分隔）</span>
        <textarea className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.excludeKeywords} onChange={(event) => updateForm("excludeKeywords", event.target.value)} />
      </label>
      <label className="space-y-1 md:col-span-2">
        <span className="text-sm font-medium">指定删除内容（每行一项）</span>
        <textarea className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.removeFragments} onChange={(event) => updateForm("removeFragments", event.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">正文最少字数</span>
        <input type="number" min={1} className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.minContentLength} onChange={(event) => updateForm("minContentLength", event.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="text-sm font-medium">每次最多采集</span>
        <input type="number" min={1} max={200} className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={form.maxItemsPerRun} onChange={(event) => updateForm("maxItemsPerRun", event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-4 md:col-span-2">
        {([
          ["filterContactInfo", "过滤联系方式和广告格式"],
          ["filterEmojiOnly", "过滤纯表情内容"],
          ["aiMarkdownEnabled", "使用 AI 优化 Markdown"],
        ] as const).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form[key]} onChange={(event) => updateForm(key, event.target.checked)} />
            {label}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 md:col-span-2">
        <Button type="button" disabled={busy || !form.url.trim()} onClick={() => void saveSource(tab === "telegram" ? "TELEGRAM" : "WEBSITE")}>
          {editingSourceId ? "保存修改" : "保存并创建采集来源"}
        </Button>
        <Button type="button" variant="outline" disabled={busy || !form.url.trim()} onClick={() => void testSource(tab === "telegram" ? "TELEGRAM" : "WEBSITE")}>
          测试采集（不入库）
        </Button>
        {editingSourceId ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => {
            resetSourceForm()
            setTab("tasks")
          }}>
            取消编辑
          </Button>
        ) : null}
      </div>
      {preview ? (
        <div className="rounded-xl border p-4 md:col-span-2">
          <p className="text-sm font-medium">
            测试成功：抓取 {preview.fetchedCount} 条 · 耗时 {preview.durationMs}ms ·
            代理{preview.proxyEnabled ? `已启用（${preview.proxyCount} 个）` : "未启用"}
          </p>
          {preview.items.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">未解析到可采集内容。</p> : null}
          {preview.items.map((item, index) => (
            <div key={`${item.canonicalUrl ?? index}-${index}`} className="mt-2 text-sm">
              <p className="font-medium">{item.title}</p>
              <p className="text-muted-foreground">{item.content}</p>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-lg px-3 py-2 text-sm ${tab === item.key ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "tasks" || tab === "telegram" || tab === "website" ? (
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-semibold">
            {tab === "tasks"
              ? "采集任务列表"
              : `${editingSourceId ? "编辑" : "新增"}${tab === "telegram" ? " Telegram" : "网站"}采集来源`}
          </h2>
          {tab === "tasks" ? (
            <div className="mt-4 space-y-3">
              {sources.length === 0 ? <p className="text-sm text-muted-foreground">暂无采集来源，请先到 TG 采集或网站采集页创建。</p> : null}
              {sources.map((source) => (
                <div key={source.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                  <div>
                    <p className="font-medium">{source.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {source.type === "TELEGRAM" ? "Telegram" : "网站"} · 每 {source.intervalMinutes} 分钟 · {source.enabled ? "已启用" : "已暂停"}
                      {source.lastError ? ` · 最近错误：${source.lastError}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => startEditSource(source)}>编辑</Button>
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void testExistingSource(source)}>测试采集</Button>
                    <Button type="button" size="sm" disabled={busy} onClick={() => void runSource(source.id)}>立即采集</Button>
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void toggleSource(source)}>
                      {source.enabled ? "暂停" : "启用"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4">{sourceForm}</div>
          )}
        </section>
      ) : null}

      {tab === "ai" ? (
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-semibold">采集 AI（独立于 AI 助手）</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="space-y-1"><span className="text-sm font-medium">接口地址</span><input className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={config.baseUrl} onChange={(event) => setConfig({ ...config, baseUrl: event.target.value })} /></label>
            <label className="space-y-1"><span className="text-sm font-medium">模型</span><input className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={config.model} onChange={(event) => setConfig({ ...config, model: event.target.value })} /></label>
            <label className="space-y-1"><span className="text-sm font-medium">API Key（{config.apiKeyConfigured ? "已配置" : "未配置"}）</span><input type="password" className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={apiKey} onChange={(event) => setApiKey(event.target.value)} /></label>
            <label className="space-y-1"><span className="text-sm font-medium">每日调用上限（0 不限）</span><input type="number" min={0} className="w-full rounded-lg border bg-background px-3 py-2 text-sm" value={config.dailyMax} onChange={(event) => setConfig({ ...config, dailyMax: Number(event.target.value) })} /></label>
            <label className="space-y-1 md:col-span-2"><span className="text-sm font-medium">Markdown 优化提示词</span><textarea className="w-full rounded-lg border bg-background px-3 py-2 text-sm" rows={5} value={config.markdownPrompt} onChange={(event) => setConfig({ ...config, markdownPrompt: event.target.value })} /></label>
            <label className="space-y-1 md:col-span-2"><span className="text-sm font-medium">安全合规提示词</span><textarea className="w-full rounded-lg border bg-background px-3 py-2 text-sm" rows={5} value={config.moderationPrompt} onChange={(event) => setConfig({ ...config, moderationPrompt: event.target.value })} /></label>
            <div className="flex flex-wrap gap-4 md:col-span-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={config.enabled} onChange={(event) => setConfig({ ...config, enabled: event.target.checked })} />启用</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={config.autoBoardEnabled} onChange={(event) => setConfig({ ...config, autoBoardEnabled: event.target.checked })} />允许 AI 选择节点</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={config.autoPublishModeEnabled} onChange={(event) => setConfig({ ...config, autoPublishModeEnabled: event.target.checked })} />允许 AI 判断发布状态</label>
            </div>
            <div className="md:col-span-2"><Button type="button" disabled={busy} onClick={() => void saveAiConfig()}>保存采集 AI 配置</Button></div>
          </div>
        </section>
      ) : null}

      {tab === "proxy" ? (
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-semibold">采集代理</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            支持 HTTP/HTTPS/SOCKS5 代理；多个地址每行一个，按顺序分批探测，并在超时、403、429 或 5xx 时自动切换。代理地址含账号密码时会保存到敏感配置，不再回显。
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="space-y-1">
              <span className="text-sm font-medium">请求超时（毫秒）</span>
              <input
                type="number"
                min={5000}
                max={120000}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={proxyConfig.timeoutMs}
                onChange={(event) => setProxyConfig({ ...proxyConfig, timeoutMs: Number(event.target.value) })}
              />
            </label>
            <div className="flex flex-wrap items-center gap-4 md:col-span-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={proxyConfig.enabled}
                  onChange={(event) => setProxyConfig({ ...proxyConfig, enabled: event.target.checked })}
                />
                启用代理
              </label>
              <span className="text-sm text-muted-foreground">
                当前已保存 {proxyConfig.proxyCount} 个代理 · {proxyConfig.enabled ? "启用中" : "已停用"}
              </span>
              {proxyConfig.proxyConfigured && !proxyConfig.enabled ? (
                <span className="text-sm text-amber-600">代理已保存但未启用，采集仍会直连。</span>
              ) : null}
            </div>
            <label className="space-y-1 md:col-span-2">
              <span className="text-sm font-medium">代理地址（每行一个，留空表示保留当前配置）</span>
              <textarea
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                rows={4}
                placeholder={"socks5://127.0.0.1:10808\nhttp://user:pass@proxy.example.com:8080\nhttps://proxy.example.com:443"}
                value={proxyUrls}
                onChange={(event) => setProxyUrls(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-3 md:col-span-2">
              <Button type="button" disabled={busy} onClick={() => void saveProxyConfig()}>保存代理配置</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => void testProxyConfig()}>测试当前网络</Button>
              {proxyConfig.proxyConfigured ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setProxyUrls("")
                    setClearProxyUrls(true)
                    setMessage("已标记清空代理，保存后生效")
                  }}
                >
                  清空已保存代理
                </Button>
              ) : null}
            </div>
            {clearProxyUrls ? <p className="text-sm text-amber-600 md:col-span-2">保存后将删除已保存代理并恢复直连。</p> : null}
            {proxyTest ? <p role="status" className="text-sm text-emerald-600 md:col-span-2">测试结果：{proxyTest}</p> : null}
          </div>
        </section>
      ) : null}

      {tab === "items" ? (
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-semibold">采集记录</h2>
          <div className="mt-4 space-y-2">
            {items.length === 0 ? <p className="text-sm text-muted-foreground">暂无采集记录。</p> : null}
            {items.map((item) => (
              <div key={item.id} className="rounded-xl border p-3 text-sm">
                <p className="font-medium">{item.title}</p>
                <p className="text-muted-foreground">{item.status} · {item.aiRiskLevel ?? "未评估"} · {item.filterReason ?? "无备注"}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {message ? <p role="status" className="text-sm text-emerald-600">{message}</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
