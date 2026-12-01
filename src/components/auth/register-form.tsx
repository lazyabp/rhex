"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  UserRound,
  Users,
} from "lucide-react"

import { VerificationChannel } from "@/lib/shared/verification-channel"
import { useEffect, useMemo, useState } from "react"

import { useRouter, useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { AuthField, AuthFormSection, AuthInlineMessage } from "@/components/auth/auth-form-primitives"
import { BuiltinCaptchaField } from "@/components/auth/builtin-captcha-field"
import { ExternalAuthEntry } from "@/components/auth/external-auth-entry"
import { PowCaptchaField } from "@/components/auth/pow-captcha-field"
import { SmsCaptchaDialog, type SmsCaptchaPayload } from "@/components/auth/sms-captcha-dialog"
import { TurnstileCaptchaField } from "@/components/auth/turnstile-captcha-field"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { collectAddonAuthFieldsFromFormData } from "@/lib/addon-auth-fields"
import type { AddonExternalAuthEntry } from "@/lib/addon-external-auth-providers"
import { buildLoginHrefWithRedirect, normalizeAuthRedirectTarget } from "@/lib/auth-redirect"
import { isEmailInWhitelist } from "@/lib/email"
import { validatePasswordPolicy } from "@/lib/password-policy"
import type { SiteSettingsData } from "@/lib/site-settings"
import { SMS_CODE_COOLDOWN_SECONDS } from "@/lib/sms-verification"
import { findUsernameSensitiveWord } from "@/lib/username-sensitive-words"

type AuthTranslator = ReturnType<typeof useTranslations<"auth">>

function getUsernameValidationMessage(value: string, settings: SiteSettingsData, t: AuthTranslator) {
  const username = value.trim()

  if (!username) {
    return ""
  }

  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return t("register.usernameInvalid")
  }

  const matchedWord = findUsernameSensitiveWord(username, settings)
  return matchedWord ? t("register.usernameSensitive", { word: matchedWord }) : ""
}

function getNicknameValidationMessage(value: string, settings: SiteSettingsData, t: AuthTranslator) {
  if (!settings.registerNicknameEnabled) {
    return ""
  }

  const nickname = value.trim()
  if (!nickname) {
    return ""
  }

  if (/\s/.test(value)) {
    return t("register.nicknameWhitespace")
  }

  if (nickname.length < settings.registerNicknameMinLength) {
    return t("register.nicknameTooShort", { count: settings.registerNicknameMinLength })
  }

  if (nickname.length > settings.registerNicknameMaxLength) {
    return t("register.nicknameTooLong", { count: settings.registerNicknameMaxLength })
  }

  const matchedWord = findUsernameSensitiveWord(nickname, settings)
  return matchedWord ? t("register.nicknameSensitive", { word: matchedWord }) : ""
}

function withRegisterSuccessToast(target: string) {
  const url = new URL(target, window.location.origin)
  url.searchParams.set("rhexToast", "register-success")
  return `${url.pathname}${url.search}${url.hash}`
}

interface RegisterFormProps {
  settings: SiteSettingsData
  addonBeforeFields?: ReactNode
  addonCaptcha?: ReactNode
  addonAfterFields?: ReactNode
  addonExternalAuthEntries?: AddonExternalAuthEntry[]
}

