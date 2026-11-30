"use client"

import Link from "next/link"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/rbutton"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { TextField } from "@/components/ui/text-field"
import { toast } from "@/components/ui/toast"
import type {
  PaymentCryptoNetworkCode,
  PaymentGatewayAdminData,
} from "@/lib/payment-gateway.types"

interface PaymentGatewayCryptoAdminPageProps {
  initialData: PaymentGatewayAdminData
}

interface NetworkSecretInput {
  receiveAddress: string
  rpcUrl: string
  apiKey: string
  clearReceiveAddress: boolean
  clearRpcUrl: boolean
  clearApiKey: boolean
}

const NETWORK_LABELS: Record<PaymentCryptoNetworkCode, string> = {
  TRON_TRON20: "Tron（TRC20）",
  ETHEREUM_ERC20: "Ethereum（ERC20）",
  BSC_BEP20: "BNB Smart Chain（BEP20）",
  POLYGON: "Polygon PoS",
  SOLANA: "Solana",
}

function createEmptySecretInputs(networkCodes: PaymentCryptoNetworkCode[]) {
  return Object.fromEntries(networkCodes.map((networkCode) => [networkCode, {
    receiveAddress: "",
    rpcUrl: "",
    apiKey: "",
    clearReceiveAddress: false,
    clearRpcUrl: false,
    clearApiKey: false,
  }])) as Record<PaymentCryptoNetworkCode, NetworkSecretInput>
}

