//! Vaal Street: a panel next to the in-game Currency Exchange, modelled on Exile-UI's module of the
//! same name, plus a "flip ideas" window. While the panel is open (hotkey toggles it) low-level hooks
//! watch only the player's own input on a few spots of the exchange window:
//! - left click on an amount box: the game focuses the box, we copy its number (Ctrl+A, Ctrl+C) into
//!   the panel;
//! - right click on an amount box: the panel's number is typed into the box (Ctrl+A, digits);
//! - left click on the order button: the panel logs the trade, with the two item names read on screen;
//! - holding Alt hides our windows; Alt+R reads the game's "Available / Competing trades" tables and
//!   the two item names once (OCR) for flips.
//! Clicks and keys reach the game unchanged except R while Alt is held. Space is never touched: the
//! game rolls on it. Nothing is read or sent while the panel is closed; every action follows one input
//! of the player.
use crate::reward_ocr::{max_dimension, prepare, recognise, recognise_words, upscale};
use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicBool, AtomicU32, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

pub const LABEL: &str = "vaal-street";
pub const IDEAS_LABEL: &str = "vaal-ideas";

/// A screen rectangle: left, top, width, height in physical pixels.
pub type Rect = (i32, i32, i32, i32);
/// A window position relative to the exchange window's top-left corner, in game-client heights.
pub type Offset = (f64, f64);

/// The exchange window and the spots we use on it, for a game client area (left, top, width, height).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Layout {
    /// The exchange window itself.
    pub exchange: Rect,
    pub want: Rect,
    pub have: Rect,
    pub order: Rect,
    /// Where the game draws "Available trades" and "Competing trades" while Alt is held.
    pub tables: Rect,
    /// The item names in the "I want" and "I have" fields (text only, icons left out).
    pub want_name: Rect,
    pub have_name: Rect,
    /// Client height, the unit of every proportion here.
    pub unit: f64,
}

/// Proportions follow Exile-UI's PoE 2 exchange layout, which scales with the client height, checked
/// against screenshots of the exchange at 2.4:1. With the inventory open the exchange window sits left
/// of centre; closed, it is centred.
pub fn layout(client: Rect, inventory: bool) -> Layout {
    let (left, top, width, height) = client;
    let h = height as f64;
    let w_ui = h * 0.725;
    let shift = if inventory { h * 0.3083 } else { 0.0 };
    let x0 = left as f64 + width as f64 / 2.0 - w_ui / 2.0 - shift;
    let y0 = top as f64 + h * 0.1055;
    let box_w = h * 0.069;
    let box_h = h / 40.0;
    let gap = h * 0.1;
    let want_x = x0 + h * 0.2444;
    let boxes_y = y0 + h * 0.1069;
    let r = |x: f64, y: f64, w: f64, h: f64| (x.round() as i32, y.round() as i32, w.round() as i32, h.round() as i32);
    Layout {
        exchange: r(x0, y0, w_ui, h * 0.8),
        want: r(want_x, boxes_y, box_w, box_h),
        have: r(want_x + box_w + gap - 1.0, boxes_y, box_w, box_h),
        order: r(x0 + h * 0.2819, y0 + h * 0.176, h * 0.1625, h * 0.0375),
        tables: r(x0 + h * 0.265, y0 + h * 0.035, h * 0.22, h * 0.50),
        want_name: r(x0 + h * 0.056, boxes_y - h * 0.004, h * 0.18, box_h + h * 0.008),
        have_name: r(x0 + h * 0.528, boxes_y - h * 0.004, h * 0.165, box_h + h * 0.008),
        unit: h,
    }
}

/// Where the panel goes until the player drags it: left of the exchange window, level with its
/// boxes, when there is room; otherwise over the empty lower part of the exchange window.
pub fn default_panel_offset(client: Rect, spots: &Layout, panel_width: i32) -> Offset {
    let room = spots.exchange.0 - client.0;
    if room >= panel_width + 12 {
        (-(panel_width as f64 + 8.0) / spots.unit, 0.08)
    } else {
        (0.03, 0.52)
    }
}

/// Screen position for a window `size` at `offset` from the exchange window, kept inside the client.
pub fn position_at(client: Rect, spots: &Layout, offset: Offset, size: (i32, i32)) -> (i32, i32) {
    let x = spots.exchange.0 as f64 + offset.0 * spots.unit;
    let y = spots.exchange.1 as f64 + offset.1 * spots.unit;
    let max_x = (client.0 + client.2 - size.0).max(client.0);
    let max_y = (client.1 + client.3 - size.1).max(client.1);
    ((x.round() as i32).clamp(client.0, max_x), (y.round() as i32).clamp(client.1, max_y))
}

/// The offset of a window at screen `position` from the exchange window.
pub fn offset_of(spots: &Layout, position: (i32, i32)) -> Offset {
    let round = |value: f64| (value * 10_000.0).round() / 10_000.0;
    (round((position.0 - spots.exchange.0) as f64 / spots.unit), round((position.1 - spots.exchange.1) as f64 / spots.unit))
}

