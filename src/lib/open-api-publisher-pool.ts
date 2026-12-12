import { randomBytes, randomInt } from "node:crypto"
import bcrypt from "bcryptjs"
import { pinyin } from "pinyin-pro"

import { prisma } from "@/db/client"
import { currentUserRecordSelect } from "@/db/current-user"
import { findUsersByUsernames } from "@/db/external-auth-user-queries"

const POOL_LOCK_ID = 7_318_402
const POOL_REFILL_THRESHOLD = 5
const POOL_REFILL_BATCH_SIZE = 50
const MAX_BATCH_SIZE = 100
export const MAX_PROVIDED_USERNAME_COUNT = MAX_BATCH_SIZE
const PROVIDED_USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/

const NICKNAME_WORDS = [
  "林间", "晚风", "知夏", "青禾", "南枝", "云舒", "听雨", "山岚", "星野", "初晴",
  "清欢", "归舟", "白露", "木棉", "浅川", "松间", "秋水", "远山", "小满", "拾光",
  "青屿", "云间", "朝暮", "独酌", "南风", "北巷", "折枝", "临川", "观海", "望月",
]

const NICKNAME_TAILS = [
  "小记", "来信", "过客", "旅人", "拾遗", "故事", "手记", "闲谈", "慢游", "散步",
  "创作", "观影", "听歌", "随手记", "在路上", "的日常", "同学", "先生", "小姐", "爱好者",
]

const NICKNAME_PREFIXES = ["小", "阿", "老", "半", "一只", "会写字的"]
const NICKNAME_INTERESTS = ["日记", "手记", "日常", "随笔", "收藏", "攻略", "观察", "碎记"]

const BIO_TEMPLATES = [
  "喜欢在午后泡一杯茶，慢慢读完一本书，也喜欢把生活里的小发现写下来。",
  "做设计，也写一点代码。周末常去老街拍照，记录城市里不起眼的角落。",
  "科幻迷，最近在重读旧版小说。偶尔做饭，失败率比想象中高一些。",
  "爱爬山和徒步，走过几条不算出名的线路。欢迎交流路线和装备。",
  "普通上班族，下班后弹吉他、看电影。对一切冷门小众的东西都好奇。",
  "养了两只猫，拍照水平一般但很爱拍。这里主要记录日常和想法。",
  "关注独立游戏和数码产品，喜欢研究工具的用法，也乐于分享经验。",
  "读书、写字、散步。没有什么特别的专长，就是喜欢安静地观察生活。",
  "以前学历史，现在做运营。喜欢把复杂的事情讲得简单一点。",
  "咖啡和雨天是我的充电方式。最近在学做甜点，欢迎交流菜谱。",
  "喜欢跑步和骑行，也喜欢在深夜整理看过的电影清单。",
  "美术生毕业，目前在做插画。平时逛展、拍照片、收集旧书。",
]

const SIGNATURE_TEMPLATES = [
  "慢慢来，比较快。",
  "记录所见，分享所想。",
  "保持好奇，保持礼貌。",
  "生活不必事事完美。",
  "今天也要好好吃饭。",
  "把日子过成喜欢的样子。",
  "多看书，少争论。",
  "在路上，也在生活里。",
  "认真做事，轻松做人。",
  "愿每一次相遇都有意义。",
]

const POOL_MARKER_PATTERN = /虚拟|机器人|自动创建|自动生成|自动发布|系统账号|系统生成|系统维护|系统管理|发布池|作者池|测试账号|样例账号|AI生成|AI 生成|virtual|auto[-_ ]?generated|test account|\bbot\b/i

export interface PublisherProfile {
  nickname: string
  bio: string
  signature: string
  gender: "male" | "female" | "unknown"
}

export interface ProvidedPublisherImportResult {
  createdCount: number
  skippedCount: number
  skippedUsernames: string[]
}

export function parseProvidedPublisherUsernames(input: string | string[]): string[] {
  const lines = Array.isArray(input) ? input : input.split(/\r?\n/)
  const seen = new Set<string>()
  const usernames: string[] = []

  for (const line of lines) {
    if (typeof line !== "string") continue
    const username = line.endsWith("\r") ? line.slice(0, -1) : line
    if (!username) continue

    const key = username.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    usernames.push(username)
  }

  return usernames
}

