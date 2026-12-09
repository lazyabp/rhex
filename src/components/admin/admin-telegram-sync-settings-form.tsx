"use client"

import { useState } from "react"

import { SettingsInputField, SettingsSection, SettingsTextareaField, SettingsToggleField } from "@/components/admin/admin-settings-fields"
import { Button } from "@/components/ui/button"
import {
  normalizeTelegramPostSyncSettings,
  type TelegramPostSyncSettings,
} from "@/lib/telegram-post-sync-settings"

interface ApiResponse<T> {
  code: number
  message?: string
  data?: T
}

interface TelegramSyncOverview {
  settings: TelegramPostSyncSettings
  botTokenConfigured: boolean
}

async function readResponse<T>(response: Response) {
  const result = await response.json() as ApiResponse<T>
  if (!response.ok || result.code !== 0 || !result.data) {
    throw new Error(result.message || "请求失败")
  }
  return { ...result, data: result.data as T }
}

export function AdminTelegramSyncSettingsForm({
  initialOverview,
}: {
  initialOverview: TelegramSyncOverview
}) {
  const [settings, setSettings] = useState<TelegramPostSyncSettings>(
    () => normalizeTelegramPostSyncSettings(initialOverview.settings),
  )
  const [botTokenConfigured, setBotTokenConfigured] = useState(initialOverview.botTokenConfigured)
  const [botToken, setBotToken] = useState("")
  const [testMessage, setTestMessage] = useState("TG Bot 同步测试消息")
  const [message, setMessage] = useState("")
  const [errorMessage, setErrorMessage] = useState("")
  const [busy, setBusy] = useState(false)

  function updateSetting<K extends keyof TelegramPostSyncSettings>(key: K, value: TelegramPostSyncSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  async function submit(action: "save" | "test-connection" | "send-test" | "clear-token") {
    setBusy(true)
    setMessage("")
    setErrorMessage("")

    try {
      const payload: Record<string, unknown> = {
        action: action === "clear-token" ? "save" : action,
        telegramSync: normalizeTelegramPostSyncSettings(settings),
      }
      if (action === "save" && botToken.trim()) {
        payload.botToken = botToken.trim()
      }
      if (action === "clear-token") {
        payload.clearBotToken = true
      }
      if (action === "test-connection" && botToken.trim()) {
        payload.botToken = botToken.trim()
      }
      if (action === "send-test") {
        if (botToken.trim()) {
          payload.botToken = botToken.trim()
        }
        payload.message = testMessage
      }

      const response = await fetch("/api/admin/telegram-sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
      const result = await readResponse<TelegramSyncOverview>(response)
      setSettings(normalizeTelegramPostSyncSettings(result.data.settings))
      setBotTokenConfigured(result.data.botTokenConfigured)
      if (action === "save" || action === "clear-token") {
        setBotToken("")
      }
      setMessage(result.message ?? "操作成功")
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "操作失败")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsSection
        title="TG Bot 推送配置"
        description="配置一个固定目标频道或群组。公开帖子由后台任务推送，不在发帖请求中直接调用 Telegram。"
      >
        <SettingsToggleField
          label="启用帖子同步"
          checked={settings.enabled}
          onChange={(value) => updateSetting("enabled", value)}
          description="关闭后不会推送任何新帖或审核通过补推。"
        />
        <SettingsInputField
          label="目标 Chat ID"
          value={settings.chatId}
          onChange={(value) => updateSetting("chatId", value)}
          placeholder="公开频道填 @channel，私密群组填 -1001234567890"
          description="公开频道可用 @频道名；私密群组/超级群请使用数字 Chat ID，且需将 Bot 添加为管理员并授予发帖权限。"
        />
        <SettingsInputField
          label="Bot Token"
          type="password"
          value={botToken}
          onChange={setBotToken}
          placeholder={botTokenConfigured ? "已配置，留空表示保持不变" : "123456789:xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}
          description={`当前状态：${botTokenConfigured ? "已配置" : "未配置"}。Token 只写入敏感配置，接口不会返回明文。`}
        />
      </SettingsSection>

      <SettingsSection
        title="推送来源"
        description="分别控制普通会员人工发帖、开放 API 发帖和采集发帖。"
      >
        <SettingsToggleField
          label="普通会员发帖"
          checked={settings.allowMember}
          onChange={(value) => updateSetting("allowMember", value)}
        />
        <SettingsToggleField
          label="开放 API 发帖"
          checked={settings.allowApi}
          onChange={(value) => updateSetting("allowApi", value)}
        />
        <SettingsToggleField
          label="采集发帖"
          checked={settings.allowCollector}
          onChange={(value) => updateSetting("allowCollector", value)}
        />
      </SettingsSection>

      <SettingsSection
        title="关键词过滤"
        description="关键词按逗号、中文逗号或换行分隔；匹配不区分大小写。"
      >
        <SettingsTextareaField
          label="必须包含（任一命中即可）"
          value={settings.mustKeywords}
          onChange={(value) => updateSetting("mustKeywords", value)}
          placeholder="如：华人, 招聘, 房产"
          description="留空表示不限制；填写后只要标题或公开正文命中任意一个词即可推送。"
          rows={3}
        />
        <SettingsTextareaField
          label="排除关键词（任一命中即排除）"
          value={settings.excludeKeywords}
          onChange={(value) => updateSetting("excludeKeywords", value)}
          placeholder="如：广告, 赌博"
          rows={3}
        />
      </SettingsSection>

      <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={busy} onClick={() => void submit("save")}>
          保存配置
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void submit("test-connection")}>
          测试连接
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void submit("send-test")}>
          发送测试消息
        </Button>
        <Button type="button" variant="outline" disabled={busy || !botTokenConfigured} onClick={() => void submit("clear-token")}>
          清除 Token
        </Button>
      </div>

      <SettingsSection title="测试消息内容" description="用于“发送测试消息”，不会保存到站点配置。">
        <SettingsInputField
          label="消息文本"
          value={testMessage}
          onChange={setTestMessage}
          placeholder="TG Bot 同步测试消息"
        />
      </SettingsSection>

      <p className="text-xs leading-5 text-muted-foreground">
        消息只使用公开正文，不会推送解锁后内容；带封面图时通过 sendPhoto 发送并写入标题、作者和原帖链接，否则使用 sendMessage。待审核帖审核通过后会自动补推。
      </p>

      {message ? <p role="status" className="text-sm text-emerald-600">{message}</p> : null}
      {errorMessage ? <p role="alert" className="text-sm text-destructive">{errorMessage}</p> : null}
    </div>
  )
}
