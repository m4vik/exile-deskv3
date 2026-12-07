//! Act-Decoder: layout pictures for the zone Client.txt reports, modelled on Exile-UI's decoder.
//!
//! Keys (only while PoE 2 is in front; the hook lives in widescreen.rs):
//! - hold the decoder key: the panel shows while held, and while held 1/2 (4–6) pick a picture,
//!   3 discards the shown pair and shows the next, Q resets the zone;
//! - tap the key (< 250 ms): pin / unpin the panel (stays up, takes the mouse, never the keyboard);
//! - Alt+key: lock / unlock (stays up, click-through and see-through, follows zone changes).
//! Mouse on a pinned or held panel: click = pick, right-click = discard, flip/rotate buttons, wheel = zoom.
//! Optional minimap matching captures the minimap rectangle on show only (screen pixels, no game memory).
use crate::{err, get, put, Shared};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

pub const LABEL: &str = "decoder";
/// Virtual-key code of the decoder key; 0 = off. VK_XBUTTON1/2 (0x05/0x06) mean the mouse side buttons.
pub static KEY: AtomicU32 = AtomicU32::new(0);
const DEFAULT_KEY: u32 = 0x72; // F3
/// Shorter presses are taps (pin/unpin), longer ones are holds (show while held).
pub const TAP_MS: u32 = 250;

static PINNED: AtomicBool = AtomicBool::new(false);
static LOCKED: AtomicBool = AtomicBool::new(false);
/// Whether the panel was up when the current press started (a tap on a pinned panel hides it).
static WAS_UP: AtomicBool = AtomicBool::new(false);
/// The current press was Alt+key (lock): its release does nothing.
static LOCK_PRESS: AtomicBool = AtomicBool::new(false);

/// What the keyboard/mouse hook reports. Encoded in a thread message's lParam (kind) and wParam (value).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    Press,
    PressAlt,
    /// Key released after `held` milliseconds (u32::MAX when other keys were used meanwhile).
    Release(u32),
    /// 1–6, or b'Q'.
    Key(u32),
}

impl Event {
    pub fn encode(self) -> (usize, isize) {
        match self {
            Event::Press => (0, 0),
            Event::PressAlt => (0, 1),
            Event::Release(held) => (held as usize, 2),
            Event::Key(key) => (key as usize, 3),
        }
    }
    pub fn decode(value: usize, kind: isize) -> Self {
        match kind {
            1 => Event::PressAlt,
            2 => Event::Release(value as u32),
            3 => Event::Key(value as u32),
            _ => Event::Press,
        }
    }
}

/// What a release does, given the press length and the panel state. Pure, for tests.
#[derive(Debug, PartialEq, Eq)]
pub enum ReleaseOutcome {
    Keep,
    Hide,
    Pin,
}

pub fn release_outcome(held_ms: u32, was_up: bool, pinned: bool, locked: bool) -> ReleaseOutcome {
    if held_ms < TAP_MS {
        if was_up && (pinned || locked) { ReleaseOutcome::Hide } else { ReleaseOutcome::Pin }
    } else if pinned || locked {
        ReleaseOutcome::Keep
    } else {
        ReleaseOutcome::Hide
    }
}

