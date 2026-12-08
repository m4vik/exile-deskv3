//! The exchange's market tables read as a grid, not as free text. In a capture of the area the player
//! calibrated (both "Available trades" and "Competing trades" with their titles):
//! 1. text lines are found from the pixels (rows of ink), whatever their number;
//! 2. the line between the Ratio and Stock columns is the x that separates the most lines;
//! 3. a line whose text crosses that line is a title ("Available trades", "Competing trades"); the rows
//!    between the two titles are Available trades, the rows under the second are Competing trades;
//! 4. in each Ratio cell the colon and the decimal point are told apart by their pixels (a colon is two
//!    dots one above the other, a point is one dot on the baseline), so the OCR only ever reads digits;
//! 5. the digit groups of every row go onto one clean "sheet" image, far apart, and are read at once.
//! Pure pixel work here; the OCR calls are in `vaal_street`.
use serde::Serialize;

/// A box in capture pixels, end exclusive.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Boxed {
    pub x0: u32,
    pub y0: u32,
    pub x1: u32,
    pub y1: u32,
}

impl Boxed {
    pub fn w(&self) -> u32 {
        self.x1 - self.x0
    }
    pub fn h(&self) -> u32 {
        self.y1 - self.y0
    }
    fn cx2(&self) -> u32 {
        self.x0 + self.x1
    }
    fn cy2(&self) -> u32 {
        self.y0 + self.y1
    }
    fn union(&self, other: &Boxed) -> Boxed {
        Boxed { x0: self.x0.min(other.x0), y0: self.y0.min(other.y0), x1: self.x1.max(other.x1), y1: self.y1.max(other.y1) }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Title,
    Header,
    Row,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Table {
    Available,
    Competing,
}

/// What a Ratio cell holds, left to right.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Piece {
    /// The "<" or ">" of the game's last row (this ratio or worse).
    Worse(Boxed),
    Digits(Vec<Boxed>),
    Point(Boxed),
    Colon(Boxed),
}

#[derive(Clone, Debug)]
pub struct Band {
    pub y0: u32,
    pub y1: u32,
    pub kind: Kind,
    pub table: Option<Table>,
    /// Horizontal runs of text (gaps under about one character height merged).
    pub phrases: Vec<(u32, u32)>,
    pub ratio: Vec<Piece>,
    /// The colon was seen as two dots (not guessed from a wide gap).
    pub colon_seen: bool,
    pub stock: Vec<Boxed>,
}

#[derive(Clone, Debug)]
#[allow(dead_code)]
pub struct Grid {
    pub width: u32,
    pub height: u32,
    /// Background and text brightness (max channel), and the ink cut between them.
    pub background: u8,
    pub text: u8,
    pub cut: u8,
    /// The line between the Ratio and Stock columns; `split_found` false when it is a guess.
    pub split: u32,
    pub split_found: bool,
    /// Typical digit height.
    pub digit_height: u32,
    pub bands: Vec<Band>,
    /// Local background brightness and the ink mask, for the OCR sheets.
    pub local: Vec<u8>,
    pub ink: Vec<bool>,
}

/// Brightness (max channel) of every pixel of an RGBA image.
pub fn brightness(rgba: &[u8]) -> Vec<u8> {
    rgba.chunks_exact(4).map(|p| p[0].max(p[1]).max(p[2])).collect()
}

fn percentile(values: &[u8], q: f64) -> u8 {
    let mut hist = [0usize; 256];
    for &v in values {
        hist[v as usize] += 1;
    }
    let target = ((values.len() as f64) * q).ceil() as usize;
    let mut seen = 0;
    for (value, count) in hist.iter().enumerate() {
        seen += count;
        if seen >= target.max(1) {
            return value as u8;
        }
    }
    255
}

/// Connected ink (8-neighbours) inside `area`, as boxes with their pixel counts.
fn components(mask: &[bool], width: u32, area: Boxed) -> Vec<(Boxed, u32)> {
    let w = width as usize;
    let (ax0, ay0, ax1, ay1) = (area.x0 as usize, area.y0 as usize, area.x1 as usize, area.y1 as usize);
    let mut seen = vec![false; (ax1 - ax0) * (ay1 - ay0)];
    let local = |x: usize, y: usize| (y - ay0) * (ax1 - ax0) + (x - ax0);
    let mut out = Vec::new();
    let mut stack = Vec::new();
    for y in ay0..ay1 {
        for x in ax0..ax1 {
            if !mask[y * w + x] || seen[local(x, y)] {
                continue;
            }
            seen[local(x, y)] = true;
            stack.push((x, y));
            let mut b = Boxed { x0: x as u32, y0: y as u32, x1: x as u32 + 1, y1: y as u32 + 1 };
            let mut count = 0;
            while let Some((px, py)) = stack.pop() {
                count += 1;
                b = b.union(&Boxed { x0: px as u32, y0: py as u32, x1: px as u32 + 1, y1: py as u32 + 1 });
                for dy in -1i32..=1 {
                    for dx in -1i32..=1 {
                        let (nx, ny) = (px as i32 + dx, py as i32 + dy);
                        if nx < ax0 as i32 || ny < ay0 as i32 || nx >= ax1 as i32 || ny >= ay1 as i32 {
                            continue;
                        }
                        let (nx, ny) = (nx as usize, ny as usize);
                        if mask[ny * w + nx] && !seen[local(nx, ny)] {
                            seen[local(nx, ny)] = true;
                            stack.push((nx, ny));
                        }
                    }
                }
            }
            out.push((b, count));
        }
    }
    out.sort_by_key(|(b, _)| (b.x0, b.y0));
    out
}

/// Runs of `true` as (start, end exclusive), with gaps of at most `bridge` closed.
fn runs(flags: impl Iterator<Item = bool>, bridge: u32) -> Vec<(u32, u32)> {
    let mut out: Vec<(u32, u32)> = Vec::new();
    for (i, on) in flags.enumerate() {
        if !on {
            continue;
        }
        let i = i as u32;
        match out.last_mut() {
            Some(last) if i <= last.1 + bridge => last.1 = i + 1,
            _ => out.push((i, i + 1)),
        }
    }
    out
}

/// Mean brightness of the square of radius `r` around every pixel (clipped at the edges).
pub fn local_means(v: &[u8], w: usize, h: usize, r: usize) -> Vec<u8> {
    let mut sum = vec![0u64; (w + 1) * (h + 1)];
    for y in 0..h {
        let mut row = 0u64;
        for x in 0..w {
            row += v[y * w + x] as u64;
            sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
        }
    }
    let mut out = vec![0u8; w * h];
    for y in 0..h {
        let (y0, y1) = (y.saturating_sub(r), (y + r + 1).min(h));
        for x in 0..w {
            let (x0, x1) = (x.saturating_sub(r), (x + r + 1).min(w));
            let total = sum[y1 * (w + 1) + x1] + sum[y0 * (w + 1) + x0] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0];
            out[y * w + x] = (total / ((y1 - y0) * (x1 - x0)) as u64) as u8;
        }
    }
    out
}

