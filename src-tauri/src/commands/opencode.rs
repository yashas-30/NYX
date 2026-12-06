// ─────────────────────────────────────────────────────────────────────────────
// NYX — OpenCode CLI Bridge & Execution Commands
// Handles binary resolution, PTY interactive sessions, and automatic
// synchronization of the 1,700+ .agents/skills catalog for local & distributed builds.
// ─────────────────────────────────────────────────────────────────────────────

use crate::commands::pty::{pty_spawn, PtyState};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCodeStatus {
    pub installed: bool,
    pub version: Option<String>,
    pub binary_path: Option<String>,
    pub skills_count: usize,
    pub skills_connected: bool,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCodeSkillsStatus {
    pub skills_dir: String,
    pub skills_count: usize,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCodeUpdateCheck {
    pub current_version: Option<String>,
    pub latest_version: String,
    pub update_available: bool,
    pub binary_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCodeUpdateProgress {
    pub stage: String,
    pub message: String,
    pub percent: Option<u8>,
    pub version: Option<String>,
}

/// Parses semantic version string (e.g. "1.18.30", "v1.18.27", "1.18.30-beta") into (major, minor, patch)
pub fn parse_semver(v: &str) -> Option<(u64, u64, u64)> {
    let cleaned = v.trim().trim_start_matches('v');
    let parts: Vec<&str> = cleaned.split('.').collect();
    if parts.len() >= 3 {
        let major = parts[0].parse::<u64>().ok()?;
        let minor = parts[1].parse::<u64>().ok()?;
        let patch_str = parts[2].split(|c: char| !c.is_ascii_digit()).next().unwrap_or("0");
        let patch = patch_str.parse::<u64>().ok()?;
        Some((major, minor, patch))
    } else {
        None
    }
}

/// Checks if candidate version is strictly newer than current version
pub fn is_newer_version(candidate: &str, current: &str) -> bool {
    match (parse_semver(candidate), parse_semver(current)) {
        (Some(c), Some(cur)) => c > cur,
        _ => candidate.trim() != current.trim(),
    }
}

/// Extracts version tuple from a candidate binary path
pub fn get_candidate_version(path: &Path) -> Option<(u64, u64, u64)> {
    if let Some(parent) = path.parent() {
        // Check version.json in binary directory
        let v1 = parent.join("version.json");
        if v1.exists() {
            if let Ok(c) = std::fs::read_to_string(&v1) {
                if let Ok(j) = serde_json::from_str::<serde_json::Value>(&c) {
                    if let Some(v) = j.get("version").and_then(|v| v.as_str()) {
                        if let Some(parsed) = parse_semver(v) {
                            return Some(parsed);
                        }
                    }
                }
            }
        }
        // Check grandparent directory (e.g. opencode/bin/opencode.exe -> opencode/version.json)
        if let Some(grandparent) = parent.parent() {
            let v2 = grandparent.join("version.json");
            if v2.exists() {
                if let Ok(c) = std::fs::read_to_string(&v2) {
                    if let Ok(j) = serde_json::from_str::<serde_json::Value>(&c) {
                        if let Some(v) = j.get("version").and_then(|v| v.as_str()) {
                            if let Some(parsed) = parse_semver(v) {
                                return Some(parsed);
                            }
                        }
                    }
                }
            }
            // Check node_modules/opencode-ai/package.json
            let pkg = grandparent.join("package.json");
            if pkg.exists() {
                if let Ok(c) = std::fs::read_to_string(&pkg) {
                    if let Ok(j) = serde_json::from_str::<serde_json::Value>(&c) {
                        if let Some(v) = j.get("version").and_then(|v| v.as_str()) {
                            if let Some(parsed) = parse_semver(v) {
                                return Some(parsed);
                            }
                        }
                    }
                }
            }
        }
    }

    // Fallback: spawn with --version
    let mut cmd = Command::new(path);
    cmd.arg("--version");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            let last_line = text.lines().last().unwrap_or("").trim();
            if let Some(parsed) = parse_semver(last_line) {
                return Some(parsed);
            }
        }
    }

    None
}

/// Resolves the OpenCode binary path, prioritizing updated binaries and higher semantic versions
pub fn resolve_opencode_binary(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    // 1. App data directory (where native updates are installed)
    if let Ok(app_dir) = app.path().app_data_dir() {
        #[cfg(windows)]
        {
            candidates.push(app_dir.join("opencode/bin/opencode.exe"));
            candidates.push(app_dir.join("opencode/opencode.exe"));
            candidates.push(app_dir.join("opencode/node_modules/opencode-ai/bin/opencode.exe"));
        }
        #[cfg(not(windows))]
        {
            candidates.push(app_dir.join("opencode/bin/opencode"));
            candidates.push(app_dir.join("opencode/opencode"));
            candidates.push(app_dir.join("opencode/node_modules/opencode-ai/bin/opencode"));
        }
    }

    // 2. Compile-time manifest dir (guaranteed in dev mode)
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    #[cfg(windows)]
    {
        candidates.push(manifest_dir.join("opencode/node_modules/opencode-ai/bin/opencode.exe"));
        candidates.push(manifest_dir.join("opencode/bin/opencode.exe"));
        candidates.push(manifest_dir.join("opencode/node_modules/.bin/opencode.cmd"));
        candidates.push(manifest_dir.join("opencode/node_modules/.bin/opencode"));
    }
    #[cfg(not(windows))]
    {
        candidates.push(manifest_dir.join("opencode/node_modules/opencode-ai/bin/opencode"));
        candidates.push(manifest_dir.join("opencode/bin/opencode"));
        candidates.push(manifest_dir.join("opencode/node_modules/.bin/opencode"));
    }

    // 3. Bundled resources (distributed / installed release mode)
    if let Ok(res_dir) = app.path().resource_dir() {
        #[cfg(windows)]
        {
            candidates.push(res_dir.join("opencode/node_modules/opencode-ai/bin/opencode.exe"));
            candidates.push(res_dir.join("opencode/bin/opencode.exe"));
            candidates.push(res_dir.join("opencode/opencode.exe"));
            candidates.push(res_dir.join("opencode/node_modules/.bin/opencode.cmd"));
        }
        #[cfg(not(windows))]
        {
            candidates.push(res_dir.join("opencode/node_modules/opencode-ai/bin/opencode"));
            candidates.push(res_dir.join("opencode/bin/opencode"));
            candidates.push(res_dir.join("opencode/opencode"));
            candidates.push(res_dir.join("opencode/node_modules/.bin/opencode"));
        }
    }

    // 4. Check upwards from current exe location
    if let Ok(exe_path) = std::env::current_exe() {
        let mut curr = exe_path.parent();
        while let Some(parent) = curr {
            #[cfg(windows)]
            {
                candidates.push(parent.join("src-tauri/opencode/node_modules/opencode-ai/bin/opencode.exe"));
                candidates.push(parent.join("opencode/node_modules/opencode-ai/bin/opencode.exe"));
                candidates.push(parent.join("opencode/bin/opencode.exe"));
                candidates.push(parent.join("opencode/opencode.exe"));
                candidates.push(parent.join("src-tauri/opencode/node_modules/.bin/opencode.cmd"));
            }
            #[cfg(not(windows))]
            {
                candidates.push(parent.join("src-tauri/opencode/node_modules/opencode-ai/bin/opencode"));
                candidates.push(parent.join("opencode/node_modules/opencode-ai/bin/opencode"));
                candidates.push(parent.join("opencode/bin/opencode"));
                candidates.push(parent.join("opencode/opencode"));
                candidates.push(parent.join("src-tauri/opencode/node_modules/.bin/opencode"));
            }
            curr = parent.parent();
        }
    }

    // 5. Check upwards from current working directory
    if let Ok(cwd) = std::env::current_dir() {
        let mut curr = Some(cwd.as_path());
        while let Some(parent) = curr {
            #[cfg(windows)]
            {
                candidates.push(parent.join("src-tauri/opencode/node_modules/opencode-ai/bin/opencode.exe"));
                candidates.push(parent.join("opencode/node_modules/opencode-ai/bin/opencode.exe"));
                candidates.push(parent.join("opencode/bin/opencode.exe"));
                candidates.push(parent.join("opencode/opencode.exe"));
                candidates.push(parent.join("src-tauri/opencode/node_modules/.bin/opencode.cmd"));
            }
            #[cfg(not(windows))]
            {
                candidates.push(parent.join("src-tauri/opencode/node_modules/opencode-ai/bin/opencode"));
                candidates.push(parent.join("opencode/node_modules/opencode-ai/bin/opencode"));
                candidates.push(parent.join("opencode/bin/opencode"));
                candidates.push(parent.join("opencode/opencode"));
                candidates.push(parent.join("src-tauri/opencode/node_modules/.bin/opencode"));
            }
            curr = parent.parent();
        }
    }

    // 6. Fallback: Check if `opencode` is in system PATH
    #[cfg(windows)]
    let which_cmd = "where";
    #[cfg(not(windows))]
    let which_cmd = "which";

    if let Ok(output) = Command::new(which_cmd).arg("opencode").output() {
        if output.status.success() {
            let path_str = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !path_str.is_empty() {
                let first_line = path_str.lines().next().unwrap_or("").trim();
                if !first_line.is_empty() {
                    candidates.push(PathBuf::from(first_line));
                }
            }
        }
    }

    let existing: Vec<PathBuf> = candidates.into_iter().filter(|c| c.exists()).collect();
    if existing.is_empty() {
        return None;
    }

    // Pick highest version; preserve ordering priority if versions are equal
    let mut best: Option<(PathBuf, (u64, u64, u64))> = None;
    for cand in existing {
        let v = get_candidate_version(&cand).unwrap_or((0, 0, 0));
        match &best {
            None => best = Some((cand, v)),
            Some((_, best_v)) => {
                if v > *best_v {
                    best = Some((cand, v));
                }
            }
        }
    }

    best.map(|(p, _)| p)
}

/// Resolves the absolute path to the skills repository/bundle.
/// Works both in development mode and inside distributed release builds.
pub fn resolve_skills_directory(app: &AppHandle) -> Option<PathBuf> {
    // 1. Dev workspace: compile-time manifest dir parent -> .agents/skills
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(parent) = manifest_dir.parent() {
        let dev_skills = parent.join(".agents").join("skills");
        if dev_skills.exists() {
            return Some(dev_skills);
        }
    }

    // 2. Bundled production resources: app.path().resource_dir()
    if let Ok(res_dir) = app.path().resource_dir() {
        let bundled_skills = res_dir.join("skills");
        if bundled_skills.exists() {
            return Some(bundled_skills);
        }
        let bundled_agents_skills = res_dir.join(".agents").join("skills");
        if bundled_agents_skills.exists() {
            return Some(bundled_agents_skills);
        }
    }

    // 3. Relative to the current executable (portable installation)
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(parent) = exe_path.parent() {
            let exe_skills = parent.join("skills");
            if exe_skills.exists() {
                return Some(exe_skills);
            }
            let exe_res_skills = parent.join("resources").join("skills");
            if exe_res_skills.exists() {
                return Some(exe_res_skills);
            }
            let exe_agents = parent.join(".agents").join("skills");
            if exe_agents.exists() {
                return Some(exe_agents);
            }
        }
    }

    // 4. App data directory fallback
    if let Ok(app_dir) = app.path().app_data_dir() {
        let app_skills = app_dir.join("skills");
        if app_skills.exists() {
            return Some(app_skills);
        }
        let app_agents = app_dir.join(".agents").join("skills");
        if app_agents.exists() {
            return Some(app_agents);
        }
    }

    None
}

