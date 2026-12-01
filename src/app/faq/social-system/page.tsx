import { FaqPageFrame } from "@/components/faq-page-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildFaqMetadata } from "@/lib/faq"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.socialTitle"), t("faq.metadata.socialDescription"))
}

export default async function SocialSystemFaqPage() {
  const t = await getTranslations("publicPages")
  const followTargets = [
    { title: t("faq.social.followBoards"), description: t("faq.social.followBoardsDescription") },
    { title: t("faq.social.followUsers"), description: t("faq.social.followUsersDescription") },
    { title: t("faq.social.followTags"), description: t("faq.social.followTagsDescription") },
    { title: t("faq.social.followPosts"), description: t("faq.social.followPostsDescription") },
  ]

  const blockEffects = [
    t("faq.social.block1"),
    t("faq.social.block2"),
    t("faq.social.block3"),
    t("faq.social.block4"),
    t("faq.social.block5"),
    t("faq.social.block6"),
  ]

  return (
    <FaqPageFrame
      currentPath="/faq/social-system"
      eyebrow={t("faq.social.eyebrow")}
      title={t("faq.social.title")}
      description={t("faq.social.description")}
    >
      <Card>
        <CardHeader>
          <CardTitle>{t("faq.social.supportedFollows")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {followTargets.map((item) => (
            <div key={item.title} className="rounded-xl bg-secondary/40 p-4">
              <p className="font-semibold">{item.title}</p>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.description}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.social.blockEffects")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {blockEffects.map((effect) => (
            <div key={effect} className="rounded-xl border border-border px-4 py-4 text-sm leading-7 text-muted-foreground">
              {effect}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.social.commonScenario")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm leading-7 text-muted-foreground md:grid-cols-3">
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.social.scenario1")}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.social.scenario2")}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.social.scenario3")}</div>
        </CardContent>
      </Card>
    </FaqPageFrame>
  )
}
