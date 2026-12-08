use crate::{err, get, put, Shared};
use serde::Deserialize;
use std::{collections::BTreeMap, sync::RwLock};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut};

const KEY: &str = "regex-library-v1";
#[cfg(windows)]
static SCOPED_KEYS: RwLock<Vec<u32>> = RwLock::new(Vec::new());

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Library {
    quick_id: String,
    quick_key: Option<String>,
    #[serde(default)]
    favorite_keys: BTreeMap<String, String>,
    #[serde(default)]
    category_keys: BTreeMap<String, String>,
    entries: Vec<Entry>,
}
#[derive(Deserialize)]
struct Entry {
    id: String,
    query: String,
}

pub fn shortcut_code(shortcut: Shortcut) -> Option<u32> {
    let key = shortcut.key.to_string();
    let code = match key.as_bytes() {
        [b'K', b'e', b'y', letter @ b'A'..=b'Z'] => u32::from(*letter),
        [b'D', b'i', b'g', b'i', b't', digit @ b'0'..=b'9'] => u32::from(*digit),
        b"Space" => 32,
        [b'F', ..] => {
            111 + key[1..]
                .parse::<u32>()
                .ok()
                .filter(|n| (1..=24).contains(n))?
        }
        _ => return None,
    };
    let single_key = (48..=57).contains(&code) || ((112..=135).contains(&code) && code != 113);
    if shortcut.mods.intersects(Modifiers::SUPER)
        || (shortcut.mods.is_empty() && !single_key)
        || (code == 113 && shortcut.mods == Modifiers::CONTROL)
    {
        return None;
    }
    Some(
        code | ((shortcut.mods.contains(Modifiers::CONTROL) as u32) << 16)
            | ((shortcut.mods.contains(Modifiers::ALT) as u32) << 17)
            | ((shortcut.mods.contains(Modifiers::SHIFT) as u32) << 18),
    )
}

#[cfg(test)]
#[test]
fn scoped_shortcuts_match_windows_keys_and_preserve_unmodified_game_letters() {
    let code = |key: &str| shortcut_code(key.parse().unwrap());
    assert_eq!(code("3"), Some(0x33));
    assert_eq!(code("Alt+Control+J"), Some(0x3004a));
    assert_eq!(code("Shift+F9"), Some(0x40078));
    assert_eq!(code("Shift+Space"), Some(0x40020));
    assert_eq!(code("F9"), Some(0x78));
    assert_eq!(code("F2"), None);
    assert_eq!(code("K"), None);
}

fn configured_keys(lib: &Library) -> impl Iterator<Item = &String> {
    let main = lib.quick_key.iter().filter(|key| !key.is_empty());
    main.chain(lib.favorite_keys.values())
        .chain(lib.category_keys.values())
}

pub fn has_shortcut(code: u32) -> bool {
    #[cfg(windows)]
    return SCOPED_KEYS
        .try_read()
        .is_ok_and(|keys| keys.contains(&code));
    #[cfg(not(windows))]
    {
        let _ = code;
        false
    }
}

pub fn conflicts_with_scoped(shortcut: Shortcut) -> bool {
    shortcut_code(shortcut).is_some_and(has_shortcut)
}

fn refresh_shortcuts(lib: &Library) {
    #[cfg(windows)]
    if let Ok(mut keys) = SCOPED_KEYS.write() {
        let main = lib
            .quick_key
            .iter()
            .filter(|_| lib.entries.iter().any(|entry| entry.id == lib.quick_id));
        *keys = main
            .chain(
                lib.favorite_keys
                    .iter()
                    .filter(|(id, _)| lib.entries.iter().any(|entry| entry.id == **id))
                    .map(|(_, key)| key),
            )
            .chain(lib.category_keys.values())
            .filter_map(|key| key.parse().ok().and_then(shortcut_code))
            .collect();
    }
}

pub fn init(db: &rusqlite::Connection) -> Result<(), String> {
    if let Some(lib) = get(db, KEY)?.and_then(|raw| serde_json::from_str::<Library>(&raw).ok()) {
        refresh_shortcuts(&lib);
    }
    Ok(())
}

