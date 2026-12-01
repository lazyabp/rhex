"use client"

import Image from "next/image"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"

import { Modal } from "@/components/ui/modal"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { Button } from "@/components/ui/rbutton"
import { toast } from "@/components/ui/toast"
import { formatCompactPointValue } from "@/lib/formatters"
import type {
  PaymentGatewayCheckoutMethodOption,
  PaymentGatewayClientType,
  PaymentGatewayCryptoPaymentDetails,
  PaymentGatewayTopupPackage,
} from "@/lib/payment-gateway.types"

interface PointsTopupCardProps {
  enabled: boolean
  pointName: string
  packages: PaymentGatewayTopupPackage[]
  paymentMethods?: PaymentGatewayCheckoutMethodOption[]
  initialRuntimeClientType?: WebRuntimeClientType
  customAmountEnabled?: boolean
  customMinAmountFen?: number
  customMaxAmountFen?: number
  customPointsPerYuan?: number
  heading?: string
  description?: string
  showStandaloneLink?: boolean
  standaloneHref?: string
}

interface PendingTopupOrderState {
  merchantOrderNo: string
  packageTitle: string
  totalPoints: number
  paymentMethodLabel: string
  qrCode: string
  qrDataUrl: string | null
  cryptoPayment: PaymentGatewayCryptoPaymentDetails | null
  statusText: string
}

type WebRuntimeClientType = Extract<PaymentGatewayClientType, "WEB_DESKTOP" | "WEB_MOBILE">
const TOPUP_PRIMARY_BUTTON_CLASS = "h-11 rounded-2xl bg-foreground px-5 text-background hover:bg-foreground/90"
const TOPUP_INPUT_GROUP_CLASS = "h-11 rounded-2xl bg-background/80"
const CRYPTO_NETWORK_TRANSLATION_KEYS: Record<
  PaymentGatewayCryptoPaymentDetails["networkCode"],
  | "card.cryptoNetwork.TRON_TRON20"
  | "card.cryptoNetwork.ETHEREUM_ERC20"
  | "card.cryptoNetwork.BSC_BEP20"
  | "card.cryptoNetwork.POLYGON"
  | "card.cryptoNetwork.SOLANA"
> = {
  TRON_TRON20: "card.cryptoNetwork.TRON_TRON20",
  ETHEREUM_ERC20: "card.cryptoNetwork.ETHEREUM_ERC20",
  BSC_BEP20: "card.cryptoNetwork.BSC_BEP20",
  POLYGON: "card.cryptoNetwork.POLYGON",
  SOLANA: "card.cryptoNetwork.SOLANA",
}
function submitCheckoutForm(html: string, errorMessage: string) {
  const container = document.createElement("div")
  container.style.display = "none"
  container.innerHTML = html
  document.body.appendChild(container)
  const form = container.querySelector("form")

  if (!(form instanceof HTMLFormElement)) {
    container.remove()
    throw new Error(errorMessage)
  }

  form.submit()
}

function formatAmountFen(amountFen: number) {
  return `¥${(amountFen / 100).toFixed(2)}`
}

function parseAmountInputToFen(value: string) {
  const normalized = value.trim()
  if (!normalized) {
    return null
  }

  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) {
    return null
  }

  const amount = Number(normalized)
  if (!Number.isFinite(amount) || amount <= 0) {
    return null
  }

  return Math.round(amount * 100)
}

function isVisiblePaymentMethod(method: PaymentGatewayCheckoutMethodOption, runtimeClientType: WebRuntimeClientType) {
  if (method.checkoutClientType === "QR_CODE") {
    return true
  }

  return method.checkoutClientType === runtimeClientType
}

type PaymentMethodHintKey =
  | "card.methodHint.scan"
  | "card.methodHint.mobileWeb"
  | "card.methodHint.web"
  | "card.methodHint.app"
  | "card.methodHint.miniApp"
  | "card.methodHint.payment"

function compactPaymentMethodHint(method: PaymentGatewayCheckoutMethodOption, t: (key: PaymentMethodHintKey) => string) {
  if (method.presentationType === "QR_CODE") {
    return t("card.methodHint.scan")
  }

  switch (method.checkoutClientType) {
    case "WEB_MOBILE":
      return t("card.methodHint.mobileWeb")
    case "WEB_DESKTOP":
      return t("card.methodHint.web")
    case "APP":
      return t("card.methodHint.app")
    case "MINI_APP":
      return t("card.methodHint.miniApp")
    default:
      return t("card.methodHint.payment")
  }
}

