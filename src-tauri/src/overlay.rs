use crate::err;
use std::sync::{
    atomic::{AtomicBool, AtomicIsize, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

static RETURN_FOCUS: AtomicIsize = AtomicIsize::new(0);
static PASTING: AtomicBool = AtomicBool::new(false);

pub fn set_pasting(active: bool) {
    PASTING.store(active, Ordering::SeqCst);
}

#[cfg(windows)]
pub fn find_poe_window() -> isize {
    use windows_sys::Win32::UI::WindowsAndMessaging::FindWindowW;
    let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
    unsafe { FindWindowW(class.as_ptr(), std::ptr::null()) as isize }
}

#[cfg(not(windows))]
pub fn find_poe_window() -> isize {
    0
}

#[cfg(windows)]
fn foreground() -> (isize, Option<(f64, f64)>) {
    use windows_sys::Win32::{
        Foundation::RECT,
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect},
    };
    let handle = unsafe { GetForegroundWindow() };
    let mut bounds = RECT::default();
    let center = if !handle.is_null() && unsafe { GetWindowRect(handle, &mut bounds) } != 0 {
        Some((
            (f64::from(bounds.left) + f64::from(bounds.right)) / 2.0,
            (f64::from(bounds.top) + f64::from(bounds.bottom)) / 2.0,
        ))
    } else {
        None
    };
    (handle as isize, center)
}

#[cfg(not(windows))]
fn foreground() -> (isize, Option<(f64, f64)>) {
    (0, None)
}

/// Gives the foreground back to the game. Windows may refuse a plain SetForegroundWindow (foreground lock),
/// so fall back to attaching our input queue to the current foreground thread for the duration of the call.
#[cfg(windows)]
pub fn restore_focus(handle: isize) {
    use windows_sys::Win32::{
        System::Threading::{AttachThreadInput, GetCurrentThreadId},
        UI::WindowsAndMessaging::{
            BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, SetForegroundWindow,
        },
    };
    if handle == 0 {
        return;
    }
    unsafe {
        if SetForegroundWindow(handle as _) != 0 && GetForegroundWindow() as isize == handle {
            return;
        }
        let current = GetCurrentThreadId();
        let foreground = GetWindowThreadProcessId(GetForegroundWindow(), std::ptr::null_mut());
        let attached = foreground != 0 && foreground != current && AttachThreadInput(current, foreground, 1) != 0;
        BringWindowToTop(handle as _);
        SetForegroundWindow(handle as _);
        if attached {
            AttachThreadInput(current, foreground, 0);
        }
    }
}

#[cfg(not(windows))]
pub fn restore_focus(_: isize) {}

pub fn hide_overlay(window: &WebviewWindow) -> Result<isize, String> {
    let focused = window.is_focused().map_err(err)?;
    window.hide().map_err(err)?;
    let previous = RETURN_FOCUS.swap(0, Ordering::SeqCst);
    if focused {
        restore_focus(previous);
    }
    window.emit("overlay-layout", "hide").map_err(err)?;
    Ok(if focused { previous } else { 0 })
}

/// Hides the overlay specifically for pasting into PoE 2: always hands focus back to the saved
/// game window (or `POEWindowClass` fallback) even if WebView focus already started shifting.
pub fn hide_overlay_for_paste(window: &WebviewWindow) -> Result<isize, String> {
    window.hide().map_err(err)?;
    let previous = RETURN_FOCUS.swap(0, Ordering::SeqCst);
    let target = if previous != 0 { previous } else { find_poe_window() };
    if target != 0 {
        restore_focus(target);
    }
    window.emit("overlay-layout", "hide").map_err(err)?;
    Ok(target)
}

/// Where a popup should appear: at the cursor for the in-game menus, centred for full panels.
#[derive(Clone, Copy)]
enum Anchor {
    Cursor { x: i32, y: i32, centred: bool },
    Centre,
}

static ANCHOR: Mutex<Option<(Anchor, PhysicalPosition<i32>, PhysicalSize<u32>)>> = Mutex::new(None);

#[cfg(windows)]
fn cursor() -> Option<(i32, i32)> {
    use windows_sys::Win32::{Foundation::POINT, UI::WindowsAndMessaging::GetCursorPos};
    let mut point = POINT { x: 0, y: 0 };
    (unsafe { GetCursorPos(&mut point) } != 0).then_some((point.x, point.y))
}

#[cfg(not(windows))]
fn cursor() -> Option<(i32, i32)> {
    None
}

/// Keeps the popup fully on the monitor: opens below-right of the cursor and flips
/// to the other side when there is no room.
fn position(anchor: Anchor, origin: PhysicalPosition<i32>, area: PhysicalSize<u32>, size: PhysicalSize<u32>, scale: f64) -> PhysicalPosition<i32> {
    let (w, h) = (size.width as i32, size.height as i32);
    let (aw, ah) = (area.width as i32, area.height as i32);
    let gap = (6.0 * scale).round() as i32;
    let (x, y) = match anchor {
        Anchor::Centre => (origin.x + (aw - w) / 2, origin.y + (ah - h) / 2),
        Anchor::Cursor { x, y, centred: true } => (x - w / 2, y - h / 2),
        Anchor::Cursor { x, y, centred: false } => (
            if x + gap + w <= origin.x + aw { x + gap } else { x - gap - w },
            if y + gap + h <= origin.y + ah { y + gap } else { y - gap - h },
        ),
    };
    PhysicalPosition::new(
        x.clamp(origin.x, (origin.x + aw - w).max(origin.x)),
        y.clamp(origin.y, (origin.y + ah - h).max(origin.y)),
    )
}

fn place(window: &WebviewWindow, mode: &str, point: Option<(f64, f64)>) -> Result<(), String> {
    let popup = mode == "compact" || mode.starts_with("regex-");
    let pointer = if popup { cursor() } else { None };
    let probe = pointer.map(|(x, y)| (f64::from(x), f64::from(y))).or(point);
    let monitor = match probe {
        Some((x, y)) => window.monitor_from_point(x, y).map_err(err)?,
        None => window.current_monitor().map_err(err)?,
    }
    .or(window.primary_monitor().map_err(err)?)
    .ok_or("No monitor available for the overlay")?;
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    // Popups start at their usual size; the page then reports its real size via fit_overlay.
    let (width, height) = match mode {
        "expand" => (1160.0, 780.0),
        "price" => (440.0, 600.0),
        "compact" => (316.0, 330.0),
        value if value.starts_with("regex-") => (336.0, 300.0),
        _ => (316.0, 330.0),
    };
    let size = PhysicalSize::new(
        ((width * scale).round() as u32).min(area.size.width.saturating_sub(24).max(1)),
        ((height * scale).round() as u32).min(area.size.height.saturating_sub(24).max(1)),
    );
    let anchor = match pointer {
        Some((x, y)) => Anchor::Cursor { x, y, centred: mode == "compact" },
        None => Anchor::Centre,
    };
    *ANCHOR.lock().map_err(err)? = Some((anchor, area.position, area.size));
    window.set_size(size).map_err(err)?;
    window
        .set_position(position(anchor, area.position, area.size, size, scale))
        .map_err(err)
}

/// Sizes the campaign HUD to its content so nothing is clipped or scrolled. The top-left corner stays
/// where the player put it; the HUD only moves up if it would otherwise leave the screen.
#[tauri::command]
pub fn fit_hud(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    if !matches!(window.label(),"hud"|"skills"|"guide") || !(1.0..=4000.0).contains(&width) || !(1.0..=4000.0).contains(&height) {
        return Ok(());
    }
    let monitor = window
        .current_monitor()
        .map_err(err)?
        .or(window.primary_monitor().map_err(err)?)
        .ok_or("No monitor available for the HUD")?;
    let area = monitor.work_area();
    let scale = window.scale_factor().map_err(err)?;
    let size = PhysicalSize::new(
        ((width * scale).ceil() as u32).min(area.size.width.max(1)),
        ((height * scale).ceil() as u32).min(area.size.height.max(1)),
    );
    if window.inner_size().map_err(err)? != size {
        window.set_size(size).map_err(err)?;
    }
    let position = window.outer_position().map_err(err)?;
    let right = area.position.x + area.size.width as i32;
    let bottom = area.position.y + area.size.height as i32;
    let x = position.x.clamp(area.position.x, right - size.width as i32);
    let y = position.y.clamp(area.position.y, bottom - size.height as i32);
    if x != position.x || y != position.y {
        window.set_position(PhysicalPosition::new(x, y)).map_err(err)?;
    }
    Ok(())
}

/// Shrinks or grows the overlay to the popup the page is showing, keeping it next to
/// the cursor it was opened at.
#[tauri::command]
pub fn fit_overlay(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    if window.label() != "overlay" || !(1.0..=4000.0).contains(&width) || !(1.0..=4000.0).contains(&height) {
        return Ok(());
    }
    let Some((anchor, origin, area)) = *ANCHOR.lock().map_err(err)? else {
        return Ok(());
    };
    let scale = window.scale_factor().map_err(err)?;
    let size = PhysicalSize::new(
        ((width * scale).ceil() as u32).min(area.width.max(1)),
        ((height * scale).ceil() as u32).min(area.height.max(1)),
    );
    if window.inner_size().map_err(err)? == size {
        return Ok(());
    }
    window.set_size(size).map_err(err)?;
    window
        .set_position(position(anchor, origin, area, size, scale))
        .map_err(err)
}

#[tauri::command]
pub fn open_overlay(app: AppHandle, mode: String) -> Result<(), String> {
    let window = app
        .get_webview_window("overlay")
        .ok_or("The in-game overlay is unavailable")?;
    let visible = window.is_visible().map_err(err)?;
    if mode == "hide" && PASTING.load(Ordering::SeqCst) {
        return Ok(());
    }
    if mode == "hide" || (mode == "toggle" && visible && window.is_focused().map_err(err)?) {
        return hide_overlay(&window).map(|_| ());
    }

    let bring_forward = !visible || !window.is_focused().map_err(err)?;
    let point = if bring_forward {
        let (handle, point) = foreground();
        RETURN_FOCUS.store(handle, Ordering::SeqCst);
        point
    } else {
        None
    };
    let layout = match mode.as_str() {
        custom if custom.starts_with("regex-custom:") => custom,
        "expand" | "price" | "regex-menu" | "regex-category-1" | "regex-category-2"
        | "regex-category-3" => mode.as_str(),
        _ => "compact",
    };
    place(&window, layout, point)?;
    window.emit("overlay-layout", layout).map_err(err)?;
    if bring_forward {
        window.show().map_err(err)?;
        window.set_focus().map_err(err)?;
    }
    Ok(())
}
