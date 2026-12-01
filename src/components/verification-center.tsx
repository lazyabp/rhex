"use client"

import { useMemo, useState, useTransition } from "react"
import { CheckCircle2, Clock3, ShieldCheck, XCircle } from "lucide-react"
import { useTranslations } from "next-intl"

import { LevelIcon } from "@/components/level-icon"
import { Button } from "@/components/ui/rbutton"
import { showConfirm } from "@/components/ui/alert-dialog"
import { IconPicker } from "@/components/ui/icon-picker"
import { formatCompactPointValue, formatDateTime } from "@/lib/formatters"
import { describeIconSource } from "@/lib/icon-source"
import type { VerificationFormField } from "@/lib/verification-form-schema"

type VerificationApplicationStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"

type VerificationApplicationItem = {
  id: string
  status: VerificationApplicationStatus
  submittedAt: string
  reviewedAt?: string | null
  rejectReason?: string | null
  note?: string | null
  content?: string | null
  customIconText?: string | null
  customDescription?: string | null
  formResponse?: Record<string, string>
  type: {
    id: string
    name: string
    iconText: string
    color: string
    description?: string | null
  }
}

type VerificationTypeItem = {
  id: string
  name: string
  slug: string
  description?: string | null
  iconText: string
  color: string
  sortOrder: number
  status: boolean
  userLimit: number
  pointsCost: number
  allowResubmitAfterReject: boolean
  formFields: VerificationFormField[]
  currentApplication?: VerificationApplicationItem | null
}

type ApprovedVerificationItem = {
  id: string
  name: string
  iconText: string
  customIconText?: string | null
  color: string
  description?: string | null
  customDescription?: string | null
}

type VerificationStatusLabels = {
  pending: string
  approved: string
  rejected: string
  cancelled: string
  notApplied: string
}

interface VerificationCenterProps {
  types: VerificationTypeItem[]
  approvedVerification?: ApprovedVerificationItem | null
  pointName?: string
}

function getInitialDraft(type: VerificationTypeItem | null, approvedVerification?: ApprovedVerificationItem | null) {
  if (!type) {
    return {
      content: "",
      customIconText: "",
      customDescription: "",
      formValues: {} as Record<string, string>,
    }
  }

  const currentApplication = type.currentApplication ?? null
  const isApprovedType = approvedVerification?.id === type.id

  return {
    content: currentApplication && currentApplication.status !== "APPROVED" && type.formFields.length === 0
      ? currentApplication.content ?? ""
      : "",
    customIconText: currentApplication?.customIconText
      ?? (isApprovedType ? approvedVerification?.customIconText ?? "" : ""),
    customDescription: currentApplication?.customDescription
      ?? (isApprovedType ? approvedVerification?.customDescription ?? "" : ""),
    formValues: currentApplication && currentApplication.status !== "APPROVED"
      ? currentApplication.formResponse ?? {}
      : {},
  }
}

function getInitialSelectedType(types: VerificationTypeItem[], approvedVerification?: ApprovedVerificationItem | null) {
  if (approvedVerification) {
    const approvedType = types.find((item) => item.id === approvedVerification.id)
    if (approvedType) {
      return approvedType
    }
  }

  return types[0] ?? null
}

