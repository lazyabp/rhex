"use client"

import Link from "next/link"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/rbutton"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { TextField } from "@/components/ui/text-field"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import type { PaymentGatewayAdminData } from "@/lib/payment-gateway.types"

interface PaymentGatewayEpayAdminPageProps {
  initialData: PaymentGatewayAdminData
}

export function PaymentGatewayEpayAdminPage({ initialData }: PaymentGatewayEpayAdminPageProps) {
  const [data, setData] = useState(initialData)
  const [merchantId, setMerchantId] = useState(initialData.config.epay.merchantId)
  const [returnPath, setReturnPath] = useState(initialData.config.epay.returnPath)
  const [notifyPath, setNotifyPath] = useState(initialData.config.epay.notifyPath)
  const [key, setKey] = useState("")
  const [clearKey, setClearKey] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [isPending, startTransition] = useTransition()
  const isRunnable = /^\d+$/.test(data.config.epay.merchantId) && data.config.epay.keyConfigured

  function saveConfig() {
    setFeedback("")
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/apps/payment-gateway/epay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: { epay: { merchantId, returnPath, notifyPath } },
            secret: { key, clearKey },
          }),
        })
        const result = await response.json()
        if (!response.ok || !result?.data) {
          throw new Error(result?.message ?? "易支付配置保存失败")
        }

        const nextData = result.data as PaymentGatewayAdminData
        setData(nextData)
        setMerchantId(nextData.config.epay.merchantId)
        setReturnPath(nextData.config.epay.returnPath)
        setNotifyPath(nextData.config.epay.notifyPath)
        setKey("")
        setClearKey(false)
        setFeedback(result.message ?? "配置已保存")
        toast.success(result.message ?? "易支付配置已保存", "保存成功")
      } catch (error) {
        const message = error instanceof Error ? error.message : "易支付配置保存失败"
        setFeedback(message)
        toast.error(message, "保存失败")
      }
    })
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b">
          <CardTitle>易支付接口配置</CardTitle>
          <Link href="/admin/apps/payment-gateway" className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm transition-colors hover:bg-accent hover:text-accent-foreground">
            返回网关基础页
          </Link>
        </CardHeader>
        <CardContent className="grid gap-4 py-5 md:grid-cols-3">
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">当前提供方</p>
            <p className="mt-2 text-base font-semibold">易支付</p>
            <p className="mt-1 text-sm text-muted-foreground">支持易支付支付宝与微信支付通道。</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">配置状态</p>
            <p className="mt-2 text-base font-semibold">{isRunnable ? "可用" : "未完成"}</p>
            <p className="mt-1 text-sm text-muted-foreground">需填写数字商户 ID 并保存商户密钥。</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">支付入口</p>
            <p className="mt-2 text-sm">易支付统一收银台</p>
            <p className="mt-1 text-xs text-muted-foreground">使用其官方 submit.php 表单跳转协议。</p>
            <a href="https://pay.gggua.com/doc.html" target="_blank" rel="noreferrer" className="mt-2 inline-flex text-xs text-primary hover:underline">
              查看易支付开发文档
            </a>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b"><CardTitle>商户参数</CardTitle></CardHeader>
        <CardContent className="grid gap-4 py-5 md:grid-cols-3">
          <TextField label="商户 ID（pid）" value={merchantId} onChange={setMerchantId} placeholder="例如 1001" />
          <TextField label="支付完成返回地址" value={returnPath} onChange={setReturnPath} placeholder="/topup/result" />
          <TextField label="异步通知地址" value={notifyPath} onChange={setNotifyPath} placeholder="/api/payments/notify/epay" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b"><CardTitle>敏感配置</CardTitle></CardHeader>
        <CardContent className="space-y-4 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
            <div>
              <p className="text-sm font-medium">商户密钥 {data.config.epay.keyConfigured ? "（已配置）" : "（未配置）"}</p>
              <p className="mt-1 text-xs text-muted-foreground">只在服务端用于 MD5 签名与安全查单；不会返回到浏览器。</p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={clearKey} onCheckedChange={setClearKey} />
              保存时清空当前密钥
            </label>
          </div>
          <Textarea
            value={key}
            onChange={(event) => setKey(event.target.value)}
            rows={3}
            placeholder="留空则保留当前密钥"
            className="resize-y font-mono text-xs"
          />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={saveConfig} disabled={isPending}>{isPending ? "保存中..." : "保存易支付配置"}</Button>
        {feedback ? <span className="text-sm text-muted-foreground">{feedback}</span> : null}
      </div>
    </div>
  )
}