/// While the key is held, these keys drive the panel instead of the game.
pub fn panel_key(vk: u32) -> Option<u32> {
    match vk {
        0x31..=0x36 => Some(vk - 0x30), // 1–6
        0x51 => Some(u32::from(b'Q')),
        _ => None,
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
    let (left, top, width, height) = crate::screen_capture::game_client_rect().ok()?;
    let own = window.outer_size().ok()?.width as i32;
    Some(PhysicalPosition::new(left + width - own - 16, top + height * 30 / 100))
}

#[cfg(not(windows))]
fn default_position(_: &WebviewWindow) -> Option<PhysicalPosition<i32>> {
    None
}

fn db_get(app: &AppHandle, key: &str) -> Option<String> {
    app.state::<Shared>().lock().ok().and_then(|engine| get(&engine.db, key).ok().flatten())
}

fn place(app: &AppHandle, window: &WebviewWindow) {
    let position = db_get(app, "panel-position-decoder")
        .and_then(|raw| serde_json::from_str::<(i32, i32)>(&raw).ok())
        .filter(|(x, y)| window.monitor_from_point(*x as f64, *y as f64).ok().flatten().is_some())
        .map(|(x, y)| PhysicalPosition::new(x, y))
        .or_else(|| default_position(window));
    if let Some(position) = position {
        let _ = window.set_position(position);
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Mode {
    visible: bool,
    pinned: bool,
    locked: bool,
    /// The key is held right now (hold-to-show).
    held: bool,
}

fn emit_mode(window: &WebviewWindow, visible: bool, held: bool) {
    let _ = window.emit(
        "decoder-mode",
        Mode { visible, pinned: PINNED.load(Ordering::Relaxed), locked: LOCKED.load(Ordering::Relaxed), held },
    );
}

fn show(app: &AppHandle, window: &WebviewWindow) {
    if !crate::bands::is_window_visible(window) {
        crate::bands::forget_hidden();
        place(app, window);
        crate::bands::never_activate(window);
        crate::bands::show_quiet(window);
    }
    // Locked = click-through; otherwise the panel takes clicks (never the keyboard).
    let _ = window.set_ignore_cursor_events(LOCKED.load(Ordering::Relaxed));
}

fn hide(window: &WebviewWindow) {
    PINNED.store(false, Ordering::Relaxed);
    LOCKED.store(false, Ordering::Relaxed);
    crate::bands::hide_window(window);
    emit_mode(window, false, false);
}

/// Runs a hook event. Called from the hook thread; window calls are thread-safe.
pub fn handle(app: &AppHandle, event: Event) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    let up = crate::bands::is_window_visible(&window);
    match event {
        Event::Press => {
            LOCK_PRESS.store(false, Ordering::Relaxed);
            WAS_UP.store(up, Ordering::Relaxed);
            show(app, &window);
            emit_mode(&window, true, true);
            if !up {
                let _ = window.emit("decoder-action", "show");
            }
        }
        Event::PressAlt => {
            LOCK_PRESS.store(true, Ordering::Relaxed);
            let lock = !LOCKED.load(Ordering::Relaxed);
            LOCKED.store(lock, Ordering::Relaxed);
            // Unlocking leaves the panel pinned so it can be clicked; a tap hides it.
            PINNED.store(true, Ordering::Relaxed);
            show(app, &window);
            emit_mode(&window, true, false);
            if !up {
                let _ = window.emit("decoder-action", "show");
            }
        }
        Event::Release(held) => {
            if LOCK_PRESS.swap(false, Ordering::Relaxed) {
                return;
            }
            match release_outcome(held, WAS_UP.load(Ordering::Relaxed), PINNED.load(Ordering::Relaxed), LOCKED.load(Ordering::Relaxed)) {
                ReleaseOutcome::Hide => hide(&window),
                ReleaseOutcome::Pin => {
                    PINNED.store(true, Ordering::Relaxed);
                    emit_mode(&window, true, false);
                }
                ReleaseOutcome::Keep => emit_mode(&window, true, false),
            }
        }
        Event::Key(key) if up => {
            let action = match key {
                1..=6 => format!("pick:{key}"),
                k if k == u32::from(b'Q') => "reset".into(),
                _ => return,
            };
            // 3 means "not these two, next set", as in Exile-UI.
            let action = if action == "pick:3" { "next-set".to_string() } else { action };
            let _ = window.emit("decoder-action", action);
        }
        Event::Key(_) => {}
    }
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
            hide(&window);
        }
    }
    Ok(())
}

