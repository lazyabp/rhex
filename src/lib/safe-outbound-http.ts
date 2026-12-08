import "server-only"

import { lookup as dnsLookup } from "node:dns/promises"
import http from "node:http"
import https from "node:https"
import { connect as connectSocket, isIP, type Socket } from "node:net"
import { Readable } from "node:stream"
import tls, { type TLSSocket } from "node:tls"

export type SafeOutboundTarget = {
  url: URL
  address: string
  family: 4 | 6
}

type SafeOutboundFetchInit = Omit<RequestInit, "redirect"> & {
  /** Redirects are intentionally never followed automatically. */
  redirect?: "manual"
  /** Optional HTTP/HTTPS proxy. Target validation still applies. */
  proxy?: string | URL
}

function isBlockedIpv4(address: string) {
  const parts = address.split(".").map((part) => Number.parseInt(part, 10))
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true
  }

  const [first, second] = parts as [number, number, number, number]
  return first === 0
    || first === 10
    || first === 100 && second >= 64 && second <= 127
    || first === 127
    || first === 169 && second === 254
    || first === 172 && second >= 16 && second <= 31
    || first === 192 && (second === 0 || second === 168)
    || first === 198 && (second === 18 || second === 19 || second === 51)
    || first === 203 && second === 0
    || first >= 224
}

function isBlockedIpv6(address: string) {
  const normalized = address.toLowerCase()

  if (normalized === "::" || normalized === "::1" || normalized.startsWith("::ffff:")) {
    return true
  }

  // Globally routable IPv6 is 2000::/3. Rejecting the rest covers ULA,
  // link-local, multicast, documentation, IPv4-mapped, and reserved ranges.
  const firstNibble = normalized[0]
  return firstNibble !== "2" && firstNibble !== "3"
}

export function isPublicOutboundIp(address: string) {
  const family = isIP(address)
  if (family === 4) {
    return !isBlockedIpv4(address)
  }

  if (family === 6) {
    return !isBlockedIpv6(address)
  }

  return false
}

function normalizeUrlHostname(hostname: string) {
  const normalized = hostname.trim().toLowerCase()
  return normalized.startsWith("[") && normalized.endsWith("]")
    ? normalized.slice(1, -1)
    : normalized
}

function parseOutboundUrl(input: string | URL) {
  const url = new URL(input)
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("仅允许 http 或 https 出网地址")
  }

  if (url.username || url.password) {
    throw new Error("出网地址不允许包含账号密码")
  }

  const hostname = normalizeUrlHostname(url.hostname)
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("禁止访问本地或局域网地址")
  }

  return url
}

/** Parses an administrator-configured HTTP/HTTPS proxy URL. Local proxies are allowed. */
export function normalizeProxyUrl(value: string | URL): URL | null {
  try {
    const url = value instanceof URL ? new URL(value.toString()) : new URL(value.trim())
    if (!["http:", "https:", "socks5:", "socks5h:"].includes(url.protocol)) return null
    if (!url.hostname) return null
    decodeURIComponent(url.username)
    decodeURIComponent(url.password)
    return url
  } catch {
    return null
  }
}

/**
 * Resolves a public target once. The resulting address is used by safeOutboundFetch,
 * preventing a second DNS resolution from turning into a DNS-rebinding SSRF.
 */
export async function resolveSafeOutboundTarget(input: string | URL): Promise<SafeOutboundTarget> {
  const url = parseOutboundUrl(input)
  const hostname = normalizeUrlHostname(url.hostname)
  const ipFamily = isIP(hostname)

  if (ipFamily === 4 || ipFamily === 6) {
    if (!isPublicOutboundIp(hostname)) {
      throw new Error("禁止访问内网或保留 IP 地址")
    }
    return { url, address: hostname, family: ipFamily }
  }

  const addresses = await dnsLookup(hostname, { all: true, verbatim: true })
  if (addresses.length === 0) {
    throw new Error("目标主机解析失败")
  }

  if (addresses.some((entry) => !isPublicOutboundIp(entry.address))) {
    throw new Error("目标主机解析到了内网或保留 IP 地址")
  }

  const selected = addresses[0]
  if (!selected || (selected.family !== 4 && selected.family !== 6)) {
    throw new Error("目标主机解析到了不支持的地址")
  }

  return { url, address: selected.address, family: selected.family }
}

