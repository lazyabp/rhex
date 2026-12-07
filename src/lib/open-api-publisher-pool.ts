import { randomBytes, randomInt } from "node:crypto"
import bcrypt from "bcryptjs"

import { prisma } from "@/db/client"
import { currentUserRecordSelect } from "@/db/current-user"

const POOL_LOCK_ID = 7_318_402
const POOL_REFILL_THRESHOLD = 5
const POOL_REFILL_BATCH_SIZE = 50

const NICKNAME_PARTS = [
  "清风", "远山", "小满", "星河", "拾光", "听雨", "南枝", "青禾", "白露", "知夏",
  "云间", "木棉", "归舟", "山岚", "秋水", "松间", "初晴", "浅川", "晚风", "青屿",
]

const BIO_TEMPLATES = [
  "系统维护的虚拟发布账号，发布内容用于社区信息分享。",
  "这是一个虚拟发布池账号，资料为系统生成。",
  "社区自动发布账号；此账号并非真实注册会员。",
  "由站点管理的虚拟账号，用于发布和整理社区内容。",
]

function createVirtualUserData(passwordHash: string) {
  const suffix = randomBytes(5).toString("hex")
  const nickname = `虚拟作者-${NICKNAME_PARTS[randomInt(NICKNAME_PARTS.length)]}${suffix}`

  return {
    username: `virtual_${suffix}`,
    nickname,
    passwordHash,
    isVirtual: true,
    bio: BIO_TEMPLATES[randomInt(BIO_TEMPLATES.length)],
    signature: "虚拟发布池账号",
    points: 0,
  }
}

async function createVirtualUsersWithLock(count: number, onlyIfPoolLow: boolean) {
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

    const passwordHash = await bcrypt.hash(randomBytes(32).toString("base64url"), 10)
    const records = Array.from({ length: createCount }, () => createVirtualUserData(passwordHash))
    const created = await tx.user.createMany({ data: records })
    return created.count
  }, { timeout: 60_000 })
}

export function createVirtualPublisherAccounts(count: number) {
  if (!Number.isInteger(count) || count < 50 || count > 100) {
    throw new Error("发布池账号每次生成数量必须在 50 到 100 之间")
  }

  return createVirtualUsersWithLock(count, false)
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
