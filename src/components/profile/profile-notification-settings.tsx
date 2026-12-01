"use client"

import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/rbutton"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { TextField } from "@/components/ui/text-field"
import { toast } from "@/components/ui/toast"
import type { UserNotificationChannel, UserNotificationEvent, UserNotificationPreferences } from "@/lib/user-notification-preferences"
import { useTranslations } from "next-intl"

interface ProfileNotificationSettingsProps {
  initialNotificationPreferences: UserNotificationPreferences
  initialEmail: string | null
  initialEmailVerified: boolean
  emailDeliveryEnabled: boolean
}

interface NotificationSettingsResponse {
  notificationPreferences: UserNotificationPreferences
}

const notificationEventItems: Array<{
  key: UserNotificationEvent
}> = [
  {
    key: "systemNotification",
  },
  {
    key: "privateMessage",
  },
]

function hasEnabledEvents(events: UserNotificationPreferences["webhook"]["events"]) {
  return events.systemNotification || events.privateMessage
}

function applyDefaultChannelEvents(
  preferences: UserNotificationPreferences,
  channel: UserNotificationChannel,
  nextEnabled: boolean,
) {
  if (!nextEnabled) {
    return preferences
  }

  if (channel === "webhook" && !hasEnabledEvents(preferences.webhook.events)) {
    return {
      ...preferences,
      webhook: {
        ...preferences.webhook,
        events: {
          ...preferences.webhook.events,
          systemNotification: true,
        },
      },
    }
  }

  if (channel === "email" && !hasEnabledEvents(preferences.email.events)) {
    return {
      ...preferences,
      email: {
        ...preferences.email,
        events: {
          ...preferences.email.events,
          privateMessage: true,
        },
      },
    }
  }

  return preferences
}