/// HUD edit mode: the panel takes the mouse so it can be dragged; leaving it saves the spot.
#[tauri::command]
pub fn decoder_edit(app: AppHandle, edit: bool) -> Result<(), String> {
    let Some(window) = app.get_webview_window(LABEL) else {
        return Ok(());
    };
    window.set_ignore_cursor_events(!edit && LOCKED.load(Ordering::Relaxed)).map_err(err)?;
    if !edit {
        decoder_save_position(app)?;
    }
    Ok(())
}

/// Saves where the panel is (after a drag).
#[tauri::command]
pub fn decoder_save_position(app: AppHandle) -> Result<(), String> {
    let Some(window) = app.get_webview_window(LABEL) else {
        return Ok(());
    };
    let position = window.outer_position().map_err(err)?;
    let state = app.state::<Shared>();
    let engine = state.lock().map_err(err)?;
    put(&engine.db, "panel-position-decoder", &serde_json::to_string(&(position.x, position.y)).map_err(err)?)
}

/// Sizes the panel window to its content (CSS pixels from the page; scaled to physical here).
#[tauri::command]
pub fn decoder_fit(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("Only the decoder panel can do this.".into());
    }
    let scale = window.scale_factor().unwrap_or(1.0);
    let size = PhysicalSize::new((width.clamp(120.0, 2400.0) * scale).round() as u32, (height.clamp(60.0, 2000.0) * scale).round() as u32);
    window.set_size(size).map_err(err)
}