/// Counts the total number of valid skills (directories containing SKILL.md) in a path
pub fn count_skills_in_dir(dir: &Path) -> usize {
    if !dir.exists() || !dir.is_dir() {
        return 0;
    }
    let mut count = 0;
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && path.join("SKILL.md").exists() {
                count += 1;
            }
        }
    }
    count
}

static SKILLS_INITIALIZED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static CACHED_SKILLS_COUNT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

/// Connects all skills to OpenCode CLI by:
/// 1. Registering the skills path into `~/.config/opencode/opencode.json` with wildcard permissions.
/// 2. Creating directory junctions into `~/.config/opencode/skills/nyx-skills` and `~/.agents/skills`.
/// 3. If a custom workspace is opened, linking `<workspace>/.agents/skills` to the central skills catalog.
pub fn ensure_opencode_skills_connected(app: &AppHandle, workspace_dir: &str) -> Result<PathBuf, String> {
    let skills_path = match resolve_skills_directory(app) {
        Some(p) => p,
        None => return Ok(PathBuf::new()),
    };

    // Return in microseconds if already initialized and provisioned
    if SKILLS_INITIALIZED.load(std::sync::atomic::Ordering::Acquire) {
        return Ok(skills_path);
    }

    let canonical_skills = skills_path.canonicalize().unwrap_or_else(|_| skills_path.clone());
    let raw_str = canonical_skills.to_string_lossy().to_string();
    let canonical_str = raw_str.strip_prefix(r"\\?\").unwrap_or(&raw_str).to_string();

    // 1. Update OpenCode global configuration (~/.config/opencode/opencode.json)
    if let Some(home_dir) = dirs::home_dir() {
        let config_dir = home_dir.join(".config").join("opencode");
        let _ = std::fs::create_dir_all(&config_dir);

        let config_file = config_dir.join("opencode.json");
        let mut config_val: serde_json::Value = if config_file.exists() {
            std::fs::read_to_string(&config_file)
                .ok()
                .and_then(|content| serde_json::from_str(&content).ok())
                .unwrap_or_else(|| serde_json::json!({}))
        } else {
            serde_json::json!({
                "$schema": "https://opencode.ai/config.json"
            })
        };

        // Ensure "skills" array contains canonical_str
        let mut skills_list = config_val
            .get("skills")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let path_json = serde_json::Value::String(canonical_str.clone());
        if !skills_list.contains(&path_json) {
            skills_list.push(path_json);
        }
        config_val["skills"] = serde_json::Value::Array(skills_list);

        // Ensure "permission": { "skill": { "*": "allow" } }
        if config_val.get("permission").is_none() {
            config_val["permission"] = serde_json::json!({});
        }
        config_val["permission"]["skill"] = serde_json::json!({ "*": "allow" });

        if let Ok(serialized) = serde_json::to_string_pretty(&config_val) {
            let _ = std::fs::write(&config_file, serialized);
        }

        // Also update opencode.jsonc if it exists
        let jsonc_file = config_dir.join("opencode.jsonc");
        if jsonc_file.exists() {
            let _ = std::fs::copy(&config_file, &jsonc_file);
        }

        // 2. Create directory junction to ~/.config/opencode/skills/nyx-skills
        let target_opencode_skills = config_dir.join("skills");
        let _ = std::fs::create_dir_all(&target_opencode_skills);
        let junction_target = target_opencode_skills.join("nyx-skills");
        if !junction_target.exists() {
            #[cfg(windows)]
            let _ = std::process::Command::new("cmd")
                .args(&["/c", "mklink", "/J", &junction_target.to_string_lossy(), &canonical_str])
                .output();
        }

        // 3. Also ensure ~/.agents/skills exists or points to our skills catalog
        let user_agents_dir = home_dir.join(".agents");
        let _ = std::fs::create_dir_all(&user_agents_dir);
        let user_agents_skills = user_agents_dir.join("skills");
        if !user_agents_skills.exists() {
            #[cfg(windows)]
            let _ = std::process::Command::new("cmd")
                .args(&["/c", "mklink", "/J", &user_agents_skills.to_string_lossy(), &canonical_str])
                .output();
        }
    }

    // 4. If workspace_dir is provided and does not yet have .agents/skills, link it
    let ws_path = PathBuf::from(workspace_dir);
    if ws_path.exists() && ws_path != canonical_skills {
        let ws_agents = ws_path.join(".agents");
        let ws_skills = ws_agents.join("skills");
        if !ws_skills.exists() {
            let _ = std::fs::create_dir_all(&ws_agents);
            #[cfg(windows)]
            let _ = std::process::Command::new("cmd")
                .args(&["/c", "mklink", "/J", &ws_skills.to_string_lossy(), &canonical_str])
                .output();
        }
    }

    SKILLS_INITIALIZED.store(true, std::sync::atomic::Ordering::Release);
    tracing::info!("[OpenCode] Skills successfully connected from: {}", canonical_str);
    Ok(canonical_skills)
}

/// Synchronizes skills and returns the active skills status
#[tauri::command]
pub async fn opencode_sync_skills(
    app: AppHandle,
    workspace: Option<String>,
) -> Result<OpenCodeSkillsStatus, String> {
    let ws = workspace.unwrap_or_else(get_default_workspace);
    let skills_dir = ensure_opencode_skills_connected(&app, &ws)?;
    let count = {
        let cached = CACHED_SKILLS_COUNT.load(std::sync::atomic::Ordering::Relaxed);
        if cached > 0 {
            cached
        } else {
            let cnt = count_skills_in_dir(&skills_dir);
            CACHED_SKILLS_COUNT.store(cnt, std::sync::atomic::Ordering::Relaxed);
            cnt
        }
    };

    Ok(OpenCodeSkillsStatus {
        skills_dir: skills_dir.to_string_lossy().to_string(),
        skills_count: count,
        connected: true,
    })
}

fn get_platform_package_name() -> Result<String, String> {
    let os = std::env::consts::OS;
    let arch = std::env::consts::ARCH;

    let pkg_arch = match arch {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        other => return Err(format!("Unsupported CPU architecture: {}", other)),
    };

    let pkg_os = match os {
        "windows" => "windows",
        "macos" => "darwin",
        "linux" => "linux",
        other => return Err(format!("Unsupported operating system: {}", other)),
    };

    Ok(format!("opencode-{}-{}", pkg_os, pkg_arch))
}

/// Returns the status, verified version, and connected skills of OpenCode CLI
#[tauri::command]
pub async fn opencode_check_status(app: AppHandle) -> Result<OpenCodeStatus, String> {
    let binary_path = resolve_opencode_binary(&app);
    let skills_dir = resolve_skills_directory(&app);
    let skills_count = {
        let cached = CACHED_SKILLS_COUNT.load(std::sync::atomic::Ordering::Relaxed);
        if cached > 0 {
            cached
        } else if let Some(ref dir) = skills_dir {
            let cnt = count_skills_in_dir(dir);
            CACHED_SKILLS_COUNT.store(cnt, std::sync::atomic::Ordering::Relaxed);
            cnt
        } else {
            0
        }
    };
    let skills_connected = skills_dir.is_some();

    if let Some(ref path) = binary_path {
        let detected_version = if let Some(ver) = get_candidate_version(path) {
            Some(format!("{}.{}.{}", ver.0, ver.1, ver.2))
        } else {
            let mut cmd = Command::new(path);
            cmd.arg("--version");
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x08000000);
            }
            match cmd.output() {
                Ok(output) => {
                    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
                    let clean = stdout.lines().last().unwrap_or(&stdout).trim().to_string();
                    Some(clean)
                }
                Err(_) => None,
            }
        };

        Ok(OpenCodeStatus {
            installed: true,
            version: detected_version,
            binary_path: Some(path.to_string_lossy().to_string()),
            skills_count,
            skills_connected,
            latest_version: None,
            update_available: false,
            error: None,
        })
    } else {
        Ok(OpenCodeStatus {
            installed: false,
            version: None,
            binary_path: None,
            skills_count,
            skills_connected,
            latest_version: None,
            update_available: false,
            error: Some("OpenCode binary not found".to_string()),
        })
    }
}

