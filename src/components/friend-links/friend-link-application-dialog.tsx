"use client"

import Image from "next/image"
import { useMemo, useState } from "react"
import { useTranslations } from "next-intl"
import { Plus } from "lucide-react"

import { FormModal } from "@/components/ui/modal"
import { Button } from "@/components/ui/rbutton"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"

interface FriendLinkApplicationDialogProps {
  announcement: string
  disabled?: boolean
  buttonClassName?: string
}

const INITIAL_FORM = {
  name: "",
  url: "",
  placementPageUrl: "",
  logoPath: "",
}

export function FriendLinkApplicationDialog({ announcement, disabled = false, buttonClassName }: FriendLinkApplicationDialogProps) {
  const t = useTranslations("publicPages")
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [form, setForm] = useState(INITIAL_FORM)

  const canSubmit = useMemo(
    () => form.name.trim() && form.url.trim() && form.placementPageUrl.trim() && !submitting,
    [form.name, form.url, form.placementPageUrl, submitting],
  )

  function closeDialog() {
    if (submitting) {
      return
    }

    setOpen(false)
  }

  function updateField<K extends keyof typeof INITIAL_FORM>(key: K, value: (typeof INITIAL_FORM)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) {
      return
    }

    setSubmitting(true)

    try {
      const response = await fetch("/api/friend-links/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const result = await response.json()

      if (!response.ok) {
        toast.error(result.message ?? t("friendLinks.submitFailed"), t("friendLinks.submitFailed"))
        return
      }

      toast.success(result.message ?? t("friendLinks.submitSuccess"), t("friendLinks.submitted"))
      setForm(INITIAL_FORM)
      setOpen(false)
    } catch {
      toast.error(t("friendLinks.submitFailedRetry"), t("friendLinks.submitFailed"))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} disabled={disabled} className={cn("rounded-full px-5", buttonClassName)}>
        <Plus className="mr-2 h-4 w-4" />
        {t("friendLinks.apply")}
      </Button>
      <FormModal
        open={open}
        onClose={closeDialog}
        closeDisabled={submitting}
        closeOnEscape={!submitting}
        size="lg"
        title={t("friendLinks.dialogTitle")}
        description={t("friendLinks.dialogDescription")}
        onSubmit={handleSubmit}
        formClassName="space-y-4 sm:space-y-5"
        footer={({ formId }) => (
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={closeDialog} disabled={submitting} className="w-full sm:w-auto">
              {t("friendLinks.cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={!canSubmit} className="w-full sm:w-auto">
              {submitting ? t("friendLinks.submitting") : t("friendLinks.submit")}
            </Button>
          </div>
        )}
      >
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <p className="text-sm font-medium">{t("friendLinks.announcement")}</p>
          <p className="mt-2 whitespace-pre-line text-sm leading-7 text-muted-foreground">{announcement}</p>
        </section>

        <Field label={t("friendLinks.websiteName")} hint={t("friendLinks.websiteNameHint")}>
          <input value={form.name} onChange={(event) => updateField("name", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("friendLinks.websiteNamePlaceholder")} maxLength={40} />
        </Field>

        <Field label={t("friendLinks.websiteUrl")} hint={t("friendLinks.websiteUrlHint")}>
          <input value={form.url} onChange={(event) => updateField("url", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("friendLinks.websiteUrlPlaceholder")} />
        </Field>

        <Field label={t("friendLinks.placementPage")} hint={t("friendLinks.placementPageHint")}>
          <input value={form.placementPageUrl} onChange={(event) => updateField("placementPageUrl", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("friendLinks.placementPagePlaceholder")} />
        </Field>

        <Field label={t("friendLinks.logoUrl")} hint={t("friendLinks.logoUrlHint")}>
          <div className="space-y-3 rounded-xl border border-dashed border-border bg-card/60 p-4">
            <input value={form.logoPath} onChange={(event) => updateField("logoPath", event.target.value)} className="h-11 w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("friendLinks.logoUrlPlaceholder")} />
            {form.logoPath ? (
              <div className="relative h-16 w-32 overflow-hidden rounded-xl border border-border bg-white p-2">
                <Image src={form.logoPath} alt={form.name || t("friendLinks.logoAlt")} fill unoptimized className="object-contain p-2" />
              </div>
            ) : null}
          </div>
        </Field>
      </FormModal>
    </>
  )
}

function Field({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-2 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      <p className="text-xs leading-6 text-muted-foreground">{hint}</p>
      {children}
    </label>
  )
}