fn inside(rect: Rect, x: i32, y: i32) -> bool {
    x >= rect.0 && y >= rect.1 && x < rect.0 + rect.2 && y < rect.1 + rect.3
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Target {
    Want,
    Have,
    Order,
}

pub fn hit(layout: &Layout, x: i32, y: i32) -> Option<Target> {
    if inside(layout.want, x, y) {
        Some(Target::Want)
    } else if inside(layout.have, x, y) {
        Some(Target::Have)
    } else if inside(layout.order, x, y) {
        Some(Target::Order)
    } else {
        None
    }
}

/// Whole number in what the game copied from an amount box ("1,250" → 1250), or None.
pub fn parse_amount(text: &str) -> Option<u64> {
    let digits: String = text.trim().chars().filter(|c| !matches!(c, ',' | ' ' | '\u{a0}' | '.')).collect();
    if digits.is_empty() || digits.len() > 9 || !digits.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    digits.parse().ok()
}

#[derive(Clone, Serialize)]
struct FieldPayload {
    side: &'static str,
    value: u64,
}

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct NamesPayload {
    want_name: String,
    have_name: String,
}

/// A word of the market tables, its box in client heights from the exchange window's corner.
#[derive(Clone, Serialize)]
pub struct MarketWord {
    text: String,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MarketPayload {
    words: Vec<MarketWord>,
    /// Every OCR pass of the tables (`words` is the richest one); the page keeps the best rows per table.
    passes: Vec<Vec<MarketWord>>,
    want_name: String,
    have_name: String,
    error: Option<String>,
    /// The tables read as a grid (rows, column line, titles), with the capture for the diagnostic view.
    grid: Option<crate::market_grid_read::GridRead>,
    /// The tables area came from the player's calibration.
    calibrated: bool,
}

/// Areas the player drew on a frozen capture, relative to the exchange window's top-left corner in
/// client heights (x, y, width, height), so they follow the exchange when the inventory opens.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Calibration {
    pub tables: (f64, f64, f64, f64),
    pub want_name: Option<(f64, f64, f64, f64)>,
    pub have_name: Option<(f64, f64, f64, f64)>,
}

pub const CALIBRATION_KEY: &str = "vaal-street-calibration";
static CALIBRATION: Mutex<Option<Calibration>> = Mutex::new(None);
/// The next Alt+R freezes the game picture for calibrating instead of reading the market.
static CALIBRATING: AtomicBool = AtomicBool::new(false);
/// The frozen picture: client rectangle, the built-in layout then, and BGRA pixels.
static FROZEN: Mutex<Option<(Rect, Layout, u32, u32, Vec<u8>)>> = Mutex::new(None);

/// A calibrated area (exchange-relative) on screen.
fn place_area(spots: &Layout, area: (f64, f64, f64, f64)) -> Rect {
    let (x, y, w, h) = area;
    let u = spots.unit;
    (
        (spots.exchange.0 as f64 + x * u).round() as i32,
        (spots.exchange.1 as f64 + y * u).round() as i32,
        (w * u).round().max(1.0) as i32,
        (h * u).round().max(1.0) as i32,
    )
}

/// A screen rectangle as an exchange-relative area.
fn area_of(spots: &Layout, rect: Rect) -> (f64, f64, f64, f64) {
    let u = spots.unit;
    let round = |value: f64| (value * 100_000.0).round() / 100_000.0;
    (
        round((rect.0 - spots.exchange.0) as f64 / u),
        round((rect.1 - spots.exchange.1) as f64 / u),
        round(rect.2 as f64 / u),
        round(rect.3 as f64 / u),
    )
}

/// The layout with the player's calibrated areas in place of the built-in ones.
pub fn calibrated(mut spots: Layout, calibration: Option<Calibration>) -> Layout {
    if let Some(c) = calibration {
        spots.tables = place_area(&spots, c.tables);
        if let Some(area) = c.want_name {
            spots.want_name = place_area(&spots, area);
        }
        if let Some(area) = c.have_name {
            spots.have_name = place_area(&spots, area);
        }
    }
    spots
}

fn load_calibration(app: &AppHandle) -> Option<Calibration> {
    let state = app.state::<crate::Shared>();
    let raw = state.lock().ok().and_then(|engine| crate::get(&engine.db, CALIBRATION_KEY).ok().flatten());
    let value = raw.and_then(|text| serde_json::from_str::<Calibration>(&text).ok());
    if let Ok(mut slot) = CALIBRATION.lock() {
        *slot = value;
    }
    value
}

#[derive(Clone, Copy, Deserialize, Serialize, Debug)]
pub struct Fraction {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}

fn rect_of_fraction(client: Rect, f: Fraction) -> Option<Rect> {
    let ok = |v: f64| (0.0..=1.0).contains(&v);
    if !(ok(f.left) && ok(f.top) && ok(f.right) && ok(f.bottom) && f.left < f.right && f.top < f.bottom) {
        return None;
    }
    let x = client.0 + (f.left * client.2 as f64).round() as i32;
    let y = client.1 + (f.top * client.3 as f64).round() as i32;
    let w = ((f.right - f.left) * client.2 as f64).round() as i32;
    let h = ((f.bottom - f.top) * client.3 as f64).round() as i32;
    (w >= 8 && h >= 8).then_some((x, y, w, h))
}

fn fraction_of_rect(client: Rect, r: Rect) -> Fraction {
    let fx = |v: i32| ((v - client.0) as f64 / client.2 as f64).clamp(0.0, 1.0);
    let fy = |v: i32| ((v - client.1) as f64 / client.3 as f64).clamp(0.0, 1.0);
    Fraction { left: fx(r.0), top: fy(r.1), right: fx(r.0 + r.2), bottom: fy(r.1 + r.3) }
}

/// The panel's "Calibrate" button: the next Alt+R freezes the game picture and opens the area picker.
#[tauri::command]
pub fn vaal_street_calibrate(app: AppHandle) -> Result<(), String> {
    if !OPEN.load(Ordering::SeqCst) {
        return Err("Open the Vaal Street panel in game first (its hotkey), then calibrate.".into());
    }
    CALIBRATING.store(true, Ordering::SeqCst);
    let _ = app.emit("vaal-street-calibrating", true);
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Frozen {
    image: String,
    width: u32,
    height: u32,
    tables: Fraction,
    want_name: Fraction,
    have_name: Fraction,
    calibrated: bool,
}

/// The frozen game picture for the picker, with the areas in use now (client fractions).
#[tauri::command]
pub async fn vaal_street_frozen() -> Result<Frozen, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let frozen = FROZEN.lock().map_err(|e| e.to_string())?;
        let (client, spots, w, h, pixels) = frozen.as_ref().ok_or("Nothing captured yet: hold Alt over the exchange and press R.")?;
        let calibration = CALIBRATION.lock().ok().and_then(|c| *c);
        let spots = calibrated(*spots, calibration);
        Ok(Frozen {
            image: crate::market_grid_read::png_data_url(*w, *h, pixels, true),
            width: *w,
            height: *h,
            tables: fraction_of_rect(*client, spots.tables),
            want_name: fraction_of_rect(*client, spots.want_name),
            have_name: fraction_of_rect(*client, spots.have_name),
            calibrated: calibration.is_some(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Crops the frozen picture (client fractions) to BGRA pixels.
fn frozen_crop(area: Fraction) -> Result<(u32, u32, Vec<u8>), String> {
    let frozen = FROZEN.lock().map_err(|e| e.to_string())?;
    let (client, _, w, h, pixels) = frozen.as_ref().ok_or("Nothing captured yet.")?;
    let rect = rect_of_fraction(*client, area).ok_or("Draw a bigger rectangle.")?;
    let (x0, y0) = (((rect.0 - client.0).max(0) as u32).min(*w), ((rect.1 - client.1).max(0) as u32).min(*h));
    let (cw, ch) = ((rect.2 as u32).min(w - x0), (rect.3 as u32).min(h - y0));
    if cw < 8 || ch < 8 {
        return Err("Draw a bigger rectangle.".into());
    }
    let mut out = Vec::with_capacity((cw * ch * 4) as usize);
    for y in y0..y0 + ch {
        let start = ((y * w + x0) * 4) as usize;
        out.extend_from_slice(&pixels[start..start + (cw * 4) as usize]);
    }
    Ok((cw, ch, out))
}

/// Reads the tables in an area of the frozen picture, with the grid it found (the picker's preview).
#[tauri::command]
pub async fn vaal_street_test_tables(tables: Fraction) -> Result<crate::market_grid_read::GridRead, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (w, h, pixels) = frozen_crop(tables)?;
        crate::market_grid_read::read(w, h, &pixels, true)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Saves the areas drawn on the frozen picture (client fractions).
#[tauri::command]
pub fn vaal_street_save_calibration(app: AppHandle, tables: Fraction, want_name: Option<Fraction>, have_name: Option<Fraction>) -> Result<Calibration, String> {
    let (client, spots) = {
        let frozen = FROZEN.lock().map_err(|e| e.to_string())?;
        let (client, spots, ..) = frozen.as_ref().ok_or("Nothing captured yet.")?;
        (*client, *spots)
    };
    let area = |f: Fraction| rect_of_fraction(client, f).map(|r| area_of(&spots, r));
    let calibration = Calibration {
        tables: area(tables).ok_or("Draw the tables area again: it is too small.")?,
        want_name: want_name.and_then(area),
        have_name: have_name.and_then(area),
    };
    let text = serde_json::to_string(&calibration).map_err(|e| e.to_string())?;
    {
        let state = app.state::<crate::Shared>();
        let engine = state.lock().map_err(|e| e.to_string())?;
        crate::put(&engine.db, CALIBRATION_KEY, &text)?;
    }
    if let Ok(mut slot) = CALIBRATION.lock() {
        *slot = Some(calibration);
    }
    if OPEN.load(Ordering::SeqCst) {
        place(&app);
    }
    let _ = app.emit("vaal-street-calibrated", true);
    Ok(calibration)
}

/// Back to the built-in areas.
#[tauri::command]
pub fn vaal_street_reset_calibration(app: AppHandle) -> Result<(), String> {
    {
        let state = app.state::<crate::Shared>();
        let engine = state.lock().map_err(|e| e.to_string())?;
        crate::put(&engine.db, CALIBRATION_KEY, "null")?;
    }
    if let Ok(mut slot) = CALIBRATION.lock() {
        *slot = None;
    }
    if OPEN.load(Ordering::SeqCst) {
        place(&app);
    }
    let _ = app.emit("vaal-street-calibrated", false);
    Ok(())
}

/// Alt+R while calibrating: freeze the whole game picture (tables showing) and open the picker over it.
fn freeze(app: &AppHandle) {
    let Ok(client) = crate::screen_capture::game_client_rect() else {
        let _ = app.emit("vaal-street-error", "Path of Exile 2 is not running.");
        return;
    };
    match crate::screen_capture::grab(client.0, client.1, client.2, client.3) {
        Ok((w, h, pixels)) => {
            if let Ok(mut slot) = FROZEN.lock() {
                // The built-in layout: new areas are stored relative to its exchange window.
                *slot = Some((client, layout(client, INVENTORY.load(Ordering::SeqCst)), w, h, pixels));
            }
            let _ = app.emit("vaal-street-calibrating", false);
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Err(error) = crate::map_mods_ocr::region_pick_start(handle.clone(), Some("vaal-street".into())) {
                    let _ = handle.emit("vaal-street-error", error);
                }
            });
        }
        Err(error) => {
            let _ = app.emit("vaal-street-error", error);
        }
    }
}

#[derive(Clone, Copy)]
struct Placement {
    offset: Option<Offset>,
    /// Physical size the page asked for.
    size: (i32, i32),
}

static LAYOUT: Mutex<Option<Layout>> = Mutex::new(None);
/// Numbers the panel wants typed into the boxes on a right click: want, have.
static VALUES: Mutex<(u64, u64)> = Mutex::new((0, 0));
static OPEN: AtomicBool = AtomicBool::new(false);
static IDEAS_OPEN: AtomicBool = AtomicBool::new(false);
static INVENTORY: AtomicBool = AtomicBool::new(true);
static PANEL: Mutex<Placement> = Mutex::new(Placement { offset: None, size: (330, 300) });
static IDEAS: Mutex<Placement> = Mutex::new(Placement { offset: None, size: (360, 440) });
/// Window position when a drag started.
static DRAG_START: Mutex<Option<(i32, i32)>> = Mutex::new(None);
static HOOK_THREAD: AtomicU32 = AtomicU32::new(0);

fn placement(label: &str) -> Option<&'static Mutex<Placement>> {
    match label {
        LABEL => Some(&PANEL),
        IDEAS_LABEL => Some(&IDEAS),
        _ => None,
    }
}

/// The panel keeps the hook informed of its numbers, for typing them into the game.
#[tauri::command]
pub fn vaal_street_values(want: u64, have: u64) {
    if let Ok(mut values) = VALUES.lock() {
        *values = (want.min(999_999_999), have.min(999_999_999));
    }
}

/// Inventory open or closed (moves the exchange window and everything placed relative to it).
#[tauri::command]
pub fn vaal_street_layout(app: AppHandle, inventory: bool) {
    INVENTORY.store(inventory, Ordering::SeqCst);
    if OPEN.load(Ordering::SeqCst) {
        place(&app);
    }
}

/// A Vaal Street window reports the size of its content (CSS pixels) and its saved position.
#[tauri::command]
pub fn vaal_street_fit(app: AppHandle, window: WebviewWindow, width: f64, height: f64, offset: Option<Offset>) {
    let Some(slot) = placement(window.label()) else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let size = ((width * scale).round().clamp(200.0, 2000.0) as i32, (height * scale).round().clamp(60.0, 2000.0) as i32);
    if let Ok(mut current) = slot.lock() {
        current.size = size;
        if offset.is_some() {
            current.offset = offset;
        }
    }
    let _ = window.set_size(PhysicalSize::new(size.0 as u32, size.1 as u32));
    if OPEN.load(Ordering::SeqCst) {
        place(&app);
    }
}

/// Dragging a window by its header: "start", then "move" with the pointer's offset from where it
/// started (CSS pixels), then "end", which returns the new position to save.
#[tauri::command]
pub fn vaal_street_drag(window: WebviewWindow, phase: String, dx: f64, dy: f64) -> Option<Offset> {
    let slot = placement(window.label())?;
    let scale = window.scale_factor().unwrap_or(1.0);
    match phase.as_str() {
        "start" => {
            let position = window.outer_position().ok()?;
            *DRAG_START.lock().ok()? = Some((position.x, position.y));
            None
        }
        "move" => {
            let (x, y) = (*DRAG_START.lock().ok()?)?;
            let _ = window.set_position(PhysicalPosition::new(x + (dx * scale).round() as i32, y + (dy * scale).round() as i32));
            None
        }
        _ => {
            DRAG_START.lock().ok()?.take();
            let position = window.outer_position().ok()?;
            let spots = (*LAYOUT.lock().ok()?)?;
            let offset = offset_of(&spots, (position.x, position.y));
            slot.lock().ok()?.offset = Some(offset);
            Some(offset)
        }
    }
}

/// Opens or closes the flip ideas window; returns whether it is open.
#[tauri::command]
pub fn vaal_ideas_toggle(app: AppHandle) -> bool {
    let Some(window) = app.get_webview_window(IDEAS_LABEL) else {
        return false;
    };
    if IDEAS_OPEN.swap(false, Ordering::SeqCst) {
        crate::bands::hide_window(&window);
        let _ = app.emit("vaal-ideas-state", false);
        return false;
    }
    IDEAS_OPEN.store(true, Ordering::SeqCst);
    crate::bands::never_activate(&window);
    place(&app);
    let _ = app.emit("vaal-ideas-open", ());
    let _ = app.emit("vaal-ideas-state", true);
    crate::bands::show_quiet(&window);
    true
}

/// Closes the panel (its ✕ button or Esc) and gives the keyboard back to the game.
#[tauri::command]
pub fn vaal_street_close(app: AppHandle) {
    close(&app);
    crate::bands::return_to_game();
}

fn close(app: &AppHandle) {
    OPEN.store(false, Ordering::SeqCst);
    IDEAS_OPEN.store(false, Ordering::SeqCst);
    stop_hook();
    for label in [LABEL, IDEAS_LABEL] {
        if let Some(window) = app.get_webview_window(label) {
            crate::bands::hide_window(&window);
        }
    }
}

/// Positions the panel, the ideas window and the click targets for the current game window; false
/// when there is no game.
fn place(app: &AppHandle) -> bool {
    let Ok(client) = crate::screen_capture::game_client_rect() else {
        return false;
    };
    if client.3 < 400 {
        return false;
    }
    let calibration = CALIBRATION.lock().ok().and_then(|c| *c);
    let spots = calibrated(layout(client, INVENTORY.load(Ordering::SeqCst)), calibration);
    if let Ok(mut saved) = LAYOUT.lock() {
        *saved = Some(spots);
    }
    let panel = PANEL.lock().map(|value| *value).unwrap_or(Placement { offset: None, size: (330, 300) });
    let panel_offset = panel.offset.unwrap_or_else(|| default_panel_offset(client, &spots, panel.size.0));
    let panel_at = position_at(client, &spots, panel_offset, panel.size);
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.set_position(PhysicalPosition::new(panel_at.0, panel_at.1));
    }
    if IDEAS_OPEN.load(Ordering::SeqCst) {
        let ideas = IDEAS.lock().map(|value| *value).unwrap_or(Placement { offset: None, size: (360, 440) });
        // Until dragged: under the panel, or beside it when there is no room below.
        let offset = ideas.offset.unwrap_or_else(|| {
            let below = panel_at.1 + panel.size.1 + 8;
            let at = if below + ideas.size.1 <= client.1 + client.3 {
                (panel_at.0, below)
            } else if panel_at.0 + panel.size.0 + 8 + ideas.size.0 <= client.0 + client.2 {
                (panel_at.0 + panel.size.0 + 8, panel_at.1)
            } else {
                (panel_at.0 - ideas.size.0 - 8, panel_at.1)
            };
            offset_of(&spots, at)
        });
        let at = position_at(client, &spots, offset, ideas.size);
        if let Some(window) = app.get_webview_window(IDEAS_LABEL) {
            let _ = window.set_position(PhysicalPosition::new(at.0, at.1));
        }
    }
    true
}

/// Hotkey: open the panel next to the exchange window, or close it.
pub fn toggle(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    if OPEN.load(Ordering::SeqCst) {
        close(app);
        return;
    }
    load_calibration(app);
    CALIBRATING.store(false, Ordering::SeqCst);
    if !place(app) {
        let _ = app.emit("vaal-street-error", "Path of Exile 2 is not running.");
        return;
    }
    crate::bands::never_activate(&window);
    OPEN.store(true, Ordering::SeqCst);
    start_hook(app.clone());
    let _ = window.emit("vaal-street-open", ());
    crate::bands::show_quiet(&window);
}

/// Captures a screen rectangle, scaled up for small text (×3 at most, within the OCR size limit).
fn grab_scaled(rect: Rect) -> Result<(u32, u32, u32, Vec<u8>), String> {
    let (x, y, w, h) = rect;
    if w < 8 || h < 8 {
        return Err("The game window is too small to read.".into());
    }
    let (cw, ch, mut pixels) = crate::screen_capture::grab(x, y, w, h)?;
    prepare(&mut pixels);
    let limit = max_dimension();
    let factor = (1..=3).rev().find(|f| cw * f <= limit && ch * f <= limit).unwrap_or(1);
    Ok((cw * factor, ch * factor, factor, upscale(cw, ch, &pixels, factor)))
}

/// Text in one item name field; empty when nothing reads.
/// A second, hard-contrast try when the first read gives almost no letters (coloured names on a bright icon).
fn read_name(rect: Rect) -> String {
    let join = |lines: Vec<crate::reward_ocr::Line>| {
        lines.into_iter().map(|line| line.text).collect::<Vec<_>>().join(" ").split_whitespace().collect::<Vec<_>>().join(" ")
    };
    let letters = |text: &str| text.chars().filter(|c| c.is_alphabetic()).count();
    let first = grab_scaled(rect).and_then(|(w, h, _, pixels)| recognise(w, h, &pixels)).map(join).unwrap_or_default();
    if letters(&first) >= 4 {
        return first;
    }
    let (x, y, w, h) = rect;
    let second = crate::screen_capture::grab(x, y, w, h)
        .and_then(|(cw, ch, mut pixels)| {
            threshold(&mut pixels, 120);
            let limit = max_dimension();
            let factor = (1..=3).rev().find(|f| cw * f <= limit && ch * f <= limit).unwrap_or(1);
            recognise(cw * factor, ch * factor, &upscale(cw, ch, &pixels, factor))
        })
        .map(join)
        .unwrap_or_default();
    if letters(&second) > letters(&first) { second } else { first }
}

fn read_names() -> NamesPayload {
    let Some(spots) = LAYOUT.lock().ok().and_then(|saved| *saved) else {
        return NamesPayload::default();
    };
    NamesPayload { want_name: read_name(spots.want_name), have_name: read_name(spots.have_name) }
}

/// Hard black-on-white: every pixel brighter than `cut` (any channel) becomes ink. A second opinion
/// for the OCR when the soft inversion of `prepare` blurs small digits into the panel background.
pub fn threshold(pixels: &mut [u8], cut: u8) {
    for pixel in pixels.chunks_exact_mut(4) {
        let value = if pixel[0].max(pixel[1]).max(pixel[2]) > cut { 0 } else { 255 };
        pixel.copy_from_slice(&[value, value, value, 255]);
    }
}

/// Words that hold a digit: rows of the tables, as opposed to headers.
fn digit_words(words: &[MarketWord]) -> usize {
    words.iter().filter(|word| word.text.chars().any(|c| c.is_ascii_digit())).count()
}

/// Dark text on light with the panel's grey pushed to white: the bright digits stand out from the
/// striped rows better than with the plain inversion.
pub fn stretch(pixels: &mut [u8]) {
    for pixel in pixels.chunks_exact_mut(4) {
        let bright = pixel[0].max(pixel[1]).max(pixel[2]) as i32;
        let value = (255 - ((bright - 60) * 2).clamp(0, 255)) as u8;
        pixel.copy_from_slice(&[value, value, value, 255]);
    }
}

/// The columns `x0..x0 + width` of an image (RGBA rows).
pub fn crop_columns(width: u32, height: u32, pixels: &[u8], x0: u32, crop: u32) -> Vec<u8> {
    let (w, x0, crop) = (width as usize, x0.min(width) as usize, crop.min(width - x0.min(width)) as usize);
    let mut out = Vec::with_capacity(crop * height as usize * 4);
    for y in 0..height as usize {
        out.extend_from_slice(&pixels[(y * w + x0) * 4..(y * w + x0 + crop) * 4]);
    }
    out
}

/// Upscales by an integer factor with bilinear filtering: smooth edges read better than blocky ones for
/// the small digits of the market tables (the decimal point and the thin 1 survive more often).
pub fn upscale_smooth(width: u32, height: u32, pixels: &[u8], factor: u32) -> Vec<u8> {
    if factor <= 1 || width == 0 || height == 0 {
        return pixels.to_vec();
    }
    let (w, h, f) = (width as usize, height as usize, factor as usize);
    let (ow, oh) = (w * f, h * f);
    let mut out = vec![0u8; ow * oh * 4];
    for oy in 0..oh {
        let sy = ((oy as f32 + 0.5) / f as f32 - 0.5).clamp(0.0, (h - 1) as f32);
        let (y0, ty) = (sy.floor() as usize, sy.fract());
        let y1 = (y0 + 1).min(h - 1);
        for ox in 0..ow {
            let sx = ((ox as f32 + 0.5) / f as f32 - 0.5).clamp(0.0, (w - 1) as f32);
            let (x0, tx) = (sx.floor() as usize, sx.fract());
            let x1 = (x0 + 1).min(w - 1);
            for c in 0..4 {
                let at = |x: usize, y: usize| pixels[(y * w + x) * 4 + c] as f32;
                let top = at(x0, y0) * (1.0 - tx) + at(x1, y0) * tx;
                let bottom = at(x0, y1) * (1.0 - tx) + at(x1, y1) * tx;
                out[(oy * ow + ox) * 4 + c] = (top * (1.0 - ty) + bottom * ty).round() as u8;
            }
        }
    }
    out
}

/// Left edge of the Stock column, in client heights from the exchange window's left edge (the Ratio
/// column is right-aligned and ends before it).
const STOCK_X: f64 = 0.375;

#[derive(Clone, Copy)]
enum Contrast {
    Soft,
    Hard,
    Stretch,
}

/// One capture of the tables, read several ways, as client-height words: the whole tables (soft and
/// hard contrast, blocky; soft, smooth) and the Ratio and Stock columns on their own (smooth). The
/// columns alone keep the OCR from gluing a ratio to its stock and read the small decimal point better.
fn read_tables(spots: &Layout) -> Result<Vec<Vec<MarketWord>>, String> {
    let (x, y, w, h) = spots.tables;
    if w < 8 || h < 8 {
        return Err("The game window is too small to read.".into());
    }
    let (cw, ch, raw) = crate::screen_capture::grab(x, y, w, h)?;
    let limit = max_dimension();
    let unit = spots.unit as f32;
    let dy = (spots.tables.1 - spots.exchange.1) as f32;
    // Capture pixels per screen pixel (the capture can differ from the requested size on scaled screens).
    let px = cw as f64 / w as f64;
    let stock_at = (((spots.exchange.0 as f64 + STOCK_X * spots.unit) - x as f64) * px).round().clamp(8.0, cw as f64 - 8.0) as u32;
    // (first column, width, contrast, smooth)
    let reads: [(u32, u32, Contrast, bool); 6] = [
        (0, cw, Contrast::Soft, false),
        (0, cw, Contrast::Hard, false),
        (0, cw, Contrast::Soft, true),
        (0, stock_at, Contrast::Soft, true),
        (0, stock_at, Contrast::Stretch, true),
        (stock_at, cw - stock_at, Contrast::Soft, true),
    ];
    let mut passes = Vec::new();
    let mut last_error = None;
    for (from, width, contrast, smooth) in reads {
        if width < 8 {
            continue;
        }
        let mut pixels = crop_columns(cw, ch, &raw, from, width);
        match contrast {
            Contrast::Soft => prepare(&mut pixels),
            Contrast::Hard => threshold(&mut pixels, 120),
            Contrast::Stretch => stretch(&mut pixels),
        }
        let most = if smooth { 4 } else { 3 };
        let factor = (1..=most).rev().find(|f| width * f <= limit && ch * f <= limit).unwrap_or(1);
        let scaled = if smooth { upscale_smooth(width, ch, &pixels, factor) } else { upscale(width, ch, &pixels, factor) };
        let f = factor as f32 * px as f32;
        let dx = (spots.tables.0 - spots.exchange.0) as f32 + from as f32 / px as f32;
        match recognise_words(width * factor, ch * factor, &scaled) {
            Ok(words) => passes.push(
                words
                    .into_iter()
                    .map(|word| MarketWord {
                        text: word.text,
                        x: (word.x / f + dx) / unit,
                        y: (word.y / f + dy) / unit,
                        w: word.w / f / unit,
                        h: word.h / f / unit,
                    })
                    .collect(),
            ),
            Err(error) => last_error = Some(error),
        }
    }
    match (passes.is_empty(), last_error) {
        (true, Some(error)) => Err(error),
        _ => Ok(passes),
    }
}

/// Alt+R: read the two market tables (word by word, with positions) and the item names. The tables fade
/// in after Alt goes down, so a read with almost no numbers is taken again a moment later.
/// The tables area captured once and read as a grid.
fn read_grid(spots: &Layout) -> Result<crate::market_grid_read::GridRead, String> {
    let (x, y, w, h) = spots.tables;
    let (cw, ch, pixels) = crate::screen_capture::grab(x, y, w, h)?;
    crate::market_grid_read::read(cw, ch, &pixels, true)
}

/// Rows of the grid with a ratio read.
fn grid_rows(grid: &crate::market_grid_read::GridRead) -> usize {
    grid.rows.iter().filter(|row| row.kind == crate::market_grid::Kind::Row && !row.ratios.is_empty()).count()
}

fn read_market(app: &AppHandle) {
    if CALIBRATING.swap(false, Ordering::SeqCst) {
        freeze(app);
        return;
    }
    let Some(spots) = LAYOUT.lock().ok().and_then(|saved| *saved) else {
        return;
    };
    let calibrated = CALIBRATION.lock().ok().and_then(|c| *c).is_some();
    let names = read_names();
    // The grid reader first. The tables fade in after Alt goes down, so a nearly empty read is taken
    // again a moment later.
    let mut grid = read_grid(&spots);
    if grid.as_ref().map_or(true, |g| grid_rows(g) < 2) {
        std::thread::sleep(std::time::Duration::from_millis(180));
        if let Ok(again) = read_grid(&spots) {
            if grid.as_ref().map_or(true, |g| grid_rows(&again) > grid_rows(g)) {
                grid = Ok(again);
            }
        }
    }
    let grid = grid.ok();
    // Calibrated and read: the grid alone. Otherwise the older whole-table passes ride along too.
    if calibrated && grid.as_ref().is_some_and(|g| grid_rows(g) >= 2) {
        let payload = MarketPayload { words: vec![], passes: vec![], want_name: names.want_name, have_name: names.have_name, error: None, grid, calibrated };
        let _ = app.emit("vaal-street-market", payload);
        return;
    }
    let mut result = read_tables(&spots);
    let sparse = |passes: &Vec<Vec<MarketWord>>| passes.iter().map(|words| digit_words(words)).max().unwrap_or(0) < 4;
    if matches!(&result, Ok(passes) if sparse(passes)) {
        std::thread::sleep(std::time::Duration::from_millis(180));
        if let Ok(mut again) = read_tables(&spots) {
            if let Ok(first) = result.as_mut() {
                again.append(first);
            }
            result = Ok(again);
        }
    }
    let payload = match result {
        Ok(mut passes) => {
            // The richest pass goes first in `words` for older pages; every pass rides along in `passes`.
            passes.sort_by_key(|words| std::cmp::Reverse(digit_words(words)));
            let words = passes.first().cloned().unwrap_or_default();
            MarketPayload { words, passes, want_name: names.want_name, have_name: names.have_name, error: None, grid, calibrated }
        }
        Err(error) => MarketPayload { words: vec![], passes: vec![], want_name: names.want_name, have_name: names.have_name, error: Some(error), grid, calibrated },
    };
    let _ = app.emit("vaal-street-market", payload);
}

fn set_visible(app: &AppHandle, visible: bool) {
    for (label, open) in [(LABEL, &OPEN), (IDEAS_LABEL, &IDEAS_OPEN)] {
        if let Some(window) = app.get_webview_window(label) {
            if !visible {
                let _ = window.hide();
            } else if open.load(Ordering::SeqCst) {
                crate::bands::show_quiet(&window);
            }
        }
    }
}

#[cfg(windows)]
mod hook {
    use super::*;
    use std::{mem::size_of, mem::zeroed, ptr::null_mut, sync::mpsc, thread, time::Duration};
    use windows_sys::Win32::{
        Foundation::{LPARAM, LRESULT, WPARAM},
        System::{LibraryLoader::GetModuleHandleW, Threading::GetCurrentThreadId},
        UI::{
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, MapVirtualKeyW, SendInput, INPUT, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
                MAPVK_VK_TO_VSC, VK_CONTROL, VK_LMENU, VK_MENU, VK_RMENU,
            },
            WindowsAndMessaging::*,
        },
    };

    enum Job {
        Copy(&'static str),
        Type(&'static str),
        Order,
        Names,
        AltDown,
        AltUp,
        Market,
    }

    static SENDER: Mutex<Option<mpsc::Sender<Job>>> = Mutex::new(None);
    static ALT_HELD: AtomicBool = AtomicBool::new(false);

    pub(super) fn post_names() {
        post(Job::Names);
    }

    fn post(job: Job) {
        if let Ok(sender) = SENDER.lock() {
            if let Some(sender) = sender.as_ref() {
                // Never block a hook: the work happens on another thread.
                let _ = sender.send(job);
            }
        }
    }

    fn spot_at(x: i32, y: i32) -> Option<Target> {
        LAYOUT.lock().ok().and_then(|saved| *saved).and_then(|spots| hit(&spots, x, y))
    }

    fn game_in_front() -> bool {
        let window = unsafe { GetForegroundWindow() };
        window as isize != 0 && window as isize == crate::overlay::find_poe_window()
    }

    unsafe extern "system" fn mouse(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let message = wparam as u32;
            let info = &*(lparam as *const MSLLHOOKSTRUCT);
            if info.flags & LLMHF_INJECTED == 0 && (message == WM_LBUTTONUP || message == WM_RBUTTONUP) {
                let right = message == WM_RBUTTONUP;
                match spot_at(info.pt.x, info.pt.y) {
                    Some(Target::Want) => post(if right { Job::Type("want") } else { Job::Copy("want") }),
                    Some(Target::Have) => post(if right { Job::Type("have") } else { Job::Copy("have") }),
                    Some(Target::Order) if !right => post(Job::Order),
                    _ => {}
                }
            }
        }
        CallNextHookEx(null_mut(), code, wparam, lparam)
    }

    unsafe extern "system" fn keyboard(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let info = &*(lparam as *const KBDLLHOOKSTRUCT);
            let message = wparam as u32;
            let down = message == WM_KEYDOWN || message == WM_SYSKEYDOWN;
            let up = message == WM_KEYUP || message == WM_SYSKEYUP;
            let vk = info.vkCode as u16;
            // Alt and R are never injected by us, so the on-screen keyboard counts too.
            if vk == VK_LMENU || vk == VK_RMENU || vk == VK_MENU {
                if down && !ALT_HELD.swap(true, Ordering::SeqCst) {
                    post(Job::AltDown);
                } else if up && ALT_HELD.swap(false, Ordering::SeqCst) {
                    post(Job::AltUp);
                }
            } else if vk == 0x52 && ALT_HELD.load(Ordering::SeqCst) && game_in_front() {
                if down {
                    post(Job::Market);
                }
                return 1;
            }
        }
        CallNextHookEx(null_mut(), code, wparam, lparam)
    }

    fn key(vk: u16, up: bool) -> INPUT {
        unsafe {
            let mut value: INPUT = zeroed();
            value.r#type = INPUT_KEYBOARD;
            value.Anonymous.ki = KEYBDINPUT {
                wVk: vk,
                // PoE ignores injected keys without a hardware scan code.
                wScan: MapVirtualKeyW(u32::from(vk), MAPVK_VK_TO_VSC) as u16,
                dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                ..zeroed()
            };
            value
        }
    }

    fn send(keys: &[INPUT]) -> bool {
        for input in keys {
            if unsafe { SendInput(1, input, size_of::<INPUT>() as i32) } != 1 {
                return false;
            }
            thread::sleep(Duration::from_millis(6));
        }
        true
    }

    fn select_all() -> Vec<INPUT> {
        vec![key(VK_CONTROL, false), key(0x41, false), key(0x41, true), key(VK_CONTROL, true)]
    }

    /// Left click on a box: copy its number into the panel.
    fn copy_box(app: &AppHandle, side: &'static str) {
        // Let the game focus the box first.
        thread::sleep(Duration::from_millis(60));
        let before = crate::item_clipboard::sequence_number();
        let mut keys = select_all();
        keys.extend([key(VK_CONTROL, false), key(0x43, false), key(0x43, true), key(VK_CONTROL, true)]);
        if !send(&keys) {
            return;
        }
        for _ in 0..30 {
            thread::sleep(Duration::from_millis(10));
            if crate::item_clipboard::sequence_number() != before {
                thread::sleep(Duration::from_millis(15));
                if let Some(value) = crate::item_clipboard::read_clipboard_text().ok().and_then(|text| parse_amount(&text)) {
                    let _ = app.emit("vaal-street-field", FieldPayload { side, value });
                }
                return;
            }
        }
    }

    /// Right click on a box: type the panel's number into it.
    fn type_box(side: &'static str) {
        let value = VALUES.lock().map(|values| if side == "want" { values.0 } else { values.1 }).unwrap_or(0);
        if value == 0 {
            return;
        }
        thread::sleep(Duration::from_millis(60));
        let mut keys = select_all();
        for digit in value.to_string().bytes() {
            keys.push(key(u16::from(digit), false));
            keys.push(key(u16::from(digit), true));
        }
        send(&keys);
    }

    pub fn start(app: AppHandle) {
        if HOOK_THREAD.load(Ordering::SeqCst) != 0 {
            return;
        }
        let (sender, receiver) = mpsc::channel::<Job>();
        if let Ok(mut slot) = SENDER.lock() {
            *slot = Some(sender);
        }
        ALT_HELD.store(unsafe { GetAsyncKeyState(i32::from(VK_MENU)) } < 0, Ordering::SeqCst);
        let worker_app = app.clone();
        thread::spawn(move || {
            for job in receiver {
                if !OPEN.load(Ordering::SeqCst) {
                    continue;
                }
                match job {
                    Job::Copy(side) => {
                        copy_box(&worker_app, side);
                        let _ = worker_app.emit("vaal-street-names", read_names());
                    }
                    Job::Type(side) => type_box(side),
                    Job::Names => {
                        let _ = worker_app.emit("vaal-street-names", read_names());
                    }
                    // The names are still in the fields right after the click: they go into the log.
                    Job::Order => {
                        let _ = worker_app.emit("vaal-street-order", read_names());
                    }
                    // Holding Alt hides our windows so they never cover what the game shows then.
                    Job::AltDown => set_visible(&worker_app, false),
                    Job::AltUp => set_visible(&worker_app, true),
                    Job::Market => {
                        // Give the screen a moment to drop our hidden windows before the capture.
                        thread::sleep(Duration::from_millis(60));
                        read_market(&worker_app);
                    }
                }
            }
        });
        thread::spawn(move || unsafe {
            let mut message = MSG::default();
            PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE);
            let module = GetModuleHandleW(null_mut());
            let mouse_hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), module, 0);
            let keyboard_hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard), module, 0);
            if mouse_hook.is_null() || keyboard_hook.is_null() {
                if !mouse_hook.is_null() {
                    UnhookWindowsHookEx(mouse_hook);
                }
                if !keyboard_hook.is_null() {
                    UnhookWindowsHookEx(keyboard_hook);
                }
                let _ = app.emit("vaal-street-error", "Couldn't watch the exchange window clicks.");
                return;
            }
            HOOK_THREAD.store(GetCurrentThreadId(), Ordering::SeqCst);
            // The names already in the fields, for the panel header.
            post(Job::Names);
            while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {}
            UnhookWindowsHookEx(mouse_hook);
            UnhookWindowsHookEx(keyboard_hook);
            HOOK_THREAD.store(0, Ordering::SeqCst);
            if let Ok(mut slot) = SENDER.lock() {
                *slot = None;
            }
        });
    }

    pub fn stop() {
        let thread = HOOK_THREAD.load(Ordering::SeqCst);
        if thread != 0 {
            unsafe { PostThreadMessageW(thread, WM_QUIT, 0, 0) };
        }
    }
}

