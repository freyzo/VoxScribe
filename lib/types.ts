/** Only English is supported for now. Add more languages here later. */
export type SourceLanguage = "en"
export const SOURCE_LANGUAGE: SourceLanguage = "en"

export interface HistoryEntry {
  id: string
  rawText: string
  editedText: string
  editMode: string
  timestamp: Date
  sourceLanguage?: SourceLanguage
}
