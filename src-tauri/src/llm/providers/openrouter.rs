// ─────────────────────────────────────────────────────────────────────────────
// NYX — OpenRouter Provider Orchestrator
// ─────────────────────────────────────────────────────────────────────────────
// Endpoint: https://openrouter.ai/api/v1/chat/completions

use reqwest::{Client, header::{HeaderMap, HeaderValue}};
use serde_json::{json, Value};
use std::sync::LazyLock;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio_util::io::StreamReader;
use futures_util::TryStreamExt;
use crate::llm::types::{UnifiedRequest, StreamChunkPayload, sanitize_messages_for_api};
use super::common::{
    build_fast_http_client, budget_messages, validate_key_format, resolve_context_budget_chars,
    CONTEXT_BUDGET_CHARS, MAX_TOKENS_DEFAULT, QuotaResponse, KEY_VALIDATION_CACHE,
};

/// Dedicated high-speed HTTP client for OpenRouter API
static OPENROUTER_CLIENT: LazyLock<Client> = LazyLock::new(|| build_fast_http_client(64, 120));

/// Normalizes model ID aliases for OpenRouter
pub fn normalize_openrouter_model(raw: &str) -> &str {
    let trimmed = raw.trim();
    let stripped = trimmed.strip_prefix("openrouter/").unwrap_or(trimmed);
    match stripped {
        "nemotron-3-super" | "nemotron-3-super:free" => "nvidia/nemotron-3-super-120b-a12b:free",
        "nemotron-3.5-lightning" | "nemotron-3.5-lightning:free" => "nvidia/nemotron-3.5-lightning:free",
        "nemotron-3-ultra" | "nemotron-3-ultra:free" => "nvidia/nemotron-3-ultra-550b-a55b:free",
        "nemotron-3-nano-omni" | "nemotron-3-nano-omni:free" => "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        "nemotron-3.5-content-safety" | "nemotron-3.5-content-safety:free" => "nvidia/nemotron-3.5-content-safety:free",
        "north-mini-code" | "north-mini-code:free" => "cohere/north-mini-code:free",
        "gemma-4-26b" | "gemma-4-26b:free" => "google/gemma-4-26b-a4b-it:free",
        "gemma-4-31b" | "gemma-4-31b:free" => "google/gemma-4-31b-it:free",
        "ling-3.0-flash-sante" | "ling-3.0-flash-sante:free" => "inclusionai/ling-3.0-flash-sante:free",
        "ling-3.0-flash-fin" | "ling-3.0-flash-fin:free" => "inclusionai/ling-3.0-flash-fin:free",
        "ling-3.0-flash-vl" | "ling-3.0-flash-vl:free" => "inclusionai/ling-3.0-flash-vl:free",
        "dots-3-note-preview" | "dots-3-note-preview:free" => "dots-studio/dots-3-note-preview:free",
        "lfm-2.5-2.6b" | "lfm-2.5-2.6b:free" => "liquid/lfm-2.5-2.6b:free",
        "inkling-small" | "inkling-small:free" => "thinkingmachines/inkling-small:free",
        "inkling" | "inkling:free" => "thinkingmachines/inkling:free",
        "laguna-s" | "laguna-s:free" => "poolside/laguna-s-2.1:free",
        "laguna-xs" | "laguna-xs:free" => "poolside/laguna-xs-2.1:free",
        "free" | "openrouter/free" => "openrouter/free",
        other => other,
    }
}

/// Resolves the effective OpenRouter API key across:
/// 1. Explicit request payload key
/// 2. OPENROUTER_API_KEY environment variable
/// 3. OS secure keyring entry (com.nyx.desktop / openrouter)
/// 4. Persistent AppData vault (vault.json)
pub fn resolve_openrouter_key(req_key: &str) -> Result<String, String> {
    let trimmed = req_key.trim();
    if !trimmed.is_empty() && trimmed != "free" {
        return Ok(trimmed.to_string());
    }

    if let Ok(env_k) = std::env::var("OPENROUTER_API_KEY") {
        let env_trimmed = env_k.trim();
        if !env_trimmed.is_empty() {
            return Ok(env_trimmed.to_string());
        }
    }

    // Keyring lookup
    if let Ok(entry) = keyring::Entry::new(crate::commands::vault::SERVICE_NAME, "openrouter") {
        if let Ok(key) = entry.get_password() {
            let k_trimmed = key.trim();
            if !k_trimmed.is_empty() {
                crate::commands::vault::sync_provider_env_var("openrouter", Some(k_trimmed));
                return Ok(k_trimmed.to_string());
            }
        }
    }

    // Persistent file vault fallback
    let file_vault = crate::commands::vault::load_file_vault();
    if let Some(key) = file_vault.get("openrouter").map(|s| s.trim()).filter(|s| !s.is_empty()) {
        crate::commands::vault::sync_provider_env_var("openrouter", Some(key));
        return Ok(key.to_string());
    }

    Err("OpenRouter API key is required. Please set your OpenRouter API key in Settings → API Keys or set the OPENROUTER_API_KEY environment variable (free keys available at openrouter.ai/keys).".to_string())
}

