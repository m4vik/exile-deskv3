//! Quick repricing, by hand: the hotkey turns a reprice mode on (the small window stays up) or off.
//! While it is on, the player right-clicks an item they listed; the game opens its price box with the
//! price selected, and we copy that number (Ctrl+C on the selected text) and show lower prices. A click
//! on one types it into the box (Ctrl+A, paste). The player confirms the listing in the game; Enter is
//! only sent when they turned that on. We never click for the player.
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};

pub const LABEL: &str = "vaal-reprice";

static MODE: AtomicBool = AtomicBool::new(false);
/// Where the window was when a drag started (screen pixels).
static DRAG_START: std::sync::Mutex<Option<(i32, i32)>> = std::sync::Mutex::new(None);

/// Key of the window's place: x, y in pixels from the game window's top-left corner.
pub const POSITION_KEY: &str = "vaal-reprice-position";
static HOOK_THREAD: AtomicU32 = AtomicU32::new(0);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PricePayload {
    /// The number in the game's price box, when one was read.
    value: Option<f64>,
    /// Read from the item's "Note: ~price" line instead (the box was not focused).
    from_note: bool,
    currency: Option<String>,
    error: Option<String>,
}

/// "12", "1,5", "0.5" → the number; None for anything else (an item text, an empty box).
pub fn parse_price(text: &str) -> Option<f64> {
    let clean = text.trim().replace(',', ".");
    if clean.is_empty() || clean.len() > 12 || !clean.chars().all(|c| c.is_ascii_digit() || c == '.') {
        return None;
    }
    clean.parse::<f64>().ok().filter(|v| *v > 0.0 && v.is_finite())
}

/// The price in an item's "Note: ~price 12 exalted" / "~b/o" line: amount and currency.
pub fn note_price(text: &str) -> Option<(f64, String)> {
    for line in text.lines() {
        let lower = line.trim().to_ascii_lowercase();
        let Some(rest) = lower.strip_prefix("note:") else { continue };
        let rest = rest.trim();
        let rest = rest.strip_prefix("~price").or_else(|| rest.strip_prefix("~b/o"))?.trim();
        let mut parts = rest.split_whitespace();
        let amount = parts.next()?;
        let value = match amount.split_once('/') {
            Some((a, b)) => a.parse::<f64>().ok()? / b.parse::<f64>().ok()?,
            None => amount.replace(',', ".").parse::<f64>().ok()?,
        };
        let currency = parts.collect::<Vec<_>>().join(" ");
        return (value > 0.0).then_some((value, currency));
    }
    None
}

#[cfg(windows)]
mod input {
    use std::{mem::size_of, mem::zeroed, thread, time::Duration};
    use windows_sys::Win32::{
        Foundation::POINT,
        UI::{
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, MapVirtualKeyW, SendInput, INPUT, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, VK_CONTROL, VK_MENU,
                VK_RETURN, VK_SHIFT,
            },
            WindowsAndMessaging::{GetCursorPos, GetForegroundWindow},
        },
    };

    pub fn cursor() -> (i32, i32) {
        let mut point = POINT { x: 0, y: 0 };
        unsafe { GetCursorPos(&mut point) };
        (point.x, point.y)
    }

    pub fn game_in_front() -> bool {
        let window = unsafe { GetForegroundWindow() };
        window as isize != 0 && window as isize == crate::overlay::find_poe_window()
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

    fn send(inputs: &[INPUT]) -> bool {
        for input in inputs {
            if unsafe { SendInput(1, input, size_of::<INPUT>() as i32) } != 1 {
                return false;
            }
            thread::sleep(Duration::from_millis(8));
        }
        true
    }

    /// Shift or Alt still held from the player's hand would turn Ctrl+C into another game action.
    fn modifiers_up() -> Vec<INPUT> {
        [VK_SHIFT, VK_MENU].into_iter().filter(|k| unsafe { GetAsyncKeyState(i32::from(*k)) } < 0).map(|k| key(k, true)).collect()
    }

    /// Ctrl+C: the selected price in the focused box (or the hovered item when no box is focused).
    pub fn copy() -> bool {
        let mut keys = modifiers_up();
        keys.extend([key(VK_CONTROL, false), key(0x43, false), key(0x43, true), key(VK_CONTROL, true)]);
        send(&keys)
    }

    /// Ctrl+A, Ctrl+V into the focused box, then Enter when `confirm`.
    pub fn paste(confirm: bool) -> bool {
        let mut keys = modifiers_up();
        keys.extend([key(VK_CONTROL, false), key(0x41, false), key(0x41, true), key(0x56, false), key(0x56, true), key(VK_CONTROL, true)]);
        if confirm {
            keys.push(key(VK_RETURN, false));
            keys.push(key(VK_RETURN, true));
        }
        send(&keys)
    }
}

