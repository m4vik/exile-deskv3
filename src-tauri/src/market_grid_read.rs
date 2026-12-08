//! Reading the market tables: the sheets of `market_grid` through Windows OCR, and the result the
//! Vaal Street page turns into an order book.
use crate::market_grid::*;
use serde::Serialize;

/// Something drawn on the diagnostic picture: a glyph, a point, the colon, the worse mark, a stock digit.
#[derive(Clone, Serialize)]
pub struct Mark {
    pub kind: &'static str,
    pub x0: u32,
    pub y0: u32,
    pub x1: u32,
    pub y1: u32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GridRow {
    pub y0: u32,
    pub y1: u32,
    pub kind: Kind,
    pub table: Option<Table>,
    /// The ratio as "6.90:1" (the worse mark left out), surest reading first. A reading without a colon
    /// means only one side was seen.
    pub ratios: Vec<String>,
    pub stock: Option<u64>,
    pub worse: bool,
    pub sure: bool,
    /// What the OCR returned for the row, for checking.
    pub text: String,
    pub marks: Vec<Mark>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GridRead {
    pub width: u32,
    pub height: u32,
    pub split: u32,
    pub split_found: bool,
    pub digit_height: u32,
    pub rows: Vec<GridRow>,
    /// The capture as a PNG data URL, for drawing the grid over it.
    pub image: Option<String>,
    pub millis: u64,
}

fn mark(kind: &'static str, b: &Boxed) -> Mark {
    Mark { kind, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }
}

/// OCR of a sheet: the text of each place.
fn read_sheet(sheet: &Sheet) -> Result<Vec<String>, String> {
    use crate::reward_ocr::{max_dimension, recognise_words};
    let tallest = sheet.places.iter().map(|p| p.y1 - p.y0).max().unwrap_or(16).max(1);
    let limit = max_dimension();
    let mut factor = ((48.0 / tallest as f32).round() as u32).clamp(1, 6);
    while factor > 1 && (sheet.width * factor > limit || sheet.height * factor > limit) {
        factor -= 1;
    }
    let scaled = crate::vaal_street::upscale_smooth(sheet.width, sheet.height, &sheet.pixels, factor);
    let words = recognise_words(sheet.width * factor, sheet.height * factor, &scaled)?;
    let f = factor as f32;
    let words: Vec<SheetWord> = words.into_iter().map(|w| SheetWord { text: w.text, x: w.x / f, y: w.y / f, w: w.w / f, h: w.h / f }).collect();
    Ok(assign(&sheet.places, &words))
}

/// The market tables in a capture (4 bytes a pixel, `width` × `height`): rows with their table, ratio
/// readings and stock. `picture` adds the capture (BGRA) as a PNG for the diagnostic view.
pub fn read(width: u32, height: u32, pixels: &[u8], picture: bool) -> Result<GridRead, String> {
    let started = std::time::Instant::now();
    let grid = analyse(width, height, pixels);
    let v = brightness(pixels);
    // Groups soft, groups hard black-and-white, and every glyph on its own.
    let sheets = [sheet(&grid, &v, false, false), sheet(&grid, &v, false, true), sheet(&grid, &v, true, false)];
    let mut texts: Vec<Vec<String>> = Vec::new();
    let mut last_error = None;
    for s in &sheets {
        match read_sheet(s) {
            Ok(t) => texts.push(t),
            Err(error) => {
                last_error = Some(error);
                texts.push(vec![String::new(); s.places.len()]);
            }
        }
    }
    if let Some(error) = last_error {
        if texts.iter().all(|t| t.iter().all(|x| x.is_empty())) && sheets.iter().any(|s| !s.places.is_empty()) {
            return Err(error);
        }
    }
    let text_at = |sheet: usize, band: usize, group: usize, glyph: Option<usize>| -> Option<String> {
        sheets[sheet]
            .places
            .iter()
            .position(|p| p.band == band && p.group == group && p.glyph == glyph)
            .map(|i| texts[sheet][i].clone())
            .filter(|t| !t.trim().is_empty())
    };
    let mut rows = Vec::new();
    for (bi, band) in grid.bands.iter().enumerate() {
        let mut marks = Vec::new();
        if band.kind == Kind::Title {
            let text = (0..band.phrases.len()).filter_map(|g| text_at(0, bi, g, None)).collect::<Vec<_>>().join(" ");
            rows.push(GridRow { y0: band.y0, y1: band.y1, kind: Kind::Title, table: None, ratios: vec![], stock: None, worse: false, sure: true, text, marks });
            continue;
        }
        let groups = groups_of(band);
        let whole: Vec<Vec<String>> = (0..groups.len()).map(|g| [0, 1].iter().filter_map(|&s| text_at(s, bi, g, None)).collect()).collect();
        let text = whole.iter().map(|w| w.first().cloned().unwrap_or_default()).collect::<Vec<_>>().join(" | ");
        let all_text = whole.concat().join(" ");
        let kind = if wordy(&all_text) {
            Kind::Header
        } else if band.kind == Kind::Header && !digits_of(&all_text).is_empty() {
            Kind::Row
        } else {
            band.kind
        };
        let settled: Vec<(Vec<String>, bool)> = groups
            .iter()
            .enumerate()
            .map(|(g, glyphs)| {
                let each: Vec<Option<String>> = (0..glyphs.len()).map(|k| text_at(2, bi, g, Some(k))).collect();
                settle(glyphs, grid.digit_height, &whole[g], &each)
            })
            .collect();
        let stock = settled.last().and_then(|(reads, _)| reads.first()).and_then(|t| t.parse::<u64>().ok());
        for b in &band.stock {
            marks.push(mark("stock", b));
        }
        // The ratio from its pieces: the OCR's digits, our own points and colon.
        let mut worse = false;
        let mut sure = band.colon_seen;
        let mut options: Vec<Vec<String>> = Vec::new();
        let mut layout: Vec<Option<&'static str>> = Vec::new();
        for piece in &band.ratio {
            match piece {
                Piece::Worse(b) => {
                    worse = true;
                    marks.push(mark("worse", b));
                }
                Piece::Point(b) => {
                    layout.push(Some("."));
                    marks.push(mark("point", b));
                }
                Piece::Colon(b) => {
                    layout.push(Some(":"));
                    marks.push(mark("colon", b));
                }
                Piece::Digits(glyphs) => {
                    for b in glyphs {
                        marks.push(mark("digit", b));
                    }
                    let (reads, group_sure) = settled.get(options.len()).cloned().unwrap_or_default();
                    sure &= group_sure;
                    options.push(reads);
                    layout.push(None);
                }
            }
        }
        let compose = |swap: Option<(usize, usize)>| -> Option<String> {
            let mut out = String::new();
            let mut k = 0;
            for slot in &layout {
                match slot {
                    Some(p) => out.push_str(p),
                    None => {
                        let pick = match swap {
                            Some((at, alt)) if at == k => alt,
                            _ => 0,
                        };
                        out.push_str(options[k].get(pick)?);
                        k += 1;
                    }
                }
            }
            Some(out)
        };
        let mut ratios: Vec<String> = Vec::new();
        if let Some(text) = compose(None) {
            ratios.push(text);
        }
        for (k, reads) in options.iter().enumerate() {
            for alt in 1..reads.len().min(3) {
                if let Some(text) = compose(Some((k, alt))) {
                    if !ratios.contains(&text) {
                        ratios.push(text);
                    }
                }
            }
        }
        if options.is_empty() || options.iter().any(|o| o.is_empty()) {
            sure = false;
        }
        rows.push(GridRow { y0: band.y0, y1: band.y1, kind, table: band.table, ratios, stock, worse, sure, text, marks });
    }
    Ok(GridRead {
        width,
        height,
        split: grid.split,
        split_found: grid.split_found,
        digit_height: grid.digit_height,
        rows,
        image: if picture { Some(png_data_url(width, height, pixels, true)) } else { None },
        millis: started.elapsed().as_millis() as u64,
    })
}

const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (chunk[0] as u32) << 16 | (*chunk.get(1).unwrap_or(&0) as u32) << 8 | *chunk.get(2).unwrap_or(&0) as u32;
        for k in 0..4 {
            if k <= chunk.len() {
                out.push(BASE64[(n >> (18 - 6 * k) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

/// A PNG data URL of 4-byte pixels; `bgra` swaps the first and third channel (screen captures).
pub fn png_data_url(width: u32, height: u32, pixels: &[u8], bgra: bool) -> String {
    let mut rgb = Vec::with_capacity((width * height * 3) as usize);
    for p in pixels.chunks_exact(4) {
        if bgra {
            rgb.extend_from_slice(&[p[2], p[1], p[0]]);
        } else {
            rgb.extend_from_slice(&p[..3]);
        }
    }
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, width.max(1), height.max(1));
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::Fast);
        if let Ok(mut writer) = encoder.write_header() {
            let _ = writer.write_image_data(&rgb);
        }
    }
    format!("data:image/png;base64,{}", base64(&out))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_matches_the_standard() {
        assert_eq!(base64(b"Man"), "TWFu");
        assert_eq!(base64(b"Ma"), "TWE=");
        assert_eq!(base64(b"M"), "TQ==");
        assert!(png_data_url(2, 1, &[255, 0, 0, 255, 0, 0, 255, 255], true).starts_with("data:image/png;base64,iVBOR"));
    }

    fn piece_shape(pieces: &[Piece]) -> String {
        pieces
            .iter()
            .map(|p| match p {
                Piece::Worse(_) => "<".to_string(),
                Piece::Digits(g) => "d".repeat(g.len()),
                Piece::Point(_) => ".".into(),
                Piece::Colon(_) => ":".into(),
            })
            .collect()
    }

    /// Reads a real screenshot (PNG) through Windows OCR:
    /// GRID_PNG=path GRID_CROP=x,y,w,h [GRID_SCALE=2] cargo test --offline real_capture -- --ignored --nocapture
    #[test]
    #[ignore]
    fn real_capture() {
        let path = std::env::var("GRID_PNG").expect("GRID_PNG");
        let decoder = png::Decoder::new(std::io::BufReader::new(std::fs::File::open(path).unwrap()));
        let mut reader = decoder.read_info().unwrap();
        let mut buf = vec![0; reader.output_buffer_size().unwrap()];
        let info = reader.next_frame(&mut buf).unwrap();
        let channels = info.line_size / info.width as usize;
        let crop: Vec<u32> = std::env::var("GRID_CROP")
            .map(|c| c.split(',').map(|n| n.trim().parse().unwrap()).collect())
            .unwrap_or(vec![0, 0, info.width, info.height]);
        let scale: u32 = std::env::var("GRID_SCALE").ok().and_then(|s| s.parse().ok()).unwrap_or(1);
        let (cx, cy, cw, ch) = (crop[0], crop[1], crop[2], crop[3]);
        let mut rgba = Vec::new();
        for y in 0..ch * scale {
            for x in 0..cw * scale {
                let at = ((cy + y / scale) as usize) * info.line_size + ((cx + x / scale) as usize) * channels;
                rgba.extend_from_slice(&[buf[at + 2], buf[at + 1], buf[at], 255]);
            }
        }
        let (cw, ch) = (cw * scale, ch * scale);
        let grid = analyse(cw, ch, &rgba);
        eprintln!("split {} found {} digit height {} bg {} text {} cut {}", grid.split, grid.split_found, grid.digit_height, grid.background, grid.text, grid.cut);
        for b in &grid.bands {
            eprintln!("{:>4}..{:<4} {:?} {:?} {} stock {}", b.y0, b.y1, b.kind, b.table, piece_shape(&b.ratio), b.stock.len());
        }
        let read = read(cw, ch, &rgba, false).unwrap();
        for r in &read.rows {
            eprintln!("{:?} {:?} worse {} sure {} {:?} stock {:?}   [{}]", r.kind, r.table, r.worse, r.sure, r.ratios, r.stock, r.text);
        }
        eprintln!("{} ms", read.millis);
        if let Ok(out) = std::env::var("GRID_OUT") {
            std::fs::write(out, png_data_url(cw, ch, &rgba, true)).unwrap();
        }
    }
}