/// Builds request payload, headers, and URL for OpenRouter API
pub fn build_request(req: &UnifiedRequest) -> Result<(String, Value, HeaderMap), String> {
    let api_key = resolve_openrouter_key(&req.api_key)?;

    let mut headers = HeaderMap::new();
    headers.insert("Content-Type", HeaderValue::from_static("application/json"));
    headers.insert(
        "Authorization",
        HeaderValue::from_str(&format!("Bearer {}", api_key)).map_err(|e| e.to_string())?,
    );
    headers.insert("HTTP-Referer", HeaderValue::from_static("https://nyx.ai"));
    headers.insert("X-Title", HeaderValue::from_static("NYX Desktop"));

    let max_tokens = req.max_tokens.unwrap_or(MAX_TOKENS_DEFAULT);
    let budget_chars = resolve_context_budget_chars(req, CONTEXT_BUDGET_CHARS);
    let budgeted = budget_messages(&req.messages, budget_chars);
    let sanitized_history = sanitize_messages_for_api(&budgeted);

    let normalized_model = normalize_openrouter_model(&req.model_id);

    let mut body = json!({
        "model": normalized_model,
        "messages": sanitized_history,
        "temperature": req.temperature.unwrap_or(0.7),
        "max_tokens": max_tokens,
        "stream": true,
    });

    if let Some(top_p) = req.top_p {
        body["top_p"] = json!(top_p);
    }

    if let Some(ref system_text) = req.system_instruction {
        if !system_text.is_empty() {
            if let Some(messages_arr) = body.get_mut("messages").and_then(|v| v.as_array_mut()) {
                messages_arr.insert(0, json!({
                    "role": "system",
                    "content": system_text
                }));
            }
        }
    }

    if let Some(tools) = &req.tools {
        if tools.as_array().map(|a| !a.is_empty()).unwrap_or(false) {
            body["tools"] = tools.clone();
            if let Some(ref tc) = req.tool_choice {
                body["tool_choice"] = tc.clone();
            }
        }
    }

    if let Some(ref rf) = req.response_format {
        body["response_format"] = rf.clone();
    }

    if let Some(ref stop) = req.stop {
        body["stop"] = json!(stop);
    }

    if let Some(fp) = req.frequency_penalty {
        body["frequency_penalty"] = json!(fp);
    }

    if let Some(pp) = req.presence_penalty {
        body["presence_penalty"] = json!(pp);
    }

    let endpoint = req.endpoint_override.clone()
        .unwrap_or_else(|| "https://openrouter.ai/api/v1/chat/completions".to_string());

    Ok((endpoint, body, headers))
}