/// The panel's "read names" button: the item names in the exchange fields, read once.
#[tauri::command]
pub fn vaal_street_read_names() {
    #[cfg(windows)]
    if OPEN.load(Ordering::SeqCst) {
        hook::post_names();
    }
}

#[cfg(windows)]
fn start_hook(app: AppHandle) {
    hook::start(app);
}
#[cfg(not(windows))]
fn start_hook(_: AppHandle) {}

#[cfg(windows)]
fn stop_hook() {
    hook::stop();
}
#[cfg(not(windows))]
fn stop_hook() {}

#[cfg(test)]
mod tests {
    use super::*;

    const HD: Rect = (0, 0, 1920, 1080);

    fn within(inner: Rect, outer: Rect) -> bool {
        inner.0 >= outer.0 && inner.1 >= outer.1 && inner.0 + inner.2 <= outer.0 + outer.2 && inner.1 + inner.3 <= outer.1 + outer.3
    }

    #[test]
    fn layout_scales_with_the_client_height() {
        let spots = layout(HD, true);
        assert_eq!(spots.want.1, spots.have.1);
        assert!(spots.have.0 > spots.want.0 + spots.want.2);
        assert!(spots.order.1 > spots.want.1 + spots.want.3);
        let big = layout((0, 0, 3840, 2160), true);
        assert!((big.want.2 - spots.want.2 * 2).abs() <= 1);
    }

