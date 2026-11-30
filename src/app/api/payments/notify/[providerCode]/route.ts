import {
  handleAddonPaymentProviderNotification,
  handleEpayPaymentNotification,
  handleStripePaymentNotification,
} from "@/lib/payment-gateway"

export const dynamic = "force-dynamic"

interface PaymentNotifyRouteContext {
  params: Promise<{
    providerCode: string
  }>
}

function buildCallbackResponse(success: boolean) {
  return new Response(success ? "success" : "failure", {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
    },
  })
}

function buildStripeCallbackResponse(success: boolean) {
  return new Response(success ? "success" : "failure", {
    status: success ? 200 : 500,
    headers: {
      "content-type": "text/plain; charset=utf-8",
    },
  })
}

async function handleProviderNotification(request: Request, context: PaymentNotifyRouteContext) {
  let normalizedProviderCode = ""

  try {
    const { providerCode } = await context.params
    normalizedProviderCode = providerCode.trim()

    if (!normalizedProviderCode || normalizedProviderCode === "alipay") {
      return buildCallbackResponse(false)
    }

    if (normalizedProviderCode === "stripe") {
      return buildStripeCallbackResponse(await handleStripePaymentNotification(request))
    }

    const success = normalizedProviderCode === "epay"
      ? await handleEpayPaymentNotification(request)
      : await handleAddonPaymentProviderNotification(normalizedProviderCode, request)
    return buildCallbackResponse(success)
  } catch (error) {
    console.error("[api/payments/notify/[providerCode]] unexpected error", error)
    return normalizedProviderCode === "stripe"
      ? buildStripeCallbackResponse(false)
      : buildCallbackResponse(false)
  }
}

export async function GET(request: Request, context: PaymentNotifyRouteContext) {
  return handleProviderNotification(request, context)
}

export async function POST(request: Request, context: PaymentNotifyRouteContext) {
  return handleProviderNotification(request, context)
}