#[tauri::command]
pub fn compare_set_regex_library(
    state: State<Shared>,
    app: AppHandle,
    expected: Option<String>,
    value: String,
) -> Result<bool, String> {
    let library: Library = serde_json::from_str(&value).map_err(err)?;
    let mut keys = std::collections::BTreeSet::new();
    for key in configured_keys(&library) {
        let shortcut: Shortcut = key
            .parse()
            .map_err(|_| "Unsupported regex shortcut.")?;
        let code = shortcut_code(shortcut).ok_or("Unsupported regex shortcut.")?;
        if !keys.insert(code) || app.global_shortcut().is_registered(shortcut) {
            return Err(format!("Shortcut {key} is already assigned to another action."));
        }
    }
    let mut engine = state.lock().map_err(err)?;
    let tx = engine.db.transaction().map_err(err)?;
    if get(&tx, KEY)? != expected {
        return Ok(false);
    }
    put(&tx, KEY, &value)?;
    tx.commit().map_err(err)?;
    refresh_shortcuts(&library);
    Ok(true)
}

fn read_library(app: &AppHandle) -> Result<Library, String> {
    let state = app.state::<Shared>();
    let engine = state.lock().map_err(err)?;
    let missing = "Pick a regex for the quick hotkey in Settings.";
    let raw = get(&engine.db, KEY)?.ok_or(missing)?;
    serde_json::from_str(&raw).map_err(err)
}

fn query_for<'a>(library: &'a Library, id: &str) -> Result<&'a str, String> {
    library
        .entries
        .iter()
        .find(|entry| {
            entry.id == id
                && !entry.query.trim().is_empty()
                && !entry.query.contains(['\n', '\r', '\0'])
        })
        .map(|entry| entry.query.as_str())
        .ok_or_else(|| "Pick a regex for the quick hotkey.".into())
}

pub fn quick(app: &AppHandle) {
    #[cfg(windows)]
    let target =
        unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() } as isize;
    #[cfg(not(windows))]
    let target = 0;
    quick_at(app, target);
}

pub fn quick_at(app: &AppHandle, target: isize) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = read_library(&app)
            .and_then(|library| paste(&app, target, query_for(&library, &library.quick_id)?));
        if let Err(message) = result {
            let _ = app.emit("regex-hotkey-error", message);
        }
    });
}

#[cfg(windows)]
pub fn run_scoped(app: &AppHandle, target: isize, code: u32) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = (|| {
            let matches = |key: &str| key.parse().ok().and_then(shortcut_code) == Some(code);
            let library = read_library(&app)?;
            if library.quick_key.as_deref().is_some_and(matches) {
                return paste(&app, target, query_for(&library, &library.quick_id)?);
            }
            if let Some((id, _)) = library.favorite_keys.iter().find(|(_, key)| matches(key)) {
                return paste(&app, target, query_for(&library, id)?);
            }
            if let Some((category, _)) = library.category_keys.iter().find(|(_, key)| matches(key))
            {
                let handle = app.clone();
                let mode = format!("regex-custom:{category}");
                return app
                    .run_on_main_thread(move || {
                        if unsafe {
                            windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow()
                        } as isize
                            == target
                        {
                            let _ = crate::overlay::open_overlay(handle, mode);
                        }
                    })
                    .map_err(err);
            }
            Ok(())
        })();
        if let Err(message) = result {
            let _ = app.emit("regex-hotkey-error", message);
        }
    });
}
struct PasteGuard;
impl Drop for PasteGuard {
    fn drop(&mut self) {
        crate::overlay::set_pasting(false);
    }
}

#[tauri::command]
pub fn paste_overlay_regex(window: tauri::WebviewWindow, query: String) -> Result<(), String> {
    if window.label() != "overlay" {
        return Err("Open the regex popup over the game.".into());
    }
    if query.trim().is_empty() || query.len() > 4096 || query.contains(['\n', '\r', '\0']) {
        return Err("In-game search needs a single non-empty line.".into());
    }
    crate::overlay::set_pasting(true);
    let guard = PasteGuard;
    let sequence = write_clipboard(window.app_handle(), &query)?;
    let target = crate::overlay::hide_overlay_for_paste(&window)?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        if let Err(message) = paste_from_clipboard(target, sequence) {
            let _ = app.emit("regex-hotkey-error", message);
        }
    });
    Ok(())
}

pub(crate) fn paste(app: &AppHandle, target: isize, query: &str) -> Result<(), String> {
    paste_from_clipboard(target, write_clipboard(app, query)?)
}

