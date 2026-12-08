//! Quick repricing (Exile-UI's async-trade repricing): with the cursor on an item the player has listed
//! in a merchant tab, one hotkey copies the item (its "Note: ~price" line holds the price), right-clicks
//! it so the game opens its price box, and shows a small window of lower prices under the cursor. A
//! click on a price types it into the game's box (Ctrl+A, paste) and confirms it with Enter. Nothing
//! happens without the hotkey; every key we send follows one click of the player.
use serde::Serialize;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};

pub const LABEL: &str = "vaal-reprice";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenPayload {
    text: String,
    error: Option<String>,
}

/// Bumped on every open: the auto-close of an older open leaves a newer one alone.
static OPENED: AtomicU64 = AtomicU64::new(0);

/// Seconds the window stays up when nothing is clicked.
const AUTO_CLOSE_SECS: u64 = 25;

#[cfg(windows)]
mod input {
    use std::{mem::size_of, mem::zeroed, thread, time::Duration};
    use windows_sys::Win32::{
        Foundation::POINT,
        UI::{
            Input::KeyboardAndMouse::{
                MapVirtualKeyW, SendInput, INPUT, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC,
                MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP, MOUSEINPUT, VK_CONTROL, VK_ESCAPE, VK_RETURN,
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

    pub fn right_click() -> bool {
        let button = |flags| unsafe {
            let mut value: INPUT = zeroed();
            value.r#type = INPUT_MOUSE;
            value.Anonymous.mi = MOUSEINPUT { dwFlags: flags, ..zeroed() };
            value
        };
        send(&[button(MOUSEEVENTF_RIGHTDOWN), button(MOUSEEVENTF_RIGHTUP)])
    }

    /// Ctrl+A, Ctrl+V into the focused box, then Enter when `confirm`.
    pub fn paste(confirm: bool) -> bool {
        let mut keys = vec![
            key(VK_CONTROL, false),
            key(0x41, false),
            key(0x41, true),
            key(0x56, false),
            key(0x56, true),
            key(VK_CONTROL, true),
        ];
        if confirm {
            keys.push(key(VK_RETURN, false));
            keys.push(key(VK_RETURN, true));
        }
        send(&keys)
    }

    pub fn escape() -> bool {
        send(&[key(VK_ESCAPE, false), key(VK_ESCAPE, true)])
    }
}

/// The hotkey: copy the hovered listing, open the game's price box, show the suggestions there.
pub fn trigger(app: &AppHandle) {
    #[cfg(windows)]
    {
        let Some(window) = app.get_webview_window(LABEL) else {
            return;
        };
        // A second press closes it.
        if crate::bands::is_window_visible(&window) {
            crate::bands::hide_window(&window);
            return;
        }
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            if !input::game_in_front() {
                return;
            }
            let (x, y) = input::cursor();
            let copied = crate::item_clipboard::copy_item_from_game();
            let text = if copied { crate::item_clipboard::read_clipboard_text().unwrap_or_default() } else { String::new() };
            let priced = text.lines().any(|line| {
                let line = line.trim_start().to_ascii_lowercase();
                line.starts_with("note:") && (line.contains("~price") || line.contains("~b/o"))
            });
            let error = if !copied {
                Some("Nothing copied: hover an item you have listed in your merchant tab.".to_string())
            } else if !priced {
                Some("This item has no price note: hover one you listed for sale.".to_string())
            } else {
                // The game's price box opens on a right click on the listed item.
                std::thread::sleep(std::time::Duration::from_millis(80));
                input::right_click();
                None
            };
            let Some(window) = app.get_webview_window(LABEL) else {
                return;
            };
            let scale = window.scale_factor().unwrap_or(1.0);
            // The first suggestion right under the cursor, so hover → hotkey → click is one motion.
            let at = PhysicalPosition::new(x - (46.0 * scale) as i32, y - (58.0 * scale) as i32);
            let _ = window.set_position(at);
            crate::bands::never_activate(&window);
            let _ = window.emit("reprice-open", OpenPayload { text, error });
            crate::bands::show_quiet(&window);
            let ticket = OPENED.fetch_add(1, Ordering::SeqCst) + 1;
            let handle = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(AUTO_CLOSE_SECS));
                if OPENED.load(Ordering::SeqCst) == ticket {
                    if let Some(window) = handle.get_webview_window(LABEL) {
                        crate::bands::hide_window(&window);
                    }
                }
            });
        });
    }
    #[cfg(not(windows))]
    let _ = app;
}

/// A suggestion was clicked: hide the window and type the price into the game's box, confirmed with
/// Enter unless the player still has to switch the currency there.
#[tauri::command]
pub fn reprice_apply(app: AppHandle, value: String, confirm: bool) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LABEL) {
        crate::bands::hide_window(&window);
    }
    OPENED.fetch_add(1, Ordering::SeqCst);
    let clean: String = value.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect();
    if clean.is_empty() || clean.len() > 12 {
        return Err("Not a price.".into());
    }
    #[cfg(windows)]
    {
        if !input::game_in_front() {
            return Err("Path of Exile 2 is not in front: click its price box, then try again.".into());
        }
        crate::regex_shortcuts::write_clipboard(&app, &clean)?;
        std::thread::sleep(std::time::Duration::from_millis(40));
        if !input::paste(confirm) {
            return Err("Windows refused the key presses.".into());
        }
    }
    Ok(())
}

/// ✕ or a click elsewhere: hide the window; `escape` also closes the game's price box.
#[tauri::command]
pub fn reprice_close(app: AppHandle, escape: bool) {
    if let Some(window) = app.get_webview_window(LABEL) {
        crate::bands::hide_window(&window);
    }
    OPENED.fetch_add(1, Ordering::SeqCst);
    #[cfg(windows)]
    if escape && input::game_in_front() {
        input::escape();
    }
    #[cfg(not(windows))]
    let _ = escape;
}

/// The page reports the size of its content (CSS pixels).
#[tauri::command]
pub fn reprice_fit(window: tauri::WebviewWindow, width: f64, height: f64) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let _ = window.set_size(tauri::PhysicalSize::new((width * scale).round().clamp(120.0, 900.0) as u32, (height * scale).round().clamp(40.0, 900.0) as u32));
}
