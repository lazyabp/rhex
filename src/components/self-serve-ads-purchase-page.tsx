"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"

import { ColorPicker as UIColorPicker } from "@/components/ui/color-picker"
import { Button } from "@/components/ui/rbutton"
import { showConfirm } from "@/components/ui/alert-dialog"
import { toast } from "@/components/ui/toast"

import { formatInteractivePageMessage, useInteractivePageMessages } from "@/i18n/interactive-pages"
import { SELF_SERVE_AD_BACKGROUND_COLORS, SELF_SERVE_AD_DURATION_OPTIONS, SELF_SERVE_AD_TEXT_COLORS, validateSelfServeAdPurchaseDraft, type SelfServeAdPurchaseDraft, type SelfServeAdSlotType } from "@/lib/self-serve-ads.shared"

interface SelfServeAdsPurchasePageProps {
  slotType: SelfServeAdSlotType
  slotIndex: number
  pointName: string
  prices: {
    IMAGE: Record<1 | 3 | 6 | 12, number>
    TEXT: Record<1 | 3 | 6 | 12, number>
  }
}

const INITIAL_FORM: SelfServeAdPurchaseDraft = {
  slotType: "TEXT",
  slotIndex: 0,
  title: "",
  linkUrl: "",
  imageUrl: "",
  textColor: "#0f172a",
  backgroundColor: "#f8fafc",
  durationMonths: 1,
}

