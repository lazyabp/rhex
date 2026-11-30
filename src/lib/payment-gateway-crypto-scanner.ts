import { prisma } from "@/db/client"
import {
  decodeTronAddressHex,
  getCryptoNetworkDefinition,
  isSafeCryptoRpcUrl,
  normalizeCryptoReceiveAddress,
  type CryptoNetworkDefinition,
  type CryptoTokenDefinition,
} from "@/lib/payment-gateway-crypto"
import { enqueueBackgroundJob, registerBackgroundJobHandler } from "@/lib/background-jobs"
import { getServerPaymentGatewayConfig } from "@/lib/payment-gateway-config"
import { processCryptoPaymentTransfer } from "@/lib/payment-gateway"
import type { PaymentCryptoNetworkCode, ServerPaymentGatewayCryptoNetworkConfigData } from "@/lib/payment-gateway.types"

const CRYPTO_SCAN_JOB = "payment.crypto.scan" as const
const CRYPTO_SCAN_INTERVAL_MS = 15_000
const CRYPTO_LATE_PAYMENT_GRACE_MS = 24 * 60 * 60 * 1000
const EVM_TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
const SOLANA_MAINNET_GENESIS_HASH = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function asArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

function asString(value: unknown) {
  return typeof value === "string" ? value : ""
}

function sanitizeError(error: unknown) {
  if (!(error instanceof Error)) {
    return "UnknownError"
  }
  return `${error.name}: ${error.message.replace(/https?:\/\/\S+/gi, "[RPC endpoint]")}`
}

async function rpcRequest<T>(
  endpoint: string,
  apiKey: string | null,
  method: string,
  params: unknown[],
): Promise<T> {
  const headers = new Headers({ "content-type": "application/json" })
  if (apiKey) {
    headers.set("TRON-PRO-API-KEY", apiKey)
    headers.set("authorization", `Bearer ${apiKey}`)
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw new Error(`RPC returned HTTP ${response.status}`)
  }

  const payload: unknown = await response.json()
  if (!isRecord(payload)) {
    throw new Error("RPC returned an invalid response")
  }
  if (isRecord(payload.error)) {
    throw new Error(`RPC ${method} failed: ${asString(payload.error.message) || "unknown error"}`)
  }
  return payload.result as T
}

async function postTron<T>(
  endpoint: string,
  apiKey: string | null,
  path: string,
  body: JsonRecord,
): Promise<T> {
  const url = new URL(path, `${new URL(endpoint).origin}/`)
  const headers = new Headers({ "content-type": "application/json" })
  if (apiKey) {
    headers.set("TRON-PRO-API-KEY", apiKey)
    headers.set("authorization", `Bearer ${apiKey}`)
  }
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw new Error(`Tron RPC returned HTTP ${response.status}`)
  }
  return await response.json() as T
}

async function readCursor(cursorKey: string) {
  const cursor = await prisma.paymentCryptoScanCursor.findUnique({
    where: { cursorKey },
    select: { cursorValue: true },
  })
  return cursor?.cursorValue ?? null
}

async function writeCursor(cursorKey: string, cursorValue: string) {
  await prisma.paymentCryptoScanCursor.upsert({
    where: { cursorKey },
    create: { cursorKey, cursorValue },
    update: { cursorValue },
  })
}

async function hasActiveInvoices(networkCode: PaymentCryptoNetworkCode, asset: string) {
  const scanCutoff = new Date(Date.now() - CRYPTO_LATE_PAYMENT_GRACE_MS)
  return Boolean(await prisma.cryptoPaymentInvoice.findFirst({
    where: {
      network: networkCode,
      asset,
      expiresAt: { gt: scanCutoff },
      transferId: null,
      paymentOrder: {
        status: { in: ["PENDING", "WAIT_BUYER_PAY"] },
      },
    },
    select: { id: true },
  }))
}

function toHexQuantity(value: number) {
  return `0x${value.toString(16)}`
}

function parseHexInteger(value: unknown) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) {
    throw new Error("RPC returned an invalid hexadecimal integer")
  }
  return BigInt(value)
}

function parseSafeHexNumber(value: unknown) {
  const parsed = Number(parseHexInteger(value))
  if (!Number.isSafeInteger(parsed)) {
    throw new Error("RPC returned a hexadecimal number outside the safe range")
  }
  return parsed
}