/// Checks npm registry for the latest available build of OpenCode and compares with installed version
#[tauri::command]
pub async fn opencode_check_update(app: AppHandle) -> Result<OpenCodeUpdateCheck, String> {
    let current_status = opencode_check_status(app).await?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .user_agent("nyx-opencode-client/0.5")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;

    let res = client
        .get("https://registry.npmjs.org/opencode-ai/latest")
        .send()
        .await
        .map_err(|e| format!("Network request to npm registry failed: {}", e))?;

    if !res.status().is_success() {
        return Err(format!("Registry returned HTTP status {}", res.status()));
    }

    let val: serde_json::Value = res
        .json()
        .await
        .map_err(|e| format!("Failed to parse registry metadata: {}", e))?;

    let latest_version = val
        .get("version")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Registry payload missing 'version' property".to_string())?
        .to_string();

    let update_available = match &current_status.version {
        Some(cur) => is_newer_version(&latest_version, cur),
        None => true,
    };

    Ok(OpenCodeUpdateCheck {
        current_version: current_status.version,
        latest_version,
        update_available,
        binary_path: current_status.binary_path,
    })
}

/// Downloads and installs the latest OpenCode binary using streaming pure-Rust extraction
#[tauri::command]
pub async fn opencode_perform_update(app: AppHandle) -> Result<OpenCodeStatus, String> {
    use flate2::read::GzDecoder;
    use tar::Archive;
    use tauri::Emitter;

    let emit_progress = |stage: &str, message: &str, percent: Option<u8>, ver: Option<&str>| {
        let _ = app.emit(
            "opencode-update-progress",
            OpenCodeUpdateProgress {
                stage: stage.to_string(),
                message: message.to_string(),
                percent,
                version: ver.map(|s| s.to_string()),
            },
        );
    };

    emit_progress("checking", "Resolving latest build from registry...", Some(10), None);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .user_agent("nyx-opencode-client/0.5")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;

    let reg_res = client
        .get("https://registry.npmjs.org/opencode-ai/latest")
        .send()
        .await
        .map_err(|e| format!("Failed to fetch release metadata: {}", e))?;

    let reg_json: serde_json::Value = reg_res
        .json()
        .await
        .map_err(|e| format!("Failed to read registry response: {}", e))?;

    let latest_version = reg_json
        .get("version")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Could not determine latest OpenCode version".to_string())?
        .to_string();

    emit_progress(
        "downloading",
        &format!("Downloading OpenCode v{} release...", latest_version),
        Some(30),
        Some(&latest_version),
    );

    let platform_pkg = get_platform_package_name()?;
    let tarball_url = format!(
        "https://registry.npmjs.org/{}/-/{}-{}.tgz",
        platform_pkg, platform_pkg, latest_version
    );

    tracing::info!("[OpenCode Update] Downloading binary from {}", tarball_url);

    let dl_res = client
        .get(&tarball_url)
        .send()
        .await
        .map_err(|e| format!("Failed to download tarball from {}: {}", tarball_url, e))?;

    if !dl_res.status().is_success() {
        return Err(format!("Download failed with status {}", dl_res.status()));
    }

    emit_progress(
        "downloading",
        "Archive received. Decompressing binary...",
        Some(60),
        Some(&latest_version),
    );

    let bytes = dl_res
        .bytes()
        .await
        .map_err(|e| format!("Failed to read download stream: {}", e))?;

    emit_progress(
        "extracting",
        "Extracting executable binary...",
        Some(75),
        Some(&latest_version),
    );

    let gz = GzDecoder::new(bytes.as_ref());
    let mut archive = Archive::new(gz);

    let expected_bin = if cfg!(windows) { "opencode.exe" } else { "opencode" };
    let mut binary_bytes: Option<Vec<u8>> = None;

    for entry_res in archive.entries().map_err(|e| format!("Failed to read tar archive: {}", e))? {
        let mut entry = entry_res.map_err(|e| format!("Failed to read tar entry: {}", e))?;
        let entry_path = entry.path().map_err(|e| format!("Invalid tar entry path: {}", e))?;
        let entry_str = entry_path.to_string_lossy();

        if entry_str.ends_with(expected_bin) {
            use std::io::Read;
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf).map_err(|e| format!("Failed to read extracted binary: {}", e))?;
            binary_bytes = Some(buf);
            break;
        }
    }

    let bin_data = binary_bytes.ok_or_else(|| {
        format!("Tarball did not contain expected executable '{}'", expected_bin)
    })?;

    emit_progress(
        "installing",
        &format!("Installing OpenCode v{}...", latest_version),
        Some(90),
        Some(&latest_version),
    );

    // Primary target: App data directory (always writable for desktop users)
    let app_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))?;
    let target_bin_dir = app_dir.join("opencode").join("bin");
    let _ = std::fs::create_dir_all(&target_bin_dir);

    let target_exe = target_bin_dir.join(expected_bin);

    // If target exists, safely rename it on Windows to handle active process locks
    if target_exe.exists() {
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let backup = target_bin_dir.join(format!("{}.old-{}", expected_bin, timestamp));
        let _ = std::fs::rename(&target_exe, &backup);
    }

    std::fs::write(&target_exe, &bin_data)
        .map_err(|e| format!("Failed to write executable to {:?}: {}", target_exe, e))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(&target_exe)
            .map_err(|e| format!("Failed to get file permissions: {}", e))?
            .permissions();
        perms.set_mode(0o755);
        let _ = std::fs::set_permissions(&target_exe, perms);
    }

    // Write version.json metadata alongside the binary
    let version_meta = serde_json::json!({
        "version": latest_version,
        "updated_at": chrono::Utc::now().to_rfc3339(),
        "binary_path": target_exe.to_string_lossy().to_string()
    });
    let _ = std::fs::write(
        app_dir.join("opencode").join("version.json"),
        serde_json::to_string_pretty(&version_meta).unwrap_or_default(),
    );

    // Secondary target (Development Workspace): If in dev mode, also update src-tauri/opencode
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let dev_opencode_dir = manifest_dir.join("opencode");
    if dev_opencode_dir.exists() {
        let dev_bin_dir = dev_opencode_dir.join("node_modules").join("opencode-ai").join("bin");
        if dev_bin_dir.exists() {
            let dev_target = dev_bin_dir.join(expected_bin);
            if dev_target.exists() {
                let timestamp = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis();
                let backup = dev_bin_dir.join(format!("{}.old-{}", expected_bin, timestamp));
                let _ = std::fs::rename(&dev_target, &backup);
            }
            let _ = std::fs::write(&dev_target, &bin_data);
        }

        let pkg_path = dev_opencode_dir.join("package.json");
        if let Ok(content) = std::fs::read_to_string(&pkg_path) {
            if let Ok(mut pkg_json) = serde_json::from_str::<serde_json::Value>(&content) {
                if let Some(deps) = pkg_json.get_mut("dependencies").and_then(|d| d.as_object_mut()) {
                    deps.insert(
                        "opencode-ai".to_string(),
                        serde_json::Value::String(format!("^{}", latest_version)),
                    );
                    let _ = std::fs::write(&pkg_path, serde_json::to_string_pretty(&pkg_json).unwrap_or(content));
                }
            }
        }
    }

    emit_progress(
        "completed",
        &format!("OpenCode v{} installed successfully!", latest_version),
        Some(100),
        Some(&latest_version),
    );

    opencode_check_status(app).await
}