/// Parses an SSE JSON chunk from OpenRouter (handles standard content, reasoning, reasoning_content, tool calls)
pub fn parse_sse_event(data: &str) -> Vec<StreamChunkPayload> {
    let mut events = Vec::new();
    let val: Value = match serde_json::from_str(data) {
        Ok(v) => v,
        Err(_) => return events,
    };

    if let Some(err) = val.get("error") {
        let msg = err.get("message").and_then(|m| m.as_str()).unwrap_or("OpenRouter streaming error");
        events.push(StreamChunkPayload::error(msg.to_string()));
        return events;
    }

    if let Some(choices) = val.get("choices").and_then(|c| c.as_array()) {
        if let Some(choice) = choices.first() {
            let finish_reason = choice.get("finish_reason").and_then(|f| f.as_str());

            if let Some(delta) = choice.get("delta") {
                // Support both `reasoning` (Anthropic/OpenRouter standard) and `reasoning_content` (DeepSeek R1 standard)
                if let Some(reasoning) = delta.get("reasoning").or_else(|| delta.get("reasoning_content")).and_then(|r| r.as_str()) {
                    if !reasoning.is_empty() {
                        events.push(StreamChunkPayload::thinking(reasoning.to_string()));
                    }
                }

                if let Some(content) = delta.get("content").and_then(|c| c.as_str()) {
                    if !content.is_empty() {
                        events.push(StreamChunkPayload::text(content.to_string()));
                    }
                }

                if let Some(tool_calls) = delta.get("tool_calls").and_then(|t| t.as_array()) {
                    for tc in tool_calls {
                        let id = tc.get("id").and_then(|i| i.as_str()).unwrap_or("").to_string();
                        if let Some(func) = tc.get("function") {
                            let name = func
                                .get("name")
                                .and_then(|n| n.as_str())
                                .unwrap_or("")
                                .to_string();
                            let arguments = func
                                .get("arguments")
                                .and_then(|a| a.as_str())
                                .unwrap_or("")
                                .to_string();

                            if !name.is_empty() {
                                events.push(StreamChunkPayload::tool_start(id, name));
                            }
                            if !arguments.is_empty() {
                                events.push(StreamChunkPayload::tool_args(arguments));
                            }
                        }
                    }
                }
            }

            if finish_reason == Some("tool_calls") {
                events.push(StreamChunkPayload::tool_complete());
            }
        }
    }

    if let Some(usage) = val.get("usage") {
        let pt = usage.get("prompt_tokens").and_then(|t| t.as_i64()).unwrap_or(0);
        let ct = usage.get("completion_tokens").and_then(|t| t.as_i64()).unwrap_or(0);
        events.push(StreamChunkPayload {
            event_type: "metadata".to_string(),
            content: Some(format!("Tokens: {} in / {} out", pt, ct)),
            done: Some(false),
            error: None,
            tool_call: None,
            name: None,
            result: None,
            metadata: Some(serde_json::json!({ "prompt_tokens": pt, "completion_tokens": ct })),
        });
    }

    events
}