/// The grid of a capture of the market tables (RGBA, `width` × `height`).
pub fn analyse(width: u32, height: u32, rgba: &[u8]) -> Grid {
    let (w, h) = (width as usize, height as usize);
    let v = brightness(rgba);
    let background = percentile(&v, 0.5);
    let text = percentile(&v, 0.995).max(background.saturating_add(40));
    let span = (text - background) as f32;
    let cut = background + (span * 0.42) as u8;
    // The panel's stone texture is lighter in places (under the column headers, at the left edge): a
    // pixel is ink when it is clearly brighter than its surroundings, not brighter than one fixed level.
    let local = local_means(&v, w, h, (height as usize / 28).clamp(5, 40));
    let lift = (span * 0.2).max(12.0);
    let floor = background as f32 + span * 0.22;
    let ink: Vec<bool> = v.iter().zip(&local).map(|(&p, &m)| p as f32 > m as f32 + lift && p as f32 > floor).collect();
    let faint: Vec<bool> = v.iter().zip(&local).map(|(&p, &m)| p as f32 > m as f32 + lift * 0.55 && p as f32 > floor - span * 0.08).collect();

    // Frame lines: an unbroken run of ink most of the way down a column or across a row.
    let longest = |cells: &mut dyn Iterator<Item = bool>| {
        let (mut best, mut run) = (0usize, 0usize);
        for on in cells {
            run = if on { run + 1 } else { 0 };
            best = best.max(run);
        }
        best
    };
    let frame_col: Vec<bool> = (0..w).map(|x| longest(&mut (0..h).map(|y| ink[y * w + x])) * 100 > h * 55).collect();
    let frame_row: Vec<bool> = (0..h).map(|y| longest(&mut (0..w).map(|x| ink[y * w + x])) * 100 > w * 55).collect();
    let _ = &frame_row;
    // Glyphs: ink blobs of text size. Stripes between the rows, texture specks and frame lines are
    // left out by their shape, so they never make or join a line of text.
    let whole = Boxed { x0: 0, y0: 0, x1: width, y1: height };
    let blobs: Vec<Boxed> = components(&ink, width, whole).into_iter().map(|(b, _)| b).filter(|b| !frame_col[b.x0 as usize] || b.w() > 2).collect();
    let mut sizes: Vec<u32> = blobs.iter().filter(|b| b.h() >= 4 && b.w() * 5 >= b.h() && b.w() <= b.h() * 3 / 2).map(|b| b.h()).collect();
    sizes.sort_unstable();
    let glyph_height = sizes.get(sizes.len() * 6 / 10).copied().unwrap_or(8).max(4) as f32;
    let glyph_like = |b: &Boxed| {
        let (bw, bh) = (b.w() as f32, b.h() as f32);
        bh >= glyph_height * 0.55 && bh <= glyph_height * 2.4 && bw <= glyph_height * 7.0 && bw * 1.0 >= 1.0 && !(bw > bh * 4.0)
    };
    let glyph_boxes: Vec<Boxed> = blobs.iter().filter(|b| glyph_like(b)).copied().collect();
    let mut cover = vec![0usize; h];
    for b in &glyph_boxes {
        for y in b.y0..b.y1 {
            cover[y as usize] += 1;
        }
    }
    let lines: Vec<(u32, u32)> = runs(cover.iter().map(|&c| c > 0), 0)
        .into_iter()
        .filter(|&(a, b)| glyph_boxes.iter().filter(|g| g.y0 >= a && g.y1 <= b).count() >= 1 && (b - a) as f32 >= glyph_height * 0.55)
        .collect();
    let mut heights: Vec<u32> = lines.iter().map(|(a, b)| b - a).collect();
    heights.sort_unstable();
    let digit_height = heights.get(heights.len() / 2).copied().unwrap_or(glyph_height as u32).max(3);
    // Two rows whose glyphs touch: cut where the fewest glyphs reach.
    let mut split_lines = Vec::new();
    for (a, b) in lines {
        let mut start = a;
        while (b - start) as f32 > digit_height as f32 * 1.7 {
            let from = start + (digit_height as f32 * 0.6) as u32;
            let to = b.saturating_sub((digit_height as f32 * 0.6) as u32);
            if from >= to {
                break;
            }
            let (cut_at, least) = (from..to).map(|y| (y, cover[y as usize])).min_by_key(|&(_, c)| c).unwrap();
            let most = (start..b).map(|y| cover[y as usize]).max().unwrap_or(1);
            if least * 100 > most * 34 {
                break;
            }
            split_lines.push((start, cut_at));
            start = cut_at + 1;
        }
        split_lines.push((start, b));
    }
    let lines: Vec<(u32, u32)> = split_lines.into_iter().filter(|(a, b)| b > a).collect();

    let bridge = ((digit_height as f32) * 0.9).max(2.0) as u32;
    let phrases_of = |(a, b): (u32, u32)| -> Vec<(u32, u32)> {
        let mut spans: Vec<(u32, u32)> = glyph_boxes.iter().filter(|g| g.y0 < b && g.y1 > a && (g.y0.max(a) + 1 < g.y1.min(b) || g.h() < 3)).map(|g| (g.x0, g.x1)).collect();
        spans.sort_unstable();
        let mut out: Vec<(u32, u32)> = Vec::new();
        for (x0, x1) in spans {
            match out.last_mut() {
                Some(last) if x0 <= last.1 + bridge => last.1 = last.1.max(x1),
                _ => out.push((x0, x1)),
            }
        }
        out
    };
    let phrase_lists: Vec<Vec<(u32, u32)>> = lines.iter().map(|&line| phrases_of(line)).collect();

    // The column line: the x with text on both sides and none on it, in the most lines.
    let (lo, hi) = ((width as f32 * 0.15) as u32, (width as f32 * 0.85) as u32);
    let score = |x: u32| {
        phrase_lists
            .iter()
            .filter(|ps| ps.iter().all(|&(a, b)| !(a <= x && x < b)) && ps.iter().any(|&(_, b)| b <= x) && ps.iter().any(|&(a, _)| a > x))
            .count()
    };
    let scores: Vec<usize> = (lo..hi.max(lo + 1)).map(score).collect();
    let best = scores.iter().copied().max().unwrap_or(0);
    let mut split = width / 2;
    let split_found = best >= 2;
    if split_found {
        let plateaus = runs(scores.iter().map(|&s| s == best), 0);
        let widest = plateaus.iter().max_by_key(|(a, b)| b - a).copied().unwrap_or((0, 1));
        split = lo + (widest.0 + widest.1) / 2;
    }

    let mut bands: Vec<Band> = lines
        .iter()
        .zip(phrase_lists)
        .map(|(&(y0, y1), phrases)| {
            // A title's letters (or the bar they sit on) run across the column line; stripes are too
            // thin to count.
            let band_h = (y1 - y0) as f32;
            let crossing = phrases.iter().any(|&(a, b)| a <= split && split < b)
                || blobs.iter().any(|b| {
                    let cy = (b.y0 + b.y1) as f32 / 2.0;
                    b.x0 <= split && split < b.x1 && cy >= y0 as f32 && cy <= y1 as f32 && b.h() as f32 >= band_h * 0.4 && b.w() as f32 >= digit_height as f32 * 2.0
                });
            Band { y0, y1, kind: if crossing { Kind::Title } else { Kind::Row }, table: None, phrases, ratio: vec![], colon_seen: false, stock: vec![] }
        })
        .collect();

    // Tables: rows under the first title are Available trades, rows under the second Competing.
    let titles: Vec<usize> = bands.iter().enumerate().filter(|(_, b)| b.kind == Kind::Title).map(|(i, _)| i).collect();
    let rows_above = |index: usize| bands[..index].iter().any(|b| b.kind == Kind::Row);
    let (available_from, competing_from) = match titles.as_slice() {
        [] => (None, None),
        [only] if rows_above(*only) => (Some(0), Some(*only)),
        [only] => (Some(*only), None),
        [first, second, ..] => (Some(*first), Some(*second)),
    };
    for (i, band) in bands.iter_mut().enumerate() {
        if band.kind == Kind::Title {
            continue;
        }
        band.table = match (available_from, competing_from) {
            (_, Some(c)) if i > c => Some(Table::Competing),
            (Some(a), _) if i >= a => Some(Table::Available),
            _ => None,
        };
    }
    // The line right under a title is its "Ratio / Stock" header (the OCR can still find it is a row).
    for &t in &titles {
        if let Some(next) = bands.get_mut(t + 1) {
            if next.kind == Kind::Row {
                next.kind = Kind::Header;
            }
        }
    }

    for band in bands.iter_mut().filter(|b| b.kind != Kind::Title) {
        let left = Boxed { x0: 0, y0: band.y0, x1: split, y1: band.y1 };
        let right = Boxed { x0: split, y0: band.y0, x1: width, y1: band.y1 };
        let (pieces, seen) = ratio_pieces(&ink, &faint, &frame_col, width, left, digit_height);
        band.ratio = pieces;
        band.colon_seen = seen;
        band.stock = glyphs(&ink, &frame_col, width, right);
    }
    Grid { width, height, background, text, cut, split, split_found, digit_height, bands, local, ink }
}

