mod db;
mod recorder;

use std::thread;
use std::time::Duration;
use tauri::Emitter;
use tauri::Manager;
use tauri_plugin_global_shortcut::GlobalShortcutExt;

/// Append a line to ~/Library/Logs/VoxScribe/voxscribe.log so failures can be diagnosed after the fact.
fn log_line(msg: &str) {
  use std::io::Write;
  let Some(home) = std::env::var_os("HOME") else { return };
  let dir = std::path::Path::new(&home).join("Library/Logs/VoxScribe");
  let _ = std::fs::create_dir_all(&dir);
  let path = dir.join("voxscribe.log");
  // Keep the log small: start over (keeping one old copy) once it passes 1 MB.
  if std::fs::metadata(&path).map(|m| m.len() > 1_000_000).unwrap_or(false) {
    let _ = std::fs::rename(&path, dir.join("voxscribe.old.log"));
  }
  if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
    let secs = std::time::SystemTime::now()
      .duration_since(std::time::UNIX_EPOCH)
      .map(|d| d.as_secs_f64())
      .unwrap_or(0.0);
    let _ = writeln!(f, "{secs:.3} {msg}");
  }
}

#[tauri::command]
fn log_event(message: String) {
  log_line(&format!("ui: {message}"));
}

#[tauri::command]
fn exit_app() {
  std::process::exit(0);
}

#[cfg(target_os = "macos")]
mod ax {
  use std::ffi::c_void;
  type CFTypeRef = *const c_void;

  #[link(name = "ApplicationServices", kind = "framework")]
  extern "C" {
    pub fn AXIsProcessTrusted() -> bool;
    fn AXIsProcessTrustedWithOptions(options: CFTypeRef) -> bool;
    static kAXTrustedCheckOptionPrompt: CFTypeRef;
  }

  #[link(name = "CoreFoundation", kind = "framework")]
  extern "C" {
    static kCFBooleanTrue: CFTypeRef;
    static kCFTypeDictionaryKeyCallBacks: c_void;
    static kCFTypeDictionaryValueCallBacks: c_void;
    fn CFDictionaryCreate(
      allocator: CFTypeRef,
      keys: *const CFTypeRef,
      values: *const CFTypeRef,
      count: isize,
      key_callbacks: *const c_void,
      value_callbacks: *const c_void,
    ) -> CFTypeRef;
    fn CFRelease(cf: CFTypeRef);
  }

  /// Shows macOS's "allow accessibility" prompt, which also adds VoxScribe to the Accessibility list.
  pub fn prompt() -> bool {
    unsafe {
      let keys = [kAXTrustedCheckOptionPrompt];
      let values = [kCFBooleanTrue];
      let options = CFDictionaryCreate(
        std::ptr::null(),
        keys.as_ptr(),
        values.as_ptr(),
        1,
        &kCFTypeDictionaryKeyCallBacks,
        &kCFTypeDictionaryValueCallBacks,
      );
      let trusted = AXIsProcessTrustedWithOptions(options);
      CFRelease(options);
      trusted
    }
  }
}

/// Whether macOS allows VoxScribe to send keystrokes (needed to paste into other apps).
#[tauri::command]
fn accessibility_trusted() -> bool {
  #[cfg(target_os = "macos")]
  {
    unsafe { ax::AXIsProcessTrusted() }
  }
  #[cfg(not(target_os = "macos"))]
  {
    true
  }
}

#[tauri::command]
fn open_accessibility_settings() -> Result<(), String> {
  #[cfg(target_os = "macos")]
  if ax::prompt() {
    return Ok(());
  }
  #[cfg(target_os = "macos")]
  std::process::Command::new("open")
    .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
    .spawn()
    .map_err(|e| e.to_string())?;
  Ok(())
}

#[tauri::command]
async fn start_recording(app: tauri::AppHandle, recorder: tauri::State<'_, recorder::Recorder>) -> Result<(), String> {
  let result = recorder.start(app);
  log_line(&format!("start_recording -> {result:?}"));
  result
}