/// Copies what the game has selected and tells the window: the price box's number, or the item's note.
fn read_price(app: &AppHandle, place: bool) {
    #[cfg(windows)]
    {
        if !input::game_in_front() {
            return;
        }
        let (x, y) = input::cursor();
        let before = crate::item_clipboard::sequence_number();
        if !input::copy() {
            return;
        }
        let mut text = None;
        for _ in 0..30 {
            std::thread::sleep(std::time::Duration::from_millis(10));
            if crate::item_clipboard::sequence_number() != before {
                std::thread::sleep(std::time::Duration::from_millis(15));
                text = crate::item_clipboard::read_clipboard_text().ok();
                break;
            }
        }
        let payload = match text.as_deref() {
            None => PricePayload { value: None, from_note: false, currency: None, error: Some("Nothing copied: right-click an item you listed so its price box opens.".into()) },
            Some(text) => match (parse_price(text), note_price(text)) {
                (Some(value), _) => PricePayload { value: Some(value), from_note: false, currency: None, error: None },
                (None, Some((value, currency))) => PricePayload { value: Some(value), from_note: true, currency: Some(currency), error: None },
                _ => PricePayload { value: None, from_note: false, currency: None, error: Some("No price read. Right-click a listed item: its price box should open with the price selected.".into()) },
            },
        };
        let _ = (x, y, place);
        if let Some(window) = app.get_webview_window(LABEL) {
            let _ = window.emit("reprice-price", payload);
        }
    }
    #[cfg(not(windows))]
    let _ = (app, place);
}

#[cfg(windows)]
mod hook {
    use super::*;
    use std::{ptr::null_mut, sync::mpsc, sync::Mutex, thread, time::Duration};
    use windows_sys::Win32::{
        Foundation::{LPARAM, LRESULT, WPARAM},
        System::{LibraryLoader::GetModuleHandleW, Threading::GetCurrentThreadId},
        UI::WindowsAndMessaging::*,
    };

    static SENDER: Mutex<Option<mpsc::Sender<()>>> = Mutex::new(None);

    unsafe extern "system" fn mouse(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 && wparam as u32 == WM_RBUTTONUP {
            let info = &*(lparam as *const MSLLHOOKSTRUCT);
            if info.flags & LLMHF_INJECTED == 0 {
                if let Ok(sender) = SENDER.lock() {
                    if let Some(sender) = sender.as_ref() {
                        let _ = sender.send(());
                    }
                }
            }
        }
        CallNextHookEx(null_mut(), code, wparam, lparam)
    }