/// Digit glyphs (tall ink) in `area`, left to right; pieces of one broken glyph joined.
fn glyphs(ink: &[bool], frame_col: &[bool], width: u32, area: Boxed) -> Vec<Boxed> {
    let hb = area.h() as f32;
    let mut tall: Vec<Boxed> = components(ink, width, area)
        .into_iter()
        .filter(|(b, _)| !frame_col[b.x0 as usize] && b.h() as f32 >= hb * 0.55 && (b.w() as f32) <= hb * 1.6)
        .map(|(b, _)| b)
        .collect();
    tall.sort_by_key(|b| b.x0);
    join_overlapping(tall)
}

fn join_overlapping(list: Vec<Boxed>) -> Vec<Boxed> {
    let mut out: Vec<Boxed> = Vec::new();
    for b in list {
        if let Some(last) = out.last_mut() {
            let overlap = last.x1.min(b.x1).saturating_sub(last.x0.max(b.x0));
            if overlap * 2 > last.w().min(b.w()) {
                *last = last.union(&b);
                continue;
            }
        }
        out.push(b);
    }
    out
}

/// The Ratio cell as pieces, and whether the colon was seen as two dots.
fn ratio_pieces(ink: &[bool], faint: &[bool], frame_col: &[bool], width: u32, area: Boxed, digit_height: u32) -> (Vec<Piece>, bool) {
    let _ = digit_height;
    let hb = area.h() as f32;
    let top = area.y0 as f32;
    let all: Vec<Boxed> = components(ink, width, area).into_iter().filter(|(b, _)| !frame_col[b.x0 as usize]).map(|(b, _)| b).collect();
    let tall_cut = hb * 0.78;
    let mut tall: Vec<Boxed> = Vec::new();
    let mut mid: Vec<Boxed> = Vec::new();
    for b in &all {
        let (bw, bh) = (b.w() as f32, b.h() as f32);
        if bh >= tall_cut {
            tall.push(*b);
        } else if bh > hb * 0.42 && bw <= hb * 1.2 {
            mid.push(*b);
        }
    }
    // Dots from the fainter mask: small, and not part of a glyph.
    let mut dots: Vec<Boxed> = components(faint, width, area)
        .into_iter()
        .map(|(b, _)| b)
        .filter(|b| (b.h() as f32) <= hb * 0.42 && (b.w() as f32) <= hb * 0.6 && b.w() <= b.h() * 2 + 1 && b.h() <= b.w() * 2 + 1 && !frame_col[b.x0 as usize])
        .filter(|b| !tall.iter().chain(mid.iter()).any(|g| g.x0 < b.x1 && b.x0 < g.x1 && g.y0 < b.y1 && b.y0 < g.y1))
        .collect();
    dots.sort_by_key(|b| b.x0);

    // A "<" / ">" first, clear of the digits: the worse-rows mark.
    let first_tall = tall.iter().map(|b| b.x0).min().unwrap_or(u32::MAX);
    let mut worse = None;
    let mut rest_mid = Vec::new();
    for b in mid {
        let centred = ((b.cy2() as f32) / 2.0 - top - hb / 2.0).abs() < hb * 0.25;
        if worse.is_none() && b.x1 + 1 < first_tall && centred && (b.h() as f32) < tall_cut {
            worse = Some(b);
        } else {
            rest_mid.push(b);
        }
    }
    // Any other mid-height ink is a digit drawn faint or broken.
    tall.extend(rest_mid);
    tall.sort_by_key(|b| b.x0);
    let digits = join_overlapping(tall);

    // The colon, from every way it can show: two dots one above the other (best), a lone dot on the
    // baseline with a space on both sides (its upper dot lost), or a gap between digits wider than a
    // space. It always has digits on both sides; the best-scoring candidate wins.
    let digits_left = |x: u32| digits.iter().any(|d| d.x1 <= x);
    let digits_right = |x: u32| digits.iter().any(|d| d.x0 >= x);
    let space = |b: &Boxed| {
        let before = digits.iter().filter(|d| d.x1 <= b.x0).map(|d| b.x0 - d.x1).min().unwrap_or(0);
        let after = digits.iter().filter(|d| d.x0 >= b.x1).map(|d| d.x0 - b.x1).min().unwrap_or(0);
        before.min(after)
    };
    let baseline = |b: &Boxed| (b.cy2() as f32) / 2.0 >= top + hb * 0.55;
    // (score, gap, box, dots used)
    let mut candidates: Vec<(u32, u32, Boxed, Vec<usize>)> = Vec::new();
    for i in 0..dots.len() {
        for j in 0..dots.len() {
            let (a, b) = (dots[i], dots[j]);
            let same_x = (a.cx2() as f32 - b.cx2() as f32).abs() / 2.0 <= hb * 0.35;
            if i != j && same_x && a.y1 <= b.y0 && (a.cy2() as f32) / 2.0 < top + hb * 0.62 && baseline(&b) {
                let both = a.union(&b);
                candidates.push((3, space(&both), both, vec![i, j]));
            }
        }
        let d = dots[i];
        if baseline(&d) && space(&d) as f32 >= hb * 0.3 {
            candidates.push((2, space(&d), d, vec![i]));
        }
    }
    if digits.len() >= 2 {
        let (at, wide) = digits.windows(2).enumerate().map(|(i, p)| (i, p[1].x0.saturating_sub(p[0].x1))).max_by_key(|&(_, g)| g).unwrap();
        if wide as f32 >= hb * 0.9 {
            let x = digits[at].x1 + wide / 2;
            candidates.push((1, wide, Boxed { x0: x, y0: area.y0, x1: x + 1, y1: area.y1 }, vec![]));
        }
    }
    candidates.retain(|(_, _, b, _)| digits_left(b.x0) && digits_right(b.x1));
    candidates.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)));
    let chosen = candidates.into_iter().next();
    let seen = chosen.as_ref().is_some_and(|c| c.0 == 3);
    let used: Vec<usize> = chosen.as_ref().map(|c| c.3.clone()).unwrap_or_default();
    let colon = chosen.map(|c| c.2);
    // Points: the other baseline dots tight between two digits, at most one on each side of the colon.
    let mut points: Vec<Boxed> = Vec::new();
    for (i, d) in dots.iter().enumerate() {
        if used.contains(&i) || !baseline(d) || !digits_left(d.x0) || !digits_right(d.x1) || space(d) as f32 >= hb * 0.3 {
            continue;
        }
        let side = |x: u32| colon.map_or(0, |c| if x < c.x0 { 0 } else { 1 });
        if points.iter().any(|p| side(p.x0) == side(d.x0)) {
            continue;
        }
        if colon.is_some_and(|c| d.x0 < c.x1 && c.x0 < d.x1) {
            continue;
        }
        // A point sits inside a number: a digit on its own side of the colon after it, and before it.
        if let Some(c) = colon {
            let (from, to) = if d.x1 <= c.x0 { (0, c.x0) } else { (c.x1, u32::MAX) };
            let inside = digits.iter().any(|g| g.x0 >= d.x1 && g.x1 <= to) && digits.iter().any(|g| g.x1 <= d.x0 && g.x0 >= from);
            if !inside {
                continue;
            }
        }
        points.push(*d);
    }

    let mut marks: Vec<(u32, Piece)> = Vec::new();
    if let Some(b) = worse {
        marks.push((b.x0, Piece::Worse(b)));
    }
    if let Some(b) = colon {
        marks.push((b.x0, Piece::Colon(b)));
    }
    for b in points {
        // A point only counts between digits.
        let inside = digits.iter().any(|d| d.x1 <= b.x0) && digits.iter().any(|d| d.x0 >= b.x1);
        if inside {
            marks.push((b.x0, Piece::Point(b)));
        }
    }
    for d in &digits {
        marks.push((d.x0, Piece::Digits(vec![*d])));
    }
    marks.sort_by_key(|(x, _)| *x);
    let mut pieces: Vec<Piece> = Vec::new();
    for (_, piece) in marks {
        match (pieces.last_mut(), piece) {
            (Some(Piece::Digits(group)), Piece::Digits(more)) => group.extend(more),
            // Two points in a row, or a point right after the colon: keep the first.
            (Some(Piece::Point(_)) | Some(Piece::Colon(_)), Piece::Point(_)) => {}
            (_, piece) => pieces.push(piece),
        }
    }
    // A leading or trailing point is noise.
    while matches!(pieces.last(), Some(Piece::Point(_))) {
        pieces.pop();
    }
    (pieces, seen)
}

