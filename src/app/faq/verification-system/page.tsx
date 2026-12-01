import { CheckCircle2, Clock3, ShieldCheck, XCircle } from "lucide-react"
import type { ReactNode } from "react"

import { FaqPageFrame } from "@/components/faq-page-frame"
import { LevelIcon } from "@/components/level-icon"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildFaqMetadata } from "@/lib/faq"
import { getCurrentUserVerificationData } from "@/lib/verifications"
import { getTranslations } from "next-intl/server"

export async function generateMetadata() {
  const t = await getTranslations("publicPages")
  return buildFaqMetadata(t("faq.metadata.verificationTitle"), t("faq.metadata.verificationDescription"))
}

export default async function VerificationSystemFaqPage() {
  const t = await getTranslations("publicPages")
  const verificationData = await getCurrentUserVerificationData()
  const types = verificationData.types ?? []

  return (
    <FaqPageFrame
      currentPath="/faq/verification-system"
      eyebrow={t("faq.verification.eyebrow")}
      title={t("faq.verification.title")}
      description={t("faq.verification.description")}
    >
      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="p-5 text-sm leading-7 text-muted-foreground">
            <ShieldCheck className="h-5 w-5 text-emerald-500" />
            <p className="mt-3">{t("faq.verification.verifiedIdentity")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-sm leading-7 text-muted-foreground">
            <Clock3 className="h-5 w-5 text-amber-500" />
            <p className="mt-3">{t("faq.verification.pendingReview")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-sm leading-7 text-muted-foreground">
            <CheckCircle2 className="h-5 w-5 text-sky-500" />
            <p className="mt-3">{t("faq.verification.approvedDisplay")}</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.verification.availableTypes")}</CardTitle>
        </CardHeader>
        <CardContent>
          {types.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("faq.verification.noTypes")}</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {types.map((type) => (
                <div key={type.id} className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-xl" style={{ backgroundColor: `${type.color}18`, color: type.color }}>
                      <LevelIcon icon={type.iconText} color={type.color} className="h-6 w-6 text-[22px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-semibold">{type.name}</p>
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] text-secondary-foreground">
                          {t("faq.verification.fieldsCount", { count: type.formFields.length || 1 })}
                        </span>
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] text-secondary-foreground">
                          {t("faq.verification.userLimit", { count: type.userLimit })}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-7 text-muted-foreground">{type.description || t("faq.verification.noDescription")}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.verification.process")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 text-sm leading-7 text-muted-foreground">
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.verification.process1")}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.verification.process2")}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.verification.process3")}</div>
          <div className="rounded-xl bg-secondary/40 p-4">{t("faq.verification.process4")}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.verification.states")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatusCard icon={<Clock3 className="h-4 w-4 text-amber-600" />} title={t("faq.verification.reviewing")} description={t("faq.verification.reviewingDescription")} />
          <StatusCard icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />} title={t("faq.verification.passed")} description={t("faq.verification.passedDescription")} />
          <StatusCard icon={<XCircle className="h-4 w-4 text-rose-600" />} title={t("faq.verification.rejected")} description={t("faq.verification.rejectedDescription")} />
          <StatusCard icon={<ShieldCheck className="h-4 w-4 text-slate-600" />} title={t("faq.verification.cancelled")} description={t("faq.verification.cancelledDescription")} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("faq.verification.keyBoundaries")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-7 text-muted-foreground">
          <div className="rounded-xl border border-border px-4 py-4">{t("faq.verification.boundary1")}</div>
          <div className="rounded-xl border border-border px-4 py-4">{t("faq.verification.boundary2")}</div>
          <div className="rounded-xl border border-border px-4 py-4">{t("faq.verification.boundary3")}</div>
        </CardContent>
      </Card>
    </FaqPageFrame>
  )
}

function StatusCard({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <div className="rounded-xl border border-border p-4">
      <div className="flex items-center gap-2">
        {icon}
        <p className="font-semibold">{title}</p>
      </div>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">{description}</p>
    </div>
  )
}
