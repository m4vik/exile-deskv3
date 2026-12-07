#[cfg(windows)]
mod windows {
    use serde::{Deserialize, Serialize};
    use std::{
        fs::{self, File},
        io,
        net::{SocketAddr, TcpStream},
        os::windows::{
            io::{AsRawHandle, FromRawHandle, OwnedHandle},
            process::CommandExt,
        },
        path::{Path, PathBuf},
        process::{Child, Command, Stdio},
        sync::Mutex,
        time::Duration,
    };
    use windows_sys::Win32::{
        Foundation::{FILETIME, HANDLE, WAIT_OBJECT_0},
        System::Threading::{
            GetProcessTimes, OpenProcess, TerminateProcess, WaitForSingleObject,
            BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW,
            PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
        },
    };

    #[derive(Serialize, Deserialize)]
    struct Receipt {
        pid: u32,
        started: u64,
        /// Build id of the server code that was started (see `runtime_build`). Older receipts have none.
        #[serde(default)]
        build: String,
    }

    /// Build id written by Build-Installer.ps1 into `market-runtime`. Every installer build gets a new one.
    /// Empty when the file is missing (development runs), which matches any receipt without a build id.
    fn runtime_build(runtime: &Path) -> String {
        fs::read_to_string(runtime.join("build-id.txt"))
            .map(|id| id.trim().to_owned())
            .unwrap_or_default()
    }

    enum Process {
        Child(Child),
        Existing(OwnedHandle),
    }

    impl Process {
        fn stop(&mut self) -> io::Result<()> {
            match self {
                Self::Child(child) => {
                    if child.try_wait()?.is_none() {
                        child.kill()?;
                        child.wait()?;
                    }
                }
                Self::Existing(process) => {
                    let handle = process.as_raw_handle();
                    if unsafe { WaitForSingleObject(handle, 0) } != WAIT_OBJECT_0 {
                        if unsafe { TerminateProcess(handle, 0) } == 0 {
                            return Err(io::Error::last_os_error());
                        }
                        if unsafe { WaitForSingleObject(handle, 5000) } != WAIT_OBJECT_0 {
                            return Err(io::Error::new(
                                io::ErrorKind::TimedOut,
                                "The server is still shutting down.",
                            ));
                        }
                    }
                }
            }
            Ok(())
        }
    }

    impl Process {
        fn alive(&mut self) -> bool {
            match self {
                Self::Child(child) => matches!(child.try_wait(), Ok(None)),
                Self::Existing(process) => {
                    let state = unsafe { WaitForSingleObject(process.as_raw_handle(), 0) };
                    state != WAIT_OBJECT_0
                }
            }
        }
    }

    pub struct LocalMarket {
        process: Mutex<Option<Process>>,
        resource_dir: PathBuf,
        data_dir: PathBuf,
        host: String,
    }

    impl LocalMarket {
        /// With `enabled == false` nothing is spawned, and a server left running in the background
        /// by an earlier session is stopped, so a disabled market costs no CPU or network.
        pub fn start(resource_dir: &Path, data_dir: &Path, host: &str, enabled: bool) -> Self {
            let market = Self {
                process: Mutex::new(None),
                resource_dir: resource_dir.to_path_buf(),
                data_dir: data_dir.to_path_buf(),
                host: host.to_owned(),
            };
            if enabled {
                let _ = market.ensure_running();
            } else {
                let build = runtime_build(&resource_dir.join("market-runtime"));
                if let Some(mut leftover) = reconnect(&data_dir.join("market-process.json"), &build) {
                    let _ = leftover.stop();
                }
            }
            market
        }

        pub fn ensure_running(&self) -> Result<(), String> {
            let mut process = self.process.lock().map_err(|error| error.to_string())?;
            if process.as_mut().is_some_and(Process::alive) {
                return Ok(());
            }
            *process = launch(&self.resource_dir, &self.data_dir, &self.host).map_err(|error| {
                eprintln!("Local market setup failed: {error}");
                format!("Could not start the market server: {error}")
            })?;
            Ok(())
        }

        /// True while the app owns a live market process (false if another server holds the port).
        pub fn running(&self) -> bool {
            self.process.lock().map(|mut process| process.as_mut().is_some_and(Process::alive)).unwrap_or(false)
        }

        pub fn stop(&self) -> Result<(), String> {
            let mut process = self.process.lock().map_err(|error| error.to_string())?;
            if let Some(active) = process.as_mut() {
                active.stop().map_err(|error| error.to_string())?;
            }
            process.take();
            let _ = fs::remove_file(self.data_dir.join("market-process.json"));
            Ok(())
        }
    }

