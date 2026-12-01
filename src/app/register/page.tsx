import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { getTranslations } from "next-intl/server"

import {
  AddonRenderBlock,
  AddonSlotRenderer,
  AddonSurfaceRenderer,
  executeAddonSlot,
} from "@/addons-host"
import { AuthPanelNotice, AuthShell } from "@/components/auth/auth-shell"
import { RegisterForm } from "@/components/auth/register-form"
import { listAddonExternalAuthEntries } from "@/lib/addon-external-auth-providers"
import { getCurrentUser } from "@/lib/auth"
import { readSearchParam } from "@/lib/search-params"
import { getSiteSettings } from "@/lib/site-settings"

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  const t = await getTranslations("auth")

  return {
    title: t("register.metaTitle", { siteName: settings.siteName }),
    description: t("register.metaDescription", { siteName: settings.siteName }),
  }
}

export default async function RegisterPage(props: PageProps<"/register">) {
  const searchParams = await props.searchParams
  const t = await getTranslations("auth")
  const [
    user,
    settings,
    addonExternalAuthEntries,
    addonBeforeFieldBlocks,
    addonCaptchaBlocks,
    addonAfterFieldBlocks,
  ] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    listAddonExternalAuthEntries(),
    executeAddonSlot("auth.register.form.before"),
    executeAddonSlot("auth.register.captcha"),
    executeAddonSlot("auth.register.form.after"),
  ])

  if (user) {
    redirect("/")
  }

  const authSlotProps = {
    externalAuthEntries: addonExternalAuthEntries,
    registrationEnabled: settings.registrationEnabled,
    settings,
  }
  const renderPage = (page: ReactNode, props = authSlotProps) => (
    <>
      <AddonSlotRenderer slot="auth.register.page.before" props={props} />
      <AddonSurfaceRenderer surface="auth.register.page" props={props}>
        {page}
      </AddonSurfaceRenderer>
      <AddonSlotRenderer slot="auth.register.page.after" props={props} />
    </>
  )

  if (!settings.registrationEnabled) {
    return renderPage(
      <AuthShell
        showcaseName={settings.authPageShowcaseText || settings.siteName}
        showShowcase={settings.authPageShowcaseEnabled}
        panelTitle={t("register.closedTitle")}
        panelDescription={t("register.closedDescription")}
        panelBefore={<AddonSlotRenderer slot="auth.register.panel.before" props={authSlotProps} />}
        panelAfter={<AddonSlotRenderer slot="auth.register.panel.after" props={authSlotProps} />}
        panelSurface="auth.register.panel"
        surfaceProps={authSlotProps}
        footer={(
          <p className="text-sm text-muted-foreground">
            {t("register.closedFooterPrompt")}<Link href="/login" className="font-medium text-foreground hover:underline">{t("register.loginLink")}</Link>
          </p>
        )}
      >
        <AuthPanelNotice title={t("register.closedNoticeTitle")}>
          {t("register.closedNotice")}
        </AuthPanelNotice>
      </AuthShell>
    )
  }

  const inviterUsername = readSearchParam(searchParams?.invite) ?? readSearchParam(searchParams?.inviter) ?? ""
  const inviteCode = readSearchParam(searchParams?.code) ?? ""
  const authError = readSearchParam(searchParams?.authError) ?? ""
  const registerSlotProps = {
    ...authSlotProps,
    authError,
    inviteCode,
    inviterUsername,
  }

  return renderPage(
    <AuthShell
      showcaseName={settings.authPageShowcaseText || settings.siteName}
      showShowcase={settings.authPageShowcaseEnabled}
      panelTitle={t("register.panelTitle")}
      panelDescription={t("register.panelDescription")}
      panelBefore={<AddonSlotRenderer slot="auth.register.panel.before" props={registerSlotProps} />}
      panelAfter={<AddonSlotRenderer slot="auth.register.panel.after" props={registerSlotProps} />}
      panelSurface="auth.register.panel"
      surfaceProps={registerSlotProps}
      beforeForm={(
        <>
          {authError ? <AuthPanelNotice tone="destructive" title={t("register.incompleteTitle")}>{authError}</AuthPanelNotice> : null}
          {inviterUsername ? (
            <AuthPanelNotice title={t("register.inviterNoticeTitle")}>
              {t("register.inviterNotice", { username: inviterUsername })}
            </AuthPanelNotice>
          ) : null}
          {inviteCode ? (
            <AuthPanelNotice title={t("register.inviteNoticeTitle")}>
              {t("register.inviteNotice", { code: inviteCode })}
            </AuthPanelNotice>
          ) : null}
        </>
      )}
      footer={(
        <p className="text-sm text-muted-foreground">
          {t("register.footerPrompt")}<Link href="/login" className="font-medium text-foreground hover:underline">{t("register.loginLink")}</Link>
        </p>
      )}
    >
      <AddonSurfaceRenderer surface="auth.register.form" props={registerSlotProps}>
        <RegisterForm
          settings={settings}
          addonBeforeFields={renderAddonBlocks(addonBeforeFieldBlocks)}
          addonCaptcha={renderAddonBlocks(addonCaptchaBlocks)}
          addonAfterFields={renderAddonBlocks(addonAfterFieldBlocks)}
          addonExternalAuthEntries={addonExternalAuthEntries}
        />
      </AddonSurfaceRenderer>
    </AuthShell>,
    registerSlotProps,
  )
}

function renderAddonBlocks(blocks: Awaited<ReturnType<typeof executeAddonSlot>>) {
  if (blocks.length === 0) {
    return null
  }

  return (
    <>
      {blocks.map((block) => {
        const blockKey = `${block.addon.manifest.id}:${block.key}`

        return (
          <AddonRenderBlock
            key={blockKey}
            addonId={block.addon.manifest.id}
            blockKey={blockKey}
            result={block.result}
          />
        )
      })}
    </>
  )
}
