//! Vaal Street: a panel over the in-game Currency Exchange, modelled on Exile-UI's module of the same
//! name. While the panel is open (hotkey toggles it) a low-level mouse hook watches only the player's
//! own clicks on three spots of the exchange window:
//! - left click on an amount box: the game focuses the box, we copy its number (Ctrl+A, Ctrl+C) into
//!   the panel;
//! - right click on an amount box: the panel's number is typed into the box (Ctrl+A, digits);
//! - left click on the order button: the panel logs the trade.
//! The clicks always reach the game unchanged. Nothing is read when the panel is closed, and every
//! read or write follows one click of the player: client-side text box editing, no server action.
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, AtomicU32, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};

pub const LABEL: &str = "vaal-street";

/// A screen rectangle: left, top, width, height in physical pixels.
pub type Rect = (i32, i32, i32, i32);

/// The panel and the three click targets for a game client area (left, top, width, height).
/// Proportions follow Exile-UI's PoE 2 exchange layout, which scales with the client height and sits
/// left of centre (the inventory is open on the right).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Layout {
    pub panel: Rect,
    pub want: Rect,
    pub have: Rect,
    pub order: Rect,
}

pub fn layout(client: Rect) -> Layout {
    let (left, top, width, height) = client;
    let h = height as f64;
    let w_ui = h * 0.725;
    let origin_x = left as f64 + width as f64 / 2.0 - w_ui / 2.0 - h * 0.3083;
    let origin_y = top as f64 + h * 0.1055;
    let box_w = h * 0.069;
    let box_h = h / 40.0;
    let gap = h * 0.1;
    let want_x = origin_x + h * 0.2444;
    let boxes_y = origin_y + h * 0.1069;
    let round = |x: f64, y: f64, w: f64, h: f64| (x.round() as i32, y.round() as i32, w.round() as i32, h.round() as i32);
    // The panel sits just above the exchange window so it never covers the game's own controls.
    let panel_h = h * 0.095;
    let panel_y = (origin_y - panel_h).max(top as f64);
    Layout {
        panel: round(origin_x, panel_y, w_ui, panel_h),
        want: round(want_x, boxes_y, box_w, box_h),
        have: round(want_x + box_w + gap - 1.0, boxes_y, box_w, box_h),
        order: round(origin_x + h * 0.2819, origin_y + h * 0.176, h * 0.1625, h * 0.0375),
    }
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

static LAYOUT: Mutex<Option<Layout>> = Mutex::new(None);
/// Numbers the panel wants typed into the boxes on a right click: want, have.
static VALUES: Mutex<(u64, u64)> = Mutex::new((0, 0));
static OPEN: AtomicBool = AtomicBool::new(false);
static HOOK_THREAD: AtomicU32 = AtomicU32::new(0);

/// The panel keeps the hook informed of its numbers, for typing them into the game.
#[tauri::command]
pub fn vaal_street_values(want: u64, have: u64) {
    if let Ok(mut values) = VALUES.lock() {
        *values = (want.min(999_999_999), have.min(999_999_999));
    }
}

/// Closes the panel (its ✕ button or Esc) and gives the keyboard back to the game.
#[tauri::command]
pub fn vaal_street_close(app: AppHandle) {
    close(&app);
    crate::bands::return_to_game();
}

fn close(app: &AppHandle) {
    OPEN.store(false, Ordering::SeqCst);
    stop_hook();
    if let Some(window) = app.get_webview_window(LABEL) {
        crate::bands::hide_window(&window);
    }
}

/// Hotkey: open the panel over the exchange window, or close it.
pub fn toggle(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    if OPEN.load(Ordering::SeqCst) {
        close(app);
        return;
    }
    let Ok(client) = crate::screen_capture::game_client_rect() else {
        let _ = app.emit("vaal-street-error", "Path of Exile 2 is not running.");
        return;
    };
    if client.3 < 400 {
        return;
    }
    let spots = layout(client);
    if let Ok(mut saved) = LAYOUT.lock() {
        *saved = Some(spots);
    }
    let (x, y, w, h) = spots.panel;
    let _ = window.set_position(PhysicalPosition::new(x, y));
    let _ = window.set_size(PhysicalSize::new(w.max(320) as u32, h.max(64) as u32));
    crate::bands::never_activate(&window);
    OPEN.store(true, Ordering::SeqCst);
    start_hook(app.clone());
    let _ = window.emit("vaal-street-open", ());
    crate::bands::show_quiet(&window);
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
                MapVirtualKeyW, SendInput, INPUT, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC,
                VK_CONTROL,
            },
            WindowsAndMessaging::*,
        },
    };

    static SENDER: Mutex<Option<mpsc::Sender<(Target, bool)>>> = Mutex::new(None);

    unsafe extern "system" fn mouse(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let message = wparam as u32;
            if message == WM_LBUTTONUP || message == WM_RBUTTONUP {
                let info = &*(lparam as *const MSLLHOOKSTRUCT);
                let spot = LAYOUT.lock().ok().and_then(|saved| *saved).and_then(|spots| hit(&spots, info.pt.x, info.pt.y));
                if let Some(target) = spot {
                    if let Ok(sender) = SENDER.lock() {
                        if let Some(sender) = sender.as_ref() {
                            // Never block the hook: the work happens on another thread.
                            let _ = sender.send((target, message == WM_RBUTTONUP));
                        }
                    }
                }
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
        let (sender, receiver) = mpsc::channel::<(Target, bool)>();
        if let Ok(mut slot) = SENDER.lock() {
            *slot = Some(sender);
        }
        let worker_app = app.clone();
        thread::spawn(move || {
            for (target, right) in receiver {
                if !OPEN.load(Ordering::SeqCst) {
                    continue;
                }
                match (target, right) {
                    (Target::Want, false) => copy_box(&worker_app, "want"),
                    (Target::Have, false) => copy_box(&worker_app, "have"),
                    (Target::Want, true) => type_box("want"),
                    (Target::Have, true) => type_box("have"),
                    (Target::Order, false) => {
                        let _ = worker_app.emit("vaal-street-order", ());
                    }
                    (Target::Order, true) => {}
                }
            }
        });
        thread::spawn(move || unsafe {
            let mut message = MSG::default();
            PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE);
            let hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), GetModuleHandleW(null_mut()), 0);
            if hook.is_null() {
                let _ = app.emit("vaal-street-error", "Couldn't watch the exchange window clicks.");
                return;
            }
            HOOK_THREAD.store(GetCurrentThreadId(), Ordering::SeqCst);
            while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {}
            UnhookWindowsHookEx(hook);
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

    #[test]
    fn layout_scales_with_the_client_height() {
        let spots = layout((0, 0, 1920, 1080));
        // Boxes: same row, "have" right of "want", order button below them.
        assert_eq!(spots.want.1, spots.have.1);
        assert!(spots.have.0 > spots.want.0 + spots.want.2);
        assert!(spots.order.1 > spots.want.1 + spots.want.3);
        // The panel ends above the exchange window and never above the client.
        assert!(spots.panel.1 >= 0);
        assert!(spots.panel.1 + spots.panel.3 <= spots.want.1);
        let big = layout((0, 0, 3840, 2160));
        assert!((big.want.2 - spots.want.2 * 2).abs() <= 1);
    }

    #[test]
    fn layout_follows_the_client_position() {
        let a = layout((0, 0, 1920, 1080));
        let b = layout((100, 50, 1920, 1080));
        assert_eq!((b.want.0 - a.want.0, b.want.1 - a.want.1), (100, 50));
    }

    #[test]
    fn hit_finds_each_target() {
        let spots = layout((0, 0, 1920, 1080));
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
}