export function RegisterForm({
  settings,
  addonBeforeFields,
  addonCaptcha,
  addonAfterFields,
  addonExternalAuthEntries = [],
}: RegisterFormProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const t = useTranslations("auth")
  const initialInviterUsername = searchParams.get("invite") ?? searchParams.get("inviter") ?? ""
  const initialInviteCode = (searchParams.get("code") ?? "").toUpperCase()
  const redirectTarget = normalizeAuthRedirectTarget(searchParams.get("redirect"), "/")
  const [username, setUsername] = useState("")
  const [nickname, setNickname] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [emailCode, setEmailCode] = useState("")
  const [phoneCode, setPhoneCode] = useState("")
  const [gender, setGender] = useState("unknown")
  const [inviterUsername, setInviterUsername] = useState(initialInviterUsername)
  const [inviteCode, setInviteCode] = useState(initialInviteCode)
  const [captchaToken, setCaptchaToken] = useState("")
  const [builtinCaptchaCode, setBuiltinCaptchaCode] = useState("")
  const [powNonce, setPowNonce] = useState("")
  const [loading, setLoading] = useState(false)
  const [emailMessage, setEmailMessage] = useState("")

  const [phoneMessage, setPhoneMessage] = useState("")
  const [emailSending, setEmailSending] = useState(false)
  const [phoneSending, setPhoneSending] = useState(false)
  const [phoneCodeCountdown, setPhoneCodeCountdown] = useState(0)
  const [smsCaptchaOpen, setSmsCaptchaOpen] = useState(false)

  const captchaMode = settings.registerCaptchaMode
  const useTurnstile = captchaMode === "TURNSTILE" && Boolean(settings.turnstileSiteKey)
  const useBuiltinCaptcha = captchaMode === "BUILTIN"
  const usePowCaptcha = captchaMode === "POW"
  const inviteCodeHelpUrl = typeof settings.registerInviteCodeHelpUrl === "string"
    ? settings.registerInviteCodeHelpUrl.trim()
    : ""
  const inviteCodeHelpTitle = typeof settings.registerInviteCodeHelpTitle === "string"
    ? settings.registerInviteCodeHelpTitle.trim() || t("register.defaultInviteHelp")
    : t("register.defaultInviteHelp")
  const showInviteCodeHelpLink = settings.registerInviteCodeEnabled && settings.registerInviteCodeHelpEnabled && inviteCodeHelpUrl.length > 0
  const inviteCodeHelpIsExternal = /^https?:\/\//i.test(inviteCodeHelpUrl)
  const emailFieldDescription = useMemo(() => {
    const messages: string[] = []

    if (settings.registerEmailVerification) {
      messages.push(t("register.emailVerificationRequired"))
    }

    if (settings.registerEmailWhitelistEnabled && settings.registerEmailWhitelistDomains.length > 0) {
      messages.push(t("register.emailSuffixAllowlist", { domains: settings.registerEmailWhitelistDomains.join(", ") }))
    }

    return messages.join("；")
  }, [
    settings.registerEmailVerification,
    settings.registerEmailWhitelistDomains,
    settings.registerEmailWhitelistEnabled,
    t,
  ])

  const hiddenInviterBound = useMemo(() => !settings.registerInviterEnabled && !!inviterUsername, [settings.registerInviterEnabled, inviterUsername])
  const hiddenInviteCodeBound = useMemo(() => !settings.registerInviteCodeEnabled && !!inviteCode, [settings.registerInviteCodeEnabled, inviteCode])
  const hasAlternativeAuth = settings.authGithubEnabled || settings.authGoogleEnabled || settings.authPasskeyEnabled || addonExternalAuthEntries.length > 0
  const hasSecurityStep = useTurnstile || useBuiltinCaptcha || usePowCaptcha || Boolean(addonCaptcha)
  const usernameValidationMessage = getUsernameValidationMessage(username, settings, t)
  const usernameInvalid = Boolean(usernameValidationMessage)
  const nicknameValidationMessage = getNicknameValidationMessage(nickname, settings, t)
  const nicknameInvalid = Boolean(nicknameValidationMessage)
  const passwordMismatch = confirmPassword.length > 0 && password !== confirmPassword
  const passwordPolicyResult = password
    ? validatePasswordPolicy(password, { minLength: settings.registerPasswordMinLength, strength: settings.registerPasswordStrength })
    : { success: true, message: "" }
  const passwordPolicyInvalid = password.length > 0 && !passwordPolicyResult.success

  function emailPassesWhitelist(value: string) {
    return !settings.registerEmailWhitelistEnabled
      || !value
      || isEmailInWhitelist(value, settings.registerEmailWhitelistDomains)
  }

  useEffect(() => {
    if (phoneCodeCountdown <= 0) {
      return
    }

    const timer = window.setInterval(() => {
      setPhoneCodeCountdown((current) => Math.max(0, current - 1))
    }, 1000)

    return () => window.clearInterval(timer)
  }, [phoneCodeCountdown])

  async function sendCode(channel: VerificationChannel, captchaPayload: SmsCaptchaPayload = {}) {
    const target = channel === VerificationChannel.EMAIL ? email : phone
    const setSending = channel === VerificationChannel.EMAIL ? setEmailSending : setPhoneSending
    const setFieldMessage = channel === VerificationChannel.EMAIL ? setEmailMessage : setPhoneMessage

    setSending(true)
    setFieldMessage("")

    if (channel === VerificationChannel.EMAIL && target && !emailPassesWhitelist(target)) {
      setFieldMessage(t("register.whitelistFailure"))
      setSending(false)
      return
    }

    try {
      const response = await fetch("/api/auth/send-verification-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ channel, target, ...captchaPayload }),
      })

      const result = await response.json()
      setFieldMessage(result.message ?? (response.ok ? t("register.sent") : t("register.sendFailed")))

      if (channel === VerificationChannel.PHONE) {
        setSmsCaptchaOpen(false)
      }

      if (response.ok && channel === VerificationChannel.PHONE) {
        setPhoneCodeCountdown(Number(result.data?.cooldownSeconds ?? SMS_CODE_COOLDOWN_SECONDS))
      }
    } catch {
      if (channel === VerificationChannel.PHONE) {
        setSmsCaptchaOpen(false)
      }

      setFieldMessage(t("register.sendFailed"))
    } finally {
      setSending(false)
    }
  }

  function handleSendPhoneCode() {
    if (phoneCodeCountdown > 0 || phoneSending) {
      return
    }

    if (settings.smsCaptchaMode === "OFF") {
      void sendCode(VerificationChannel.PHONE)
      return
    }

    setSmsCaptchaOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    const addonFields = collectAddonAuthFieldsFromFormData(
      new FormData(event.currentTarget),
    )

    if (usernameInvalid) {
      toast.warning(usernameValidationMessage, t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (nicknameInvalid) {
      toast.warning(nicknameValidationMessage, t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (passwordPolicyInvalid) {
      toast.warning(
        passwordPolicyResult.success
          ? ""
          : passwordPolicyResult.message.includes("长度")
            ? t("register.passwordLength", { min: settings.registerPasswordMinLength, max: 64 })
            : settings.registerPasswordStrength === "HIGH"
              ? t("register.passwordHigh")
              : t("register.passwordMedium"),
        t("register.validationTitle"),
      )
      setLoading(false)
      return
    }

    if (passwordMismatch) {
      toast.warning(t("register.passwordMismatch"), t("register.validationTitle"))
      setLoading(false)
      return
    }

    if ((useTurnstile || useBuiltinCaptcha || usePowCaptcha) && !captchaToken) {
      toast.warning(t("register.captchaRequired"), t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (useBuiltinCaptcha && !builtinCaptchaCode.trim()) {
      toast.warning(t("register.builtinCaptchaRequired"), t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (usePowCaptcha && !powNonce) {
      toast.warning(t("register.powRequired"), t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (settings.registerEmailEnabled && settings.registerEmailVerification && !emailCode) {
      toast.warning(t("register.emailCodeRequired"), t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (settings.registerEmailEnabled && email && !emailPassesWhitelist(email)) {
      toast.warning(t("register.emailWhitelist"), t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (settings.registerPhoneEnabled && settings.registerPhoneVerification && !phoneCode) {
      toast.warning(t("register.phoneCodeRequired"), t("register.validationTitle"))
      setLoading(false)
      return
    }

    if (settings.registrationRequireInviteCode && !inviteCode) {
      toast.warning(t("register.inviteCodeRequired"), t("register.validationTitle"))
      setLoading(false)
      return
    }


    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username,
        nickname,
        password,
        inviterUsername,
        inviteCode,
        email,
        emailCode,
        phone,
        phoneCode,
        gender,
        captchaToken,
        builtinCaptchaCode,
        powNonce,
        addonFields,
      }),
    })

    const result = await response.json()

    if (!response.ok) {
      const errorMessage = result.message ?? t("register.registerFallback")
      toast.error(errorMessage, t("register.registerFailureTitle"))
      setLoading(false)
      return
    }

    const autoLogin = Boolean(result.data?.autoLogin)

    if (autoLogin) {
      window.location.replace(withRegisterSuccessToast(redirectTarget))
      return
    }

    router.replace(withRegisterSuccessToast(buildLoginHrefWithRedirect(redirectTarget)))
    router.refresh()
    setLoading(false)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {addonBeforeFields ? (
        <AuthFormSection>{addonBeforeFields}</AuthFormSection>
      ) : null}

      <AuthFormSection>
        <AuthField htmlFor="register-username" label={t("register.usernameLabel")} required>
          <InputGroup className="h-11 rounded-2xl bg-background/80" data-invalid={usernameInvalid || undefined}>
            <InputGroupAddon>
              <UserRound />
            </InputGroupAddon>
            <InputGroupInput
              id="register-username"
              name="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={t("register.usernamePlaceholder")}
              autoComplete="username"
              minLength={3}
              maxLength={20}
              pattern="[a-zA-Z0-9_]{3,20}"
              aria-invalid={usernameInvalid || undefined}
              required
            />
          </InputGroup>
          {usernameValidationMessage ? (
            <AuthInlineMessage tone="destructive">{usernameValidationMessage}</AuthInlineMessage>
          ) : null}
        </AuthField>

        {settings.registerNicknameEnabled ? (
          <AuthField
            htmlFor="register-nickname"
            label={t("register.nicknameLabel")}
            required={settings.registerNicknameRequired}
          >
            <InputGroup className="h-11 rounded-2xl bg-background/80" data-invalid={nicknameInvalid || undefined}>
              <InputGroupAddon>
                <Sparkles />
              </InputGroupAddon>
              <InputGroupInput
                id="register-nickname"
                name="nickname"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                placeholder={settings.registerNicknameRequired ? t("register.nicknameRequiredPlaceholder") : t("register.nicknameOptionalPlaceholder")}
                minLength={settings.registerNicknameMinLength}
                maxLength={settings.registerNicknameMaxLength}
                aria-invalid={nicknameInvalid || undefined}
                required={settings.registerNicknameRequired}
              />
            </InputGroup>
            {nicknameValidationMessage ? (
              <AuthInlineMessage tone="destructive">{nicknameValidationMessage}</AuthInlineMessage>
            ) : null}
          </AuthField>
        ) : null}

        <AuthField htmlFor="register-password" label={t("register.passwordLabel")} required>
          <InputGroup className="h-11 rounded-2xl bg-background/80" data-invalid={passwordPolicyInvalid || undefined}>
            <InputGroupAddon>
              <LockKeyhole />
            </InputGroupAddon>
            <InputGroupInput
              id="register-password"
              name="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t("register.passwordPlaceholder")}
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={settings.registerPasswordMinLength}
              aria-invalid={passwordPolicyInvalid || undefined}
              required
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="button"
                tabIndex={-1}
                aria-label={showPassword ? t("register.hidePassword") : t("register.showPassword")}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? <EyeOff data-icon /> : <Eye data-icon />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {passwordPolicyInvalid ? (
            <AuthInlineMessage tone="destructive">
              {passwordPolicyResult.message.includes("长度")
                ? t("register.passwordLength", { min: settings.registerPasswordMinLength, max: 64 })
                : settings.registerPasswordStrength === "HIGH"
                  ? t("register.passwordHigh")
                  : t("register.passwordMedium")}
            </AuthInlineMessage>
          ) : null}
        </AuthField>

        <AuthField htmlFor="register-confirm-password" label={t("register.confirmPasswordLabel")} required>
          <InputGroup className="h-11 rounded-2xl bg-background/80" data-invalid={passwordMismatch || undefined}>
            <InputGroupAddon>
              <LockKeyhole />
            </InputGroupAddon>
            <InputGroupInput
              id="register-confirm-password"
              name="confirmPassword"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder={t("register.confirmPasswordPlaceholder")}
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              aria-invalid={passwordMismatch || undefined}
              required
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="button"
                tabIndex={-1}
                aria-label={showConfirmPassword ? t("register.hidePassword") : t("register.showPassword")}
                onClick={() => setShowConfirmPassword((current) => !current)}
              >
                {showConfirmPassword ? <EyeOff data-icon /> : <Eye data-icon />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {passwordMismatch ? (
            <AuthInlineMessage tone="destructive">{t("register.passwordMismatch")}</AuthInlineMessage>
          ) : null}
        </AuthField>

        {settings.registerGenderEnabled ? (
          <AuthField label={t("register.genderLabel")} required={settings.registerGenderRequired}>
            <Select value={gender} onValueChange={setGender}>
              <SelectTrigger className="h-11 rounded-2xl bg-background/80">
                <SelectValue placeholder={t("register.genderPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="unknown">{t("register.genderUnknown")}</SelectItem>
                  <SelectItem value="male">{t("register.genderMale")}</SelectItem>
                  <SelectItem value="female">{t("register.genderFemale")}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </AuthField>
        ) : null}
      </AuthFormSection>

      {(settings.registerEmailEnabled || settings.registerPhoneEnabled) ? (
        <AuthFormSection>
          {settings.registerEmailEnabled ? (
            <VerificationField
              idPrefix="register-email"
              icon={Mail}
              label={t("register.emailLabel")}
              value={email}
              onChange={setEmail}
              code={emailCode}
              onCodeChange={setEmailCode}
              placeholder={settings.registerEmailRequired ? t("register.emailRequiredPlaceholder") : t("register.emailOptionalPlaceholder")}
              required={settings.registerEmailRequired}
              verifyRequired={settings.registerEmailVerification}
              description={emailFieldDescription || undefined}
              sending={emailSending}
              message={emailMessage}
              onSend={() => sendCode(VerificationChannel.EMAIL)}
              type="email"
              autoComplete="email"
            />
          ) : null}

          {settings.registerPhoneEnabled ? (
            <VerificationField
              idPrefix="register-phone"
              icon={Smartphone}
              label={t("register.phoneLabel")}
              value={phone}
              onChange={setPhone}
              code={phoneCode}
              onCodeChange={setPhoneCode}
              placeholder={settings.registerPhoneRequired ? t("register.phoneRequiredPlaceholder") : t("register.phoneOptionalPlaceholder")}
              required={settings.registerPhoneRequired}
              verifyRequired={settings.registerPhoneVerification}
              sending={phoneSending}
              countdown={phoneCodeCountdown}
              message={phoneMessage}
              onSend={handleSendPhoneCode}
              autoComplete="tel"
            />
          ) : null}
        </AuthFormSection>
      ) : null}

      {(settings.registerInviterEnabled || settings.registerInviteCodeEnabled || hiddenInviterBound || hiddenInviteCodeBound) ? (
        <AuthFormSection>
          {settings.registerInviteCodeEnabled ? (
            <AuthField
              htmlFor="register-invite-code"
              label={t("register.inviteCodeLabel")}
              required={settings.registrationRequireInviteCode}
              description={showInviteCodeHelpLink ? (
                <Link
                  href={inviteCodeHelpUrl}
                  className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                  target={inviteCodeHelpIsExternal ? "_blank" : undefined}
                  rel={inviteCodeHelpIsExternal ? "noreferrer" : undefined}
                >
                  {inviteCodeHelpTitle}
                </Link>
              ) : undefined}
            >
              <div className="flex flex-col gap-2">
                <InputGroup className="h-11 rounded-2xl bg-background/80">
                  <InputGroupAddon>
                    <Ticket />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="register-invite-code"
                    name="inviteCode"
                    value={inviteCode}
                    onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                    placeholder={settings.registrationRequireInviteCode ? t("register.inviteCodeRequiredPlaceholder") : t("register.inviteCodeOptionalPlaceholder")}
                    required={settings.registrationRequireInviteCode}
                    autoCapitalize="characters"
                  />
                </InputGroup>
              </div>
            </AuthField>
          ) : hiddenInviteCodeBound ? (
            <AuthInlineMessage tone="default">
              {t("register.hiddenInviteCode", { code: inviteCode })}
            </AuthInlineMessage>
          ) : null}

          {settings.registerInviterEnabled ? (
            <AuthField htmlFor="register-inviter" label={t("register.inviterLabel")}>
              <InputGroup className="h-11 rounded-2xl bg-background/80">
                <InputGroupAddon>
                  <Users />
                </InputGroupAddon>
                <InputGroupInput
                  id="register-inviter"
                  name="inviterUsername"
                  value={inviterUsername}
                  onChange={(event) => setInviterUsername(event.target.value)}
                  placeholder={t("register.inviterPlaceholder")}
                />
              </InputGroup>
            </AuthField>
          ) : hiddenInviterBound ? (
            <AuthInlineMessage tone="default">
              {t("register.hiddenInviter", { username: inviterUsername })}
            </AuthInlineMessage>
          ) : null}
        </AuthFormSection>
      ) : null}

      {hasSecurityStep ? (
        <AuthFormSection>
          {useTurnstile && settings.turnstileSiteKey ? (
            <TurnstileCaptchaField siteKey={settings.turnstileSiteKey} onTokenChange={setCaptchaToken} />
          ) : null}

          {useBuiltinCaptcha ? (
            <BuiltinCaptchaField
              code={builtinCaptchaCode}
              onCodeChange={setBuiltinCaptchaCode}
              onTokenChange={setCaptchaToken}
              onLoadError={(message) => toast.error(message, t("register.captchaErrorTitle"))}
            />
          ) : null}

          {usePowCaptcha ? (
            <PowCaptchaField
              scope="register"
              onTokenChange={setCaptchaToken}
              onNonceChange={setPowNonce}
              onLoadError={(message) => toast.error(message, t("register.powErrorTitle"))}
            />
          ) : null}

          {addonCaptcha}
        </AuthFormSection>
      ) : null}

      {addonAfterFields ? (
        <AuthFormSection>{addonAfterFields}</AuthFormSection>
      ) : null}

      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" className="h-11 w-full" disabled={loading || usernameInvalid || nicknameInvalid || passwordPolicyInvalid || passwordMismatch}>
          {loading ? (
            <>
              <Spinner data-icon="inline-start" />
              {t("register.submitLoading")}
            </>
          ) : (
            <>
              {t("register.submit")}
              <ArrowRight data-icon="inline-end" />
            </>
          )}
        </Button>
      </div>

      {hasAlternativeAuth ? <ExternalAuthEntry settings={settings} mode="register" addonEntries={addonExternalAuthEntries} /> : null}

      <SmsCaptchaDialog
        open={smsCaptchaOpen}
        mode={settings.smsCaptchaMode}
        siteKey={settings.turnstileSiteKey}
        sending={phoneSending}
        onClose={() => setSmsCaptchaOpen(false)}
        onVerified={(payload) => sendCode(VerificationChannel.PHONE, payload)}
      />
    </form>
  )
}

function VerificationField({
  idPrefix,
  icon: Icon,
  label,
  value,
  onChange,
  code,
  onCodeChange,
  placeholder,
  required,
  verifyRequired,
  description,
  sending,
  countdown = 0,
  message,
  onSend,
  type = "text",
  autoComplete,
}: {
  idPrefix: string
  icon: typeof Mail
  label: string
  value: string
  onChange: (value: string) => void
  code: string
  onCodeChange: (value: string) => void
  placeholder: string
  required: boolean
  verifyRequired: boolean
  description?: string
  sending: boolean
  countdown?: number
  message: string
  onSend: () => Promise<void> | void
  type?: "text" | "email" | "tel"
  autoComplete?: string
}) {
  const t = useTranslations("auth")
  return (
    <div className="flex flex-col gap-3 rounded-xl">
      <AuthField htmlFor={`${idPrefix}-value`} label={label} required={required} description={description}>
        <InputGroup className="h-11 rounded-2xl bg-background/80">
          <InputGroupAddon>
            <Icon />
          </InputGroupAddon>
          <InputGroupInput
            id={`${idPrefix}-value`}
            name={`${idPrefix}-value`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            required={required}
            type={type}
            autoComplete={autoComplete}
          />
        </InputGroup>
      </AuthField>
      {verifyRequired ? (
        <div className="flex flex-col gap-2">
          <AuthField htmlFor={`${idPrefix}-code`} label={`${label}${t("register.verificationCodeLabel")}`} required description={t("register.verificationCodeDescription")}>
            <InputGroup className="h-11 rounded-2xl bg-background/80">
              <InputGroupAddon>
                <ShieldCheck />
              </InputGroupAddon>
              <InputGroupInput
                id={`${idPrefix}-code`}
                name={`${idPrefix}-code`}
                value={code}
                onChange={(event) => onCodeChange(event.target.value)}
                placeholder={t("register.verificationCodePlaceholder")}
                required={verifyRequired}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="button"
                  variant="secondary"
                  onClick={() => void onSend()}
                  disabled={sending || countdown > 0 || !value}
                >
                  {sending ? <Spinner data-icon="inline-start" /> : null}
                  {sending ? t("register.sending") : countdown > 0 ? `${countdown}s` : t("register.sendCode")}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </AuthField>
          {message ? (
            <AuthInlineMessage tone={message.includes("已发送") ? "success" : "default"}>
              {message}
            </AuthInlineMessage>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