/// Returns 16 kHz mono f32 samples as raw little-endian bytes (an ArrayBuffer in JS).
#[tauri::command]
async fn stop_recording(recorder: tauri::State<'_, recorder::Recorder>) -> Result<tauri::ipc::Response, String> {
  let samples = recorder.stop()?;
  log_line(&format!("stop_recording: {} samples ({:.1}s)", samples.len(), samples.len() as f32 / 16000.0));
  let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
  Ok(tauri::ipc::Response::new(bytes))
}

/// Set when Ctrl+D could not be registered (e.g. another app or VoxScribe copy already uses it).
struct HotkeyError(std::sync::Mutex<Option<String>>);

#[tauri::command]
fn hotkey_error(state: tauri::State<HotkeyError>) -> Option<String> {
  state.0.lock().ok().and_then(|e| e.clone())
}

const ACCESSIBILITY_ERROR: &str = "VoxScribe can't paste yet: turn on Accessibility for VoxScribe \
(click Open Settings on Home).";

/// Paste the given text into the currently focused app (Notes, Terminal, etc.)
/// by copying it to the clipboard and simulating Cmd+V.
/// If VoxScribe itself is focused, its window is hidden first so the previous app receives the paste.
/// Async so the webview and main thread are not blocked while we wait for focus.
#[tauri::command]
async fn inject_text(app: tauri::AppHandle, text: String) -> Result<(), String> {
  if text.is_empty() {
    return Ok(());
  }
  if !accessibility_trusted() {
    log_line("inject_text: blocked, accessibility not trusted");
    return Err(ACCESSIBILITY_ERROR.to_string());
  }
  let len = text.chars().count();
  let result = tauri::async_runtime::spawn_blocking(move || inject_text_blocking(app, text))
    .await
    .map_err(|e| e.to_string())
    .and_then(|r| r);
  log_line(&format!("inject_text: {len} chars -> {result:?}"));
  result
}

fn inject_text_blocking(app: tauri::AppHandle, text: String) -> Result<(), String> {
  let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
  let saved = clipboard.get_text().ok();
  clipboard.set_text(text.clone()).map_err(|e| e.to_string())?;

  // Only step aside when we have focus; re-showing a background window would steal focus after the paste.
  let main = app.get_webview_window("main");
  let was_focused = main.as_ref().and_then(|w| w.is_focused().ok()).unwrap_or(false);
  if was_focused {
    if let Some(win) = &main {
      let _ = win.hide();
    }
    // Give macOS time to hand focus back to the previous app.
    thread::sleep(Duration::from_millis(100));
  }

  // Synthesize the keystrokes on the main thread (macOS keyboard-layout APIs require it).
  let (tx, rx) = std::sync::mpsc::channel();
  app
    .run_on_main_thread(move || {
      let _ = tx.send(send_paste_shortcut());
    })
    .map_err(|e| e.to_string())?;
  let paste_result = rx.recv().map_err(|e| e.to_string())?;

  // Restore the previous clipboard (and our window) only after the target app has read the paste.
  thread::spawn(move || {
    thread::sleep(Duration::from_millis(400));
    if let Some(previous) = saved {
      if let Ok(mut cb) = arboard::Clipboard::new() {
        // Don't clobber something the user copied in the meantime.
        if cb.get_text().ok().as_deref() == Some(text.as_str()) {
          let _ = cb.set_text(previous);
        }
      }
    }
    if was_focused {
      if let Some(win) = main {
        let _ = win.show();
      }
    }
  });
  paste_result
}

fn send_paste_shortcut() -> Result<(), String> {
  use enigo::{Direction, Enigo, Key, Keyboard, Settings};
  let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
  #[cfg(target_os = "macos")]
  let modifier = Key::Meta;
  #[cfg(not(target_os = "macos"))]
  let modifier = Key::Control;

  // Small delays so macOS registers the modifier (enigo#201). Always release the modifier.
  enigo.key(modifier, Direction::Press).map_err(|e| e.to_string())?;
  thread::sleep(Duration::from_millis(10));
  let click = enigo.key(Key::Unicode('v'), Direction::Click).map_err(|e| e.to_string());
  thread::sleep(Duration::from_millis(5));
  let release = enigo.key(modifier, Direction::Release).map_err(|e| e.to_string());
  click.and(release)
}