export function PaymentGatewayCryptoAdminPage({ initialData }: PaymentGatewayCryptoAdminPageProps) {
  const [data, setData] = useState(initialData)
  const [usdtCnyRate, setUsdtCnyRate] = useState(initialData.config.crypto.usdtCnyRate)
  const [usdcCnyRate, setUsdcCnyRate] = useState(initialData.config.crypto.usdcCnyRate)
  const [networkSecrets, setNetworkSecrets] = useState(() =>
    createEmptySecretInputs(initialData.config.crypto.networks.map((item) => item.networkCode)),
  )
  const [feedback, setFeedback] = useState("")
  const [isPending, startTransition] = useTransition()

  function updateNetworkSecret(networkCode: PaymentCryptoNetworkCode, update: Partial<NetworkSecretInput>) {
    setNetworkSecrets((current) => ({
      ...current,
      [networkCode]: { ...current[networkCode], ...update },
    }))
  }

  function saveConfig() {
    setFeedback("")
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/apps/payment-gateway/crypto", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: {
              crypto: {
                usdtCnyRate,
                usdcCnyRate,
                networks: data.config.crypto.networks.map(({ networkCode, enabled }) => ({
                  networkCode,
                  enabled,
                })),
              },
            },
            secret: {
              crypto: {
                networks: networkSecrets,
              },
            },
          }),
        })
        const result = await response.json()
        if (!response.ok || !result?.data) {
          throw new Error(result?.message ?? "稳定币支付配置保存失败")
        }

        const nextData = result.data as PaymentGatewayAdminData
        setData(nextData)
        setUsdtCnyRate(nextData.config.crypto.usdtCnyRate)
        setUsdcCnyRate(nextData.config.crypto.usdcCnyRate)
        setNetworkSecrets(createEmptySecretInputs(nextData.config.crypto.networks.map((item) => item.networkCode)))
        setFeedback(result.message ?? "配置已保存")
        toast.success(result.message ?? "稳定币支付配置已保存", "保存成功")
      } catch (error) {
        const message = error instanceof Error ? error.message : "稳定币支付配置保存失败"
        setFeedback(message)
        toast.error(message, "保存失败")
      }
    })
  }

  function toggleNetwork(networkCode: PaymentCryptoNetworkCode, enabled: boolean) {
    setData((current) => ({
      ...current,
      config: {
        ...current.config,
        crypto: {
          ...current.config.crypto,
          networks: current.config.crypto.networks.map((network) =>
            network.networkCode === networkCode ? { ...network, enabled } : network,
          ),
        },
      },
    }))
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b">
          <CardTitle>USDT / USDC 链上支付</CardTitle>
          <Link href="/admin/apps/payment-gateway" className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm transition-colors hover:bg-accent hover:text-accent-foreground">
            返回网关基础页
          </Link>
        </CardHeader>
        <CardContent className="space-y-2 py-5 text-sm text-muted-foreground">
          <p>订单按管理员设置的固定人民币汇率生成唯一稳定币金额，后台 worker 会轮询链上转账并自动入账。</p>
          <p>请确认钱包地址、资产合约和 RPC 网络匹配。BSC 的 USDC 为 Binance-Peg 资产；Tron 当前仅支持 USDT。</p>
          <p>保存本页后，还需返回网关基础页启用对应支付通道并配置支付场景路由，会员中心才会展示这些支付方式。</p>
          <p>RPC 地址仅允许 HTTPS 公网服务。收款地址、RPC 地址和 API Key 会加密保存在服务端敏感设置中。</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b"><CardTitle>固定人民币汇率</CardTitle></CardHeader>
        <CardContent className="grid gap-4 py-5 md:grid-cols-2">
          <TextField
            label="USDT / CNY"
            value={usdtCnyRate}
            onChange={setUsdtCnyRate}
            placeholder="例如 7.20"
          />
          <TextField
            label="USDC / CNY"
            value={usdcCnyRate}
            onChange={setUsdcCnyRate}
            placeholder="例如 7.20"
          />
        </CardContent>
      </Card>

      {data.config.crypto.networks.map((network) => {
        const secrets = networkSecrets[network.networkCode]
        return (
          <Card key={network.networkCode}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b">
              <div>
                <CardTitle>{NETWORK_LABELS[network.networkCode]}</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  收款地址 {network.receiveAddressConfigured ? "已配置" : "未配置"} · RPC {network.rpcUrlConfigured ? "已配置" : "未配置"} · API Key {network.apiKeyConfigured ? "已配置" : "未配置"}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm">
                启用网络
                <Switch
                  checked={network.enabled}
                  onCheckedChange={(enabled) => toggleNetwork(network.networkCode, enabled)}
                />
              </label>
            </CardHeader>
            <CardContent className="space-y-4 py-5">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1">
                  <TextField
                    label="收款地址"
                    value={secrets.receiveAddress}
                    onChange={(receiveAddress) => updateNetworkSecret(network.networkCode, { receiveAddress })}
                    placeholder={network.receiveAddressConfigured ? "已配置；留空保持不变" : "输入此网络的收款地址"}
                  />
                </div>
                <label className="mb-2 inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <Switch
                    checked={secrets.clearReceiveAddress}
                    onCheckedChange={(clearReceiveAddress) => updateNetworkSecret(network.networkCode, { clearReceiveAddress })}
                  />
                  清空地址
                </label>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1">
                  <TextField
                    label="HTTPS RPC 地址"
                    value={secrets.rpcUrl}
                    onChange={(rpcUrl) => updateNetworkSecret(network.networkCode, { rpcUrl })}
                    placeholder={network.rpcUrlConfigured ? "已配置；留空保持不变" : "https://..."}
                  />
                </div>
                <label className="mb-2 inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <Switch
                    checked={secrets.clearRpcUrl}
                    onCheckedChange={(clearRpcUrl) => updateNetworkSecret(network.networkCode, { clearRpcUrl })}
                  />
                  清空 RPC
                </label>
              </div>
              <div className="space-y-3 rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium">RPC API Key {network.apiKeyConfigured ? "（已配置；留空保持不变）" : "（可选）"}</p>
                  <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      checked={secrets.clearApiKey}
                      onCheckedChange={(clearApiKey) => updateNetworkSecret(network.networkCode, { clearApiKey })}
                    />
                    清空 API Key
                  </label>
                </div>
                <Textarea
                  value={secrets.apiKey}
                  onChange={(event) => updateNetworkSecret(network.networkCode, { apiKey: event.target.value })}
                  rows={2}
                  placeholder="仅部分 RPC 服务需要"
                  className="resize-y font-mono text-xs"
                />
              </div>
            </CardContent>
          </Card>
        )
      })}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={saveConfig} disabled={isPending}>
          {isPending ? "保存中..." : "保存稳定币配置"}
        </Button>
        {feedback ? <span className="text-sm text-muted-foreground">{feedback}</span> : null}
      </div>
    </div>
  )
}
