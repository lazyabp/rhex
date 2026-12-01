import { BrowsingSettingsPanel } from "@/components/profile/browsing-settings-panel"
import { ProfileAccountBindingSettings } from "@/components/profile/profile-account-binding-settings"
import { ProfileEditForm } from "@/components/profile/profile-edit-form"
import { ProfileNotificationSettings } from "@/components/profile/profile-notification-settings"
import { SettingsTabs } from "@/components/settings/settings-tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { profileTabs } from "@/app/settings/settings-page-loader"
import type { ProfileTabKey, SettingsPageData } from "@/app/settings/settings-page-loader"
import { createDefaultUserNotificationPreferences } from "@/lib/user-notification-preferences"
import { getTranslations } from "next-intl/server"

export async function ProfileSettingsSection({ data }: { data: SettingsPageData }) {
  const t = await getTranslations("member")
  const { route, profile, dbUser, settings, accountBindings } = data
  const profileIntroductionEnabled = settings.userProfileIntroductionEnabled && data.profileIntroductionEditPermission.allowed
  const titleKey = {
    basic: "profile.titleBasic",
    privacy: "profile.titlePrivacy",
    notifications: "profile.titleNotifications",
    accounts: "profile.titleAccounts",
    browsing: "profile.titleBrowsing",
  } as const satisfies Record<ProfileTabKey, string>
  const descriptionKey = {
    basic: "profile.descriptionBasic",
    privacy: "profile.descriptionPrivacy",
    notifications: "profile.descriptionNotifications",
    accounts: "profile.descriptionAccounts",
    browsing: "profile.descriptionBrowsing",
  } as const satisfies Record<ProfileTabKey, string>
  const panelTitle = t(titleKey[route.currentProfileTab])
  const panelDescription = route.currentProfileTab === "privacy" && !profileIntroductionEnabled
    ? t("profile.descriptionPrivacyNoIntroduction")
    : t(descriptionKey[route.currentProfileTab])
  const basicSections = data.smsDeliveryEnabled
    ? ["basic", "avatar", "email", "phone", "password"] as const
    : ["basic", "avatar", "email", "password"] as const

  return (
    <Card>
      <CardHeader className="space-y-4">
        <div className="space-y-1">
          <CardTitle>{panelTitle}</CardTitle>
          <p className="text-sm text-muted-foreground">{panelDescription}</p>
        </div>
        <SettingsTabs tabs={profileTabs} queryKey="profileTab" basePath="/settings?tab=profile" />
      </CardHeader>

      <CardContent className="space-y-6">
        {route.currentProfileTab === "basic" || route.currentProfileTab === "privacy" ? (
          <ProfileEditForm
            key={route.currentProfileTab}
            username={profile.username}
            initialNickname={profile.displayName}
            initialBio={profile.bio}
            initialIntroduction={profile.introduction}
            initialGender={profile.gender ?? null}
            initialAvatarPath={profile.avatarPath}
            initialEmail={dbUser?.email ?? null}
            initialEmailVerified={Boolean(dbUser?.emailVerifiedAt)}
            initialPhone={dbUser?.phone ?? null}
            initialPhoneVerified={Boolean(dbUser?.phoneVerifiedAt)}
            passwordChangeRequireEmailVerification={settings.passwordChangeRequireEmailVerification}
            emailDeliveryEnabled={settings.smtpEnabled}
            initialActivityVisibility={dbUser?.activityVisibility ?? "PUBLIC"}
            initialIntroductionVisibility={dbUser?.introductionVisibility ?? "PUBLIC"}
            nicknameChangePointCost={data.nicknameChangePointCost}
            nicknameChangePriceDescription={data.nicknameChangePriceDescription}
            introductionChangePointCost={data.introductionChangePointCost}
            introductionChangePriceDescription={data.introductionChangePriceDescription}
            avatarChangePointCost={data.avatarChangePointCost}
            avatarChangePriceDescription={data.avatarChangePriceDescription}
            pointName={settings.pointName}
            avatarMaxFileSizeMb={settings.uploadAvatarMaxFileSizeMb}
            markdownEmojiMap={settings.markdownEmojiMap}
            markdownImageUploadEnabled={settings.markdownImageUploadEnabled}
            profileIntroductionEnabled={profileIntroductionEnabled}
            initialSection={route.currentProfileTab === "privacy" ? "privacy" : "basic"}
            availableSections={route.currentProfileTab === "privacy" ? ["privacy"] : [...basicSections]}
          />
        ) : null}

        {route.currentProfileTab === "notifications" ? (
          <ProfileNotificationSettings
            initialNotificationPreferences={dbUser?.notificationPreferences ?? createDefaultUserNotificationPreferences()}
            initialEmail={dbUser?.email ?? null}
            initialEmailVerified={Boolean(dbUser?.emailVerifiedAt)}
            emailDeliveryEnabled={settings.smtpEnabled}
          />
        ) : null}

        {route.currentProfileTab === "accounts" && accountBindings ? (
          <ProfileAccountBindingSettings providers={accountBindings.providers} passkey={accountBindings.passkey} />
        ) : null}

        {route.currentProfileTab === "browsing" ? <BrowsingSettingsPanel /> : null}
      </CardContent>
    </Card>
  )
}
