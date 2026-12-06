// ─────────────────────────────────────────────────────────────────────────────
// NYX — Modular LLM Providers Router & Orchestrator Hub
// ─────────────────────────────────────────────────────────────────────────────

pub mod common;
pub mod gemini;
pub mod nvidia;
pub mod openrouter;

pub use common::{QuotaResponse, ReachableResponse};
use crate::llm::types::{UnifiedRequest, StreamChunkPayload};
use tauri::{AppHandle, Emitter, Listener, Manager, ipc::Channel};

/// Routes and executes a streaming LLM request through dedicated native provider orchestrators
pub async fn execute_cloud_stream(
    req: &UnifiedRequest,
) -> Result<tokio::sync::mpsc::Receiver<Result<StreamChunkPayload, String>>, String> {
    if req.provider == "nyx-native" || req.provider == "local" {
        return Err("Local models must use the local orchestrator, not cloud provider orchestrators.".to_string());
    }

    match req.provider.as_str() {
        "gemini" | "gemma" => gemini::execute_stream(req).await,
        "nvidia-nim" | "nvidia" => nvidia::execute_stream(req).await,
        "openrouter" => openrouter::execute_stream(req).await,
        other => Err(format!(
            "Unsupported or ambiguous cloud provider '{}' for model '{}'. Each model must be routed strictly to its own configured provider: 'gemini' (Google AI Studio), 'openrouter' (OpenRouter), or 'nvidia-nim' (NVIDIA NIM).",
            other, req.model_id
        )),
    }
}

/// Validates API key and quota status via direct provider reachability ping
#[tauri::command]
pub async fn get_models_quota(provider: String, api_key: Option<String>) -> Result<QuotaResponse, String> {
    match provider.as_str() {
        "gemini" | "gemma" => gemini::check_quota(api_key).await,
        "nvidia-nim" | "nvidia" => nvidia::check_quota(api_key).await,
        "openrouter" => openrouter::check_quota(api_key).await,
        other => Ok(QuotaResponse {
            status: "ok".into(),
            valid: true,
            provider: other.into(),
            message: "Provider active".into(),
        }),
    }
}

/// Checks network reachability for the given provider
#[tauri::command]
pub async fn check_provider_reachable(provider: String, api_key: Option<String>) -> Result<ReachableResponse, String> {
    let quota = get_models_quota(provider, api_key).await?;
    Ok(ReachableResponse {
        reachable: quota.valid,
        message: quota.message,
    })
}

/// Clears provider in-memory validation cache (e.g. on key update or user request)
#[tauri::command]
pub async fn clear_provider_cache(provider: Option<String>) -> Result<bool, String> {
    common::clear_validation_cache(provider.as_deref());
    Ok(true)
}

/// Non-streaming single response execution across any active local or cloud provider
#[tauri::command]
pub async fn llm_oneshot_request(
    app: AppHandle,
    req: UnifiedRequest,
) -> Result<String, String> {
    let mut rx = crate::llm::execute_any_stream(&app, &req).await?;
    let mut full_text = String::new();
    while let Some(msg) = rx.recv().await {
        match msg {
            Ok(payload) => {
                if let Some(c) = payload.content {
                    full_text.push_str(&c);
                }
                if payload.event_type == "error" {
                    if let Some(err) = payload.error {
                        return Err(err);
                    }
                }
            }
            Err(e) => return Err(e),
        }
    }
    Ok(full_text)
}

