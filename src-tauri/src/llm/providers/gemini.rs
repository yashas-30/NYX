// ─────────────────────────────────────────────────────────────────────────────
// NYX — Google AI Studio / Gemini Provider Orchestrator & LiteLLM Connector
// ─────────────────────────────────────────────────────────────────────────────
// Provides unified routing for Google Gemini 3 and Gemma 4 model families:
// - Native LiteLLM dynamic reasoning effort pass-through
// - Model-specific constraint enforcement (Gemini 3.7 minimal->low, 3.6 sampling strip,
//   3.5 tool->medium upgrade, Gemma 4 Chain-of-Thought prompting)
// - Dual-route execution: LiteLLM Gateway primary with direct Google AI Studio API fallback
// - Key validation with 60-second in-memory caching

use futures_util::TryStreamExt;
use reqwest::{header::{HeaderMap, HeaderValue}, Client};
use serde_json::{json, Value};
use std::sync::LazyLock;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio_util::io::StreamReader;

use crate::llm::types::{StreamChunkPayload, UnifiedMessage, UnifiedRequest};
use super::common::{
    budget_messages, build_fast_http_client, get_content_string,
    resolve_context_budget_chars, validate_key_format,
    KEY_VALIDATION_CACHE, MAX_TOKENS_DEFAULT, QuotaResponse,
};

/// Dedicated high-speed HTTP client for direct Google AI Studio API fallback
static GEMINI_DIRECT_CLIENT: LazyLock<Client> = LazyLock::new(|| build_fast_http_client(64, 120));

/// Normalizes model ID aliases for Gemini and Gemma models
pub fn normalize_gemini_model(raw: &str) -> &str {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix("gemini/")
        .or_else(|| trimmed.strip_prefix("models/"))
        .unwrap_or(trimmed);

    match stripped {
        "gemma-4-31b" => "gemma-4-31b-it",
        "gemma-4-26b" => "gemma-4-26b-a4b-it",
        other => other,
    }
}

/// Checks if a model ID belongs to Gemma 4
pub fn is_gemma_model(model_id: &str) -> bool {
    let lower = model_id.to_lowercase();
    lower.contains("gemma")
}

/// Applies model-specific guardrails, constraints, and dynamic reasoning settings
/// according to the Gemini 3 and Gemma 4 specifications.
pub fn sanitize_gemini_request(req: &UnifiedRequest) -> UnifiedRequest {
    let mut adjusted = req.clone();
    let model_lower = req.model_id.to_lowercase();
    let norm_model = normalize_gemini_model(&model_lower);

    // 1. Gemma 4 (31B Dense & 26B MoE)
    // Constraint: Does not accept the Gemini API thinking_level / reasoning_effort parameter.
    // Reasoning is enabled using prompt-directed Chain-of-Thought instructions or parsing <thought> tags.
    if is_gemma_model(norm_model) {
        let wants_reasoning = req.reasoning_enabled == Some(true)
            || req.thinking_level.as_deref().map_or(false, |l| {
                let s = l.trim().to_lowercase();
                s != "off" && s != "none" && s != "disable"
            });

        // Strip thinking_level and reasoning_effort so upstream API does not error
        adjusted.reasoning_enabled = Some(false);
        adjusted.thinking_level = None;

        if wants_reasoning {
            const GEMMA_COT_DIRECTIVE: &str = "You are a thoughtful reasoning assistant. When solving complex problems, analyze the task step-by-step and write your internal chain of thought inside <thought>...</thought> tags before providing your final answer.";

            if let Some(existing_sys) = &adjusted.system_instruction {
                if !existing_sys.contains("<thought>") {
                    adjusted.system_instruction = Some(format!("{}\n\n{}", existing_sys, GEMMA_COT_DIRECTIVE));
                }
            } else {
                adjusted.system_instruction = Some(GEMMA_COT_DIRECTIVE.to_string());
            }
        }
        return adjusted;
    }

    // 2. Gemini 3.7 Flash
    // Constraint: Passing 'minimal' or '0' will trigger an upstream API 400 Bad Request error.
    // Clamps minimal/0 to 'low'.
    if norm_model.contains("3.7") {
        if let Some(level) = &req.thinking_level {
            let lower_lvl = level.trim().to_lowercase();
            if lower_lvl == "minimal" || lower_lvl == "0" {
                adjusted.thinking_level = Some("low".to_string());
            }
        }
    }

    // 3. Gemini 3.6 Flash
    // Constraint: Custom sampling overrides (temperature, top_k, frequency_penalty, presence_penalty)
    // are rejected or ignored upstream; use default sampling.
    if norm_model.contains("3.6") {
        adjusted.temperature = None;
        adjusted.top_k = None;
        adjusted.top_p = None;
        adjusted.frequency_penalty = None;
        adjusted.presence_penalty = None;
    }

    // 4. Gemini 3.5 Flash-Lite
    // Constraint: Defaults to 'minimal'. For tool execution chains, explicitly upgrade to 'medium'
    // to avoid abrupt cycle terminations.
    if norm_model.contains("3.5") {
        let has_tools = adjusted.tools.as_ref().map_or(false, |t| {
            t.as_array().map_or(false, |a| !a.is_empty())
        });

        if has_tools {
            adjusted.thinking_level = Some("medium".to_string());
            adjusted.reasoning_enabled = Some(true);
        } else if adjusted.thinking_level.is_none() && adjusted.reasoning_enabled == Some(true) {
            adjusted.thinking_level = Some("minimal".to_string());
        }
    }

    // 5. Gemini 3.1 Flash-Lite
    // Constraint: Supports minimal, low, medium, high. Defaults to minimal for streaming.
    if norm_model.contains("3.1") && adjusted.thinking_level.is_none() && adjusted.reasoning_enabled == Some(true) {
        adjusted.thinking_level = Some("minimal".to_string());
    }

    // 6. Gemini 3.8 Flash
    // Default reasoning level is medium if reasoning is enabled and level unspecified.
    if norm_model.contains("3.8") && adjusted.thinking_level.is_none() && adjusted.reasoning_enabled == Some(true) {
        adjusted.thinking_level = Some("medium".to_string());
    }

    adjusted
}