// ---- The OCR sheet --------------------------------------------------------------------------------

/// Where a slot of digits sits on the sheet, in sheet pixels before scaling.
#[derive(Clone, Debug)]
pub struct Place {
    pub band: usize,
    /// Index of the digit group in the band (ratio groups first, then the stock as the last), and for a
    /// spaced sheet the glyph inside it.
    pub group: usize,
    pub glyph: Option<usize>,
    /// Glyphs in the place, for sharing out a word the OCR ran across two places.
    pub count: usize,
    pub x0: u32,
    pub x1: u32,
    pub y0: u32,
    pub y1: u32,
}

pub struct Sheet {
    pub width: u32,
    pub height: u32,
    /// RGBA, black text on white.
    pub pixels: Vec<u8>,
    pub places: Vec<Place>,
}

/// The digit groups of a band, in reading order: the Ratio cell's groups, then the stock.
pub fn groups_of(band: &Band) -> Vec<Vec<Boxed>> {
    let mut out: Vec<Vec<Boxed>> = band
        .ratio
        .iter()
        .filter_map(|piece| match piece {
            Piece::Digits(glyphs) => Some(glyphs.clone()),
            _ => None,
        })
        .collect();
    out.push(band.stock.clone());
    out
}

/// Every digit group of the table rows (and the whole text of titles and headers, for their words) on a
/// white sheet, one line per band, groups far apart. `spaced` also spreads the glyphs of a group so each
/// digit is read alone. `hard` makes it pure black and white.
pub fn sheet(grid: &Grid, brightness: &[u8], spaced: bool, hard: bool) -> Sheet {
    let hmax = grid.bands.iter().map(|b| b.y1 - b.y0).max().unwrap_or(grid.digit_height).max(4);
    let pad = (hmax / 4).max(2);
    // Windows OCR skips a lone character on a line of its own, but reads it among others: a row's groups
    // share one line, a digit height apart (the colon and points are not copied).
    let gap = hmax;
    let glyph_gap = (hmax as f32 * 0.7) as u32;
    let line = hmax + 2 * pad;
    // Layout first.
    struct Copy {
        from: Boxed,
        to_x: u32,
        to_y: u32,
    }
    let mut copies: Vec<Copy> = Vec::new();
    let mut places = Vec::new();
    let mut y = hmax;
    let mut width = 0;
    for (bi, band) in grid.bands.iter().enumerate() {
        let mut x = hmax;
        let mut any = false;
        let row_box = |x0: u32, x1: u32| Boxed { x0, y0: band.y0, x1, y1: band.y1 };
        if band.kind == Kind::Title {
            // Titles: their text as it is, for telling them apart by their words.
            for (gi, &(a, b)) in band.phrases.iter().enumerate() {
                let from = row_box(a, b);
                copies.push(Copy { from, to_x: x, to_y: y + pad });
                places.push(Place { band: bi, group: gi, glyph: None, count: 0, x0: x, x1: x + from.w(), y0: y, y1: y + line });
                x += from.w() + gap;
                any = true;
            }
        } else {
            for (gi, group) in groups_of(band).iter().enumerate() {
                if group.is_empty() {
                    continue;
                }
                if spaced {
                    for (k, glyph) in group.iter().enumerate() {
                        let from = row_box(glyph.x0, glyph.x1);
                        copies.push(Copy { from, to_x: x, to_y: y + pad });
                        places.push(Place { band: bi, group: gi, glyph: Some(k), count: 1, x0: x, x1: x + from.w(), y0: y, y1: y + line });
                        x += from.w() + glyph_gap;
                    }
                    x += gap;
                } else {
                    let from = row_box(group[0].x0, group[group.len() - 1].x1);
                    copies.push(Copy { from, to_x: x, to_y: y + pad });
                    places.push(Place { band: bi, group: gi, glyph: None, count: group.len(), x0: x, x1: x + from.w(), y0: y, y1: y + line });
                    x += from.w() + gap;
                }
                any = true;
            }
        }
        if any {
            width = width.max(x);
            y += line + hmax;
        }
    }
    let (sw, sh) = (width.max(8), y.max(8));
    let mut pixels = vec![255u8; (sw * sh * 4) as usize];
    let span = (grid.text.saturating_sub(grid.background)).max(1) as f32 * 0.6;
    for copy in copies {
        for yy in 0..copy.from.h() {
            for xx in 0..copy.from.w() {
                let at = ((copy.from.y0 + yy) * grid.width + copy.from.x0 + xx) as usize;
                // Brightness over the local background: the stone texture drops out.
                let ink = ((brightness[at] as f32 - grid.local[at] as f32) / span).clamp(0.0, 1.0);
                let value = if hard { if grid.ink[at] { 0 } else { 255 } } else { (255.0 * (1.0 - ink)).round() as u8 };
                let at = (((copy.to_y + yy) * sw + copy.to_x + xx) * 4) as usize;
                pixels[at..at + 3].copy_from_slice(&[value, value, value]);
            }
        }
    }
    Sheet { width: sw, height: sh, pixels, places }
}