async function scanEvmNetwork(
  network: CryptoNetworkDefinition,
  networkConfig: ServerPaymentGatewayCryptoNetworkConfigData,
) {
  if (!isSafeCryptoRpcUrl(networkConfig.rpcUrl)) {
    throw new Error("Configured RPC endpoint is not a public HTTPS URL")
  }
  const chainId = parseHexInteger(await rpcRequest<unknown>(networkConfig.rpcUrl, networkConfig.apiKey, "eth_chainId", []))
  if (chainId !== BigInt(network.chainId ?? -1)) {
    throw new Error(`RPC chain ID ${chainId} does not match configured network ${network.chainId}`)
  }

  const head = parseSafeHexNumber(
    await rpcRequest<unknown>(networkConfig.rpcUrl, networkConfig.apiKey, "eth_blockNumber", []),
  )
  const targetBlock = head - network.finalityDepth
  if (targetBlock < 0) {
    return
  }

  const cursorKey = `evm:${network.networkCode}`
  const persistedCursor = await readCursor(cursorKey)
  let nextBlock = persistedCursor === null
    ? Math.max(0, targetBlock - 1000)
    : Number(persistedCursor) + 1
  if (!Number.isSafeInteger(nextBlock) || nextBlock < 0) {
    throw new Error("Stored EVM block cursor is invalid")
  }
  if (nextBlock > targetBlock) {
    return
  }

  const activeTokens: CryptoTokenDefinition[] = []
  for (const token of network.tokens) {
    if (await hasActiveInvoices(network.networkCode, token.asset)) {
      activeTokens.push(token)
    }
  }

  for (let batch = 0; batch < 10 && nextBlock <= targetBlock; batch += 1) {
    const toBlock = Math.min(nextBlock + 499, targetBlock)
    for (const token of activeTokens) {
      const receiveAddress = normalizeCryptoReceiveAddress(network.networkCode, networkConfig.receiveAddress)
      const logs = await rpcRequest<unknown>(networkConfig.rpcUrl, networkConfig.apiKey, "eth_getLogs", [{
        address: token.contractAddress,
        fromBlock: toHexQuantity(nextBlock),
        toBlock: toHexQuantity(toBlock),
        topics: [
          EVM_TRANSFER_TOPIC,
          null,
          `0x${receiveAddress.slice(2).padStart(64, "0")}`,
        ],
      }])
      if (!Array.isArray(logs)) {
        throw new Error("eth_getLogs returned an invalid log list")
      }

      const blockTimes = new Map<number, Date>()
      for (const item of logs) {
        if (!isRecord(item) || !Array.isArray(item.topics) || item.topics.length < 3) {
          continue
        }
        const topics = item.topics.map(asString)
        if (topics[0].toLowerCase() !== EVM_TRANSFER_TOPIC) {
          continue
        }
        if (asString(item.address).toLowerCase() !== token.contractAddress.toLowerCase()) {
          continue
        }
        const toAddress = `0x${topics[2].slice(-40)}`.toLowerCase()
        if (toAddress !== receiveAddress) {
          continue
        }
        const blockNumber = parseSafeHexNumber(item.blockNumber)
        const amountAtomic = parseHexInteger(item.data).toString()
        const transactionHash = asString(item.transactionHash)
        const logIndex = parseSafeHexNumber(item.logIndex)
        if (!transactionHash || !Number.isSafeInteger(logIndex)) {
          continue
        }

        let blockTime = blockTimes.get(blockNumber)
        if (!blockTime) {
          const block = await rpcRequest<unknown>(
            networkConfig.rpcUrl,
            networkConfig.apiKey,
            "eth_getBlockByNumber",
            [toHexQuantity(blockNumber), false],
          )
          if (!isRecord(block)) {
            throw new Error(`RPC did not return block ${blockNumber}`)
          }
          blockTime = new Date(parseSafeHexNumber(block.timestamp) * 1000)
          if (!Number.isFinite(blockTime.getTime())) {
            throw new Error(`RPC returned an invalid timestamp for block ${blockNumber}`)
          }
          blockTimes.set(blockNumber, blockTime)
        }

        await processCryptoPaymentTransfer({
          networkCode: network.networkCode,
          asset: token.asset,
          transferId: `${transactionHash.toLowerCase()}:${logIndex}`,
          transactionHash,
          receiveAddress,
          amountAtomic,
          blockTime,
          payload: item,
        })
      }
    }
    await writeCursor(cursorKey, String(toBlock))
    nextBlock = toBlock + 1
  }
}

