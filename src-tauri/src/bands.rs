//! Helper bars in the free space around the narrow game window (F2 / Ctrl+F2), and
//! hiding every in-game panel while another app is in front of the game.
use crate::{err, get, put, Shared};
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

/// Monitor and game rectangles in physical pixels: (left, top, right, bottom).
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Geometry {
    pub monitor: (i32, i32, i32, i32),
    pub game: (i32, i32, i32, i32),
    pub top_aligned: bool,
}

pub const BANDS: [&str; 2] = ["band-top", "band-bottom"];
/// Every window that floats over the game and should leave with it.
const FLOATING: [&str; 6] = ["hud", "guide", "skills", "band-top", "band-bottom", "rewards"];
/// A free strip thinner than this (physical px) is not worth a bar.
const MIN_BAND: i32 = 48;

static GEOMETRY: Mutex<Option<Geometry>> = Mutex::new(None);
/// True while panels are hidden because the game lost the foreground.
static AWAY: AtomicBool = AtomicBool::new(false);
static HIDDEN: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());
/// Cached settings so the 150 ms foreground watcher never locks `Engine` or queries SQLite.
static FOLLOW_GAME: AtomicBool = AtomicBool::new(true);
static HELP_BARS: AtomicBool = AtomicBool::new(false);

pub fn init(db: &rusqlite::Connection) -> Result<(), String> {
    let follow = get(db, "panels-follow-game")?.map_or(true, |value| value != "0");
    let bars = get(db, "help-bars")?.map_or(false, |value| value == "1");
    FOLLOW_GAME.store(follow, Ordering::Relaxed);
    HELP_BARS.store(bars, Ordering::Relaxed);
    Ok(())
}

pub fn bars_enabled(_: &AppHandle) -> bool {
    HELP_BARS.load(Ordering::Relaxed)
}

/// Real OS visibility check: `show_quiet` uses Win32 `SW_SHOWNOACTIVATE` which bypasses Tauri's
/// internal visibility flag, so `window.is_visible()` would stay `false` on the second Alt+Tab.
#[cfg(windows)]
pub fn is_window_visible(window: &WebviewWindow) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::IsWindowVisible;
    match window.hwnd() {
        Ok(handle) => unsafe { IsWindowVisible(handle.0 as _) != 0 },
        Err(_) => window.is_visible().unwrap_or(false),
    }
}

#[cfg(not(windows))]
pub fn is_window_visible(window: &WebviewWindow) -> bool {
    window.is_visible().unwrap_or(false)
}

/// Free strips above and below the game: (top, bottom) as (y, height).
fn strips(geometry: &Geometry) -> ((i32, i32), (i32, i32)) {
    let (_, m_top, _, m_bottom) = geometry.monitor;
    let (_, g_top, _, g_bottom) = geometry.game;
    let top = (m_top, (g_top - m_top).max(0));
    let bottom = (g_bottom, (m_bottom - g_bottom).max(0));
    (top, bottom)
}

/// What each bar shows. With no room above, the bottom bar carries everything.
pub fn role(geometry: &Geometry, label: &str) -> Option<&'static str> {
    let ((_, top), (_, bottom)) = strips(geometry);
    let has_top = top >= MIN_BAND;
    match label {
        "band-top" if has_top => Some("character"),
        "band-bottom" if bottom >= MIN_BAND => Some(if has_top { "leveling" } else { "all" }),
        _ => None,
    }
}

pub fn set_geometry(app: &AppHandle, geometry: Option<Geometry>) {
    if let Ok(mut current) = GEOMETRY.lock() {
        *current = geometry;
    }
    refresh(app);
}

/// Shows, sizes or hides both bars for the current game position and settings.
pub fn refresh(app: &AppHandle) {
    let geometry = GEOMETRY.lock().ok().and_then(|g| *g);
    let on = bars_enabled(app) && !AWAY.load(Ordering::Relaxed);
    for label in BANDS {
        let Some(window) = app.get_webview_window(label) else {
            continue;
        };
        let target = geometry.filter(|_| on).and_then(|g| role(&g, label).map(|role| (g, role)));
        match target {
            Some((g, _)) => {
                let ((top_y, top_h), (bottom_y, bottom_h)) = strips(&g);
                let (y, h) = if label == "band-top" { (top_y, top_h) } else { (bottom_y, bottom_h) };
                let (left, _, right, _) = g.monitor;
                let _ = window.set_size(PhysicalSize::new((right - left).max(1) as u32, h.max(1) as u32));
                let _ = window.set_position(PhysicalPosition::new(left, y));
                never_activate(&window);
                let _ = window.set_ignore_cursor_events(CLICK_THROUGH.load(Ordering::Relaxed));
                show_quiet(&window);
            }
            None => hide_window(&window),
        }
    }
    let _ = app.emit("bands-changed", geometry);
}

/// True when the bars should ignore the mouse entirely (display-only).
static CLICK_THROUGH: AtomicBool = AtomicBool::new(false);

