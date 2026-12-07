//! Vaal Street: a panel over the in-game Currency Exchange, modelled on Exile-UI's module of the same
//! name. While the panel is open (hotkey toggles it) low-level hooks watch only the player's own input
//! on a few spots of the exchange window:
//! - left click on an amount box: the game focuses the box, we copy its number (Ctrl+A, Ctrl+C) into
//!   the panel;
//! - right click on an amount box: the panel's number is typed into the box (Ctrl+A, digits);
//! - Space over an amount box: the box is cleared (click, Ctrl+A, Delete, Enter), like Exile-UI;
//! - left click on the order button: the panel logs the trade;
//! - holding Alt hides the panel; Alt+R reads the market list on screen once (OCR) for flips.
//! Clicks and keys reach the game unchanged except Space over a box and Alt+R, which are ours.
//! Nothing is read or sent while the panel is closed; every action follows one input of the player.
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, AtomicU32, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};

pub const LABEL: &str = "vaal-street";
/// Saved region of the exchange's market list (on-screen picker), for Alt+R.
pub const DEPTH_ROI_KEY: &str = "exchange-depth-roi";

/// A screen rectangle: left, top, width, height in physical pixels.
pub type Rect = (i32, i32, i32, i32);

/// The panel and the three click targets for a game client area (left, top, width, height).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Layout {
    pub panel: Rect,
    pub want: Rect,
    pub have: Rect,
    pub order: Rect,
}

/// Proportions follow Exile-UI's PoE 2 exchange layout, which scales with the client height. With the
/// inventory open the exchange window sits left of centre; closed, it is centred. `tall` is the panel
/// with the flip row.
pub fn layout(client: Rect, inventory: bool, tall: bool) -> Layout {
    let (left, top, width, height) = client;
    let h = height as f64;
    let w_ui = h * 0.725;
    let shift = if inventory { h * 0.3083 } else { 0.0 };
    let origin_x = left as f64 + width as f64 / 2.0 - w_ui / 2.0 - shift;
    let origin_y = top as f64 + h * 0.1055;
    let box_w = h * 0.069;
    let box_h = h / 40.0;
    let gap = h * 0.1;
    let want_x = origin_x + h * 0.2444;
    let boxes_y = origin_y + h * 0.1069;
    let round = |x: f64, y: f64, w: f64, h: f64| (x.round() as i32, y.round() as i32, w.round() as i32, h.round() as i32);
    // Just above the exchange window; the taller flip panel may overlap its title, never the boxes.
    let panel_h = h * if tall { 0.165 } else { 0.095 };
    let panel_y = (origin_y - panel_h).max(top as f64).min(boxes_y - panel_h - 2.0).max(top as f64);
    Layout {
        panel: round(origin_x, panel_y, w_ui, panel_h),
        want: round(want_x, boxes_y, box_w, box_h),
        have: round(want_x + box_w + gap - 1.0, boxes_y, box_w, box_h),
        order: round(origin_x + h * 0.2819, origin_y + h * 0.176, h * 0.1625, h * 0.0375),
    }
}

