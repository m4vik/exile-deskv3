//! Reads resistances, life and defences off the character sheet (C) with Windows OCR.
//! PoE 2 has no public character API without a GGG-registered OAuth app, and reading game memory
//! breaks the rules, so the sheet on screen is the source: open it, and the bars update.
use crate::{err, get, put, Shared};
use serde_json::{json, Map, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Emitter, Manager};

/// One recognised line: its text and box in capture pixels.
#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

/// Stat keys and the sheet labels (English and Russian client) that carry them.
const LABELS: [(&str, &[&str]); 8] = [
    ("fire", &["fire resistance", "fire res", "сопротивление огню"]),
    ("cold", &["cold resistance", "cold res", "сопротивление холоду"]),
    ("lightning", &["lightning resistance", "lightning res", "сопротивление молнии"]),
    ("chaos", &["chaos resistance", "chaos res", "сопротивление хаосу"]),
    ("life", &["life", "maximum life", "здоровье", "максимум здоровья"]),
    ("es", &["energy shield", "maximum energy shield", "энергетический щит", "энерг щит"]),
    ("evasion", &["evasion", "evasion rating", "уклонение"]),
    ("armour", &["armour", "armor", "броня"]),
];

/// Splits "Fire Resistance: 37% (75%)" into a normalised label and the text after it.
fn split_label(text: &str) -> (String, &str) {
    let start = text
        .char_indices()
        .find(|(i, c)| c.is_ascii_digit() || ((*c == '-' || *c == '−' || *c == '+') && text[i + c.len_utf8()..].starts_with(|d: char| d.is_ascii_digit())))
        .map_or(text.len(), |(i, _)| i);
    let label: String = text[..start]
        .chars()
        .map(|c| if c.is_alphabetic() { c.to_lowercase().next().unwrap_or(c) } else { ' ' })
        .collect();
    (label.split_whitespace().collect::<Vec<_>>().join(" "), &text[start..])
}

/// First whole number in the text, sign included. OCR sometimes reads "−" or splits "1 234".
fn first_number(text: &str) -> Option<i64> {
    let mut chars = text.char_indices().peekable();
    while let Some((i, c)) = chars.next() {
        if !c.is_ascii_digit() {
            continue;
        }
        let negative = text[..i].trim_end().ends_with(['-', '−']);
        let mut digits = String::from(c);
        while let Some(&(_, d)) = chars.peek() {
            if d.is_ascii_digit() {
                digits.push(d);
            } else if d == ',' || d == ' ' || d == '\u{a0}' {
                // Thousands separators only when exactly three digits follow.
                let rest: String = text[chars.peek().unwrap().0 + d.len_utf8()..].chars().take(4).collect();
                let group = rest.chars().take_while(|x| x.is_ascii_digit()).count();
                if group == 3 && digits.len() <= 3 { chars.next(); continue; }
                break;
            } else {
                break;
            }
            chars.next();
        }
        let value: i64 = digits.parse().ok()?;
        return Some(if negative { -value } else { value });
    }
    None
}

/// Edit distance, for OCR slips like "Enerw Shield" or "Fire Resistanse".
fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.chars().enumerate() {
        let mut prev = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let next = (row[j + 1] + 1).min(row[j] + 1).min(prev + usize::from(ca != *cb));
            prev = row[j + 1];
            row[j + 1] = next;
        }
    }
    row[b.len()]
}

fn key_for(label: &str) -> Option<&'static str> {
    if let Some((key, _)) = LABELS.iter().find(|(_, names)| names.contains(&label)) {
        return Some(key);
    }
    // One slip in short labels ("Lifr"), two in long ones.
    let allowed = |name: &str| match name.chars().count() { 10.. => 2, 4.. => 1, _ => 0 };
    LABELS
        .iter()
        .flat_map(|(key, names)| names.iter().map(move |name| (key, name)))
        .filter_map(|(key, name)| {
            let d = distance(label, name);
            (d > 0 && d <= allowed(name)).then_some((d, *key))
        })
        .min_by_key(|(d, _)| *d)
        .map(|(_, key)| key)
}

/// Finds the stats on the recognised sheet. A label without a number takes the nearest number
/// on the same row to its right, because OCR often splits the label and value columns.
pub fn parse(lines: &[Line]) -> Map<String, Value> {
    let mut found = Map::new();
    for line in lines {
        let (label, rest) = split_label(&line.text);
        let Some(key) = key_for(&label) else { continue };
        if found.contains_key(key) {
            continue;
        }
        let value = first_number(rest).or_else(|| {
            let centre = line.y + line.h / 2.0;
            lines
                .iter()
                .filter(|other| other.x >= line.x + line.w - 2.0 && (other.y + other.h / 2.0 - centre).abs() < line.h.max(other.h) * 0.6)
                .filter(|other| split_label(&other.text).0.is_empty())
                .min_by(|a, b| a.x.total_cmp(&b.x))
                .and_then(|other| first_number(&other.text))
        });
        let Some(value) = value else { continue };
        let plausible = match key {
            "fire" | "cold" | "lightning" | "chaos" => (-200..=100).contains(&value),
            _ => (0..=200_000).contains(&value),
        };
        if plausible {
            found.insert(key.into(), json!(value));
        }
    }
    found
}