function getPaymentMethodDisplayPriority(method: PaymentGatewayCheckoutMethodOption, runtimeClientType: WebRuntimeClientType) {
  if (method.presentationType === "QR_CODE" && method.checkoutClientType === "QR_CODE") {
    return 40
  }

  if (method.checkoutClientType === runtimeClientType) {
    return 30
  }

  if (method.presentationType === "HTML_FORM") {
    return 20
  }

  if (method.presentationType === "REDIRECT") {
    return 20
  }

  if (method.checkoutClientType === "QR_CODE") {
    return 10
  }

  return 0
}

export function PointsTopupCard({
  enabled,
  pointName,
  packages,
  paymentMethods = [],
  initialRuntimeClientType = "WEB_DESKTOP",
  customAmountEnabled = false,
  customMinAmountFen = 0,
  customMaxAmountFen = 0,
  customPointsPerYuan = 0,
  heading,
  description = "",
  showStandaloneLink = false,
  standaloneHref = "/topup",
}: PointsTopupCardProps) {
  const router = useRouter()
  const locale = useLocale()
  const t = useTranslations("payments")
  const [loadingId, setLoadingId] = useState("")
  const [pendingOrder, setPendingOrder] = useState<PendingTopupOrderState | null>(null)
  const [customAmountInput, setCustomAmountInput] = useState("")
  const [runtimeClientType] = useState<WebRuntimeClientType>(initialRuntimeClientType)
  const [selectedMethodId, setSelectedMethodId] = useState(() => paymentMethods[0]?.id ?? "")

  const normalizedDescription = description.trim() || t("card.defaultDescription", { pointName })
  const customAmountFen = useMemo(() => parseAmountInputToFen(customAmountInput), [customAmountInput])
  const customAmountRangeText = customAmountEnabled
    ? t("card.amountRange", {
        minimum: formatAmountFen(customMinAmountFen),
        maximum: formatAmountFen(customMaxAmountFen),
        pointsPerYuan: formatCompactPointValue(customPointsPerYuan),
        pointName,
      })
    : ""
  const customAmountError = useMemo(() => {
    if (!customAmountEnabled || !customAmountInput.trim()) {
      return ""
    }
    if (customAmountFen === null) {
      return t("card.invalidAmount")
    }
    if (customAmountFen < customMinAmountFen || customAmountFen > customMaxAmountFen) {
      return t("card.amountOutOfRange", {
        minimum: formatAmountFen(customMinAmountFen),
        maximum: formatAmountFen(customMaxAmountFen),
      })
    }
    return ""
  }, [customAmountEnabled, customAmountFen, customAmountInput, customMaxAmountFen, customMinAmountFen, t])
  const customPoints = useMemo(() => {
    if (!customAmountEnabled || customAmountFen === null || customAmountFen <= 0 || customAmountError) {
      return 0
    }

    return Math.max(1, Math.floor((customAmountFen / 100) * customPointsPerYuan))
  }, [customAmountEnabled, customAmountError, customAmountFen, customPointsPerYuan])
  const displayPaymentMethods = useMemo(() => {
    const filtered = paymentMethods.filter((item) => isVisiblePaymentMethod(item, runtimeClientType))
    const source = filtered.length > 0 ? filtered : paymentMethods
    const deduped = new Map<string, PaymentGatewayCheckoutMethodOption>()

    for (const method of source) {
      const current = deduped.get(method.channelCode)
      if (!current) {
        deduped.set(method.channelCode, method)
        continue
      }

      const currentPriority = getPaymentMethodDisplayPriority(current, runtimeClientType)
      const nextPriority = getPaymentMethodDisplayPriority(method, runtimeClientType)

      if (nextPriority > currentPriority) {
        deduped.set(method.channelCode, method)
      }
    }

    return [...deduped.values()]
  }, [paymentMethods, runtimeClientType])
  const selectedPaymentMethod = displayPaymentMethods.find((item) => item.id === selectedMethodId) ?? displayPaymentMethods[0] ?? null

  useEffect(() => {
    if (displayPaymentMethods.some((item) => item.id === selectedMethodId)) {
      return
    }

    setSelectedMethodId(displayPaymentMethods[0]?.id ?? "")
  }, [selectedMethodId, displayPaymentMethods])

  useEffect(() => {
    const merchantOrderNo = pendingOrder?.merchantOrderNo
    if (!merchantOrderNo) {
      return
    }
    const activeMerchantOrderNo = merchantOrderNo

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    async function pollOrder() {
      try {
        const response = await fetch(`/api/payments/order?merchantOrderNo=${encodeURIComponent(activeMerchantOrderNo)}`, {
          method: "GET",
          cache: "no-store",
        })
        const result = await response.json()
        if (!response.ok || !result?.data) {
          throw new Error(t("card.orderStatusFailed"))
        }

        if (cancelled) {
          return
        }

        const nextData = result.data as {
          status: string
          fulfillmentStatus: string
        }

        if (nextData.status === "PAID" && nextData.fulfillmentStatus === "SUCCEEDED") {
          setPendingOrder(null)
          router.push(`/topup/result?merchantOrderNo=${encodeURIComponent(activeMerchantOrderNo)}`)
          return
        }

        if (["FAILED", "CLOSED", "REFUNDED"].includes(nextData.status) || nextData.fulfillmentStatus === "FAILED") {
          setPendingOrder((current) => current ? {
            ...current,
            statusText: t("card.orderClosed"),
          } : current)
          return
        }

        timer = setTimeout(() => {
          void pollOrder()
        }, 3000)
      } catch {
        if (cancelled) {
          return
        }

        setPendingOrder((current) => current ? {
          ...current,
          statusText: t("card.orderStatusFailed"),
        } : current)
      }
    }

    void pollOrder()

    return () => {
      cancelled = true
      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [pendingOrder?.merchantOrderNo, router, t])

  async function createTopupOrder(
    payload: { packageId?: string; customAmountFen?: number; preferredChannelCode?: string; clientType?: PaymentGatewayClientType },
    summary: { title: string; totalPoints: number; paymentMethodLabel: string },
  ) {
    try {
      const response = await fetch("/api/payments/topup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok || !result?.data) {
        throw new Error(t("card.checkoutFailed"))
      }

      const order = result.data as {
        merchantOrderNo: string
        presentation: {
          type: "HTML_FORM" | "QR_CODE" | "REDIRECT"
          html?: string
          qrCode?: string
          redirectUrl?: string
          cryptoPayment?: PaymentGatewayCryptoPaymentDetails
        }
      }

      if (order.presentation.type === "REDIRECT" && order.presentation.redirectUrl) {
        window.location.assign(order.presentation.redirectUrl)
        return
      }

      if (order.presentation.type === "HTML_FORM" && order.presentation.html) {
        submitCheckoutForm(order.presentation.html, t("card.formGenerationFailed"))
        return
      }

      if (order.presentation.type === "QR_CODE" && order.presentation.qrCode) {
        const { default: QRCode } = await import("qrcode")
        const qrDataUrl = await QRCode.toDataURL(order.presentation.qrCode, {
          width: 240,
          margin: 2,
        })

        setPendingOrder({
          merchantOrderNo: order.merchantOrderNo,
          packageTitle: summary.title,
          totalPoints: summary.totalPoints,
          paymentMethodLabel: summary.paymentMethodLabel,
          qrCode: order.presentation.qrCode,
          qrDataUrl,
          cryptoPayment: order.presentation.cryptoPayment ?? null,
          statusText: t("card.checkoutMethod", { paymentMethod: summary.paymentMethodLabel }),
        })
        return
      }

      throw new Error(t("card.missingPresentation"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("card.checkoutFailed"), t("card.checkoutErrorTitle"))
    }
  }

  async function handlePackageTopup(selectedPackage: PaymentGatewayTopupPackage) {
    if (!selectedPaymentMethod) {
      toast.error(t("card.noPaymentMethods"), t("card.checkoutErrorTitle"))
      return
    }

    setLoadingId(selectedPackage.id)
    try {
      await createTopupOrder(
        {
          packageId: selectedPackage.id,
          preferredChannelCode: selectedPaymentMethod.channelCode,
          clientType: selectedPaymentMethod.checkoutClientType,
        },
        {
          title: selectedPackage.title,
          totalPoints: selectedPackage.points + selectedPackage.bonusPoints,
          paymentMethodLabel: selectedPaymentMethod.label,
        },
      )
    } finally {
      setLoadingId("")
    }
  }

  async function handleCustomTopup() {
    if (!customAmountEnabled) {
      return
    }

    if (customAmountFen === null || customAmountError || customPoints <= 0) {
      toast.error(customAmountError || t("card.invalidCustomAmount"), t("card.checkoutErrorTitle"))
      return
    }
    if (!selectedPaymentMethod) {
      toast.error(t("card.noPaymentMethods"), t("card.checkoutErrorTitle"))
      return
    }

    setLoadingId("custom")
    try {
      await createTopupOrder(
        {
          customAmountFen,
          preferredChannelCode: selectedPaymentMethod.channelCode,
          clientType: selectedPaymentMethod.checkoutClientType,
        },
        {
          title: t("card.customOrderTitle", { amount: formatAmountFen(customAmountFen) }),
          totalPoints: customPoints,
          paymentMethodLabel: selectedPaymentMethod.label,
        },
      )
    } finally {
      setLoadingId("")
    }
  }

  if (!enabled || (packages.length === 0 && !customAmountEnabled)) {
    return null
  }

  return (
    <>
      <div className="flex flex-col gap-4 rounded-xl px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-medium">{heading || t("card.heading")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{normalizedDescription}</p>
          </div>
          {showStandaloneLink ? (
            <Link href={standaloneHref} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
              {t("card.standaloneLink")}
            </Link>
          ) : null}
        </div>

        {displayPaymentMethods.length > 0 ? (
          <div className="rounded-[18px] bg-card/70 p-3">
            <p className="text-sm font-semibold">{t("card.paymentMethods")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {displayPaymentMethods.map((method) => {
                const active = method.id === (selectedPaymentMethod?.id ?? "")

                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setSelectedMethodId(method.id)}
                    className={`flex min-h-[74px] min-w-[152px] w-auto shrink-0 flex-col rounded-[14px] border px-3 py-2 text-left transition-colors ${active ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:bg-accent hover:text-accent-foreground"}`}
                    aria-pressed={active}
                    title={method.label}
                  >
                    <div className="flex h-full flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold leading-tight">{method.label}</p>
                        {active ? (
                          <span className="text-[10px] font-medium leading-none">{t("card.selected")}</span>
                        ) : null}
                      </div>
                      <p className={`mt-1 text-[10px] leading-none ${active ? "text-background/70" : "text-muted-foreground"}`}>
                        {method.channelCode}
                      </p>
                      <div className="mt-auto flex items-end justify-between gap-2">
                        <span className={`text-[11px] leading-none ${active ? "text-background/78" : "text-muted-foreground"}`}>
                          {compactPaymentMethodHint(method, t)}
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card/40 p-4 text-sm text-muted-foreground">
            {t("card.methodsUnavailable")}
          </div>
        )}

        {packages.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {packages.map((item) => {
              const totalPoints = item.points + item.bonusPoints
              const bonusText = item.bonusPoints > 0
                ? t("card.bonus", { points: formatCompactPointValue(item.bonusPoints), pointName })
                : ""
              return (
                <div key={item.id} className="rounded-xl border border-border bg-card/70 p-4">
                  <p className="text-sm font-semibold">{item.title}</p>
                  <p className="mt-2 text-2xl font-semibold">{formatCompactPointValue(totalPoints)} <span className="text-sm font-normal text-muted-foreground">{pointName}</span></p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("card.basePoints", { points: formatCompactPointValue(item.points), pointName })}{bonusText}
                  </p>
                  <p className="mt-4 text-sm text-muted-foreground">{t("card.paymentAmount", { amount: formatAmountFen(item.amountFen) })}</p>
                  <Button
                    type="button"
                    size="lg"
                    className={`mt-4 w-full ${TOPUP_PRIMARY_BUTTON_CLASS}`}
                    disabled={loadingId !== "" || !selectedPaymentMethod}
                    onClick={() => void handlePackageTopup(item)}
                  >
                    {loadingId === item.id ? t("card.createOrder") : t("card.packageCheckout", { amount: formatAmountFen(item.amountFen) })}
                  </Button>
                </div>
              )
            })}
          </div>
        ) : null}

        {customAmountEnabled ? (
          <div className="rounded-xl border border-border bg-card/70 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{t("card.customAmount")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{customAmountRangeText}</p>
              </div>
              {customPoints > 0 ? (
                <div className="rounded-full bg-secondary px-3 py-1 text-xs text-muted-foreground">
                  {t("card.estimatedPoints", { points: formatCompactPointValue(customPoints), pointName })}
                </div>
              ) : null}
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <InputGroup className={`${TOPUP_INPUT_GROUP_CLASS} flex-1`}>
                <InputGroupAddon>
                  <InputGroupText>¥</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  value={customAmountInput}
                  onChange={(event) => setCustomAmountInput(event.target.value)}
                  placeholder={t("card.customAmountPlaceholder")}
                  inputMode="decimal"
                />
              </InputGroup>
              <Button
                type="button"
                size="lg"
                className={`w-full sm:w-auto ${TOPUP_PRIMARY_BUTTON_CLASS}`}
                disabled={loadingId !== "" || customAmountFen === null || Boolean(customAmountError) || customPoints <= 0 || !selectedPaymentMethod}
                onClick={() => void handleCustomTopup()}
              >
                {loadingId === "custom" ? t("card.createOrder") : t("card.customCheckout")}
              </Button>
            </div>
            {customAmountError ? <p className="mt-2 text-xs text-destructive">{customAmountError}</p> : null}
          </div>
        ) : null}
      </div>

      <Modal
        open={Boolean(pendingOrder)}
        onClose={() => setPendingOrder(null)}
        title={t("card.qrTitle")}
        description={pendingOrder?.statusText ?? t("card.selectedMethodPrompt")}
        size="md"
        footer={(
          <div className="flex w-full justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPendingOrder(null)}>{t("card.close")}</Button>
          </div>
        )}
      >
        {pendingOrder ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-border bg-background px-4 py-4 text-center">
              <p className="text-sm font-medium">{pendingOrder.packageTitle}</p>
              <p className="mt-2 text-xs text-muted-foreground">{t("card.orderNumber", { orderNumber: pendingOrder.merchantOrderNo })}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("card.paymentMethod", { paymentMethod: pendingOrder.paymentMethodLabel })}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("card.pointsReceived", { points: formatCompactPointValue(pendingOrder.totalPoints), pointName })}</p>
            </div>

            {pendingOrder.qrDataUrl ? (
              <div className="flex justify-center">
                <Image
                  src={pendingOrder.qrDataUrl}
                  alt={t("card.qrAlt")}
                  width={240}
                  height={240}
                  unoptimized
                  className="h-60 w-60 rounded-2xl border border-border bg-white p-3"
                />
              </div>
            ) : null}

            {pendingOrder.cryptoPayment ? (
              <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                <p className="font-semibold">
                  {pendingOrder.cryptoPayment.amount} {pendingOrder.cryptoPayment.asset}
                </p>
                <p>{t("card.network", { network: t(CRYPTO_NETWORK_TRANSLATION_KEYS[pendingOrder.cryptoPayment.networkCode]) })}</p>
                <p className="break-all">
                  {t("card.receiveAddress")}<span className="select-all font-mono text-xs">{pendingOrder.cryptoPayment.receiveAddress}</span>
                </p>
                <p className="break-all text-xs text-muted-foreground">
                  {t("card.tokenContract", { address: pendingOrder.cryptoPayment.tokenAddress })}
                </p>
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  {t("card.cryptoWarning", { asset: pendingOrder.cryptoPayment.asset })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("card.expiresAt", { date: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(pendingOrder.cryptoPayment.expiresAt)) })}
                </p>
              </div>
            ) : null}

            <a
              href={pendingOrder.qrCode}
              target="_blank"
              rel="noreferrer"
              className="block text-center text-sm text-primary underline underline-offset-4"
            >
              {t("card.openPaymentLink")}
            </a>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
