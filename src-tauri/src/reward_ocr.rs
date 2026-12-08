//! Reward prices on screen: one key press captures the game window (pixels already on screen, no
//! memory reading), Windows OCR reads the text lines with their boxes, and the `rewards` overlay
//! window matches them to item names and draws price tags. Works for any window that lists rewards
//! by name: Expedition / Runes of Aldur Remnant recipes, vendor panels (Rog, Gwennen, Tujen, Dannig),
//! Ritual altar, reward chests.
use crate::err;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};

pub const LABEL: &str = "rewards";
/// One scan at a time: a second press while reading just toggles the overlay off.
static BUSY: AtomicBool = AtomicBool::new(false);

/// A recognised text line in game-client physical pixels.
#[derive(Clone, Debug, Serialize)]
pub struct Line {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Scan {
    pub lines: Vec<Line>,
    /// Game client size in physical pixels; the overlay window covers exactly this area.
    pub width: i32,
    pub height: i32,
    pub millis: u64,
    pub error: Option<String>,
}

/// Light game text on dark panels → dark text on a light background, which Windows OCR reads far
/// better. Max channel keeps coloured item names (currency yellow, rune blue) as dark as white text.
pub fn prepare(pixels: &mut [u8]) {
    for pixel in pixels.chunks_exact_mut(4) {
        let value = 255 - pixel[0].max(pixel[1]).max(pixel[2]);
        pixel.copy_from_slice(&[value, value, value, 255]);
    }
}

/// Upscales by an integer factor (nearest neighbour): small UI text at 1080p reads much better ×2.
pub fn upscale(width: u32, height: u32, pixels: &[u8], factor: u32) -> Vec<u8> {
    if factor <= 1 {
        return pixels.to_vec();
    }
    let (w, h, f) = (width as usize, height as usize, factor as usize);
    let mut out = vec![0u8; w * f * h * f * 4];
    for y in 0..h * f {
        let row = &pixels[(y / f) * w * 4..(y / f + 1) * w * 4];
        let target = &mut out[y * w * f * 4..(y + 1) * w * f * 4];
        for x in 0..w * f {
            target[x * 4..x * 4 + 4].copy_from_slice(&row[(x / f) * 4..(x / f) * 4 + 4]);
        }
    }
    out
}

#[cfg(windows)]
pub fn recognise(width: u32, height: u32, pixels: &[u8]) -> Result<Vec<Line>, String> {
    use windows::{
        core::HSTRING,
        Globalization::Language,
        Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
        Media::Ocr::OcrEngine,
        Storage::Streams::DataWriter,
        Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    };
    struct Runtime;
    impl Drop for Runtime {
        fn drop(&mut self) {
            unsafe { RoUninitialize() };
        }
    }
    let initialised = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok();
    let _runtime = initialised.then_some(Runtime);
    let run = || -> windows::core::Result<Vec<Line>> {
        // Item names are English on most clients; fall back to the Windows languages.
        let engine = Language::CreateLanguage(&HSTRING::from("en-US"))
            .and_then(|language| OcrEngine::TryCreateFromLanguage(&language))
            .or_else(|_| OcrEngine::TryCreateFromUserProfileLanguages())?;
        let writer = DataWriter::new()?;
        writer.WriteBytes(pixels)?;
        let buffer = writer.DetachBuffer()?;
        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(&buffer, BitmapPixelFormat::Bgra8, width as i32, height as i32)?;
        let result = engine.RecognizeAsync(&bitmap)?.join()?;
        let lines = result.Lines()?;
        let mut out = Vec::new();
        for index in 0..lines.Size()? {
            let line = lines.GetAt(index)?;
            let words = line.Words()?;
            let (mut left, mut top, mut right, mut bottom) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
            for word in 0..words.Size()? {
                let rect = words.GetAt(word)?.BoundingRect()?;
                left = left.min(rect.X);
                top = top.min(rect.Y);
                right = right.max(rect.X + rect.Width);
                bottom = bottom.max(rect.Y + rect.Height);
            }
            if left <= right {
                out.push(Line { text: line.Text()?.to_string(), x: left, y: top, w: right - left, h: bottom - top });
            }
        }
        Ok(out)
    };
    run().map_err(|error| format!("Windows OCR: {error}"))
}

#[cfg(not(windows))]
pub fn recognise(_: u32, _: u32, _: &[u8]) -> Result<Vec<Line>, String> {
    Err("Reading the screen is only available on Windows.".into())
}

/// One recognised word with its box in image pixels and the index of its OCR line.
#[derive(Clone, Debug, Serialize)]
pub struct Word {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub line: u32,
}

/// Every word Windows OCR finds, with its own box: for tables, where one OCR line can run across
/// columns and only the word positions tell the columns apart.
#[cfg(windows)]
pub fn recognise_words(width: u32, height: u32, pixels: &[u8]) -> Result<Vec<Word>, String> {
    use windows::{
        core::HSTRING,
        Globalization::Language,
        Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
        Media::Ocr::OcrEngine,
        Storage::Streams::DataWriter,
        Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    };
    struct Runtime;
    impl Drop for Runtime {
        fn drop(&mut self) {
            unsafe { RoUninitialize() };
        }
    }
    let initialised = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok();
    let _runtime = initialised.then_some(Runtime);
    let run = || -> windows::core::Result<Vec<Word>> {
        let engine = Language::CreateLanguage(&HSTRING::from("en-US"))
            .and_then(|language| OcrEngine::TryCreateFromLanguage(&language))
            .or_else(|_| OcrEngine::TryCreateFromUserProfileLanguages())?;
        let writer = DataWriter::new()?;
        writer.WriteBytes(pixels)?;
        let buffer = writer.DetachBuffer()?;
        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(&buffer, BitmapPixelFormat::Bgra8, width as i32, height as i32)?;
        let result = engine.RecognizeAsync(&bitmap)?.join()?;
        let lines = result.Lines()?;
        let mut out = Vec::new();
        for index in 0..lines.Size()? {
            let words = lines.GetAt(index)?.Words()?;
            for position in 0..words.Size()? {
                let word = words.GetAt(position)?;
                let rect = word.BoundingRect()?;
                out.push(Word { text: word.Text()?.to_string(), x: rect.X, y: rect.Y, w: rect.Width, h: rect.Height, line: index });
            }
        }
        Ok(out)
    };
    run().map_err(|error| format!("Windows OCR: {error}"))
}

#[cfg(not(windows))]
pub fn recognise_words(_: u32, _: u32, _: &[u8]) -> Result<Vec<Word>, String> {
    Err("Reading the screen is only available on Windows.".into())
}

#[cfg(windows)]
pub fn max_dimension() -> u32 {
    windows::Media::Ocr::OcrEngine::MaxImageDimension().unwrap_or(4000)
}

#[cfg(not(windows))]
pub fn max_dimension() -> u32 {
    4000
}

/// Captures the whole game client area and reads it. The whole area is read because reward panels
/// open in different places (Remnant in the world, vendors docked left, Ritual centred).
fn scan() -> Result<(i32, i32, Vec<Line>), String> {
    let (left, top, width, height) = crate::screen_capture::game_client_rect()?;
    if width < 200 || height < 200 {
        return Err("The game window is too small to read.".into());
    }
    let (w, h, mut pixels) = crate::screen_capture::grab(left, top, width, height)?;
    prepare(&mut pixels);
    // ×2 helps 1080p text; skipped when the result would pass the OCR size limit (e.g. 4K).
    let factor = if w * 2 <= max_dimension() && h * 2 <= max_dimension() && h <= 1200 { 2 } else { 1 };
    if w * factor > max_dimension() || h * factor > max_dimension() {
        return Err("The game window is larger than Windows OCR can read at once.".into());
    }
    let scaled = upscale(w, h, &pixels, factor);
    let f = factor as f32;
    let lines = recognise(w * factor, h * factor, &scaled)?
        .into_iter()
        .map(|l| Line { x: l.x / f, y: l.y / f, w: l.w / f, h: l.h / f, text: l.text })
        .collect();
    Ok((width, height, lines))
}

/// Hotkey: read the screen and show price tags, or hide them when already shown.
pub fn trigger(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    if crate::bands::is_window_visible(&window) {
        WATCH.fetch_add(1, Ordering::SeqCst);
        crate::bands::hide_window(&window);
        return;
    }
    if BUSY.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let started = std::time::Instant::now();
        let result = scan();
        BUSY.store(false, Ordering::SeqCst);
        let Some(window) = app.get_webview_window(LABEL) else {
            return;
        };
        let millis = started.elapsed().as_millis() as u64;
        let payload = match result {
            Ok((width, height, lines)) => {
                if let Ok((left, top, _, _)) = crate::screen_capture::game_client_rect() {
                    let _ = window.set_position(PhysicalPosition::new(left, top));
                    let _ = window.set_size(PhysicalSize::new(width.max(1) as u32, height.max(1) as u32));
                }
                Scan { lines, width, height, millis, error: None }
            }
            Err(error) => Scan { lines: vec![], width: 0, height: 0, millis, error: Some(error) },
        };
        crate::bands::never_activate(&window);
        let _ = window.set_ignore_cursor_events(true);
        let _ = window.emit("rewards-scan", payload);
        crate::bands::show_quiet(&window);
    });
}

