#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

// Force Windows to use Dedicated GPU (High Performance) for this application and WebView2
#[no_mangle]
pub static NvOptimusEnablement: u32 = 1;
#[no_mangle]
pub static AmdPowerXpressRequestHighPerformance: i32 = 1;
use std::sync::Arc;
use tauri::{
    Manager, WebviewUrl, WebviewWindowBuilder,
};

mod commands;
mod tray;
mod db;
pub mod llm;
pub mod guardrails;

use commands::*;
use crate::commands::db::{
    db_get_local_models,
    db_upsert_local_model,
    db_update_model_preset,
    db_update_model_metadata,
    db_delete_local_model,
};


/// Global application state managed by Tauri.
pub struct AppState {
    pub mcp_manager: Arc<commands::mcp::McpManager>,
    pub search_provider: Arc<tokio::sync::RwLock<String>>,
    pub search_api_key: Arc<tokio::sync::RwLock<String>>,
    pub quota_ledger: Arc<llm::LiveQuotaLedger>,
    pub model_registry: Arc<llm::DynamicModelRegistry>,
}

impl Default for AppState {
    fn default() -> Self {
        let mcp_manager = Arc::new(commands::mcp::McpManager::default());
        let quota_ledger = Arc::new(llm::LiveQuotaLedger::default());
        let model_registry = Arc::new(llm::DynamicModelRegistry::new());
        Self {
            mcp_manager,
            search_provider: Arc::new(tokio::sync::RwLock::new("duckduckgo".to_string())),
            search_api_key: Arc::new(tokio::sync::RwLock::new("".to_string())),
            quota_ledger,
            model_registry,
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]

pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info,nyx=info")),
        )
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_store::Builder::new().build())

        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage({
            let mcp_manager = std::sync::Arc::new(commands::mcp::McpManager::default());
            AppState {
                mcp_manager,
                ..AppState::default()
            }
        })
        .manage(commands::pty::PtyState::default())
        .manage(commands::fs::WatcherState::default())
        .setup(|app| {
            let app_handle = app.handle().clone();

            // Set up Llama sidecar manager (now from local_orchestrator)
            let llama_manager = std::sync::Arc::new(llm::local_orchestrator::LlamaManager::new());
            llama_manager.set_app_handle(app_handle.clone());
            app_handle.manage(llama_manager);

            let hf_state = std::sync::Arc::new(llm::local_orchestrator::HfDownloaderState::new());
            app_handle.manage(hf_state);

            let data_dir = app
                .path()
                .app_data_dir()
                .expect("Could not determine app data directory");
            std::fs::create_dir_all(&data_dir).expect("Could not create app data directory");
            
            let db_path = data_dir.join("nyx.db");

            let pool = tauri::async_runtime::block_on(db::pool::init_db_pool(db_path))
                .expect("Failed to initialize SQLite database pool");
            app.manage(pool);

            // Restore persistent API keys into environment variables from safeStorage/Keyring + encrypted vault
            commands::vault::restore_all_vault_keys_to_env();

            // Automatically configure & enrich environment PATH for terminal & system tools
            commands::system::ensure_and_apply_environment_paths();

            // Configure main window and tray safely on the main thread
            setup_app(&app_handle);

            let handle = app_handle.clone();
            tauri::async_runtime::spawn(async move {
                // Auto-check and update local binaries on app startup / restart
                let handle_startup = handle.clone();
                tauri::async_runtime::spawn(async move {
                    if let Ok(app_dir) = handle_startup.path().app_data_dir() {
                        tracing::info!("[Startup] Verifying inference engine binaries on startup...");
                        let downloader = crate::llm::local_orchestrator::Downloader::new();
                        let hw = crate::llm::local_orchestrator::HardwareSnapshot::collect().await;
                        if let Err(e) = downloader.ensure_server(&app_dir, &hw.gpu_backend, |_p, msg| {
                            tracing::info!("[Startup/Binary] {}", msg);
                        }).await {
                            tracing::warn!("[Startup/Binary] ensure_server note: {}", e);
                        }
                    }
                });
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            dialog_open_directory,
            window_minimize, window_maximize, window_close, window_show, window_hide,
            system_gpu_info, system_info, system_get_userdata, execute_command,
            app_get_version, app_open_external,
            mcp_start_server, mcp_send_request, mcp_call_tool, mcp_stop_server, mcp_list_servers,
            llm::providers::llm_stream_request,
            llm::providers::llm_oneshot_request,
            llm::local_inference::llm_local_stream_request,
            commands::document::parse_document_to_markdown,
            commands::document::parse_document_from_bytes,
            commands::document::chunk_and_embed_document,
            commands::document::chunk_and_embed_document_bytes,
            commands::system::cleanup_session_state,
            commands::system::set_search_settings,
            pty_spawn, pty_write, pty_resize, pty_close,
            opencode_check_status, opencode_spawn_session, opencode_sync_skills,
            opencode_check_update, opencode_perform_update,
            fs_watch_start, fs_watch_stop, fs_parse_and_chunk_file,
            commands::fs::fs_read_file, commands::fs::fs_write_file, commands::fs::fs_list_dir,
            commands::db::db_get_chat_conversations,
            commands::db::db_get_chat_messages,
            commands::db::db_get_all_chat_sessions,
            commands::db::db_get_shared_conversation,
            commands::db::db_get_db_sessions,
            commands::db::db_get_db_messages,
            commands::db::db_get_swarm_context,
            commands::db::db_save_chat_session,
            commands::db::db_delete_chat_session,
            commands::db::db_update_chat_session_meta,
            commands::db::db_create_folder,
            commands::db::db_delete_folder,
            commands::db::db_get_folders,
            commands::db::db_add_memory,
            commands::db::db_get_memories,
            commands::db::db_insert_experience_ledger,
            commands::db::db_get_recent_experience_ledger,
            commands::db::db_delete_memory,
            commands::db::db_clear_memories,
            commands::db::db_prune_memories,
            commands::db::db_search_memories,
            commands::db::db_upsert_entity,
            commands::db::db_get_entities,
            commands::db::db_search_chat_history,
            commands::db::db_clear_all_chat_history,
            commands::db::db_clear_all_cache,
            db_get_local_models,
            db_upsert_local_model,
            db_update_model_preset,
            db_update_model_metadata,
            db_delete_local_model,
            commands::tools::search_web_command,
            commands::tools::search_images_command,
            commands::tools::search_videos_command,
            commands::tools::fetch_image_base64,
            commands::tools::generate_search_queries_with_model,
            commands::tools::generate_intelligent_query_plan_command,
            commands::tools::fetch_image_data_url_command,
            commands::tools::check_prompt_cache_command,
            commands::tools::save_prompt_cache_command,
            commands::tools::clear_prompt_cache_command,
            commands::tools::fetch_page_html_command,
            commands::tools::fetch_page_content_command,
            commands::tools::fetch_multiple_pages_command,
            // Vault Secure Storage Commands
            commands::vault::vault_store_key,
            commands::vault::vault_get_key,
            commands::vault::vault_delete_key,
            commands::vault::vault_status,
            commands::vault::vault_list_keys,
            commands::vault::vault_validate,
            // Local model orchestration
            llm::local_orchestrator::analyze_hardware,
            llm::local_orchestrator::download_local_model,
            llm::local_orchestrator::open_external_installer_cli,
            llm::local_orchestrator::list_local_models,
            llm::local_orchestrator::start_local_server,
            llm::local_orchestrator::load_multimodal_support,
            llm::local_orchestrator::unload_multimodal_support,
            llm::local_orchestrator::estimate_hardware_usage,
            llm::local_orchestrator::stop_local_server,
            llm::local_orchestrator::check_local_server_status,

            llm::local_orchestrator::hf_set_token,
            llm::local_orchestrator::hf_download_model,
            llm::local_orchestrator::hf_pause_download,
            llm::local_orchestrator::hf_resume_download,
            llm::local_orchestrator::hf_cancel_download,
            llm::local_orchestrator::hf_uninstall_model,
            llm::local_orchestrator::hf_search_models,
            llm::local_orchestrator::hf_get_model_details,
            llm::local_orchestrator::hf_get_model_files,
            llm::local_orchestrator::hf_get_model_readme,
            llm::local_orchestrator::hf_find_companion_files,
            llm::local_orchestrator::hf_get_restored_downloads,
            llm::local_orchestrator::get_llamacpp_version,
            llm::local_orchestrator::check_and_update_binaries,
            llm::diffusers::generate_local_image,
            llm::ocr::run_local_ocr,
            // Cloud model orchestration
            llm::providers::get_models_quota,
            llm::providers::check_provider_reachable,
            llm::providers::clear_provider_cache,
            commands::system::get_hardware_specs,
            commands::system::get_system_diagnostics,
            commands::observability::get_llm_traces,
            commands::observability::get_observability_summary,
            commands::observability::prune_llm_traces,
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                #[cfg(not(debug_assertions))]
                {
                    let app_handle = window.app_handle().clone();
                    tauri::async_runtime::spawn(async move {
                        if let Some(window) = app_handle.get_webview_window("main") {
                            let _ = window.hide();
                        }
                    });
                    api.prevent_close();
                }
                #[cfg(debug_assertions)]
                {
                    let _ = window;
                    let _ = api;
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running NYX");
}

fn setup_app(handle: &tauri::AppHandle) {
    tracing::info!("🚀 NYX Tauri boot sequence starting...");

    let window = create_main_window(handle);
    tracing::info!("Main window handle resolved (visible: {:?})", window.is_visible());

    if let Err(e) = tray::create_tray(handle, &window) {
        tracing::warn!("Failed to create tray icon: {}", e);
    } else {
        tracing::info!("Tray icon initialized successfully.");
    }

    // Ensure the window is unminimized, visible, and focused in foreground on active desktop
    let _ = window.unminimize();
    if let Err(e) = window.show() {
        tracing::error!("Failed to show window: {}", e);
    } else {
        tracing::info!("Main window.show() succeeded.");
    }

    if let Err(e) = window.set_focus() {
        tracing::warn!("Failed to set focus on window: {}", e);
    } else {
        tracing::info!("Main window.set_focus() succeeded.");
    }

    // Maximize the window by default to fill the display
    let _ = window.maximize();

    // Explicitly enforce resizable state after the window is fully shown.
    let _ = window.set_resizable(true);
    let _ = window.set_maximizable(true);

    tracing::info!("✅ NYX Tauri fully initialized (window visible: {:?})", window.is_visible());
}

fn create_main_window(handle: &tauri::AppHandle) -> tauri::WebviewWindow {
    if let Some(window) = handle.get_webview_window("main") {
        return window;
    }

    let url = if cfg!(debug_assertions) {
        WebviewUrl::External("http://localhost:3000".parse().unwrap())
    } else {
        WebviewUrl::App("index.html".into())
    };

    WebviewWindowBuilder::new(handle, "main", url)
        .title("NYX - Native Local Intelligence & Cloud Orchestration Platform")
        .inner_size(1200.0, 760.0) // This is just the fallback before the monitor resize
        .min_inner_size(800.0, 560.0)
        .center()
        .resizable(true)
        .maximizable(true)
        .minimizable(true)
        .decorations(true)
        .shadow(true)
        .transparent(false)
        .visible(true)
        .build()
        .expect("Failed to create window")
}



fn main() {
    // Enforce 2MB stack size for threads to prevent excessive virtual memory reservation
    unsafe {
        std::env::set_var("RUST_MIN_STACK", "2097152");
    }

    // Run Tauri application directly on the OS main thread (required by TAO/Winit Windows EventLoop)
    run();
}



