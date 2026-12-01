"use client"

import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import type { PasskeyAuthPanelProps } from "@/components/auth/passkey-auth-panel"

function PasskeyLoading() {
  const t = useTranslations("auth")
  return (
    <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
      {t("passkey.loading")}
    </div>
  )
}

const DynamicPasskeyAuthPanel = dynamic<PasskeyAuthPanelProps>(
  () => import("@/components/auth/passkey-auth-panel").then((module) => module.PasskeyAuthPanel),
  {
    ssr: false,
    loading: () => <PasskeyLoading />,
  },
)

export function PasskeyAuthPanelLoader(props: PasskeyAuthPanelProps) {
  return <DynamicPasskeyAuthPanel {...props} />
}
