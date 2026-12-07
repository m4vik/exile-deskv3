//! Act-Decoder: a small click-through panel over the game that shows layout examples or the
//! layout-reading rule for the zone Client.txt reports. Driven by one key while PoE 2 is in front:
//! the key toggles it, Alt+key shows the next identifier or example, Alt+Shift+key the previous one,
//! Ctrl+key the next exact layout of the current identifier.
//! Nothing here reads game memory: the zone comes from Client.txt, the pictures ship with the app.
use crate::{err, get, put, Shared};
use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow};

pub const LABEL: &str = "decoder";
/// Virtual-key code of the decoder key; 0 = off. VK_XBUTTON1/2 (0x05/0x06) mean the mouse side buttons.
pub static KEY: AtomicU32 = AtomicU32::new(0);
const DEFAULT_KEY: u32 = 0x72; // F3

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Toggle = 0,
    Next = 1,
    Prev = 2,
    /// Next exact layout of the current identifier.
    Layout = 3,
}

impl From<isize> for Action {
    fn from(value: isize) -> Self {
        match value {
            1 => Action::Next,
            2 => Action::Prev,
            3 => Action::Layout,
            _ => Action::Toggle,
        }
    }
}

/// Which action a press means, from the modifiers held with it.
pub fn action_for(alt: bool, shift: bool, ctrl: bool) -> Action {
    match (alt, shift, ctrl) {
        (true, false, false) => Action::Next,
        (true, true, _) => Action::Prev,
        (false, _, true) => Action::Layout,
        _ => Action::Toggle,
    }
}

pub fn enabled(db: &rusqlite::Connection) -> bool {
    get(db, "decoder-enabled").ok().flatten().map_or(true, |value| value != "0")
}

pub fn init(db: &rusqlite::Connection) -> Result<(), String> {
    let key = if enabled(db) {
        get(db, "decoder-key")?.and_then(|value| value.parse().ok()).unwrap_or(DEFAULT_KEY)
    } else {
        0
    };
    KEY.store(key, Ordering::Relaxed);
    Ok(())
}

/// Default spot: right edge of the game, under the minimap.
#[cfg(windows)]
fn default_position(window: &WebviewWindow) -> Option<PhysicalPosition<i32>> {
    use windows_sys::Win32::{Foundation::RECT, UI::WindowsAndMessaging::GetWindowRect};
    let game = crate::overlay::find_poe_window();
    if game == 0 {
        return None;
    }
    let mut rect = RECT::default();
    if unsafe { GetWindowRect(game as _, &mut rect) } == 0 {
        return None;
    }
    let width = window.outer_size().ok()?.width as i32;
    let height = rect.bottom - rect.top;
    Some(PhysicalPosition::new(rect.right - width - 16, rect.top + height * 30 / 100))
}

#[cfg(not(windows))]
fn default_position(_: &WebviewWindow) -> Option<PhysicalPosition<i32>> {
    None
}

fn place(app: &AppHandle, window: &WebviewWindow) {
    let saved = app.state::<Shared>().lock().ok().and_then(|engine| get(&engine.db, "panel-position-decoder").ok().flatten());
    let position = saved
        .and_then(|raw| serde_json::from_str::<(i32, i32)>(&raw).ok())
        .filter(|(x, y)| window.monitor_from_point(*x as f64, *y as f64).ok().flatten().is_some())
        .map(|(x, y)| PhysicalPosition::new(x, y))
        .or_else(|| default_position(window));
    if let Some(position) = position {
        let _ = window.set_position(position);
    }
}

/// Runs a key action. Called from the keyboard hook thread; window calls are thread-safe.
pub fn handle(app: &AppHandle, action: Action) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    let visible = crate::bands::is_window_visible(&window);
    if action == Action::Toggle && visible {
        crate::bands::hide_window(&window);
        return;
    }
    if !visible {
        crate::bands::forget_hidden();
        place(app, &window);
        crate::bands::never_activate(&window);
        let _ = window.set_ignore_cursor_events(true);
        crate::bands::show_quiet(&window);
    }
    let name = match action {
        Action::Toggle => "show",
        Action::Next => "next",
        Action::Prev => "prev",
        Action::Layout => "layout",
    };
    let _ = window.emit("decoder-action", name);
}

#[derive(Serialize)]
pub struct DecoderSettings {
    enabled: bool,
    key: u32,
    /// The decoder window is created at start-up only when enabled; switching it on needs a restart.
    window: bool,
}

#[tauri::command]
pub fn decoder_settings(app: AppHandle) -> Result<DecoderSettings, String> {
    let state = app.state::<Shared>();
    let engine = state.lock().map_err(err)?;
    let key = get(&engine.db, "decoder-key")?.and_then(|value| value.parse().ok()).unwrap_or(DEFAULT_KEY);
    Ok(DecoderSettings { enabled: enabled(&engine.db), key, window: app.get_webview_window(LABEL).is_some() })
}

/// Keys that are safe to take while the game is in front: F3–F12, the mouse side buttons, and ` (backquote).
fn allowed_key(key: u32) -> bool {
    matches!(key, 0x05 | 0x06 | 0x72..=0x7B | 0xC0)
}

#[tauri::command]
pub fn set_decoder(app: AppHandle, enabled: bool, key: u32) -> Result<(), String> {
    if !allowed_key(key) {
        return Err("Pick F3–F12, a mouse side button or the ` key.".into());
    }
    {
        let state = app.state::<Shared>();
        let engine = state.lock().map_err(err)?;
        put(&engine.db, "decoder-enabled", if enabled { "1" } else { "0" })?;
        put(&engine.db, "decoder-key", &key.to_string())?;
    }
    KEY.store(if enabled { key } else { 0 }, Ordering::Relaxed);
    #[cfg(windows)]
    crate::widescreen::mouse_buttons_changed();
    if !enabled {
        if let Some(window) = app.get_webview_window(LABEL) {
            crate::bands::hide_window(&window);
        }
    }
    Ok(())
}

/// Edit mode: the panel takes the mouse so it can be dragged; leaving it saves the spot.
#[tauri::command]
pub fn decoder_edit(app: AppHandle, edit: bool) -> Result<(), String> {
    let Some(window) = app.get_webview_window(LABEL) else {
        return Ok(());
    };
    window.set_ignore_cursor_events(!edit).map_err(err)?;
    if !edit {
        let position = window.outer_position().map_err(err)?;
        let state = app.state::<Shared>();
        let engine = state.lock().map_err(err)?;
        put(&engine.db, "panel-position-decoder", &serde_json::to_string(&(position.x, position.y)).map_err(err)?)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn modifiers_pick_the_action() {
        assert_eq!(action_for(false, false, false), Action::Toggle);
        assert_eq!(action_for(true, false, false), Action::Next);
        assert_eq!(action_for(true, true, false), Action::Prev);
        assert_eq!(action_for(false, false, true), Action::Layout);
        assert_eq!(Action::from(3), Action::Layout);
        assert_eq!(Action::from(Action::Next as isize), Action::Next);
        assert!(allowed_key(0x72) && allowed_key(0x05) && allowed_key(0xC0));
        assert!(!allowed_key(0x57)); // W
    }
}