/// An OCR word on a sheet, in sheet pixels before scaling.
#[derive(Clone, Debug)]
pub struct SheetWord {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

/// The text each place got: words go to the place on their line they overlap most.
pub fn assign(places: &[Place], words: &[SheetWord]) -> Vec<String> {
    let mut parts: Vec<Vec<(f32, String)>> = vec![vec![]; places.len()];
    for word in words {
        let cy = word.y + word.h / 2.0;
        let mut best: Option<(usize, f32)> = None;
        let mut spanned: Vec<usize> = Vec::new();
        for (i, place) in places.iter().enumerate() {
            if cy < place.y0 as f32 || cy >= place.y1 as f32 {
                continue;
            }
            let overlap = (word.x + word.w).min(place.x1 as f32) - word.x.max(place.x0 as f32);
            if overlap > 0.0 && best.map_or(true, |(_, o)| overlap > o) {
                best = Some((i, overlap));
            }
            if overlap > 0.3 * (place.x1 - place.x0) as f32 {
                spanned.push(i);
            }
        }
        // One word over several places ("61" over "6" and "1"): share its digits out by glyph count.
        let found = digits_of(&word.text);
        let total: usize = spanned.iter().map(|&i| places[i].count).sum();
        if spanned.len() > 1 && total == found.chars().count() && spanned.iter().all(|&i| places[i].count > 0) {
            let mut chars = found.chars();
            for &i in &spanned {
                let piece: String = chars.by_ref().take(places[i].count).collect();
                parts[i].push((places[i].x0 as f32, piece));
            }
            continue;
        }
        if let Some((i, _)) = best {
            parts[i].push((word.x, word.text.clone()));
        }
    }
    parts
        .into_iter()
        .map(|mut list| {
            list.sort_by(|a, b| a.0.total_cmp(&b.0));
            list.into_iter().map(|(_, text)| text).collect::<Vec<_>>().join(" ")
        })
        .collect()
}

/// Digits only, with the OCR's usual letter-for-digit mistakes undone.
pub fn digits_of(text: &str) -> String {
    text.chars()
        .filter_map(|c| match c {
            '0'..='9' => Some(c),
            'O' | 'o' | 'D' | 'Q' => Some('0'),
            'l' | 'I' | '|' | '!' | 'i' | 'j' | ']' | '[' => Some('1'),
            'S' | 's' | '$' => Some('5'),
            'B' => Some('8'),
            'Z' | 'z' => Some('2'),
            'G' | 'b' => Some('6'),
            'q' | 'g' => Some('9'),
            'T' => Some('7'),
            'A' => Some('4'),
            _ => None,
        })
        .collect()
}

/// Letters that are not a digit look-alike: a title or a header, not a number.
pub fn wordy(text: &str) -> bool {
    text.chars().filter(|c| c.is_alphabetic() && !"OoDQlIijSsBZzGbqgTA".contains(*c)).count() >= 2
}

/// A digit group read: the readings the passes gave and the glyph count settle what it says.
/// `whole` are the group read as one word (one per pass), `each` the glyphs read one by one (None when
/// a glyph got nothing). Returns the readings, surest first, and whether the first is sure.
pub fn settle(glyphs: &[Boxed], digit_height: u32, whole: &[String], each: &[Option<String>]) -> (Vec<String>, bool) {
    let n = glyphs.len();
    if n == 0 {
        return (vec![], false);
    }
    let thin = |b: &Boxed| (b.w() as f32) <= (digit_height as f32) * 0.42;
    let reads: Vec<String> = whole.iter().map(|t| digits_of(t)).filter(|t| !t.is_empty()).collect();
    // One by one: a glyph nothing read that is thin is a 1 (the OCR drops a lone thin 1).
    let mut single = String::new();
    let mut complete = each.len() == n;
    let mut filled = false;
    for (k, glyph) in glyphs.iter().enumerate() {
        match each.get(k).and_then(|t| t.as_ref()).map(|t| digits_of(t)) {
            Some(d) if d.len() == 1 => single.push_str(&d),
            _ if thin(glyph) => {
                single.push('1');
                filled = true;
            }
            _ => complete = false,
        }
    }
    let single = complete.then_some(single);
    let mut out: Vec<(String, u32)> = Vec::new();
    let mut add = |text: String, votes: u32| {
        if let Some(found) = out.iter_mut().find(|(t, _)| *t == text) {
            found.1 += votes;
        } else {
            out.push((text, votes));
        }
    };
    for read in &reads {
        if read.len() == n {
            add(read.clone(), 2);
        }
    }
    if let Some(s) = &single {
        add(s.clone(), if filled { 1 } else { 2 });
    }
    // A whole read short of exactly the thin glyphs: they were 1s.
    for read in &reads {
        let thins = glyphs.iter().filter(|g| thin(g)).count();
        if read.len() < n && read.len() + thins == n {
            let mut chars = read.chars();
            let text: String = glyphs.iter().map(|g| if thin(g) { '1' } else { chars.next().unwrap_or('?') }).collect();
            if !text.contains('?') {
                add(text, 1);
            }
        }
    }
    if out.is_empty() {
        // Nothing fits the glyph count: keep what was read, unsure.
        let mut loose: Vec<String> = reads.clone();
        loose.sort_by_key(|t| (t.len() as i64 - n as i64).abs());
        loose.dedup();
        return (loose, false);
    }
    out.sort_by(|a, b| b.1.cmp(&a.1));
    let sure = out[0].1 >= 2 && out.get(1).map_or(true, |second| second.1 < out[0].1);
    (out.into_iter().map(|(t, _)| t).collect(), sure)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A test canvas: dark background, bright rectangles for glyphs.
    struct Canvas {
        w: u32,
        h: u32,
        px: Vec<u8>,
    }
    impl Canvas {
        fn new(w: u32, h: u32) -> Self {
            let mut px = Vec::with_capacity((w * h * 4) as usize);
            for _ in 0..w * h {
                px.extend_from_slice(&[30, 28, 25, 255]);
            }
            Canvas { w, h, px }
        }
        fn fill(&mut self, x: u32, y: u32, w: u32, h: u32, value: u8) {
            for yy in y..y + h {
                for xx in x..x + w {
                    let at = ((yy * self.w + xx) * 4) as usize;
                    self.px[at..at + 3].copy_from_slice(&[value, value, value]);
                }
            }
        }
        /// A digit: a ring (so it is one component, full height).
        fn digit(&mut self, x: u32, y: u32) -> u32 {
            self.fill(x, y, 7, 2, 230);
            self.fill(x, y + 12, 7, 2, 230);
            self.fill(x, y, 2, 14, 230);
            self.fill(x + 5, y, 2, 14, 230);
            x + 9
        }
        fn one(&mut self, x: u32, y: u32) -> u32 {
            self.fill(x, y, 2, 14, 230);
            x + 4
        }
        fn point(&mut self, x: u32, y: u32) -> u32 {
            self.fill(x, y + 11, 2, 3, 230);
            x + 4
        }
        fn colon(&mut self, x: u32, y: u32) -> u32 {
            self.fill(x + 5, y + 4, 2, 3, 230);
            self.fill(x + 5, y + 11, 2, 3, 230);
            x + 13
        }
        fn less(&mut self, x: u32, y: u32) -> u32 {
            self.fill(x, y + 4, 6, 6, 230);
            x + 10
        }
        /// A title: one long run of letters across the column line.
        fn title(&mut self, y: u32) {
            for k in 0..14 {
                self.fill(40 + k * 9, y, 7, 14, 210);
            }
        }
        /// A data row: ratio like "<5.50 : 1" from parts, stock as `stock` digits at x=140.
        fn row(&mut self, y: u32, ratio: &str, stock: usize) {
            let mut x = 20;
            for c in ratio.chars() {
                x = match c {
                    '<' | '>' => self.less(x, y),
                    '.' => self.point(x, y),
                    ':' => self.colon(x, y),
                    '1' => self.one(x, y),
                    _ => self.digit(x, y),
                };
            }
            let mut x = 140;
            for _ in 0..stock {
                x = self.digit(x, y);
            }
        }
    }

    fn kinds(grid: &Grid) -> Vec<Kind> {
        grid.bands.iter().map(|b| b.kind).collect()
    }

    fn shape(pieces: &[Piece]) -> String {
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

    fn tables() -> Canvas {
        let mut c = Canvas::new(220, 330);
        c.title(6);
        // header: "Ratio" and "Stock" as two separate words
        for k in 0..4 {
            c.fill(30 + k * 9, 28, 7, 14, 200);
            c.fill(140 + k * 9, 28, 7, 14, 200);
        }
        c.row(50, "6:1", 3);
        c.row(72, "5.50:1", 4);
        c.row(94, "5.10:1", 2);
        c.row(116, "<4.44:1", 5);
        c.title(150);
        for k in 0..4 {
            c.fill(30 + k * 9, 172, 7, 14, 200);
            c.fill(140 + k * 9, 172, 7, 14, 200);
        }
        c.row(194, "7.80:1", 3);
        c.row(216, "10:1", 4);
        c.row(238, ">11:1", 4);
        c
    }

    #[test]
    fn finds_titles_headers_and_rows_of_each_table() {
        let c = tables();
        let grid = analyse(c.w, c.h, &c.px);
        use Kind::*;
        assert_eq!(kinds(&grid), vec![Title, Header, Row, Row, Row, Row, Title, Header, Row, Row, Row]);
        assert!(grid.split_found);
        assert!(grid.split > 90 && grid.split < 140, "split {}", grid.split);
        let tables: Vec<Option<Table>> = grid.bands.iter().filter(|b| b.kind == Row).map(|b| b.table).collect();
        assert_eq!(tables[..4], [Some(Table::Available); 4]);
        assert_eq!(tables[4..], [Some(Table::Competing); 3]);
    }

    #[test]
    fn tells_the_colon_from_the_decimal_point() {
        let c = tables();
        let grid = analyse(c.w, c.h, &c.px);
        let rows: Vec<&Band> = grid.bands.iter().filter(|b| b.kind == Kind::Row).collect();
        let shapes: Vec<String> = rows.iter().map(|b| shape(&b.ratio)).collect();
        assert_eq!(shapes, vec!["d:d", "d.dd:d", "d.dd:d", "<d.dd:d", "d.dd:d", "dd:d", "<dd:d"]);
        assert!(rows.iter().all(|b| b.colon_seen));
        assert_eq!(rows.iter().map(|b| b.stock.len()).collect::<Vec<_>>(), vec![3, 4, 2, 5, 3, 4, 4]);
    }

    #[test]
    fn the_number_of_rows_is_whatever_is_on_screen() {
        let mut c = Canvas::new(220, 200);
        c.title(6);
        c.row(30, "6:1", 3);
        c.title(60);
        c.row(84, "7:1", 2);
        c.row(106, "8:1", 2);
        let grid = analyse(c.w, c.h, &c.px);
        let rows: Vec<Option<Table>> = grid.bands.iter().filter(|b| b.kind != Kind::Title).map(|b| b.table).collect();
        // No headers here: the line under each title is taken as a header until its OCR shows digits.
        assert_eq!(grid.bands.iter().filter(|b| b.kind == Kind::Title).count(), 2);
        assert_eq!(rows.len(), 3);
    }

    #[test]
    fn a_lost_upper_dot_still_makes_a_colon() {
        let mut c = Canvas::new(220, 60);
        // "6.90 1": the colon's upper dot is missing, but its lower dot has spaces on both sides.
        let y = 20;
        let mut x = c.digit(20, y);
        x = c.point(x, y);
        x = c.digit(x, y);
        x = c.digit(x, y);
        c.fill(x + 5, y + 11, 2, 3, 230);
        c.one(x + 13, y);
        c.digit(140, y);
        c.digit(149, y);
        // a second row so the column line has two votes
        c.row(40, "7:1", 2);
        let grid = analyse(c.w, c.h, &c.px);
        let band = grid.bands.iter().find(|b| b.y0 <= 22 && b.y1 >= 30).unwrap();
        assert_eq!(shape(&band.ratio), "d.dd:d");
        assert!(!band.colon_seen);
    }

    #[test]
    fn sheet_places_every_group_and_words_come_back_to_them() {
        let c = tables();
        let grid = analyse(c.w, c.h, &c.px);
        let v = brightness(&c.px);
        let s = sheet(&grid, &v, false, false);
        // Row "5.50:1": groups 5 | 50 | 1 | stock.
        let row = grid.bands.iter().position(|b| shape(&b.ratio) == "d.dd:d").unwrap();
        let mine: Vec<&Place> = s.places.iter().filter(|p| p.band == row).collect();
        assert_eq!(mine.len(), 4);
        let words: Vec<SheetWord> = mine
            .iter()
            .zip(["5", "50", "1", "5500"])
            .map(|(p, t)| SheetWord { text: t.into(), x: p.x0 as f32, y: p.y0 as f32 + 2.0, w: (p.x1 - p.x0) as f32, h: 10.0 })
            .collect();
        let texts = assign(&s.places, &words);
        let got: Vec<&str> = s.places.iter().zip(&texts).filter(|(p, _)| p.band == row).map(|(_, t)| t.as_str()).collect();
        assert_eq!(got, vec!["5", "50", "1", "5500"]);
        // The sheet is white with dark text.
        assert_eq!(s.pixels[0], 255);
        assert!(s.pixels.chunks(4).any(|p| p[0] < 60));
    }

    #[test]
    fn settle_trusts_the_glyph_count_and_fills_lost_ones() {
        let g = |w: u32| Boxed { x0: 0, y0: 0, x1: w, y1: 14 };
        // "10": the whole read lost the thin 1.
        let (reads, _) = settle(&[g(2), g(7)], 14, &["0".into()], &[None, Some("0".into())]);
        assert_eq!(reads[0], "10");
        // Both passes agree on "50".
        let (reads, sure) = settle(&[g(7), g(7)], 14, &["50".into(), "50".into()], &[Some("5".into()), Some("0".into())]);
        assert_eq!((reads[0].as_str(), sure), ("50", true));
        // Letters the OCR mistakes for digits.
        assert_eq!(digits_of("S0l"), "501");
        assert!(wordy("Ratio") && wordy("Stock") && !wordy("1O5"));
        // A lone thin glyph nothing read is a 1.
        let (reads, _) = settle(&[g(2)], 14, &[], &[None]);
        assert_eq!(reads, vec!["1".to_string()]);
    }
}
