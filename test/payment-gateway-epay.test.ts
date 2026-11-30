import assert from "node:assert/strict"
import test from "node:test"

import {
  createEpayCheckoutPresentation,
  createEpaySignature,
  verifyEpaySignature,
} from "../src/lib/payment-gateway-epay"

test("易支付签名使用排序后的原始参数并排除签名字段和空值", () => {
  const params = {
    name: "普通订单",
    empty: "",
    out_trade_no: "order-1",
    sign_type: "MD5",
    sign: "ignored",
  }
  const signature = createEpaySignature(params, "merchant-secret")

  assert.equal(signature, "3a67656fe9923355718aa381a9a41a99")
  assert.equal(signature, createEpaySignature({
    out_trade_no: "order-1",
    name: "普通订单",
  }, "merchant-secret"))
  assert.equal(verifyEpaySignature({ ...params, sign: signature }, "merchant-secret"), true)
  assert.equal(verifyEpaySignature({ ...params, sign: signature, name: "tampered" }, "merchant-secret"), false)
  assert.equal(verifyEpaySignature({ ...params, sign: signature, sign_type: "RSA2" }, "merchant-secret"), false)
})

test("易支付 checkout creates a signed POST form and escapes merchant-provided text", async () => {
  const result = await createEpayCheckoutPresentation({
    channelCode: "epay.alipay",
    merchantOrderNo: "order-1",
    amountFen: 1234,
    subject: `VIP "Gold"`,
    notifyUrl: "https://example.test/api/payments/notify/epay",
    returnUrl: "https://example.test/topup/result",
    config: {
      merchantId: "1001",
      key: "merchant-secret",
      keyConfigured: true,
      returnPath: "/topup/result",
      notifyPath: "/api/payments/notify/epay",
    },
  })

  assert.equal(result.presentation.type, "HTML_FORM")
  assert.match(result.presentation.html ?? "", /action="https:\/\/pay\.gggua\.com\/submit\.php" method="post"/)
  assert.match(result.presentation.html ?? "", /name="name" value="VIP &quot;Gold&quot;"/)
  assert.equal(result.requestPayload.money, "12.34")
  assert.equal(
    result.requestPayload.sign,
    createEpaySignature({
      pid: "1001",
      type: "alipay",
      out_trade_no: "order-1",
      notify_url: "https://example.test/api/payments/notify/epay",
      return_url: "https://example.test/topup/result",
      name: `VIP "Gold"`,
      money: "12.34",
      sign_type: "MD5",
    }, "merchant-secret"),
  )
})