/// Executes a native streaming request for Gemini/Gemma models directly with Google AI Studio API
pub async fn execute_stream(
    req: &UnifiedRequest,
) -> Result<tokio::sync::mpsc::Receiver<Result<StreamChunkPayload, String>>, String> {
    let sanitized_req = sanitize_gemini_request(req);
    execute_direct_gemini_stream(&sanitized_req).await
}

// ─────────────────────────────────────────────────────────────────────────────
// Direct Google AI Studio API Fallback Implementation
// ─────────────────────────────────────────────────────────────────────────────

fn clean_gemini_schema(val: &mut Value) {
    if let Value::Object(map) = val {
        map.remove("additionalProperties");
        map.remove("$schema");
        map.remove("default");
        map.remove("title");
        map.remove("oneOf");
        map.remove("anyOf");
        map.remove("allOf");
        if let Some(prop_val) = map.get_mut("properties") {
            if let Value::Object(props) = prop_val {
                for (_, v) in props.iter_mut() {
                    clean_gemini_schema(v);
                }
            }
        }
        if let Some(items_val) = map.get_mut("items") {
            clean_gemini_schema(items_val);
        }
    }
}

fn normalize_tool_part_items(m: &UnifiedMessage) -> Vec<Value> {
    if let Value::Array(arr) = &m.content {
        if !arr.is_empty() && arr.iter().all(|x| x.is_object() && (x.get("name").is_some() || x.get("tool_call_id").is_some())) {
            return arr.clone();
        }
    }
    let raw_id = m.tool_call_id.clone().unwrap_or_default();
    let name = m.name.clone().unwrap_or_else(|| "tool".to_string());
    vec![json!({
        "name": name,
        "tool_call_id": raw_id,
        "content": m.content.clone()
    })]
}

fn sanitize_gemini_turns(messages: Vec<UnifiedMessage>) -> Vec<UnifiedMessage> {
    let messages: Vec<_> = messages
        .into_iter()
        .skip_while(|m| m.role != "user")
        .collect();

    if messages.is_empty() {
        return messages;
    }

    let mut out: Vec<UnifiedMessage> = Vec::new();
    for m in messages {
        if m.role == "tool" {
            let part_items = normalize_tool_part_items(&m);
            if let Some(last) = out.last_mut() {
                if last.role == "tool" {
                    let mut existing = normalize_tool_part_items(last);
                    existing.extend(part_items);
                    last.content = Value::Array(existing);
                    continue;
                }
            }
            let mut m_norm = m.clone();
            m_norm.content = Value::Array(part_items);
            out.push(m_norm);
            continue;
        }

        let is_tool_turn = m.content.is_array();
        if let Some(last) = out.last_mut() {
            if last.role == m.role && !is_tool_turn && !last.content.is_array() {
                let existing = get_content_string(&last.content);
                let incoming = get_content_string(&m.content);
                last.content = json!(format!("{}\n\n{}", existing, incoming));
                continue;
            }
        }
        out.push(m);
    }
    out
}