function tronAddressHex(address: string) {
  return decodeTronAddressHex(address).toLowerCase()
}

function readTronBlockNumber(block: unknown) {
  if (!isRecord(block) || !isRecord(block.block_header) || !isRecord(block.block_header.raw_data)) {
    throw new Error("Tron RPC returned an invalid block")
  }
  const blockNumber = block.block_header.raw_data.number
  if (typeof blockNumber !== "number" || !Number.isSafeInteger(blockNumber)) {
    throw new Error("Tron RPC returned an invalid block number")
  }
  return blockNumber
}

function readTronBlockTime(block: unknown) {
  if (!isRecord(block) || !isRecord(block.block_header) || !isRecord(block.block_header.raw_data)) {
    throw new Error("Tron RPC returned an invalid block")
  }
  const timestamp = block.block_header.raw_data.timestamp
  if (typeof timestamp !== "number" || !Number.isSafeInteger(timestamp)) {
    throw new Error("Tron RPC returned an invalid block timestamp")
  }
  return new Date(timestamp)
}

async function scanTronNetwork(
  network: CryptoNetworkDefinition,
  networkConfig: ServerPaymentGatewayCryptoNetworkConfigData,
) {
  if (!isSafeCryptoRpcUrl(networkConfig.rpcUrl)) {
    throw new Error("Configured RPC endpoint is not a public HTTPS URL")
  }
  const latestBlock = await postTron<unknown>(networkConfig.rpcUrl, networkConfig.apiKey, "/walletsolidity/getnowblock", {})
  const head = readTronBlockNumber(latestBlock)
  const cursorKey = `tron:${network.networkCode}`
  const persistedCursor = await readCursor(cursorKey)
  let nextBlock = persistedCursor === null ? Math.max(0, head - 800) : Number(persistedCursor) + 1
  if (!Number.isSafeInteger(nextBlock) || nextBlock < 0) {
    throw new Error("Stored Tron block cursor is invalid")
  }

  const activeTokens: CryptoTokenDefinition[] = []
  for (const token of network.tokens) {
    if (await hasActiveInvoices(network.networkCode, token.asset)) {
      activeTokens.push(token)
    }
  }

  for (let batch = 0; batch < 10 && nextBlock <= head; batch += 1) {
    const toBlock = Math.min(nextBlock + 19, head)
    for (let blockNumber = nextBlock; blockNumber <= toBlock; blockNumber += 1) {
      const block = await postTron<unknown>(
        networkConfig.rpcUrl,
        networkConfig.apiKey,
        "/walletsolidity/getblockbynum",
        { num: blockNumber },
      )
      if (readTronBlockNumber(block) !== blockNumber || !isRecord(block)) {
        throw new Error(`Tron RPC returned an unexpected block for ${blockNumber}`)
      }
      const blockTime = readTronBlockTime(block)
      for (const transaction of asArray(block.transactions)) {
        if (!isRecord(transaction) || typeof transaction.txID !== "string") {
          continue
        }
        const transactionResults = asArray(transaction.ret).filter(isRecord)
        const contracts = asArray(isRecord(transaction.raw_data) ? transaction.raw_data.contract : null)
        for (let contractIndex = 0; contractIndex < contracts.length; contractIndex += 1) {
          if (transactionResults[contractIndex]?.contractRet !== "SUCCESS") {
            continue
          }
          const contract = contracts[contractIndex]
          if (!isRecord(contract) || contract.type !== "TriggerSmartContract" || !isRecord(contract.parameter)) {
            continue
          }
          const value = isRecord(contract.parameter.value) ? contract.parameter.value : null
          if (!value) {
            continue
          }
          const contractAddress = asString(value.contract_address).replace(/^0x/i, "").toLowerCase()
          const toAddress = asString(value.data)
          if (!/^a9059cbb[0-9a-f]{128}$/i.test(toAddress)) {
            continue
          }
          const destinationHex = `41${toAddress.slice(8, 72).slice(-40)}`.toLowerCase()
          for (const token of activeTokens) {
            if (contractAddress !== tronAddressHex(token.contractAddress)) {
              continue
            }
            if (destinationHex !== tronAddressHex(networkConfig.receiveAddress)) {
              continue
            }
            const amountAtomic = BigInt(`0x${toAddress.slice(72, 136)}`).toString()
            await processCryptoPaymentTransfer({
              networkCode: network.networkCode,
              asset: token.asset,
              transferId: `${transaction.txID}:${contractIndex}`,
              transactionHash: transaction.txID,
              receiveAddress: networkConfig.receiveAddress,
              amountAtomic,
              blockTime,
              payload: transaction,
            })
          }
        }
      }
      await writeCursor(cursorKey, String(blockNumber))
    }
    nextBlock = toBlock + 1
  }
}

