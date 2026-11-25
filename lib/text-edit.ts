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

// Common words never rewritten by sounds-like matching, to avoid false positives.
const COMMON_WORDS = new Set(
  "a an and are as at be but by can do for from had has have he her his i if in is it its me my no not of on or our she so that the their them then there they this to was we were what when which who will with you your".split(" ")
)

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")

/**
 * Small Metaphone-style sound key for English words: similar-sounding spellings share a key
 * ("json", "Jason", "Jayson" -> "JSN"; "Freya", "Fraya" -> "FR").
 */
export function soundKey(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z]/g, "")
  if (!w) return ""
  w = w
    .replace(/^kn|^gn|^pn|^wr/, (m) => m[1])
    .replace(/^x/, "s")
    .replace(/^wh/, "w")
    .replace(/mb$/, "m")
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/sch/g, "sk")
    .replace(/tch|ch|sh/g, "x")
    .replace(/th/g, "0")
    .replace(/dg(?=[eiy])/g, "j")
    .replace(/gh(?![aeiou])/g, "")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/g(?=[eiy])/g, "j")
    .replace(/[cq]/g, "k")
    .replace(/x/g, (m, i) => (i === 0 ? "x" : "ks"))
    .replace(/z/g, "s")
    .replace(/v/g, "f")
  const first = /[aeiou]/.test(w[0]) ? "a" : w[0]
  const rest = w.slice(1).replace(/[aeiouyhw]/g, "")
  return (first + rest).replace(/(.)\1+/g, "$1").toUpperCase()
}

/** True when `heard` sounds like `wanted` (same sound key) and is spelled close to it. */
function soundsLike(heard: string, wanted: string): boolean {
  const h = letters(heard)
  const w = letters(wanted)
  if (h.length < 3 || h === w || COMMON_WORDS.has(heard.toLowerCase())) return false
  const key = soundKey(h)
  if (!key || key !== soundKey(w)) return false
  return editDistance(h, w) <= Math.max(1, Math.floor(Math.max(h.length, w.length) * 0.4))
}

/** Replace word sequences (same word count as `entry`) that sound like it. */
function replaceSoundAlikes(text: string, entry: string): string {
  const n = entry.split(/\s+/).length
  const words = [...text.matchAll(/[A-Za-z0-9']+/g)]
  let out = ""
  let last = 0
  for (let i = 0; i + n <= words.length; i++) {
    const group = words.slice(i, i + n)
    const start = group[0].index!
    const end = group[n - 1].index! + group[n - 1][0].length
    if (start < last) continue
    // Only consider words separated by plain spaces.
    if (n > 1 && !/^[A-Za-z0-9'\s]+$/.test(text.slice(start, end))) continue
    if (!soundsLike(group.map((m) => m[0]).join(""), entry)) continue
    out += text.slice(last, start) + entry
    last = end
  }
  return out + text.slice(last)
}

/** "XPIA" also matches spelled-out letters such as "X P I A", "X.P.I.A." or "X-P-I-A". */
function replaceSpelledAcronym(text: string, entry: string): string {
  if (!/^[A-Z0-9]{2,8}$/.test(entry)) return text
  const pattern = entry.split("").map(escapeRegExp).join("[\\s.\\-]*")
  // A trailing dot belongs to the acronym only when the letters were dotted ("X.P.I.A.").
  return text.replace(new RegExp(`(^|[^\\w])(${pattern})(\\.?)(?![\\w])`, "gi"), (_, prefix: string, letters: string, dot: string) =>
    prefix + entry + (letters.includes(".") ? "" : dot)
  )
}

/**
 * Apply personal dictionary entries:
 * - "from -> to" replaces every whole-word "from" with "to"
 * - a plain word or phrase is enforced: exact matches get its spelling/capitalization
 *   ("figma jam" -> "Figma Jam"), sound-alikes are replaced ("Jason" -> "json"), and acronyms
 *   also match spelled-out letters ("X P I A" -> "XPIA")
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
    if (arrow === -1) {
      result = replaceSpelledAcronym(result, to)
      result = replaceSoundAlikes(result, to)
    }
  }
  return result
}

/** Plain dictionary words, used to bias Whisper toward the user's vocabulary. */
export function vocabularyFromDictionary(entries: string[]): string[] {
  return entries.map((e) => (e.includes("->") ? e.split("->")[1] : e).trim()).filter(Boolean)
}