    #[test]
    fn layout_follows_the_client_position() {
        let a = layout(HD, true);
        let b = layout((100, 50, 1920, 1080), true);
        assert_eq!((b.want.0 - a.want.0, b.want.1 - a.want.1), (100, 50));
        assert_eq!((b.tables.0 - a.tables.0, b.tables.1 - a.tables.1), (100, 50));
    }

    #[test]
    fn closed_inventory_centres_the_exchange() {
        let open = layout(HD, true);
        let closed = layout(HD, false);
        assert_eq!(closed.want.0 - open.want.0, (1080.0f64 * 0.3083).round() as i32);
        assert_eq!(closed.want.1, open.want.1);
        assert_eq!(closed.exchange.0 + closed.exchange.2 / 2, 960);
    }

    #[test]
    fn reading_areas_sit_inside_the_exchange_window() {
        let spots = layout(HD, true);
        for rect in [spots.want, spots.have, spots.order, spots.tables, spots.want_name, spots.have_name] {
            assert!(within(rect, spots.exchange), "{rect:?} outside {:?}", spots.exchange);
        }
        // The name fields are left of the want box and right of the have box.
        assert!(spots.want_name.0 + spots.want_name.2 <= spots.want.0);
        assert!(spots.have_name.0 >= spots.have.0 + spots.have.2);
        // The tables are between the two name fields, centred on the exchange.
        let centre = spots.tables.0 + spots.tables.2 / 2;
        assert!((centre - (spots.exchange.0 + spots.exchange.2 / 2)).abs() < spots.exchange.2 / 10);
    }