/// IPC command for frontend streaming requests across cloud providers
#[tauri::command]
pub async fn llm_stream_request(
    app: AppHandle,
    req: UnifiedRequest,
    on_event: Channel<StreamChunkPayload>,
) -> Result<(), String> {
    let event_name = req.event_name.clone();
    let provider = req.provider.clone();
    let model = req.model_id.clone();
    let prompt_len: usize = req.system_instruction.as_ref().map(|s| s.len()).unwrap_or(0)
        + req.messages.iter().map(|m| m.content.as_str().map(|s| s.len()).unwrap_or_else(|| m.content.to_string().len())).sum::<usize>();
    let prompt_tokens = (prompt_len / 4) as i64;

    let start_time = std::time::Instant::now();
    let mut completion_chars = 0;
    let mut final_error: Option<String> = None;

    let mut rx = if req.provider == "nyx-native" || req.provider == "local" {
        return Err("llm_stream_request cannot be used for local models. Use llm_local_stream_request instead.".into());
    } else {
        execute_cloud_stream(&req).await?
    };

    // Listen for a cancel event from the frontend
    let cancel_name = format!("cancel_{}", event_name.clone().unwrap_or_default());
    let (cancel_tx, mut cancel_rx) = tokio::sync::mpsc::channel::<()>(1);
    let cancel_tx_global = cancel_tx.clone();
    let cancel_id = app.listen(cancel_name, move |_| {
        let _ = cancel_tx.try_send(());
    });
    let cancel_global_id = app.listen("cancel_chat_stream", move |_| {
        let _ = cancel_tx_global.try_send(());
    });

    loop {
        tokio::select! {
            msg = rx.recv() => {
                match msg {
                    Some(Ok(payload)) => {
                        if let Some(text) = &payload.content {
                            completion_chars += text.len();
                        }
                        if payload.event_type == "error" {
                            final_error = payload.error.clone();
                        }
                        if on_event.send(payload.clone()).is_err() {
                            if let Some(ref ev) = event_name {
                                let _ = app.emit(ev, payload);
                            }
                        }
                    }
                    Some(Err(e)) => {
                        final_error = Some(e.clone());
                        let err = StreamChunkPayload::error(e);
                        if on_event.send(err.clone()).is_err() {
                            if let Some(ref ev) = event_name {
                                let _ = app.emit(ev, err);
                            }
                        }
                    }
                    None => break,
                }
            }
            _ = cancel_rx.recv() => {
                break;
            }
        }
    }

    app.unlisten(cancel_id);
    app.unlisten(cancel_global_id);

    // Record observability trace
    let pool = app.state::<sqlx::SqlitePool>();
    crate::db::traces::record_trace(pool.inner().clone(), crate::db::traces::TraceInput {
        session_id: None,
        provider,
        model,
        prompt_tokens,
        completion_tokens: (completion_chars / 4) as i64,
        latency_ms: start_time.elapsed().as_millis() as i64,
        cached: false,
        error: final_error,
        agent_node_id: None,
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_get_models_quota_key_format_validation() {
        // Empty key for gemini
        let res_gemini_empty = get_models_quota("gemini".to_string(), Some("".to_string())).await.unwrap();
        assert_eq!(res_gemini_empty.status, "invalid");
        assert!(!res_gemini_empty.valid);
        assert!(res_gemini_empty.message.to_lowercase().contains("empty"));

        // Short key for openrouter
        let res_or_short = get_models_quota("openrouter".to_string(), Some("short".to_string())).await.unwrap();
        assert_eq!(res_or_short.status, "invalid");
        assert!(!res_or_short.valid);
        assert!(res_or_short.message.contains("at least 10"));

        // Short key for nvidia-nim
        let res_nv_short = get_models_quota("nvidia-nim".to_string(), Some("nv-123".to_string())).await.unwrap();
        assert_eq!(res_nv_short.status, "invalid");
        assert!(!res_nv_short.valid);
        assert!(res_nv_short.message.contains("at least 10"));

        // Non-cloud / other provider
        let res_local = get_models_quota("nyx-native".to_string(), None).await.unwrap();
        assert_eq!(res_local.status, "ok");
        assert!(res_local.valid);
        assert_eq!(res_local.message, "Provider active");
    }

    #[tokio::test]
    async fn test_check_provider_reachable_empty_key() {
        let res = check_provider_reachable("gemini".to_string(), Some("".to_string())).await.unwrap();
        assert!(!res.reachable);
        assert!(res.message.contains("empty"));

        let res_native = check_provider_reachable("nyx-native".to_string(), None).await.unwrap();
        assert!(res_native.reachable);
    }

    #[tokio::test]
    async fn test_cache_clearing() {
        // Insert a dummy entry
        if let Ok(mut cache) = common::KEY_VALIDATION_CACHE.lock() {
            cache.insert("gemini:test-cache-key-12345".to_string(), (true, std::time::Instant::now()));
        }

        clear_provider_cache(Some("gemini".to_string())).await.unwrap();

        if let Ok(cache) = common::KEY_VALIDATION_CACHE.lock() {
            assert!(!cache.contains_key("gemini:test-cache-key-12345"));
        }
    }

    #[tokio::test]
    async fn test_execute_cloud_stream_rejects_native_and_local() {
        for prov in &["nyx-native", "local"] {
            let req = UnifiedRequest {
                provider: prov.to_string(),
                endpoint_override: None,
                model_id: "test-model".to_string(),
                messages: vec![],
                system_instruction: None,
                api_key: "".to_string(),
                temperature: None,
                max_tokens: None,
                top_p: None,
                top_k: None,
                repeat_penalty: None,
                presence_penalty: None,
                frequency_penalty: None,
                event_name: None,
                tools: None,
                response_format: None,
                stop: None,
                execution_mode: None,
                reasoning_enabled: None,
                thinking_level: None,
                context_window: None,
                capabilities: None,
                tool_choice: None,
                web_search_enabled: false,
                agent_mode: None,
                grammar: None,
            };

            let res = execute_cloud_stream(&req).await;
            assert!(res.is_err());
            assert!(res.unwrap_err().contains("Local models must use the local orchestrator"));
        }
    }

    #[tokio::test]
    async fn test_get_models_quota_gemini_invalid_key_live_check() {
        let res = get_models_quota(
            "gemini".to_string(),
            Some("AIzaSyFakeKeyInvalidForTesting12345".to_string()),
        ).await.unwrap();

        // Must NOT report an invalid key as valid
        assert_eq!(res.status, "invalid");
        assert!(!res.valid);
        assert!(res.message.to_lowercase().contains("invalid") || res.message.to_lowercase().contains("failed") || res.message.to_lowercase().contains("error"));
    }

    #[tokio::test]
    async fn test_get_models_quota_openrouter_invalid_key_live_check() {
        let res = get_models_quota(
            "openrouter".to_string(),
            Some("sk-or-v1-fakefakefakefakefakefakefakefake".to_string()),
        ).await.unwrap();

        // Must NOT report an invalid key as valid
        assert_eq!(res.status, "invalid");
        assert!(!res.valid);
        assert!(res.message.to_lowercase().contains("invalid") || res.message.to_lowercase().contains("failed") || res.message.to_lowercase().contains("error"));
    }

    #[tokio::test]
    async fn test_execute_cloud_stream_strict_isolation_rejects_ambiguous_provider() {
        let req_unknown = UnifiedRequest {
            provider: "unknown-provider".to_string(),
            endpoint_override: None,
            model_id: "nvidia/nemotron-3.5-lightning:free".to_string(),
            messages: vec![],
            system_instruction: None,
            api_key: "dummy".to_string(),
            temperature: None,
            max_tokens: None,
            top_p: None,
            top_k: None,
            repeat_penalty: None,
            presence_penalty: None,
            frequency_penalty: None,
            event_name: None,
            tools: None,
            response_format: None,
            stop: None,
            execution_mode: None,
            reasoning_enabled: None,
            thinking_level: None,
            context_window: None,
            capabilities: None,
            tool_choice: None,
            web_search_enabled: false,
            agent_mode: None,
            grammar: None,
        };

        // Unknown provider must fail strictly instead of substring-guessing 'nvidia'
        let res = execute_cloud_stream(&req_unknown).await;
        assert!(res.is_err());
        let err = res.unwrap_err();
        assert!(err.contains("Unsupported or ambiguous cloud provider 'unknown-provider'"));
    }
}


