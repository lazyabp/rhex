"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { CheckCircle2, Code2, Copy, CreditCard, KeyRound, Plus, ReceiptText, RotateCcw } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FormModal, Modal } from "@/components/ui/modal"
import { Input } from "@/components/ui/input"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { PageNumberPagination } from "@/components/page-number-pagination"
import { formatCompactPointValue, formatDateTime, formatNumber } from "@/lib/formatters"
import type { OAuthAuthorizedSiteListItem, OAuthClientListItem } from "@/lib/oauth-server"
import type { PaymentApplicationListItem, PaymentTransactionListItem, PaymentTransactionPageData } from "@/lib/payment-applications"

interface OAuthApplicationsPanelProps {
  enabled: boolean
  oauthServerEnabled: boolean
  oauthClientApplicationEnabled: boolean
  paymentApplicationEnabled: boolean
  clients: OAuthClientListItem[]
  authorizedSites: OAuthAuthorizedSiteListItem[]
  paymentApplications: PaymentApplicationListItem[]
  paymentTransactions: PaymentTransactionPageData
}

interface OAuthClientFormState {
  id?: string
  name: string
  description: string
  homepageUrl: string
  logoUrl: string
  redirectUris: string
  scopes: string[]
}

interface PaymentApplicationFormState {
  id?: string
  name: string
  description: string
  homepageUrl: string
  callbackUrl: string
}

interface SecretOnceState {
  namespace: string
  title: string
  description: string
  warning: string
  refreshOnClose?: boolean
  rows: Array<{
    label: string
    value: string
    copyLabel: string
  }>
}

const scopeOptions = [
  { value: "openid", label: "openid", descriptionKey: "scopeOpenId" },
  { value: "profile", label: "profile", descriptionKey: "scopeProfile" },
  { value: "email", label: "email", descriptionKey: "scopeEmail" },
]

const oauthEndpointRows = [
  { labelKey: "oauthAuthorizeEndpoint", value: "GET /oauth/authorize" },
  { labelKey: "oauthTokenEndpoint", value: "POST /oauth/token" },
  { labelKey: "userInfoEndpoint", value: "GET /oauth/userinfo" },
  { labelKey: "revokeTokenEndpoint", value: "POST /oauth/revoke" },
]

const oauthDemoCode = `#!/usr/bin/env node

import { spawn } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { createServer } from "node:http"

// 固定配置：把这里替换成你创建 OAuth 应用后拿到的值，不使用 .env。
const issuer = "http://localhost:3000"
const clientId = "app_demo_client_id"
const clientSecret = "key_demo_client_secret"
const redirectUri = "http://localhost:8787/callback"
const scope = "openid profile email"
const shouldOpenBrowser = true

if (typeof fetch !== "function") {
  throw new Error("需要 Node.js 18+，因为示例直接使用全局 fetch。")
}

const redirectUrl = new URL(redirectUri)
if (redirectUrl.protocol !== "http:") {
  throw new Error("本地最小 demo 只监听 http:// 回调地址。")
}

// PKCE：code_verifier 留在本地，授权页只传 code_challenge。
const state = randomToken(24)
const codeVerifier = randomToken(64)
const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url")

const authorizeUrl = new URL("/oauth/authorize", issuer)
authorizeUrl.searchParams.set("client_id", clientId)
authorizeUrl.searchParams.set("redirect_uri", redirectUri)
authorizeUrl.searchParams.set("response_type", "code")
authorizeUrl.searchParams.set("scope", scope)
authorizeUrl.searchParams.set("state", state)
authorizeUrl.searchParams.set("code_challenge", codeChallenge)
authorizeUrl.searchParams.set("code_challenge_method", "S256")

const callback = await startCallbackServer({ redirectUrl, expectedState: state })

console.log("OAuth 登录示例已启动。")
console.log("回调地址：", redirectUri)
console.log("授权地址：", authorizeUrl.toString())

if (shouldOpenBrowser) {
  openBrowser(authorizeUrl.toString())
}

// 用户登录并同意授权后，浏览器会跳回 redirectUri，并携带 code 和 state。
const code = await callback.codePromise
console.log("已收到授权码，开始换取 token。")

const token = await postForm(new URL("/oauth/token", issuer), {
  grant_type: "authorization_code",
  code,
  redirect_uri: redirectUri,
  code_verifier: codeVerifier,
}, basicAuthHeader(clientId, clientSecret))

console.log("Token 响应：")
console.log(JSON.stringify(maskTokenResponse(token), null, 2))

const userinfo = await getJson(new URL("/oauth/userinfo", issuer), {
  Authorization: "Bearer " + token.access_token,
})

console.log("用户信息：")
console.log(JSON.stringify(userinfo, null, 2))

function randomToken(bytes) {
  return randomBytes(bytes).toString("base64url")
}

function startCallbackServer({ redirectUrl, expectedState }) {
  let settle
  const codePromise = new Promise((resolveCode, rejectCode) => {
    settle = { resolveCode, rejectCode }
  })

  const server = createServer((request, response) => {
    const currentUrl = new URL(request.url || "/", redirectUrl.origin)

    if (currentUrl.pathname !== redirectUrl.pathname) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
      response.end("Not found")
      return
    }

    const error = currentUrl.searchParams.get("error")
    if (error) {
      const description = currentUrl.searchParams.get("error_description") || error
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
      response.end("<h1>OAuth error</h1><pre>" + escapeHtml(description) + "</pre>")
      settle.rejectCode(new Error("OAuth error: " + description))
      return
    }

    const returnedState = currentUrl.searchParams.get("state")
    if (returnedState !== expectedState) {
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
      response.end("<h1>Invalid state</h1>")
      settle.rejectCode(new Error("OAuth state mismatch."))
      return
    }

    const code = currentUrl.searchParams.get("code")
    if (!code) {
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
      response.end("<h1>Missing code</h1>")
      settle.rejectCode(new Error("OAuth callback did not include code."))
      return
    }

    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    response.end("<h1>Login complete</h1><p>可以回到终端查看结果。</p>")
    settle.resolveCode(code)
  })

  const timeout = setTimeout(() => {
    settle.rejectCode(new Error("等待 OAuth 回调超时。"))
  }, 5 * 60 * 1000)

  codePromise.finally(() => {
    clearTimeout(timeout)
    server.close()
  }).catch(() => {})

  const listenPromise = new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen)
    server.listen(Number(redirectUrl.port || 80), redirectUrl.hostname, resolveListen)
  })

  return listenPromise.then(() => ({ codePromise }))
}

function basicAuthHeader(id, secret) {
  const value = encodeURIComponent(id) + ":" + encodeURIComponent(secret)
  return "Basic " + Buffer.from(value).toString("base64")
}

async function postForm(url, fields, authorization) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: authorization,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(fields),
  })

  return parseJsonResponse(response)
}

async function getJson(url, headers) {
  const response = await fetch(url, { headers })
  return parseJsonResponse(response)
}

async function parseJsonResponse(response) {
  const text = await response.text()
  const data = text ? JSON.parse(text) : null

  if (!response.ok) {
    throw new Error("HTTP " + response.status + ": " + JSON.stringify(data))
  }

  return data
}

function maskTokenResponse(token) {
  return {
    ...token,
    access_token: maskSecret(token.access_token),
    refresh_token: maskSecret(token.refresh_token),
  }
}

function maskSecret(value) {
  if (typeof value !== "string" || value.length <= 12) {
    return value
  }

  return value.slice(0, 6) + "..." + value.slice(-6)
}

function openBrowser(url) {
  const command = process.platform === "win32" ? "rundll32" : process.platform === "darwin" ? "open" : "xdg-open"
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url]
  const child = spawn(command, args, { detached: true, stdio: "ignore" })
  child.unref()
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;")
}`

