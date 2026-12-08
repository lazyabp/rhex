import type { Board, Zone } from "@/db/types"

import { findActiveBoardsWithZoneAndPostCount } from "@/db/board-read-queries"
import { checkBoardPermission } from "@/lib/board-access"
import { resolveBoardSettings } from "@/lib/board-settings"

type BoardSource = Partial<Board> & {
  id: string
  slug: string
  name: string
  description: string | null
  iconPath: string | null
  allowPost: boolean
  zone: (Partial<Zone> & { id: string; slug: string; name: string }) | null
  _count: { posts: number }
}

/**
 * 开放 API 的发帖账号为会员池账号：普通用户、Lv.1、0 积分、无 VIP/认证/勋章。
 * 这里用同样的画像计算节点是否能发帖，避免列表接口触发自动补池。
 */
const PUBLISHER_PERMISSION_PROFILE = {
  points: 0,
  level: 1,
  role: "USER" as const,
  vipLevel: 0,
  vipExpiresAt: null,
  userBadges: [],
  verificationApplications: [],
}

export interface OpenApiBoardItem {
  id: string
  slug: string
  name: string
  description: string | null
  iconPath: string | null
  zone: { id: string; slug: string; name: string } | null
  postCount: number
  canPost: boolean
  canPostReason: string
  allowedPostTypes: string[]
  requirePostReview: boolean
  minPostPoints: number
  minPostLevel: number
  minPostVipLevel: number
  postPointDelta: number
  postIntervalSeconds: number
}

export function buildOpenApiBoardItems(boards: BoardSource[]): OpenApiBoardItem[] {
  return boards.map((board) => {
    const settings = resolveBoardSettings(board.zone, board)
    const permission = checkBoardPermission(PUBLISHER_PERMISSION_PROFILE, settings, "post")

    return {
      id: board.id,
      slug: board.slug,
      name: board.name,
      description: board.description,
      iconPath: board.iconPath,
      zone: board.zone
        ? { id: board.zone.id, slug: board.zone.slug, name: board.zone.name }
        : null,
      postCount: board._count.posts,
      canPost: board.allowPost && permission.allowed,
      canPostReason: board.allowPost ? permission.message : "当前节点已关闭发帖",
      allowedPostTypes: settings.allowedPostTypes,
      requirePostReview: settings.requirePostReview,
      minPostPoints: settings.minPostPoints,
      minPostLevel: settings.minPostLevel,
      minPostVipLevel: settings.minPostVipLevel,
      postPointDelta: settings.postPointDelta,
      postIntervalSeconds: settings.postIntervalSeconds,
    }
  })
}

export async function listOpenApiBoards() {
  const boards = await findActiveBoardsWithZoneAndPostCount()
  return buildOpenApiBoardItems(boards)
}
