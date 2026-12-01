"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/rbutton"
import { formatCompactPointValue, formatDateTime } from "@/lib/formatters"

interface TopupResultPageProps {
  merchantOrderNo: string
  pointName: string
  initialStatus: {
    merchantOrderNo: string
    status: string
    fulfillmentStatus: string
    fulfilledAt: string | null
    paidAt: string | null
    amountFen: number
    currency: string
    lastErrorCode: string | null
    lastErrorMessage: string | null
    userBalance?: number | null
    topup: {
      title: string
      points: number
      bonusPoints: number
      totalPoints: number
    } | null
  }
}

function formatAmountFen(amountFen: number, currency: string) {
  return `${currency} ${(amountFen / 100).toFixed(2)}`
}

export function TopupResultPage({ merchantOrderNo, pointName, initialStatus }: TopupResultPageProps) {
  const router = useRouter()
  const locale = useLocale()
  const t = useTranslations("payments")
  const [status, setStatus] = useState(initialStatus)

  useEffect(() => {
    if (
      !["PENDING", "WAIT_BUYER_PAY", "PAID"].includes(status.status)
      || (status.status === "PAID" && ["SUCCEEDED", "FAILED"].includes(status.fulfillmentStatus))
    ) {
      return
    }

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    async function poll() {
      try {
        const response = await fetch(`/api/payments/order?merchantOrderNo=${encodeURIComponent(merchantOrderNo)}`, {
          method: "GET",
          cache: "no-store",
        })
        const result = await response.json()
        if (!response.ok || !result?.data) {
          throw new Error(t("result.orderStatusFailed"))
        }

        if (cancelled) {
          return
        }

        const nextStatus = result.data as typeof initialStatus
        setStatus(nextStatus)

        if (
          ["FAILED", "CLOSED", "REFUNDED"].includes(nextStatus.status)
          || (nextStatus.status === "PAID" && ["SUCCEEDED", "FAILED"].includes(nextStatus.fulfillmentStatus))
        ) {
          return
        }

        timer = setTimeout(() => {
          void poll()
        }, 3000)
      } catch {
        timer = setTimeout(() => {
          void poll()
        }, 4000)
      }
    }

    timer = setTimeout(() => {
      void poll()
    }, 2500)

    return () => {
      cancelled = true
      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [initialStatus, merchantOrderNo, status.fulfillmentStatus, status.status, t])

  const succeeded = status.status === "PAID" && status.fulfillmentStatus === "SUCCEEDED"
  const failed = ["FAILED", "CLOSED", "REFUNDED"].includes(status.status) || status.fulfillmentStatus === "FAILED"
  const waitingPayment = ["PENDING", "WAIT_BUYER_PAY"].includes(status.status)
  const title = succeeded
    ? t("result.succeededTitle")
    : failed
      ? t("result.failedTitle")
      : waitingPayment
        ? t("result.waitingTitle")
        : t("result.processingTitle")

  const description = succeeded
    ? t("result.succeededDescription", { points: formatCompactPointValue(status.topup?.totalPoints ?? 0), pointName })
    : failed
      ? t("result.failedDescription")
      : waitingPayment
        ? t("result.waitingDescription")
        : t("result.processingDescription")

  useEffect(() => {
    if (!succeeded) {
      return
    }

    router.refresh()
  }, [router, status.fulfilledAt, succeeded])

  return (
    <div className="space-y-6">
      <section className={`rounded-xl border p-6 ${succeeded ? "border-emerald-200 bg-emerald-50/70" : failed ? "border-rose-200 bg-rose-50/70" : "border-border bg-card"}`}>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm leading-7 text-muted-foreground">{description}</p>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-border/70 bg-background/80 p-4">
            <p className="text-xs text-muted-foreground">{t("result.orderNumber")}</p>
            <p className="mt-2 break-all text-sm font-semibold">{status.merchantOrderNo}</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/80 p-4">
            <p className="text-xs text-muted-foreground">{t("result.amount")}</p>
            <p className="mt-2 text-sm font-semibold">{formatAmountFen(status.amountFen, status.currency)}</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/80 p-4">
            <p className="text-xs text-muted-foreground">{t("result.status")}</p>
            <p className="mt-2 text-sm font-semibold">{getPaymentStatusLabel(status.status, t)}</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/80 p-4">
            <p className="text-xs text-muted-foreground">{t("result.fulfillmentStatus")}</p>
            <p className="mt-2 text-sm font-semibold">{getFulfillmentStatusLabel(status.fulfillmentStatus, t)}</p>
          </div>
        </div>

        {status.topup ? (
          <div className="mt-4 rounded-xl border border-border/70 bg-background/80 p-4">
            <p className="text-sm font-semibold">{status.topup.title}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("result.basePoints", { points: formatCompactPointValue(status.topup.points), pointName })}
              {status.topup.bonusPoints > 0
                ? t("result.bonusPoints", { points: formatCompactPointValue(status.topup.bonusPoints), pointName })
                : ""}
            </p>
            <p className="mt-1 text-lg font-semibold">{t("result.totalPoints", { points: formatCompactPointValue(status.topup.totalPoints), pointName })}</p>
            {typeof status.userBalance === "number" ? (
              <p className="mt-1 text-sm text-muted-foreground">{t("result.currentBalance", { points: formatCompactPointValue(status.userBalance), pointName })}</p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-3 text-sm text-muted-foreground">
          {status.paidAt ? <span>{t("result.paidAt", { date: formatDateTime(status.paidAt, locale) })}</span> : null}
          {status.fulfilledAt ? <span>{t("result.fulfilledAt", { date: formatDateTime(status.fulfilledAt, locale) })}</span> : null}
          {status.lastErrorCode ? <span>{t("result.errorCode", { code: status.lastErrorCode })}</span> : null}
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <Link href="/topup">
          <Button type="button">{t("result.continueTopup")}</Button>
        </Link>
        <Link href="/settings?tab=points">
          <Button type="button" variant="outline">{t("result.pointHistory")}</Button>
        </Link>
      </div>
    </div>
  )
}

type PaymentStatusKey =
  | "result.paymentStatus.PENDING"
  | "result.paymentStatus.WAIT_BUYER_PAY"
  | "result.paymentStatus.PAID"
  | "result.paymentStatus.FAILED"
  | "result.paymentStatus.CLOSED"
  | "result.paymentStatus.REFUNDED"
  | "result.paymentStatus.UNKNOWN"

type FulfillmentStatusKey =
  | "result.fulfillment.PENDING"
  | "result.fulfillment.PROCESSING"
  | "result.fulfillment.SUCCEEDED"
  | "result.fulfillment.FAILED"
  | "result.fulfillment.UNKNOWN"

function getPaymentStatusLabel(status: string, t: (key: PaymentStatusKey) => string) {
  const keys: Record<string, PaymentStatusKey> = {
    PENDING: "result.paymentStatus.PENDING",
    WAIT_BUYER_PAY: "result.paymentStatus.WAIT_BUYER_PAY",
    PAID: "result.paymentStatus.PAID",
    FAILED: "result.paymentStatus.FAILED",
    CLOSED: "result.paymentStatus.CLOSED",
    REFUNDED: "result.paymentStatus.REFUNDED",
  }

  return t(keys[status] ?? "result.paymentStatus.UNKNOWN")
}

function getFulfillmentStatusLabel(status: string, t: (key: FulfillmentStatusKey) => string) {
  const keys: Record<string, FulfillmentStatusKey> = {
    PENDING: "result.fulfillment.PENDING",
    PROCESSING: "result.fulfillment.PROCESSING",
    SUCCEEDED: "result.fulfillment.SUCCEEDED",
    FAILED: "result.fulfillment.FAILED",
  }

  return t(keys[status] ?? "result.fulfillment.UNKNOWN")
}