function headersToNodeHeaders(headers: HeadersInit | undefined) {
  const resolved = new Headers(headers)
  // The Host header must remain aligned with URL hostname and TLS SNI; callers
  // must not override it after the target has been validated.
  resolved.delete("host")
  return Object.fromEntries(resolved.entries())
}

function toRequestBody(body: BodyInit | null | undefined) {
  if (body === null || typeof body === "undefined") {
    return undefined
  }
  if (typeof body === "string" || body instanceof Uint8Array) {
    return body
  }
  if (body instanceof ArrayBuffer) {
    return Buffer.from(body)
  }
  throw new Error("安全出网请求仅支持字符串、Uint8Array 或 ArrayBuffer 请求体")
}

function toResponseHeaders(value: unknown): Headers {
  const headers = new Headers()
  if (value instanceof Headers) return new Headers(value)
  if (!value || typeof value !== "object" || Array.isArray(value)) return headers

  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === "string") {
      headers.set(key, entry)
    } else if (Array.isArray(entry)) {
      for (const item of entry) {
        if (typeof item === "string") headers.append(key, item)
      }
    }
  }
  return headers
}

function socks5Connect(proxyUrl: URL, targetHost: string, targetPort: number, signal?: AbortSignal | null) {
  return new Promise<Socket>((resolve, reject) => {
    const username = proxyUrl.username ? decodeURIComponent(proxyUrl.username) : ""
    const password = proxyUrl.password ? decodeURIComponent(proxyUrl.password) : ""
    const useAuth = Boolean(username || password)
    const socket = connectSocket({
      host: proxyUrl.hostname,
      port: proxyUrl.port ? Number(proxyUrl.port) : 1080,
    })

    let stage: "greeting" | "auth" | "reply" = "greeting"
    let buffer = Buffer.alloc(0)
    let settled = false
    let onData: (chunk: Buffer) => void = () => {}

    const cleanup = () => {
      signal?.removeEventListener("abort", abort)
      socket.removeListener("data", onData)
    }
    const fail = (message: string) => {
      if (settled) return
      settled = true
      cleanup()
      socket.destroy()
      reject(new Error(message))
    }
    const abort = () => {
      const reason = signal?.reason instanceof Error
        ? signal.reason
        : new DOMException("The operation was aborted", "AbortError")
      if (settled) return
      settled = true
      cleanup()
      socket.destroy(reason)
      reject(reason)
    }

    const sendConnect = () => {
      const host = Buffer.from(targetHost, "ascii")
      if (host.length === 0 || host.length > 255) {
        fail("SOCKS5 代理目标域名不合法")
        return
      }
      const request = Buffer.alloc(4 + 1 + host.length + 2)
      request[0] = 5
      request[1] = 1
      request[2] = 0
      request[3] = 3
      request[4] = host.length
      host.copy(request, 5)
      request.writeUInt16BE(targetPort, 5 + host.length)
      socket.write(request)
    }

    signal?.addEventListener("abort", abort, { once: true })
    socket.once("error", (error) => fail(error.message))
    socket.once("connect", () => {
      socket.write(Buffer.from(useAuth ? [5, 2, 0, 2] : [5, 1, 0]))
    })
    onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk])

      if (stage === "greeting") {
        if (buffer.length < 2) return
        if (buffer[0] !== 5) {
          fail("SOCKS5 代理协议错误")
          return
        }
        const method = buffer[1]
        buffer = buffer.subarray(2)
        if (method === 255) {
          fail("SOCKS5 代理无可用认证方式")
          return
        }
        if (method === 2) {
          if (!useAuth) {
            fail("SOCKS5 代理要求认证")
            return
          }
          const user = Buffer.from(username, "utf8")
          const pass = Buffer.from(password, "utf8")
          const auth = Buffer.alloc(3 + user.length + pass.length)
          auth[0] = 1
          auth[1] = user.length
          user.copy(auth, 2)
          auth[2 + user.length] = pass.length
          pass.copy(auth, 3 + user.length)
          stage = "auth"
          socket.write(auth)
          return
        }
        if (method !== 0) {
          fail(`不支持的 SOCKS5 认证方式：${method}`)
          return
        }
        stage = "reply"
        sendConnect()
        return
      }

      if (stage === "auth") {
        if (buffer.length < 2) return
        if (buffer[0] !== 1 || buffer[1] !== 0) {
          fail("SOCKS5 代理认证失败")
          return
        }
        buffer = buffer.subarray(2)
        stage = "reply"
        sendConnect()
        return
      }

      if (buffer.length < 4) return
      const addressType = buffer[3]
      let replyLength = 4
      if (addressType === 1) replyLength += 4
      else if (addressType === 3) replyLength += 1 + buffer[4]
      else if (addressType === 4) replyLength += 16
      else {
        fail("SOCKS5 代理返回格式错误")
        return
      }
      if (buffer.length < replyLength) return
      if (buffer[1] !== 0) {
        fail(`SOCKS5 连接失败：reply ${buffer[1]}`)
        return
      }
      settled = true
      cleanup()
      resolve(socket)
    }

    socket.on("data", onData)
  })
}