    fn started(handle: HANDLE) -> io::Result<u64> {
        let [mut start, mut end, mut kernel, mut user] = [FILETIME::default(); 4];
        if unsafe { GetProcessTimes(handle, &mut start, &mut end, &mut kernel, &mut user) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok((u64::from(start.dwHighDateTime) << 32) | u64::from(start.dwLowDateTime))
    }

    /// Reattaches to the server from an earlier session. A server left running by an earlier install
    /// (the user chose "Keep server running") is stopped instead when its build id differs, so the
    /// market never answers with old code after an update.
    fn reconnect(receipt_path: &Path, build: &str) -> Option<Process> {
        let receipt: Receipt = serde_json::from_slice(&fs::read(receipt_path).ok()?).ok()?;
        let handle = unsafe {
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE | PROCESS_TERMINATE,
                0,
                receipt.pid,
            )
        };
        if handle.is_null() {
            return None;
        }
        let process = unsafe { OwnedHandle::from_raw_handle(handle) };
        let same_process = started(handle).ok() == Some(receipt.started)
            && unsafe { WaitForSingleObject(handle, 0) } != WAIT_OBJECT_0;
        if !same_process {
            return None;
        }
        if receipt.build != build {
            let mut outdated = Process::Existing(process);
            if let Err(error) = outdated.stop() {
                eprintln!("Could not stop the outdated market server: {error}");
            }
            let _ = fs::remove_file(receipt_path);
            return None;
        }
        Some(Process::Existing(process))
    }

    fn launch(resource_dir: &Path, data_dir: &Path, host: &str) -> io::Result<Option<Process>> {
        let receipt_path = data_dir.join("market-process.json");
        let runtime = resource_dir.join("market-runtime");
        let build = runtime_build(&runtime);
        if let Some(existing) = reconnect(&receipt_path, &build) {
            return Ok(Some(existing));
        }
        let Ok(url) = tauri::Url::parse(host) else {
            return Ok(None);
        };
        if url.scheme() != "http" || !matches!(url.host_str(), Some("127.0.0.1" | "localhost")) {
            return Ok(None);
        }
        let Some(port) = url.port() else {
            return Ok(None);
        };
        let node = runtime.join("node.exe");
        if !node.is_file() || !runtime.join("server/main.ts").is_file() {
            return Ok(None);
        }
        let address = SocketAddr::from(([127, 0, 0, 1], port));
        if TcpStream::connect_timeout(&address, Duration::from_millis(100)).is_ok() {
            return Ok(None);
        }
        let log = File::create(data_dir.join("market.log"))?;
        let child = Command::new(node)
            .arg("server/main.ts")
            .current_dir(runtime)
            .env("HOST", "127.0.0.1")
            .env("PORT", port.to_string())
            .env("DATA_DIR", data_dir.join("market-data"))
            .env_remove("MARKET_TOKEN")
            .env_remove("NODE_OPTIONS")
            .stdin(Stdio::null())
            .stdout(log.try_clone()?)
            .stderr(log)
            // Below-normal priority: the game always wins the CPU over sync/ingest work.
            .creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS)
            .spawn()?;
        let receipt_result = started(child.as_raw_handle()).and_then(|started| {
            fs::write(
                receipt_path,
                serde_json::to_vec(&Receipt {
                    pid: child.id(),
                    started,
                    build: build.clone(),
                })?,
            )
        });
        let mut process = Process::Child(child);
        if let Err(error) = receipt_result {
            process.stop()?;
            return Err(error);
        }
        Ok(Some(process))
    }

    #[test]
    fn reopens_a_detached_process_and_checks_its_creation_time() {
        let system = std::env::var_os("SystemRoot").unwrap();
        let child = Command::new(Path::new(&system).join("System32/ping.exe"))
            .args(["-t", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        let mut receipt = Receipt {
            pid: child.id(),
            started: started(child.as_raw_handle()).unwrap(),
            build: "build-a".into(),
        };
        let path = std::env::temp_dir().join(format!("exile-market-test-{}.json", receipt.pid));
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        drop(child);
        let mut owned = reconnect(&path, "build-a").expect("detached process is still alive");
        receipt.started -= 1;
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        let stale_rejected = reconnect(&path, "build-a").is_none();
        owned.stop().unwrap();
        fs::remove_file(path).unwrap();
        assert!(stale_rejected);
    }

    #[test]
    fn a_server_from_another_build_is_stopped_and_not_reused() {
        let system = std::env::var_os("SystemRoot").unwrap();
        let child = Command::new(Path::new(&system).join("System32/ping.exe"))
            .args(["-t", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        let receipt = Receipt {
            pid: child.id(),
            started: started(child.as_raw_handle()).unwrap(),
            build: "old-install".into(),
        };
        let path = std::env::temp_dir().join(format!("exile-market-build-{}.json", receipt.pid));
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        drop(child);
        assert!(reconnect(&path, "new-install").is_none());
        assert!(!path.exists(), "receipt of the replaced server is removed");
    }
}

#[cfg(windows)]
pub use windows::LocalMarket;

#[cfg(not(windows))]
pub struct LocalMarket;

#[cfg(not(windows))]
impl LocalMarket {
    pub fn start(_: &std::path::Path, _: &std::path::Path, _: &str, _: bool) -> Self {
        Self
    }
    pub fn ensure_running(&self) -> Result<(), String> {
        Ok(())
    }
    pub fn running(&self) -> bool {
        false
    }
    pub fn stop(&self) -> Result<(), String> {
        Ok(())
    }
}