/// Executes streaming generation on OpenRouter API with automatic retry for 429 and unsupported tools
pub async fn execute_stream(
    req: &UnifiedRequest,
) -> Result<tokio::sync::mpsc::Receiver<Result<StreamChunkPayload, String>>, String> {
    let (url, body, headers) = build_request(req)?;

    let response;
    let mut attempts = 0;
    let max_attempts = 4;

    loop {
        attempts += 1;
        let resp = OPENROUTER_CLIENT
            .post(&url)
            .headers(headers.clone())
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if resp.status().is_success() {
            response = resp;
            break;
        }

        let status = resp.status();
        let body_text = resp.text().await.unwrap_or_default();

        // 1. Handle 429 rate limit or 503 service unavailable with progressive exponential backoff (2s, 4s, 6s)
        if (status.as_u16() == 429 || status.as_u16() == 503) && attempts < max_attempts {
            let wait_duration = tokio::time::Duration::from_secs(attempts * 2);
            tokio::time::sleep(wait_duration).await;
            continue;
        }

        // 2. Handle unsupported tools retry fallback
        let is_tool_unsupported = (status.as_u16() == 400 || status.as_u16() == 422)
            && (body_text.to_lowercase().contains("tool") 
                || body_text.to_lowercase().contains("function") 
                || body_text.to_lowercase().contains("not support")
                || body_text.to_lowercase().contains("unsupported"));

        if is_tool_unsupported && body.get("tools").is_some() {
            let mut retry_body = body.clone();
            if let Some(map) = retry_body.as_object_mut() {
                map.remove("tools");
            }
            if let Ok(retry_resp) = OPENROUTER_CLIENT
                .post(&url)
                .headers(headers.clone())
                .json(&retry_body)
                .send()
                .await
            {
                if retry_resp.status().is_success() {
                    response = retry_resp;
                    break;
                } else {
                    let r_status = retry_resp.status();
                    let r_text = retry_resp.text().await.unwrap_or_default();
                    let err_msg = extract_openrouter_error(&r_text).unwrap_or(r_text);
                    return Err(format!("Request failed ({}): {}", r_status, err_msg));
                }
            } else {
                let err_msg = extract_openrouter_error(&body_text).unwrap_or(body_text);
                return Err(format!("Request failed ({}): {}", status, err_msg));
            }
        }

        let err_msg = extract_openrouter_error(&body_text).unwrap_or(body_text);
        return Err(format!("Request failed ({}): {}", status, err_msg));
    }

    let (tx, rx) = tokio::sync::mpsc::channel(256);

    tauri::async_runtime::spawn(async move {
        let byte_stream = response.bytes_stream().map_err(|e| {
            std::io::Error::new(std::io::ErrorKind::Other, e)
        });
        let stream_reader = StreamReader::new(byte_stream);
        let mut lines = BufReader::with_capacity(4 * 1024 * 1024, stream_reader).lines();
        let mut buffer = String::new();

        'outer: loop {
            tokio::select! {
                _ = tx.closed() => {
                    break 'outer;
                }
                res = lines.next_line() => {
                    match res {
                        Ok(Some(line)) => {
                            let trimmed = line.trim();
                            if let Some(payload) = trimmed.strip_prefix("data:") {
                                let payload = payload.trim();
                                if payload == "[DONE]" {
                                    let _ = tx.send(Ok(StreamChunkPayload::done())).await;
                                    break 'outer;
                                }
                                if !payload.is_empty() {
                                    let events = parse_sse_event(payload);
                                    if !events.is_empty() {
                                        for ev in events {
                                            if tx.send(Ok(ev)).await.is_err() { break 'outer; }
                                        }
                                    } else {
                                        if !buffer.is_empty() { buffer.push('\n'); }
                                        buffer.push_str(payload);
                                    }
                                }
                            } else if trimmed.is_empty() && !buffer.is_empty() {
                                let data = buffer.trim().to_string();
                                buffer.clear();
                                for ev in parse_sse_event(&data) {
                                    if tx.send(Ok(ev)).await.is_err() { break 'outer; }
                                }
                            }
                        }
                        Ok(None) => {
                            if !buffer.is_empty() {
                                let data = buffer.trim().to_string();
                                for ev in parse_sse_event(&data) {
                                    let _ = tx.send(Ok(ev)).await;
                                }
                            }
                            let _ = tx.send(Ok(StreamChunkPayload::done())).await;
                            break 'outer;
                        }
                        Err(e) => {
                            let _ = tx.send(Err(e.to_string())).await;
                            break 'outer;
                        }
                    }
                }
            }
        }
    });

    Ok(rx)
}

/// Helper to cleanly extract error message from OpenRouter JSON error responses
fn extract_openrouter_error(text: &str) -> Option<String> {
    if let Ok(val) = serde_json::from_str::<Value>(text) {
        if let Some(err) = val.get("error") {
            if let Some(msg) = err.get("message").and_then(|m| m.as_str()) {
                return Some(msg.to_string());
            }
        }
    }
    None
}

/// Checks API key validity for OpenRouter with 60-second caching and 429 tolerance
pub async fn check_quota(api_key: Option<String>) -> Result<QuotaResponse, String> {
    let key = match api_key {
        Some(explicit) => {
            let trimmed = explicit.trim();
            if trimmed.is_empty() {
                return Ok(QuotaResponse {
                    status: "invalid".to_string(),
                    valid: false,
                    provider: "openrouter".to_string(),
                    message: "OpenRouter API key cannot be empty".to_string(),
                });
            }
            trimmed.to_string()
        }
        None => match resolve_openrouter_key("") {
            Ok(k) => k,
            Err(_) => {
                return Ok(QuotaResponse {
                    status: "invalid".to_string(),
                    valid: false,
                    provider: "openrouter".to_string(),
                    message: "No OpenRouter API key configured. Add your key in Settings → API Keys.".to_string(),
                });
            }
        },
    };

    if let Some(err) = validate_key_format("openrouter", &key) {
        return Ok(QuotaResponse {
            status: "invalid".to_string(),
            valid: false,
            provider: "openrouter".to_string(),
            message: err,
        });
    }

    let cache_key = format!("openrouter:{}", key);
    if let Ok(cache) = KEY_VALIDATION_CACHE.lock() {
        if let Some((valid, timestamp)) = cache.get(&cache_key) {
            // Reduced to 60s so transient errors self-heal quickly
            if timestamp.elapsed() < std::time::Duration::from_secs(60) {
                return Ok(QuotaResponse {
                    status: if *valid { "ok".into() } else { "invalid".into() },
                    valid: *valid,
                    provider: "openrouter".into(),
                    message: if *valid { "OpenRouter API key is active.".into() } else { "OpenRouter API key appears invalid.".into() },
                });
            }
        }
    }

    let resp = OPENROUTER_CLIENT
        .get("https://openrouter.ai/api/v1/auth/key")
        .header("Authorization", format!("Bearer {}", key))
        .send()
        .await;

    let (valid, message) = match resp {
        Ok(r) => {
            let status = r.status();
            if status.is_success() {
                let text = r.text().await.unwrap_or_default();
                if let Ok(val) = serde_json::from_str::<Value>(&text) {
                    let data = val.get("data");
                    let is_free_tier = data.and_then(|d| d.get("is_free_tier")).and_then(|b| b.as_bool()).unwrap_or(false);
                    let limit = data.and_then(|d| d.get("limit")).and_then(|l| l.as_i64()).unwrap_or(0);
                    let usage = data.and_then(|d| d.get("usage")).and_then(|u| u.as_f64()).unwrap_or(0.0);
                    if is_free_tier {
                        (true, format!("OpenRouter key active: Free Tier ({} free requests/day, usage: ${:.4})", limit, usage))
                    } else {
                        (true, format!("OpenRouter key active: Paid Account (usage: ${:.4})", usage))
                    }
                } else {
                    (true, "OpenRouter API key is active.".to_string())
                }
            } else if status.as_u16() == 429 {
                (true, "OpenRouter API key is active (rate limit ping).".to_string())
            } else {
                let text = r.text().await.unwrap_or_default();
                let err_msg = extract_openrouter_error(&text).unwrap_or_else(|| "Invalid API key".to_string());
                (false, format!("OpenRouter key error ({}): {}", status, err_msg))
            }
        }
        Err(e) => (false, format!("Network error connecting to OpenRouter: {}", e)),
    };

    if let Ok(mut cache) = KEY_VALIDATION_CACHE.lock() {
        cache.insert(cache_key, (valid, std::time::Instant::now()));
    }

    Ok(QuotaResponse {
        status: if valid { "ok".into() } else { "invalid".into() },
        valid,
        provider: "openrouter".into(),
        message,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_openrouter_models() {
        assert_eq!(
            normalize_openrouter_model("nemotron-3-super"),
            "nvidia/nemotron-3-super-120b-a12b:free"
        );
        assert_eq!(
            normalize_openrouter_model("gemma-4-31b:free"),
            "google/gemma-4-31b-it:free"
        );
        assert_eq!(
            normalize_openrouter_model("dots-3-note-preview:free"),
            "dots-studio/dots-3-note-preview:free"
        );
        assert_eq!(
            normalize_openrouter_model("ling-3.0-flash-vl:free"),
            "inclusionai/ling-3.0-flash-vl:free"
        );
        assert_eq!(
            normalize_openrouter_model("inkling-small:free"),
            "thinkingmachines/inkling-small:free"
        );
        assert_eq!(
            normalize_openrouter_model("free"),
            "openrouter/free"
        );
    }

    #[test]
    fn test_resolve_openrouter_key() {
        let explicit = "sk-or-v1-explicit-test-key-12345";
        let res = resolve_openrouter_key(explicit);
        assert_eq!(res.unwrap(), explicit);
    }

    #[test]
    fn test_extract_openrouter_error() {
        let err_json = r#"{"error":{"message":"User has insufficient credits","code":402}}"#;
        assert_eq!(extract_openrouter_error(err_json).as_deref(), Some("User has insufficient credits"));
    }

    #[test]
    fn test_parse_openrouter_sse() {
        let chunk = r#"{"choices":[{"delta":{"reasoning":"thinking...","content":"Hello world!"}}]}"#;
        let events = parse_sse_event(chunk);
        assert_eq!(events.len(), 2);
        assert_eq!(events[0].event_type, "thinking");
        assert_eq!(events[0].content.as_deref(), Some("thinking..."));
        assert_eq!(events[1].event_type, "text");
        assert_eq!(events[1].content.as_deref(), Some("Hello world!"));
    }

    #[test]
    fn test_parse_openrouter_sse_tool_calling() {
        let chunk_start = r#"{"choices":[{"delta":{"tool_calls":[{"id":"call_abc","function":{"name":"test_tool","arguments":""}}]}}]}"#;
        let events_start = parse_sse_event(chunk_start);
        assert_eq!(events_start.len(), 1);
        assert_eq!(events_start[0].event_type, "tool_start");
        assert_eq!(events_start[0].name.as_deref(), Some("test_tool"));

        let chunk_args = r#"{"choices":[{"delta":{"tool_calls":[{"id":"","function":{"name":"","arguments":"{\"q\":\"rust\"}"}}]}}]}"#;
        let events_args = parse_sse_event(chunk_args);
        assert_eq!(events_args.len(), 1);
        assert_eq!(events_args[0].event_type, "tool_call");
        assert_eq!(events_args[0].content.as_deref(), Some(r#"{"q":"rust"}"#));

        let chunk_complete = r#"{"choices":[{"finish_reason":"tool_calls","delta":{}}]}"#;
        let events_complete = parse_sse_event(chunk_complete);
        assert_eq!(events_complete.len(), 1);
        assert_eq!(events_complete[0].event_type, "tool_call_complete");
    }

    #[test]
    fn test_parse_openrouter_sse_error() {
        let chunk_err = r#"{"error":{"message":"Rate limit exceeded on provider","code":429}}"#;
        let events = parse_sse_event(chunk_err);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].event_type, "error");
        assert!(events[0].error.as_deref().unwrap().contains("Rate limit exceeded"));
    }
}