export function isValidProvidedPublisherUsername(username: string) {
  return PROVIDED_USERNAME_PATTERN.test(username)
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return ""
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
}

export function containsPoolMarker(value: string): boolean {
  return POOL_MARKER_PATTERN.test(value)
}

function deriveNicknameBase(username: string) {
  const parts = username
    .replace(/[0-9]+/g, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  const joined = parts.join("")
  const longest = parts.sort((left, right) => right.length - left.length)[0]
  const base = joined.length >= 3 && joined.length <= 10
    ? joined
    : longest || username.replace(/[^A-Za-z]/g, "") || "会员"

  return base.slice(0, 12)
}

export function buildNicknameFromUsername(username: string) {
  const base = deriveNicknameBase(username)
  const patterns = [
    () => `${base}${NICKNAME_TAILS[randomInt(NICKNAME_TAILS.length)]}`,
    () => `${NICKNAME_PREFIXES[randomInt(NICKNAME_PREFIXES.length)]}${base}`,
    () => `${base}的${NICKNAME_INTERESTS[randomInt(NICKNAME_INTERESTS.length)]}`,
    () => `${NICKNAME_WORDS[randomInt(NICKNAME_WORDS.length)]}${base}`,
  ]

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = patterns[randomInt(patterns.length)]().slice(0, 20)
    if (/^[\p{L}\p{N}_-]{2,20}$/u.test(candidate) && !containsPoolMarker(candidate)) {
      return candidate
    }
  }

  return !containsPoolMarker(base) && base.length >= 2 ? base.slice(0, 20) : "会员"
}

export function normalizePublisherProfile(input: unknown): PublisherProfile | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null

  const raw = input as Record<string, unknown>
  const nickname = cleanText(raw.nickname, 20).replace(/\s+/g, "")
  const bio = cleanText(raw.bio, 160)
  const signature = cleanText(raw.signature, 60)
  const genderRaw = cleanText(raw.gender, 10).toLowerCase()
  const gender = genderRaw === "male" || genderRaw === "男"
    ? "male"
    : genderRaw === "female" || genderRaw === "女"
      ? "female"
      : "unknown"

  if (!/^[\p{L}\p{N}_-]{2,20}$/u.test(nickname)) return null
  if (!bio || !signature) return null
  if (containsPoolMarker(nickname) || containsPoolMarker(bio) || containsPoolMarker(signature)) {
    return null
  }

  return { nickname, bio, signature, gender }
}

export function createLocalPublisherProfiles(
  count: number,
  accountHints?: string[],
): PublisherProfile[] {
  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    const hint = accountHints?.[index % accountHints.length]
    return normalizePublisherProfile({
      nickname: hint
        ? buildNicknameFromUsername(hint)
        : `${NICKNAME_WORDS[randomInt(NICKNAME_WORDS.length)]}${NICKNAME_TAILS[randomInt(NICKNAME_TAILS.length)]}`,
      bio: BIO_TEMPLATES[randomInt(BIO_TEMPLATES.length)],
      signature: SIGNATURE_TEMPLATES[randomInt(SIGNATURE_TEMPLATES.length)],
      gender: (["male", "female", "unknown"] as const)[randomInt(3)],
    })
  }).filter((item): item is PublisherProfile => item !== null)
}

export function buildPublisherUsername(nickname: string, suffix?: number) {
  const syllables = pinyin(nickname, { toneType: "none", type: "array" }).join("").toLowerCase()
  const base = syllables.replace(/[^a-z0-9]/g, "").slice(0, 14) || "member"
  const tail = String(suffix ?? randomInt(100, 1000))
  return `${base}${tail}`.slice(0, 20)
}

function parseAiProfiles(text: string, count: number): PublisherProfile[] {
  const raw = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim()
  const parsed = JSON.parse(raw) as unknown
  if (!Array.isArray(parsed)) return []

  return parsed
    .slice(0, count)
    .map(normalizePublisherProfile)
    .filter((item): item is PublisherProfile => item !== null)
}