function withProxyAuthorization(headers: Record<string, string>, proxyUrl: URL) {
  if (!proxyUrl.username && !proxyUrl.password) return headers
  const username = decodeURIComponent(proxyUrl.username)
  const password = decodeURIComponent(proxyUrl.password)
  const token = Buffer.from(`${username}:${password}`).toString("base64")
  return { ...headers, "proxy-authorization": `Basic ${token}` }
}

function toWebResponse(response: http.IncomingMessage) {
  return new Response(Readable.toWeb(response) as unknown as ReadableStream<Uint8Array>, {
    status: response.statusCode ?? 502,
    statusText: response.statusMessage ?? "",
    headers: toResponseHeaders(response.headers),
  })
}

async function requestViaProxy(targetUrl: URL, proxyUrl: URL, init: SafeOutboundFetchInit) {
  const signal = init.signal
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException("The operation was aborted", "AbortError")
  }

  const method = init.method ?? "GET"
  const requestBody = toRequestBody(init.body)
  const baseHeaders = headersToNodeHeaders(init.headers)
  const targetPort = targetUrl.port || (targetUrl.protocol === "https:" ? "443" : "80")

  return new Promise<Response>((resolve, reject) => {
    let settled = false
    let activeRequest: http.ClientRequest | null = null
    let activeSocket: { destroy: (error?: Error) => void } | null = null

    const cleanup = () => signal?.removeEventListener("abort", abort)
    const settleReject = (error: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }
    const settleResolve = (response: http.IncomingMessage) => {
      if (settled) return
      settled = true
      resolve(toWebResponse(response))
    }
    const abort = () => {
      const reason = signal?.reason instanceof Error
        ? signal.reason
        : new DOMException("The operation was aborted", "AbortError")
      activeRequest?.destroy(reason)
      activeSocket?.destroy(reason)
    }

    signal?.addEventListener("abort", abort, { once: true })

    const issueRequest = (transport: Socket | TLSSocket, secure: boolean) => {
      const agent = secure ? new https.Agent({ keepAlive: false }) : new http.Agent({ keepAlive: false })
      agent.createConnection = () => transport
      const requestOptions = {
        protocol: secure ? "https:" : "http:",
        hostname: targetUrl.hostname,
        port: targetUrl.port ? Number(targetUrl.port) : secure ? 443 : 80,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method,
        headers: baseHeaders,
        agent,
        ...(secure ? { servername: targetUrl.hostname } : {}),
      }
      const request = secure
        ? https.request(requestOptions, settleResolve)
        : http.request(requestOptions, settleResolve)
      activeRequest = request
      request.once("error", settleReject)
      if (requestBody) request.end(requestBody)
      else request.end()
    }

    if (proxyUrl.protocol === "socks5:" || proxyUrl.protocol === "socks5h:") {
      void socks5Connect(proxyUrl, targetUrl.hostname, Number(targetPort), signal)
        .then((socket) => {
          if (settled) {
            socket.destroy()
            return
          }
          activeSocket = socket
          if (targetUrl.protocol !== "https:") {
            issueRequest(socket, false)
            return
          }
          const secureSocket = tls.connect({ socket, servername: targetUrl.hostname })
          activeSocket = secureSocket
          secureSocket.once("error", settleReject)
          issueRequest(secureSocket, true)
        })
        .catch(settleReject)
      return
    }

    if (targetUrl.protocol === "http:") {
      const proxyModule = proxyUrl.protocol === "https:" ? https : http
      activeRequest = proxyModule.request({
        protocol: proxyUrl.protocol,
        hostname: proxyUrl.hostname,
        port: proxyUrl.port || undefined,
        method,
        path: `${targetUrl.protocol}//${targetUrl.host}${targetUrl.pathname}${targetUrl.search}`,
        headers: withProxyAuthorization(baseHeaders, proxyUrl),
      }, settleResolve)
      activeRequest.once("error", settleReject)
      if (requestBody) activeRequest.end(requestBody)
      else activeRequest.end()
      return
    }

    const proxyModule = proxyUrl.protocol === "https:" ? https : http
    const connectRequest = proxyModule.request({
      protocol: proxyUrl.protocol,
      hostname: proxyUrl.hostname,
      port: proxyUrl.port || undefined,
      method: "CONNECT",
      path: `${targetUrl.hostname}:${targetPort}`,
      headers: withProxyAuthorization({ host: `${targetUrl.hostname}:${targetPort}` }, proxyUrl),
    })
    activeRequest = connectRequest
    connectRequest.once("error", settleReject)
    connectRequest.once("connect", (connectResponse, socket, head) => {
      activeSocket = socket
      if ((connectResponse.statusCode ?? 502) !== 200) {
        socket.destroy()
        settleReject(new Error(`代理连接失败：HTTP ${connectResponse.statusCode}`))
        return
      }
      if (head.length > 0) socket.unshift(head)

      const secureSocket = tls.connect({ socket, servername: targetUrl.hostname })
      activeSocket = secureSocket
      secureSocket.once("error", settleReject)
      issueRequest(secureSocket, true)
    })
    connectRequest.end()
  })
}