#[cfg(windows)]
pub(crate) fn write_clipboard(app: &AppHandle, query: &str) -> Result<u32, String> {
    use std::mem::size_of;
    use windows_sys::Win32::{
        Foundation::GlobalFree,
        System::{
            DataExchange::{
                CloseClipboard, EmptyClipboard, GetClipboardSequenceNumber, OpenClipboard,
                SetClipboardData,
            },
            Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE},
        },
    };

    let owner = app
        .get_webview_window("main")
        .ok_or("The Exile Desk window is unavailable.")?
        .hwnd()
        .map_err(err)?;
    let utf16: Vec<u16> = query.encode_utf16().chain([0]).collect();
    unsafe {
        if OpenClipboard(owner.0 as _) == 0 {
            return Err("The clipboard is busy, try again.".into());
        }
        let result = (|| {
            let memory = GlobalAlloc(GMEM_MOVEABLE, utf16.len() * size_of::<u16>());
            if memory.is_null() {
                return Err("Could not allocate clipboard memory.");
            }
            let buffer = GlobalLock(memory).cast::<u16>();
            if buffer.is_null() {
                GlobalFree(memory);
                return Err("Could not write the regex to the clipboard.");
            }
            std::ptr::copy_nonoverlapping(utf16.as_ptr(), buffer, utf16.len());
            GlobalUnlock(memory);
            if EmptyClipboard() == 0 || SetClipboardData(13, memory).is_null() {
                GlobalFree(memory);
                return Err("Could not write the regex to the clipboard.");
            }
            Ok(GetClipboardSequenceNumber())
        })();
        CloseClipboard();
        result.map_err(str::to_owned)
    }
}

#[cfg(windows)]
fn paste_from_clipboard(target: isize, sequence: u32) -> Result<(), String> {
    let result = send_paste(target, sequence);
    if let Err(message) = &result {
        paste_log(&format!("failed: {message}"));
    }
    result
}

#[cfg(windows)]
fn send_paste(target: isize, sequence: u32) -> Result<(), String> {
    use std::{
        mem::{size_of, zeroed},
        thread,
        time::Duration,
    };
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        System::{
            DataExchange::GetClipboardSequenceNumber,
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
        UI::{
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, MapVirtualKeyW, SendInput, INPUT, INPUT_KEYBOARD, KEYBDINPUT,
                KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, VK_CONTROL, VK_DELETE,
                VK_LBUTTON, VK_LWIN, VK_MENU, VK_RETURN, VK_RWIN, VK_SHIFT,
            },
            WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId},
        },
    };
    unsafe {
        const NO_FOCUS: &str = "The game did not get focus; the regex is on the clipboard — paste it with Ctrl+V.";
        if target == 0 {
            return Err(NO_FOCUS.into());
        }
        // The game handles the activation asynchronously: wait for it, retry once, then let it settle,
        // otherwise the first keystrokes are dropped.
        let mut focused = false;
        for attempt in 0..50 {
            if GetForegroundWindow() as isize == target {
                focused = true;
                break;
            }
            if attempt == 20 {
                crate::overlay::restore_focus(target);
            }
            thread::sleep(Duration::from_millis(10));
        }
        if !focused {
            return Err(NO_FOCUS.into());
        }
        thread::sleep(Duration::from_millis(80));
        // Identify the window. Like Exile-UI (ahk_group by exe) and Awakened PoE Trade (by title), accept either
        // signal; the process path may be unreadable, so it is not required.
        let mut pid = 0;
        GetWindowThreadProcessId(target as _, &mut pid);
        let mut path = String::new();
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if !process.is_null() {
            let mut buffer = [0u16; 1024];
            let mut length = buffer.len() as u32;
            if QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut length) != 0 {
                path = String::from_utf16_lossy(&buffer[..length as usize]).to_ascii_lowercase();
            }
            CloseHandle(process);
        }
        let executable = path.rsplit('\\').next().unwrap_or_default().to_owned();
        let mut title = [0u16; 128];
        let length = GetWindowTextW(target as _, title.as_mut_ptr(), title.len() as i32).max(0);
        let title = String::from_utf16_lossy(&title[..length as usize]);
        paste_log(&format!("target {target:#x} pid {pid} exe '{executable}' title '{title}'"));
        if !executable.starts_with("pathofexile") && !title.starts_with("Path of Exile") {
            return Err(format!(
                "Paste cancelled: the active window is not PoE 2 ({}). The regex is on the clipboard, paste it with Ctrl+V.",
                if title.is_empty() { executable.as_str() } else { title.as_str() }
            ));
        }
        // Wait for the user to let go of the hotkey and the mouse (Exile-UI: KeyWait LButton). Anything still
        // held after that is released by us, the way AHK's SendInput does, instead of cancelling the paste.
        let modifiers = [VK_CONTROL, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN, VK_LBUTTON];
        let held = || -> Vec<u16> {
            modifiers.iter().copied().filter(|key| GetAsyncKeyState(i32::from(*key)) < 0).collect()
        };
        for _ in 0..50 {
            if held().is_empty() {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        let still = held();
        if GetClipboardSequenceNumber() != sequence {
            paste_log("clipboard changed by another program after we wrote it");
        }
        // Same keystrokes as Exile-UI (AHK `SendInput ^{f}`, Sleep 100, `{DEL}^{v}{Enter}`) and Awakened PoE
        // Trade (uiohook keyTap). Both send the hardware scan code with every key; PoE ignores events whose
        // scan code is 0, which is what a bare virtual-key SendInput produces.
        let input = |key: u16, up: bool| {
            let mut value: INPUT = zeroed();
            value.r#type = INPUT_KEYBOARD;
            let extended = key == VK_DELETE;
            value.Anonymous.ki = KEYBDINPUT {
                wVk: key,
                wScan: MapVirtualKeyW(u32::from(key), MAPVK_VK_TO_VSC) as u16,
                dwFlags: (if up { KEYEVENTF_KEYUP } else { 0 })
                    | (if extended { KEYEVENTF_EXTENDEDKEY } else { 0 }),
                ..zeroed()
            };
            value
        };
        let send = |keys: &[INPUT]| -> Result<(), String> {
            if GetForegroundWindow() as isize != target {
                return Err("Paste interrupted: the game lost focus. The regex is on the clipboard, paste it with Ctrl+V.".into());
            }
            for key in keys {
                if SendInput(1, key, size_of::<INPUT>() as i32) != 1 {
                    return Err("Windows blocked the key presses. The regex is on the clipboard, paste it with Ctrl+V.".into());
                }
                thread::sleep(Duration::from_millis(8));
            }
            Ok(())
        };
        let chord = |key: u16| [input(VK_CONTROL, false), input(key, false), input(key, true), input(VK_CONTROL, true)];
        const VK_A: u16 = 0x41;
        const VK_F: u16 = 0x46;
        const VK_V: u16 = 0x56;
        let released: Vec<INPUT> = still.iter().filter(|key| **key != VK_LBUTTON).map(|key| input(*key, true)).collect();
        if !still.is_empty() {
            paste_log(&format!("still held {still:?}, releasing keyboard modifiers"));
            send(&released)?;
        }
        paste_log("Ctrl+F");
        send(&chord(VK_F))?;
        thread::sleep(Duration::from_millis(100));
        paste_log("Ctrl+A, Delete, Ctrl+V, Enter");
        send(&chord(VK_A))?;
        thread::sleep(Duration::from_millis(20));
        send(&[input(VK_DELETE, false), input(VK_DELETE, true)])?;
        send(&chord(VK_V))?;
        send(&[input(VK_RETURN, false), input(VK_RETURN, true)])?;
        if game_is_elevated(pid) {
            paste_log("game runs elevated, input is blocked by UIPI");
            return Err("PoE 2 is running as administrator and Windows blocks key presses from Exile Desk. Run Exile Desk as administrator too.".into());
        }
        paste_log("sent");
    }
    Ok(())
}