/// Resolves the effective Google Gemini API key across:
/// 1. Explicit request payload key
/// 2. GEMINI_API_KEY / GOOGLE_API_KEY environment variables
/// 3. OS secure keyring entry (com.nyx.desktop / gemini)
/// 4. Persistent AppData vault (vault.json)
pub fn resolve_gemini_key(req_key: &str) -> Result<String, String> {
    let trimmed = req_key.trim();
    if !trimmed.is_empty() && trimmed != "free" {
        return Ok(trimmed.to_string());
    }

    if let Ok(env_k) = std::env::var("GEMINI_API_KEY").or_else(|_| std::env::var("GOOGLE_API_KEY")) {
        let env_trimmed = env_k.trim();
        if !env_trimmed.is_empty() {
            return Ok(env_trimmed.to_string());
        }
    }

    // Keyring lookup
    if let Ok(entry) = keyring::Entry::new(crate::commands::vault::SERVICE_NAME, "gemini") {
        if let Ok(key) = entry.get_password() {
            let k_trimmed = key.trim();
            if !k_trimmed.is_empty() {
                crate::commands::vault::sync_provider_env_var("gemini", Some(k_trimmed));
                return Ok(k_trimmed.to_string());
            }
        }
    }

    // Persistent file vault fallback
    let file_vault = crate::commands::vault::load_file_vault();
    if let Some(key) = file_vault.get("gemini").map(|s| s.trim()).filter(|s| !s.is_empty()) {
        crate::commands::vault::sync_provider_env_var("gemini", Some(key));
        return Ok(key.to_string());
    }

    Err("Google Gemini API key is required. Please add your Google AI Studio API key in Settings → API Keys or set the GEMINI_API_KEY environment variable (free keys available at aistudio.google.com/app/apikey).".to_string())
}

/// Parses cooldown seconds from Google AI Studio rate limit error messages (e.g. "Please retry in 9.708689312s")
pub fn parse_retry_seconds(text: &str) -> Option<f64> {
    let lower = text.to_lowercase();
    let marker = "retry in ";
    if let Some(idx) = lower.find(marker) {
        let rest = &lower[idx + marker.len()..];
        let num_str: String = rest.chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
        if let Ok(secs) = num_str.parse::<f64>() {
            return Some(secs);
        }
    }
    None
}

/// Extracts a user-friendly error message from Google AI Studio JSON responses
pub fn format_gemini_error(status: reqwest::StatusCode, body_text: &str) -> String {
    if let Ok(val) = serde_json::from_str::<Value>(body_text) {
        if let Some(err_obj) = val.get("error") {
            let msg = err_obj.get("message").and_then(|m| m.as_str()).unwrap_or("Unknown Gemini API error");
            let err_status = err_obj.get("status").and_then(|s| s.as_str()).unwrap_or("");
            let code = err_obj.get("code").and_then(|c| c.as_i64()).unwrap_or(status.as_u16() as i64);
            if code == 429 || status.as_u16() == 429 {
                return format!("Google AI Studio rate limit (429 - {}): {}", err_status, msg);
            }
            if !err_status.is_empty() {
                return format!("Google AI Studio error ({} - {}): {}", code, err_status, msg);
            } else {
                return format!("Google AI Studio error ({}): {}", code, msg);
            }
        }
    }
    if status.as_u16() == 429 {
        return format!("Google AI Studio rate limit (429): {}", body_text);
    }
    format!("Google AI Studio API error ({}): {}", status, body_text)
}

