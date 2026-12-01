import type { Metadata } from "next"
import type { ReactNode } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { AlertCircle, ArrowLeft, CheckCircle2, CreditCard, ExternalLink, ShieldCheck } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { getCurrentUser } from "@/lib/auth"
import { buildLoginHrefWithRedirect } from "@/lib/auth-redirect"
import { formatDateTime } from "@/lib/formatters"
import { getPaymentCheckoutPageData } from "@/lib/payment-applications"
import { readSearchParam } from "@/lib/search-params"
import { getSiteSettings } from "@/lib/site-settings"

interface PaymentPayPageProps {
  params: Promise<{
    id: string
  }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata(): Promise<Metadata> {
  const [settings, t] = await Promise.all([
    getSiteSettings(),
    getTranslations("payments"),
  ])

  return {
    title: t("pay.metadataTitle", { siteName: settings.siteName }),
  }
}

export default async function PaymentPayPage(props: PaymentPayPageProps) {
  const [{ id }, searchParams, currentUser, settings, t, locale] = await Promise.all([
    props.params,
    props.searchParams,
    getCurrentUser(),
    getSiteSettings(),
    getTranslations("payments"),
    getLocale(),
  ])
  const transactionId = id
  const currentPath = `/payment/pay/${encodeURIComponent(transactionId)}`

  if (!currentUser) {
    redirect(buildLoginHrefWithRedirect(currentPath))
  }

  const errorMessage = readSearchParam(searchParams.error) ?? ""
  const data = await getPaymentCheckoutPageData(transactionId)

  if (!data) {
    return (
      <PaymentShell>
        <Card className="w-full">
          <CardHeader className="border-b">
            <CardTitle>{t("pay.orderNotFound")}</CardTitle>
            <CardDescription>{t("pay.returnToMerchantToOrder")}</CardDescription>
          </CardHeader>
          <CardFooter className="justify-end">
            <Button type="button" variant="outline" nativeButton={false} render={<Link href="/" />}>
              {t("pay.home")}
            </Button>
          </CardFooter>
        </Card>
      </PaymentShell>
    )
  }

  if (currentUser.status !== "ACTIVE") {
    return (
      <PaymentShell>
        <Card className="w-full">
          <CardHeader className="border-b">
            <CardTitle>{t("pay.accountInactive")}</CardTitle>
            <CardDescription>{t("pay.accountInactiveDescription")}</CardDescription>
          </CardHeader>
          <CardFooter className="justify-end">
            <Button type="button" variant="outline" nativeButton={false} render={<Link href="/" />}>
              {t("pay.home")}
            </Button>
          </CardFooter>
        </Card>
      </PaymentShell>
    )
  }

  const insufficient = data.status === "pending" && currentUser.points < data.amount

  return (
    <PaymentShell>
      <Card className="w-full overflow-hidden">
        <CardHeader className="border-b">
          <div className="flex min-w-0 flex-col gap-2">
            <Badge variant={data.status === "completed" ? "secondary" : data.expired ? "outline" : "default"} className="w-fit">
              {getPaymentStatusText(data.status, data.expired, t)}
            </Badge>
            <CardTitle>{t("pay.confirmForMerchant", { merchant: data.application.name })}</CardTitle>
            <CardDescription>
              {t("pay.paymentDescription", { pointName: settings.pointName })}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="grid gap-4 py-4 md:grid-cols-[minmax(0,1fr)_240px]">
          <div className="flex flex-col gap-4">
            {errorMessage ? (
              <div className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 shrink-0" />
                <p>{errorMessage}</p>
              </div>
            ) : null}

            <section className="rounded-xl border border-border bg-muted/25 px-4 py-3">
              <p className="text-xs text-muted-foreground">{t("pay.orderDescription")}</p>
              <p className="mt-2 text-base font-semibold">{data.description}</p>
              <p className="mt-2 break-all text-xs text-muted-foreground">{t("pay.merchantOrderNumber", { orderNumber: data.externalReference })}</p>
              <p className="mt-1 break-all text-xs text-muted-foreground">{t("pay.transactionId", { transactionId: data.transactionId })}</p>
            </section>

            <section className="grid gap-3 sm:grid-cols-2">
              <MetricCard label={t("pay.amount")} value={`${data.amount} ${settings.pointName}`} />
              <MetricCard label={t("pay.platformFee")} value={`${data.platformFee} ${settings.pointName}`} />
            </section>

            <section className="rounded-xl border border-border px-4 py-3 text-sm leading-6 text-muted-foreground">
              <p className="font-medium text-foreground">{t("pay.safetyTitle")}</p>
              <p className="mt-1">
                {t("pay.safetyDescription")}
              </p>
            </section>
          </div>

          <aside className="flex flex-col gap-3 rounded-xl border border-border bg-muted/25 px-4 py-3 text-sm">
            <div className="flex items-center gap-2">
              <ShieldCheck className="text-muted-foreground" />
              <p className="font-medium">{t("pay.currentAccount")}</p>
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold">{currentUser.nickname ?? currentUser.username}</p>
              <p className="truncate text-xs text-muted-foreground">@{currentUser.username}</p>
              <p className="mt-2 text-xs text-muted-foreground">{t("pay.balance", { points: String(currentUser.points), pointName: settings.pointName })}</p>
            </div>

            <div className="border-t border-border pt-3">
              <p className="text-xs text-muted-foreground">{t("pay.merchant")}</p>
              <p className="mt-1 truncate font-medium">{data.application.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("pay.applicant", { name: data.application.ownerDisplayName })}</p>
              {data.application.homepageUrl ? (
                <Link href={data.application.homepageUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs hover:underline">
                  {t("pay.viewMerchantWebsite")}
                  <ExternalLink data-icon="inline-end" />
                </Link>
              ) : null}
            </div>

            <div className="border-t border-border pt-3 text-xs text-muted-foreground">
              <p>{t("pay.createdAt", { date: formatDateTime(data.createdAt, locale) })}</p>
              <p className="mt-1">{t("pay.expiresAt", { date: formatDateTime(data.expiresAt, locale) })}</p>
              {data.paidAt ? <p className="mt-1">{t("pay.paidAt", { date: formatDateTime(data.paidAt, locale) })}</p> : null}
            </div>
          </aside>
        </CardContent>

        <CardFooter className="justify-between gap-3">
          <Button type="button" variant="outline" nativeButton={false} render={<Link href="/" />}>
            <ArrowLeft data-icon="inline-start" />
            {t("pay.home")}
          </Button>

          {data.status === "completed" ? (
            data.callbackUrl ? (
              <Button type="button" nativeButton={false} render={<Link href={data.callbackUrl} />}>
                <CheckCircle2 data-icon="inline-start" />
                {t("pay.returnToMerchant")}
              </Button>
            ) : (
              <Badge variant="secondary">{t("pay.paid")}</Badge>
            )
          ) : (
            <form action={`/payment/pay/${encodeURIComponent(data.transactionId)}/confirm`} method="post">
              <Button type="submit" disabled={data.expired || insufficient || data.status !== "pending"}>
                <CreditCard data-icon="inline-start" />
                {insufficient ? t("pay.insufficientPoints", { pointName: settings.pointName }) : data.expired ? t("pay.orderExpired") : t("pay.confirmPayment")}
              </Button>
            </form>
          )}
        </CardFooter>
      </Card>
    </PaymentShell>
  )
}

function PaymentShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-8rem)] w-full max-w-4xl items-center px-4 py-6">
      {children}
    </main>
  )
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-2 text-base font-semibold">{value}</p>
    </div>
  )
}

function getPaymentStatusText(status: string, expired: boolean, t: (key: PaymentStatusTranslationKey) => string) {
  if (expired) {
    return t("pay.statuses.expired")
  }

  if (status === "completed") {
    return t("pay.statuses.completed")
  }

  if (status === "processing") {
    return t("pay.statuses.processing")
  }

  if (status === "failed") {
    return t("pay.statuses.failed")
  }

  if (status === "cancelled") {
    return t("pay.statuses.cancelled")
  }

  if (status === "refunded") {
    return t("pay.statuses.refunded")
  }

  return t("pay.statuses.pending")
}

type PaymentStatusTranslationKey =
  | "pay.statuses.expired"
  | "pay.statuses.completed"
  | "pay.statuses.processing"
  | "pay.statuses.failed"
  | "pay.statuses.cancelled"
  | "pay.statuses.refunded"
  | "pay.statuses.pending"
