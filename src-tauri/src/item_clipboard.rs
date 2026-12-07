#[tauri::command]
pub fn read_item_clipboard(window: tauri::WebviewWindow) -> Result<String, String> {
    if !matches!(window.label(), "overlay" | "main") {
        return Err("Clipboard check is only available in the main window and overlay".into());
    }
    read_text()
}

/// Fast, zero-lock OS clipboard sequence counter so Conveyor only reads clipboard text when the
/// player actually pressed Ctrl+C (never contends with PoE 2 for the clipboard lock).
#[tauri::command]
pub fn clipboard_sequence(window: tauri::WebviewWindow) -> Result<u32, String> {
    if !matches!(window.label(), "overlay" | "main") {
        return Err("Clipboard check is only available in the main window and overlay".into());
    }
    Ok(sequence_number())
}

/// Payload of the `item-copied` event: one Ctrl+C on an item inside PoE 2.
#[derive(Clone, serde::Serialize)]
pub struct CopiedItem {
    pub text: String,
    pub seq: u32,
}

fn looks_like_item(text: &str) -> bool {
    let head = text.trim_start();
    head.starts_with("Item Class:") || head.starts_with("Класс предмета:")
        || (head.contains("Item Class:") && head.contains("Rarity:"))
}

/// Watches the clipboard from a native thread so Conveyor keeps receiving items while the game
/// is in front and the Exile Desk window is hidden or minimized (webview timers get throttled
/// there). Only reads the clipboard after a copy made while PoE 2 is the foreground window, so
/// it never touches what the player copies in other apps. Cost: one counter read per 120 ms.
#[cfg(windows)]
pub fn start_watcher(app: tauri::AppHandle) {
    use tauri::Emitter;
    std::thread::Builder::new()
        .name("item-clipboard".into())
        .spawn(move || {
            let mut last = sequence_number();
            loop {
                std::thread::sleep(std::time::Duration::from_millis(120));
                let seq = sequence_number();
                if seq == last {
                    continue;
                }
                last = seq;
                if !game_in_front() {
                    continue;
                }
                // PoE may still hold the clipboard for a moment right after writing it.
                let mut text = None;
                for _ in 0..6 {
                    match read_text() {
                        Ok(value) => {
                            text = Some(value);
                            break;
                        }
                        Err(_) => std::thread::sleep(std::time::Duration::from_millis(25)),
                    }
                }
                if let Some(text) = text.filter(|text| looks_like_item(text)) {
                    let _ = app.emit("item-copied", CopiedItem { text, seq });
                }
            }
        })
        .ok();
}

#[cfg(not(windows))]
pub fn start_watcher(_: tauri::AppHandle) {}

/// One-key price check (like Awakened PoE Trade's Ctrl+D): sends Ctrl+C to PoE 2 for the item under
/// the cursor and waits until the game has written it to the clipboard. Returns true when a new
/// item landed in the clipboard; false leaves whatever was copied before.
#[cfg(windows)]
pub fn copy_item_from_game() -> bool {
    use std::{
        mem::{size_of, zeroed},
        thread,
        time::Duration,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, MapVirtualKeyW, SendInput, INPUT, INPUT_KEYBOARD, KEYBDINPUT,
        KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    if !game_in_front() {
        return false;
    }
    const VK_C: u16 = 0x43;
    let before = sequence_number();
    unsafe {
        // PoE ignores injected keys without a hardware scan code.
        let input = |key: u16, up: bool| {
            let mut value: INPUT = zeroed();
            value.r#type = INPUT_KEYBOARD;
            value.Anonymous.ki = KEYBDINPUT {
                wVk: key,
                wScan: MapVirtualKeyW(u32::from(key), MAPVK_VK_TO_VSC) as u16,
                dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                ..zeroed()
            };
            value
        };
        let held = |key: u16| GetAsyncKeyState(i32::from(key)) < 0;
        // Shift/Alt/Win from the hotkey would turn Ctrl+C into another game action: lift them first.
        let mut keys: Vec<INPUT> = [VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN]
            .into_iter()
            .filter(|key| held(*key))
            .map(|key| input(key, true))
            .collect();
        let ctrl_held = held(VK_CONTROL);
        if !ctrl_held {
            keys.push(input(VK_CONTROL, false));
        }
        keys.push(input(VK_C, false));
        keys.push(input(VK_C, true));
        if !ctrl_held {
            keys.push(input(VK_CONTROL, true));
        }
        for key in &keys {
            if SendInput(1, key, size_of::<INPUT>() as i32) != 1 {
                return false;
            }
            thread::sleep(Duration::from_millis(6));
        }
    }
    for _ in 0..40 {
        if sequence_number() != before {
            // Give PoE a moment to release the clipboard lock.
            thread::sleep(Duration::from_millis(20));
            return true;
        }
        thread::sleep(Duration::from_millis(10));
    }
    false
}

#[cfg(not(windows))]
pub fn copy_item_from_game() -> bool {
    false
}

#[cfg(windows)]
fn game_in_front() -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetForegroundWindow};
    let window = unsafe { GetForegroundWindow() };
    if window.is_null() {
        return false;
    }
    let mut class = [0u16; 32];
    let length = unsafe { GetClassNameW(window, class.as_mut_ptr(), class.len() as i32) };
    length > 0 && class[..length as usize].iter().copied().eq("POEWindowClass".encode_utf16())
}

#[cfg(test)]
mod tests {
    #[test]
    fn recognises_item_text() {
        assert!(super::looks_like_item("Item Class: Waystones\nRarity: Rare\n"));
        assert!(super::looks_like_item("Класс предмета: Путевые камни\nРедкость: Редкий"));
        assert!(!super::looks_like_item("hello"));
    }
}

#[cfg(windows)]
pub(crate) fn sequence_number() -> u32 {
    use windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber;
    unsafe { GetClipboardSequenceNumber() }
}

#[cfg(not(windows))]
pub(crate) fn sequence_number() -> u32 {
    0
}

/// Clipboard text for other modules (Vaal Street reads the amount the game copied).
pub(crate) fn read_clipboard_text() -> Result<String, String> {
    read_text()
}

#[cfg(windows)]
fn read_text() -> Result<String, String> {
    use windows_sys::Win32::System::{
        DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard},
        Memory::{GlobalLock, GlobalSize, GlobalUnlock},
    };

    if unsafe { OpenClipboard(std::ptr::null_mut()) } == 0 {
        return Err("The clipboard is busy. Try again.".into());
    }
    let result = (|| {
        const CF_UNICODETEXT: u32 = 13;
        const MAX_BYTES: usize = 131_072;
        let handle = unsafe { GetClipboardData(CF_UNICODETEXT) };
        if handle.is_null() {
            return Ok(String::new());
        }
        let size = unsafe { GlobalSize(handle) };
        if size < 2 || size > MAX_BYTES {
            return Err("The item text is too large.".into());
        }
        let start = unsafe { GlobalLock(handle) }.cast::<u16>();
        if start.is_null() {
            return Err("Couldn't read the clipboard.".into());
        }
        let data = unsafe { std::slice::from_raw_parts(start, size / 2) };
        let end = data.iter().position(|&word| word == 0).unwrap_or(data.len());
        let text = String::from_utf16_lossy(&data[..end]);
        unsafe { GlobalUnlock(handle) };
        Ok(text)
    })();
    unsafe { CloseClipboard() };
    result
}

#[cfg(not(windows))]
fn read_text() -> Result<String, String> {
    Err("Clipboard check is only available on Windows.".into())
}
