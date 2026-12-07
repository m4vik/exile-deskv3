#[cfg(windows)]
mod windows_mode {
    use std::{
        mem::size_of,
        ptr::null_mut,
        sync::{
            atomic::{AtomicU32, Ordering},
            mpsc,
        },
        thread::{self, JoinHandle},
    };
    use windows_sys::Win32::{
        Foundation::{GetLastError, SetLastError, HWND, LPARAM, LRESULT, RECT, WPARAM},
        Graphics::Gdi::{
            GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
        },
        System::{LibraryLoader::GetModuleHandleW, Threading::GetCurrentThreadId},
        UI::{
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, VK_CONTROL, VK_DOWN, VK_F2, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
                VK_UP,
            },
            WindowsAndMessaging::*,
        },
    };

    const TOGGLE: u32 = WM_APP + 1;
    const MOVE: u32 = WM_APP + 2;
    const QUICK_REGEX: u32 = WM_APP + 3;
    const DECODER: u32 = WM_APP + 4;
    const MOUSE_HOOK: u32 = WM_APP + 5;
    /// The hook thread, so settings changes can ask it to (un)install the mouse hook.
    static THREAD: AtomicU32 = AtomicU32::new(0);
    const FRAME: isize = (WS_CAPTION | WS_THICKFRAME) as isize;

    thread_local! {
        static F2_DOWN: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
        static WIDE_WINDOW: std::cell::Cell<HWND> = const { std::cell::Cell::new(null_mut()) };
        static REGEX_DOWN: std::cell::Cell<(u32, HWND)> = const { std::cell::Cell::new((0, null_mut())) };
        /// The decoder key (or mouse button) is held: swallow auto-repeat and the release.
        static DECODER_DOWN: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
        /// When the decoder key went down (event time, ms) and whether panel keys were used since.
        static DECODER_AT: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
        static DECODER_USED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
    }

    pub struct Widescreen(Option<(u32, JoinHandle<()>)>);

    impl Widescreen {
        pub fn start(app: tauri::AppHandle) -> std::io::Result<Self> {
            let (send, receive) = mpsc::sync_channel(1);
            let thread = thread::Builder::new()
                .name("poe-widescreen".into())
                .spawn(move || {
                    let mut message = MSG::default();
                    // Create the thread message queue before reporting readiness.
                    unsafe { PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE) };
                    let hook = unsafe {
                        SetWindowsHookExW(
                            WH_KEYBOARD_LL,
                            Some(keyboard),
                            GetModuleHandleW(null_mut()),
                            0,
                        )
                    };
                    if hook.is_null() {
                        let _ = send.send(Err(std::io::Error::last_os_error()));
                        return;
                    }
                    let thread_id = unsafe { GetCurrentThreadId() };
                    THREAD.store(thread_id, Ordering::Relaxed);
                    let _ = send.send(Ok(thread_id));
                    let mut window: Option<OriginalWindow> = None;
                    // The mouse hook exists only while the decoder is bound to a side button.
                    let mut mouse_hook: HHOOK = null_mut();
                    sync_mouse_hook(&mut mouse_hook);
                    while unsafe { GetMessageW(&mut message, null_mut(), 0, 0) } > 0 {
                        let target = message.wParam as HWND;
                        match message.message {
                            DECODER => {
                                crate::decoder::handle(
                                    &app,
                                    crate::decoder::Event::decode(message.wParam, message.lParam),
                                );
                            }
                            MOUSE_HOOK => sync_mouse_hook(&mut mouse_hook),
                            QUICK_REGEX if unsafe { GetForegroundWindow() } == target => {
                                crate::regex_shortcuts::run_scoped(
                                    &app,
                                    target as isize,
                                    message.lParam as u32,
                                );
                            }
                            TOGGLE if unsafe { GetForegroundWindow() } == target => {
                                let layout = Layout::from(message.lParam);
                                // The other layout on the already widened window just moves it.
                                if let Some(current) = window.as_mut() {
                                    if current.handle == target && current.layout != layout {
                                        if let Some(bounds) = place(target, layout) {
                                            current.layout = layout;
                                            report(&app, target, Some(bounds), layout);
                                        }
                                        continue;
                                    }
                                }
                                if let Some(current) = window.take() {
                                    restore(current);
                                    WIDE_WINDOW.set(null_mut());
                                    report(&app, current.handle, None, current.layout);
                                    if current.handle == target {
                                        continue;
                                    }
                                }
                                window = widen(target, layout);
                                WIDE_WINDOW.set(
                                    window.as_ref().map_or(null_mut(), |current| current.handle),
                                );
                                if let Some(current) = window.as_ref() {
                                    report(&app, target, Some(wide_rect(current.monitor, layout)), layout);
                                }
                            }
                            MOVE if WIDE_WINDOW.get() == target
                                && unsafe { GetForegroundWindow() } == target =>
                            {
                                if let Some(bounds) = nudge(target, message.lParam) {
                                    let layout = window.as_ref().map_or(Layout::Centre, |current| current.layout);
                                    report(&app, target, Some(bounds), layout);
                                }
                            }
                            _ => {}
                        }
                    }
                    if let Some(current) = window {
                        restore(current);
                        report(&app, current.handle, None, current.layout);
                    }
                    unsafe {
                        if !mouse_hook.is_null() {
                            UnhookWindowsHookEx(mouse_hook);
                        }
                        UnhookWindowsHookEx(hook);
                    }
                    THREAD.store(0, Ordering::Relaxed);
                })?;
            match receive.recv() {
                Ok(Ok(id)) => Ok(Self(Some((id, thread)))),
                Ok(Err(error)) => Err(error),
                Err(error) => Err(std::io::Error::other(error)),
            }
        }

        pub fn stop(&mut self) {
            if let Some((id, thread)) = self.0.take() {
                if unsafe { PostThreadMessageW(id, WM_QUIT, 0, 0) } != 0 {
                    let _ = thread.join();
                }
            }
        }
    }

    impl Drop for Widescreen {
        fn drop(&mut self) {
            self.stop();
        }
    }

    fn game_window(window: HWND) -> bool {
        let mut class = [0u16; 32];
        let length = unsafe { GetClassNameW(window, class.as_mut_ptr(), class.len() as i32) };
        length > 0
            && class[..length as usize]
                .iter()
                .copied()
                .eq("POEWindowClass".encode_utf16())
    }

    fn poe2_window(window: HWND) -> bool {
        if !game_window(window) {
            return false;
        }
        let mut title = [0u16; 64];
        const PREFIX: &str = "Path of Exile 2";
        let length = unsafe { GetWindowTextW(window, title.as_mut_ptr(), title.len() as i32) };
        length >= PREFIX.len() as i32
            && title[..PREFIX.len()].iter().copied().eq(PREFIX.encode_utf16())
    }

    unsafe extern "system" fn keyboard(code: i32, event: WPARAM, data: LPARAM) -> LRESULT {
        if code != HC_ACTION as i32 {
            return unsafe { CallNextHookEx(null_mut(), code, event, data) };
        }
        let key = unsafe { &*(data as *const KBDLLHOOKSTRUCT) };
        if key.flags & LLKHF_INJECTED == 0 {
            let key_code = key.vkCode as u16;
            let down = matches!(event as u32, WM_KEYDOWN | WM_SYSKEYDOWN);
            // Act-Decoder key: only while PoE 2 is in front, so the key keeps working everywhere else.
            let decoder_key = crate::decoder::KEY.load(Ordering::Relaxed);
            if decoder_key > 0x06 && u32::from(key_code) == decoder_key {
                if !down {
                    if decoder_release(key.time) {
                        return 1;
                    }
                } else if DECODER_DOWN.get() {
                    return 1; // auto-repeat while held
                } else if decoder_press(key.time) {
                    return 1;
                }
            }
            // While the decoder key is held, 1–6 and Q drive the panel (never otherwise: they are flasks and skills).
            if DECODER_DOWN.get() {
                if let Some(panel) = crate::decoder::panel_key(key.vkCode) {
                    let held = |key| unsafe { GetAsyncKeyState(i32::from(key)) } < 0;
                    if !held(VK_CONTROL) && !held(VK_MENU) {
                        if down {
                            DECODER_USED.set(true);
                            decoder_post(crate::decoder::Event::Key(panel));
                        }
                        return 1;
                    }
                }
            }
            let (held_code, origin) = REGEX_DOWN.get();
            if held_code != 0 && u32::from(key_code) == held_code & 0xFFFF {
                if !down {
                    REGEX_DOWN.set((0, null_mut()));
                    unsafe {
                        PostThreadMessageW(
                            GetCurrentThreadId(),
                            QUICK_REGEX,
                            origin as usize,
                            held_code as isize,
                        )
                    };
                }
                return 1;
            }
            let held = |key| unsafe { GetAsyncKeyState(i32::from(key)) } < 0;
            if down && held_code == 0 && !held(VK_LWIN) && !held(VK_RWIN) {
                let signature = u32::from(key_code)
                    | ((held(VK_CONTROL) as u32) << 16)
                    | ((held(VK_MENU) as u32) << 17)
                    | ((held(VK_SHIFT) as u32) << 18);
                if crate::regex_shortcuts::has_shortcut(signature) {
                    let target = unsafe { GetForegroundWindow() };
                    if poe2_window(target) {
                        REGEX_DOWN.set((signature, target));
                        return 1;
                    }
                }
            }
            if key_code == VK_F2 && !down && F2_DOWN.replace(false) {
                return 1;
            }
            if down && matches!(key_code, VK_F2 | VK_UP | VK_DOWN) {
                let target = unsafe { GetForegroundWindow() };
                let held = |key| unsafe { GetAsyncKeyState(i32::from(key)) } < 0;
                if !held(VK_MENU) && !held(VK_LWIN) && !held(VK_RWIN) {
                    // F2: game window centred as before. Ctrl+F2: pinned to the top, free space below.
                    if key_code == VK_F2 && !held(VK_SHIFT) && game_window(target) {
                        let layout = if held(VK_CONTROL) { Layout::Top } else { Layout::Centre };
                        if !F2_DOWN.replace(true)
                            && unsafe {
                                PostThreadMessageW(
                                    GetCurrentThreadId(),
                                    TOGGLE,
                                    target as usize,
                                    layout as isize,
                                )
                            } == 0
                        {
                            F2_DOWN.set(false);
                        }
                        if F2_DOWN.get() {
                            return 1;
                        }
                    }
                    if matches!(key_code, VK_UP | VK_DOWN)
                        && target == WIDE_WINDOW.get()
                        && !target.is_null()
                    {
                        let (ctrl, shift) = (held(VK_CONTROL), held(VK_SHIFT));
                        if ctrl != shift {
                            let step = if ctrl { 2 } else { 1 };
                            let direction = if key_code == VK_UP { -step } else { step };
                            if unsafe {
                                PostThreadMessageW(
                                    GetCurrentThreadId(),
                                    MOVE,
                                    target as usize,
                                    direction,
                                )
                            } != 0
                            {
                                return 1;
                            }
                        }
                    }
                }
            }
        }
        unsafe { CallNextHookEx(null_mut(), code, event, data) }
    }

    /// Decoder key (or side button) went down at `time` (ms). Taken only while PoE 2 is in front.
    fn decoder_press(time: u32) -> bool {
        if !poe2_window(unsafe { GetForegroundWindow() }) {
            return false;
        }
        let held = |key| unsafe { GetAsyncKeyState(i32::from(key)) } < 0;
        if held(VK_LWIN) || held(VK_RWIN) {
            return false;
        }
        let event = if held(VK_MENU) { crate::decoder::Event::PressAlt } else { crate::decoder::Event::Press };
        let posted = decoder_post(event);
        if posted {
            DECODER_DOWN.set(true);
            DECODER_AT.set(time);
            DECODER_USED.set(false);
        }
        posted
    }

    /// Decoder key released: reports how long it was held (a tap pins, a hold shows while held).
    fn decoder_release(time: u32) -> bool {
        if !DECODER_DOWN.replace(false) {
            return false;
        }
        let held = if DECODER_USED.get() { u32::MAX } else { time.wrapping_sub(DECODER_AT.get()) };
        decoder_post(crate::decoder::Event::Release(held));
        true
    }

    fn decoder_post(event: crate::decoder::Event) -> bool {
        let (value, kind) = event.encode();
        unsafe { PostThreadMessageW(GetCurrentThreadId(), DECODER, value, kind) != 0 }
    }

    /// Mouse side buttons for the decoder. Installed only while the decoder is bound to one.
    unsafe extern "system" fn mouse(code: i32, event: WPARAM, data: LPARAM) -> LRESULT {
        if code == HC_ACTION as i32 {
            let message = event as u32;
            if message == WM_XBUTTONDOWN || message == WM_XBUTTONUP {
                let info = unsafe { &*(data as *const MSLLHOOKSTRUCT) };
                let button = (info.mouseData >> 16) & 0xFFFF;
                let wanted = match crate::decoder::KEY.load(Ordering::Relaxed) {
                    0x05 => 1, // XBUTTON1
                    0x06 => 2, // XBUTTON2
                    _ => 0,
                };
                // 0x1 = LLMHF_INJECTED: ignore clicks that software (including us) sends.
                if wanted != 0 && button == wanted && info.flags & 0x1 == 0 {
                    if message == WM_XBUTTONUP {
                        if decoder_release(info.time) {
                            return 1;
                        }
                    } else if DECODER_DOWN.get() || decoder_press(info.time) {
                        return 1;
                    }
                }
            }
        }
        unsafe { CallNextHookEx(null_mut(), code, event, data) }
    }

    fn sync_mouse_hook(hook: &mut HHOOK) {
        let wanted = matches!(crate::decoder::KEY.load(Ordering::Relaxed), 0x05 | 0x06);
        unsafe {
            if wanted && hook.is_null() {
                *hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), GetModuleHandleW(null_mut()), 0);
            } else if !wanted && !hook.is_null() {
                UnhookWindowsHookEx(*hook);
                *hook = null_mut();
            }
        }
    }

    /// The decoder key changed: (un)install the mouse hook on the hook thread.
    pub fn mouse_buttons_changed() {
        let thread = THREAD.load(Ordering::Relaxed);
        if thread != 0 {
            unsafe { PostThreadMessageW(thread, MOUSE_HOOK, 0, 0) };
        }
    }

    /// Where the narrow game window sits on the monitor.
    #[derive(Clone, Copy, PartialEq, Eq, Debug)]
    pub enum Layout {
        /// The original script layout: a thin band above, a wider one below.
        Centre = 0,
        /// Flush with the top edge, all free space below for the helper bars.
        Top = 1,
    }

    impl From<isize> for Layout {
        fn from(value: isize) -> Self {
            if value == 1 { Layout::Top } else { Layout::Centre }
        }
    }

    #[derive(Clone, Copy)]
    struct OriginalWindow {
        handle: HWND,
        pid: u32,
        style: isize,
        placement: WINDOWPLACEMENT,
        monitor: RECT,
        layout: Layout,
    }

    /// Tells the helper bars where the game now is; `None` means it is back to normal.
    fn report(app: &tauri::AppHandle, handle: HWND, bounds: Option<RECT>, layout: Layout) {
        let monitor = monitor_rect(handle);
        let geometry = bounds.zip(monitor).map(|(game, monitor)| crate::bands::Geometry {
            monitor: (monitor.left, monitor.top, monitor.right, monitor.bottom),
            game: (game.left, game.top, game.right, game.bottom),
            top_aligned: layout == Layout::Top,
        });
        crate::bands::set_geometry(app, geometry);
    }

    fn monitor_rect(window: HWND) -> Option<RECT> {
        let monitor = unsafe { MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST) };
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        (unsafe { GetMonitorInfoW(monitor, &mut info) } != 0).then_some(info.rcMonitor)
    }

    fn wide_rect(monitor: RECT, layout: Layout) -> RECT {
        let height = monitor.bottom - monitor.top;
        let top = match layout {
            Layout::Centre => monitor.top + height / 12,
            Layout::Top => monitor.top,
        };
        RECT {
            left: monitor.left,
            right: monitor.right,
            top,
            bottom: top + (height * 20 / 27),
        }
    }

    /// Moves an already widened window to the other layout.
    fn place(handle: HWND, layout: Layout) -> Option<RECT> {
        let bounds = wide_rect(monitor_rect(handle)?, layout);
        let moved = unsafe {
            SetWindowPos(
                handle,
                null_mut(),
                bounds.left,
                bounds.top,
                bounds.right - bounds.left,
                bounds.bottom - bounds.top,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS,
            )
        };
        (moved != 0).then_some(bounds)
    }

    fn widen(handle: HWND, layout: Layout) -> Option<OriginalWindow> {
        if !game_window(handle) {
            return None;
        }
        let monitor = monitor_rect(handle)?;
        let bounds = wide_rect(monitor, layout);
        let mut placement = WINDOWPLACEMENT {
            length: size_of::<WINDOWPLACEMENT>() as u32,
            ..Default::default()
        };
        if unsafe { GetWindowPlacement(handle, &mut placement) } == 0 {
            return None;
        }
        let mut pid = 0;
        let style = unsafe {
            GetWindowThreadProcessId(handle, &mut pid);
            GetWindowLongPtrW(handle, GWL_STYLE)
        };
        if pid == 0 || style == 0 {
            return None;
        }
        let saved = OriginalWindow {
            handle,
            pid,
            style,
            placement,
            monitor,
            layout,
        };
        unsafe {
            if IsZoomed(handle) != 0 {
                ShowWindowAsync(handle, SW_RESTORE);
            }
            SetLastError(0);
            if SetWindowLongPtrW(handle, GWL_STYLE, style & !FRAME) == 0 && GetLastError() != 0 {
                return None;
            }
            if SetWindowPos(
                handle,
                null_mut(),
                bounds.left,
                bounds.top,
                bounds.right - bounds.left,
                bounds.bottom - bounds.top,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_ASYNCWINDOWPOS,
            ) == 0
            {
                restore(saved);
                return None;
            }
        }
        Some(saved)
    }

    fn restore(saved: OriginalWindow) {
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(saved.handle, &mut pid) };
        if pid != saved.pid || !game_window(saved.handle) {
            return;
        }
        unsafe {
            let style = GetWindowLongPtrW(saved.handle, GWL_STYLE);
            SetWindowLongPtrW(
                saved.handle,
                GWL_STYLE,
                (style & !FRAME) | (saved.style & FRAME),
            );
            let mut placement = saved.placement;
            placement.flags |= WPF_ASYNCWINDOWPLACEMENT;
            SetWindowPlacement(saved.handle, &placement);
            SetWindowPos(
                saved.handle,
                null_mut(),
                0,
                0,
                0,
                0,
                SWP_NOMOVE
                    | SWP_NOSIZE
                    | SWP_NOZORDER
                    | SWP_NOACTIVATE
                    | SWP_FRAMECHANGED
                    | SWP_ASYNCWINDOWPOS,
            );
        }
    }

    fn nudge(handle: HWND, direction: isize) -> Option<RECT> {
        let monitor = monitor_rect(handle)?;
        let mut current = RECT::default();
        if unsafe { GetWindowRect(handle, &mut current) } == 0 {
            return None;
        }
        let coarse = ((monitor.bottom - monitor.top) / 36).max(1);
        let distance = if direction.abs() == 2 { coarse } else { 1 } * direction.signum() as i32;
        let top = (current.top + distance).clamp(
            monitor.top,
            (monitor.bottom - (current.bottom - current.top)).max(monitor.top),
        );
        let moved = unsafe {
            SetWindowPos(
                handle,
                null_mut(),
                current.left,
                top,
                0,
                0,
                SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS,
            )
        };
        (moved != 0).then_some(RECT {
            left: current.left,
            right: current.right,
            top,
            bottom: top + (current.bottom - current.top),
        })
    }

    #[cfg(test)]
    #[test]
    fn widescreen_uses_monitor_origin_and_script_ratio() {
        let monitor = RECT {
            left: -2560,
            top: 200,
            right: 0,
            bottom: 1640,
        };
        let result = wide_rect(monitor, Layout::Centre);
        assert_eq!(
            (result.left, result.top, result.right, result.bottom),
            (-2560, 320, 0, 1386)
        );
        let top = wide_rect(monitor, Layout::Top);
        assert_eq!((top.top, top.bottom), (200, 1266));
        assert_eq!(Layout::from(1), Layout::Top);
        assert_eq!(Layout::from(0), Layout::Centre);
    }

    #[cfg(test)]
    #[test]
    fn widens_and_restores_a_poe_class_window() {
        let name: Vec<_> = "POEWindowClass".encode_utf16().chain([0]).collect();
        let original = RECT {
            left: 80,
            top: 100,
            right: 880,
            bottom: 700,
        };
        unsafe {
            let instance = GetModuleHandleW(null_mut());
            let class = WNDCLASSW {
                lpfnWndProc: Some(DefWindowProcW),
                hInstance: instance,
                lpszClassName: name.as_ptr(),
                ..Default::default()
            };
            assert_ne!(RegisterClassW(&class), 0);
            let window = CreateWindowExW(
                0,
                name.as_ptr(),
                name.as_ptr(),
                WS_OVERLAPPEDWINDOW,
                original.left,
                original.top,
                800,
                600,
                null_mut(),
                null_mut(),
                instance,
                null_mut(),
            );
            assert!(!window.is_null());
            for (title, supported) in [("Path of Exile", false), ("Path of Exile 2", true)] {
                let title: Vec<_> = title.encode_utf16().chain([0]).collect();
                assert_ne!(SetWindowTextW(window, title.as_ptr()), 0);
                assert_eq!(poe2_window(window), supported);
            }
            let saved = widen(window, Layout::Centre).expect("widescreen");
            let mut changed = RECT::default();
            assert_ne!(GetWindowRect(window, &mut changed), 0);
            let expected = wide_rect(monitor_rect(window).unwrap(), Layout::Centre);
            assert_eq!(rect_values(changed), rect_values(expected));
            assert_eq!(GetWindowLongPtrW(window, GWL_STYLE) & FRAME, 0);
            restore(saved);
            assert_ne!(GetWindowRect(window, &mut changed), 0);
            assert_eq!(rect_values(changed), rect_values(original));
            assert_eq!(
                GetWindowLongPtrW(window, GWL_STYLE) & FRAME,
                saved.style & FRAME
            );
            DestroyWindow(window);
            UnregisterClassW(name.as_ptr(), instance);
        }
    }

    #[cfg(test)]
    fn rect_values(rect: RECT) -> (i32, i32, i32, i32) {
        (rect.left, rect.top, rect.right, rect.bottom)
    }
}

#[cfg(windows)]
pub use windows_mode::{mouse_buttons_changed, Widescreen};