/// Spawns the authentic OpenCode CLI interactive session directly in the PTY
/// with all skills automatically provisioned and connected.
#[tauri::command]
pub async fn opencode_spawn_session(
    app: AppHandle,
    state: State<'_, PtyState>,
    session_id: String,
    cwd: Option<String>,
    args: Option<Vec<String>>,
    rows: Option<u16>,
    cols: Option<u16>,
) -> Result<String, String> {
    let resolved_binary = resolve_opencode_binary(&app).ok_or_else(|| {
        "OpenCode CLI binary not found. Please ensure it is installed in src-tauri/opencode.".to_string()
    })?;

    // Determine project workspace: if not provided, default to workspace root
    let working_dir = if let Some(dir) = cwd {
        if !dir.trim().is_empty() && std::path::Path::new(&dir).exists() {
            dir
        } else {
            get_default_workspace()
        }
    } else {
        get_default_workspace()
    };

    // Automatically connect and link skills into OpenCode before session starts
    if let Err(e) = ensure_opencode_skills_connected(&app, &working_dir) {
        tracing::warn!("[OpenCode] Skills auto-connect note: {}", e);
    }

    let extra_args = args.unwrap_or_default();
    let term_rows = rows.unwrap_or(32);
    let term_cols = cols.unwrap_or(120);

    let executable = resolved_binary.to_string_lossy().to_string();

    pty_spawn(
        app,
        state,
        session_id.clone(),
        executable,
        extra_args,
        working_dir,
        term_rows,
        term_cols,
    )
    .await?;

    Ok(session_id)
}