// --- Dictionary commands ---
#[tauri::command]
fn dict_list(app: tauri::AppHandle) -> Result<Vec<db::DictionaryWord>, String> {
  let db = app.state::<db::Db>();
  db.list_words()
}

#[tauri::command]
fn dict_add(app: tauri::AppHandle, word: String, word_type: Option<String>) -> Result<db::DictionaryWord, String> {
  let db = app.state::<db::Db>();
  db.add_word(&word, word_type.as_deref().unwrap_or("manual"))
}

#[tauri::command]
fn dict_delete(app: tauri::AppHandle, id: i64) -> Result<(), String> {
  let db = app.state::<db::Db>();
  db.delete_word(id)
}

// --- History commands ---
#[tauri::command]
fn history_list(app: tauri::AppHandle, limit: Option<i64>) -> Result<Vec<db::HistoryEntry>, String> {
  let db = app.state::<db::Db>();
  db.list_history(limit.unwrap_or(200))
}

#[tauri::command]
fn history_add(app: tauri::AppHandle, raw_text: String, edited_text: String, edit_mode: String, source_language: Option<String>) -> Result<db::HistoryEntry, String> {
  let db = app.state::<db::Db>();
  db.add_history(&raw_text, &edited_text, &edit_mode, source_language.as_deref().unwrap_or("en"))
}

#[tauri::command]
fn history_delete(app: tauri::AppHandle, id: i64) -> Result<(), String> {
  let db = app.state::<db::Db>();
  db.delete_history(id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_global_shortcut::Builder::new().build())
    .invoke_handler(tauri::generate_handler![
      exit_app, inject_text, accessibility_trusted, open_accessibility_settings, hotkey_error, log_event,
      start_recording, stop_recording,
      dict_list, dict_add, dict_delete,
      history_list, history_add, history_delete,
    ])
    // Closing the window only hides it, so the hotkey and tray keep working.
    .on_window_event(|window, event| {
      if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window.hide();
      }
    })
    .setup(|app| {
      // macOS: run as "accessory" so we don't steal focus when the user presses the global hotkey
      #[cfg(target_os = "macos")]
      let _ = app.handle().set_activation_policy(tauri::ActivationPolicy::Accessory);

      // Initialize SQLite database
      let app_data = app.path().app_data_dir().map_err(|e| e.to_string())?;
      let database = db::Db::open(app_data).map_err(|e| e.to_string())?;
      app.manage(database);
      app.manage(recorder::Recorder::default());

      // Like other dictation apps, ask for Accessibility up front; macOS adds VoxScribe to the list.
      #[cfg(target_os = "macos")]
      if !accessibility_trusted() {
        ax::prompt();
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      // The menu bar tray icon is created from the frontend (lib/tray.ts).
      let handle = app.handle().clone();
      let registered = app.global_shortcut().on_shortcut("Control+D", move |_app, _shortcut, event| {
        match event.state {
          tauri_plugin_global_shortcut::ShortcutState::Pressed => {
            log_line("hotkey: pressed");
            let _ = handle.emit("start_dictation", ());
          }
          tauri_plugin_global_shortcut::ShortcutState::Released => {
            log_line("hotkey: released");
            let _ = handle.emit("stop_dictation", ());
          }
        }
      });
      // Keep running without the hotkey instead of crashing; Home shows the reason.
      let error = registered.err().map(|e| {
        format!("Ctrl+D is already in use by another app (or another copy of VoxScribe is running). Quit it and reopen VoxScribe. ({e})")
      });
      log_line(&format!(
        "startup: version {} accessibility_trusted={} hotkey={}",
        app.package_info().version,
        accessibility_trusted(),
        error.as_deref().unwrap_or("registered Control+D")
      ));
      app.manage(HotkeyError(std::sync::Mutex::new(error)));
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
