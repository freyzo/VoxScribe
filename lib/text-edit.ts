/**
 * Rule-based (no LLM) editing of English transcripts.
 */

export type EditMode = "raw" | "light" | "aggressive"
export type Tone = "casual" | "professional" | "concise"

/** Collapse Whisper repetition/hallucination (e.g. "no, no, no, no" -> "no") */
export function collapseRepetition(text: string): string {
  if (!text.trim()) return text
  let out = text.trim()
  // Collapse repeated words (same word 3+ times in a row, with optional commas/spaces)
  out = out.replace(/\b(\w+(?:'\w+)?)(?:\s*,\s*\1\s*|\s+\1\s*){2,}/gi, "$1 ")
  // Collapse repeated phrases (2–4 words repeated)
  out = out.replace(/((?:\b\w+(?:'\w+)?\s*){1,4})(?:\s*,\s*|\s+)(\1\s*){2,}/gi, (_, phrase) => phrase.trim() + " ")
  return out.replace(/\s{2,}/g, " ").trim()
}

export function applyLightEdit(text: string): string {
  if (!text.trim()) return text

  // Capitalize first letter of sentences
  let result = text.trim()
  result = result.charAt(0).toUpperCase() + result.slice(1)

  // Fix common speech patterns
  result = result
    .replace(/\s+/g, " ")
    .replace(/\s,/g, ",")
    .replace(/\s\./g, ".")
    .replace(/\bi\b/g, "I")
    .replace(/\bdont\b/g, "don't")
    .replace(/\bcant\b/g, "can't")
    .replace(/\bwont\b/g, "won't")
    .replace(/\bdidnt\b/g, "didn't")
    .replace(/\bisnt\b/g, "isn't")
    .replace(/\barent\b/g, "aren't")
    .replace(/\bwasnt\b/g, "wasn't")
    .replace(/\bwerent\b/g, "weren't")
    .replace(/\bhasnt\b/g, "hasn't")
    .replace(/\bhavent\b/g, "haven't")
    .replace(/\bwouldnt\b/g, "wouldn't")
    .replace(/\bcouldnt\b/g, "couldn't")
    .replace(/\bshouldnt\b/g, "shouldn't")
    .replace(/\bits\b(?!\s)/g, "it's")
    .replace(/\bthats\b/g, "that's")
    .replace(/\bwhats\b/g, "what's")
    .replace(/\btheres\b/g, "there's")
    .replace(/\bheres\b/g, "here's")
    .replace(/\blets\b/g, "let's")
    .replace(/\bim\b/g, "I'm")
    .replace(/\byoure\b/g, "you're")
    .replace(/\btheyre\b/g, "they're")
    .replace(/\bwere\b(?=\s+\w+ing)/g, "we're")
    .replace(/\bum\b/gi, "")
    .replace(/\buh\b/gi, "")
    .replace(/\blike\s+like\b/gi, "like")
    .replace(/\byou know\b/gi, "")
    .replace(/\bbasically\b/gi, "")
    .replace(/\s{2,}/g, " ")

  // Add period at end if missing
  if (result && !/[.!?]$/.test(result)) {
    result += "."
  }

  // Capitalize after periods
  result = result.replace(/\.\s+([a-z])/g, (_, letter) => `. ${letter.toUpperCase()}`)

  return result.trim()
}

export function applyAggressiveRewrite(text: string, tone: Tone): string {
  let result = applyLightEdit(text)

  // Remove filler phrases
  const fillerPhrases = [
    /\bso basically\b/gi,
    /\bi mean\b/gi,
    /\byou know what I mean\b/gi,
    /\bkind of\b/gi,
    /\bsort of\b/gi,
    /\bto be honest\b/gi,
    /\bhonestly\b/gi,
    /\bliterally\b/gi,
    /\bactually\b/gi,
    /\bI think that\b/gi,
    /\bI feel like\b/gi,
    /\bI guess\b/gi,
    /\band stuff\b/gi,
    /\bor something\b/gi,
    /\bor whatever\b/gi,
    /\byeah so\b/gi,
    /\banyway\b/gi,
    /\banyways\b/gi,
  ]

  for (const filler of fillerPhrases) {
    result = result.replace(filler, "")
  }

  // Clean up whitespace
  result = result.replace(/\s{2,}/g, " ").trim()

  // Tone adjustments
  switch (tone) {
    case "professional":
      result = result
        .replace(/\bgot\b/g, "received")
        .replace(/\bget\b/g, "obtain")
        .replace(/\bbig\b/g, "significant")
        .replace(/\bgood\b/g, "excellent")
        .replace(/\bbad\b/g, "unfavorable")
        .replace(/\bthing\b/g, "matter")
        .replace(/\bthings\b/g, "matters")
        .replace(/\bneed to\b/g, "should")
        .replace(/\bwant to\b/g, "would like to")
        .replace(/\ba lot of\b/g, "numerous")
        .replace(/\bfigure out\b/g, "determine")
      break
    case "concise":
      result = result
        .replace(/\bin order to\b/gi, "to")
        .replace(/\bdue to the fact that\b/gi, "because")
        .replace(/\bat this point in time\b/gi, "now")
        .replace(/\bin the event that\b/gi, "if")
        .replace(/\bfor the purpose of\b/gi, "to")
        .replace(/\bwith regard to\b/gi, "about")
        .replace(/\bin spite of\b/gi, "despite")
        .replace(/\bit is important to note that\b/gi, "")
        .replace(/\bit should be noted that\b/gi, "")
      break
    case "casual":
    default:
      break
  }

  // Recapitalize
  if (result) {
    result = result.charAt(0).toUpperCase() + result.slice(1)
    result = result.replace(/\.\s+([a-z])/g, (_, letter) => `. ${letter.toUpperCase()}`)
  }

  if (result && !/[.!?]$/.test(result)) {
    result += "."
  }

  return result.replace(/\s{2,}/g, " ").trim()
}

/** Apply the selected edit mode to a transcript. */
export function applyEdit(text: string, mode: EditMode, tone: Tone): string {
  if (!text.trim() || mode === "raw") return text
  return mode === "light" ? applyLightEdit(text) : applyAggressiveRewrite(text, tone)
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
