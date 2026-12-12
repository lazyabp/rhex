import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { mock, test } from "node:test"

mock.module("@/lib/moderator-permissions", {
  namedExports: {
    requireSiteAdminActor: async () => ({ id: 1, username: "admin", role: "ADMIN" }),
  },
})

mock.module("@/lib/admin-scope-permissions", {
  namedExports: {
    ensureAdminActorPermission: async () => undefined,
  },
})

const whereCalls: Array<Record<string, unknown>> = []

const virtualUser = {
  id: 1,
  username: "pool_user",
  nickname: "小Pool",
  avatarPath: null,
  role: "USER",
  isVirtual: true,
  status: "ACTIVE",
  statusExpiresAt: null,
  statusReason: null,
  email: null,
  phone: null,
  points: 0,
  level: 1,
  vipLevel: 0,
  vipExpiresAt: null,
  inviteCount: 0,
  inviter: null,
  postCount: 0,
  commentCount: 0,
  levelProgress: { checkInDays: 0 },
  _count: { favorites: 0 },
  likeReceivedCount: 0,
  lastLoginAt: null,
  lastLoginIp: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  bio: "",
  moderatedZoneScopes: [],
  moderatedBoardScopes: [],
}

mock.module("@/db/admin-user-queries", {
  namedExports: {
    buildAdminUserSummary: async (where: Record<string, unknown>) => {
      whereCalls.push(where)
      return {
        total: 1,
        active: 1,
        muted: 0,
        banned: 0,
        inactive: 0,
        admin: 0,
        moderator: 0,
        vip: 0,
      }
    },
    findAdminUsersPage: async () => [virtualUser],
    findModeratorScopeOptions: async () => ({ zones: [], boards: [] }),
  },
})

test("admin user list filters and marks member pool accounts", async () => {
  const { getAdminUsers } = await import("../src/lib/admin-users")

  const poolResult = await getAdminUsers({ pool: "pool" })
  assert.equal(whereCalls[0]?.isVirtual, true)
  assert.equal(poolResult.users[0]?.isVirtual, true)
  assert.equal(poolResult.filters.pool, "pool")

  await getAdminUsers({ pool: "regular" })
  assert.equal(whereCalls[1]?.isVirtual, false)

  await getAdminUsers({ pool: "invalid" })
  assert.equal(whereCalls[2]?.isVirtual, undefined)

  const panelSource = readFileSync("src/components/admin/admin-user-list.tsx", "utf8")
  assert.match(panelSource, /userPool/)
  assert.match(panelSource, /会员池/)
})