pub fn build_direct_request(req: &UnifiedRequest) -> Result<(String, Value, HeaderMap), String> {
    let model_id_lower = req.model_id.to_lowercase();
    let is_gemini_3 = model_id_lower.contains("gemini-3") || model_id_lower.contains("3.");
    let default_max = if is_gemini_3 { 65536 } else { MAX_TOKENS_DEFAULT };
    let max_tokens = req.max_tokens.unwrap_or(default_max);
    let budget_chars = resolve_context_budget_chars(req, 1_048_576 * 4);
    let budgeted = budget_messages(&req.messages, budget_chars);
    let sanitized_history = sanitize_gemini_turns(budgeted);
    let is_gemma = is_gemma_model(&model_id_lower);

    let contents: Vec<Value> = sanitized_history.iter().map(|m| {
        if m.role == "tool" {
            let mut func_parts: Vec<Value> = Vec::new();
            if let Some(arr) = m.content.as_array() {
                for item in arr {
                    let mut name = item.get("name").and_then(|v| v.as_str()).unwrap_or("tool").to_string();
                    let call_id = item.get("tool_call_id").or_else(|| item.get("id")).and_then(|v| v.as_str()).unwrap_or("").to_string();

                    // If name is generic "tool", recover the actual function name from preceding assistant tool_calls
                    if (name == "tool" || name.is_empty()) && !call_id.is_empty() {
                        for prev in sanitized_history.iter().rev() {
                            if prev.role == "assistant" {
                                if let Some(calls) = prev.tool_calls.as_ref().and_then(|t| t.as_array()) {
                                    for c in calls {
                                        let c_id = c.get("id").and_then(|i| i.as_str()).unwrap_or("");
                                        if c_id == call_id {
                                            if let Some(fn_name) = c.get("function").and_then(|f| f.get("name")).and_then(|n| n.as_str()) {
                                                name = fn_name.to_string();
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    let c_val = item.get("content").cloned().unwrap_or(json!(""));
                    let resp_obj = if c_val.is_object() {
                        c_val
                    } else if let Some(s) = c_val.as_str() {
                        if let Ok(parsed) = serde_json::from_str::<Value>(s) {
                            if parsed.is_object() {
                                parsed
                            } else {
                                json!({ "output": parsed, "result": parsed })
                            }
                        } else {
                            json!({ "output": s, "result": s })
                        }
                    } else {
                        json!({ "output": c_val, "result": c_val })
                    };

                    let mut fp = json!({
                        "functionResponse": {
                            "name": name,
                            "response": resp_obj
                        }
                    });
                    if !call_id.is_empty() {
                        fp["functionResponse"]["id"] = json!(call_id);
                    }
                    func_parts.push(fp);
                }
            } else {
                let name = m.name.clone().unwrap_or_else(|| "tool".to_string());
                let call_id = m.tool_call_id.clone().unwrap_or_default();
                let s = get_content_string(&m.content);
                let resp_obj = if let Ok(parsed) = serde_json::from_str::<Value>(&s) {
                    if parsed.is_object() {
                        parsed
                    } else {
                        json!({ "output": parsed, "result": parsed })
                    }
                } else {
                    json!({ "output": s, "result": s })
                };
                let mut fp = json!({
                    "functionResponse": {
                        "name": name,
                        "response": resp_obj
                    }
                });
                if !call_id.is_empty() {
                    fp["functionResponse"]["id"] = json!(call_id);
                }
                func_parts.push(fp);
            }

            return json!({
                "role": "user",
                "parts": func_parts
            });
        }

        let role = match m.role.as_str() {
            "user" => "user",
            "assistant" => "model",
            other => other,
        };

        if let Some(arr) = m.content.as_array() {
            let parts: Vec<Value> = arr.iter().filter_map(|part| {
                let ptype = part.get("type")?.as_str()?;
                match ptype {
                    "text" => {
                        let text = part.get("text")?.as_str()?;
                        Some(json!({"text": text}))
                    }
                    "image_url" => {
                        let url = part.get("image_url")?.get("url")?.as_str()?;
                        if let Some(base64_data) = url.strip_prefix("data:") {
                            if let Some((mime_part, b64)) = base64_data.split_once(";base64,") {
                                return Some(json!({
                                    "inlineData": {
                                        "mimeType": mime_part,
                                        "data": b64
                                    }
                                }));
                            }
                        }
                        None
                    }
                    _ => None,
                }
            }).collect();

            let parts = if parts.is_empty() { vec![json!({"text": ""})] } else { parts };
            json!({ "role": role, "parts": parts })
        } else {
            let text = get_content_string(&m.content);
            json!({ "role": role, "parts": [{"text": text}] })
        }
    }).collect();

    let mut generation_config = json!({
        "maxOutputTokens": max_tokens,
    });

    if let Some(temp) = req.temperature {
        generation_config["temperature"] = json!(temp);
    }
    if let Some(top_p) = req.top_p {
        generation_config["topP"] = json!(top_p);
    }
    if let Some(top_k) = req.top_k {
        generation_config["topK"] = json!(top_k);
    }

    if !is_gemma && req.reasoning_enabled == Some(true) {
        let level = req.thinking_level.as_deref().unwrap_or("medium");
        let lower_lvl = level.trim().to_lowercase();
        if lower_lvl != "off" && lower_lvl != "none" && lower_lvl != "disable" {
            if is_gemini_3 {
                generation_config["thinkingConfig"] = json!({
                    "thinkingLevel": level,
                    "includeThoughts": true
                });
            } else if model_id_lower.contains("2.5") {
                let budget = match lower_lvl.as_str() {
                    "minimal" | "low" => 1024,
                    "high" => 8192,
                    _ => 4096,
                };
                generation_config["thinkingConfig"] = json!({
                    "thinkingBudget": budget,
                    "includeThoughts": true
                });
            }
        }
    }

    let mut body = json!({
        "contents": contents,
        "generationConfig": generation_config,
    });

    if let Some(ref system_text) = req.system_instruction {
        if !system_text.is_empty() {
            body["systemInstruction"] = json!({"parts": [{"text": system_text}]});
        }
    }

    // Tools
    let mut tools_list: Vec<Value> = Vec::new();
    let mut has_func_decls = false;
    if let Some(tools) = &req.tools {
        if let Some(tool_arr) = tools.as_array() {
            let decls: Vec<Value> = tool_arr.iter()
                .filter_map(|t| {
                    let mut func = t.get("function").cloned().unwrap_or_else(|| t.clone());
                    if func.get("name").is_some() {
                        clean_gemini_schema(&mut func);
                        Some(func)
                    } else {
                        None
                    }
                })
                .collect();
            if !decls.is_empty() {
                tools_list.push(json!({"functionDeclarations": decls}));
                has_func_decls = true;
            }
        }
    }

    if req.web_search_enabled && !is_gemma {
        tools_list.clear();
        tools_list.push(json!({"googleSearch": {}}));
        has_func_decls = false;
    }

    if !tools_list.is_empty() {
        body["tools"] = Value::Array(tools_list);
        if has_func_decls {
            body["toolConfig"] = json!({"functionCallingConfig": {"mode": "AUTO"}});
        }
    }

    let effective_key = resolve_gemini_key(&req.api_key)?;

    let mut headers = HeaderMap::new();
    headers.insert("Content-Type", HeaderValue::from_static("application/json"));
    if let Ok(val) = HeaderValue::from_str(&effective_key) {
        headers.insert("x-goog-api-key", val);
    }

    let model_id = normalize_gemini_model(&req.model_id);
    let raw_base = req.endpoint_override.as_deref()
        .unwrap_or("https://generativelanguage.googleapis.com/v1beta");
    let base = raw_base.trim_end_matches('/');
    let endpoint = if base.ends_with("/models") {
        format!("{}/{}:streamGenerateContent?alt=sse", base, model_id)
    } else {
        format!("{}/models/{}:streamGenerateContent?alt=sse", base, model_id)
    };

    Ok((endpoint, body, headers))
}

pub fn parse_direct_gemini_sse(data: &str) -> Vec<StreamChunkPayload> {
    let mut events = Vec::new();
    let val: Value = match serde_json::from_str(data) {
        Ok(v) => v,
        Err(_) => return events,
    };

    if let Some(err_obj) = val.get("error") {
        let msg = err_obj.get("message").and_then(|m| m.as_str()).unwrap_or("Unknown Gemini API error");
        let code = err_obj.get("code").and_then(|c| c.as_i64()).unwrap_or(0);
        let status = err_obj.get("status").and_then(|s| s.as_str()).unwrap_or("");
        let formatted = if !status.is_empty() {
            format!("Google AI Studio error ({} - {}): {}", code, status, msg)
        } else {
            format!("Google AI Studio error ({}): {}", code, msg)
        };
        events.push(StreamChunkPayload::error(formatted));
        return events;
    }

    let candidates = val.get("candidates").and_then(|c| c.as_array());
    let first_candidate = candidates.and_then(|arr| arr.first());

    if let Some(cand) = first_candidate {
        // Grounding Metadata
        if let Some(grounding) = cand.get("groundingMetadata") {
            if let Some(queries) = grounding.get("webSearchQueries").and_then(|q| q.as_array()) {
                let q_list: Vec<String> = queries.iter().filter_map(|v| v.as_str().map(|s| format!("\"{}\"", s))).collect();
                if !q_list.is_empty() {
                    events.push(StreamChunkPayload::thinking(format!("Grounding with Google Search: {}", q_list.join(", "))));
                }
            }
        }

        if let Some(parts) = cand.get("content").and_then(|c| c.get("parts")).and_then(|p| p.as_array()) {
            for part in parts {
                let is_thought = part.get("thought").and_then(|t| t.as_bool()).unwrap_or(false);
                if is_thought {
                    if let Some(text) = part.get("text").and_then(|t| t.as_str()) {
                        events.push(StreamChunkPayload::thinking(text.to_string()));
                    }
                } else if let Some(text) = part.get("text").and_then(|t| t.as_str()) {
                    events.push(StreamChunkPayload::text(text.to_string()));
                }

                if let Some(func_call) = part.get("functionCall") {
                    let name = func_call.get("name").and_then(|n| n.as_str()).unwrap_or_default().to_string();
                    let call_id = func_call.get("id").and_then(|i| i.as_str()).unwrap_or(&name).to_string();
                    let args = func_call.get("args").cloned().unwrap_or(json!({}));
                    let mut start_payload = StreamChunkPayload::tool_start(call_id, name);
                    if let Some(s) = part.get("thoughtSignature").or_else(|| func_call.get("thoughtSignature")).and_then(|s| s.as_str()) {
                        start_payload.metadata = Some(json!({ "thoughtSignature": s }));
                    }
                    events.push(start_payload);
                    events.push(StreamChunkPayload::tool_args(args.to_string()));
                    events.push(StreamChunkPayload::tool_complete());
                }
            }
        }

        if let Some(finish_reason) = cand.get("finishReason").and_then(|f| f.as_str()) {
            if finish_reason == "SAFETY" {
                events.push(StreamChunkPayload::error("Response generation was stopped by Google AI Studio safety filters.".to_string()));
            } else if finish_reason == "RECITATION" {
                events.push(StreamChunkPayload::error("Response generation was stopped due to recitation policy.".to_string()));
            }
        }
    }

    if let Some(usage) = val.get("usageMetadata") {
        let pt = usage.get("promptTokenCount").and_then(|t| t.as_u64()).unwrap_or(0) as u32;
        let ct = usage.get("candidatesTokenCount").and_then(|t| t.as_u64()).unwrap_or(0) as u32;
        let tt = usage.get("totalTokenCount").and_then(|t| t.as_u64()).unwrap_or((pt + ct) as u64) as u32;
        events.push(StreamChunkPayload::usage(pt, ct, tt));
    }

    events
}

pub async fn execute_direct_gemini_stream(
    req: &UnifiedRequest,
) -> Result<tokio::sync::mpsc::Receiver<Result<StreamChunkPayload, String>>, String> {
    let (url, body, headers) = build_direct_request(req)?;

    let mut attempts = 0;
    const MAX_RETRIES: usize = 2;

    let resp = loop {
        attempts += 1;
        let resp_res = GEMINI_DIRECT_CLIENT
            .post(&url)
            .headers(headers.clone())
            .json(&body)
            .send()
            .await;

        match resp_res {
            Ok(resp) => {
                let status = resp.status();
                if status.is_success() {
                    break resp;
                }

                // If 429 (Rate Limit) or 503 (High Demand), evaluate retry delay with exponential backoff
                if status.as_u16() == 429 || status.as_u16() == 503 {
                    let body_text = resp.text().await.unwrap_or_default();
                    if attempts <= MAX_RETRIES {
                        if let Some(secs) = parse_retry_seconds(&body_text) {
                            if secs <= 12.0 {
                                let delay_ms = (secs * 1000.0).ceil() as u64 + 200;
                                tokio::time::sleep(tokio::time::Duration::from_millis(delay_ms)).await;
                                continue;
                            }
                        } else {
                            let delay_ms = (1000 * attempts as u64) + 500;
                            tokio::time::sleep(tokio::time::Duration::from_millis(delay_ms)).await;
                            continue;
                        }
                    }
                    return Err(format_gemini_error(status, &body_text));
                }

                let body_text = resp.text().await.unwrap_or_default();
                return Err(format_gemini_error(status, &body_text));
            }
            Err(e) => {
                if attempts <= MAX_RETRIES && (e.is_connect() || e.is_timeout()) {
                    tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
                    continue;
                }
                return Err(format!("Direct Google AI Studio connection error: {}", e));
            }
        }
    };

    let (tx, rx) = tokio::sync::mpsc::channel(256);

    tauri::async_runtime::spawn(async move {
        let byte_stream = resp
            .bytes_stream()
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e));
        let stream_reader = StreamReader::new(byte_stream);
        let mut lines = BufReader::with_capacity(64 * 1024, stream_reader).lines();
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
                                    let events = parse_direct_gemini_sse(payload);
                                    if !events.is_empty() {
                                        for ev in events {
                                            let is_err = ev.error.is_some();
                                            if tx.send(Ok(ev)).await.is_err() { break 'outer; }
                                            if is_err { break 'outer; }
                                        }
                                    } else {
                                        if !buffer.is_empty() { buffer.push('\n'); }
                                        buffer.push_str(payload);
                                    }
                                }
                            } else if trimmed.is_empty() && !buffer.is_empty() {
                                let data = buffer.trim().to_string();
                                buffer.clear();
                                for ev in parse_direct_gemini_sse(&data) {
                                    let is_err = ev.error.is_some();
                                    if tx.send(Ok(ev)).await.is_err() { break 'outer; }
                                    if is_err { break 'outer; }
                                }
                            }
                        }
                        Ok(None) => {
                            if !buffer.is_empty() {
                                let data = buffer.trim().to_string();
                                for ev in parse_direct_gemini_sse(&data) {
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

/// Checks API key validity for Gemini with 60-second in-memory caching
pub async fn check_quota(api_key: Option<String>) -> Result<QuotaResponse, String> {
    let key = match api_key {
        Some(explicit) => {
            let trimmed = explicit.trim();
            if trimmed.is_empty() {
                return Ok(QuotaResponse {
                    status: "invalid".to_string(),
                    valid: false,
                    provider: "gemini".to_string(),
                    message: "Google Gemini API key cannot be empty".to_string(),
                });
            }
            trimmed.to_string()
        }
        None => match resolve_gemini_key("") {
            Ok(k) => k,
            Err(e) => {
                return Ok(QuotaResponse {
                    status: "no-key".to_string(),
                    valid: false,
                    provider: "gemini".to_string(),
                    message: e,
                });
            }
        },
    };

    if let Some(err) = validate_key_format("gemini", &key) {
        return Ok(QuotaResponse {
            status: "invalid".to_string(),
            valid: false,
            provider: "gemini".to_string(),
            message: err,
        });
    }

    let cache_key = format!("gemini:{}", key);
    if let Ok(cache) = KEY_VALIDATION_CACHE.lock() {
        if let Some((valid, timestamp)) = cache.get(&cache_key) {
            if timestamp.elapsed() < std::time::Duration::from_secs(60) {
                return Ok(QuotaResponse {
                    status: if *valid { "ok".into() } else { "invalid".into() },
                    valid: *valid,
                    provider: "gemini".into(),
                    message: if *valid {
                        "Google API key is valid.".into()
                    } else {
                        "Google API key appears invalid.".into()
                    },
                });
            }
        }
    }

    let url = format!("https://generativelanguage.googleapis.com/v1beta/models?key={}", key);
    let resp = GEMINI_DIRECT_CLIENT.get(&url).send().await;
    let (valid, message) = match resp {
        Ok(r) => {
            let s = r.status();
            if s.is_success() {
                (true, "Google API key is valid.".to_string())
            } else if s.as_u16() == 429 {
                (true, "Google API key is active (rate limit reached).".to_string())
            } else if s.as_u16() == 400 || s.as_u16() == 403 {
                (false, "Google API key appears invalid. Check aistudio.google.com.".to_string())
            } else {
                (false, format!("Google API key validation returned status {}.", s.as_u16()))
            }
        }
        Err(e) => (false, format!("Network connection to Google Gemini failed: {}", e)),
    };

    if let Ok(mut cache) = KEY_VALIDATION_CACHE.lock() {
        cache.insert(cache_key, (valid, std::time::Instant::now()));
    }

    Ok(QuotaResponse {
        status: if valid { "ok".into() } else { "invalid".into() },
        valid,
        provider: "gemini".into(),
        message,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_gemini_model() {
        assert_eq!(normalize_gemini_model("gemini/gemini-3.8-flash"), "gemini-3.8-flash");
        assert_eq!(normalize_gemini_model("models/gemini-3.7-flash"), "gemini-3.7-flash");
        assert_eq!(normalize_gemini_model("gemma-4-31b-it"), "gemma-4-31b-it");
        assert_eq!(normalize_gemini_model("gemma-4-26b-a4b-it"), "gemma-4-26b-a4b-it");
        assert_eq!(normalize_gemini_model("gemma-4-31b"), "gemma-4-31b-it");
        assert_eq!(normalize_gemini_model("gemma-4-26b"), "gemma-4-26b-a4b-it");
    }

    #[test]
    fn test_sanitize_gemini_37_minimal_clamped_to_low() {
        let req = UnifiedRequest {
            provider: "gemini".to_string(),
            endpoint_override: None,
            model_id: "gemini-3.7-flash".to_string(),
            messages: vec![UnifiedMessage::user("test")],
            system_instruction: None,
            api_key: "key".to_string(),
            temperature: Some(0.7),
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
            reasoning_enabled: Some(true),
            thinking_level: Some("minimal".to_string()),
            context_window: None,
            capabilities: None,
            tool_choice: None,
            web_search_enabled: false,
            agent_mode: None,
            grammar: None,
        };

        let sanitized = sanitize_gemini_request(&req);
        // Minimal must be clamped to low to prevent upstream 400 Bad Request
        assert_eq!(sanitized.thinking_level.as_deref(), Some("low"));
    }

    #[test]
    fn test_sanitize_gemini_36_strips_sampling_overrides() {
        let req = UnifiedRequest {
            provider: "gemini".to_string(),
            endpoint_override: None,
            model_id: "gemini-3.6-flash".to_string(),
            messages: vec![UnifiedMessage::user("test")],
            system_instruction: None,
            api_key: "key".to_string(),
            temperature: Some(0.9),
            max_tokens: None,
            top_p: Some(0.95),
            top_k: Some(40),
            repeat_penalty: None,
            presence_penalty: Some(0.5),
            frequency_penalty: Some(0.5),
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

        let sanitized = sanitize_gemini_request(&req);
        // Sampling overrides must be None for 3.6
        assert!(sanitized.temperature.is_none());
        assert!(sanitized.top_p.is_none());
        assert!(sanitized.top_k.is_none());
        assert!(sanitized.presence_penalty.is_none());
        assert!(sanitized.frequency_penalty.is_none());
    }

    #[test]
    fn test_sanitize_gemini_35_upgrades_tools_to_medium() {
        let req = UnifiedRequest {
            provider: "gemini".to_string(),
            endpoint_override: None,
            model_id: "gemini-3.5-flash-lite".to_string(),
            messages: vec![UnifiedMessage::user("test")],
            system_instruction: None,
            api_key: "key".to_string(),
            temperature: None,
            max_tokens: None,
            top_p: None,
            top_k: None,
            repeat_penalty: None,
            presence_penalty: None,
            frequency_penalty: None,
            event_name: None,
            tools: Some(json!([{"function": {"name": "test_tool"}}])),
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

        let sanitized = sanitize_gemini_request(&req);
        // Tool chains must upgrade to medium
        assert_eq!(sanitized.thinking_level.as_deref(), Some("medium"));
        assert_eq!(sanitized.reasoning_enabled, Some(true));
    }

    #[test]
    fn test_sanitize_gemma_4_injects_cot_directive_and_strips_thinking_level() {
        let req = UnifiedRequest {
            provider: "gemini".to_string(),
            endpoint_override: None,
            model_id: "gemma-4-31b".to_string(),
            messages: vec![UnifiedMessage::user("Solve math")],
            system_instruction: Some("Be helpful".to_string()),
            api_key: "key".to_string(),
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
            reasoning_enabled: Some(true),
            thinking_level: Some("high".to_string()),
            context_window: None,
            capabilities: None,
            tool_choice: None,
            web_search_enabled: false,
            agent_mode: None,
            grammar: None,
        };

        let sanitized = sanitize_gemini_request(&req);
        // thinking_level and reasoning_effort must be stripped
        assert_eq!(sanitized.reasoning_enabled, Some(false));
        assert!(sanitized.thinking_level.is_none());
        // System instruction must contain CoT instruction
        let sys = sanitized.system_instruction.unwrap();
        assert!(sys.contains("<thought>"));
    }

    #[test]
    fn test_parse_retry_seconds() {
        let msg = "You exceeded your current quota... Please retry in 9.708689312s.";
        assert_eq!(parse_retry_seconds(msg), Some(9.708689312));

        let msg2 = "Please retry in 15s.";
        assert_eq!(parse_retry_seconds(msg2), Some(15.0));

        let msg3 = "Generic rate limit error";
        assert_eq!(parse_retry_seconds(msg3), None);
    }

    #[test]
    fn test_format_gemini_error_429() {
        let body = json!({
            "error": {
                "code": 429,
                "message": "Resource exhausted. Please retry in 5s.",
                "status": "RESOURCE_EXHAUSTED"
            }
        }).to_string();
        let formatted = format_gemini_error(reqwest::StatusCode::TOO_MANY_REQUESTS, &body);
        assert!(formatted.contains("Google AI Studio rate limit (429 - RESOURCE_EXHAUSTED)"));
    }

    #[test]
    fn test_sanitize_gemini_turns_merges_tool_responses_cleanly() {
        let messages = vec![
            UnifiedMessage::user("Please check status and calculate"),
            UnifiedMessage {
                role: "assistant".to_string(),
                content: json!("Calling tools..."),
                tool_calls: Some(json!([
                    {"id": "call_1", "type": "function", "function": {"name": "get_status", "arguments": "{}"}},
                    {"id": "call_2", "type": "function", "function": {"name": "calc", "arguments": "{}"}}
                ])),
                tool_call_id: None,
                name: None,
            },
            UnifiedMessage {
                role: "tool".to_string(),
                content: json!({"status": "ok"}),
                tool_calls: None,
                tool_call_id: Some("call_1".to_string()),
                name: Some("get_status".to_string()),
            },
            UnifiedMessage {
                role: "tool".to_string(),
                content: json!({"result": 42}),
                tool_calls: None,
                tool_call_id: Some("call_2".to_string()),
                name: Some("calc".to_string()),
            },
        ];

        let sanitized = sanitize_gemini_turns(messages);
        assert_eq!(sanitized.len(), 3); // user, assistant, merged tools
        assert_eq!(sanitized[2].role, "tool");
        let parts = sanitized[2].content.as_array().unwrap();
        assert_eq!(parts.len(), 2);
        assert_eq!(parts[0]["name"], "get_status");
        assert_eq!(parts[0]["tool_call_id"], "call_1");
        assert_eq!(parts[1]["name"], "calc");
        assert_eq!(parts[1]["tool_call_id"], "call_2");
    }

    #[test]
    fn test_parse_direct_gemini_sse_function_call_and_safety() {
        let sse_tool = r#"{"candidates":[{"content":{"parts":[{"functionCall":{"name":"web_search","args":{"q":"rust lang"},"id":"call_search_99"}}]},"finishReason":"STOP"}]}"#;
        let events = parse_direct_gemini_sse(sse_tool);
        assert_eq!(events.len(), 3); // tool_start, tool_args, tool_complete
        assert_eq!(events[0].event_type, "tool_start");
        assert_eq!(events[0].tool_call.as_ref().unwrap()["id"], "call_search_99");
        assert_eq!(events[0].name.as_deref(), Some("web_search"));

        let sse_safety = r#"{"candidates":[{"content":{"parts":[]},"finishReason":"SAFETY"}]}"#;
        let events_safety = parse_direct_gemini_sse(sse_safety);
        assert_eq!(events_safety.len(), 1);
        assert_eq!(events_safety[0].event_type, "error");
        assert!(events_safety[0].error.as_deref().unwrap().contains("safety filters"));
    }
}