export function VerificationCenter({ types, approvedVerification, pointName: pointNameProp }: VerificationCenterProps) {
  const t = useTranslations("member")
  const pointName = pointNameProp ?? t("verificationCenter.defaultPointName")
  const statusLabels = {
    pending: t("verificationCenter.statusPending"),
    approved: t("verificationCenter.statusApproved"),
    rejected: t("verificationCenter.statusRejected"),
    cancelled: t("verificationCenter.statusCancelled"),
    notApplied: t("verificationCenter.statusNotApplied"),
  }
  const initialSelectedType = getInitialSelectedType(types, approvedVerification)
  const [selectedTypeId, setSelectedTypeId] = useState(initialSelectedType?.id ?? "")
  const initialDraft = getInitialDraft(initialSelectedType, approvedVerification)
  const [content, setContent] = useState(initialDraft.content)
  const [customIconText, setCustomIconText] = useState(initialDraft.customIconText)
  const [customDescription, setCustomDescription] = useState(initialDraft.customDescription)
  const [formValues, setFormValues] = useState<Record<string, string>>(initialDraft.formValues)
  const [feedback, setFeedback] = useState("")
  const [isUnbinding, setIsUnbinding] = useState(false)
  const [isPending, startTransition] = useTransition()

  const selectedType = useMemo(() => types.find((item) => item.id === selectedTypeId) ?? types[0] ?? null, [selectedTypeId, types])
  const currentApplication = selectedType?.currentApplication ?? null
  const approvedTypeId = approvedVerification?.id ?? ""
  const hasApprovedVerification = Boolean(approvedVerification)
  const isSelectedApprovedType = Boolean(selectedType && approvedTypeId === selectedType.id)
  const showDynamicFields = Boolean(selectedType && selectedType.formFields.length > 0)
  const showCustomizationForm = isSelectedApprovedType && currentApplication?.status !== "PENDING"
  const showApprovedPendingState = isSelectedApprovedType && currentApplication?.status === "PENDING"

  function resetDraft(nextType: VerificationTypeItem | null) {
    const nextDraft = getInitialDraft(nextType, approvedVerification)
    setContent(nextDraft.content)
    setCustomIconText(nextDraft.customIconText)
    setCustomDescription(nextDraft.customDescription)
    setFormValues(nextDraft.formValues)
    setFeedback("")
  }

  function updateFieldValue(fieldId: string, value: string) {
    setFormValues((current) => ({
      ...current,
      [fieldId]: value,
    }))
  }

  async function submit() {
    if (!selectedType) {
      return
    }

    if (!showCustomizationForm && selectedType.pointsCost > 0) {
      const confirmed = await showConfirm({
        title: t("verificationCenter.confirmSubmitTitle"),
        description: t("verificationCenter.confirmSubmitDescription", {
          name: selectedType.name,
          amount: formatCompactPointValue(selectedType.pointsCost),
          pointName,
        }),
        confirmText: t("verificationCenter.confirmSubmit"),
      })

      if (!confirmed) {
        return
      }
    }

    setFeedback("")
    startTransition(async () => {
      const response = await fetch("/api/verifications/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verificationTypeId: selectedType.id,
          content: showCustomizationForm ? undefined : content,
          customIconText,
          customDescription,
          formResponse: !showCustomizationForm && selectedType.formFields.length > 0 ? formValues : undefined,
        }),
      })
      const result = await response.json()
      setFeedback(result.message ?? (response.ok ? t("verificationCenter.submitSuccess") : t("verificationCenter.submitFailed")))
      if (response.ok) {
        window.location.reload()
      }
    })
  }

  async function unbindVerification() {
    const confirmed = await showConfirm({
      title: t("verificationCenter.confirmUnbindTitle"),
      description: t("verificationCenter.confirmUnbindDescription"),
      confirmText: t("verificationCenter.confirmUnbind"),
      variant: "danger",
    })

    if (!confirmed) {
      return
    }

    setFeedback("")
    setIsUnbinding(true)

    try {
      const response = await fetch("/api/verifications/unbind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
      const result = await response.json()
      setFeedback(result.message ?? (response.ok ? t("verificationCenter.unbindSuccess") : t("verificationCenter.unbindFailed")))
      if (response.ok) {
        window.location.reload()
      }
    } finally {
      setIsUnbinding(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft sm:rounded-[32px] sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.28em] text-muted-foreground">{t("verificationCenter.eyebrow")}</p>
            <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{t("verificationCenter.title")}</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground sm:leading-7">{t("verificationCenter.description")}</p>
          </div>
          {approvedVerification ? (
            <div className="w-full rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200 lg:w-auto">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: `${approvedVerification.color}18`, color: approvedVerification.color }}>
                  <LevelIcon icon={approvedVerification.customIconText?.trim() || approvedVerification.iconText} color={approvedVerification.color} className="h-5 w-5 text-[20px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                </div>
                <div className="min-w-0">
                  <p className="break-words [overflow-wrap:anywhere]">{t("verificationCenter.approvedPrefix")}<span className="font-medium">{approvedVerification.name}</span></p>
                  {approvedVerification.customDescription ? <p className="break-words text-emerald-600/90 [overflow-wrap:anywhere] dark:text-emerald-200/90">{approvedVerification.customDescription}</p> : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">{t("verificationCenter.notApproved")}</div>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <section className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-semibold">{t("verificationCenter.availableTypes")}</h4>
              <span className="text-sm text-muted-foreground">{t("verificationCenter.typeCount", { count: String(types.length) })}</span>
            </div>
            <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:flex xl:flex-col">
              {types.map((item) => {
                const isApprovedType = approvedTypeId === item.id
                const isDisabledItem = hasApprovedVerification && !isApprovedType
                const isActiveItem = selectedType?.id === item.id || isApprovedType
                const hasReviewTrail = isApprovedType && item.currentApplication?.status && item.currentApplication.status !== "APPROVED"

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isDisabledItem}
                    onClick={() => {
                      if (isDisabledItem) {
                        return
                      }
                      setSelectedTypeId(item.id)
                      resetDraft(item)
                    }}
                    className={isApprovedType ? "w-full min-w-0 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 text-left dark:border-emerald-500/30 dark:bg-emerald-500/10" : isActiveItem ? "w-full min-w-0 rounded-xl border border-foreground bg-accent/60 p-4 text-left" : isDisabledItem ? "w-full min-w-0 rounded-xl border border-border bg-background/60 p-4 text-left opacity-55" : "w-full min-w-0 rounded-xl border border-border bg-background p-4 text-left hover:bg-accent/40"}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl" style={{ backgroundColor: `${item.color}18`, color: item.color }}>
                        <LevelIcon icon={item.iconText} color={item.color} className="h-5 w-5 text-[20px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="break-words text-sm font-semibold [overflow-wrap:anywhere]">{item.name}</p>
                          {isApprovedType ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-700"><CheckCircle2 className="h-3 w-3" />{t("verificationCenter.verified")}</span> : null}
                          {!isApprovedType ? renderStatusPill(item.currentApplication?.status, statusLabels) : null}
                          {hasReviewTrail ? renderStatusPill(item.currentApplication?.status, statusLabels) : null}
                        </div>
                        <p className="mt-1 text-xs leading-6 text-muted-foreground line-clamp-2">{item.description || t("verificationCenter.noDescription")}</p>
                        {!isApprovedType ? (
                          <p className="mt-2 text-xs font-medium text-foreground">
                            {item.pointsCost > 0
                              ? t("verificationCenter.applicationCost", { amount: formatCompactPointValue(item.pointsCost), pointName })
                              : t("verificationCenter.freeApplication")}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        <section className="min-w-0 space-y-6">
          {!selectedType ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">{t("verificationCenter.noTypes")}</div>
          ) : (
            <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl text-2xl" style={{ backgroundColor: `${selectedType.color}18`, color: selectedType.color }}>
                  <LevelIcon icon={selectedType.iconText} color={selectedType.color} className="h-7 w-7 text-[28px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                </div>
                <div className="min-w-0">
                  <h2 className="break-words text-lg font-semibold [overflow-wrap:anywhere] sm:text-xl">{showCustomizationForm || showApprovedPendingState
                    ? t("verificationCenter.customizeType", { name: selectedType.name })
                    : t("verificationCenter.applyType", { name: selectedType.name })}</h2>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">{selectedType.description || t("verificationCenter.materialsDescription")}</p>
                  {!showCustomizationForm && !showApprovedPendingState ? (
                    <p className="mt-1 text-sm font-medium">
                      {selectedType.pointsCost > 0
                        ? t("verificationCenter.submitCost", { amount: formatCompactPointValue(selectedType.pointsCost), pointName })
                        : t("verificationCenter.noPointCost")}
                    </p>
                  ) : null}
                </div>
              </div>

              {currentApplication ? (
                <div className="mt-5 rounded-xl border border-border bg-secondary/20 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium">{t("verificationCenter.applicationStatus", { status: renderStatusLabel(currentApplication.status, statusLabels) })}</div>
                    <div className="text-xs text-muted-foreground">{t("verificationCenter.submittedAt", { date: formatDateTime(currentApplication.submittedAt) })}</div>
                  </div>
                  {currentApplication.formResponse && Object.keys(currentApplication.formResponse).length > 0 ? (
                    <div className="mt-3 grid gap-2 md:grid-cols-2">
                      {selectedType.formFields.map((field) => (
                        <div key={field.id} className="rounded-[18px] bg-background px-3 py-2.5">
                          <p className="text-xs text-muted-foreground">{field.label}</p>
                          <p className="mt-1 break-all text-foreground">{currentApplication.formResponse?.[field.id] || "-"}</p>
                        </div>
                      ))}
                    </div>
                  ) : currentApplication.content ? <p className="mt-3 text-muted-foreground whitespace-pre-wrap">{currentApplication.content}</p> : null}
                  {currentApplication.customIconText ? (
                    <div className="mt-3 rounded-[18px] bg-background px-3 py-2.5">
                      <p className="text-xs text-muted-foreground">{t("verificationCenter.customIcon")}</p>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-2xl" style={{ backgroundColor: `${selectedType.color}18`, color: selectedType.color }}>
                          <LevelIcon icon={currentApplication.customIconText} color={selectedType.color} className="h-5 w-5 text-[20px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                        </div>
                        <p className="break-all text-foreground">{describeIconSource(currentApplication.customIconText)}</p>
                      </div>
                    </div>
                  ) : null}
                  {currentApplication.customDescription ? (
                    <div className="mt-3 rounded-[18px] bg-background px-3 py-2.5">
                      <p className="text-xs text-muted-foreground">{t("verificationCenter.customDescription")}</p>
                      <p className="mt-1 text-foreground">{currentApplication.customDescription}</p>
                    </div>
                  ) : null}
                  {currentApplication.note ? <p className="mt-2 text-muted-foreground">{t("verificationCenter.reviewNote", { note: currentApplication.note })}</p> : null}
                  {currentApplication.rejectReason ? <p className="mt-2 text-rose-600 dark:text-rose-300">{t("verificationCenter.rejectionReason", { reason: currentApplication.rejectReason })}</p> : null}
                </div>
              ) : null}

              {showApprovedPendingState ? (
                <div className="mt-5 space-y-3">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-4 text-sm text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                    {t("verificationCenter.approvedPending")}
                  </div>
                  <div className="flex justify-stretch sm:justify-end">
                    <Button type="button" variant="outline" className="w-full rounded-full sm:w-auto" disabled={isUnbinding} onClick={() => void unbindVerification()}>
                      {isUnbinding ? t("verificationCenter.unbinding") : t("verificationCenter.unbind")}
                    </Button>
                  </div>
                </div>
              ) : showCustomizationForm ? (
                <div className="mt-5 space-y-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-4 text-sm text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                    {currentApplication?.status === "REJECTED"
                      ? t("verificationCenter.rejectedCustomization")
                      : t("verificationCenter.customizationReview")}
                  </div>

                  <label className="block min-w-0 space-y-2">
                    <IconPicker
                      label={t("verificationCenter.customIconOptional")}
                      value={customIconText}
                      onChange={setCustomIconText}
                      uploadFolder="icon"
                      placeholder={t("verificationCenter.customIconPlaceholder")}
                      description={t("verificationCenter.approvedIconDescription")}
                      popoverTitle={t("verificationCenter.setCustomIcon")}
                      textareaRows={3}
                      containerClassName="min-w-0"
                      triggerClassName="max-w-full overflow-hidden"
                    />
                  </label>

                  <label className="block min-w-0 space-y-2">
                    <span className="text-sm font-medium">{t("verificationCenter.optionalDescription")}</span>
                    <input
                      value={customDescription}
                      onChange={(event) => setCustomDescription(event.target.value)}
                      placeholder={t("verificationCenter.approvedDescriptionPlaceholder")}
                      className="h-11 w-full min-w-0 max-w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden transition-colors focus:border-foreground/30"
                    />
                    <p className="text-xs leading-6 text-muted-foreground">{t("verificationCenter.descriptionOptionalHint")}</p>
                  </label>

                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-6 text-muted-foreground">{t("verificationCenter.customizationOnly")}</p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      <Button type="button" variant="outline" className="w-full rounded-full sm:w-auto" disabled={isUnbinding} onClick={() => void unbindVerification()}>
                        {isUnbinding ? t("verificationCenter.unbinding") : t("verificationCenter.unbind")}
                      </Button>
                      <Button type="button" disabled={isPending} onClick={submit} className="w-full rounded-full px-5 sm:w-auto">
                        {isPending
                          ? t("verificationCenter.submitting")
                          : currentApplication?.status === "REJECTED"
                            ? t("verificationCenter.resubmitCustomization")
                            : t("verificationCenter.submitCustomization")}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  {showDynamicFields ? (
                    <div className="grid gap-4">
                      {selectedType.formFields.map((field) => (
                        <label key={field.id} className="block min-w-0 space-y-2">
                          <span className="text-sm font-medium">{field.label}{field.required ? " *" : ""}</span>
                          {field.type === "textarea" ? (
                            <textarea
                              value={formValues[field.id] ?? ""}
                              onChange={(event) => updateFieldValue(field.id, event.target.value)}
                              rows={5}
                              placeholder={field.placeholder}
                              className="min-h-[120px] w-full min-w-0 max-w-full rounded-xl border border-border bg-background px-4 py-3 text-sm leading-7 outline-hidden transition-colors focus:border-foreground/30"
                            />
                          ) : (
                            <input
                              type={field.type === "number" ? "number" : field.type === "url" ? "url" : "text"}
                              value={formValues[field.id] ?? ""}
                              onChange={(event) => updateFieldValue(field.id, event.target.value)}
                              placeholder={field.placeholder}
                              className="h-11 w-full min-w-0 max-w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden transition-colors focus:border-foreground/30"
                            />
                          )}
                          {field.helpText ? <p className="text-xs leading-6 text-muted-foreground">{field.helpText}</p> : null}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <label className="block min-w-0 space-y-2">
                      <span className="text-sm font-medium">{t("verificationCenter.applicationDescription")}</span>
                      <textarea
                        value={content}
                        onChange={(event) => setContent(event.target.value)}
                        rows={8}
                        placeholder={t("verificationCenter.applicationPlaceholder", { name: selectedType.name })}
                        className="min-h-[180px] w-full min-w-0 max-w-full rounded-xl border border-border bg-background px-4 py-3 text-sm leading-7 outline-hidden transition-colors focus:border-foreground/30"
                      />
                    </label>
                  )}

                  <label className="block min-w-0 space-y-2">
                    <IconPicker
                      label={t("verificationCenter.customIconOptional")}
                      value={customIconText}
                      onChange={setCustomIconText}
                      uploadFolder="icon"
                      placeholder={t("verificationCenter.customIconPlaceholder")}
                      description={t("verificationCenter.iconDescription")}
                      popoverTitle={t("verificationCenter.setCustomIcon")}
                      textareaRows={3}
                      containerClassName="min-w-0"
                      triggerClassName="max-w-full overflow-hidden"
                    />
                  </label>

                  <label className="block min-w-0 space-y-2">
                    <span className="text-sm font-medium">{t("verificationCenter.optionalDescription")}</span>
                    <input
                      value={customDescription}
                      onChange={(event) => setCustomDescription(event.target.value)}
                      placeholder={t("verificationCenter.approvedDescriptionPlaceholderLong")}
                      className="h-11 w-full min-w-0 max-w-full rounded-[18px] border border-border bg-background px-4 text-sm outline-hidden transition-colors focus:border-foreground/30"
                    />
                    <p className="text-xs leading-6 text-muted-foreground">{t("verificationCenter.descriptionDisplayHint")}</p>
                  </label>

                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-6 text-muted-foreground">
                      {selectedType.pointsCost > 0
                        ? t("verificationCenter.identityMaterialsWithCost", {
                            amount: formatCompactPointValue(selectedType.pointsCost),
                            pointName,
                          })
                        : t("verificationCenter.identityMaterials")}
                    </p>
                    <Button type="button" disabled={isPending || currentApplication?.status === "PENDING"} onClick={submit} className="w-full rounded-full px-5 sm:w-auto">
                      {isPending
                        ? t("verificationCenter.submitting")
                        : currentApplication?.status === "PENDING"
                          ? t("verificationCenter.pending")
                          : currentApplication?.status === "REJECTED"
                            ? t("verificationCenter.resubmitApplication")
                            : t("verificationCenter.submitApplication")}
                    </Button>
                  </div>
                </div>
              )}

              {feedback ? <div className="mt-4 rounded-[18px] border border-border bg-background px-4 py-3 text-sm text-muted-foreground">{feedback}</div> : null}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function renderStatusLabel(status: VerificationApplicationStatus | null | undefined, labels: VerificationStatusLabels) {
  switch (status) {
    case "PENDING":
      return labels.pending
    case "APPROVED":
      return labels.approved
    case "REJECTED":
      return labels.rejected
    case "CANCELLED":
      return labels.cancelled
    default:
      return labels.notApplied
  }
}

function renderStatusPill(status: VerificationApplicationStatus | null | undefined, labels: VerificationStatusLabels) {
  if (!status) {
    return null
  }

  if (status === "PENDING") {
    return <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-700"><Clock3 className="h-3 w-3" />{labels.pending}</span>
  }

  if (status === "APPROVED") {
    return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-700"><CheckCircle2 className="h-3 w-3" />{labels.approved}</span>
  }

  if (status === "REJECTED") {
    return <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] text-rose-700"><XCircle className="h-3 w-3" />{labels.rejected}</span>
  }

  return <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600"><ShieldCheck className="h-3 w-3" />{labels.cancelled}</span>
}