    #[test]
    fn panel_goes_left_of_the_exchange_when_there_is_room() {
        // 2.4:1 client: room on the left even with the inventory open.
        let wide = (0, 0, 2520, 1050);
        let spots = layout(wide, true);
        let offset = default_panel_offset(wide, &spots, 330);
        assert!(offset.0 < 0.0);
        let at = position_at(wide, &spots, offset, (330, 300));
        assert!(at.0 + 330 <= spots.exchange.0);
        // 16:9 with the inventory open: no room, so over the empty lower part of the exchange.
        let spots = layout(HD, true);
        let offset = default_panel_offset(HD, &spots, 330);
        let at = position_at(HD, &spots, offset, (330, 300));
        assert!(at.0 >= spots.exchange.0 && at.1 > spots.order.1 + spots.order.3);
        // 16:9 with the inventory closed: room on the left again.
        let spots = layout(HD, false);
        assert!(default_panel_offset(HD, &spots, 330).0 < 0.0);
    }

    #[test]
    fn saved_positions_follow_the_exchange_and_stay_on_screen() {
        let open = layout(HD, true);
        let offset = offset_of(&open, (open.exchange.0 - 100, open.exchange.1 + 40));
        assert_eq!(position_at(HD, &open, offset, (50, 50)), (open.exchange.0 - 100, open.exchange.1 + 40));
        let closed = layout(HD, false);
        let moved = position_at(HD, &closed, offset, (50, 50));
        assert_eq!(moved.0 - (open.exchange.0 - 100), closed.exchange.0 - open.exchange.0);
        assert_eq!(position_at(HD, &open, (-5.0, -5.0), (50, 50)), (0, 0));
        assert_eq!(position_at(HD, &open, (5.0, 5.0), (50, 50)), (1870, 1030));
    }