static LAST_SCAN: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

pub fn enabled(app: &AppHandle) -> bool {
    let state = app.state::<Shared>();
    let value = state.lock().ok().and_then(|engine| get(&engine.db, "sheet-ocr").ok().flatten());
    value.is_none_or(|value| value != "0")
}

/// The player pressed the character-sheet key in the game: read it a moment later, once it is drawn.
pub fn on_sheet_key(app: &AppHandle) {
    let now = now_ms();
    let last = LAST_SCAN.load(Ordering::Relaxed);
    if now.saturating_sub(last) < 1500 || !enabled(app) {
        return;
    }
    LAST_SCAN.store(now, Ordering::Relaxed);
    let app = app.clone();
    std::thread::spawn(move || {
        for delay in [450, 900] {
            std::thread::sleep(std::time::Duration::from_millis(delay));
            if let Ok(Some(_)) = scan(&app) {
                return;
            }
        }
    });
}

/// Reads the sheet and saves what it found. `Ok(None)` means no stats were on screen.
pub fn scan(app: &AppHandle) -> Result<Option<Value>, String> {
    let lines = capture::sheet_lines()?;
    let found = parse(&lines);
    let state = app.state::<Shared>();
    let engine = state.lock().map_err(err)?;
    let text: Vec<&str> = lines.iter().map(|line| line.text.as_str()).collect();
    put(&engine.db, "character-sheet-ocr", &serde_json::to_string(&text.join("\n")).map_err(err)?)?;
    // A closed sheet or an unrelated screen: at least two stats, or it is not the sheet.
    if found.len() < 2 {
        return Ok(None);
    }
    let mut stats: Map<String, Value> = get(&engine.db, "character-stats")?
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    stats.extend(found);
    if let Some(level) = get(&engine.db, "character-level")?.and_then(|raw| raw.trim_matches('"').parse::<u32>().ok()) {
        stats.insert("level".into(), json!(level));
    }
    stats.insert("source".into(), json!("sheet"));
    stats.insert("at".into(), json!(now_ms()));
    let value = Value::Object(stats);
    put(&engine.db, "character-stats", &value.to_string())?;
    drop(engine);
    let _ = app.emit("character-stats-changed", ());
    Ok(Some(value))
}

/// Button in the bars: read the sheet now (it must be open in the game).
#[tauri::command]
pub async fn scan_character_sheet(app: AppHandle) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || scan(&app).map(|found| found.is_some()))
        .await
        .map_err(err)?
}

#[tauri::command]
pub fn set_sheet_ocr(app: AppHandle, enabled: bool) -> Result<(), String> {
    let state = app.state::<Shared>();
    let engine = state.lock().map_err(err)?;
    put(&engine.db, "sheet-ocr", if enabled { "1" } else { "0" })
}

#[cfg(windows)]
mod capture {
    use super::Line;
    use windows::{
        core::HSTRING,
        Globalization::Language,
        Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
        Media::Ocr::OcrEngine,
        Storage::Streams::DataWriter,
        Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    };
    use windows_sys::Win32::{
        Foundation::{POINT, RECT},
        Graphics::Gdi::*,
        UI::WindowsAndMessaging::{FindWindowW, GetClientRect},
    };

    /// The game's client area in screen pixels.
    fn game_rect() -> Result<RECT, String> {
        let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
        let game = unsafe { FindWindowW(class.as_ptr(), std::ptr::null()) };
        if game.is_null() {
            return Err("Path of Exile 2 is not running.".into());
        }
        let mut rect = RECT::default();
        let mut origin = POINT { x: 0, y: 0 };
        if unsafe { GetClientRect(game, &mut rect) } == 0 || unsafe { ClientToScreen(game, &mut origin) } == 0 {
            return Err("Could not get the game window position.".into());
        }
        Ok(RECT { left: origin.x, top: origin.y, right: origin.x + rect.right, bottom: origin.y + rect.bottom })
    }

