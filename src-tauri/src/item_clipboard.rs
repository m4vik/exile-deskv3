#[tauri::command]
pub fn read_item_clipboard(window: tauri::WebviewWindow) -> Result<String, String> {
    if !matches!(window.label(), "overlay" | "main") {
        return Err("Проверка буфера доступна в главном окне и оверлее".into());
    }
    read_text()
}

/// Fast, zero-lock OS clipboard sequence counter so Conveyor only reads clipboard text when the
/// player actually pressed Ctrl+C (never contends with PoE 2 for the clipboard lock).
#[tauri::command]
pub fn clipboard_sequence(window: tauri::WebviewWindow) -> Result<u32, String> {
    if !matches!(window.label(), "overlay" | "main") {
        return Err("Проверка буфера доступна в главном окне и оверлее".into());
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
fn sequence_number() -> u32 {
    use windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber;
    unsafe { GetClipboardSequenceNumber() }
}

#[cfg(not(windows))]
fn sequence_number() -> u32 {
    0
}

#[cfg(windows)]
fn read_text() -> Result<String, String> {
    use windows_sys::Win32::System::{
        DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard},
        Memory::{GlobalLock, GlobalSize, GlobalUnlock},
    };

    if unsafe { OpenClipboard(std::ptr::null_mut()) } == 0 {
        return Err("Буфер обмена занят. Попробуй ещё раз.".into());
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
            return Err("Текст предмета не помещается в карточку.".into());
        }
        let start = unsafe { GlobalLock(handle) }.cast::<u16>();
        if start.is_null() {
            return Err("Не удалось прочитать буфер обмена.".into());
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
    Err("Проверка буфера доступна в Windows.".into())
}
