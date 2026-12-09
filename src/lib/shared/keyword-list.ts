export function parseKeywordList(value: string | null | undefined): string[] {
  if (!value) return []

  return Array.from(new Set(
    value
      .split(/[,，\n\r]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  ))
}