/// Appends a line to %TEMP%\exile-desk-paste.log so a failed in-game paste can be diagnosed.
fn paste_log(line: &str) {
    use std::io::Write;
    let path = std::env::temp_dir().join("exile-desk-paste.log");
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or_default();
        let _ = writeln!(file, "{now} {line}");
    }
}

/// True when the game runs with a higher integrity level than us: Windows then drops our SendInput silently.
#[cfg(windows)]
fn game_is_elevated(pid: u32) -> bool {
    use std::mem::size_of;
    use windows_sys::Win32::{
        Foundation::{CloseHandle, HANDLE},
        Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY},
        System::Threading::{
            GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
        },
    };
    unsafe fn elevated(process: HANDLE) -> Option<bool> {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(process, TOKEN_QUERY, &mut token) == 0 {
            return None;
        }
        let mut value = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut size = 0;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            (&mut value as *mut TOKEN_ELEVATION).cast(),
            size_of::<TOKEN_ELEVATION>() as u32,
            &mut size,
        );
        CloseHandle(token);
        (ok != 0).then_some(value.TokenIsElevated != 0)
    }
    unsafe {
        if elevated(GetCurrentProcess()).unwrap_or(false) {
            return false;
        }
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return false;
        }
        let game = elevated(process);
        CloseHandle(process);
        // A medium-integrity process cannot open an elevated process's token, so a refusal means elevated.
        game.unwrap_or(true)
    }
}

#[cfg(not(windows))]
pub(crate) fn write_clipboard(_: &AppHandle, _: &str) -> Result<u32, String> {
    Err("Global paste is only available on Windows.".into())
}

#[cfg(not(windows))]
fn paste_from_clipboard(_: isize, _: u32) -> Result<(), String> {
    Err("Global paste is only available on Windows.".into())
}