/// The whole exchange window as fractions of the client (left, top, right, bottom): what Alt+R reads
/// when the player has not drawn a narrower market list area.
pub fn exchange_window_roi(client: Rect, inventory: bool) -> crate::map_mods_ocr::Roi {
    let (_, _, width, height) = client;
    let (w, h) = (width as f64, height as f64);
    let w_ui = h * 0.725;
    let shift = if inventory { h * 0.3083 } else { 0.0 };
    let left = (w / 2.0 - w_ui / 2.0 - shift).max(0.0) / w;
    let right = ((w / 2.0 + w_ui / 2.0 - shift) / w).min(1.0);
    (left as f32, 0.1055, right as f32, 0.88)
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

#[derive(Clone, Serialize)]
struct DepthPayload {
    lines: Vec<String>,
    error: Option<String>,
}

static LAYOUT: Mutex<Option<Layout>> = Mutex::new(None);
/// Numbers the panel wants typed into the boxes on a right click: want, have.
static VALUES: Mutex<(u64, u64)> = Mutex::new((0, 0));
static OPEN: AtomicBool = AtomicBool::new(false);
static INVENTORY: AtomicBool = AtomicBool::new(true);
static TALL: AtomicBool = AtomicBool::new(false);
static HOOK_THREAD: AtomicU32 = AtomicU32::new(0);

/// The panel keeps the hook informed of its numbers, for typing them into the game.
#[tauri::command]
pub fn vaal_street_values(want: u64, have: u64) {
    if let Ok(mut values) = VALUES.lock() {
        *values = (want.min(999_999_999), have.min(999_999_999));
    }
}

/// Inventory open or closed (moves the exchange window) and the flip row (taller panel).
#[tauri::command]
pub fn vaal_street_layout(app: AppHandle, inventory: bool, tall: bool) {
    INVENTORY.store(inventory, Ordering::SeqCst);
    TALL.store(tall, Ordering::SeqCst);
    if OPEN.load(Ordering::SeqCst) {
        place(&app);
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

/// Positions the panel and the click targets for the current game window; false when no game.
fn place(app: &AppHandle) -> bool {
    let Some(window) = app.get_webview_window(LABEL) else {
        return false;
    };
    let Ok(client) = crate::screen_capture::game_client_rect() else {
        return false;
    };
    if client.3 < 400 {
        return false;
    }
    let spots = layout(client, INVENTORY.load(Ordering::SeqCst), TALL.load(Ordering::SeqCst));
    if let Ok(mut saved) = LAYOUT.lock() {
        *saved = Some(spots);
    }
    let (x, y, w, h) = spots.panel;
    let _ = window.set_position(PhysicalPosition::new(x, y));
    let _ = window.set_size(PhysicalSize::new(w.max(320) as u32, h.max(64) as u32));
    true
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

/// Alt+R: read the market list once with OCR (the region the player drew) and send the lines.
fn read_depth(app: &AppHandle) {
    let roi = crate::map_mods_ocr::saved_region(app, DEPTH_ROI_KEY).or_else(|| {
        crate::screen_capture::game_client_rect().ok().map(|client| exchange_window_roi(client, INVENTORY.load(Ordering::SeqCst)))
    });
    let payload = match roi {
        None => DepthPayload { lines: vec![], error: Some("Path of Exile 2 is not running.".into()) },
        Some(roi) => match crate::map_mods_ocr::read_region(roi) {
            Ok(lines) => DepthPayload { lines, error: None },
            Err(error) => DepthPayload { lines: vec![], error: Some(error) },
        },
    };
    let _ = app.emit("vaal-street-depth", payload);
}

#[cfg(windows)]
mod hook {
    use super::*;
    use std::{mem::size_of, mem::zeroed, ptr::null_mut, sync::mpsc, thread, time::Duration};
    use windows_sys::Win32::{
        Foundation::{LPARAM, LRESULT, POINT, WPARAM},
        System::{LibraryLoader::GetModuleHandleW, Threading::GetCurrentThreadId},
        UI::{
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, MapVirtualKeyW, SendInput, INPUT, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT,
                KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEINPUT, VK_CONTROL,
                VK_DELETE, VK_LMENU, VK_MENU, VK_RETURN, VK_RMENU, VK_SPACE,
            },
            WindowsAndMessaging::*,
        },
    };

    enum Job {
        Copy(&'static str),
        Type(&'static str),
        Clear,
        Order,
        AltDown,
        AltUp,
        Depth,
    }

    static SENDER: Mutex<Option<mpsc::Sender<Job>>> = Mutex::new(None);
    static ALT_HELD: AtomicBool = AtomicBool::new(false);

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
            // Our own clicks (clearing a box) are injected: ignore them.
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
            if info.flags & LLKHF_INJECTED == 0 {
                if vk == VK_LMENU || vk == VK_RMENU || vk == VK_MENU {
                    if down && !ALT_HELD.swap(true, Ordering::SeqCst) {
                        post(Job::AltDown);
                    } else if up && ALT_HELD.swap(false, Ordering::SeqCst) {
                        post(Job::AltUp);
                    }
                } else if vk == 0x52 && down && ALT_HELD.load(Ordering::SeqCst) && game_in_front() {
                    post(Job::Depth);
                    return 1;
                } else if vk == VK_SPACE && game_in_front() {
                    let mut point = POINT { x: 0, y: 0 };
                    GetCursorPos(&mut point);
                    if matches!(spot_at(point.x, point.y), Some(Target::Want | Target::Have)) {
                        if down {
                            post(Job::Clear);
                        }
                        return 1;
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

    fn click() -> [INPUT; 2] {
        let event = |flags| unsafe {
            let mut value: INPUT = zeroed();
            value.r#type = INPUT_MOUSE;
            value.Anonymous.mi = MOUSEINPUT { dwFlags: flags, ..zeroed() };
            value
        };
        [event(MOUSEEVENTF_LEFTDOWN), event(MOUSEEVENTF_LEFTUP)]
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

    /// Space over a box: focus it and empty it, as Exile-UI does.
    fn clear_box() {
        let mut inputs = click().to_vec();
        inputs.extend(select_all());
        inputs.extend([key(VK_DELETE, false), key(VK_DELETE, true), key(VK_RETURN, false), key(VK_RETURN, true)]);
        send(&inputs);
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
                    Job::Copy(side) => copy_box(&worker_app, side),
                    Job::Type(side) => type_box(side),
                    Job::Clear => {
                        clear_box();
                        let _ = worker_app.emit("vaal-street-cleared", ());
                    }
                    Job::Order => {
                        let _ = worker_app.emit("vaal-street-order", ());
                    }
                    // Holding Alt hides the panel so it never covers what the game shows then.
                    Job::AltDown => {
                        if let Some(window) = worker_app.get_webview_window(LABEL) {
                            let _ = window.hide();
                        }
                    }
                    Job::AltUp => {
                        if let Some(window) = worker_app.get_webview_window(LABEL) {
                            crate::bands::show_quiet(&window);
                        }
                    }
                    Job::Depth => read_depth(&worker_app),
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
        let spots = layout((0, 0, 1920, 1080), true, false);
        assert_eq!(spots.want.1, spots.have.1);
        assert!(spots.have.0 > spots.want.0 + spots.want.2);
        assert!(spots.order.1 > spots.want.1 + spots.want.3);
        assert!(spots.panel.1 >= 0);
        assert!(spots.panel.1 + spots.panel.3 <= spots.want.1);
        let big = layout((0, 0, 3840, 2160), true, false);
        assert!((big.want.2 - spots.want.2 * 2).abs() <= 1);
    }

    #[test]
    fn layout_follows_the_client_position() {
        let a = layout((0, 0, 1920, 1080), true, false);
        let b = layout((100, 50, 1920, 1080), true, false);
        assert_eq!((b.want.0 - a.want.0, b.want.1 - a.want.1), (100, 50));
    }

    #[test]
    fn closed_inventory_centres_the_exchange() {
        let open = layout((0, 0, 1920, 1080), true, false);
        let closed = layout((0, 0, 1920, 1080), false, false);
        assert_eq!(closed.want.0 - open.want.0, (1080.0f64 * 0.3083).round() as i32);
        assert_eq!(closed.want.1, open.want.1);
    }

    #[test]
    fn tall_panel_never_covers_the_boxes() {
        let tall = layout((0, 0, 1920, 1080), true, true);
        assert!(tall.panel.3 > layout((0, 0, 1920, 1080), true, false).panel.3);
        assert!(tall.panel.1 >= 0);
        assert!(tall.panel.1 + tall.panel.3 <= tall.want.1);
    }

    #[test]
    fn default_market_area_is_the_exchange_window() {
        let (left, top, right, bottom) = exchange_window_roi((0, 0, 1920, 1080), true);
        assert!(left > 0.0 && right < 1.0 && left < right && top < bottom);
        let spots = layout((0, 0, 1920, 1080), true, false);
        assert!(((left * 1920.0) as i32 - spots.panel.0).abs() <= 1);
    }

    #[test]
    fn hit_finds_each_target() {
        let spots = layout((0, 0, 1920, 1080), true, false);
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
