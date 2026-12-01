import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import Link from "next/link"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { CreatePostForm } from "@/components/post/create-post-form"
import { SiteHeader } from "@/components/site-header"
import { Button } from "@/components/ui/rbutton"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildUserLevelThresholdOptions, buildVipLevelThresholdOptions } from "@/lib/access-threshold-options"
import { getCurrentUser } from "@/lib/auth"
import { buildLoginHrefWithRedirect } from "@/lib/auth-redirect"
import { getBoards, type SiteBoardItem } from "@/lib/boards"
import { resolveBoardPostEditWindowMinutes, resolveBoardSettings } from "@/lib/board-settings"
import { getLevelDefinitions } from "@/lib/level-system"
import { canAdminActorManageBoardWithPermission } from "@/lib/admin-scope-permissions"
import { resolveAdminActorFromSessionUser } from "@/lib/moderator-permissions"
import { getAutoCategorizeConfig } from "@/lib/ai/capabilities/auto-categorize-config"
import { parsePostContentDocument } from "@/lib/post-content"
import { replacePostCardEmbedTokensWithUrls } from "@/lib/post-card-embed"
import { parsePostRewardPoolConfigFromContent } from "@/lib/post-red-packets"
import { getEditablePostBySlug } from "@/lib/posts"
import { normalizeLotteryRedemptionCodes } from "@/lib/lottery-prizes"
import { DEFAULT_ALLOWED_POST_TYPES } from "@/lib/post-types"
import { isPostStillEditable, formatPostEditWindowLabel } from "@/lib/post-edit-window"
import { readSearchParam } from "@/lib/search-params"
import { getSiteSettings } from "@/lib/site-settings"
import { getZones, type SiteZoneItem } from "@/lib/zones"

interface BoardOptionItem {
  value: string
  label: string
  allowedPostTypes: string[]
  requirePostReview: boolean
  allowUserPost: boolean
  minPostPoints: number
  minPostLevel: number
  minPostVipLevel: number
}

interface BoardOptionGroup {
  zone: string
  items: BoardOptionItem[]
}

function mapBoardOption(board: SiteBoardItem): BoardOptionItem {
  return {
    value: board.slug,
    label: board.name,
    allowedPostTypes: board.allowedPostTypes ?? DEFAULT_ALLOWED_POST_TYPES,
    requirePostReview: board.requirePostReview ?? false,
    allowUserPost: board.allowUserPost ?? true,
    minPostPoints: board.minPostPoints ?? 0,
    minPostLevel: board.minPostLevel ?? 0,
    minPostVipLevel: board.minPostVipLevel ?? 0,
  }
}

export async function generateMetadata(props: PageProps<"/write">): Promise<Metadata> {
  const searchParams = await props.searchParams
  const t = await getTranslations("community")
  const mode = readSearchParam(searchParams?.mode) === "edit" ? t("write.editMode") : t("write.createMode")
  const settings = await getSiteSettings()

  return {
    title: `${mode} - ${settings.siteName}`,
  }
}

