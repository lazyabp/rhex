"use client"

import { LanguageSwitcher } from "dynamic-language-switcher"
import OpenCC from "opencc-js"

export const SIMPLIFIED_LANGUAGE = "zh-CN"
export const TRADITIONAL_LANGUAGE = "zh-TW"
export const CHINESE_VARIANT_STORAGE_KEY = "rhex-chinese-variant"

const converter = OpenCC.Converter({ from: "cn", to: "tw" })

const ORIGINAL_TEXT = Symbol("rhex-original-text")
const ORIGINAL_ATTRIBUTES = Symbol("rhex-original-attributes")

type TextWithOriginal = Text & { [ORIGINAL_TEXT]?: string }
type ElementWithOriginals = Element & { [ORIGINAL_ATTRIBUTES]?: Map<string, string> }

const TRANSLATABLE_ATTRIBUTES = ["placeholder", "aria-label", "title", "alt"]
const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "TEXTAREA", "NOSCRIPT"])

let switcher: LanguageSwitcher | null = null
let currentLanguage = SIMPLIFIED_LANGUAGE
let traditionalActive = false
let observerStarted = false
let initializationTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

function isExcluded(element: Element): boolean {
  if (SKIPPED_TAGS.has(element.tagName)) return true
  if (element.closest("[data-no-translate], .ignore-opencc, [contenteditable='true']")) return true
  if (element.getAttribute("contenteditable") === "true") return true

  const lang = element.getAttribute("lang")
  if (lang && !/^zh(-|$)/i.test(lang)) return true

  return false
}

function getTranslatableAttributes(element: Element): string[] {
  const attributes = [...TRANSLATABLE_ATTRIBUTES]

  if (element.tagName === "META") {
    const name = element.getAttribute("name")
    if (name === "description" || name === "keywords") {
      attributes.push("content")
    }
  }

  if (element.tagName === "INPUT" && element.getAttribute("type") === "button") {
    attributes.push("value")
  }

  return attributes
}

function convertAttributes(element: Element): void {
  if (isExcluded(element)) return

  const target = element as ElementWithOriginals
  for (const attribute of getTranslatableAttributes(element)) {
    const current = element.getAttribute(attribute)
    if (!current) continue

    let storedMap = target[ORIGINAL_ATTRIBUTES]
    if (!storedMap) {
      storedMap = new Map<string, string>()
      target[ORIGINAL_ATTRIBUTES] = storedMap
    }

    const previous = storedMap.get(attribute)
    const original = previous === undefined || current !== converter(previous) ? current : previous
    storedMap.set(attribute, original)

    const next = converter(original)
    if (current !== next) {
      element.setAttribute(attribute, next)
    }
  }
}

function convertTextNode(node: Text): void {
  const current = node.nodeValue ?? ""
  if (!current.trim()) return

  const target = node as TextWithOriginal
  const previous = target[ORIGINAL_TEXT]
  const original = previous === undefined || current !== converter(previous) ? current : previous
  target[ORIGINAL_TEXT] = original

  const next = converter(original)
  if (node.nodeValue !== next) {
    node.nodeValue = next
  }
}

export function applyTraditionalVariant(root: Node = document.documentElement): void {
  if (typeof document === "undefined") return

  if (root.nodeType === Node.TEXT_NODE) {
    const parent = (root as Text).parentElement
    if (parent && isExcluded(parent)) return
    convertTextNode(root as Text)
  } else if (root.nodeType === Node.ELEMENT_NODE) {
    const element = root as Element
    convertAttributes(element)
    element.querySelectorAll("*").forEach((candidate) => convertAttributes(candidate))

    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement
        if (!parent || !node.nodeValue?.trim() || isExcluded(parent)) {
          return NodeFilter.FILTER_REJECT
        }
        return NodeFilter.FILTER_ACCEPT
      },
    })

    let textNode = walker.nextNode()
    while (textNode) {
      convertTextNode(textNode as Text)
      textNode = walker.nextNode()
    }
  }

  document.documentElement.lang = TRADITIONAL_LANGUAGE
}

export function restoreSimplifiedVariant(): void {
  if (typeof document === "undefined") return

  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  const nodes: Node[] = []
  let node = walker.nextNode()
  while (node) {
    nodes.push(node)
    node = walker.nextNode()
  }

  for (const current of nodes) {
    if (current.nodeType === Node.TEXT_NODE) {
      const target = current as TextWithOriginal
      if (target[ORIGINAL_TEXT] !== undefined) {
        current.nodeValue = target[ORIGINAL_TEXT] ?? ""
        delete target[ORIGINAL_TEXT]
      }
      continue
    }

    const target = current as ElementWithOriginals
    const storedMap = target[ORIGINAL_ATTRIBUTES]
    if (!storedMap) continue

    storedMap.forEach((original, attribute) => {
      (current as Element).setAttribute(attribute, original)
    })
    delete target[ORIGINAL_ATTRIBUTES]
  }

  document.documentElement.lang = SIMPLIFIED_LANGUAGE
}