/**
 * Performs one explicitly validated request. It never follows redirects. A custom
 * DNS lookup pins the TCP connection to the address verified above while keeping
 * the original hostname for Host and HTTPS SNI.
 */
export async function safeOutboundFetch(input: string | URL, init: SafeOutboundFetchInit = {}): Promise<Response> {
  const target = await resolveSafeOutboundTarget(input)

  if (init.proxy !== undefined) {
    const proxyUrl = normalizeProxyUrl(init.proxy)
    if (!proxyUrl) {
      throw new Error("代理地址不合法，仅支持 http/https/socks5 代理")
    }
    return requestViaProxy(target.url, proxyUrl, init)
  }

  const requestModule = target.url.protocol === "https:" ? https : http
  const requestBody = toRequestBody(init.body)
  const signal = init.signal

  if (signal?.aborted) {
    throw signal.reason ?? new DOMException("The operation was aborted", "AbortError")
  }

  return new Promise<Response>((resolve, reject) => {
    let settled = false
    const settleReject = (error: Error) => {
      if (!settled) {
        settled = true
        reject(error)
      }
    }

    const request = requestModule.request({
      protocol: target.url.protocol,
      hostname: target.url.hostname,
      port: target.url.port || undefined,
      path: `${target.url.pathname}${target.url.search}`,
      method: init.method ?? "GET",
      headers: headersToNodeHeaders(init.headers),
      lookup: (_hostname, options, callback) => {
        // Node 20 may request all addresses when auto family selection is enabled.
        // Return the pinned address in the shape expected by that callback mode.
        if (options?.all) {
          callback(null, [{ address: target.address, family: target.family }])
          return
        }

        callback(null, target.address, target.family)
      },
      servername: target.url.hostname,
    }, (response) => {
      if (settled) {
        response.resume()
        return
      }
      settled = true

      const body = Readable.toWeb(response) as unknown as ReadableStream<Uint8Array>
      resolve(new Response(body, {
        status: response.statusCode ?? 502,
        statusText: response.statusMessage ?? "",
        headers: response.headers as HeadersInit,
      }))
    })

    const abort = () => request.destroy(signal?.reason instanceof Error ? signal.reason : new DOMException("The operation was aborted", "AbortError"))
    signal?.addEventListener("abort", abort, { once: true })
    request.once("error", settleReject)
    request.once("close", () => signal?.removeEventListener("abort", abort))

    if (requestBody) {
      request.end(requestBody)
    } else {
      request.end()
    }
  })
}
