import { getTranslations } from "next-intl/server"

import { getSessionActorFromRequest } from "@/lib/auth"
import { buildLoginHrefWithRedirect } from "@/lib/auth-redirect"
import { confirmPaymentTransaction, PaymentApiError } from "@/lib/payment-applications"
import { isPublicRouteError } from "@/lib/public-route-error"

interface PaymentConfirmRouteContext {
  params: Promise<{
    id: string
  }>
}

export async function POST(request: Request, context: PaymentConfirmRouteContext) {
  const t = await getTranslations("payments")
  const { id } = await context.params
  const transactionId = id
  const paymentPath = `/payment/pay/${encodeURIComponent(transactionId)}`
  const currentUser = await getSessionActorFromRequest(request)

  if (!currentUser) {
    return Response.redirect(new URL(buildLoginHrefWithRedirect(paymentPath), request.url), 303)
  }

  if (currentUser.status !== "ACTIVE") {
    return redirectToPaymentWithError(request.url, paymentPath, t("pay.errors.accountInactive"))
  }

  try {
    const result = await confirmPaymentTransaction({
      transactionId,
      payerId: currentUser.id,
    })

    return Response.redirect(result.callbackUrl ?? new URL(paymentPath, request.url), 303)
  } catch (error) {
    if (error instanceof PaymentApiError) {
      return redirectToPaymentWithError(request.url, paymentPath, getLocalizedPaymentError(error.message, t))
    }

    if (isPublicRouteError(error)) {
      return redirectToPaymentWithError(request.url, paymentPath, getLocalizedPaymentError(error.message, t))
    }

    console.error("[payment/pay/[transactionId]/confirm] unexpected error", error)
    return redirectToPaymentWithError(request.url, paymentPath, t("pay.errors.generic"))
  }
}

type PaymentErrorTranslationKey =
  | "pay.errors.paymentDisabled"
  | "pay.errors.orderNotFound"
  | "pay.errors.cannotContinue"
  | "pay.errors.expired"
  | "pay.errors.changed"
  | "pay.errors.applicationUnavailable"
  | "pay.errors.generic"

function getLocalizedPaymentError(message: string, t: (key: PaymentErrorTranslationKey) => string) {
  const knownErrors: Record<string, PaymentErrorTranslationKey> = {
    "当前站点未开启 Payment 功能": "pay.errors.paymentDisabled",
    "支付订单不存在": "pay.errors.orderNotFound",
    "当前支付订单无法继续支付": "pay.errors.cannotContinue",
    "支付订单已过期": "pay.errors.expired",
    "支付订单状态已变化，请刷新后重试": "pay.errors.changed",
    "Payment 应用未通过审核或已被禁用": "pay.errors.applicationUnavailable",
  }

  return t(knownErrors[message] ?? "pay.errors.generic")
}

function redirectToPaymentWithError(requestUrl: string, paymentPath: string, message: string) {
  const url = new URL(paymentPath, requestUrl)
  url.searchParams.set("error", message)
  return Response.redirect(url, 303)
}