const paymentEndpointRows = [
  { labelKey: "paymentCreateEndpoint", value: "POST /payment/pay/:payment_id/process" },
  { labelKey: "paymentRedirectEndpoint", value: "GET /payment/pay/:transaction_id" },
  { labelKey: "paymentQueryEndpoint", value: "POST /payment/query/:payment_id" },
  { labelKey: "paymentCallbackEndpoint", value: "GET callback_url" },
]

const paymentDemoCode = `#!/usr/bin/env node

import { spawn } from "node:child_process"
import { createHash, createHmac } from "node:crypto"
import { createServer } from "node:http"

// 固定配置：把这里替换成你创建 Payment 应用后拿到的值，不使用 .env。
const baseUrl = "http://localhost:3000"
const paymentId = "pay_demo_payment_id"
const secretKey = "tk_demo_secret_key"
const callbackUrl = "http://localhost:8788/payment-callback"

// 演示订单：order_id 在同一个 Payment 应用下必须唯一。
const order = {
  amount: 1,
  description: "Node.js 最小 Payment Demo",
  order_id: "demo_" + Date.now(),
}

if (typeof fetch !== "function") {
  throw new Error("需要 Node.js 18+，因为示例直接使用全局 fetch。")
}

const callbackServer = await startCallbackServer({ callbackUrl, secretKey })
const checkout = await postJson(baseUrl + "/payment/pay/" + encodeURIComponent(paymentId) + "/process", {
  ...order,
  signature: signPaymentParams(secretKey, order),
})

console.log("支付链接：", checkout.payment_url)
openBrowser(checkout.payment_url)

// 用户在 NodeLoc 登录并支付后，浏览器会跳回 callbackUrl。
const callbackParams = await callbackServer.callbackPromise
console.log("已收到并验证回调：")
console.log(JSON.stringify(callbackParams, null, 2))

// 可选：主动查询支付状态，适合回调丢失或用户关闭浏览器时兜底。
const queryPayload = {
  transaction_id: callbackParams.transaction_id || checkout.transaction_id,
}
const queryResult = await postJson(baseUrl + "/payment/query/" + encodeURIComponent(paymentId), {
  ...queryPayload,
  signature: signPaymentParams(secretKey, queryPayload),
})

console.log("查询结果：")
console.log(JSON.stringify(queryResult, null, 2))

function buildSignaturePayload(params) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => key + "=" + String(value))
    .join("&")
}

function signPaymentParams(secret, params) {
  // NodeLoc Payment 使用 SHA256(Secret Key) 作为 HMAC key。
  const hmacKey = createHash("sha256").update(secret, "utf8").digest("hex")
  return createHmac("sha256", hmacKey)
    .update(buildSignaturePayload(params), "utf8")
    .digest("hex")
}

function verifyCallbackSignature(secret, params) {
  const { signature, ...signedParams } = params
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false
  }

  return signPaymentParams(secret, signedParams).toLowerCase() === signature.toLowerCase()
}

function startCallbackServer({ callbackUrl, secretKey }) {
  const url = new URL(callbackUrl)
  if (url.protocol !== "http:") {
    throw new Error("本地最小 demo 只监听 http:// 回调地址。")
  }

  let settle
  const callbackPromise = new Promise((resolveCallback, rejectCallback) => {
    settle = { resolveCallback, rejectCallback }
  })

  const server = createServer((request, response) => {
    const currentUrl = new URL(request.url || "/", url.origin)
    if (currentUrl.pathname !== url.pathname) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
      response.end("Not found")
      return
    }

    const params = Object.fromEntries(currentUrl.searchParams.entries())
    if (!verifyCallbackSignature(secretKey, params)) {
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
      response.end("<h1>Payment callback signature invalid</h1>")
      settle.rejectCallback(new Error("Payment callback signature invalid."))
      return
    }

    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    response.end("<h1>Payment callback verified</h1><p>可以回到终端查看结果。</p>")
    settle.resolveCallback(params)
  })

  const listenPromise = new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen)
    server.listen(Number(url.port || 80), url.hostname, resolveListen)
  })

  const timeout = setTimeout(() => {
    settle.rejectCallback(new Error("等待支付回调超时。"))
  }, 10 * 60 * 1000)

  callbackPromise.finally(() => {
    clearTimeout(timeout)
    server.close()
  }).catch(() => {})

  return listenPromise.then(() => ({ callbackPromise }))
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : null

  if (!response.ok) {
    throw new Error("HTTP " + response.status + ": " + JSON.stringify(data))
  }

  return data
}

function openBrowser(url) {
  const command = process.platform === "win32" ? "rundll32" : process.platform === "darwin" ? "open" : "xdg-open"
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url]
  const child = spawn(command, args, { detached: true, stdio: "ignore" })
  child.unref()
}`

function getInitialForm(client?: OAuthClientListItem | null): OAuthClientFormState {
  return {
    id: client?.id,
    name: client?.name ?? "",
    description: client?.description ?? "",
    homepageUrl: client?.homepageUrl ?? "",
    logoUrl: client?.logoUrl ?? "",
    redirectUris: client?.redirectUris.join("\n") ?? "",
    scopes: client?.scopes.length ? client.scopes : ["openid", "profile", "email"],
  }
}

function getInitialPaymentForm(application?: PaymentApplicationListItem | null): PaymentApplicationFormState {
  return {
    id: application?.id,
    name: application?.name ?? "",
    description: application?.description ?? "",
    homepageUrl: application?.homepageUrl ?? "",
    callbackUrl: application?.callbackUrl ?? "",
  }
}