function startVariantObserver(): void {
  if (observerStarted || typeof document === "undefined") return
  observerStarted = true

  const observer = new MutationObserver((records) => {
    if (!traditionalActive) return

    const targets: Array<Element | Text> = []
    for (const record of records) {
      if (record.type === "childList") {
        record.addedNodes.forEach((added) => {
          if (added.nodeType === Node.ELEMENT_NODE) targets.push(added as Element)
          else if (added.nodeType === Node.TEXT_NODE) targets.push(added as Text)
        })
      } else if (record.type === "characterData") {
        targets.push(record.target as Text)
      }
    }

    for (const target of targets) {
      applyTraditionalVariant(target)
    }
  })

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  })
}

function handleLanguageChange(language: string): void {
  currentLanguage = language
  traditionalActive = language === TRADITIONAL_LANGUAGE

  if (traditionalActive) {
    applyTraditionalVariant(document.documentElement)
  } else {
    restoreSimplifiedVariant()
  }

  listeners.forEach((listener) => listener())
}

function handleStorage(event: StorageEvent): void {
  if (event.key !== CHINESE_VARIANT_STORAGE_KEY || !switcher) return

  const next = event.newValue === TRADITIONAL_LANGUAGE ? TRADITIONAL_LANGUAGE : SIMPLIFIED_LANGUAGE
  if (switcher.currentLanguage !== next) {
    void switcher.setLanguage(next)
  }
}

export function initializeChineseVariant(): LanguageSwitcher | null {
  if (switcher || typeof window === "undefined") return switcher

  startVariantObserver()

  switcher = new LanguageSwitcher({
    defaultLanguage: SIMPLIFIED_LANGUAGE,
    fallbackLanguage: SIMPLIFIED_LANGUAGE,
    storageKey: CHINESE_VARIANT_STORAGE_KEY,
    persistLanguage: true,
    autoTranslate: false,
  })
  switcher.addLanguage(TRADITIONAL_LANGUAGE, { code: TRADITIONAL_LANGUAGE, name: "繁體中文" })
  switcher.onLanguageChange = handleLanguageChange

  try {
    const stored = window.localStorage.getItem(CHINESE_VARIANT_STORAGE_KEY)
    if (stored === TRADITIONAL_LANGUAGE && switcher.currentLanguage !== TRADITIONAL_LANGUAGE) {
      void switcher.setLanguage(TRADITIONAL_LANGUAGE)
    } else {
      currentLanguage = switcher.currentLanguage
    }
  } catch {
    currentLanguage = switcher.currentLanguage
  }

  window.addEventListener("storage", handleStorage)
  return switcher
}

export async function toggleChineseVariant(): Promise<void> {
  const instance = initializeChineseVariant()
  if (!instance) return

  const next = instance.currentLanguage === TRADITIONAL_LANGUAGE ? SIMPLIFIED_LANGUAGE : TRADITIONAL_LANGUAGE
  await instance.setLanguage(next)
}

export function subscribeChineseVariant(listener: () => void): () => void {
  listeners.add(listener)
  // useSyncExternalStore subscribes while React is still hydrating. Applying
  // OpenCC to the DOM at that point changes attributes React is comparing,
  // which produces hydration mismatches (e.g. SearchForm placeholder/aria-label).
  scheduleVariantInitialization()
  return () => {
    listeners.delete(listener)
  }
}

function scheduleVariantInitialization(): void {
  if (typeof window === "undefined" || switcher || initializationTimer) return

  const startTimer = () => {
    // App Router hydrates segments after `load` (and slowly in dev); applying
    // OpenCC before that finishes still mutates attributes React is comparing.
    initializationTimer = setTimeout(() => {
      initializationTimer = null
      initializeChineseVariant()
    }, 1500)
  }

  if (document.readyState === "complete") {
    startTimer()
  } else {
    window.addEventListener("load", startTimer, { once: true })
  }
}

export function getChineseVariantSnapshot(): string {
  return currentLanguage
}

export function getChineseVariantServerSnapshot(): string {
  return SIMPLIFIED_LANGUAGE
}
