"use client"

import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { Camera, LoaderCircle, Mail, PencilLine, Smartphone, UserRound } from "lucide-react"

import { PasswordChangeForm } from "@/components/profile/password-change-form"
import { Modal } from "@/components/ui/modal"
import { UserAvatar } from "@/components/user/user-avatar"
import { Button } from "@/components/ui/rbutton"
import { useCurrentUser } from "@/components/current-user-provider"
import { toast } from "@/components/ui/toast"
import type { AddonEditorProps } from "@/components/addon-editor"
import type { AvatarCropModalProps } from "@/components/profile/avatar-crop-modal"
import type { MarkdownEmojiItem } from "@/lib/markdown-emoji"
import type { UserProfileVisibility } from "@/lib/user-profile-settings"
import { markContentMutated, markContentMutationRefreshHandled } from "@/lib/content-mutation-marker.client"
import { useTranslations } from "next-intl"

type MemberTranslator = ReturnType<typeof useTranslations<"member">>

function ProfileIntroductionEditorLoading() {
  const t = useTranslations("member")
  return (
    <div className="flex min-h-[320px] items-center justify-center rounded-xl border border-dashed border-border bg-background/60 text-sm text-muted-foreground">
      {t("profile.loadingEditor")}
    </div>
  )
}

const AvatarCropModal = dynamic<AvatarCropModalProps>(
  () => import("@/components/profile/avatar-crop-modal").then((module) => module.AvatarCropModal),
  {
    ssr: false,
    loading: () => null,
  },
)

const ProfileIntroductionEditor = dynamic<AddonEditorProps>(
  () => import("@/components/addon-editor").then((module) => module.AddonEditor),
  {
    ssr: false,
    loading: () => <ProfileIntroductionEditorLoading />,
  },
)

interface ProfileEditFormProps {
  username: string
  initialNickname: string
  initialBio: string
  initialIntroduction: string
  initialGender?: string | null
  initialAvatarPath?: string | null
  initialEmail?: string | null
  initialEmailVerified: boolean
  initialPhone?: string | null
  initialPhoneVerified: boolean
  passwordChangeRequireEmailVerification?: boolean
  emailDeliveryEnabled?: boolean
  initialActivityVisibility: UserProfileVisibility
  initialIntroductionVisibility: UserProfileVisibility
  nicknameChangePointCost: number
  nicknameChangePriceDescription?: string
  introductionChangePointCost: number
  introductionChangePriceDescription?: string
  avatarChangePointCost: number
  avatarChangePriceDescription?: string
  pointName: string
  avatarMaxFileSizeMb: number
  markdownEmojiMap?: MarkdownEmojiItem[]
  markdownImageUploadEnabled?: boolean
  profileIntroductionEnabled?: boolean
  initialSection?: ProfileSectionKey
  availableSections?: ProfileSectionKey[]
}

type ProfileSectionKey = "basic" | "avatar" | "email" | "phone" | "password" | "privacy"

function getActivityVisibilityDescription(visibility: UserProfileVisibility, t: MemberTranslator) {
  if (visibility === "PUBLIC") {
    return t("profile.activityPublic")
  }

  if (visibility === "MEMBERS") {
    return t("profile.activityMembers")
  }

  return t("profile.activityPrivate")
}

function getIntroductionVisibilityDescription(visibility: UserProfileVisibility, t: MemberTranslator) {
  if (visibility === "PUBLIC") {
    return t("profile.introductionPublic")
  }

  if (visibility === "MEMBERS") {
    return t("profile.introductionMembers")
  }

  return t("profile.introductionPrivate")
}

function revokeObjectUrl(url: string) {
  if (url.startsWith("blob:")) {
    URL.revokeObjectURL(url)
  }
}