fn get_default_workspace() -> String {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(parent) = manifest_dir.parent() {
        if parent.exists() {
            return parent.to_string_lossy().to_string();
        }
    }
    std::env::current_dir()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|_| ".".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_semver() {
        assert_eq!(parse_semver("1.18.27"), Some((1, 18, 27)));
        assert_eq!(parse_semver("v1.18.30"), Some((1, 18, 30)));
        assert_eq!(parse_semver("  v2.0.0-beta.1 "), Some((2, 0, 0)));
        assert_eq!(parse_semver("invalid"), None);
        assert_eq!(parse_semver("1.2"), None);
    }

    #[test]
    fn test_is_newer_version() {
        assert!(is_newer_version("1.18.30", "1.18.27"));
        assert!(is_newer_version("v1.19.0", "v1.18.30"));
        assert!(is_newer_version("2.0.0", "1.99.99"));
        assert!(!is_newer_version("1.18.27", "1.18.27"));
        assert!(!is_newer_version("1.18.26", "1.18.27"));
    }

    #[test]
    fn test_platform_package_name() {
        let pkg = get_platform_package_name();
        assert!(pkg.is_ok(), "Platform package name should resolve for supported OS/Arch");
        let name = pkg.unwrap();
        assert!(name.starts_with("opencode-"));
        #[cfg(all(windows, target_arch = "x86_64"))]
        assert_eq!(name, "opencode-windows-x64");
    }
}