interface SolanaSignatureInfo {
  signature: string
  blockTime: number | null
  err: unknown
}

async function scanSolanaAccount(input: {
  endpoint: string
  apiKey: string | null
  networkCode: PaymentCryptoNetworkCode
  token: CryptoTokenDefinition
  account: string
  receiveAddress: string
  oldestInvoiceCreatedAt: Date
}) {
  const cursorKey = `solana:${input.token.contractAddress}:${input.account}`
  const cursor = await readCursor(cursorKey)
  const signatures = await rpcRequest<unknown>(
    input.endpoint,
    input.apiKey,
    "getSignaturesForAddress",
    [input.account, { commitment: "finalized", limit: 1000 }],
  )
  if (!Array.isArray(signatures)) {
    throw new Error("Solana RPC returned an invalid signature list")
  }
  const recent = signatures.filter((value): value is SolanaSignatureInfo =>
    isRecord(value) && typeof value.signature === "string",
  )
  const newSignatures: SolanaSignatureInfo[] = []
  for (const signature of recent) {
    if (signature.signature === cursor) {
      break
    }
    if (signature.blockTime !== null && signature.blockTime * 1000 < input.oldestInvoiceCreatedAt.getTime()) {
      break
    }
    newSignatures.push(signature)
  }

  for (const signature of newSignatures.reverse()) {
    if (signature.err !== null) {
      continue
    }
    const transaction = await rpcRequest<unknown>(
      input.endpoint,
      input.apiKey,
      "getTransaction",
      [signature.signature, {
        commitment: "finalized",
        encoding: "jsonParsed",
        maxSupportedTransactionVersion: 0,
      }],
    )
    if (!isRecord(transaction) || !isRecord(transaction.meta)) {
      throw new Error(`Solana RPC could not return finalized transaction ${signature.signature}`)
    }
    if (transaction.meta.err !== null) {
      continue
    }
    const preTokenBalances = asArray(transaction.meta.preTokenBalances)
      .filter(isRecord)
    const postTokenBalances = asArray(transaction.meta.postTokenBalances)
      .filter(isRecord)
    let receivedUnits = BigInt(0)
    for (const post of postTokenBalances) {
      if (post.mint !== input.token.contractAddress || post.owner !== input.receiveAddress) {
        continue
      }
      const accountIndex = post.accountIndex
      const postAmount = isRecord(post.uiTokenAmount) ? asString(post.uiTokenAmount.amount) : ""
      if (!/^\d+$/.test(postAmount)) {
        continue
      }
      const pre = preTokenBalances.find((item) =>
        item.accountIndex === accountIndex && item.mint === input.token.contractAddress,
      )
      const preAmountValue = pre && isRecord(pre.uiTokenAmount) ? asString(pre.uiTokenAmount.amount) : "0"
      const preAmount = /^\d+$/.test(preAmountValue) ? BigInt(preAmountValue) : BigInt(0)
      const delta = BigInt(postAmount) - preAmount
      if (delta > BigInt(0)) {
        receivedUnits += delta
      }
    }
    if (receivedUnits === BigInt(0)) {
      continue
    }
    const blockTime = typeof transaction.blockTime === "number"
      ? new Date(transaction.blockTime * 1000)
      : signature.blockTime !== null
        ? new Date(signature.blockTime * 1000)
        : null
    if (!blockTime || !Number.isFinite(blockTime.getTime())) {
      throw new Error(`Solana RPC returned no timestamp for ${signature.signature}`)
    }
    await processCryptoPaymentTransfer({
      networkCode: input.networkCode,
      asset: input.token.asset,
      transferId: `${signature.signature}:${input.token.contractAddress}`,
      transactionHash: signature.signature,
      receiveAddress: input.receiveAddress,
      amountAtomic: receivedUnits.toString(),
      blockTime,
      payload: transaction,
    })
  }

  if (newSignatures.length > 0) {
    await writeCursor(cursorKey, recent[0].signature)
  }
}