export default async function WritePage(props: PageProps<"/write">) {
  const t = await getTranslations("community")
  const searchParams = await props.searchParams;
  const [user, zones, boards, settings, levelDefinitions, autoCategorizeConfig] = await Promise.all([
    getCurrentUser(),
    getZones(),
    getBoards(),
    getSiteSettings(),
    getLevelDefinitions(),
    getAutoCategorizeConfig(),
  ])
  const mode = readSearchParam(searchParams?.mode) === "edit" ? "edit" : "create"
  const editingSlug = readSearchParam(searchParams?.post)
  const preferredBoardSlug = readSearchParam(searchParams?.board) ?? ""
  const viewLevelOptions = buildUserLevelThresholdOptions(levelDefinitions)
  const viewVipLevelOptions = buildVipLevelThresholdOptions()

  const groupedBoardOptions: BoardOptionGroup[] = zones
    .map((zone: SiteZoneItem) => ({
      zone: zone.name,
      items: boards
        .filter((board: SiteBoardItem) => zone.boardSlugs.includes(board.slug))
        .map((board: SiteBoardItem) => mapBoardOption(board)),
    }))
    .filter((group: BoardOptionGroup) => group.items.length > 0)

  const groupedBoardSlugs = new Set(groupedBoardOptions.flatMap((group: BoardOptionGroup) => group.items.map((item: BoardOptionItem) => item.value)))
  const ungroupedBoards: BoardOptionItem[] = boards
    .filter((board: SiteBoardItem) => !groupedBoardSlugs.has(board.slug))
    .map((board: SiteBoardItem) => mapBoardOption(board))

  const boardOptions: BoardOptionGroup[] = ungroupedBoards.length > 0
    ? [...groupedBoardOptions, { zone: t("write.ungrouped"), items: ungroupedBoards }]
    : groupedBoardOptions

  if (!user) {
    return (
      <div className="min-h-screen ">
        <SiteHeader />
        <main className="mx-auto max-w-[1200px] px-1 py-10">
          <AddonSlotRenderer slot="write.page.before" />
          <AddonSurfaceRenderer surface="write.page" props={{ mode, settings, user: null }}>
            <Card className="mx-auto max-w-[720px]">
              <CardHeader>
                <AddonSlotRenderer slot="write.header.before" />
                <AddonSurfaceRenderer surface="write.header" props={{ mode, settings, user: null }}>
                  <CardTitle>{t("write.loginTitle")}</CardTitle>
                </AddonSurfaceRenderer>
                <AddonSlotRenderer slot="write.header.after" />
              </CardHeader>
              <CardContent className="space-y-4 text-sm leading-7 text-muted-foreground">
                <p>{t("write.loginDescription")}</p>
                <Link href={buildLoginHrefWithRedirect("/write")}>
                  <Button>{t("write.loginAction")}</Button>
                </Link>
              </CardContent>
            </Card>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="write.page.after" />
        </main>
      </div>
    )
  }

  const editingPost = mode === "edit" && editingSlug
    ? await getEditablePostBySlug(editingSlug)
    : null

  const contentDocument = editingPost ? parsePostContentDocument(editingPost.content) : null
  const rewardPoolConfig = editingPost ? parsePostRewardPoolConfigFromContent(editingPost.content) : null
  const publicBlock = contentDocument?.blocks.find((block) => block.type === "PUBLIC")
  const loginUnlockBlock = contentDocument?.blocks.find((block) => block.type === "LOGIN_UNLOCK")
  const replyUnlockBlock = contentDocument?.blocks.find((block) => block.type === "REPLY_UNLOCK")
  const purchaseUnlockBlock = contentDocument?.blocks.find((block) => block.type === "PURCHASE_UNLOCK")

  const adminActor = editingPost && (user.role === "ADMIN" || user.role === "MODERATOR")
    ? await resolveAdminActorFromSessionUser(user)
    : null
  const canManageEditingPost = Boolean(
    editingPost
    && adminActor
    && await canAdminActorManageBoardWithPermission(
      adminActor,
      "admin.content.manage",
      editingPost.boardId,
      editingPost.board.zoneId,
    ),
  )
  const editingPostBoardSettings = editingPost ? resolveBoardSettings(editingPost.board.zone, editingPost.board) : null
  const editingPostEditWindowMinutes = editingPostBoardSettings
    ? resolveBoardPostEditWindowMinutes(editingPostBoardSettings, settings.postEditableMinutes, user)
    : settings.postEditableMinutes
  const canEditThisPost = Boolean(editingPost && (editingPost.authorId === user.id || canManageEditingPost))
  const isStillEditable = Boolean(editingPost && isPostStillEditable(editingPost.createdAt, editingPostEditWindowMinutes)) || canManageEditingPost
  const addonFormSlots = {
    addonFormBefore: <AddonSlotRenderer slot="post.create.form.before" />,
    addonFormAfter: <AddonSlotRenderer slot="post.create.form.after" />,
    addonToolsBefore: <AddonSlotRenderer slot="post.create.tools.before" />,
    addonToolsAfter: <AddonSlotRenderer slot="post.create.tools.after" />,
    addonEditorBefore: <AddonSlotRenderer slot="post.create.editor.before" />,
    addonEditorAfter: <AddonSlotRenderer slot="post.create.editor.after" />,
    addonEnhancementsBefore: <AddonSlotRenderer slot="post.create.enhancements.before" />,
    addonEnhancementsAfter: <AddonSlotRenderer slot="post.create.enhancements.after" />,
    addonSubmitBefore: <AddonSlotRenderer slot="post.create.submit.before" />,
    addonSubmitAfter: <AddonSlotRenderer slot="post.create.submit.after" />,
  }
  const restorePostCardUrls = (content: string) => replacePostCardEmbedTokensWithUrls(content, {
    postLinkDisplayMode: settings.postLinkDisplayMode,
  })

  return (
    <div className="min-h-screen ">
      <SiteHeader />
      <main className="mx-auto max-w-[1200px] px-1 py-6">
        <AddonSlotRenderer slot="write.page.before" />
        <AddonSurfaceRenderer surface="write.page" props={{ mode, preferredBoardSlug, settings, user }}>
          <Card className="min-[1220px]:overflow-visible">
            <CardHeader>
              <AddonSlotRenderer slot="write.header.before" />
              <AddonSurfaceRenderer surface="write.header" props={{ mode, settings, user }}>
                <CardTitle>{mode === "edit" ? t("write.editMode") : t("write.createNew")}</CardTitle>
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="write.header.after" />
            </CardHeader>
            <CardContent className="space-y-4">
              {mode === "edit" ? (
                !editingPost ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{t("write.editNotFound")}</div>
                ) : !canEditThisPost ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{t("write.editForbidden")}</div>
                ) : !isStillEditable ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{t("write.editExpired", { minutes: formatPostEditWindowLabel(editingPostEditWindowMinutes) })}</div>
                ) : (
                  <CreatePostForm
                    boardOptions={boardOptions}
                    pointName={settings.pointName}
                    addonCaptcha={<AddonSlotRenderer slot="post.create.captcha" />}
                    anonymousPostEnabled={settings.anonymousPostEnabled}
                    anonymousPostPrice={settings.anonymousPostPrice}
                    vipMonthlyPrice={settings.vipMonthlyPrice}
                    vipQuarterlyPrice={settings.vipQuarterlyPrice}
                    vipYearlyPrice={settings.vipYearlyPrice}
                    markdownEmojiMap={settings.markdownEmojiMap}
                    currentUser={{
                      username: user.username,
                      nickname: user.nickname,
                      role: user.role,
                      level: user.level,
                      points: user.points,
                      vipLevel: user.vipLevel,
                      vipExpiresAt: user.vipExpiresAt?.toISOString?.() ? user.vipExpiresAt.toISOString() : (user.vipExpiresAt as unknown as string | null),
                    }}
                    attachmentFeature={{
                      uploadEnabled: settings.attachmentUploadEnabled,
                      minUploadLevel: settings.attachmentMinUploadLevel,
                      minUploadVipLevel: settings.attachmentMinUploadVipLevel,
                      allowedExtensions: settings.attachmentAllowedExtensions,
                      maxFileSizeMb: settings.attachmentMaxFileSizeMb,
                    }}
                    viewLevelOptions={viewLevelOptions}
                    viewVipLevelOptions={viewVipLevelOptions}
                    mode="edit"
                    postId={editingPost.id}
                    successSlug={editingPost.slug}
                    postLinkDisplayMode={settings.postLinkDisplayMode}
                    initialValues={{
                    title: editingPost.title,
                    content: restorePostCardUrls(publicBlock?.text ?? editingPost.content),
                    isAnonymous: editingPost.isAnonymous,
                    coverPath: editingPost.coverPath,
                    commentsVisibleToAuthorOnly: editingPost.commentsVisibleToAuthorOnly,
                    loginUnlockContent: restorePostCardUrls(loginUnlockBlock?.text ?? ""),
                    replyUnlockContent: restorePostCardUrls(replyUnlockBlock?.text ?? ""),
                    replyThreshold: replyUnlockBlock?.replyThreshold ?? 1,
                    purchaseUnlockContent: restorePostCardUrls(purchaseUnlockBlock?.text ?? ""),
                    purchasePrice: purchaseUnlockBlock?.price ?? null,
                    minViewLevel: editingPost.minViewLevel,
                    minViewVipLevel: editingPost.minViewVipLevel,
                    boardSlug: editingPost.board.slug,
                    postType: editingPost.type,
                    bountyPoints: editingPost.bountyPoints,
                    auctionConfig: editingPost.auction
                      ? {
                          mode: editingPost.auction.mode,
                          pricingRule: editingPost.auction.pricingRule,
                          startPrice: editingPost.auction.startPrice,
                          incrementStep: editingPost.auction.incrementStep,
                          startsAt: editingPost.auction.startsAt?.toISOString() ?? null,
                          endsAt: editingPost.auction.endsAt.toISOString(),
                          winnerOnlyContent: editingPost.auction.winnerOnlyContent,
                          winnerOnlyContentPreview: editingPost.auction.winnerOnlyContentPreview,
                        }
                      : undefined,
                    pollOptions: editingPost.pollOptions.map((item) => item.content),
                    lotteryConfig: editingPost.type === "LOTTERY"
                      ? {
                          startsAt: editingPost.lotteryStartsAt?.toISOString() ?? null,
                          endsAt: editingPost.lotteryEndsAt?.toISOString() ?? null,
                          participantGoal: editingPost.lotteryParticipantGoal,
                          prizes: editingPost.lotteryPrizes.map((prize) => ({
                            title: prize.title,
                            quantity: prize.quantity,
                            description: prize.description,
                            type: prize.type,
                            pointsAmount: prize.pointsAmount,
                            vipPlan: prize.vipPlan,
                            redemptionCodes: normalizeLotteryRedemptionCodes(prize.codesJson),
                          })),
                          conditions: editingPost.lotteryConditions.map((condition) => ({
                            type: condition.type,
                            value: condition.value,
                            operator: condition.operator,
                            description: condition.description ?? undefined,
                            groupKey: condition.groupKey,
                          })),
                        }
                      : undefined,
                    tags: editingPost.tags.map((item) => item.tag.name),
                    attachments: editingPost.attachments.map((attachment) => ({
                      id: attachment.id,
                      sourceType: attachment.sourceType,
                      uploadId: attachment.uploadId ?? null,
                      name: attachment.name,
                      externalUrl: attachment.externalUrl ?? null,
                      externalCode: attachment.externalCode ?? null,
                      fileSize: attachment.fileSize ?? attachment.upload?.fileSize ?? null,
                      fileExt: attachment.fileExt ?? attachment.upload?.fileExt ?? null,
                      mimeType: attachment.mimeType ?? attachment.upload?.mimeType ?? null,
                      minDownloadLevel: attachment.minDownloadLevel,
                      minDownloadVipLevel: attachment.minDownloadVipLevel,
                      pointsCost: attachment.pointsCost,
                      requireReplyUnlock: attachment.requireReplyUnlock,
                    })),
                    redPacketConfig: editingPost.redPacket && rewardPoolConfig
                      ? {
                          mode: rewardPoolConfig.mode,
                          enabled: true,
                          grantMode: rewardPoolConfig.mode === "RED_PACKET" ? editingPost.redPacket.grantMode : undefined,
                          claimOrderMode: rewardPoolConfig.mode === "RED_PACKET" ? editingPost.redPacket.claimOrderMode : undefined,
                          triggerType: editingPost.redPacket.triggerType,
                          initialPoints: rewardPoolConfig.mode === "JACKPOT" ? rewardPoolConfig.initialPoints : undefined,
                          totalPoints: rewardPoolConfig.mode === "RED_PACKET" ? editingPost.redPacket.totalPoints : undefined,
                          unitPoints: rewardPoolConfig.mode === "RED_PACKET"
                            ? (editingPost.redPacket.grantMode === "FIXED"
                              ? Math.floor(editingPost.redPacket.totalPoints / Math.max(1, editingPost.redPacket.packetCount))
                              : editingPost.redPacket.totalPoints)
                            : undefined,
                          packetCount: rewardPoolConfig.mode === "RED_PACKET" ? editingPost.redPacket.packetCount : undefined,
                        }
                      : undefined,
                    }}
                    postRedPacketEnabled={settings.postRedPacketEnabled}
                    postRedPacketMaxPoints={settings.postRedPacketMaxPoints}
                    postJackpotEnabled={settings.postJackpotEnabled}
                    postJackpotMinInitialPoints={settings.postJackpotMinInitialPoints}
                    postJackpotMaxInitialPoints={settings.postJackpotMaxInitialPoints}
                    postJackpotReplyIncrementPoints={settings.postJackpotReplyIncrementPoints}
                    postJackpotHitProbability={settings.postJackpotHitProbability}
                    preferredBoardLocked={false}
                    aiAssist={{
                      boardAutoSelectEnabled: autoCategorizeConfig.writeBoardAutoSelectEnabled,
                      tagAutoExtractEnabled: autoCategorizeConfig.writeTagAutoExtractEnabled,
                    }}
                    {...addonFormSlots}
                  />
                )
              ) : (
                <CreatePostForm
                  boardOptions={boardOptions}
                  pointName={settings.pointName}
                  addonCaptcha={<AddonSlotRenderer slot="post.create.captcha" />}
                  {...addonFormSlots}
                  anonymousPostEnabled={settings.anonymousPostEnabled}
                  anonymousPostPrice={settings.anonymousPostPrice}
                  vipMonthlyPrice={settings.vipMonthlyPrice}
                  vipQuarterlyPrice={settings.vipQuarterlyPrice}
                  vipYearlyPrice={settings.vipYearlyPrice}
                  postRedPacketEnabled={settings.postRedPacketEnabled}
                  postRedPacketMaxPoints={settings.postRedPacketMaxPoints}
                  postJackpotEnabled={settings.postJackpotEnabled}
                  postJackpotMinInitialPoints={settings.postJackpotMinInitialPoints}
                  postJackpotMaxInitialPoints={settings.postJackpotMaxInitialPoints}
                  postJackpotReplyIncrementPoints={settings.postJackpotReplyIncrementPoints}
                  postJackpotHitProbability={settings.postJackpotHitProbability}
                  markdownEmojiMap={settings.markdownEmojiMap}
                  currentUser={{
                    username: user.username,
                    nickname: user.nickname,
                    role: user.role,
                    level: user.level,
                    points: user.points,
                    vipLevel: user.vipLevel,
                    vipExpiresAt: user.vipExpiresAt?.toISOString?.() ? user.vipExpiresAt.toISOString() : (user.vipExpiresAt as unknown as string | null),
                  }}
                  attachmentFeature={{
                    uploadEnabled: settings.attachmentUploadEnabled,
                    minUploadLevel: settings.attachmentMinUploadLevel,
                    minUploadVipLevel: settings.attachmentMinUploadVipLevel,
                    allowedExtensions: settings.attachmentAllowedExtensions,
                    maxFileSizeMb: settings.attachmentMaxFileSizeMb,
                  }}
                  viewLevelOptions={viewLevelOptions}
                  viewVipLevelOptions={viewVipLevelOptions}
                  postLinkDisplayMode={settings.postLinkDisplayMode}
                  initialValues={preferredBoardSlug ? { title: "", content: "", isAnonymous: false, boardSlug: preferredBoardSlug, postType: "NORMAL" } : undefined}
                  preferredBoardLocked={Boolean(preferredBoardSlug)}
                  aiAssist={{
                    boardAutoSelectEnabled: autoCategorizeConfig.writeBoardAutoSelectEnabled,
                    tagAutoExtractEnabled: autoCategorizeConfig.writeTagAutoExtractEnabled,
                  }}
                />
              )}
            </CardContent>
          </Card>
        </AddonSurfaceRenderer>
        <AddonSlotRenderer slot="write.page.after" />
      </main>
    </div>
  )
}
