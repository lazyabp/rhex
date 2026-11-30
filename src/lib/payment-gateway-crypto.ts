import { createHash } from "node:crypto"
import { isIP } from "node:net"

import type {
  PaymentCryptoNetworkCode,
  PaymentGatewayChannelDefinition,
} from "@/lib/payment-gateway.types"

export type CryptoAsset = "USDT" | "USDC"
export type CryptoNetworkKind = "TRON" | "EVM" | "SOLANA"

export interface CryptoTokenDefinition {
  asset: CryptoAsset
  contractAddress: string
  decimals: number
  label: string
}

export interface CryptoNetworkDefinition {
  networkCode: PaymentCryptoNetworkCode
  label: string
  kind: CryptoNetworkKind
  chainId: number | null
  finalityDepth: number
  tokens: CryptoTokenDefinition[]
}

export const CRYPTO_NETWORK_DEFINITIONS: readonly CryptoNetworkDefinition[] = [
  {
    networkCode: "TRON_TRON20",
    label: "Tron（TRC20）",
    kind: "TRON",
    chainId: null,
    finalityDepth: 0,
    tokens: [
      { asset: "USDT", contractAddress: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", decimals: 6, label: "USDT" },
    ],
  },
  {
    networkCode: "ETHEREUM_ERC20",
    label: "Ethereum（ERC20）",
    kind: "EVM",
    chainId: 1,
    finalityDepth: 12,
    tokens: [
      { asset: "USDT", contractAddress: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6, label: "USDT" },
      { asset: "USDC", contractAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6, label: "USDC" },
    ],
  },
  {
    networkCode: "BSC_BEP20",
    label: "BNB Smart Chain（BEP20）",
    kind: "EVM",
    chainId: 56,
    finalityDepth: 15,
    tokens: [
      { asset: "USDT", contractAddress: "0x55d398326f99059fF775485246999027B3197955", decimals: 18, label: "USDT" },
      { asset: "USDC", contractAddress: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580", decimals: 18, label: "Binance-Peg USDC" },
    ],
  },
  {
    networkCode: "POLYGON",
    label: "Polygon PoS",
    kind: "EVM",
    chainId: 137,
    finalityDepth: 128,
    tokens: [
      { asset: "USDT", contractAddress: "0xc2132D05D31c914a87C6611C10748AaCBc532a", decimals: 6, label: "USDT" },
      { asset: "USDC", contractAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6, label: "USDC" },
    ],
  },
  {
    networkCode: "SOLANA",
    label: "Solana",
    kind: "SOLANA",
    chainId: null,
    finalityDepth: 0,
    tokens: [
      { asset: "USDT", contractAddress: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6, label: "USDT" },
      { asset: "USDC", contractAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6, label: "USDC" },
    ],
  },
]

export const CRYPTO_PAYMENT_CHANNEL_DEFINITIONS: readonly PaymentGatewayChannelDefinition[] =
  CRYPTO_NETWORK_DEFINITIONS.flatMap((network) => network.tokens.map((token) => ({
    channelCode: `crypto.${network.networkCode.toLowerCase()}.${token.asset.toLowerCase()}`,
    providerCode: "crypto",
    label: `${token.label} - ${network.label}`,
    description: `扫描二维码向指定地址转入 ${token.label}，链上确认后自动入账。`,
    clientTypes: ["WEB_DESKTOP", "WEB_MOBILE", "QR_CODE"],
    presentationType: "QR_CODE",
  })))

export function getCryptoNetworkDefinition(networkCode: string) {
  return CRYPTO_NETWORK_DEFINITIONS.find((network) => network.networkCode === networkCode) ?? null
}

export function getCryptoTokenDefinition(networkCode: string, asset: string) {
  return getCryptoNetworkDefinition(networkCode)?.tokens.find((token) => token.asset === asset) ?? null
}

export function parseCryptoPaymentChannel(channelCode: string) {
  const [provider, network, asset] = channelCode.split(".")
  if (provider !== "crypto" || !network || !asset) {
    return null
  }

  const networkDefinition = CRYPTO_NETWORK_DEFINITIONS.find(
    (item) => item.networkCode.toLowerCase() === network,
  )
  const tokenDefinition = networkDefinition?.tokens.find((item) => item.asset.toLowerCase() === asset)
  return networkDefinition && tokenDefinition
    ? { network: networkDefinition, token: tokenDefinition }
    : null
}

function parseRateScaled(rate: string) {
  const normalized = rate.trim()
  const match = /^(\d{1,8})(?:\.(\d{1,6}))?$/.exec(normalized)
  if (!match) {
    throw new Error("稳定币人民币汇率格式无效")
  }

  const decimals = (match[2] ?? "").padEnd(6, "0")
  const scaled = BigInt(match[1]) * BigInt(1_000_000) + BigInt(decimals || "0")
  if (scaled <= BigInt(0)) {
    throw new Error("稳定币人民币汇率必须大于 0")
  }
  return scaled
}

export function calculateCryptoBaseAmountUnits(amountFen: number, rateCny: string) {
  if (!Number.isInteger(amountFen) || amountFen <= 0) {
    throw new Error("订单人民币金额无效")
  }

  const rateScaled = parseRateScaled(rateCny)
  const numerator = BigInt(amountFen) * BigInt(10_000_000_000)
  return (numerator + rateScaled / BigInt(2)) / rateScaled
}

export function formatCryptoAmountUnits(amountUnits: bigint) {
  const whole = amountUnits / BigInt(1_000_000)
  const fraction = (amountUnits % BigInt(1_000_000)).toString().padStart(6, "0")
  return `${whole}.${fraction}`
}

export function toCryptoAtomicAmount(amountUnits: bigint, decimals: number) {
  if (decimals < 6) {
    throw new Error("当前稳定币合约精度低于支持要求")
  }
  return amountUnits * (BigInt(10) ** BigInt(decimals - 6))
}

function decodeBase58(value: string) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
  let decoded = BigInt(0)
  for (const character of value) {
    const digit = alphabet.indexOf(character)
    if (digit < 0) {
      throw new Error("钱包地址不是有效的 Base58 编码")
    }
    decoded = decoded * BigInt(58) + BigInt(digit)
  }

  const bytes: number[] = []
  while (decoded > BigInt(0)) {
    bytes.unshift(Number(decoded & BigInt(0xff)))
    decoded >>= BigInt(8)
  }
  for (const character of value) {
    if (character !== "1") {
      break
    }
    bytes.unshift(0)
  }
  return Buffer.from(bytes)
}

export function decodeTronAddressHex(address: string) {
  const decoded = decodeBase58(address)
  if (
    decoded.length !== 25
    || decoded[0] !== 0x41
    || !doubleSha256(decoded.subarray(0, 21)).subarray(0, 4).equals(decoded.subarray(21))
  ) {
    throw new Error("Tron 收款地址格式无效")
  }
  return decoded.subarray(0, 21).toString("hex")
}

function doubleSha256(value: Buffer) {
  return createHash("sha256").update(createHash("sha256").update(value).digest()).digest()
}

export function normalizeCryptoReceiveAddress(networkCode: PaymentCryptoNetworkCode, address: string) {
  const normalized = address.trim()
  const network = getCryptoNetworkDefinition(networkCode)
  if (!network) {
    throw new Error("不支持的稳定币网络")
  }

  if (network.kind === "EVM") {
    if (!/^0x[0-9a-f]{40}$/i.test(normalized)) {
      throw new Error(`${network.label} 收款地址格式无效`)
    }
    return normalized.toLowerCase()
  }

  if (network.kind === "TRON") {
    decodeTronAddressHex(normalized)
    return normalized
  }

  const decoded = decodeBase58(normalized)
  if (decoded.length !== 32) {
    throw new Error("Solana 收款地址格式无效")
  }
  return normalized
}

export function isSafeCryptoRpcUrl(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    return false
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    return false
  }
  if (isIP(hostname) === 4) {
    const [first, second] = hostname.split(".").map(Number)
    const third = Number(hostname.split(".")[2])
    if (
      first === 0
      || first === 10
      || first === 127
      || first === 169 && second === 254
      || first === 172 && second >= 16 && second <= 31
      || first === 192 && second === 168
      || first === 100 && second >= 64 && second <= 127
      || first === 192 && second === 0 && third === 0
      || first === 192 && second === 0 && third === 2
      || first === 198 && (second === 18 || second === 19 || second === 51 && third === 100)
      || first === 203 && second === 0 && third === 113
      || first >= 224
    ) {
      return false
    }
  }
  if (isIP(hostname) === 6 && (
    hostname === "::1"
    || hostname === "::"
    || hostname.startsWith("::")
    || hostname.startsWith("ff")
    || hostname.startsWith("fc")
    || hostname.startsWith("fd")
    || hostname.startsWith("fe8")
    || hostname.startsWith("fe9")
    || hostname.startsWith("fea")
    || hostname.startsWith("feb")
  )) {
    return false
  }
  return true
}

export function buildCryptoPaymentUri(input: {
  network: CryptoNetworkDefinition
  token: CryptoTokenDefinition
  receiveAddress: string
  amount: string
  amountAtomic: string
}) {
  if (input.network.kind === "TRON") {
    return input.receiveAddress
  }

  if (input.network.kind === "EVM") {
    return `ethereum:${input.token.contractAddress}@${input.network.chainId}/transfer?address=${encodeURIComponent(input.receiveAddress)}&uint256=${input.amountAtomic}`
  }

  const url = new URL(`solana:${input.receiveAddress}`)
  url.searchParams.set("spl-token", input.token.contractAddress)
  url.searchParams.set("amount", input.amount)
  return url.toString()
}