    pub fn start(app: AppHandle) {
        if HOOK_THREAD.load(Ordering::SeqCst) != 0 {
            return;
        }
        let (sender, receiver) = mpsc::channel::<()>();
        if let Ok(mut slot) = SENDER.lock() {
            *slot = Some(sender);
        }
        let worker = app.clone();
        thread::spawn(move || {
            while receiver.recv().is_ok() {
                if !MODE.load(Ordering::SeqCst) {
                    continue;
                }
                // Let the game open its price box and select the price first.
                thread::sleep(Duration::from_millis(220));
                // Clicks that came in meanwhile are the same box.
                while receiver.try_recv().is_ok() {}
                read_price(&worker, true);
            }
        });
        thread::spawn(move || unsafe {
            let mut message = MSG::default();
            PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE);
            let module = GetModuleHandleW(null_mut());
            let handle = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), module, 0);
            if handle.is_null() {
                let _ = app.emit("reprice-price", PricePayload { value: None, from_note: false, currency: None, error: Some("Couldn't watch the mouse.".into()) });
                return;
            }
            HOOK_THREAD.store(GetCurrentThreadId(), Ordering::SeqCst);
            while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {}
            UnhookWindowsHookEx(handle);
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

/// The saved place (game-relative pixels), if the player has moved the window before.
fn saved_position(app: &AppHandle) -> Option<(i32, i32)> {
    let state = app.state::<crate::Shared>();
    let raw = state.lock().ok().and_then(|engine| crate::get(&engine.db, POSITION_KEY).ok().flatten())?;
    let value: Vec<i32> = serde_json::from_str(&raw).ok()?;
    (value.len() == 2).then(|| (value[0], value[1]))
}

/// Puts the window at its saved place inside the game window; the default is the game's top-right
/// corner, clear of the item and the exchange. Called when the mode turns on, never on a read.
fn place_window(app: &AppHandle, window: &tauri::WebviewWindow) {
    let Ok((left, top, width, height)) = crate::screen_capture::game_client_rect() else {
        return;
    };
    let size = window.outer_size().map(|s| (s.width as i32, s.height as i32)).unwrap_or((260, 160));
    let (x, y) = match saved_position(app) {
        Some((x, y)) => (left + x, top + y),
        None => (left + width - size.0 - 24, top + (height as f64 * 0.12) as i32),
    };
    // Kept inside the game window, so it can never be dragged off the screen it is needed on.
    let x = x.clamp(left, (left + width - size.0).max(left));
    let y = y.clamp(top, (top + height - size.1).max(top));
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

/// Dragging the window by its header: "start", then "move" with the pointer's offset from where it
/// started (CSS pixels), then "end", which saves the new place.
#[tauri::command]
pub fn reprice_drag(app: AppHandle, window: tauri::WebviewWindow, phase: String, dx: f64, dy: f64) -> Result<(), String> {
    let scale = window.scale_factor().unwrap_or(1.0);
    match phase.as_str() {
        "start" => {
            let at = window.outer_position().map_err(|e| e.to_string())?;
            *DRAG_START.lock().map_err(|e| e.to_string())? = Some((at.x, at.y));
        }
        "move" => {
            let (x, y) = (*DRAG_START.lock().map_err(|e| e.to_string())?).ok_or("No drag started.")?;
            let _ = window.set_position(PhysicalPosition::new(x + (dx * scale).round() as i32, y + (dy * scale).round() as i32));
        }
        _ => {
            DRAG_START.lock().map_err(|e| e.to_string())?.take();
            let at = window.outer_position().map_err(|e| e.to_string())?;
            let (left, top, _, _) = crate::screen_capture::game_client_rect()?;
            let value = serde_json::to_string(&[at.x - left, at.y - top]).map_err(|e| e.to_string())?;
            let state = app.state::<crate::Shared>();
            let engine = state.lock().map_err(|e| e.to_string())?;
            crate::put(&engine.db, POSITION_KEY, &value)?;
        }
    }
    Ok(())
}

fn set_mode(app: &AppHandle, on: bool) {
    MODE.store(on, Ordering::SeqCst);
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    if on {
        place_window(app, &window);
        #[cfg(windows)]
        hook::start(app.clone());
        crate::bands::never_activate(&window);
        let _ = window.emit("reprice-mode", true);
        crate::bands::show_quiet(&window);
    } else {
        #[cfg(windows)]
        hook::stop();
        crate::bands::hide_window(&window);
        let _ = window.emit("reprice-mode", false);
    }
}

/// The hotkey: reprice mode on or off.
pub fn trigger(app: &AppHandle) {
    set_mode(app, !MODE.load(Ordering::SeqCst));
}

/// The window's ↻: copy the price selected in the game's box again.
#[tauri::command]
pub fn reprice_read(app: AppHandle) {
    std::thread::spawn(move || read_price(&app, false));
}

/// A price was clicked: type it into the game's box (Enter only when the player turned that on).
#[tauri::command]
pub fn reprice_apply(app: AppHandle, value: String, confirm: bool) -> Result<(), String> {
    let clean: String = value.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect();
    if parse_price(&clean).is_none() {
        return Err("Not a price.".into());
    }
    #[cfg(windows)]
    {
        if !input::game_in_front() {
            return Err("Path of Exile 2 is not in front.".into());
        }
        crate::regex_shortcuts::write_clipboard(&app, &clean)?;
        std::thread::sleep(std::time::Duration::from_millis(40));
        if !input::paste(confirm) {
            return Err("Windows refused the key presses.".into());
        }
    }
    #[cfg(not(windows))]
    let _ = (app, confirm);
    Ok(())
}

/// ✕: reprice mode off.
#[tauri::command]
pub fn reprice_close(app: AppHandle) {
    set_mode(&app, false);
}

/// The page reports the size of its content (CSS pixels).
#[tauri::command]
pub fn reprice_fit(window: tauri::WebviewWindow, width: f64, height: f64) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let _ = window.set_size(tauri::PhysicalSize::new((width * scale).round().clamp(120.0, 900.0) as u32, (height * scale).round().clamp(40.0, 900.0) as u32));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prices_from_the_box_and_from_the_note() {
        assert_eq!(parse_price(" 12 "), Some(12.0));
        assert_eq!(parse_price("1,5"), Some(1.5));
        assert_eq!(parse_price("Item Class: Rings"), None);
        assert_eq!(parse_price(""), None);
        assert_eq!(note_price("Rarity: Rare\n--------\nNote: ~price 12 exalted\n"), Some((12.0, "exalted".into())));
        assert_eq!(note_price("Note: ~b/o 1/2 divine"), Some((0.5, "divine".into())));
        assert_eq!(note_price("Rarity: Rare"), None);
    }
}