/// Marks a floating window as one that never becomes the active window: clicks on its buttons and
/// hovering for tooltips still work, but the keyboard stays with the game (WASD keeps moving).
/// `WS_EX_TOOLWINDOW` keeps it out of Alt+Tab. Idempotent, cheap: one style read per call.
#[cfg(windows)]
pub fn never_activate(window: &WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    };
    if let Ok(handle) = window.hwnd() {
        unsafe {
            let style = GetWindowLongPtrW(handle.0 as _, GWL_EXSTYLE);
            let wanted = style | (WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW) as isize;
            if wanted != style {
                SetWindowLongPtrW(handle.0 as _, GWL_EXSTYLE, wanted);
            }
        }
    }
}

#[cfg(not(windows))]
pub fn never_activate(_: &WebviewWindow) {}

/// Lets a bar become the active window, so a text box in it can take the keyboard.
#[cfg(windows)]
fn allow_activate(window: &WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_NOACTIVATE};
    if let Ok(handle) = window.hwnd() {
        unsafe {
            let style = GetWindowLongPtrW(handle.0 as _, GWL_EXSTYLE);
            let wanted = style & !(WS_EX_NOACTIVATE as isize);
            if wanted != style {
                SetWindowLongPtrW(handle.0 as _, GWL_EXSTYLE, wanted);
            }
        }
    }
}

#[cfg(not(windows))]
fn allow_activate(_: &WebviewWindow) {}

/// Typing in a bar (the exchange calculator): `true` after the player clicks a text box lets this bar
/// take the keyboard; `false` (Enter, Esc, closing the panel) restores the no-focus style and gives the
/// keyboard back to the game. Only the bar windows can ask for it.
#[tauri::command]
pub fn band_keyboard(window: WebviewWindow, enabled: bool) {
    if !BANDS.contains(&window.label()) && window.label() != crate::vaal_street::LABEL {
        return;
    }
    if enabled {
        allow_activate(&window);
        let _ = window.set_focus();
    } else {
        never_activate(&window);
        return_to_game();
    }
}

/// Bars: interactive without focus (default), or fully click-through.
#[tauri::command]
pub fn set_band_input(app: AppHandle, click_through: bool) {
    CLICK_THROUGH.store(click_through, Ordering::Relaxed);
    for label in BANDS {
        if let Some(window) = app.get_webview_window(label) {
            never_activate(&window);
            let _ = window.set_ignore_cursor_events(click_through);
        }
    }
}

/// A regex chip in a bar: paste it into the game's search box (Ctrl+F, Ctrl+V, Enter), like the
/// regex hotkeys do. The game keeps the focus because bars never activate.
#[tauri::command]
pub fn paste_regex_to_game(app: AppHandle, query: String) -> Result<(), String> {
    if query.trim().is_empty() || query.len() > 4096 || query.contains(['\n', '\r', '\0']) {
        return Err("In-game search needs a single non-empty line.".into());
    }
    let target = crate::overlay::find_poe_window();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(message) = crate::regex_shortcuts::paste(&app, target, &query) {
            let _ = app.emit("regex-hotkey-error", message);
        }
    });
    Ok(())
}

/// Shows a floating window without taking the keyboard away from the game.
#[cfg(windows)]
pub fn show_quiet(window: &WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
    match window.hwnd() {
        Ok(handle) => unsafe {
            ShowWindow(handle.0 as _, SW_SHOWNOACTIVATE);
        },
        Err(_) => {
            let _ = window.show();
        }
    }
}

#[cfg(not(windows))]
pub fn show_quiet(window: &WebviewWindow) {
    let _ = window.show();
}

/// Shows a floating panel for real so both Tauri's internal flag and Win32 IsWindowVisible agree.
pub fn show_window(window: &WebviewWindow) -> Result<(), String> {
    window.show().map_err(err)?;
    #[cfg(windows)]
    if let Ok(handle) = window.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        unsafe {
            ShowWindow(handle.0 as _, SW_SHOWNOACTIVATE);
        }
    }
    Ok(())
}

/// Hides a floating window for real. Tauri keeps its own "visible" flag and skips the hide when
/// it believes the window is already hidden — which is the case after `show_quiet`, because that
/// bypasses it. So the window is hidden directly as well, and both states end up agreeing.
pub fn hide_window(window: &WebviewWindow) {
    let _ = window.hide();
    #[cfg(windows)]
    if let Ok(handle) = window.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
        unsafe {
            ShowWindow(handle.0 as _, SW_HIDE);
        }
    }
}

