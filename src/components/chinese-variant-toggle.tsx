"use client"

import { Languages } from "lucide-react"
import { useSyncExternalStore } from "react"

import { Button } from "@/components/ui/rbutton"
import {
  getChineseVariantServerSnapshot,
  getChineseVariantSnapshot,
  subscribeChineseVariant,
  toggleChineseVariant,
  TRADITIONAL_LANGUAGE,
} from "@/lib/chinese-variant"

const simplifiedLabel = "\u5207\u6362\u5230\u7e41\u9ad4\u4e2d\u6587"
const traditionalLabel = "\u5207\u6362\u5230\u7b80\u4f53\u4e2d\u6587"

export function ChineseVariantToggle() {
  const language = useSyncExternalStore(
    subscribeChineseVariant,
    getChineseVariantSnapshot,
    getChineseVariantServerSnapshot,
  )
  const isTraditional = language === TRADITIONAL_LANGUAGE
  const label = isTraditional ? traditionalLabel : simplifiedLabel

  return (
    <Button
      type="button"
      variant="ghost"
      className="h-7 gap-1 rounded-full border border-border bg-background px-2 hover:bg-accent"
      onClick={() => {
        void toggleChineseVariant()
      }}
      aria-label={label}
      title={label}
      data-no-translate
    >
      <Languages className="h-3.5 w-3.5" />
      <span aria-hidden="true" className="text-[11px] font-semibold leading-none">
        {isTraditional ? "\u7e41" : "\u7b80"}
      </span>
    </Button>
  )
}