export function SelfServeAdsPurchasePage({ slotType, slotIndex, pointName, prices }: SelfServeAdsPurchasePageProps) {
  const messages = useInteractivePageMessages().selfServeAds
  const typeLabel = slotType === "IMAGE" ? messages.imageSlotType : messages.textSlotType
  const [form, setForm] = useState<SelfServeAdPurchaseDraft>({ ...INITIAL_FORM, slotType, slotIndex })
  const [successMessage, setSuccessMessage] = useState("")
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [isPending, startTransition] = useTransition()
  const currentPrice = useMemo(() => prices[slotType][form.durationMonths], [form.durationMonths, prices, slotType])
  const validation = useMemo(() => validateSelfServeAdPurchaseDraft({ ...form, slotType, slotIndex }), [form, slotIndex, slotType])
  const isSubmitDisabled = isPending || !validation.success
  const titleLength = form.title.trim().length
  const linkLength = form.linkUrl.trim().length
  const imageUrlLength = form.imageUrl.trim().length

  function updateForm<K extends keyof SelfServeAdPurchaseDraft>(key: K, value: SelfServeAdPurchaseDraft[K]) {
    setForm((current) => ({ ...current, slotType, slotIndex, [key]: value }))
  }

  async function submitPurchase() {
    setSubmitAttempted(true)
    if (!validation.success) {
      toast.error(getLocalizedValidationMessage(validation.firstError, messages) ?? messages.correctForm, messages.validationTitle)
      return
    }

    const confirmationMessage = formatInteractivePageMessage(messages.confirmDescription, {
      index: slotIndex + 1,
      type: typeLabel,
      months: validation.normalized.durationMonths,
      price: currentPrice,
      pointName,
    })
    const confirmed = await showConfirm({
      title: messages.confirmTitle,
      description: confirmationMessage,
      confirmText: messages.confirmPurchase,
    })
    if (!confirmed) {
      return
    }

    setSuccessMessage("")
    startTransition(async () => {
      const response = await fetch(`/api/self-serve-ads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.normalized),
      })

      const result = await response.json()
      if (!response.ok) {
        toast.error(result.message ?? messages.submitFailed, messages.submitFailureTitle)
        return
      }
      const message = result.message ?? messages.submittedDefault
      setSuccessMessage(formatInteractivePageMessage(messages.submittedMessage, { message, price: currentPrice, pointName }))
      setForm({ ...INITIAL_FORM, slotType, slotIndex })
      setSubmitAttempted(false)
      toast.success(message, messages.submittedTitle)
    })
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-6 shadow-xs shadow-black/5 dark:shadow-black/30">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">{formatInteractivePageMessage(messages.purchaseTitle, { type: typeLabel, index: slotIndex + 1 })}</h1>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{formatInteractivePageMessage(messages.purchaseDescription, { type: typeLabel, index: slotIndex + 1 })}</p>
          </div>
          <Link href="/" className="inline-flex items-center justify-center rounded-full border border-border px-4 py-2 text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground">{messages.home}</Link>
        </div>
      </section>

      {successMessage ? (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {successMessage}
        </section>
      ) : null}

      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <Field label={messages.adLink} hint={messages.linkHint} error={submitAttempted ? getLocalizedValidationMessage(validation.errors.linkUrl, messages) : undefined} meta={`${linkLength}/500`}>
          <input value={form.linkUrl} maxLength={500} onChange={(event) => updateForm("linkUrl", event.target.value)} className={getInputClassName(Boolean(submitAttempted && validation.errors.linkUrl))} placeholder="https://example.com" aria-invalid={Boolean(submitAttempted && validation.errors.linkUrl)} />
        </Field>

        {slotType === "IMAGE" ? (
          <Field label={messages.imageUrl} hint={messages.imageHint} error={submitAttempted ? getLocalizedValidationMessage(validation.errors.imageUrl, messages) : undefined} meta={`${imageUrlLength}/500`}>
            <input value={form.imageUrl} maxLength={500} onChange={(event) => updateForm("imageUrl", event.target.value)} className={getInputClassName(Boolean(submitAttempted && validation.errors.imageUrl))} placeholder="https://example.com/banner.jpg" aria-invalid={Boolean(submitAttempted && validation.errors.imageUrl)} />
          </Field>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[1fr_auto_auto] lg:items-end">
            <Field label={messages.adTitle} hint={messages.titleHint} className="lg:col-span-3" error={submitAttempted ? getLocalizedValidationMessage(validation.errors.title, messages) : undefined} meta={`${titleLength}/12`}>
              <input value={form.title} maxLength={12} onChange={(event) => updateForm("title", event.target.value)} className={getInputClassName(Boolean(submitAttempted && validation.errors.title))} placeholder={messages.titlePlaceholder} aria-invalid={Boolean(submitAttempted && validation.errors.title)} />
            </Field>
            <ColorPicker label={messages.textColor} value={form.textColor} presets={SELF_SERVE_AD_TEXT_COLORS} onChange={(value) => updateForm("textColor", value)} messages={messages} />
            <ColorPicker label={messages.backgroundColor} value={form.backgroundColor} presets={SELF_SERVE_AD_BACKGROUND_COLORS} onChange={(value) => updateForm("backgroundColor", value)} messages={messages} />
            <div className="rounded-[16px] border border-dashed border-border px-3 py-2.5 lg:min-w-[220px]">
              <p className="text-[11px] text-muted-foreground">{messages.preview}</p>
              <div className="mt-2 inline-flex min-w-[160px] break-all rounded-[12px] px-3 py-2 text-xs font-medium" style={{ color: validation.normalized.textColor, backgroundColor: validation.normalized.backgroundColor }}>{validation.normalized.title || messages.textAdPreview}</div>
            </div>
          </div>
        )}

        <Field label={messages.duration} hint={formatInteractivePageMessage(messages.currentPrice, { price: currentPrice, pointName })} useLabel={false}>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {SELF_SERVE_AD_DURATION_OPTIONS.map((option) => {
              const active = option.months === form.durationMonths
              return (
                <button key={option.months} type="button" onClick={() => updateForm("durationMonths", option.months)} className={active ? "rounded-[14px] border border-foreground bg-foreground px-2.5 py-2.5 text-xs font-medium text-background shadow-xs" : "rounded-[14px] border border-border bg-background px-2.5 py-2.5 text-xs text-muted-foreground transition hover:border-foreground/20 hover:bg-accent hover:text-foreground"}>
                  <div>{formatInteractivePageMessage(messages.durationOption, { months: option.months })}</div>
                  <div className="mt-1 text-[11px]">{prices[slotType][option.months]} {pointName}</div>
                </button>
              )
            })}
          </div>
        </Field>

        <div className="rounded-[16px] border border-dashed border-border bg-accent/40 px-4 py-3 text-xs leading-6 text-muted-foreground">
          <p>{messages.beforeSubmit}</p>
          <p>{messages.restrictions}</p>
          <p>{formatInteractivePageMessage(messages.submitWarning, { price: currentPrice, pointName })}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="h-8 rounded-lg px-3 text-xs" disabled={isSubmitDisabled} onClick={submitPurchase}>{isPending ? messages.submitting : messages.submitPurchase}</Button>
          <Link href="/" className="inline-flex h-8 items-center rounded-lg px-3 text-xs text-muted-foreground transition hover:bg-accent hover:text-foreground">{messages.cancel}</Link>
        </div>
      </section>
    </div>
  )
}

function Field({ label, hint, error, meta, children, className = "", useLabel = true }: { label: string; hint: string; error?: string; meta?: string; children: React.ReactNode; className?: string; useLabel?: boolean }) {
  const Container = useLabel ? "label" : "div"

  return (
    <Container className={`block space-y-1.5 text-sm ${className}`.trim()}>
      <span className="flex items-center justify-between gap-3">
        <span className="font-medium text-foreground">{label}</span>
        {meta ? <span className="text-[11px] text-muted-foreground">{meta}</span> : null}
      </span>
      <p className="text-[11px] leading-5 text-muted-foreground">{hint}</p>
      {children}
      {error ? <p className="text-[11px] leading-5 text-destructive">{error}</p> : null}
    </Container>
  )
}

function getInputClassName(hasError: boolean) {
  return `h-10 w-full rounded-[16px] border bg-background px-3 text-sm outline-hidden transition ${hasError ? "border-destructive focus-visible:ring-1 focus-visible:ring-destructive/40" : "border-border focus-visible:ring-1 focus-visible:ring-ring/40"}`
}

function ColorPicker({ label, value, presets, onChange, messages }: { label: string; value: string; presets: readonly string[]; onChange: (value: string) => void; messages: ReturnType<typeof useInteractivePageMessages>["selfServeAds"] }) {
  return (
    <UIColorPicker
      label={label}
      value={value}
      onChange={onChange}
      presets={presets}
      fallbackColor={presets[0] ?? "#0f172a"}
      popoverTitle={formatInteractivePageMessage(messages.selectColor, { label })}
      containerClassName="space-y-1.5"
    />
  )
}

function getLocalizedValidationMessage(error: string | undefined, messages: ReturnType<typeof useInteractivePageMessages>["selfServeAds"]) {
  if (!error) return undefined

  const maxLength = error.match(/不能超过\s*(\d+)\s*个字符/)
  if (error === "请填写广告标题") return messages.validation.titleRequired
  if (error === "文字广告标题建议控制在 12 个字以内") return messages.validation.titleTooLong
  if (error === "请填写广告链接") return messages.validation.linkRequired
  if (error === "广告链接必须以 http:// 或 https:// 开头") return messages.validation.linkProtocol
  if (error === "请输入有效的广告链接") return messages.validation.linkInvalid
  if (error === "请填写广告图片地址") return messages.validation.imageRequired
  if (error === "广告图片地址必须以 http:// 或 https:// 开头") return messages.validation.imageProtocol
  if (error === "请输入有效的广告图片地址") return messages.validation.imageInvalid
  if (maxLength && error.startsWith("广告图片地址")) return formatInteractivePageMessage(messages.validation.imageTooLong, { max: maxLength[1] })
  if (maxLength && error.startsWith("广告链接")) return formatInteractivePageMessage(messages.validation.linkTooLong, { max: maxLength[1] })
  return error
}