/// Panels shown or hidden by hand take over from the automatic hide.
pub fn forget_hidden() {
    if let Ok(mut hidden) = HIDDEN.lock() {
        hidden.clear();
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Front {
    Game,
    /// One of our floating panels: clicking it must not hide anything.
    Panel,
    Other,
    /// Nothing in front (mid alt-tab) or no game running: leave things as they are.
    Unknown,
}

#[cfg(windows)]
fn front(app: &AppHandle) -> Front {
    use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, GetClassNameW, GetForegroundWindow};
    let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
    if unsafe { FindWindowW(class.as_ptr(), std::ptr::null()) }.is_null() {
        return Front::Unknown;
    }
    let handle = unsafe { GetForegroundWindow() };
    if handle.is_null() {
        return Front::Unknown;
    }
    let mut name = [0u16; 32];
    let length = unsafe { GetClassNameW(handle, name.as_mut_ptr(), name.len() as i32) };
    if length > 0 && name[..length as usize].iter().copied().eq("POEWindowClass".encode_utf16()) {
        return Front::Game;
    }
    let ours = FLOATING.iter().chain(["overlay", "region-pick", "vaal-street", "vaal-ideas"].iter()).any(|label| {
        app.get_webview_window(label)
            .and_then(|window| window.hwnd().ok())
            .is_some_and(|own| own.0 as isize == handle as isize)
    });
    if ours { Front::Panel } else { Front::Other }
}

#[cfg(not(windows))]
fn front(_: &AppHandle) -> Front {
    Front::Unknown
}

fn step(app: &AppHandle) -> Front {
    let follow = FOLLOW_GAME.load(Ordering::Relaxed);
    let current = if follow { front(app) } else { Front::Game };
    match current {
        Front::Other if !AWAY.swap(true, Ordering::Relaxed) => {
            let mut hidden = Vec::new();
            for label in FLOATING {
                if let Some(window) = app.get_webview_window(label) {
                    if is_window_visible(&window) {
                        hide_window(&window);
                        if !label.starts_with("band-") {
                            hidden.push(label);
                        }
                    }
                }
            }
            if let Ok(mut list) = HIDDEN.lock() {
                *list = hidden;
            }
        }
        Front::Game | Front::Unknown if AWAY.swap(false, Ordering::Relaxed) => {
            let hidden = HIDDEN.lock().map(|mut list| std::mem::take(&mut *list)).unwrap_or_default();
            for label in hidden {
                if let Some(window) = app.get_webview_window(label) {
                    show_quiet(&window);
                }
            }
            refresh(app);
        }
        _ => {}
    }
    current
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || loop {
        let delay = match step(&app) {
            Front::Unknown => 1200,
            _ => 150,
        };
        std::thread::sleep(std::time::Duration::from_millis(delay));
    });
}

#[derive(Serialize)]
pub struct BandState {
    role: Option<&'static str>,
    enabled: bool,
    follow: bool,
    geometry: Option<Geometry>,
}

#[tauri::command]
pub fn band_state(app: AppHandle, window: WebviewWindow) -> BandState {
    let geometry = GEOMETRY.lock().ok().and_then(|g| *g);
    BandState {
        role: geometry.and_then(|g| role(&g, window.label())),
        enabled: bars_enabled(&app),
        follow: FOLLOW_GAME.load(Ordering::Relaxed),
        geometry,
    }
}

/// Turns the helper bars on or off; without a value it flips them.
#[tauri::command]
pub fn set_help_bars(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    let next = enabled.unwrap_or(!bars_enabled(&app));
    {
        let state = app.state::<Shared>();
        let engine = state.lock().map_err(err)?;
        put(&engine.db, "help-bars", if next { "1" } else { "0" })?;
    }
    HELP_BARS.store(next, Ordering::Relaxed);
    refresh(&app);
    Ok(next)
}

#[tauri::command]
pub fn set_panels_follow_game(app: AppHandle, enabled: bool) -> Result<(), String> {
    {
        let state = app.state::<Shared>();
        let engine = state.lock().map_err(err)?;
        put(&engine.db, "panels-follow-game", if enabled { "1" } else { "0" })?;
    }
    FOLLOW_GAME.store(enabled, Ordering::Relaxed);
    let _ = app.emit("bands-changed", GEOMETRY.lock().ok().and_then(|g| *g));
    Ok(())
}

/// Gives the keyboard back to the game after typing in a bar.
#[tauri::command]
pub fn return_to_game() {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::FindWindowW;
        let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
        let game = unsafe { FindWindowW(class.as_ptr(), std::ptr::null()) };
        if !game.is_null() {
            crate::overlay::restore_focus(game as isize);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn layout(top_aligned: bool) -> Geometry {
        // 1920×1080 with the script ratio: centre leaves 90 px above and 190 below, top leaves 280 below.
        let (top, bottom) = if top_aligned { (0, 800) } else { (90, 890) };
        Geometry { monitor: (0, 0, 1920, 1080), game: (0, top, 1920, bottom), top_aligned }
    }

    #[test]
    fn centred_game_splits_character_above_and_leveling_below() {
        let g = layout(false);
        assert_eq!(strips(&g), ((0, 90), (890, 190)));
        assert_eq!(role(&g, "band-top"), Some("character"));
        assert_eq!(role(&g, "band-bottom"), Some("leveling"));
    }

    #[test]
    fn top_aligned_game_puts_everything_below() {
        let g = layout(true);
        assert_eq!(strips(&g), ((0, 0), (800, 280)));
        assert_eq!(role(&g, "band-top"), None);
        assert_eq!(role(&g, "band-bottom"), Some("all"));
    }
}