async function scanSolanaNetwork(
  network: CryptoNetworkDefinition,
  networkConfig: ServerPaymentGatewayCryptoNetworkConfigData,
) {
  if (!isSafeCryptoRpcUrl(networkConfig.rpcUrl)) {
    throw new Error("Configured RPC endpoint is not a public HTTPS URL")
  }
  const genesisHash = await rpcRequest<unknown>(networkConfig.rpcUrl, networkConfig.apiKey, "getGenesisHash", [])
  if (genesisHash !== SOLANA_MAINNET_GENESIS_HASH) {
    throw new Error("RPC is not connected to Solana mainnet")
  }
  const receiveAddress = normalizeCryptoReceiveAddress(network.networkCode, networkConfig.receiveAddress)

  for (const token of network.tokens) {
    const scanCutoff = new Date(Date.now() - CRYPTO_LATE_PAYMENT_GRACE_MS)
    const oldestInvoice = await prisma.cryptoPaymentInvoice.findFirst({
      where: {
        network: network.networkCode,
        asset: token.asset,
        receiveAddress,
        expiresAt: { gt: scanCutoff },
        transferId: null,
        paymentOrder: {
          status: { in: ["PENDING", "WAIT_BUYER_PAY"] },
        },
      },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    })
    if (!oldestInvoice) {
      continue
    }

    const response = await rpcRequest<unknown>(
      networkConfig.rpcUrl,
      networkConfig.apiKey,
      "getTokenAccountsByOwner",
      [receiveAddress, { mint: token.contractAddress }, { commitment: "finalized", encoding: "jsonParsed" }],
    )
    if (!isRecord(response) || !Array.isArray(response.value)) {
      throw new Error("Solana RPC returned an invalid token-account response")
    }
    for (const accountInfo of asArray(response.value)) {
      if (!isRecord(accountInfo) || typeof accountInfo.pubkey !== "string") {
        continue
      }
      await scanSolanaAccount({
        endpoint: networkConfig.rpcUrl,
        apiKey: networkConfig.apiKey,
        networkCode: network.networkCode,
        token,
        account: accountInfo.pubkey,
        receiveAddress,
        oldestInvoiceCreatedAt: oldestInvoice.createdAt,
      })
    }
  }
}

export async function scanCryptoPaymentNetworks() {
  const config = await getServerPaymentGatewayConfig()
  if (!config.enabled) {
    return
  }

  for (const networkConfig of config.crypto.networks) {
    if (!networkConfig.enabled || !networkConfig.receiveAddress || !networkConfig.rpcUrl) {
      continue
    }
    const network = getCryptoNetworkDefinition(networkConfig.networkCode)
    if (!network) {
      continue
    }
    try {
      if (network.kind === "EVM") {
        await scanEvmNetwork(network, networkConfig)
      } else if (network.kind === "TRON") {
        await scanTronNetwork(network, networkConfig)
      } else {
        await scanSolanaNetwork(network, networkConfig)
      }
    } catch (error) {
      console.error(
        `[payment-crypto-scan] ${network.networkCode} failed`,
        sanitizeError(error),
      )
    }
  }
}

export async function scheduleCryptoPaymentScan() {
  await enqueueBackgroundJob(CRYPTO_SCAN_JOB, {}, { delayMs: 1_000 })
}

registerBackgroundJobHandler(CRYPTO_SCAN_JOB, async () => {
  try {
    await scanCryptoPaymentNetworks()
  } finally {
    await enqueueBackgroundJob(CRYPTO_SCAN_JOB, {}, { delayMs: CRYPTO_SCAN_INTERVAL_MS })
  }
})
