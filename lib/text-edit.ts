/**
 * Post-processing of transcripts: repetition cleanup and personal dictionary.
 */

/** Collapse Whisper repetition/hallucination (e.g. "no, no, no, no" -> "no") and drop non-speech tags like "[Music]". */
export function collapseRepetition(text: string): string {
  if (!text.trim()) return text
  let out = text.replace(/\[[^\]]*\]|\([^)]*(music|silence|applause|laughter|blank)[^)]*\)/gi, " ").trim()
  if (!out) return ""
  // Collapse repeated words (same word 3+ times in a row, with optional commas/spaces)
  out = out.replace(/\b(\w+(?:'\w+)?)(?:\s*,\s*\1\s*|\s+\1\s*){2,}/gi, "$1 ")
  // Collapse repeated phrases (2–4 words repeated)
  out = out.replace(/((?:\b\w+(?:'\w+)?\s*){1,4})(?:\s*,\s*|\s+)(\1\s*){2,}/gi, (_, phrase) => phrase.trim() + " ")
  return out.replace(/\s{2,}/g, " ").trim()
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * Apply personal dictionary entries:
 * - "from -> to" replaces every whole-word "from" with "to"
 * - a plain word or phrase fixes its spelling/capitalization (e.g. "figma jam" -> "Figma Jam")
 */
export function applyDictionary(text: string, entries: string[]): string {
  let result = text
  for (const entry of entries) {
    const arrow = entry.indexOf("->")
    const from = (arrow === -1 ? entry : entry.slice(0, arrow)).trim()
    const to = (arrow === -1 ? entry : entry.slice(arrow + 2)).trim()
    if (!from || !to) continue
    const pattern = escapeRegExp(from).replace(/\s+/g, "\\s+")
    result = result.replace(new RegExp(`(^|[^\\w])${pattern}(?![\\w])`, "gi"), (_, prefix: string) => prefix + to)
  }
  return result
}