async function generateAiPublisherProfiles(
  count: number,
  accountHints?: string[],
): Promise<PublisherProfile[]> {
  try {
    const [
      { getServerAiReplyConfig },
      { resolveAiProvider },
      { resolveSafeOutboundTarget },
      { runAiTask },
    ] = await Promise.all([
      import("@/lib/ai-reply-config"),
      import("@/lib/ai/provider"),
      import("@/lib/safe-outbound-http"),
      import("@/lib/ai/service"),
    ])

    const config = await getServerAiReplyConfig()
    if (!config.enabled || !config.model.trim() || !config.baseUrl.trim() || !config.apiKey?.trim()) {
      return []
    }

    await resolveSafeOutboundTarget(config.baseUrl)
    const provider = resolveAiProvider({
      kind: "openai-compatible",
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
    })

    const accountHint = accountHints?.length
      ? `昵称要结合对应账号：保留账号里可识别的字母片段，或按账号的语感延伸成自然称呼，不要机械照搬完整账号，也不要所有人都用同一种套路。账号按顺序为：${accountHints.join("、")}`
      : null

    const { text } = await runAiTask({
      kind: "chat",
      appKey: "app.ai-reply",
      provider,
      messages: [
        {
          role: "system",
          content: [
            "你是论坛会员资料撰写助手。请为普通注册会员生成自然、多样、可信的个人资料。",
            "昵称要像真人自己起的，灵活多变；如果提供了账号，昵称应能看出与账号的关联，但不能生硬套用固定词库。",
            `每次输出恰好 ${count} 条，只输出 JSON 数组，不要解释、标题或代码块。`,
            `每条形如 {"nickname":"...","bio":"...","signature":"...","gender":"male|female|unknown"}。`,
            "昵称 2-12 个字符且不含空格；bio 20-120 字；signature 4-40 字；不要写邮箱、电话、网址。",
            "资料必须像真实用户自己填写的：兴趣、职业、生活片段都可以，但不要出现虚拟、机器人、系统、自动生成、测试、AI 等字样，也不要暗示账号由程序创建。",
            ...(accountHint ? [accountHint] : []),
          ].join("\n"),
        },
        { role: "user", content: accountHint ?? `请生成 ${count} 位会员的资料。` },
      ],
      options: {
        model: config.model,
        temperature: 0.9,
        maxTokens: Math.min(4096, Math.max(1200, count * 200)),
        timeoutMs: Math.min(30_000, config.timeoutMs),
      },
    })

    return parseAiProfiles(text, count)
  } catch (error) {
    console.warn("[open-api-publisher-pool] AI profile generation unavailable, using local profiles", error)
    return []
  }
}

function uniqueNickname(nickname: string, used: Set<string>) {
  const suffixes = [...NICKNAME_TAILS, ...NICKNAME_INTERESTS.map((value) => `的${value}`)]
  let candidate = nickname
  let index = 0

  while (used.has(candidate.toLocaleLowerCase())) {
    const suffix = suffixes[index % suffixes.length] ?? ""
    const numeric = index >= suffixes.length ? String(Math.floor(index / suffixes.length) + 2) : ""
    const maxBaseLength = Math.max(1, 20 - suffix.length - numeric.length)
    candidate = `${nickname.slice(0, maxBaseLength)}${suffix}${numeric}`.slice(0, 20)
    index += 1
  }

  used.add(candidate.toLocaleLowerCase())
  return candidate
}

async function createPublisherProfiles(
  count: number,
  accountHints?: string[],
): Promise<PublisherProfile[]> {
  const localProfiles = createLocalPublisherProfiles(count, accountHints)
  const aiProfiles = await generateAiPublisherProfiles(count, accountHints)
  const usedNicknames = new Set<string>()

  return Array.from({ length: count }, (_, index) => {
    const hint = accountHints?.[index % accountHints.length]
    const profile = aiProfiles[index] ?? localProfiles[index] ?? {
      nickname: hint
        ? buildNicknameFromUsername(hint)
        : `${NICKNAME_WORDS[randomInt(NICKNAME_WORDS.length)]}${NICKNAME_TAILS[randomInt(NICKNAME_TAILS.length)]}`,
      bio: BIO_TEMPLATES[randomInt(BIO_TEMPLATES.length)],
      signature: SIGNATURE_TEMPLATES[randomInt(SIGNATURE_TEMPLATES.length)],
      gender: "unknown" as const,
    }
    return { ...profile, nickname: uniqueNickname(profile.nickname, usedNicknames) }
  })
}

