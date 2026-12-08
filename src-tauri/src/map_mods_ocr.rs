//! Map mods on screen: after a map opens, its mod panel sits under the minimap in the top-right corner.
//! One key press captures only that rectangle of the game window (pixels already on screen, no memory
//! reading), Windows OCR reads the lines, and they go to the frontend as the `map-mods-ocr` event.
//! Nothing runs in the background: no timer, no polling, no capture unless the hotkey is pressed.
use crate::reward_ocr::{max_dimension, prepare, recognise, upscale};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};

pub const EVENT: &str = "map-mods-ocr";

/// Key in the app key-value store (`kv` table) that holds the user's saved region.
pub const ROI_KEY: &str = "map-mods-roi";

/// Region of the game client area as fractions (left, top, right, bottom). Default: the mod panel under
/// the minimap at 16:9. Used when no valid region is saved. NEEDS CALIBRATION against a real screenshot.
pub const ROI: Roi = (0.72, 0.10, 0.995, 0.42);

pub type Roi = (f32, f32, f32, f32);

/// One read at a time: a second press while reading is ignored.
static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize)]
pub struct Payload {
    pub lines: Vec<String>,
    pub error: Option<String>,
}

#[derive(Deserialize)]
struct StoredRoi {
    left: f32,
    top: f32,
    right: f32,
    bottom: f32,
}

/// Parses the saved region JSON `{"left":..,"top":..,"right":..,"bottom":..}`. Returns None unless all
/// four fractions are inside 0..1 and the rectangle is not empty.
pub fn parse_roi(text: &str) -> Option<Roi> {
    let stored: StoredRoi = serde_json::from_str(text).ok()?;
    let valid = (0.0..=1.0).contains(&stored.left)
        && (0.0..=1.0).contains(&stored.right)
        && (0.0..=1.0).contains(&stored.top)
        && (0.0..=1.0).contains(&stored.bottom)
        && stored.left < stored.right
        && stored.top < stored.bottom;
    valid.then_some((stored.left, stored.top, stored.right, stored.bottom))
}

/// Reads the saved region from the key-value store, or the default when none is saved or it is invalid.
/// Called once per hotkey press.
fn saved_roi(app: &AppHandle) -> Roi {
    saved_region(app, ROI_KEY).unwrap_or(ROI)
}

/// A region saved by the on-screen picker under `key`, if there is a valid one.
pub fn saved_region(app: &AppHandle, key: &str) -> Option<Roi> {
    let state = app.state::<crate::Shared>();
    let raw = state.lock().ok().and_then(|engine| crate::get(&engine.db, key).ok().flatten());
    raw.as_deref().and_then(parse_roi)
}

/// Collapses spaces, drops lines with fewer than three letters (icons, bullets, noise) and repeats of
/// the line directly above.
pub fn clean_lines(raw: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for line in raw {
        let text = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.chars().filter(|c| c.is_alphabetic()).count() < 3 {
            continue;
        }
        if out.last().map_or(false, |last| *last == text) {
            continue;
        }
        out.push(text);
    }
    out
}

/// The region as (x, y, width, height) inside a game client area of the given size.
pub fn roi_rect(width: i32, height: i32, roi: Roi) -> (i32, i32, i32, i32) {
    let (left, top, right, bottom) = roi;
    let x = (width as f32 * left) as i32;
    let y = (height as f32 * top) as i32;
    let w = ((width as f32 * right) as i32 - x).max(0);
    let h = ((height as f32 * bottom) as i32 - y).max(0);
    (x, y, w, h)
}

/// Captures the region once and reads it.
fn scan(roi: Roi) -> Result<Vec<String>, String> {
    Ok(clean_lines(&read_region(roi)?))
}

/// Captures a region of the game window once and returns every OCR line, numbers-only lines included
/// (spaces collapsed). For lists of figures such as the exchange's market list.
pub fn read_region(roi: Roi) -> Result<Vec<String>, String> {
    let (left, top, width, height) = crate::screen_capture::game_client_rect()?;
    if width < 200 || height < 200 {
        return Err("The game window is too small to read.".into());
    }
    let (x, y, w, h) = roi_rect(width, height, roi);
    if w < 40 || h < 20 {
        return Err("The selected area is too small to read.".into());
    }
    let (cw, ch, mut pixels) = crate::screen_capture::grab(left + x, top + y, w, h)?;
    prepare(&mut pixels);
    // ×2 helps the small panel text; skipped when the result would pass the OCR size limit.
    let factor = if cw * 2 <= max_dimension() && ch * 2 <= max_dimension() { 2 } else { 1 };
    let scaled = upscale(cw, ch, &pixels, factor);
    let lines = recognise(cw * factor, ch * factor, &scaled)?;
    Ok(lines
        .into_iter()
        .map(|line| line.text.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|line| !line.is_empty())
        .collect())
}