/// The overlay hides itself after a while.
#[tauri::command]
pub fn rewards_hide(app: AppHandle) -> Result<(), String> {
    WATCH.fetch_add(1, Ordering::SeqCst);
    let window = app.get_webview_window(LABEL).ok_or("The reward overlay is unavailable")?;
    crate::bands::hide_window(&window);
    Ok(())
}

/// Generation of the panel watcher; any bump stops the running one.
static WATCH: AtomicU32 = AtomicU32::new(0);

/// A box changed when its grey pixels moved this much on average (0–255).
const BOX_CHANGED: f32 = 14.0;
/// Share of boxes that must change at once: the panel closed, not one hover tooltip over part of it.
const CLOSED_SHARE: f32 = 0.75;

/// Mean absolute difference of two equally sized BGRA captures, on the max channel.
pub fn grey_difference(a: &[u8], b: &[u8]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 255.0;
    }
    let total: u64 = a
        .chunks_exact(4)
        .zip(b.chunks_exact(4))
        .map(|(p, q)| (p[0].max(p[1]).max(p[2]) as i32 - q[0].max(q[1]).max(q[2]) as i32).unsigned_abs() as u64)
        .sum();
    total as f32 / (a.len() / 4) as f32
}

/// True when enough of the watched boxes changed for the reward panel to be gone.
pub fn panel_closed(differences: &[f32]) -> bool {
    if differences.is_empty() {
        return false;
    }
    let changed = differences.iter().filter(|d| **d > BOX_CHANGED).count();
    changed as f32 / differences.len() as f32 >= CLOSED_SHARE
}