export function OAuthApplicationsPanel({
  enabled,
  oauthServerEnabled,
  oauthClientApplicationEnabled,
  paymentApplicationEnabled,
  clients,
  authorizedSites,
  paymentApplications,
  paymentTransactions,
}: OAuthApplicationsPanelProps) {
  const t = useTranslations("member")
  const router = useRouter()
  const [editingClient, setEditingClient] = useState<OAuthClientListItem | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [editingPaymentApplication, setEditingPaymentApplication] = useState<PaymentApplicationListItem | null>(null)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [secretModal, setSecretModal] = useState<SecretOnceState | null>(null)
  const [isPending, startTransition] = useTransition()

  function openCreateModal() {
    setEditingClient(null)
    setCreateModalOpen(true)
  }

  function openEditModal(client: OAuthClientListItem) {
    setEditingClient(client)
    setCreateModalOpen(true)
  }

  function closeFormModal() {
    if (isPending) {
      return
    }

    setCreateModalOpen(false)
    setEditingClient(null)
  }

  function openPaymentCreateModal() {
    setEditingPaymentApplication(null)
    setPaymentModalOpen(true)
  }

  function openPaymentEditModal(application: PaymentApplicationListItem) {
    setEditingPaymentApplication(application)
    setPaymentModalOpen(true)
  }

  function closePaymentFormModal() {
    if (isPending) {
      return
    }

    setPaymentModalOpen(false)
    setEditingPaymentApplication(null)
  }

  function showOAuthSecret(payload: { clientId: string; clientSecret: string }, options?: { refreshOnClose?: boolean }) {
    setSecretModal({
      namespace: t("oauthManagement.oauthApplication"),
      title: t("oauthManagement.secretOAuthTitle"),
      description: t("oauthManagement.secretOAuthDescription"),
      warning: t("oauthManagement.secretOAuthWarning"),
      refreshOnClose: options?.refreshOnClose,
      rows: [
        { label: t("oauthManagement.appIdClientId"), value: payload.clientId, copyLabel: "client_id" },
        { label: t("oauthManagement.keyClientSecret"), value: payload.clientSecret, copyLabel: "client_secret" },
      ],
    })
  }

  function showPaymentSecret(payload: { paymentId: string; secretKey: string }, options?: { refreshOnClose?: boolean }) {
    setSecretModal({
      namespace: t("oauthManagement.paymentApplication"),
      title: t("oauthManagement.secretPaymentTitle"),
      description: t("oauthManagement.secretPaymentDescription"),
      warning: t("oauthManagement.secretPaymentWarning"),
      refreshOnClose: options?.refreshOnClose,
      rows: [
        { label: t("oauthManagement.paymentId"), value: payload.paymentId, copyLabel: "Payment ID" },
        { label: t("oauthManagement.secretKey"), value: payload.secretKey, copyLabel: "Secret Key" },
      ],
    })
  }

  function closeSecretModal() {
    const shouldRefresh = secretModal?.refreshOnClose

    setSecretModal(null)

    if (shouldRefresh) {
      startTransition(() => {
        router.refresh()
      })
    }
  }

  function resetSecret(client: OAuthClientListItem) {
    startTransition(async () => {
      try {
        const response = await fetch("/api/oauth/clients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "rotate-secret",
            id: client.id,
          }),
        })
        const result = await response.json().catch(() => null)

        if (!response.ok || result?.code !== 0) {
          throw new Error(result?.message ?? t("oauthManagement.oauthSecretResetFailed"))
        }

        showOAuthSecret({
          clientId: client.clientId,
          clientSecret: String(result.data?.clientSecret ?? ""),
        }, { refreshOnClose: true })
        toast.success(t("oauthManagement.secretReset"), t("oauthManagement.oauthApplication"))
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("oauthManagement.oauthSecretResetFailed"), t("oauthManagement.oauthApplication"))
      }
    })
  }

  function resetPaymentSecret(application: PaymentApplicationListItem) {
    startTransition(async () => {
      try {
        const response = await fetch("/api/payment/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "rotate-secret",
            id: application.id,
          }),
        })
        const result = await response.json().catch(() => null)

        if (!response.ok || result?.code !== 0) {
          throw new Error(result?.message ?? t("oauthManagement.resetSecretFailed"))
        }

        showPaymentSecret({
          paymentId: application.paymentId,
          secretKey: String(result.data?.secretKey ?? ""),
        }, { refreshOnClose: true })
        toast.success(t("oauthManagement.paymentSecretReset"), t("oauthManagement.paymentApplication"))
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("oauthManagement.resetSecretFailed"), t("oauthManagement.paymentApplication"))
      }
    })
  }

  function revokeConsent(site: OAuthAuthorizedSiteListItem) {
    startTransition(async () => {
      try {
        const response = await fetch("/api/oauth/authorized-sites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "revoke",
            clientId: site.clientId,
          }),
        })
        const result = await response.json().catch(() => null)

        if (!response.ok || result?.code !== 0) {
          throw new Error(result?.message ?? t("oauthManagement.authorizationFailed"))
        }

        toast.success(t("oauthManagement.authorizationCancelled"), t("oauthManagement.authorization"))
        router.refresh()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("oauthManagement.authorizationFailed"), t("oauthManagement.authorization"))
      }
    })
  }

  const disabledReason = !oauthServerEnabled
    ? t("oauthManagement.oauthDisabled")
    : !oauthClientApplicationEnabled
      ? t("oauthManagement.oauthApplicationsDisabled")
      : ""
  const paymentDisabledReason = !paymentApplicationEnabled
    ? t("oauthManagement.paymentDisabled")
    : ""
  const defaultTab = paymentTransactions.filters.keyword
    || paymentTransactions.filters.status !== "ALL"
    || paymentTransactions.pagination.page > 1
    || paymentTransactions.pagination.pageSize !== 10
    ? "payment"
    : "apps"

  return (
    <div className="flex w-full flex-col gap-4">
      <Tabs defaultValue={defaultTab} className="flex w-full flex-col gap-4">
        <TabsList className="self-start">
          <TabsTrigger value="apps">{t("oauthManagement.tabOAuth")}</TabsTrigger>
          <TabsTrigger value="payment">{t("oauthManagement.tabPayment")}</TabsTrigger>
          <TabsTrigger value="authorized">{t("oauthManagement.tabAuthorized")}</TabsTrigger>
          <TabsTrigger value="docs">{t("oauthManagement.tabDocs")}</TabsTrigger>
        </TabsList>

        <TabsContent value="apps" className="w-full">
          <OAuthClientAppsCard
            enabled={enabled}
            disabledReason={disabledReason}
            clients={clients}
            isPending={isPending}
            onCreate={openCreateModal}
            onEdit={openEditModal}
            onResetSecret={resetSecret}
          />
        </TabsContent>

        <TabsContent value="payment" className="w-full">
          <div className="flex flex-col gap-4">
            <PaymentApplicationsCard
              enabled={paymentApplicationEnabled}
              disabledReason={paymentDisabledReason}
              applications={paymentApplications}
              isPending={isPending}
              onCreate={openPaymentCreateModal}
              onEdit={openPaymentEditModal}
              onResetSecret={resetPaymentSecret}
            />
            <PaymentTransactionsCard data={paymentTransactions} />
          </div>
        </TabsContent>

        <TabsContent value="authorized" className="w-full">
          <AuthorizedSitesCard
            sites={authorizedSites}
            isPending={isPending}
            onRevoke={revokeConsent}
          />
        </TabsContent>

        <TabsContent value="docs" className="w-full">
          <OAuthIntegrationDocs />
        </TabsContent>
      </Tabs>

      <OAuthClientFormModal
        key={editingClient?.id ?? "new-oauth-client"}
        open={createModalOpen}
        client={editingClient}
        isPending={isPending}
        onClose={closeFormModal}
        onSecret={(payload) => showOAuthSecret(payload, { refreshOnClose: true })}
        startTransition={startTransition}
      />

      <PaymentApplicationFormModal
        key={editingPaymentApplication?.id ?? "new-payment-application"}
        open={paymentModalOpen}
        application={editingPaymentApplication}
        isPending={isPending}
        onClose={closePaymentFormModal}
        onSecret={(payload) => showPaymentSecret(payload, { refreshOnClose: true })}
        startTransition={startTransition}
      />

      <SecretOnceModal secret={secretModal} onClose={closeSecretModal} />
    </div>
  )
}

