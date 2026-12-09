"use client"

import { useState } from "react"

import { SettingsInputField, SettingsSection, SettingsTextareaField, SettingsToggleField } from "@/components/admin/admin-settings-fields"
import { Button } from "@/components/ui/button"

export interface NetworkProxyConfigView {
  enabled: boolean
  timeoutMs: number
  proxyConfigured: boolean
  proxyCount: number
  proxyUrls: string[]
}

interface ApiResponse<T> {
  code: number
  message?: string
  data?: T
}

async function readResponse<T>(response: Response) {
  const result = await response.json() as ApiResponse<T>
  if (!response.ok || result.code !== 0 || !result.data) {
    throw new Error(result.message || "请求失败")
  }
  return { ...result, data: result.data as T }
}

export function AdminNetworkProxySettingsForm({
  initialConfig,
}: {
  initialConfig: NetworkProxyConfigView
}) {
  const [config, setConfig] = useState(initialConfig)
  const [proxyUrls, setProxyUrls] = useState(() => initialConfig.proxyUrls.join("\n"))
  const [clearProxyUrls, setClearProxyUrls] = useState(false)
  const [proxyTest, setProxyTest] = useState("")
  const [message, setMessage] = useState("")
  const [errorMessage, setErrorMessage] = useState("")
  const [busy, setBusy] = useState(false)

  async function saveConfig() {
    setBusy(true)
    setMessage("")
    setErrorMessage("")
    setProxyTest("")

    try {
      const result = await readResponse<{ config: NetworkProxyConfigView }>(
        await fetch("/api/admin/network-proxy", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            networkProxyConfig: config,
            secret: { proxyUrls },
            clearProxyUrls: clearProxyUrls || proxyUrls.trim().length === 0,
          }),
        }),
      )
      setConfig(result.data.config)
      setProxyUrls(result.data.config.proxyUrls.join("\n"))
      setClearProxyUrls(false)
      setMessage(result.message ?? "网络代理配置已保存")
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "保存失败")
    } finally {
      setBusy(false)
    }
  }

  async function testNetwork() {
    setBusy(true)
    setMessage("")
    setErrorMessage("")
    setProxyTest("")

    try {
      const result = await readResponse<{
        ok: boolean
        http: { ok: boolean; status: number | null; durationMs: number; bytes: number; error: string | null }
        https: { ok: boolean; status: number | null; durationMs: number; bytes: number; error: string | null }
      }>(
        await fetch("/api/admin/network-proxy/test", { method: "POST" }),
      )
      const format = (label: string, item: typeof result.data.http) => {
        const detail = item.error ?? `HTTP ${item.status} · ${item.durationMs}ms · ${item.bytes} 字节`
        return `${label}：${item.ok ? "通过" : "失败"}（${detail}）`
      }
      setProxyTest([format("HTTP", result.data.http), format("HTTPS", result.data.https)].join("；"))
      setMessage(result.message ?? "网络代理测试完成")
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "测试失败")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsSection
        title="网络代理"
        description="供采集、TG Bot 等出网功能共用的全局代理设置。当前采集器与 TG Bot 同步会读取这份配置。"
      >
        <SettingsToggleField
          label="启用网络代理"
          checked={config.enabled}
          onChange={(enabled) => setConfig((current) => ({ ...current, enabled }))}
          description="关闭后，使用网络代理的功能会恢复直连。"
        />
        <SettingsInputField
          label="请求超时（毫秒）"
          type="number"
          min={5000}
          max={120000}
          value={String(config.timeoutMs)}
          onChange={(value) => setConfig((current) => ({ ...current, timeoutMs: Number(value) }))}
          description="单次出网请求的等待上限，范围 5000-120000 毫秒。"
        />
        <SettingsTextareaField
          label="代理地址"
          value={proxyUrls}
          onChange={setProxyUrls}
          placeholder={"socks5://127.0.0.1:10808\nhttp://user:pass@proxy.example.com:8080\nhttps://proxy.example.com:443"}
          description="支持 HTTP/HTTPS/SOCKS5，每行一个。当前配置会直接显示，修改后保存即可；清空文本框将删除全部代理。"
          rows={5}
        />
        <p className="text-sm text-muted-foreground">
          当前已保存 {config.proxyCount} 个代理 · {config.enabled ? "启用中" : "已停用"}
        </p>
        {config.proxyConfigured && !config.enabled ? (
          <p className="text-sm text-amber-600">代理已保存但当前未启用，采集和 TG Bot 会直连。</p>
        ) : null}
        {clearProxyUrls ? (
          <p className="text-sm text-amber-600">保存后将删除已保存代理并恢复直连。</p>
        ) : null}
      </SettingsSection>

      <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={busy} onClick={() => void saveConfig()}>
          保存网络代理
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void testNetwork()}>
          测试当前网络
        </Button>
        {config.proxyConfigured ? (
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

      {proxyTest ? <p role="status" className="text-sm text-emerald-600">测试结果：{proxyTest}</p> : null}
      {message ? <p role="status" className="text-sm text-emerald-600">{message}</p> : null}
      {errorMessage ? <p role="alert" className="text-sm text-destructive">{errorMessage}</p> : null}
    </div>
  )
}