async function createVirtualUsersWithLock(count: number, onlyIfPoolLow: boolean) {
  const profileSeeds = await createPublisherProfiles(onlyIfPoolLow ? POOL_REFILL_BATCH_SIZE : count)
  const passwordHashes = await Promise.all(
    Array.from({ length: 8 }, () => bcrypt.hash(randomBytes(32).toString("base64url"), 10)),
  )

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${POOL_LOCK_ID}::bigint)`
    let createCount = count

    if (onlyIfPoolLow) {
      const availableCount = await tx.user.count({
        where: { isVirtual: true, status: "ACTIVE" },
      })
      if (availableCount >= POOL_REFILL_THRESHOLD) {
        return 0
      }

      createCount = Math.max(count, POOL_REFILL_BATCH_SIZE - availableCount)
    }

    const profiles = profileSeeds.slice(0, createCount)
    const candidateUsernames = profiles.map((profile) => buildPublisherUsername(profile.nickname))
    const existing = await tx.user.findMany({
      where: {
        OR: [
          { username: { in: candidateUsernames } },
          { nickname: { in: profiles.map((profile) => profile.nickname) } },
        ],
      },
      select: { username: true, nickname: true },
    })
    const takenUsernames = new Set(existing.map((user) => user.username))
    const takenNicknames = new Set(existing.map((user) => user.nickname).filter((value): value is string => Boolean(value)))
    const now = Date.now()

    const records = profiles.map((profile, index) => {
      let username = candidateUsernames[index] ?? buildPublisherUsername(profile.nickname)
      let usernameSuffix = 2
      while (takenUsernames.has(username)) {
        username = buildPublisherUsername(profile.nickname, usernameSuffix)
        usernameSuffix += 1
      }
      takenUsernames.add(username)

      const nickname = uniqueNickname(profile.nickname, takenNicknames)

      const createdAt = new Date(now - randomInt(1, 90) * 86_400_000 - randomInt(0, 86_399) * 1000)
      const lastLoginAt = new Date(createdAt.getTime() + randomInt(0, Math.max(0, now - createdAt.getTime())))

      return {
        username,
        nickname,
        passwordHash: passwordHashes[randomInt(passwordHashes.length)] ?? "",
        isVirtual: true,
        gender: profile.gender,
        bio: profile.bio,
        signature: profile.signature,
        createdAt,
        lastLoginAt,
      }
    })

    const created = await tx.user.createMany({ data: records })
    return created.count
  }, { timeout: 60_000 })
}

export function createVirtualPublisherAccounts(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH_SIZE) {
    throw new Error("每次生成数量必须在 1 到 100 之间")
  }

  return createVirtualUsersWithLock(count, false)
}

export async function createVirtualPublisherAccountsFromUsernames(
  input: string | string[],
): Promise<ProvidedPublisherImportResult> {
  const requested = parseProvidedPublisherUsernames(input)
  if (requested.length > MAX_PROVIDED_USERNAME_COUNT) {
    throw new Error(`一次最多导入 ${MAX_PROVIDED_USERNAME_COUNT} 个会员账号`)
  }

  const usernames: string[] = []
  const invalidUsernames = new Set<string>()
  for (const username of requested) {
    if (isValidProvidedPublisherUsername(username)) {
      usernames.push(username)
    } else {
      invalidUsernames.add(username)
    }
  }

  if (usernames.length === 0) {
    const skippedUsernames = requested.filter((username) => invalidUsernames.has(username))
    return { createdCount: 0, skippedCount: skippedUsernames.length, skippedUsernames }
  }

  const profileSeeds = await createPublisherProfiles(usernames.length, usernames)
  const passwordHashes = await Promise.all(
    Array.from({ length: 8 }, () => bcrypt.hash(randomBytes(32).toString("base64url"), 10)),
  )

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${POOL_LOCK_ID}::bigint)`

    const existingUsers = await findUsersByUsernames(usernames, tx)
    const takenUsernames = new Set(existingUsers.map((user) => user.username.toLocaleLowerCase()))
    const candidates = usernames.filter((username) => !takenUsernames.has(username.toLocaleLowerCase()))
    const skippedUsernames = requested.filter((username) => (
      invalidUsernames.has(username) || takenUsernames.has(username.toLocaleLowerCase())
    ))

    if (candidates.length === 0) {
      return { createdCount: 0, skippedCount: skippedUsernames.length, skippedUsernames }
    }

    const profiles = profileSeeds.slice(0, candidates.length)
    const existingNicknameUsers = await tx.user.findMany({
      where: { nickname: { in: profiles.map((profile) => profile.nickname) } },
      select: { nickname: true },
    })
    const takenNicknames = new Set(
      existingNicknameUsers
        .map((user) => user.nickname?.toLocaleLowerCase())
        .filter((nickname): nickname is string => Boolean(nickname)),
    )
    const now = Date.now()

    const records = candidates.map((username, index) => {
      const profile = profiles[index] ?? {
        nickname: `${NICKNAME_WORDS[randomInt(NICKNAME_WORDS.length)]}${NICKNAME_TAILS[randomInt(NICKNAME_TAILS.length)]}`,
        bio: BIO_TEMPLATES[randomInt(BIO_TEMPLATES.length)],
        signature: SIGNATURE_TEMPLATES[randomInt(SIGNATURE_TEMPLATES.length)],
        gender: "unknown" as const,
      }

      const nickname = uniqueNickname(profile.nickname, takenNicknames)

      const createdAt = new Date(now - randomInt(1, 90) * 86_400_000 - randomInt(0, 86_399) * 1000)
      const lastLoginAt = new Date(createdAt.getTime() + randomInt(0, Math.max(0, now - createdAt.getTime())))

      return {
        username,
        nickname,
        passwordHash: passwordHashes[randomInt(passwordHashes.length)] ?? "",
        isVirtual: true,
        gender: profile.gender,
        bio: profile.bio,
        signature: profile.signature,
        createdAt,
        lastLoginAt,
      }
    })

    const created = await tx.user.createMany({ data: records })
    return { createdCount: created.count, skippedCount: skippedUsernames.length, skippedUsernames }
  }, { timeout: 60_000 })
}

