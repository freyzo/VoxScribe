use rusqlite::{params, Connection, Row};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Serialize)]
pub struct DictionaryWord {
  pub id: i64,
  pub word: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
  pub id: i64,
  pub raw_text: String,
  pub edited_text: String,
  pub timestamp: String,
}

fn word_from_row(row: &Row) -> rusqlite::Result<DictionaryWord> {
  Ok(DictionaryWord { id: row.get(0)?, word: row.get(1)? })
}

fn history_from_row(row: &Row) -> rusqlite::Result<HistoryEntry> {
  Ok(HistoryEntry { id: row.get(0)?, raw_text: row.get(1)?, edited_text: row.get(2)?, timestamp: row.get(3)? })
}

/// SQL expression for "now" as ISO 8601 UTC with a trailing Z, so JS parses it as UTC.
const NOW_UTC: &str = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

pub struct Db {
  conn: Mutex<Connection>,
}

impl Db {
  pub fn open(app_data_dir: PathBuf) -> Result<Self, String> {
    std::fs::create_dir_all(&app_data_dir).map_err(|e| e.to_string())?;
    // Pre-rename file name; changing it would hide existing dictionary and history.
    let db_path = app_data_dir.join("voxscribe.db");
    let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;

    // Older databases also have unused word_type, edit_mode and source_language columns (all with defaults).
    conn.execute_batch(
      "CREATE TABLE IF NOT EXISTS dictionary (
         id         INTEGER PRIMARY KEY AUTOINCREMENT,
         word       TEXT NOT NULL UNIQUE,
         created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       );
       CREATE TABLE IF NOT EXISTS history (
         id          INTEGER PRIMARY KEY AUTOINCREMENT,
         raw_text    TEXT NOT NULL,
         edited_text TEXT NOT NULL DEFAULT '',
         timestamp   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       );"
    ).map_err(|e| e.to_string())?;

    Ok(Db { conn: Mutex::new(conn) })
  }

  pub fn list_words(&self) -> Result<Vec<DictionaryWord>, String> {
    let conn = self.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
      .prepare("SELECT id, word FROM dictionary ORDER BY id DESC")
      .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], word_from_row).map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
  }

  pub fn add_word(&self, word: &str) -> Result<DictionaryWord, String> {
    let conn = self.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
      &format!("INSERT OR IGNORE INTO dictionary (word, created_at) VALUES (?1, {NOW_UTC})"),
      params![word],
    ).map_err(|e| e.to_string())?;
    conn
      .query_row("SELECT id, word FROM dictionary WHERE word = ?1", params![word], word_from_row)
      .map_err(|e| e.to_string())
  }

  pub fn delete_word(&self, id: i64) -> Result<(), String> {
    let conn = self.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM dictionary WHERE id = ?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
  }

  pub fn list_history(&self, limit: i64) -> Result<Vec<HistoryEntry>, String> {
    let conn = self.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
      .prepare("SELECT id, raw_text, edited_text, timestamp FROM history ORDER BY id DESC LIMIT ?1")
      .map_err(|e| e.to_string())?;
    let rows = stmt.query_map(params![limit], history_from_row).map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
  }

  pub fn add_history(&self, raw_text: &str, edited_text: &str) -> Result<HistoryEntry, String> {
    let conn = self.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
      &format!("INSERT INTO history (raw_text, edited_text, timestamp) VALUES (?1, ?2, {NOW_UTC})"),
      params![raw_text, edited_text],
    ).map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    conn
      .query_row("SELECT id, raw_text, edited_text, timestamp FROM history WHERE id = ?1", params![id], history_from_row)
      .map_err(|e| e.to_string())
  }

  pub fn delete_history(&self, id: i64) -> Result<(), String> {
    let conn = self.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM history WHERE id = ?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
  }
}