    /// Light-on-dark game text becomes dark-on-light grey, which Windows OCR reads far better.
    fn grab(rect: RECT) -> Result<(i32, i32, Vec<u8>), String> {
        let (width, height) = (rect.right - rect.left, rect.bottom - rect.top);
        if width < 50 || height < 50 {
            return Err("The game window is too small.".into());
        }
        let mut pixels = vec![0u8; (width * height * 4) as usize];
        unsafe {
            let screen = GetDC(std::ptr::null_mut());
            let memory = CreateCompatibleDC(screen);
            let bitmap = CreateCompatibleBitmap(screen, width, height);
            let old = SelectObject(memory, bitmap as _);
            let copied = BitBlt(memory, 0, 0, width, height, screen, rect.left, rect.top, SRCCOPY | CAPTUREBLT);
            let mut info = BITMAPINFO::default();
            info.bmiHeader = BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                ..Default::default()
            };
            let rows = GetDIBits(memory, bitmap, 0, height as u32, pixels.as_mut_ptr() as _, &mut info, DIB_RGB_COLORS);
            SelectObject(memory, old);
            DeleteObject(bitmap as _);
            DeleteDC(memory);
            ReleaseDC(std::ptr::null_mut(), screen);
            if copied == 0 || rows == 0 {
                return Err("Could not capture the game screen.".into());
            }
        }
        for pixel in pixels.chunks_exact_mut(4) {
            let value = 255 - pixel[0].max(pixel[1]).max(pixel[2]);
            pixel.copy_from_slice(&[value, value, value, 255]);
        }
        Ok((width, height, pixels))
    }

    /// Copies part of the image, enlarged `scale` times, with a light margin of `pad` pixels.
    /// Windows OCR drops short, small numbers at screen size; enlarged and padded, it reads them.
    fn crop_scaled(width: i32, height: i32, pixels: &[u8], (x0, y0, x1, y1): (i32, i32, i32, i32), scale: i32, pad: i32, binary: bool) -> (i32, i32, Vec<u8>, i32) {
        let (x0, y0, x1, y1) = (x0.clamp(0, width), y0.clamp(0, height), x1.clamp(0, width), y1.clamp(0, height));
        let limit = OcrEngine::MaxImageDimension().unwrap_or(4000) as i32;
        let mut scale = scale.max(1);
        while scale > 1 && ((x1 - x0) * scale + 2 * pad > limit || (y1 - y0) * scale + 2 * pad > limit) {
            scale -= 1;
        }
        let (w, h) = ((x1 - x0) * scale + 2 * pad, (y1 - y0) * scale + 2 * pad);
        let mut out = vec![255u8; (w.max(1) * h.max(1) * 4) as usize];
        for y in 0..(y1 - y0) * scale {
            for x in 0..(x1 - x0) * scale {
                let source = (((y0 + y / scale) * width + x0 + x / scale) * 4) as usize;
                let target = (((y + pad) * w + x + pad) * 4) as usize;
                let v = pixels[source];
                let v = if binary { if v < 150 { 0 } else { 255 } } else { v };
                out[target..target + 4].copy_from_slice(&[v, v, v, 255]);
            }
        }
        (w, h, out, scale)
    }

    /// Reads a region and maps the boxes back to source pixels.
    fn read_region(width: i32, height: i32, pixels: &[u8], region: (i32, i32, i32, i32), scale: i32, pad: i32, binary: bool) -> Result<Vec<Line>, String> {
        let (w, h, data, used) = crop_scaled(width, height, pixels, region, scale, pad, binary);
        let used = used as f32;
        let region = (region.0.clamp(0, width), region.1.clamp(0, height));
        Ok(recognise(w, h, &data)?
            .into_iter()
            .map(|l| Line { x: region.0 as f32 + (l.x - pad as f32) / used, y: region.1 as f32 + (l.y - pad as f32) / used, w: l.w / used, h: l.h / used, text: l.text })
            .collect())
    }

    /// Whole image first; then every stat label left without a number gets its row read alone.
    /// Windows OCR is erratic with short numbers: one scale finds "37%", another "88", so each
    /// row tries several until a number turns up.
    fn read_sheet(width: i32, height: i32, pixels: &[u8]) -> Result<Vec<Line>, String> {
        let mut lines = read_region(width, height, pixels, (0, 0, width, height), 2, 0, false)?;
        let missing: Vec<Line> = lines
            .iter()
            .filter(|line| {
                let (label, rest) = super::split_label(&line.text);
                super::key_for(&label).is_some() && super::first_number(rest).is_none()
            })
            .cloned()
            .collect();
        for label in missing {
            let top = (label.y - label.h * 0.5) as i32;
            let bottom = (label.y + label.h * 1.5).ceil() as i32;
            for scale in [3, 1, 4, 2] {
                let row = read_region(width, height, pixels, (label.x as i32 - 4, top, width, bottom), scale, 24, false).unwrap_or_default();
                let numbers: Vec<Line> = row.into_iter().filter(|l| super::first_number(super::split_label(&l.text).1).is_some()).collect();
                if !numbers.is_empty() {
                    lines.extend(numbers);
                    break;
                }
            }
        }
        Ok(lines)
    }

    pub fn recognise(width: i32, height: i32, pixels: &[u8]) -> Result<Vec<Line>, String> {
        struct Runtime;
        impl Drop for Runtime {
            fn drop(&mut self) {
                unsafe { RoUninitialize() };
            }
        }
        let initialised = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok();
        let _runtime = initialised.then_some(Runtime);
        let run = || -> windows::core::Result<Vec<Line>> {
            // The game text is English on most clients; fall back to the Windows languages.
            let engine = Language::CreateLanguage(&HSTRING::from("en-US"))
                .and_then(|language| OcrEngine::TryCreateFromLanguage(&language))
                .or_else(|_| OcrEngine::TryCreateFromUserProfileLanguages())?;
            let writer = DataWriter::new()?;
            writer.WriteBytes(pixels)?;
            let buffer = writer.DetachBuffer()?;
            let bitmap = SoftwareBitmap::CreateCopyFromBuffer(&buffer, BitmapPixelFormat::Bgra8, width, height)?;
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

    /// The character sheet docks on the left; reading only that part is faster and avoids
    /// picking up numbers from the rest of the screen.
    pub fn sheet_lines() -> Result<Vec<Line>, String> {
        let game = game_rect()?;
        let height = game.bottom - game.top;
        let width = (height as f32 * 0.8) as i32;
        let rect = RECT { right: (game.left + width).min(game.right), ..game };
        let (w, h, pixels) = grab(rect)?;
        read_sheet(w, h, &pixels)
    }

    /// Reads any screen rectangle; only for the manual check below.
    #[cfg(test)]
    pub fn screen_lines(rect: RECT) -> Result<Vec<Line>, String> {
        let (w, h, pixels) = grab(rect)?;
        read_sheet(w, h, &pixels)
    }
}

#[cfg(not(windows))]
mod capture {
    pub fn sheet_lines() -> Result<Vec<super::Line>, String> {
        Err("Reading the character window only works on Windows.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(text: &str, x: f32, y: f32) -> Line {
        Line { text: text.into(), x, y, w: text.len() as f32 * 8.0, h: 16.0 }
    }

    #[test]
    fn reads_values_on_the_same_line() {
        let found = parse(&[
            line("Fire Resistance: 37% (75%)", 10.0, 10.0),
            line("Cold Resistance −12%", 10.0, 30.0),
            line("Life 412", 10.0, 50.0),
            line("Life Regeneration 3.2 per second", 10.0, 70.0),
            line("Evasion Rating: 1,234", 10.0, 90.0),
        ]);
        assert_eq!(found["fire"], 37);
        assert_eq!(found["cold"], -12);
        assert_eq!(found["life"], 412);
        assert_eq!(found["evasion"], 1234);
        assert_eq!(found.len(), 4);
    }

    #[test]
    fn joins_label_and_value_columns() {
        let found = parse(&[
            line("Lightning Resistance", 10.0, 10.0),
            line("Chaos Resistance", 10.0, 32.0),
            line("75%", 300.0, 11.0),
            line("-6%", 300.0, 33.0),
            line("Energy Shield", 10.0, 54.0),
            line("88", 300.0, 55.0),
        ]);
        assert_eq!(found["lightning"], 75);
        assert_eq!(found["chaos"], -6);
        assert_eq!(found["es"], 88);
    }

    #[test]
    fn tolerates_ocr_slips_in_long_labels() {
        let found = parse(&[line("Enerw Shield 88", 0.0, 0.0), line("Fire Resistanse 30%", 0.0, 20.0), line("Lifr 99", 0.0, 40.0), line("Strength 5", 0.0, 60.0)]);
        assert_eq!(found["es"], 88);
        assert_eq!(found["fire"], 30);
        assert_eq!(found["life"], 99);
        assert_eq!(found.len(), 3);
    }

    #[test]
    fn ignores_unrelated_numbers() {
        let found = parse(&[line("Level 14 Monk", 0.0, 0.0), line("Strength 23", 0.0, 20.0), line("Fire Resistance 950%", 0.0, 40.0)]);
        assert!(found.is_empty());
    }

    /// Manual check: put a sheet image on screen and run with EXILE_DESK_OCR_RECT=x,y,w,h.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn reads_screen_rect() {
        let raw = std::env::var("EXILE_DESK_OCR_RECT").expect("EXILE_DESK_OCR_RECT=x,y,w,h");
        let v: Vec<i32> = raw.split(',').map(|n| n.trim().parse().unwrap()).collect();
        let rect = windows_sys::Win32::Foundation::RECT { left: v[0], top: v[1], right: v[0] + v[2], bottom: v[1] + v[3] };
        let lines = capture::screen_lines(rect).unwrap();
        for line in &lines {
            println!("{:>6.0} {:>6.0}  {}", line.x, line.y, line.text);
        }
        println!("{:?}", parse(&lines));
    }
}