function OAuthClientAppsCard({
  enabled,
  disabledReason,
  clients,
  isPending,
  onCreate,
  onEdit,
  onResetSecret,
}: {
  enabled: boolean
  disabledReason: string
  clients: OAuthClientListItem[]
  isPending: boolean
  onCreate: () => void
  onEdit: (client: OAuthClientListItem) => void
  onResetSecret: (client: OAuthClientListItem) => void
}) {
  const t = useTranslations("member")
  return (
    <Card>
      <CardHeader className="border-b">
        <div>
          <CardTitle>{t("oauthManagement.developerApps")}</CardTitle>
          <CardDescription>{t("oauthManagement.oauthIntro")}</CardDescription>
        </div>
        <CardAction>
          <Button type="button" disabled={!enabled} onClick={onCreate}>
            <Plus data-icon="inline-start" />
            {t("oauthManagement.applyApp")}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 py-4">
        {disabledReason ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            {disabledReason}
          </div>
        ) : null}

        {clients.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
            <p className="text-sm font-medium">{t("oauthManagement.noOAuthApps")}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t("oauthManagement.oauthEmptyDescription")}</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {clients.map((client) => (
              <article key={client.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold">{client.name}</h3>
                      <OAuthClientStatusBadge status={client.status} />
                    </div>
                    <p className="mt-2 break-all text-xs text-muted-foreground">appid: <code>{client.clientId}</code></p>
                    {client.description ? <p className="mt-2 text-sm leading-6 text-muted-foreground">{client.description}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(client.status === "PENDING" || client.status === "REJECTED") && enabled ? (
                      <Button type="button" variant="outline" onClick={() => onEdit(client)}>
                        {t("oauthManagement.editAndResubmit")}
                      </Button>
                    ) : null}
                    <Button type="button" variant="outline" disabled={isPending} onClick={() => onResetSecret(client)}>
                      <RotateCcw data-icon="inline-start" />
                      {t("oauthManagement.resetKey")}
                    </Button>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 text-xs text-muted-foreground lg:grid-cols-3">
                  <div className="rounded-[16px] bg-muted/35 px-3 py-2">
                    <p className="font-medium text-foreground">{t("oauthManagement.callbackUrl")}</p>
                    <div className="mt-2 flex flex-col gap-1">
                      {client.redirectUris.map((uri) => <code key={uri} className="break-all">{uri}</code>)}
                    </div>
                  </div>
                  <div className="rounded-[16px] bg-muted/35 px-3 py-2">
                    <p className="font-medium text-foreground">{t("oauthManagement.scopes")}</p>
                    <p className="mt-2">{client.scopes.join(" ")}</p>
                  </div>
                  <div className="rounded-[16px] bg-muted/35 px-3 py-2">
                    <p className="font-medium text-foreground">{t("oauthManagement.reviewStatus")}</p>
                    <p className="mt-2">{t("oauthManagement.created", { date: formatDateTime(client.createdAt) })}</p>
                    <p className="mt-1">{t("oauthManagement.reviewed", { date: client.reviewedAt ? formatDateTime(client.reviewedAt) : t("oauthManagement.pending") })}</p>
                    <p className="mt-1">{t("oauthManagement.keyLabel")}{client.secretRotatedAt ? t("oauthManagement.resetAt", { date: formatDateTime(client.secretRotatedAt) }) : t("oauthManagement.generatedAtCreation")}</p>
                  </div>
                </div>

                {client.reviewNote ? (
                  <div className="mt-3 rounded-[16px] border border-dashed border-border bg-background px-3 py-2 text-sm text-muted-foreground">
                    {t("oauthManagement.reviewNote", { note: client.reviewNote })}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function PaymentApplicationsCard({
  enabled,
  disabledReason,
  applications,
  isPending,
  onCreate,
  onEdit,
  onResetSecret,
}: {
  enabled: boolean
  disabledReason: string
  applications: PaymentApplicationListItem[]
  isPending: boolean
  onCreate: () => void
  onEdit: (application: PaymentApplicationListItem) => void
  onResetSecret: (application: PaymentApplicationListItem) => void
}) {
  const t = useTranslations("member")
  return (
    <Card>
      <CardHeader className="border-b">
        <div>
          <CardTitle>{t("oauthManagement.paymentApps")}</CardTitle>
          <CardDescription>{t("oauthManagement.paymentIntro")}</CardDescription>
        </div>
        <CardAction>
          <Button type="button" disabled={!enabled} onClick={onCreate}>
            <Plus data-icon="inline-start" />
            {t("oauthManagement.applyPaymentApp")}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 py-4">
        {disabledReason ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            {disabledReason}
          </div>
        ) : null}

        {applications.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
            <p className="text-sm font-medium">{t("oauthManagement.noPaymentApps")}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t("oauthManagement.paymentEmptyDescription")}</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {applications.map((application) => (
              <article key={application.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold">{application.name}</h3>
                      <PaymentApplicationStatusBadge status={application.status} />
                    </div>
                    <p className="mt-2 break-all text-xs text-muted-foreground">Payment ID: <code>{application.paymentId}</code></p>
                    {application.description ? <p className="mt-2 text-sm leading-6 text-muted-foreground">{application.description}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(application.status === "PENDING" || application.status === "REJECTED") && enabled ? (
                      <Button type="button" variant="outline" onClick={() => onEdit(application)}>
                        {t("oauthManagement.editAndResubmit")}
                      </Button>
                    ) : null}
                    <Button type="button" variant="outline" disabled={isPending || !enabled} onClick={() => onResetSecret(application)}>
                      <RotateCcw data-icon="inline-start" />
                      {t("oauthManagement.resetSecretKey")}
                    </Button>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 text-xs text-muted-foreground lg:grid-cols-3">
                  <div className="rounded-[16px] bg-muted/35 px-3 py-2">
                    <p className="font-medium text-foreground">{t("oauthManagement.websiteUrl")}</p>
                    <p className="mt-2 break-all">{application.homepageUrl || t("oauthManagement.notProvided")}</p>
                  </div>
                  <div className="rounded-[16px] bg-muted/35 px-3 py-2">
                    <p className="font-medium text-foreground">{t("oauthManagement.paymentCallback")}</p>
                    <p className="mt-2 break-all">{application.callbackUrl}</p>
                  </div>
                  <div className="rounded-[16px] bg-muted/35 px-3 py-2">
                    <p className="font-medium text-foreground">{t("oauthManagement.reviewAndSecret")}</p>
                    <p className="mt-2">{t("oauthManagement.created", { date: formatDateTime(application.createdAt) })}</p>
                    <p className="mt-1">{t("oauthManagement.reviewed", { date: application.reviewedAt ? formatDateTime(application.reviewedAt) : t("oauthManagement.pending") })}</p>
                    <p className="mt-1">{t("oauthManagement.secretKeyLabel")}{application.secretRotatedAt ? t("oauthManagement.resetAt", { date: formatDateTime(application.secretRotatedAt) }) : t("oauthManagement.generatedAtCreation")}</p>
                  </div>
                </div>
                {application.reviewNote ? (
                  <div className="mt-3 rounded-[16px] border border-dashed border-border bg-background px-3 py-2 text-sm text-muted-foreground">
                    {t("oauthManagement.reviewNote", { note: application.reviewNote })}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function PaymentTransactionsCard({ data }: { data: PaymentTransactionPageData }) {
  const t = useTranslations("member")
  const pagination = data.pagination
  const statusOptions = [
    { value: "ALL", label: t("oauthManagement.allStatuses") },
    { value: "PENDING", label: t("oauthManagement.awaitingPayment") },
    { value: "PROCESSING", label: t("oauthManagement.processing") },
    { value: "COMPLETED", label: t("oauthManagement.completed") },
    { value: "FAILED", label: t("oauthManagement.failed") },
    { value: "CANCELLED", label: t("oauthManagement.cancelled") },
    { value: "REFUNDED", label: t("oauthManagement.refunded") },
  ]

  function buildPageHref(page: number) {
    const query = new URLSearchParams({
      tab: "oauth-apps",
      paymentOrderPage: String(page),
      paymentOrderPageSize: String(pagination.pageSize),
    })

    if (data.filters.keyword) {
      query.set("paymentOrderKeyword", data.filters.keyword)
    }

    if (data.filters.status !== "ALL") {
      query.set("paymentOrderStatus", data.filters.status)
    }

    return `/settings?${query.toString()}`
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <div>
          <CardTitle>{t("oauthManagement.myOrders")}</CardTitle>
          <CardDescription>{t("oauthManagement.ordersDescription")}</CardDescription>
        </div>
        <CardAction>
          <Badge variant="secondary" className="rounded-full">{t("oauthManagement.orderCount", { count: formatNumber(data.summary.total) })}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 py-4">
        <div className="grid gap-3 md:grid-cols-4">
          <PaymentMetric label={t("oauthManagement.totalOrderAmount")} value={t("oauthManagement.pointsAmount", { amount: formatCompactPointValue(data.summary.totalAmount) })} />
          <PaymentMetric label={t("oauthManagement.platformFee")} value={t("oauthManagement.pointsAmount", { amount: formatCompactPointValue(data.summary.totalPlatformFee) })} />
          <PaymentMetric label={t("oauthManagement.completed")} value={t("oauthManagement.orderCount", { count: formatNumber(data.summary.completed) })} />
          <PaymentMetric label={t("oauthManagement.pendingOrders")} value={t("oauthManagement.orderCount", { count: formatNumber(data.summary.pending + data.summary.processing) })} />
        </div>

        <form className="grid gap-3 rounded-2xl border border-border bg-muted/20 p-3 md:grid-cols-[minmax(180px,1fr)_150px_120px_auto]">
          <input type="hidden" name="tab" value="oauth-apps" />
          <input type="hidden" name="paymentOrderPage" value="1" />
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">{t("oauthManagement.searchOrders")}</span>
            <Input name="paymentOrderKeyword" defaultValue={data.filters.keyword} placeholder={t("oauthManagement.orderSearchPlaceholder")} className="h-10 rounded-full" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">{t("oauthManagement.status")}</span>
            <select name="paymentOrderStatus" defaultValue={data.filters.status} className="h-10 rounded-full border border-border bg-background px-3 text-sm outline-hidden">
              {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">{t("oauthManagement.perPage")}</span>
            <select name="paymentOrderPageSize" defaultValue={String(data.pagination.pageSize)} className="h-10 rounded-full border border-border bg-background px-3 text-sm outline-hidden">
              {[10, 20, 50].map((item) => <option key={item} value={item}>{t("oauthManagement.rows", { count: item })}</option>)}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <Button type="submit">{t("oauthManagement.filter")}</Button>
            <Link href="/settings?tab=oauth-apps">
              <Button type="button" variant="outline">{t("oauthManagement.reset")}</Button>
            </Link>
          </div>
        </form>

        {data.transactions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center">
            <p className="text-sm font-medium">{t("oauthManagement.noOrders")}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t("oauthManagement.noOrdersDescription")}</p>
          </div>
        ) : (
          <div className="divide-y divide-border rounded-2xl border border-border">
            {data.transactions.map((transaction) => (
              <PaymentTransactionRow key={transaction.id} transaction={transaction} />
            ))}
          </div>
        )}

        {pagination.totalPages > 1 ? (
          <PageNumberPagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            hasPrevPage={pagination.hasPrevPage}
            hasNextPage={pagination.hasNextPage}
            buildHref={buildPageHref}
            labels={{ previous: t("posts.prevPage"), next: t("posts.nextPage"), navigation: t("posts.paginationNav") }}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

function PaymentMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}

function PaymentTransactionRow({ transaction }: { transaction: PaymentTransactionListItem }) {
  const t = useTranslations("member")
  return (
    <article className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.3fr)_180px_220px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{transaction.description}</h3>
          <PaymentTransactionStatusBadge status={transaction.status} expired={transaction.expired} />
        </div>
        <p className="mt-2 break-all text-xs text-muted-foreground">{t("oauthManagement.transactionId")}<code>{transaction.transactionId}</code></p>
        <p className="mt-1 break-all text-xs text-muted-foreground">{t("oauthManagement.externalOrderId")}<code>{transaction.externalReference}</code></p>
        {transaction.errorMessage ? <p className="mt-2 text-xs text-muted-foreground">{t("oauthManagement.errorMessage", { message: transaction.errorMessage })}</p> : null}
      </div>
      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">{t("oauthManagement.amountPoints", { amount: formatCompactPointValue(transaction.amount) })}</p>
        <p>{t("oauthManagement.platformFee")}：{t("oauthManagement.amountPoints", { amount: formatCompactPointValue(transaction.platformFee) })}</p>
        <p>{t("oauthManagement.paymentApplication")}：{transaction.application.name}</p>
        <p className="break-all">Payment ID：<code>{transaction.application.paymentId}</code></p>
      </div>
      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
        <p>{t("oauthManagement.payer", { name: transaction.payer ? `${transaction.payer.displayName} @${transaction.payer.username}` : t("oauthManagement.unpaid") })}</p>
        <p>{t("oauthManagement.created", { date: formatDateTime(transaction.createdAt) })}</p>
        <p>{t("oauthManagement.expiresAt", { date: formatDateTime(transaction.expiresAt) })}</p>
        {transaction.paidAt ? <p>{t("oauthManagement.paidAt", { date: formatDateTime(transaction.paidAt) })}</p> : null}
      </div>
    </article>
  )
}

function AuthorizedSitesCard({
  sites,
  isPending,
  onRevoke,
}: {
  sites: OAuthAuthorizedSiteListItem[]
  isPending: boolean
  onRevoke: (site: OAuthAuthorizedSiteListItem) => void
}) {
  const t = useTranslations("member")
  return (
    <Card>
      <CardHeader className="border-b">
        <div>
          <CardTitle>{t("oauthManagement.authorizedSites")}</CardTitle>
          <CardDescription>{t("oauthManagement.authorizedSitesDescription")}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 py-4">
        {sites.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
            <p className="text-sm font-medium">{t("oauthManagement.noAuthorizedSites")}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t("oauthManagement.authorizedSitesEmptyDescription")}</p>
          </div>
        ) : (
          sites.map((site) => (
            <article key={site.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold">{site.name}</h3>
                    <OAuthClientStatusBadge status={site.status} />
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {t("oauthManagement.authorizationScope")}<code>{site.scopes.join(" ")}</code>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("oauthManagement.firstAuthorized", { date: formatDateTime(site.authorizedAt) })} · {t("oauthManagement.lastUpdated", { date: formatDateTime(site.updatedAt) })}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("oauthManagement.activeTokens", { access: site.activeAccessTokenCount, refresh: site.activeRefreshTokenCount })}
                  </p>
                  {site.homepageUrl ? (
                    <p className="mt-2 break-all text-xs text-muted-foreground">{t("oauthManagement.homepage", { url: site.homepageUrl })}</p>
                  ) : null}
                </div>
                <Button type="button" variant="outline" disabled={isPending} onClick={() => onRevoke(site)}>
                  {t("oauthManagement.revoke")}
                </Button>
              </div>
            </article>
          ))
        )}
      </CardContent>
    </Card>
  )
}

function OAuthIntegrationDocs() {
  const t = useTranslations("member")
  const [oauthDemoOpen, setOauthDemoOpen] = useState(false)
  const [paymentDemoOpen, setPaymentDemoOpen] = useState(false)
  const localizedOAuthDemoCode = oauthDemoCode
    .replaceAll("固定配置：把这里替换成你创建 OAuth 应用后拿到的值，不使用 .env。", t("oauthManagement.oauthDemoConfigComment"))
    .replaceAll("需要 Node.js 18+，因为示例直接使用全局 fetch。", t("oauthManagement.node18Requirement"))
    .replaceAll("本地最小 demo 只监听 http:// 回调地址。", t("oauthManagement.httpLocalCallbackRequirement"))
    .replaceAll("PKCE：code_verifier 留在本地，授权页只传 code_challenge。", t("oauthManagement.oauthPkceComment"))
    .replaceAll("OAuth 登录示例已启动。", t("oauthManagement.oauthStarted"))
    .replaceAll("回调地址：", t("oauthManagement.callbackAddress"))
    .replaceAll("授权地址：", t("oauthManagement.authorizationAddress"))
    .replaceAll("用户登录并同意授权后，浏览器会跳回 redirectUri，并携带 code 和 state。", t("oauthManagement.userConsentComment"))
    .replaceAll("已收到授权码，开始换取 token。", t("oauthManagement.authorizationCodeReceived"))
    .replaceAll("Token 响应：", t("oauthManagement.tokenResponse"))
    .replaceAll("用户信息：", t("oauthManagement.userInfo"))
    .replaceAll("可以回到终端查看结果。", t("oauthManagement.loginComplete"))
    .replaceAll("等待 OAuth 回调超时。", t("oauthManagement.oauthCallbackTimeout"))
  const localizedPaymentDemoCode = paymentDemoCode
    .replaceAll("固定配置：把这里替换成你创建 Payment 应用后拿到的值，不使用 .env。", t("oauthManagement.paymentDemoConfigComment"))
    .replaceAll("演示订单：order_id 在同一个 Payment 应用下必须唯一。", t("oauthManagement.paymentDemoOrderComment"))
    .replaceAll("Node.js 最小 Payment Demo", t("oauthManagement.paymentDemoOrderDescription"))
    .replaceAll("需要 Node.js 18+，因为示例直接使用全局 fetch。", t("oauthManagement.node18Requirement"))
    .replaceAll("本地最小 demo 只监听 http:// 回调地址。", t("oauthManagement.httpLocalCallbackRequirement"))
    .replaceAll("支付链接：", t("oauthManagement.paymentLink"))
    .replaceAll("用户在 NodeLoc 登录并支付后，浏览器会跳回 callbackUrl。", t("oauthManagement.paymentUserCallbackComment"))
    .replaceAll("已收到并验证回调：", t("oauthManagement.paymentCallbackReceived"))
    .replaceAll("可选：主动查询支付状态，适合回调丢失或用户关闭浏览器时兜底。", t("oauthManagement.paymentQueryComment"))
    .replaceAll("查询结果：", t("oauthManagement.paymentQueryResult"))
    .replaceAll("NodeLoc Payment 使用 SHA256(Secret Key) 作为 HMAC key。", t("oauthManagement.paymentHmacComment"))
    .replaceAll("可以回到终端查看结果。", t("oauthManagement.paymentCallbackVerified"))
    .replaceAll("等待支付回调超时。", t("oauthManagement.paymentCallbackTimeout"))

  async function copyOAuthDemoCode() {
    try {
      await navigator.clipboard.writeText(localizedOAuthDemoCode)
      toast.success(t("oauthManagement.copyCode"), t("oauthManagement.tabDocs"))
    } catch {
      toast.error(t("oauthManagement.copyFailed"), t("oauthManagement.tabDocs"))
    }
  }

  async function copyPaymentDemoCode() {
    try {
      await navigator.clipboard.writeText(localizedPaymentDemoCode)
      toast.success(t("oauthManagement.copyCode"), t("oauthManagement.tabDocs"))
    } catch {
      toast.error(t("oauthManagement.copyFailed"), t("oauthManagement.tabDocs"))
    }
  }

  const localizedOAuthEndpoints = [
    { label: t("oauthManagement.oauthAuthorizeEndpoint"), value: oauthEndpointRows[0].value },
    { label: t("oauthManagement.oauthTokenEndpoint"), value: oauthEndpointRows[1].value },
    { label: t("oauthManagement.userInfoEndpoint"), value: oauthEndpointRows[2].value },
    { label: t("oauthManagement.revokeTokenEndpoint"), value: oauthEndpointRows[3].value },
  ]
  const localizedPaymentEndpoints = [
    { label: t("oauthManagement.paymentCreateEndpoint"), value: paymentEndpointRows[0].value },
    { label: t("oauthManagement.paymentRedirectEndpoint"), value: paymentEndpointRows[1].value },
    { label: t("oauthManagement.paymentQueryEndpoint"), value: paymentEndpointRows[2].value },
    { label: t("oauthManagement.paymentCallbackEndpoint"), value: paymentEndpointRows[3].value },
  ]
  const localizedAuthorizationParameters = [
    { name: "client_id", description: t("oauthManagement.authorizationDescriptionClientId") },
    { name: "redirect_uri", description: t("oauthManagement.authorizationDescriptionRedirect") },
    { name: "response_type", description: t("oauthManagement.authorizationDescriptionResponse") },
    { name: "scope", description: t("oauthManagement.authorizationDescriptionScope") },
    { name: "state", description: t("oauthManagement.authorizationDescriptionState") },
    { name: "code_challenge", description: t("oauthManagement.authorizationDescriptionChallenge") },
    { name: "code_challenge_method", description: t("oauthManagement.authorizationDescriptionMethod") },
  ]
  const localizedTokenParameters = [
    { name: "grant_type", description: t("oauthManagement.tokenGrantType") },
    { name: "code", description: t("oauthManagement.tokenCode") },
    { name: "redirect_uri", description: t("oauthManagement.tokenRedirect") },
    { name: "code_verifier", description: t("oauthManagement.tokenVerifier") },
    { name: "client_id / client_secret", description: t("oauthManagement.tokenCredentials") },
  ]
  const localizedPaymentCreateParameters = [
    { name: "amount", description: t("oauthManagement.paymentCreateAmount") },
    { name: "description", description: t("oauthManagement.paymentCreateDescription") },
    { name: "order_id", description: t("oauthManagement.paymentCreateOrderId") },
    { name: "signature", description: t("oauthManagement.paymentCreateSignature") },
  ]
  const localizedPaymentCallbackParameters = [
    { name: "transaction_id", description: t("oauthManagement.callbackTransactionId") },
    { name: "external_reference", description: t("oauthManagement.callbackReference") },
    { name: "amount / platform_fee", description: t("oauthManagement.callbackAmountFee") },
    { name: "status / paid_at", description: t("oauthManagement.callbackStatusTime") },
    { name: "signature", description: t("oauthManagement.callbackSignature") },
  ]
  const localizedOAuthFlow = [
    t("oauthManagement.oauthFlowStep1"),
    t("oauthManagement.oauthFlowStep2"),
    t("oauthManagement.oauthFlowStep3"),
    t("oauthManagement.oauthFlowStep4"),
    t("oauthManagement.oauthFlowStep5"),
  ]
  const localizedPaymentFlow = [
    t("oauthManagement.paymentFlowStep1"),
    t("oauthManagement.paymentFlowStep2"),
    t("oauthManagement.paymentFlowStep3"),
    t("oauthManagement.paymentFlowStep4"),
    t("oauthManagement.paymentFlowStep5"),
  ]

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/20">
          <div>
            <CardTitle>{t("oauthManagement.integrationDocs")}</CardTitle>
            <CardDescription>{t("oauthManagement.docsDescription")}</CardDescription>
          </div>
          <CardAction>
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">OAuth PKCE</Badge>
              <Badge variant="secondary">Payment HMAC</Badge>
            </div>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-6 py-5">
          <section className="grid gap-4 xl:grid-cols-2">
            <article className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Badge variant="outline">OAuth</Badge>
                  <h3 className="mt-3 text-base font-semibold">{t("oauthManagement.oauthSignInTitle")}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {t("oauthManagement.oauthSignInDescription")}
                  </p>
                </div>
                <Button type="button" variant="outline" onClick={() => setOauthDemoOpen(true)}>
                  <Code2 data-icon="inline-start" />
                  {t("oauthManagement.nodeExample")}
                </Button>
              </div>
              <EndpointGrid rows={localizedOAuthEndpoints} />
            </article>

            <article className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Badge variant="outline">Payment</Badge>
                  <h3 className="mt-3 text-base font-semibold">{t("oauthManagement.pointsPaymentTitle")}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {t("oauthManagement.pointsPaymentDescription")}
                  </p>
                </div>
                <Button type="button" variant="outline" onClick={() => setPaymentDemoOpen(true)}>
                  <Code2 data-icon="inline-start" />
                  {t("oauthManagement.nodeExample")}
                </Button>
              </div>
              <EndpointGrid rows={localizedPaymentEndpoints} />
            </article>
          </section>

          <section className="grid gap-4 xl:grid-cols-2">
            <div className="rounded-2xl border border-border p-4">
              <div>
                <h3 className="text-base font-semibold">{t("oauthManagement.oauthFlowTitle")}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{t("oauthManagement.oauthFlowDescription")}</p>
              </div>
              <FlowSteps steps={localizedOAuthFlow} />
            </div>

            <div className="rounded-2xl border border-border p-4">
              <div>
                <h3 className="text-base font-semibold">{t("oauthManagement.paymentFlowTitle")}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{t("oauthManagement.paymentFlowDescription")}</p>
              </div>
              <FlowSteps steps={localizedPaymentFlow} />
            </div>
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <ParameterReference title={t("oauthManagement.authorizeParameters")} rows={localizedAuthorizationParameters} />
            <ParameterReference title={t("oauthManagement.tokenParameters")} rows={localizedTokenParameters} />
          </div>

          <section className="rounded-2xl border border-dashed border-border bg-muted/20 p-4">
            <h3 className="text-sm font-semibold">{t("oauthManagement.authorizeExample")}</h3>
            <code className="mt-3 block break-all text-xs leading-6 text-muted-foreground">
              {t("oauthManagement.authorizeExampleText")}
            </code>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              {t("oauthManagement.callbackGuidance")}
            </p>
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <ParameterReference title={t("oauthManagement.paymentCreateParameters")} rows={localizedPaymentCreateParameters} />
            <ParameterReference title={t("oauthManagement.paymentCallbackParameters")} rows={localizedPaymentCallbackParameters} />
          </div>

          <section className="rounded-2xl border border-dashed border-border bg-muted/20 p-4">
            <h3 className="text-sm font-semibold">{t("oauthManagement.signatureExample")}</h3>
            <code className="mt-3 block break-all text-xs leading-6 text-muted-foreground">
              {t("oauthManagement.signatureExampleText")}
            </code>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              {t("oauthManagement.paymentTransferGuidance")}
            </p>
          </section>
        </CardContent>
      </Card>

      {oauthDemoOpen ? (
        <Modal
          open
          title={t("oauthManagement.oauthDemoTitle")}
          size="xl"
          onClose={() => setOauthDemoOpen(false)}
          footer={(
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" onClick={copyOAuthDemoCode}>
                <Copy data-icon="inline-start" />
                {t("oauthManagement.copyCode")}
              </Button>
              <Button type="button" onClick={() => setOauthDemoOpen(false)}>{t("oauthManagement.close")}</Button>
            </div>
          )}
        >
          <pre className="max-h-[65vh] overflow-auto rounded-xl border border-border bg-muted/35 p-4 text-xs leading-6">
            <code>{localizedOAuthDemoCode}</code>
          </pre>
        </Modal>
      ) : null}

      {paymentDemoOpen ? (
        <Modal
          open
          title={t("oauthManagement.paymentDemoTitle")}
          size="xl"
          onClose={() => setPaymentDemoOpen(false)}
          footer={(
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" onClick={copyPaymentDemoCode}>
                <Copy data-icon="inline-start" />
                {t("oauthManagement.copyCode")}
              </Button>
              <Button type="button" onClick={() => setPaymentDemoOpen(false)}>{t("oauthManagement.close")}</Button>
            </div>
          )}
        >
          <pre className="max-h-[65vh] overflow-auto rounded-xl border border-border bg-muted/35 p-4 text-xs leading-6">
            <code>{localizedPaymentDemoCode}</code>
          </pre>
        </Modal>
      ) : null}
    </>
  )
}

function EndpointGrid({
  rows,
}: {
  rows: Array<{ label: string; value: string }>
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {rows.map((item) => (
        <div key={item.label} className="rounded-xl bg-muted/30 px-3 py-2">
          <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
          <code className="mt-1 block break-all text-sm">{item.value}</code>
        </div>
      ))}
    </div>
  )
}

function FlowSteps({ steps }: { steps: string[] }) {
  return (
    <ol className="mt-4 flex flex-col gap-3">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-3 text-sm leading-6 text-muted-foreground">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {index + 1}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  )
}

function ParameterReference({
  title,
  rows,
}: {
  title: string
  rows: Array<{ name: string; description: string }>
}) {
  return (
    <section className="rounded-xl border border-border">
      <div className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      <div className="divide-y divide-border">
        {rows.map((row) => (
          <div key={row.name} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[180px_minmax(0,1fr)]">
            <code className="break-all text-foreground">{row.name}</code>
            <p className="leading-6 text-muted-foreground">{row.description}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function OAuthClientFormModal({
  open,
  client,
  isPending,
  onClose,
  onSecret,
  startTransition,
}: {
  open: boolean
  client: OAuthClientListItem | null
  isPending: boolean
  onClose: () => void
  onSecret: (payload: { clientId: string; clientSecret: string }) => void
  startTransition: ReturnType<typeof useTransition>[1]
}) {
  const t = useTranslations("member")
  const router = useRouter()
  const [form, setForm] = useState<OAuthClientFormState>(() => getInitialForm(client))

  if (!open) {
    return null
  }

  function updateForm<K extends keyof OAuthClientFormState>(key: K, value: OAuthClientFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function toggleScope(scope: string, checked: boolean) {
    setForm((current) => {
      const next = checked
        ? Array.from(new Set([...current.scopes, scope]))
        : current.scopes.filter((item) => item !== scope)

      return {
        ...current,
        scopes: next.includes("openid") ? next : ["openid", ...next],
      }
    })
  }

  function submit() {
    startTransition(async () => {
      try {
        const response = await fetch("/api/oauth/clients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: client ? "update" : "create",
            id: client?.id,
            name: form.name,
            description: form.description,
            homepageUrl: form.homepageUrl,
            logoUrl: form.logoUrl,
            redirectUris: form.redirectUris,
            scopes: form.scopes,
          }),
        })
        const result = await response.json().catch(() => null)

        if (!response.ok || result?.code !== 0) {
          throw new Error(result?.message ?? t("oauthManagement.oauthAppSubmitFailed"))
        }

        toast.success(client ? t("oauthManagement.oauthAppResubmitted") : t("oauthManagement.oauthAppSubmitted"), t("oauthManagement.oauthApplication"))
        if (!client) {
          onSecret({
            clientId: String(result.data?.client?.clientId ?? ""),
            clientSecret: String(result.data?.clientSecret ?? ""),
          })
        }
        if (client) {
          router.refresh()
        }
        onClose()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("oauthManagement.oauthAppSubmitFailed"), t("oauthManagement.oauthApplication"))
      }
    })
  }

  return (
    <FormModal
      open
      title={client ? t("oauthManagement.editOAuth") : t("oauthManagement.applyOAuth")}
      description={t("oauthManagement.oauthCallbackDescription")}
      size="lg"
      closeDisabled={isPending}
      closeOnEscape={!isPending}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      footer={({ formId }) => (
        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" disabled={isPending} onClick={onClose}>{t("oauthManagement.cancel")}</Button>
          <Button type="submit" form={formId} disabled={isPending}>{isPending ? t("oauthManagement.submitting") : t("oauthManagement.submitReview")}</Button>
        </div>
      )}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("oauthManagement.appName")}</span>
          <Input value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder={t("oauthManagement.oauthAppNamePlaceholder")} required />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("oauthManagement.appHomepage")}</span>
          <Input value={form.homepageUrl} onChange={(event) => updateForm("homepageUrl", event.target.value)} placeholder="https://example.com" />
        </label>
      </div>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("oauthManagement.appDescription")}</span>
        <Textarea value={form.description} onChange={(event) => updateForm("description", event.target.value)} rows={4} placeholder={t("oauthManagement.oauthDescriptionPlaceholder")} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("oauthManagement.logoUrl")}</span>
        <Input value={form.logoUrl} onChange={(event) => updateForm("logoUrl", event.target.value)} placeholder="https://example.com/logo.png" />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("oauthManagement.redirectUris")}</span>
        <Textarea value={form.redirectUris} onChange={(event) => updateForm("redirectUris", event.target.value)} rows={5} placeholder={t("oauthManagement.redirectUrisPlaceholder")} required />
        <span className="text-xs text-muted-foreground">{t("oauthManagement.redirectUriExact")}</span>
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("oauthManagement.applicationScopes")}</span>
        <div className="grid gap-2">
          {scopeOptions.map((scope) => (
            <label key={scope.value} className="flex items-start gap-3 rounded-xl border border-border px-3 py-2">
              <input
                type="checkbox"
                checked={form.scopes.includes(scope.value)}
                disabled={scope.value === "openid"}
                onChange={(event) => toggleScope(scope.value, event.target.checked)}
                className="mt-1"
              />
              <span>
                <span className="block text-sm font-medium">{scope.label}</span>
                <span className="text-xs leading-5 text-muted-foreground">{scope.value === "openid" ? t("oauthManagement.scopeOpenId") : scope.value === "profile" ? t("oauthManagement.scopeProfile") : t("oauthManagement.scopeEmail")}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
    </FormModal>
  )
}

function PaymentApplicationFormModal({
  open,
  application,
  isPending,
  onClose,
  onSecret,
  startTransition,
}: {
  open: boolean
  application: PaymentApplicationListItem | null
  isPending: boolean
  onClose: () => void
  onSecret: (payload: { paymentId: string; secretKey: string }) => void
  startTransition: ReturnType<typeof useTransition>[1]
}) {
  const t = useTranslations("member")
  const router = useRouter()
  const [form, setForm] = useState<PaymentApplicationFormState>(() => getInitialPaymentForm(application))

  if (!open) {
    return null
  }

  function updateForm<K extends keyof PaymentApplicationFormState>(key: K, value: PaymentApplicationFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function submit() {
    startTransition(async () => {
      try {
        const response = await fetch("/api/payment/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: application ? "update" : "create",
            id: application?.id,
            name: form.name,
            description: form.description,
            homepageUrl: form.homepageUrl,
            callbackUrl: form.callbackUrl,
          }),
        })
        const result = await response.json().catch(() => null)

        if (!response.ok || result?.code !== 0) {
          throw new Error(result?.message ?? t("oauthManagement.paymentAppSubmitFailed"))
        }

        toast.success(application ? t("oauthManagement.paymentAppResubmitted") : t("oauthManagement.paymentAppSubmitted"), t("oauthManagement.paymentApplication"))
        if (!application) {
          onSecret({
            paymentId: String(result.data?.application?.paymentId ?? ""),
            secretKey: String(result.data?.secretKey ?? ""),
          })
        }
        if (application) {
          router.refresh()
        }
        onClose()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("oauthManagement.paymentAppSubmitFailed"), t("oauthManagement.paymentApplication"))
      }
    })
  }

  return (
      <FormModal
        open
        title={application ? t("oauthManagement.paymentEdit") : t("oauthManagement.paymentApply")}
        description={t("oauthManagement.paymentFormDescription")}
      size="lg"
      closeDisabled={isPending}
      closeOnEscape={!isPending}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      footer={({ formId }) => (
        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" disabled={isPending} onClick={onClose}>{t("oauthManagement.cancel")}</Button>
          <Button type="submit" form={formId} disabled={isPending}>{isPending ? t("oauthManagement.submitting") : t("oauthManagement.submitReview")}</Button>
        </div>
      )}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("oauthManagement.appName")}</span>
          <Input value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder={t("oauthManagement.paymentAppNamePlaceholder")} required />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("oauthManagement.paymentHomepage")}</span>
          <Input value={form.homepageUrl} onChange={(event) => updateForm("homepageUrl", event.target.value)} placeholder="https://example.com" />
        </label>
      </div>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("oauthManagement.paymentCallbackRequired")}</span>
        <Input value={form.callbackUrl} onChange={(event) => updateForm("callbackUrl", event.target.value)} placeholder="https://example.com/payment/callback" required />
        <span className="text-xs text-muted-foreground">{t("oauthManagement.callbackParamsDescription")}</span>
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t("oauthManagement.appDescription")}</span>
        <Textarea value={form.description} onChange={(event) => updateForm("description", event.target.value)} rows={4} placeholder={t("oauthManagement.paymentDescriptionPlaceholder")} />
      </label>
    </FormModal>
  )
}

function SecretOnceModal({
  secret,
  onClose,
}: {
  secret: SecretOnceState | null
  onClose: () => void
}) {
  const t = useTranslations("member")
  if (!secret) {
    return null
  }
  const currentSecret = secret

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(t("oauthManagement.copied", { label }), currentSecret.namespace)
    } catch {
      toast.error(t("oauthManagement.copyFailed"), currentSecret.namespace)
    }
  }

  return (
    <Modal
      open
      title={currentSecret.title}
      description={currentSecret.description}
      size="md"
      onClose={onClose}
      footer={(
        <div className="flex justify-end">
          <Button type="button" onClick={onClose}>{t("oauthManagement.saved")}</Button>
        </div>
      )}
    >
      <div className="flex flex-col gap-3">
        {currentSecret.rows.map((row) => (
          <SecretRow key={row.label} label={row.label} value={row.value} onCopy={() => copy(row.value, row.copyLabel)} />
        ))}
        <div className="rounded-xl border border-dashed border-border bg-muted/35 px-4 py-3 text-xs leading-6 text-muted-foreground">
          {currentSecret.warning}
        </div>
      </div>
    </Modal>
  )
}

function SecretRow({ label, value, onCopy }: { label: string; value: string; onCopy: () => void }) {
  const t = useTranslations("member")
  return (
    <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Button type="button" variant="outline" size="sm" onClick={onCopy}>
          <Copy data-icon="inline-start" />
          {t("oauthManagement.copy")}
        </Button>
      </div>
      <code className="block break-all text-sm">{value}</code>
    </div>
  )
}

function OAuthClientStatusBadge({ status }: { status: OAuthClientListItem["status"] }) {
  const t = useTranslations("member")
  if (status === "APPROVED") {
    return (
      <Badge className="border-transparent bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200">
        <CheckCircle2 data-icon="inline-start" />
        {t("oauthManagement.approved")}
      </Badge>
    )
  }

  if (status === "REJECTED") {
    return <Badge className="border-transparent bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200">{t("oauthManagement.rejected")}</Badge>
  }

  if (status === "DISABLED") {
    return <Badge className="border-transparent bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-200">{t("oauthManagement.disabled")}</Badge>
  }

  return (
    <Badge className="border-transparent bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200">
      <KeyRound data-icon="inline-start" />
      {t("oauthManagement.pendingReview")}
    </Badge>
  )
}

function PaymentTransactionStatusBadge({
  status,
  expired,
}: {
  status: PaymentTransactionListItem["status"]
  expired?: boolean
}) {
  const t = useTranslations("member")
  if (status === "COMPLETED") {
    return (
      <Badge variant="secondary">
        <CheckCircle2 data-icon="inline-start" />
        {t("oauthManagement.completed")}
      </Badge>
    )
  }

  if (status === "PENDING") {
    return (
      <Badge variant="outline">
        <ReceiptText data-icon="inline-start" />
        {expired ? t("oauthManagement.expired") : t("oauthManagement.awaitingPayment")}
      </Badge>
    )
  }

  if (status === "PROCESSING") {
    return <Badge variant="outline">{t("oauthManagement.processing")}</Badge>
  }

  if (status === "FAILED") {
    return <Badge variant="outline">{t("oauthManagement.failed")}</Badge>
  }

  if (status === "CANCELLED") {
    return <Badge variant="outline">{t("oauthManagement.cancelled")}</Badge>
  }

  return <Badge variant="outline">{t("oauthManagement.refunded")}</Badge>
}

function PaymentApplicationStatusBadge({ status }: { status: PaymentApplicationListItem["status"] }) {
  const t = useTranslations("member")
  if (status === "ACTIVE") {
    return (
      <Badge className="border-transparent bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200">
        <CreditCard data-icon="inline-start" />
        {t("oauthManagement.approved")}
      </Badge>
    )
  }

  if (status === "REJECTED") {
    return <Badge className="border-transparent bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200">{t("oauthManagement.rejected")}</Badge>
  }

  if (status === "DISABLED") {
    return <Badge className="border-transparent bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-200">{t("oauthManagement.disabled")}</Badge>
  }

  return (
    <Badge className="border-transparent bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200">
      <KeyRound data-icon="inline-start" />
      {t("oauthManagement.pendingReview")}
    </Badge>
  )
}
