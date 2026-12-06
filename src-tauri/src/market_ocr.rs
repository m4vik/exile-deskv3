#[tauri::command]
pub async fn read_market_screenshot(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Paste a PNG or JPEG.".into());
    };
    if bytes.is_empty() || bytes.len() > 5 * 1024 * 1024 {
        return Err("Select the Market Ratio area, up to 5 MB.".into());
    }
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || recognize(bytes))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(windows)]
fn recognize(bytes: Vec<u8>) -> Result<String, String> {
    use windows::{
        Graphics::Imaging::BitmapDecoder,
        Media::Ocr::OcrEngine,
        Storage::Streams::{DataWriter, InMemoryRandomAccessStream},
        Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    };

    struct Runtime;
    impl Drop for Runtime {
        fn drop(&mut self) {
            unsafe { RoUninitialize() };
        }
    }
    unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(|error| error.to_string())?;
    let _runtime = Runtime;
    let engine = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|_| "Windows OCR found no installed recognition language.".to_string())?;
    let recognized = || -> windows::core::Result<String> {
        let stream = InMemoryRandomAccessStream::new()?;
        let writer = DataWriter::CreateDataWriter(&stream)?;
        writer.WriteBytes(&bytes)?;
        writer.StoreAsync()?.join()?;
        writer.DetachStream()?;
        stream.Seek(0)?;
        let decoder = BitmapDecoder::CreateAsync(&stream)?.join()?;
        let maximum = OcrEngine::MaxImageDimension()?;
        if decoder.PixelWidth()? > maximum || decoder.PixelHeight()? > maximum {
            return Ok(String::new());
        }
        let bitmap = decoder.GetSoftwareBitmapAsync()?.join()?;
        let result = engine.RecognizeAsync(&bitmap)?.join()?;
        let lines = result.Lines()?;
        let mut text = Vec::new();
        for index in 0..lines.Size()? {
            text.push(lines.GetAt(index)?.Text()?.to_string());
        }
        Ok(text.join("\n"))
    };
    let text = recognized().map_err(|error| format!("Windows OCR: {error}"))?;
    if text.trim().is_empty() {
        return Err("No text recognized. Try selecting only the Market Ratio table.".into());
    }
    Ok(text)
}

#[cfg(not(windows))]
fn recognize(_: Vec<u8>) -> Result<String, String> {
    Err("Screenshot recognition is only available on Windows.".into())
}