/// Watches the reward lines the overlay priced (client pixels: x, y, w, h). When the Remnant (or vendor)
/// panel goes away — a reward picked, Esc, walking off — most of those lines change at once and the overlay
/// hides itself. Only these few small boxes are captured, a few times a second, and only while shown.
#[tauri::command]
pub fn rewards_watch(app: AppHandle, boxes: Vec<(f32, f32, f32, f32)>) -> Result<(), String> {
    let generation = WATCH.fetch_add(1, Ordering::SeqCst) + 1;
    let boxes: Vec<(f32, f32, f32, f32)> = boxes.into_iter().filter(|b| b.2 >= 6.0 && b.3 >= 6.0).take(16).collect();
    if boxes.is_empty() {
        return Ok(());
    }
    std::thread::spawn(move || {
        let live = || WATCH.load(Ordering::SeqCst) == generation;
        let grab_all = || -> Option<Vec<Vec<u8>>> {
            let (left, top, _, _) = crate::screen_capture::game_client_rect().ok()?;
            boxes
                .iter()
                .map(|(x, y, w, h)| {
                    crate::screen_capture::grab(left + *x as i32, top + *y as i32, *w as i32, *h as i32).ok().map(|(_, _, px)| px)
                })
                .collect()
        };
        // Let the overlay and the game's panel settle before taking the reference picture.
        std::thread::sleep(std::time::Duration::from_millis(500));
        if !live() {
            return;
        }
        let Some(baseline) = grab_all() else {
            return;
        };
        let started = std::time::Instant::now();
        let mut strikes = 0;
        while live() && started.elapsed() < std::time::Duration::from_secs(180) {
            std::thread::sleep(std::time::Duration::from_millis(300));
            let Some(window) = app.get_webview_window(LABEL) else {
                return;
            };
            if !crate::bands::is_window_visible(&window) {
                return;
            }
            let closed = match grab_all() {
                Some(now) => panel_closed(&baseline.iter().zip(&now).map(|(a, b)| grey_difference(a, b)).collect::<Vec<_>>()),
                // The game went away (closed or minimised): nothing left to price.
                None => true,
            };
            strikes = if closed { strikes + 1 } else { 0 };
            if strikes >= 2 && live() {
                crate::bands::hide_window(&window);
                let _ = window.emit("rewards-closed", ());
                return;
            }
        }
    });
    Ok(())
}

/// Same as the hotkey, for the button on the Builds/settings page and tests from the dashboard.
#[tauri::command]
pub fn rewards_scan(app: AppHandle) -> Result<(), String> {
    if app.get_webview_window(LABEL).is_none() {
        return Err(err("Restart Exile Desk to create the reward overlay window."));
    }
    trigger(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prepare_turns_light_text_dark() {
        let mut px = [200, 220, 255, 255, 10, 5, 0, 255];
        prepare(&mut px);
        assert_eq!(px, [0, 0, 0, 255, 245, 245, 245, 255]);
    }

    #[test]
    fn panel_counts_as_closed_only_when_most_boxes_change() {
        // One tooltip over one of four lines: still open.
        assert!(!panel_closed(&[40.0, 1.0, 2.0, 0.5]));
        // Every line changed: the panel is gone.
        assert!(panel_closed(&[40.0, 35.0, 60.0, 20.0]));
        assert!(!panel_closed(&[]));
        assert_eq!(grey_difference(&[10, 10, 10, 255], &[10, 40, 10, 255]), 30.0);
    }

    #[test]
    fn upscale_doubles_each_pixel() {
        let px = [1, 1, 1, 255, 2, 2, 2, 255];
        let out = upscale(2, 1, &px, 2);
        assert_eq!(out.len(), 4 * 2 * 4);
        assert_eq!(&out[0..8], &[1, 1, 1, 255, 1, 1, 1, 255]);
        assert_eq!(&out[16..24], &[1, 1, 1, 255, 1, 1, 1, 255]);
        assert_eq!(upscale(2, 1, &px, 1), px.to_vec());
    }
}
