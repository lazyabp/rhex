"use client"

import Link from "next/link"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/rbutton"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { TextField } from "@/components/ui/text-field"
import { toast } from "@/components/ui/toast"
import type { PaymentGatewayAdminData } from "@/lib/payment-gateway.types"

interface PaymentGatewayStripeAdminPageProps {
  initialData: PaymentGatewayAdminData
}

export function PaymentGatewayStripeAdminPage({ initialData }: PaymentGatewayStripeAdminPageProps) {
  const [data, setData] = useState(initialData)
  const [returnPath, setReturnPath] = useState(initialData.config.stripe.returnPath)
  const [notifyPath, setNotifyPath] = useState(initialData.config.stripe.notifyPath)
  const [secretKey, setSecretKey] = useState("")
  const [webhookSecret, setWebhookSecret] = useState("")
  const [clearSecretKey, setClearSecretKey] = useState(false)
  const [clearWebhookSecret, setClearWebhookSecret] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [isPending, startTransition] = useTransition()
  const isRunnable = data.config.stripe.secretKeyConfigured && data.config.stripe.webhookSecretConfigured

  function saveConfig() {
    setFeedback("")
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/apps/payment-gateway/stripe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: { stripe: { returnPath, notifyPath } },
            secret: { secretKey, webhookSecret, clearSecretKey, clearWebhookSecret },
          }),
        })
        const result = await response.json()
        if (!response.ok || !result?.data) {
          throw new Error(result?.message ?? "Stripe 配置保存失败")
        }

        const nextData = result.data as PaymentGatewayAdminData
        setData(nextData)
        setReturnPath(nextData.config.stripe.returnPath)
        setNotifyPath(nextData.config.stripe.notifyPath)
        setSecretKey("")
        setWebhookSecret("")
        setClearSecretKey(false)
        setClearWebhookSecret(false)
        setFeedback(result.message ?? "配置已保存")
        toast.success(result.message ?? "Stripe 配置已保存", "保存成功")
      } catch (error) {
        const message = error instanceof Error ? error.message : "Stripe 配置保存失败"
        setFeedback(message)
        toast.error(message, "保存失败")
      }
    })
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b">
          <CardTitle>Stripe Checkout 配置</CardTitle>
          <Link href="/admin/apps/payment-gateway" className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm transition-colors hover:bg-accent hover:text-accent-foreground">
            返回网关基础页
          </Link>
        </CardHeader>
        <CardContent className="grid gap-4 py-5 md:grid-cols-3">
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">当前提供方</p>
            <p className="mt-2 text-base font-semibold">Stripe Checkout</p>
            <p className="mt-1 text-sm text-muted-foreground">由 Stripe 托管支付页面，付款成功后返回本站。</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">配置状态</p>
            <p className="mt-2 text-base font-semibold">{isRunnable ? "可用" : "未完成"}</p>
            <p className="mt-1 text-sm text-muted-foreground">需配置 API 密钥和 Webhook 签名密钥。</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">Webhook</p>
            <p className="mt-2 break-all text-sm font-medium">{notifyPath}</p>
            <p className="mt-1 text-xs text-muted-foreground">在 Stripe 后台订阅 Checkout Session 完成、异步支付成功及过期事件。</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b"><CardTitle>返回地址</CardTitle></CardHeader>
        <CardContent className="grid gap-4 py-5 md:grid-cols-2">
          <TextField label="支付完成返回地址" value={returnPath} onChange={setReturnPath} placeholder="/topup/result" />
          <TextField label="Webhook 路径" value={notifyPath} onChange={setNotifyPath} placeholder="/api/payments/notify/stripe" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b"><CardTitle>服务端密钥</CardTitle></CardHeader>
        <CardContent className="space-y-5 py-5">
          <div className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Stripe Secret API Key {data.config.stripe.secretKeyConfigured ? "（已配置）" : "（未配置）"}</p>
                <p className="mt-1 text-xs text-muted-foreground">仅服务端用于创建和查询 Checkout Session，不会返回到浏览器。</p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={clearSecretKey} onCheckedChange={setClearSecretKey} />
                保存时清空
              </label>
            </div>
            <Textarea
              value={secretKey}
              onChange={(event) => setSecretKey(event.target.value)}
              rows={2}
              placeholder="sk_test_... 或 sk_live_..."
              className="resize-y font-mono text-xs"
            />
          </div>
          <div className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Webhook Signing Secret {data.config.stripe.webhookSecretConfigured ? "（已配置）" : "（未配置）"}</p>
                <p className="mt-1 text-xs text-muted-foreground">用于验证 Stripe-Signature；请将 Stripe 后台提供的 whsec 密钥保存在此处。</p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={clearWebhookSecret} onCheckedChange={setClearWebhookSecret} />
                保存时清空
              </label>
            </div>
            <Textarea
              value={webhookSecret}
              onChange={(event) => setWebhookSecret(event.target.value)}
              rows={2}
              placeholder="whsec_..."
              className="resize-y font-mono text-xs"
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={saveConfig} disabled={isPending}>{isPending ? "保存中..." : "保存 Stripe 配置"}</Button>
        {feedback ? <span className="text-sm text-muted-foreground">{feedback}</span> : null}
      </div>
    </div>
  )
}