export async function getRandomVirtualPublisher() {
  let candidates = await prisma.user.findMany({
    where: { isVirtual: true, status: "ACTIVE" },
    select: currentUserRecordSelect,
  })

  if (candidates.length < POOL_REFILL_THRESHOLD) {
    await createVirtualUsersWithLock(POOL_REFILL_BATCH_SIZE, true)
    candidates = await prisma.user.findMany({
      where: { isVirtual: true, status: "ACTIVE" },
      select: currentUserRecordSelect,
    })
  }

  if (candidates.length === 0) {
    return null
  }

  return candidates[randomInt(candidates.length)] ?? null
}

export function pickDistinctRandomPublishers<T>(candidates: T[], count: number): T[] {
  const size = Math.max(0, Math.min(count, candidates.length))
  const shuffled = [...candidates]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1)
    const current = shuffled[index]
    shuffled[index] = shuffled[swapIndex] as T
    shuffled[swapIndex] = current as T
  }
  return shuffled.slice(0, size)
}

export async function getRandomVirtualPublishers(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH_SIZE) return []

  let candidates = await prisma.user.findMany({
    where: { isVirtual: true, status: "ACTIVE" },
    select: currentUserRecordSelect,
  })

  if (candidates.length < Math.max(POOL_REFILL_THRESHOLD, count)) {
    await createVirtualUsersWithLock(Math.max(POOL_REFILL_BATCH_SIZE, count), false)
    candidates = await prisma.user.findMany({
      where: { isVirtual: true, status: "ACTIVE" },
      select: currentUserRecordSelect,
    })
  }

  if (candidates.length < count) return []
  return pickDistinctRandomPublishers(candidates, count)
}
