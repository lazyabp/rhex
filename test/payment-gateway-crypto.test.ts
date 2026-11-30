import assert from "node:assert/strict"
import test from "node:test"

import {
  buildCryptoPaymentUri,
  calculateCryptoBaseAmountUnits,
  formatCryptoAmountUnits,
  getCryptoNetworkDefinition,
  isSafeCryptoRpcUrl,
  normalizeCryptoReceiveAddress,
  toCryptoAtomicAmount,
} from "../src/lib/payment-gateway-crypto"

test("stablecoin quote math uses fixed six-decimal precision", () => {
  const amountUnits = calculateCryptoBaseAmountUnits(1000, "7.20")

  assert.equal(formatCryptoAmountUnits(amountUnits), "1.388889")
  assert.equal(toCryptoAtomicAmount(amountUnits, 6).toString(), "1388889")
  assert.equal(toCryptoAtomicAmount(BigInt(1_234_567), 18).toString(), "1234567000000000000")
})

test("receiving addresses are normalized and network validated", () => {
  assert.equal(
    normalizeCryptoReceiveAddress("ETHEREUM_ERC20", "0xA0B86991c6218b36c1d19D4a2e9Eb0cE3606eB48"),
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  )
  assert.equal(
    normalizeCryptoReceiveAddress("TRON_TRON20", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"),
    "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
  )
  assert.throws(() => normalizeCryptoReceiveAddress("SOLANA", "0x1234"))
})

test("wallet URIs contain the selected chain and exact EVM token amount", () => {
  const network = getCryptoNetworkDefinition("ETHEREUM_ERC20")
  assert.ok(network)
  const token = network.tokens.find((item) => item.asset === "USDC")
  assert.ok(token)

  assert.equal(
    buildCryptoPaymentUri({
      network,
      token,
      receiveAddress: "0x0000000000000000000000000000000000000001",
      amount: "1.250000",
      amountAtomic: "1250000",
    }),
    `ethereum:${token.contractAddress}@1/transfer?address=0x0000000000000000000000000000000000000001&uint256=1250000`,
  )
})

test("RPC endpoints must use HTTPS and cannot target localhost or private literals", () => {
  assert.equal(isSafeCryptoRpcUrl("https://rpc.example.com"), true)
  assert.equal(isSafeCryptoRpcUrl("http://rpc.example.com"), false)
  assert.equal(isSafeCryptoRpcUrl("https://localhost:8545"), false)
  assert.equal(isSafeCryptoRpcUrl("https://192.168.1.10"), false)
  assert.equal(isSafeCryptoRpcUrl("https://[::1]:8899"), false)
})