    #[test]
    fn hit_finds_each_target() {
        let spots = layout(HD, true);
        let centre = |r: Rect| (r.0 + r.2 / 2, r.1 + r.3 / 2);
        let (x, y) = centre(spots.want);
        assert_eq!(hit(&spots, x, y), Some(Target::Want));
        let (x, y) = centre(spots.have);
        assert_eq!(hit(&spots, x, y), Some(Target::Have));
        let (x, y) = centre(spots.order);
        assert_eq!(hit(&spots, x, y), Some(Target::Order));
        assert_eq!(hit(&spots, 5, 5), None);
    }

    #[test]
    fn amounts_from_the_game_box() {
        assert_eq!(parse_amount("134"), Some(134));
        assert_eq!(parse_amount(" 1,250 "), Some(1250));
        assert_eq!(parse_amount(""), None);
        assert_eq!(parse_amount("abc"), None);
        assert_eq!(parse_amount("12345678901"), None);
    }

    #[test]
    fn columns_are_cut_out_row_by_row() {
        // 3×2 image, each pixel's red channel = its index.
        let pixels: Vec<u8> = (0..6u8).flat_map(|i| [i, 0, 0, 255]).collect();
        let cut = crop_columns(3, 2, &pixels, 1, 2);
        assert_eq!(cut.chunks(4).map(|p| p[0]).collect::<Vec<_>>(), vec![1, 2, 4, 5]);
        // A crop past the edge is clipped, never out of bounds.
        assert_eq!(crop_columns(3, 2, &pixels, 2, 5).len(), 2 * 4);
    }

    #[test]
    fn smooth_upscale_keeps_size_and_blends() {
        let pixels: Vec<u8> = [0u8, 200].iter().flat_map(|&v| [v, v, v, 255]).collect();
        let big = upscale_smooth(2, 1, &pixels, 4);
        assert_eq!(big.len(), 8 * 4 * 4);
        let row: Vec<u8> = big.chunks(4).take(8).map(|p| p[0]).collect();
        assert_eq!((row[0], row[7]), (0, 200));
        assert!(row[3] > 0 && row[3] < 200 && row.windows(2).all(|pair| pair[0] <= pair[1]));
    }
}