/// Hotkey: read the mod panel once and emit the lines as `map-mods-ocr`.
pub fn trigger(app: &AppHandle) {
    if BUSY.swap(true, Ordering::SeqCst) {
        return;
    }
    let roi = saved_roi(app);
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let payload = match scan(roi) {
            Ok(lines) => Payload { lines, error: None },
            Err(error) => Payload { lines: vec![], error: Some(error) },
        };
        BUSY.store(false, Ordering::SeqCst);
        let _ = app.emit(EVENT, payload);
    });
}

/// Transparent window laid over the game for drawing the mod-panel region with the mouse.
pub const PICK_LABEL: &str = "region-pick";

/// "Select on screen": brings the game to the front and lays the picker over its client area, so the
/// player draws the rectangle on the live game picture. Saving is done by the page (same `kv` key).
#[tauri::command]
pub fn region_pick_start(app: AppHandle, target: Option<String>) -> Result<(), String> {
    let window = app
        .get_webview_window(PICK_LABEL)
        .ok_or("Restart Exile Desk to create the region picker window.")?;
    let (left, top, width, height) = crate::screen_capture::game_client_rect()?;
    if width < 200 || height < 200 {
        return Err("The game window is too small. Open Path of Exile 2 first.".into());
    }
    crate::overlay::restore_focus(crate::overlay::find_poe_window());
    let _ = window.set_position(PhysicalPosition::new(left, top));
    let _ = window.set_size(PhysicalSize::new(width as u32, height as u32));
    let _ = window.set_always_on_top(true);
    let _ = window.set_ignore_cursor_events(false);
    window.show().map_err(|error| error.to_string())?;
    let _ = window.set_focus();
    let _ = window.emit("region-pick-start", target.unwrap_or_else(|| "map-mods".into()));
    Ok(())
}

/// Hides the picker and gives the keyboard back to the game.
#[tauri::command]
pub fn region_pick_close(app: AppHandle) {
    if let Some(window) = app.get_webview_window(PICK_LABEL) {
        let _ = window.hide();
    }
    crate::overlay::restore_focus(crate::overlay::find_poe_window());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_lines_trims_collapses_and_drops_noise() {
        let raw = vec![
            "  Map has  2 additional  Modifiers ".to_string(),
            "|".to_string(),
            "Map has 2 additional Modifiers".to_string(),
            "30% increased Rarity".to_string(),
        ];
        assert_eq!(
            clean_lines(&raw),
            vec!["Map has 2 additional Modifiers".to_string(), "30% increased Rarity".to_string()]
        );
    }

    #[test]
    fn roi_rect_sits_in_the_top_right_of_1080p() {
        let (x, y, w, h) = roi_rect(1920, 1080, ROI);
        assert!(x > 1920 / 2);
        assert!(y > 0 && y < 1080 / 2);
        assert!(x + w <= 1920 && y + h <= 1080);
    }

    #[test]
    fn parse_roi_accepts_a_valid_saved_region() {
        let roi = parse_roi(r#"{"left":0.7,"top":0.1,"right":0.99,"bottom":0.4}"#);
        assert_eq!(roi, Some((0.7, 0.1, 0.99, 0.4)));
    }

    #[test]
    fn parse_roi_rejects_empty_inverted_out_of_range_and_garbage() {
        assert_eq!(parse_roi(r#"{"left":0.5,"top":0.1,"right":0.5,"bottom":0.4}"#), None);
        assert_eq!(parse_roi(r#"{"left":0.9,"top":0.1,"right":0.2,"bottom":0.4}"#), None);
        assert_eq!(parse_roi(r#"{"left":-0.1,"top":0.1,"right":0.9,"bottom":0.4}"#), None);
        assert_eq!(parse_roi(r#"{"left":0.1,"top":0.1,"right":1.5,"bottom":0.4}"#), None);
        assert_eq!(parse_roi(r#"{"left":0.1,"top":0.1}"#), None);
        assert_eq!(parse_roi("not json"), None);
    }
}
