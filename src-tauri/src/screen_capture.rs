//! Screen capture of a rectangle (GDI BitBlt of the desktop). Read-only: it copies pixels that are
//! already on screen, never touches the game process. Used by the Act-Decoder minimap match and the
//! Expedition reward reader.

/// Captures a screen rectangle in physical pixels. Returns (width, height, BGRA pixels, top-down rows).
#[cfg(windows)]
pub fn grab(left: i32, top: i32, width: i32, height: i32) -> Result<(u32, u32, Vec<u8>), String> {
    use std::mem::size_of;
    use windows_sys::Win32::Graphics::Gdi::*;
    if width <= 0 || height <= 0 || width > 16_384 || height > 16_384 {
        return Err("Capture area is empty or too large.".into());
    }
    let mut pixels = vec![0u8; (width as usize) * (height as usize) * 4];
    unsafe {
        let screen = GetDC(std::ptr::null_mut());
        if screen.is_null() {
            return Err("Could not open the screen for capture.".into());
        }
        let memory = CreateCompatibleDC(screen);
        let bitmap = CreateCompatibleBitmap(screen, width, height);
        let old = SelectObject(memory, bitmap as _);
        let copied = BitBlt(memory, 0, 0, width, height, screen, left, top, SRCCOPY | CAPTUREBLT);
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
            return Err("Could not capture the screen.".into());
        }
    }
    Ok((width as u32, height as u32, pixels))
}

#[cfg(not(windows))]
pub fn grab(_: i32, _: i32, _: i32, _: i32) -> Result<(u32, u32, Vec<u8>), String> {
    Err("Screen capture is only available on Windows.".into())
}

/// The game's client area on screen: (left, top, width, height) in physical pixels.
#[cfg(windows)]
pub fn game_client_rect() -> Result<(i32, i32, i32, i32), String> {
    use windows_sys::Win32::{
        Foundation::{POINT, RECT},
        Graphics::Gdi::ClientToScreen,
        UI::WindowsAndMessaging::GetClientRect,
    };
    let game = crate::overlay::find_poe_window();
    if game == 0 {
        return Err("Path of Exile 2 is not running.".into());
    }
    let mut rect = RECT::default();
    let mut origin = POINT { x: 0, y: 0 };
    if unsafe { GetClientRect(game as _, &mut rect) } == 0 || unsafe { ClientToScreen(game as _, &mut origin) } == 0 {
        return Err("Could not get the game window position.".into());
    }
    Ok((origin.x, origin.y, rect.right - rect.left, rect.bottom - rect.top))
}

#[cfg(not(windows))]
pub fn game_client_rect() -> Result<(i32, i32, i32, i32), String> {
    Err("Path of Exile 2 is not running.".into())
}

/// BGRA → 8-bit grey (max channel keeps coloured lines bright) resized to `out_w`×`out_h` by area averaging.
pub fn grey_resized(width: u32, height: u32, bgra: &[u8], out_w: u32, out_h: u32) -> Vec<u8> {
    let (w, h) = (width as usize, height as usize);
    let (ow, oh) = (out_w.max(1) as usize, out_h.max(1) as usize);
    let mut out = vec![0u8; ow * oh];
    if w == 0 || h == 0 || bgra.len() < w * h * 4 {
        return out;
    }
    for oy in 0..oh {
        let (y0, y1) = (oy * h / oh, ((oy + 1) * h / oh).max(oy * h / oh + 1).min(h));
        for ox in 0..ow {
            let (x0, x1) = (ox * w / ow, ((ox + 1) * w / ow).max(ox * w / ow + 1).min(w));
            let (mut sum, mut count) = (0u32, 0u32);
            for y in y0..y1 {
                for x in x0..x1 {
                    let p = &bgra[(y * w + x) * 4..(y * w + x) * 4 + 3];
                    sum += u32::from(p[0].max(p[1]).max(p[2]));
                    count += 1;
                }
            }
            out[oy * ow + ox] = (sum / count.max(1)) as u8;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn grey_resize_averages_blocks() {
        // 2×2 image: white, black / black, white → 1×1 grey 127.
        let px = [255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255];
        assert_eq!(super::grey_resized(2, 2, &px, 1, 1), vec![127]);
        assert_eq!(super::grey_resized(2, 2, &px, 2, 2), vec![255, 0, 0, 255]);
    }
}