export function ProfileEditForm({
  username,
  initialNickname,
  initialBio,
  initialIntroduction,
  initialGender,
  initialAvatarPath,
  initialEmail,
  initialEmailVerified,
  initialPhone,
  initialPhoneVerified,
  passwordChangeRequireEmailVerification = false,
  emailDeliveryEnabled = false,
  initialActivityVisibility,
  initialIntroductionVisibility,
  nicknameChangePointCost,
  nicknameChangePriceDescription,
  introductionChangePointCost,
  introductionChangePriceDescription,
  avatarChangePointCost,
  avatarChangePriceDescription,
  pointName,
  avatarMaxFileSizeMb,
  markdownEmojiMap,
  markdownImageUploadEnabled,
  profileIntroductionEnabled = true,
  initialSection = "basic",
  availableSections = ["basic", "avatar", "email", "password", "privacy"],
}: ProfileEditFormProps) {
  const t = useTranslations("member")
  const router = useRouter()
  const { refresh: refreshCurrentUser } = useCurrentUser()
  const normalizedAvatarMaxFileSizeMb = Number.isFinite(avatarMaxFileSizeMb) && avatarMaxFileSizeMb > 0 ? avatarMaxFileSizeMb : 2
  const normalizedSections = useMemo<ProfileSectionKey[]>(
    () => (availableSections.length > 0 ? availableSections : ["basic"]),
    [availableSections],
  )
  const [requestedActiveSection, setRequestedActiveSection] = useState<ProfileSectionKey>(
    normalizedSections.includes(initialSection) ? initialSection : normalizedSections[0],
  )
  const activeSection = normalizedSections.includes(requestedActiveSection)
    ? requestedActiveSection
    : normalizedSections.includes(initialSection) ? initialSection : normalizedSections[0]
  const [nickname, setNickname] = useState(initialNickname)
  const [bio, setBio] = useState(initialBio)
  const [introduction, setIntroduction] = useState(initialIntroduction)
  const [gender, setGender] = useState(initialGender || "unknown")
  const [savedAvatarPath, setSavedAvatarPath] = useState(initialAvatarPath ?? "")
  const [pendingAvatarPath, setPendingAvatarPath] = useState(initialAvatarPath ?? "")
  const [previewUrl, setPreviewUrl] = useState(initialAvatarPath ?? "")
  const [cropSourceUrl, setCropSourceUrl] = useState("")
  const [cropSourceName, setCropSourceName] = useState("")
  const [cropSourceType, setCropSourceType] = useState("")
  const [cropSourceFile, setCropSourceFile] = useState<File | null>(null)
  const [email, setEmail] = useState(initialEmail ?? "")
  const [emailCode, setEmailCode] = useState("")
  const [emailVerified, setEmailVerified] = useState(initialEmailVerified)
  const [phone, setPhone] = useState(initialPhone ?? "")
  const [phoneCode, setPhoneCode] = useState("")
  const [phoneVerified, setPhoneVerified] = useState(initialPhoneVerified)
  const [activityVisibility, setActivityVisibility] = useState(initialActivityVisibility)
  const [introductionVisibility, setIntroductionVisibility] = useState(initialIntroductionVisibility)
  const [profileLoading, setProfileLoading] = useState(false)
  const [avatarSaving, setAvatarSaving] = useState(false)
  const [emailSaving, setEmailSaving] = useState(false)
  const [phoneSaving, setPhoneSaving] = useState(false)
  const [privacySavingKey, setPrivacySavingKey] = useState<"activity" | "introduction" | null>(null)
  const [uploading, setUploading] = useState(false)
  const [sendingCode, setSendingCode] = useState(false)
  const [sendingPhoneCode, setSendingPhoneCode] = useState(false)
  const [showNicknameModal, setShowNicknameModal] = useState(false)
  const [showIntroductionModal, setShowIntroductionModal] = useState(false)
  const [pendingNickname, setPendingNickname] = useState(initialNickname)
  const [pendingIntroduction, setPendingIntroduction] = useState(initialIntroduction)
  const [nicknameLoading, setNicknameLoading] = useState(false)
  const [introductionLoading, setIntroductionLoading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const previewBlobUrlRef = useRef("")
  const cropSourceBlobUrlRef = useRef("")

  const nicknameChanged = useMemo(() => nickname.trim() !== initialNickname.trim(), [initialNickname, nickname])
  const introductionChanged = useMemo(() => introduction.trim() !== initialIntroduction.trim(), [initialIntroduction, introduction])
  const normalizedSavedAvatarPath = savedAvatarPath.trim()
  const normalizedPendingAvatarPath = pendingAvatarPath.trim()
  const hasSavedAvatar = normalizedSavedAvatarPath.length > 0
  const nicknameHint = nicknameChangePointCost > 0
    ? nicknameChanged
      ? t("profile.nicknameHintCost", { cost: nicknameChangePointCost, pointName, description: nicknameChangePriceDescription ? `${nicknameChangePriceDescription}. ` : "" })
      : t("profile.nicknameHintPaid", { cost: nicknameChangePointCost, pointName, description: nicknameChangePriceDescription ? `${nicknameChangePriceDescription}. ` : "" })
    : t("profile.nicknameHintFree", { description: nicknameChangePriceDescription ? `${nicknameChangePriceDescription}, ` : "" })
  const introductionHint = introductionChangePointCost > 0
    ? introductionChanged
      ? t("profile.introductionHintCost", { cost: introductionChangePointCost, pointName, description: introductionChangePriceDescription ? `${introductionChangePriceDescription}. ` : "" })
      : t("profile.introductionHintPaid", { cost: introductionChangePointCost, pointName, description: introductionChangePriceDescription ? `${introductionChangePriceDescription}. ` : "" })
    : t("profile.introductionHintFree", { description: introductionChangePriceDescription ? `${introductionChangePriceDescription}, ` : "" })
  const avatarHint = avatarChangePointCost > 0
    ? !hasSavedAvatar
      ? t("profile.avatarHintFirstFree", { description: avatarChangePriceDescription ? `${avatarChangePriceDescription}. ` : "" })
      : t("profile.avatarHintPaid", { cost: avatarChangePointCost, pointName, description: avatarChangePriceDescription ? `${avatarChangePriceDescription}. ` : "" })
    : t("profile.avatarHintAllFree", { description: avatarChangePriceDescription ? `${avatarChangePriceDescription}, ` : "" })
  const avatarRules = [
    avatarChangePointCost > 0
      ? t("profile.avatarUploadRulePaid", { pointName, cost: avatarChangePointCost })
      : t("profile.avatarUploadRuleFree", { pointName }),
    t("profile.avatarRuleIllegal"),
    t("profile.policyAvatar"),
  ]



  useEffect(() => {
    return () => {
      if (previewBlobUrlRef.current) {
        revokeObjectUrl(previewBlobUrlRef.current)
      }

      if (cropSourceBlobUrlRef.current) {
        revokeObjectUrl(cropSourceBlobUrlRef.current)
      }
    }
  }, [])

  function updatePreviewUrl(nextUrl: string) {
    setPreviewUrl((current) => {
      if (current !== nextUrl) {
        revokeObjectUrl(current)
      }

      previewBlobUrlRef.current = nextUrl.startsWith("blob:") ? nextUrl : ""
      return nextUrl
    })
  }

  function updateCropSource(nextUrl: string, name = "", type = "") {
    setCropSourceUrl((current) => {
      if (current !== nextUrl) {
        revokeObjectUrl(current)
      }

      cropSourceBlobUrlRef.current = nextUrl.startsWith("blob:") ? nextUrl : ""
      return nextUrl
    })
    setCropSourceName(name)
    setCropSourceType(type)
  }

  function clearCropSource() {
    updateCropSource("")
    setCropSourceFile(null)
  }

  function refreshAfterProfileMutation() {
    const marker = markContentMutated()
    markContentMutationRefreshHandled(window.location.pathname, marker)
    void refreshCurrentUser()
    router.refresh()
  }

  function showAvatarSaveSuccess(result: { data?: { avatarPointCost?: unknown } }, fallbackPointCost: number) {
    const responsePointCost = Number(result.data?.avatarPointCost)
    const consumedPointCost = Number.isFinite(responsePointCost)
      ? Math.max(0, responsePointCost)
      : Math.max(0, fallbackPointCost)

    toast.success(t("profile.avatarSavedCost", { cost: consumedPointCost, pointName }), t("profile.avatarSaved"))
  }

  async function saveAvatarFile(file: File) {
    const fallbackPreviewUrl = previewUrl || pendingAvatarPath || savedAvatarPath || initialAvatarPath || ""
    const nextPreviewUrl = URL.createObjectURL(file)

    updatePreviewUrl(nextPreviewUrl)
    setUploading(true)
    setAvatarSaving(true)

    const formData = new FormData()
    formData.append("file", file)
    formData.append("folder", "avatars")

    try {
      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("profile.avatarUploadFailed"))
      }

      const uploadedPath = result.data?.urlPath ?? ""
      if (!uploadedPath) {
        throw new Error(t("profile.avatarUploadNoUrl"))
      }

      const profileResult = await updateAvatarProfile(uploadedPath)
      const nextAvatarPath = profileResult.data?.avatarPath ?? uploadedPath
      setSavedAvatarPath(nextAvatarPath)
      setPendingAvatarPath(nextAvatarPath)
      updatePreviewUrl(nextAvatarPath)
      clearCropSource()
      showAvatarSaveSuccess(profileResult, hasSavedAvatar ? avatarChangePointCost : 0)
    } catch (error) {
      updatePreviewUrl(fallbackPreviewUrl)
      toast.error(error instanceof Error ? error.message : t("profile.avatarSaveFailed"), t("profile.avatarSaveFailed"))
      throw error
    } finally {
      setUploading(false)
      setAvatarSaving(false)
    }
  }

  async function updateProfile(payload: {
    nickname?: string
    bio?: string
    introduction?: string
    gender?: string
    avatarPath?: string
    email?: string
    emailCode?: string
    phone?: string
    phoneCode?: string
    activityVisibility?: UserProfileVisibility
    introductionVisibility?: UserProfileVisibility
  }) {
    const response = await fetch("/api/profile/update", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        nickname: payload.nickname ?? nickname,
        bio: payload.bio ?? bio,
        ...(profileIntroductionEnabled ? { introduction: payload.introduction ?? introduction } : {}),
        gender: payload.gender ?? gender,
        avatarPath: payload.avatarPath ?? savedAvatarPath,
        email: payload.email ?? email,
        emailCode: payload.emailCode ?? "",
        phone: payload.phone ?? phone,
        phoneCode: payload.phoneCode ?? "",
        activityVisibility: payload.activityVisibility ?? activityVisibility,
        ...(profileIntroductionEnabled ? { introductionVisibility: payload.introductionVisibility ?? introductionVisibility } : {}),
      }),
    })

    const result = await response.json()

    if (!response.ok) {
      throw new Error(result.message ?? t("profile.saveFailed"))
    }

    refreshAfterProfileMutation()

    return result
  }

  async function updateAvatarProfile(avatarPath: string) {
    const response = await fetch("/api/profile/update", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        updateScope: "avatar",
        avatarPath,
      }),
    })

    const result = await response.json()

    if (!response.ok) {
      throw new Error(result.message ?? t("profile.avatarSaveFailed"))
    }

    refreshAfterProfileMutation()

    return result
  }

  async function handleVisibilityChange(field: "activity" | "introduction", nextVisibility: UserProfileVisibility) {
    if (field === "introduction" && !profileIntroductionEnabled) {
      return
    }

    setPrivacySavingKey(field)

    try {
      const result = await updateProfile(field === "activity"
        ? { activityVisibility: nextVisibility }
        : { introductionVisibility: nextVisibility })
      setActivityVisibility(result.data?.activityVisibility ?? (field === "activity" ? nextVisibility : activityVisibility))
      setIntroductionVisibility(result.data?.introductionVisibility ?? (field === "introduction" ? nextVisibility : introductionVisibility))
      toast.success(result.message ?? t("profile.privacyUpdated"), t("profile.titlePrivacy"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.privacySaveFailed"), t("profile.titlePrivacy"))
    } finally {
      setPrivacySavingKey(null)
    }
  }

  async function handleNicknameSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!pendingNickname.trim()) {
      toast.warning(t("profile.nicknameRequired"), t("profile.editNicknameTitle"))
      return
    }

    setNicknameLoading(true)

    try {
      const result = await updateProfile({ nickname: pendingNickname })
      setNickname(result.data?.nickname ?? pendingNickname.trim())
      setPendingNickname(result.data?.nickname ?? pendingNickname.trim())
      setShowNicknameModal(false)
      toast.success(result.message ?? t("profile.nicknameUpdated"), t("profile.nicknameUpdatedTitle"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.changeFailed"), t("profile.nicknameFailed"))
    } finally {
      setNicknameLoading(false)
    }
  }

  async function handleBasicSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProfileLoading(true)

    try {
      const result = await updateProfile({ bio, gender })
      setBio(result.data?.bio ?? bio)
      setGender(result.data?.gender ?? gender)
      toast.success(result.message ?? t("profile.basicUpdated"), t("profile.saveSuccess"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.saveFailed"), t("profile.basicSaveFailed"))
    } finally {
      setProfileLoading(false)
    }
  }

  async function handleIntroductionSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profileIntroductionEnabled) {
      return
    }

    setIntroductionLoading(true)

    try {
      const result = await updateProfile({ introduction: pendingIntroduction })
      setIntroduction(result.data?.introduction ?? pendingIntroduction)
      setPendingIntroduction(result.data?.introduction ?? pendingIntroduction)
      setShowIntroductionModal(false)
      toast.success(result.message ?? t("profile.introductionUpdated"), t("profile.introductionUpdatedTitle"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.changeFailed"), t("profile.introductionSaveFailed"))
    } finally {
      setIntroductionLoading(false)
    }
  }

  async function handleAvatarUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    if (!file.type.startsWith("image/")) {
      toast.warning(t("profile.selectImage"), t("profile.avatarUploadTitle"))
      event.target.value = ""
      return
    }

    if (file.size > normalizedAvatarMaxFileSizeMb * 1024 * 1024) {
      toast.warning(t("profile.avatarSizeLimit", { size: normalizedAvatarMaxFileSizeMb }), t("profile.avatarUploadTitle"))
      event.target.value = ""
      return
    }

    setCropSourceFile(file)
    updateCropSource(URL.createObjectURL(file), file.name, file.type)
    event.target.value = ""
  }

  async function handleAvatarCropConfirm(croppedFile: File) {
    await saveAvatarFile(croppedFile)
  }

  async function handleAvatarOriginalUpload() {
    if (!cropSourceFile) {
      return
    }

    await saveAvatarFile(cropSourceFile)
  }

  async function handleAvatarReset() {
    setAvatarSaving(true)

    try {
      const result = await updateAvatarProfile("")
      const nextAvatarPath = result.data?.avatarPath ?? ""
      setSavedAvatarPath(nextAvatarPath)
      setPendingAvatarPath(nextAvatarPath)
      updatePreviewUrl(nextAvatarPath)
      showAvatarSaveSuccess(result, hasSavedAvatar ? avatarChangePointCost : 0)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.saveFailed"), t("profile.avatarSaveFailed"))
    } finally {
      setAvatarSaving(false)
    }
  }

  async function handleSendEmailCode() {
    if (!email) {
      toast.warning(t("profile.emailRequired"), t("profile.emailVerification"))
      return
    }

    setSendingCode(true)

    try {
      const response = await fetch("/api/auth/send-verification-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ channel: "EMAIL", target: email }),
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("profile.codeFailed"))
      }

      toast.success(result.message ?? t("profile.codeSent"), t("profile.emailVerification"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.codeFailed"), t("profile.emailVerification"))
    } finally {
      setSendingCode(false)
    }
  }

  async function handleEmailSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEmailSaving(true)

    try {
      const result = await updateProfile({ email, emailCode })
      if (result.data?.emailVerifiedAt) {
        setEmailVerified(true)
      }
      setEmailCode("")
      toast.success(result.message ?? t("profile.emailUpdated"), t("profile.emailSaveSuccess"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.saveFailed"), t("profile.emailSaveFailed"))
    } finally {
      setEmailSaving(false)
    }
  }

  async function handleSendPhoneCode() {
    if (!phone) {
      toast.warning(t("profile.phoneRequired"), t("profile.phoneVerification"))
      return
    }

    setSendingPhoneCode(true)

    try {
      const response = await fetch("/api/auth/send-verification-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ channel: "PHONE", target: phone }),
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message ?? t("profile.codeFailed"))
      }

      toast.success(result.message ?? t("profile.codeSent"), t("profile.phoneVerification"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.codeFailed"), t("profile.phoneVerification"))
    } finally {
      setSendingPhoneCode(false)
    }
  }

  async function handlePhoneSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPhoneSaving(true)

    try {
      const result = await updateProfile({ phone, phoneCode })
      if (result.data?.phoneVerifiedAt) {
        setPhoneVerified(true)
      }
      setPhoneCode("")
      toast.success(result.message ?? t("profile.phoneUpdated"), t("profile.phoneSaveSuccess"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.saveFailed"), t("profile.phoneSaveFailed"))
    } finally {
      setPhoneSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      {normalizedSections.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {normalizedSections.map((section) => (
            <SectionTab
              key={section}
              label={t(`profile.section${section === "basic" ? "Basic" : section === "avatar" ? "Avatar" : section === "email" ? "Email" : section === "phone" ? "Phone" : section === "password" ? "Password" : "Privacy"}`)}
              active={activeSection === section}
              onClick={() => setRequestedActiveSection(section)}
            />
          ))}
        </div>
      ) : null}

      {activeSection === "basic" ? (
        <form onSubmit={handleBasicSubmit} className="space-y-5">
          <div className="rounded-xl  bg-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">{t("profile.nickname")}</p>
                <p className="mt-2 text-lg font-semibold">{nickname}</p>
                <p className="mt-2 text-xs text-muted-foreground">{nicknameHint}</p>
              </div>
              <Button type="button" variant="outline" onClick={() => setShowNicknameModal(true)}>
                <PencilLine className="mr-2 h-4 w-4" />
                {t("profile.editNickname")}
              </Button>
            </div>
          </div>

          <div className="rounded-xl bg-card p-5 space-y-4">
            <div>
              <p className="text-sm font-medium">{t("profile.accountName")}</p>
              <p className="mt-2 rounded-full bg-secondary px-4 py-3 text-sm text-muted-foreground">{username}</p>
              <p className="mt-2 text-xs text-muted-foreground">{t("profile.usernameHint")}</p>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("profile.gender")}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {[{ value: "unknown", label: t("profile.genderSecret") }, { value: "male", label: t("profile.genderMale") }, { value: "female", label: t("profile.genderFemale") }].map((option) => {
                  const active = gender === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setGender(option.value)}
                      className={active ? "rounded-xl border border-foreground bg-foreground px-4 py-3 text-sm font-medium text-background" : "rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground transition-colors hover:bg-accent/40"}
                    >
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("profile.bio")}</p>
              <textarea value={bio} onChange={(event) => setBio(event.target.value)} className="min-h-[180px] w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-hidden" placeholder={t("profile.bioPlaceholder")} />
              <p className="text-xs text-muted-foreground">{bio.length}/200</p>
            </div>

            {profileIntroductionEnabled ? (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{t("profile.introduction")}</p>
                    <p className="mt-2 text-xs text-muted-foreground">{introductionHint}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {introduction.trim() ? t("profile.introductionCurrent", { count: introduction.length }) : t("profile.introductionEmpty")}
                    </p>
                  </div>
                  <Button type="button" variant="outline" onClick={() => setShowIntroductionModal(true)}>
                    <PencilLine className="mr-2 h-4 w-4" />
                    {t("profile.editIntroduction")}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <Button disabled={profileLoading}>{profileLoading ? t("profile.saving") : t("profile.saveBasic")}</Button>
        </form>
      ) : null}

      {activeSection === "avatar" ? (
        <div className="space-y-5 rounded-xl  bg-card p-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-4">
              <div className="relative">
                <UserAvatar name={nickname || username} avatarPath={previewUrl || pendingAvatarPath || undefined} size="lg" />
                <div className="absolute -bottom-2 -right-2 rounded-full  bg-background p-2 shadow-xs">
                  {uploading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                </div>
              </div>
              <div>
                <p className="text-base font-semibold">{t("profile.currentAvatar")}</p>
                <p className="mt-2 text-sm text-muted-foreground">{t("profile.avatarHint")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{avatarHint}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t("profile.avatarSuggestion", { size: normalizedAvatarMaxFileSizeMb })}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" disabled={uploading} />
              <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                {uploading ? t("profile.upload") : t("profile.chooseAvatar")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleAvatarReset}
                disabled={uploading || avatarSaving || (!normalizedPendingAvatarPath && !normalizedSavedAvatarPath)}
              >
                {avatarSaving ? t("profile.saving") : t("profile.resetAvatar")}
              </Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <AvatarPreviewCard label={t("avatar.large")} size="lg" avatarPath={previewUrl || pendingAvatarPath || undefined} name={nickname || username} t={t} />
            <AvatarPreviewCard label={t("avatar.medium")} size="md" avatarPath={previewUrl || pendingAvatarPath || undefined} name={nickname || username} t={t} />
            <AvatarPreviewCard label={t("avatar.small")} size="sm" avatarPath={previewUrl || pendingAvatarPath || undefined} name={nickname || username} t={t} />
          </div>
          <div className="rounded-xl border border-dashed border-border bg-background/60 p-4">
            <p className="text-sm font-medium">{t("profile.avatarUploadHelp")}</p>
            <div className="mt-3 space-y-2 text-xs leading-6 text-muted-foreground">
              {avatarRules.map((rule, index) => (
                <p key={rule}>{index + 1}. {rule}</p>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {cropSourceUrl ? (
        <AvatarCropModal
          key={cropSourceUrl}
          open={Boolean(cropSourceUrl)}
          imageSrc={cropSourceUrl}
          imageName={cropSourceName}
          imageType={cropSourceType}
          previewName={nickname || username}
          onClose={clearCropSource}
          onConfirm={handleAvatarCropConfirm}
          onUploadOriginal={handleAvatarOriginalUpload}
        />
      ) : null}

      {activeSection === "email" ? (
        <form onSubmit={handleEmailSubmit} className="space-y-5 rounded-xl bg-card p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-foreground">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium">{t("profile.emailAddress")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("profile.emailLockedHint")}</p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">{t("profile.sectionEmail")}</p>
            <input value={email} onChange={(event) => setEmail(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" disabled={emailVerified} placeholder={t("profile.emailPlaceholder")} />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            {!emailVerified ? <Button type="button" variant="outline" onClick={handleSendEmailCode} disabled={sendingCode || !email}>{sendingCode ? t("profile.sending") : t("profile.sendEmailCode")}</Button> : null}
          </div>

          {!emailVerified ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("password.emailCode")}</p>
              <input value={emailCode} onChange={(event) => setEmailCode(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("profile.emailCodePlaceholder")} />
            </div>
          ) : null}

          <Button disabled={emailSaving}>{emailSaving ? t("profile.saving") : emailVerified ? t("profile.emailVerified") : t("profile.saveVerifyEmail")}</Button>
        </form>
      ) : null}

      {activeSection === "phone" ? (
        <form onSubmit={handlePhoneSubmit} className="space-y-5 rounded-xl bg-card p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-foreground">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium">{t("profile.phoneLabel")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("profile.phoneHint")}</p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">{t("profile.phoneLabel")}</p>
            <input value={phone} onChange={(event) => setPhone(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" disabled={phoneVerified} placeholder={t("profile.phonePlaceholder")} />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            {!phoneVerified ? <Button type="button" variant="outline" onClick={handleSendPhoneCode} disabled={sendingPhoneCode || !phone}>{sendingPhoneCode ? t("profile.sending") : t("profile.sendSmsCode")}</Button> : null}
          </div>

          {!phoneVerified ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("profile.smsCode")}</p>
              <input value={phoneCode} onChange={(event) => setPhoneCode(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("profile.emailCodePlaceholder")} />
            </div>
          ) : null}

          <Button disabled={phoneSaving}>{phoneSaving ? t("profile.saving") : phoneVerified ? t("profile.phoneVerified") : t("profile.saveVerifyPhone")}</Button>
        </form>
      ) : null}

      {activeSection === "password" ? (
        <div className="rounded-xl  bg-card p-5">
          <div className="mb-5 flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-secondary text-foreground">
              <UserRound className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium">{t("profile.passwordSection")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("profile.passwordHint")}</p>
            </div>
          </div>
          <PasswordChangeForm
            embedded
            requireEmailVerification={passwordChangeRequireEmailVerification}
            emailDeliveryEnabled={emailDeliveryEnabled}
            currentEmail={email}
            currentEmailVerified={emailVerified}
          />
        </div>
      ) : null}

      {activeSection === "privacy" ? (
        <div className="space-y-5 rounded-xl bg-card p-5">
          <div>
            <p className="text-sm font-medium">{t("profile.homePrivacy")}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {profileIntroductionEnabled ? t("profile.descriptionPrivacy") : t("profile.descriptionPrivacyNoIntroduction")}
            </p>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <PrivacyVisibilityCard
              title={t("profile.activityPrivacy")}
              description={t("profile.activityPrivacyHint")}
              value={activityVisibility}
              saving={privacySavingKey === "activity"}
              currentDescription={getActivityVisibilityDescription(activityVisibility, t)}
              onChange={(nextVisibility) => handleVisibilityChange("activity", nextVisibility)}
              t={t}
            />
            {profileIntroductionEnabled ? (
              <PrivacyVisibilityCard
                title={t("profile.introductionPrivacy")}
                description={t("profile.introductionPrivacyHint")}
                value={introductionVisibility}
                saving={privacySavingKey === "introduction"}
                currentDescription={getIntroductionVisibilityDescription(introductionVisibility, t)}
                onChange={(nextVisibility) => handleVisibilityChange("introduction", nextVisibility)}
                t={t}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      <Modal
        open={showNicknameModal}
        title={t("profile.editNicknameTitle")}
        hideHeaderCloseButtonOnMobile
        description={t("profile.editNicknameDescription")}
        onClose={() => {
          setPendingNickname(nickname)
          setShowNicknameModal(false)
        }}
        footer={
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => {
              setPendingNickname(nickname)
              setShowNicknameModal(false)
            }}>
              {t("avatar.cancel")}
            </Button>
            <Button type="submit" form="nickname-edit-form" disabled={nicknameLoading}>
              {nicknameLoading ? t("profile.saving") : t("profile.confirmChange")}
            </Button>
          </div>
        }
      >
        <form id="nickname-edit-form" onSubmit={handleNicknameSubmit} className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("profile.nickname")}</p>
            <input value={pendingNickname} onChange={(event) => setPendingNickname(event.target.value)} className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm outline-hidden" placeholder={t("profile.nicknamePlaceholder")} />
          </div>
          <p className="text-xs text-muted-foreground">{nicknameHint}</p>
        </form>
      </Modal>

      {profileIntroductionEnabled ? (
        <Modal
          open={showIntroductionModal}
          title={t("profile.editIntroductionTitle")}
          hideHeaderCloseButtonOnMobile
          description={t("profile.editIntroductionDescription")}
          onClose={() => {
            setPendingIntroduction(introduction)
            setShowIntroductionModal(false)
          }}
          footer={
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={() => {
                setPendingIntroduction(introduction)
                setShowIntroductionModal(false)
              }}>
                {t("avatar.cancel")}
              </Button>
              <Button type="submit" form="introduction-edit-form" disabled={introductionLoading}>
                {introductionLoading ? t("profile.saving") : t("profile.confirmChange")}
              </Button>
            </div>
          }
        >
          <form id="introduction-edit-form" onSubmit={handleIntroductionSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">{t("profile.introduction")}</p>
              <span className="text-xs text-muted-foreground">{pendingIntroduction.length}/20000</span>
            </div>
            {showIntroductionModal ? (
              <ProfileIntroductionEditor
                context="profile"
                value={pendingIntroduction}
                onChange={setPendingIntroduction}
                minHeight={320}
                uploadFolder="profiles"
                markdownEmojiMap={markdownEmojiMap}
                markdownImageUploadEnabled={markdownImageUploadEnabled}
                renderFullscreenInDialogPortal
                placeholder={t("profile.introductionPlaceholder")}
              />
            ) : null}
            <p className="text-xs text-muted-foreground">{introductionHint}</p>
          </form>
        </Modal>
      ) : null}
    </div>
  )
}

function PrivacyVisibilityCard({
  title,
  description,
  value,
  saving,
  currentDescription,
  onChange,
  t,
}: {
  title: string
  description: string
  value: UserProfileVisibility
  saving: boolean
  currentDescription: string
  onChange: (nextVisibility: UserProfileVisibility) => void
  t: MemberTranslator
}) {
  const visibilityLabelMap = {
    PUBLIC: t("profile.public"),
    MEMBERS: t("profile.members"),
    PRIVATE: t("profile.private"),
  }
  const visibilityOptions = [
    { value: "PUBLIC", label: t("profile.public") },
    { value: "MEMBERS", label: t("profile.members") },
    { value: "PRIVATE", label: t("profile.private") },
  ] as Array<{ value: UserProfileVisibility; label: string }>
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>

      <div className="mt-4 rounded-[18px] border border-border/70 bg-card px-4 py-3">
        <p className="text-sm font-medium">{t("profile.currentValue", { value: visibilityLabelMap[value] })}</p>
        <p className="mt-1 text-xs text-muted-foreground">{currentDescription}</p>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {visibilityOptions.map((option) => {
          const active = option.value === value

          return (
            <Button
              key={option.value}
              type="button"
              variant={active ? "default" : "outline"}
              disabled={saving || active}
              onClick={() => onChange(option.value)}
              className="justify-center"
            >
              {saving && active ? t("profile.saving") : option.label}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

function AvatarPreviewCard({
  label,
  size,
  avatarPath,
  name,
  t,
}: {
  label: string
  size: "lg" | "md" | "sm"
  avatarPath?: string
  name: string
  t: MemberTranslator
}) {
  return (
    <div className="rounded-xl border border-border bg-background/70 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{label}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("profile.previewEffect", { size: size === "lg" ? "64" : size === "md" ? "44" : "36" })}</p>
        </div>
        <UserAvatar name={name} avatarPath={avatarPath} size={size} />
      </div>
    </div>
  )
}

function SectionTab({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={active ? "rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background" : "rounded-full bg-secondary px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"}
    >
      {label}
    </button>
  )
}