export function ProfileNotificationSettings({
  initialNotificationPreferences,
  initialEmail,
  initialEmailVerified,
  emailDeliveryEnabled,
}: ProfileNotificationSettingsProps) {
  const t = useTranslations("member")
  const [notificationPreferences, setNotificationPreferences] = useState(initialNotificationPreferences)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const normalizedEmail = initialEmail?.trim() || ""
  const hasVerifiedEmail = Boolean(normalizedEmail && initialEmailVerified)

  async function requestNotificationSettings(
    endpoint: string,
    successTitle: string,
    payload?: { notificationPreferences: UserNotificationPreferences },
  ) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload ?? {
        notificationPreferences,
      }),
    })

    const result = await response.json()

    if (!response.ok) {
      throw new Error(result.message ?? t("notifications.requestFailed"))
    }

    if (result.data) {
      const data = result.data as NotificationSettingsResponse
      setNotificationPreferences(data.notificationPreferences)
    }

    toast.success(result.message ?? t("notifications.success"), successTitle)
  }

  function updateChannelEnabled(channel: UserNotificationChannel, nextEnabled: boolean) {
    setNotificationPreferences((current) => {
      const updated = channel === "webhook"
        ? {
            ...current,
            webhook: {
              ...current.webhook,
              enabled: nextEnabled,
            },
          }
        : {
            ...current,
            email: {
              ...current.email,
              enabled: nextEnabled,
            },
          }

      return applyDefaultChannelEvents(updated, channel, nextEnabled)
    })
  }

  function updateChannelEvent(channel: UserNotificationChannel, event: UserNotificationEvent, checked: boolean) {
    setNotificationPreferences((current) => channel === "webhook"
      ? {
          ...current,
          webhook: {
            ...current.webhook,
            events: {
              ...current.webhook.events,
              [event]: checked,
            },
          },
        }
      : {
          ...current,
          email: {
            ...current.email,
            events: {
              ...current.email.events,
              [event]: checked,
            },
          },
        })
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)

    try {
      await requestNotificationSettings("/api/profile/notification-settings", t("notifications.settingsTitle"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("notifications.saveFailed"), t("notifications.settingsTitle"))
    } finally {
      setSaving(false)
    }
  }

  async function handleTest() {
    setTesting(true)

    try {
      await requestNotificationSettings("/api/profile/notification-settings/test", t("notifications.webhookTestTitle"), {
        notificationPreferences,
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("notifications.testFailed"), t("notifications.webhookTestTitle"))
    } finally {
      setTesting(false)
    }
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-5">
      <Card className="ring-0">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{t("notifications.channels")}</CardTitle>
            <Badge variant="secondary">{t("notifications.extensible")}</Badge>
          </div>
          <CardDescription>
            {t("notifications.description")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="rounded-xl p-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">Webhook</p>
                  {notificationPreferences.webhook.url.trim() ? <Badge variant="outline">{t("notifications.addressConfigured")}</Badge> : <Badge variant="secondary">{t("notifications.addressMissing")}</Badge>}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("notifications.webhookMode")}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">{notificationPreferences.webhook.enabled ? t("notifications.enabled") : t("notifications.disabled")}</span>
                <Switch checked={notificationPreferences.webhook.enabled} onCheckedChange={(checked) => updateChannelEnabled("webhook", checked)} />
              </div>
            </div>

            <div className="mt-4">
              <TextField
                label={t("notifications.webhookUrl")}
                value={notificationPreferences.webhook.url}
                onChange={(value) => setNotificationPreferences((current) => ({
                  ...current,
                  webhook: {
                    ...current.webhook,
                    url: value,
                  },
                }))}
                placeholder="https://example.com/hooks/notifications"
                type="url"
              />
              <p className="mt-2 text-xs text-muted-foreground">
                {t("notifications.webhookHint")}
              </p>
            </div>
          </div>

          <div className="rounded-xl  p-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{t("notifications.email")}</p>
                  {hasVerifiedEmail ? <Badge variant="outline">{t("notifications.emailTo", { email: normalizedEmail })}</Badge> : <Badge variant="secondary">{t("notifications.verifyEmailNeeded")}</Badge>}
                  {!emailDeliveryEnabled ? <Badge variant="secondary">{t("notifications.smtpNotEnabled")}</Badge> : null}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("notifications.emailReceiveHint")}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">{notificationPreferences.email.enabled ? t("notifications.enabled") : t("notifications.disabled")}</span>
                <Switch checked={notificationPreferences.email.enabled} onCheckedChange={(checked) => updateChannelEnabled("email", checked)} />
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-dashed border-border bg-background/60 p-4 text-xs leading-6 text-muted-foreground">
              {!emailDeliveryEnabled ? <p>{t("notifications.smtpHint")}</p> : null}
              {emailDeliveryEnabled && !normalizedEmail ? <p>{t("notifications.emailNoBinding")}</p> : null}
              {emailDeliveryEnabled && normalizedEmail && !initialEmailVerified ? <p>{t("notifications.emailUnverified")}</p> : null}
              {emailDeliveryEnabled && hasVerifiedEmail ? <p>{t("notifications.emailHint", { email: normalizedEmail })}</p> : null}
            </div>
          </div>

          <Separator />

          <div className="flex flex-col gap-3">
            <div>
              <p className="text-sm font-medium">{t("notifications.eventSubscriptions")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("notifications.eventHint")}</p>
            </div>

            <div className="flex flex-col gap-3">
              {notificationEventItems.map((item) => (
                <div key={item.key} className="rounded-xl border border-border p-4">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{item.key === "systemNotification" ? t("notifications.system") : t("notifications.privateMessages")}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{item.key === "systemNotification" ? t("notifications.systemDescription") : t("notifications.dmDescription")}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-6">
                      <label className="flex items-center gap-3 text-sm">
                        <span className="text-muted-foreground">Webhook</span>
                        <Switch
                          checked={notificationPreferences.webhook.events[item.key]}
                          onCheckedChange={(checked) => updateChannelEvent("webhook", item.key, checked)}
                        />
                      </label>
                      <label className="flex items-center gap-3 text-sm">
                        <span className="text-muted-foreground">{t("notifications.email")}</span>
                        <Switch
                          checked={notificationPreferences.email.events[item.key]}
                          onCheckedChange={(checked) => updateChannelEvent("email", item.key, checked)}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-border bg-background/60 p-4 text-xs leading-6 text-muted-foreground">
            <p>{t("notifications.webhookTestHint")}</p>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving || testing}>
          {saving ? t("profile.saving") : t("notifications.saveSettings")}
        </Button>
        <Button type="button" variant="outline" disabled={saving || testing || !notificationPreferences.webhook.url.trim()} onClick={handleTest}>
          {testing ? t("notifications.testing") : t("notifications.testWebhook")}
        </Button>
      </div>
    </form>
  )
}