/// The minimap rectangle as fractions of the game client area. None = default spot.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
pub struct Fraction {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Where the minimap is in a game client of `width`×`height`: the calibrated rectangle, or PoE 2's
/// default top-right minimap (a square about a quarter of the height). Works for F2 widescreen too,
/// because the client rectangle is the narrowed game window.
pub fn minimap_rect(width: i32, height: i32, calibrated: Option<Fraction>) -> (i32, i32, i32, i32) {
    if let Some(f) = calibrated.filter(|f| f.w > 0.01 && f.h > 0.01 && f.x >= 0.0 && f.y >= 0.0 && f.x + f.w <= 1.001 && f.y + f.h <= 1.001) {
        let x = (f.x * width as f64).round() as i32;
        let y = (f.y * height as f64).round() as i32;
        return (x, y, ((f.w * width as f64).round() as i32).max(8), ((f.h * height as f64).round() as i32).max(8));
    }
    let side = height * 26 / 100;
    let margin = height / 100;
    (width - side - margin, margin, side, side)
}

/// RGBA pixels (top-down), `out`×`out` area average of a BGRA capture.
fn rgba_resized(width: u32, height: u32, bgra: &[u8], out_w: u32, out_h: u32) -> Vec<u8> {
    let (w, h, ow, oh) = (width as usize, height as usize, out_w.max(1) as usize, out_h.max(1) as usize);
    let mut out = vec![0u8; ow * oh * 4];
    if w == 0 || h == 0 || bgra.len() < w * h * 4 {
        return out;
    }
    for oy in 0..oh {
        let (y0, y1) = (oy * h / oh, ((oy + 1) * h / oh).max(oy * h / oh + 1).min(h));
        for ox in 0..ow {
            let (x0, x1) = (ox * w / ow, ((ox + 1) * w / ow).max(ox * w / ow + 1).min(w));
            let mut sum = [0u32; 3];
            let mut count = 0u32;
            for y in y0..y1 {
                for x in x0..x1 {
                    let i = (y * w + x) * 4;
                    sum[0] += u32::from(bgra[i + 2]);
                    sum[1] += u32::from(bgra[i + 1]);
                    sum[2] += u32::from(bgra[i]);
                    count += 1;
                }
            }
            let o = (oy * ow + ox) * 4;
            for c in 0..3 {
                out[o + c] = (sum[c] / count.max(1)) as u8;
            }
            out[o + 3] = 255;
        }
    }
    out
}

/// 8-byte header (width, height as u32 LE) + RGBA, as an ArrayBuffer for the page.
fn image_response(width: u32, height: u32, rgba: Vec<u8>) -> tauri::ipc::Response {
    let mut bytes = Vec::with_capacity(8 + rgba.len());
    bytes.extend_from_slice(&width.to_le_bytes());
    bytes.extend_from_slice(&height.to_le_bytes());
    bytes.extend(rgba);
    tauri::ipc::Response::new(bytes)
}

fn calibrated(app: &AppHandle) -> Option<Fraction> {
    db_get(app, "decoder-minimap-rect").and_then(|raw| serde_json::from_str(&raw).ok())
}

/// One capture of the minimap, `size`×`size` RGBA. Runs only when the panel opens.
#[tauri::command]
pub fn decoder_capture_minimap(app: AppHandle, size: Option<u32>) -> Result<tauri::ipc::Response, String> {
    let (left, top, width, height) = crate::screen_capture::game_client_rect()?;
    let (x, y, w, h) = minimap_rect(width, height, calibrated(&app));
    let (cw, ch, pixels) = crate::screen_capture::grab(left + x, top + y, w, h)?;
    let size = size.unwrap_or(96).clamp(32, 256);
    Ok(image_response(size, size, rgba_resized(cw, ch, &pixels, size, size)))
}

/// The whole game client, about 960 px wide, for drawing the minimap rectangle in settings.
#[tauri::command]
pub fn decoder_capture_game() -> Result<tauri::ipc::Response, String> {
    let (left, top, width, height) = crate::screen_capture::game_client_rect()?;
    let (cw, ch, pixels) = crate::screen_capture::grab(left, top, width, height)?;
    let out_w = cw.min(960);
    let out_h = ((ch as u64 * out_w as u64) / cw.max(1) as u64).max(1) as u32;
    Ok(image_response(out_w, out_h, rgba_resized(cw, ch, &pixels, out_w, out_h)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taps_pin_and_unpin_holds_show_while_held() {
        assert_eq!(release_outcome(100, false, false, false), ReleaseOutcome::Pin);
        assert_eq!(release_outcome(100, true, true, false), ReleaseOutcome::Hide);
        assert_eq!(release_outcome(100, true, false, true), ReleaseOutcome::Hide);
        assert_eq!(release_outcome(900, false, false, false), ReleaseOutcome::Hide);
        assert_eq!(release_outcome(900, true, true, false), ReleaseOutcome::Keep);
        assert_eq!(release_outcome(u32::MAX, false, false, false), ReleaseOutcome::Hide);
    }

    #[test]
    fn events_round_trip_and_panel_keys() {
        for event in [Event::Press, Event::PressAlt, Event::Release(321), Event::Key(2), Event::Key(u32::from(b'Q'))] {
            let (value, kind) = event.encode();
            assert_eq!(Event::decode(value, kind), event);
        }
        assert_eq!(panel_key(0x31), Some(1));
        assert_eq!(panel_key(0x33), Some(3));
        assert_eq!(panel_key(0x51), Some(u32::from(b'Q')));
        assert_eq!(panel_key(0x57), None); // W stays with the game
        assert!(allowed_key(0x72) && allowed_key(0x05) && !allowed_key(0x57));
    }

    #[test]
    fn minimap_rect_defaults_top_right_and_uses_calibration() {
        assert_eq!(minimap_rect(2560, 1440, None), (2560 - 374 - 14, 14, 374, 374));
        let f = Fraction { x: 0.5, y: 0.25, w: 0.25, h: 0.5 };
        assert_eq!(minimap_rect(1000, 800, Some(f)), (500, 200, 250, 400));
        let bad = Fraction { x: 0.9, y: 0.0, w: 0.5, h: 0.5 };
        assert_eq!(minimap_rect(1000, 1000, Some(bad)), (1000 - 260 - 10, 10, 260, 260));
    }

    #[test]
    fn rgba_resize_swaps_channels() {
        let bgra = [10, 20, 30, 255];
        assert_eq!(rgba_resized(1, 1, &bgra, 1, 1), vec![30, 20, 10, 255]);
    }
}
