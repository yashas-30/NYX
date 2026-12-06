use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;

#[derive(Debug, Deserialize, Serialize, Clone, Default)]
pub struct UnifiedMessage {
    pub role: String,
    #[serde(default)]
    pub content: serde_json::Value,
    #[serde(default)]
    pub tool_calls: Option<serde_json::Value>,
    #[serde(default)]
    pub tool_call_id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
}

impl UnifiedMessage {
    pub fn user(content: impl Into<Value>) -> Self {
        Self {
            role: "user".to_string(),
            content: content.into(),
            ..Default::default()
        }
    }

    pub fn assistant(content: impl Into<Value>) -> Self {
        Self {
            role: "assistant".to_string(),
            content: content.into(),
            ..Default::default()
        }
    }

    pub fn system(content: impl Into<Value>) -> Self {
        Self {
            role: "system".to_string(),
            content: content.into(),
            ..Default::default()
        }
    }

    pub fn tool(tool_call_id: impl Into<String>, content: impl Into<Value>) -> Self {
        Self {
            role: "tool".to_string(),
            content: content.into(),
            tool_call_id: Some(tool_call_id.into()),
            ..Default::default()
        }
    }
}

/// Sanitizes a tool call ID.
/// If it contains `__thought__`, ensures the trailing thought signature is valid base64.
/// If malformed or empty base64, strips to the base ID to allow LiteLLM/Gemini to inject a valid dummy signature.
pub fn sanitize_tool_call_id(id: &str) -> String {
    let trimmed = id.trim();
    if trimmed.is_empty() {
        return "call_0".to_string();
    }
    if let Some((base, thought_sig)) = trimmed.split_once("__thought__") {
        let clean_sig = thought_sig.trim();
        if !clean_sig.is_empty()
            && base64::engine::general_purpose::STANDARD.decode(clean_sig).is_ok()
        {
            trimmed.to_string()
        } else {
            base.to_string()
        }
    } else {
        trimmed.to_string()
    }
}

fn parse_tool_call_item(item: &Value, fallback_idx: usize, id_map: &mut HashMap<String, String>) -> Option<Value> {
    let raw_id = item.get("id").and_then(|v| v.as_str()).unwrap_or("");
    let call_id = if raw_id.trim().is_empty() {
        format!("call_{}", fallback_idx)
    } else {
        raw_id.trim().to_string()
    };
    let sanitized_id = sanitize_tool_call_id(&call_id);
    if !raw_id.trim().is_empty() {
        id_map.insert(raw_id.trim().to_string(), sanitized_id.clone());
    }

    let name = item.get("function")
        .and_then(|f| f.get("name"))
        .and_then(|n| n.as_str())
        .or_else(|| item.get("name").and_then(|n| n.as_str()))
        .unwrap_or("tool")
        .trim();

    let args_val = item.get("function")
        .and_then(|f| f.get("arguments"))
        .or_else(|| item.get("arguments"))
        .or_else(|| item.get("input"));

    let args_str = match args_val {
        Some(Value::String(s)) => {
            let s_trimmed = s.trim();
            if s_trimmed.is_empty() {
                "{}".to_string()
            } else {
                s_trimmed.to_string()
            }
        }
        Some(val @ Value::Object(_)) | Some(val @ Value::Array(_)) => {
            serde_json::to_string(val).unwrap_or_else(|_| "{}".to_string())
        }
        _ => "{}".to_string(),
    };

    Some(json!({
        "id": sanitized_id,
        "type": "function",
        "function": {
            "name": name,
            "arguments": args_str
        }
    }))
}

fn normalize_user_content(content: &Value) -> Value {
    match content {
        Value::Array(arr) => {
            let is_image_item = |item: &Value| -> bool {
                let t = item.get("type").and_then(|v| v.as_str()).unwrap_or("");
                t == "image_url" || t == "image" || item.get("image_url").is_some() || item.get("image").is_some()
            };

            let has_image = arr.iter().any(is_image_item);
            if !has_image {
                let mut text_parts = Vec::new();
                for item in arr {
                    if let Some(t) = item.get("text").and_then(|v| v.as_str()) {
                        if !t.trim().is_empty() { text_parts.push(t); }
                    } else if let Some(c) = item.get("content").and_then(|v| v.as_str()) {
                        if !c.trim().is_empty() { text_parts.push(c); }
                    } else if let Some(s) = item.as_str() {
                        if !s.trim().is_empty() { text_parts.push(s); }
                    }
                }
                json!(text_parts.join("\n\n"))
            } else {
                let mut valid_blocks = Vec::new();
                for item in arr {
                    if is_image_item(item) {
                        let mut block = item.clone();
                        if let Some(url_str) = item.get("image_url").and_then(|u| u.as_str()) {
                            block = json!({ "type": "image_url", "image_url": { "url": url_str } });
                        } else if let Some(url_obj) = item.get("image_url").and_then(|u| u.get("url")).and_then(|u| u.as_str()) {
                            block = json!({ "type": "image_url", "image_url": { "url": url_obj } });
                        } else if let Some(img_data) = item.get("image").and_then(|i| i.as_str()) {
                            let url_str = if img_data.starts_with("data:") {
                                img_data.to_string()
                            } else {
                                format!("data:image/jpeg;base64,{}", img_data)
                            };
                            block = json!({ "type": "image_url", "image_url": { "url": url_str } });
                        }
                        valid_blocks.push(block);
                    } else if let Some(t) = item.get("text").and_then(|v| v.as_str()) {
                        valid_blocks.push(json!({"type": "text", "text": t}));
                    }
                }
                if valid_blocks.is_empty() {
                    json!("")
                } else {
                    json!(valid_blocks)
                }
            }
        }
        _ => content.clone(),
    }
}

/// Shared tool-message sanitizer used by both local and cloud inference.
/// Reconstructs OpenAI-compatible message formats from our internal UnifiedMessage array.
pub fn sanitize_messages_for_api(messages: &[UnifiedMessage]) -> Vec<Value> {
    let mut raw_sanitized: Vec<Value> = Vec::new();
    let mut system_contents: Vec<String> = Vec::new();
    let mut id_map: HashMap<String, String> = HashMap::new();

    for (msg_idx, m) in messages.iter().enumerate() {
        if m.role == "system" {
            let sys_text = match &m.content {
                Value::String(s) => s.trim().to_string(),
                Value::Object(obj) => obj.get("text").and_then(|v| v.as_str()).unwrap_or("").trim().to_string(),
                _ => m.content.to_string(),
            };
            if !sys_text.is_empty() && !system_contents.contains(&sys_text) {
                system_contents.push(sys_text);
            }
            continue;
        }

        // Assistant Message Handling
        if m.role == "assistant" {
            let mut tool_calls: Vec<Value> = Vec::new();
            let mut text_parts: Vec<String> = Vec::new();

            // 1. Check top-level tool_calls field
            if let Some(ref tc_val) = m.tool_calls {
                if let Some(arr) = tc_val.as_array() {
                    for (i, item) in arr.iter().enumerate() {
                        if let Some(parsed_tc) = parse_tool_call_item(item, i, &mut id_map) {
                            tool_calls.push(parsed_tc);
                        }
                    }
                } else if tc_val.is_object() {
                    if let Some(parsed_tc) = parse_tool_call_item(tc_val, 0, &mut id_map) {
                        tool_calls.push(parsed_tc);
                    }
                }
            }

            // 2. Check content array or string
            match &m.content {
                Value::Array(arr) => {
                    for (i, item) in arr.iter().enumerate() {
                        let item_type = item.get("type").and_then(|t| t.as_str());
                        if item_type == Some("text") {
                            if let Some(t) = item.get("text").and_then(|s| s.as_str()) {
                                if !t.trim().is_empty() {
                                    text_parts.push(t.to_string());
                                }
                            }
                        } else if item_type == Some("tool_call")
                            || item_type == Some("function")
                            || item_type == Some("tool_use")
                        {
                            if let Some(parsed_tc) = parse_tool_call_item(item, tool_calls.len() + i, &mut id_map) {
                                tool_calls.push(parsed_tc);
                            }
                        } else if let Some(s) = item.as_str() {
                            if !s.trim().is_empty() {
                                text_parts.push(s.to_string());
                            }
                        }
                    }
                }
                Value::String(s) => {
                    if !s.trim().is_empty() {
                        text_parts.push(s.clone());
                    }
                }
                _ => {}
            }

            if !tool_calls.is_empty() {
                let content_val = if text_parts.is_empty() {
                    Value::Null
                } else {
                    json!(text_parts.join("\n\n"))
                };
                raw_sanitized.push(json!({
                    "role": "assistant",
                    "content": content_val,
                    "tool_calls": tool_calls,
                }));
                continue;
            }

            // If assistant has no tool calls, emit normal content
            let content_val = if text_parts.is_empty() {
                m.content.clone()
            } else {
                json!(text_parts.join("\n\n"))
            };
            raw_sanitized.push(json!({
                "role": "assistant",
                "content": content_val,
            }));
            continue;
        }

        // Tool Message Handling
        if m.role == "tool" {
            let mut raw_id = m.tool_call_id.clone().unwrap_or_default();
            let mut name = m.name.clone().unwrap_or_default();
            let content_str: String;

            match &m.content {
                Value::Array(arr) => {
                    if let Some(item) = arr.first() {
                        if raw_id.is_empty() {
                            raw_id = item.get("tool_call_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        }
                        if name.is_empty() {
                            name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        }
                        let c = item.get("content");
                        content_str = match c {
                            Some(Value::String(s)) => s.clone(),
                            Some(v) => serde_json::to_string(v).unwrap_or_default(),
                            None => serde_json::to_string(item).unwrap_or_default(),
                        };
                    } else {
                        content_str = String::new();
                    }
                }
                Value::Object(obj) => {
                    if raw_id.is_empty() {
                        raw_id = obj.get("tool_call_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    }
                    if name.is_empty() {
                        name = obj.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    }
                    content_str = match obj.get("content") {
                        Some(Value::String(s)) => s.clone(),
                        Some(v) => serde_json::to_string(v).unwrap_or_default(),
                        None => serde_json::to_string(&m.content).unwrap_or_default(),
                    };
                }
                Value::String(s) => {
                    if raw_id.is_empty() {
                        if let Ok(parsed) = serde_json::from_str::<Value>(s) {
                            if let Some(id) = parsed.get("tool_call_id").and_then(|v| v.as_str()) {
                                raw_id = id.to_string();
                            }
                            if name.is_empty() {
                                if let Some(n) = parsed.get("name").and_then(|v| v.as_str()) {
                                    name = n.to_string();
                                }
                            }
                            if let Some(c) = parsed.get("content").and_then(|v| v.as_str()) {
                                content_str = c.to_string();
                            } else {
                                content_str = s.clone();
                            }
                        } else {
                            content_str = s.clone();
                        }
                    } else {
                        content_str = s.clone();
                    }
                }
                _ => {
                    content_str = m.content.to_string();
                }
            }

            // Resolve sanitized tool call ID
            let mut resolved_id = if let Some(mapped) = id_map.get(&raw_id) {
                mapped.clone()
            } else if !raw_id.trim().is_empty() {
                sanitize_tool_call_id(&raw_id)
            } else {
                String::new()
            };

            // If tool_call_id is still empty, match against preceding assistant message's tool calls
            if resolved_id.is_empty() {
                if let Some(last_ast) = raw_sanitized.iter().rfind(|x| x.get("role").and_then(|r| r.as_str()) == Some("assistant")) {
                    if let Some(calls) = last_ast.get("tool_calls").and_then(|t| t.as_array()) {
                        let matched = calls.iter().find(|c| {
                            if !name.is_empty() {
                                c.get("function").and_then(|f| f.get("name")).and_then(|n| n.as_str()) == Some(&name)
                            } else {
                                true
                            }
                        }).or_else(|| calls.first());

                        if let Some(c) = matched {
                            if let Some(id_str) = c.get("id").and_then(|i| i.as_str()) {
                                resolved_id = id_str.to_string();
                            }
                        }
                    }
                }
            }

            if resolved_id.is_empty() {
                resolved_id = format!("call_{}", msg_idx);
            }

            let mut tool_val = json!({
                "role": "tool",
                "tool_call_id": resolved_id,
                "content": content_str,
            });
            if !name.is_empty() {
                tool_val["name"] = json!(name);
            }
            raw_sanitized.push(tool_val);
            continue;
        }

        // User / Other Messages
        let is_empty = match &m.content {
            Value::String(s) => s.trim().is_empty(),
            Value::Null => true,
            Value::Array(a) => a.is_empty(),
            _ => false,
        };

        if !is_empty {
            let normalized_content = normalize_user_content(&m.content);
            raw_sanitized.push(json!({
                "role": m.role,
                "content": normalized_content,
            }));
        }
    }

    // Pass 2: Sequence & Orphan Validation
    // Ensure every assistant with tool_calls is followed by corresponding tool responses.
    // If orphaned in historical turns, clean it up so LiteLLM/Gemini never returns 400.
    let mut final_messages = Vec::new();
    let mut i = 0;
    while i < raw_sanitized.len() {
        let msg = &raw_sanitized[i];
        let role = msg.get("role").and_then(|r| r.as_str()).unwrap_or("");

        if role == "assistant" && msg.get("tool_calls").is_some() {
            let tool_calls = msg.get("tool_calls").and_then(|t| t.as_array()).cloned().unwrap_or_default();
            let mut tool_responses = Vec::new();
            let mut j = i + 1;
            while j < raw_sanitized.len() && raw_sanitized[j].get("role").and_then(|r| r.as_str()) == Some("tool") {
                tool_responses.push(raw_sanitized[j].clone());
                j += 1;
            }

            let has_all_tool_responses = !tool_calls.is_empty() && tool_responses.len() >= tool_calls.len();

            if has_all_tool_responses || !tool_responses.is_empty() {
                // Keep assistant message + tool responses
                final_messages.push(msg.clone());
                let existing_ids: std::collections::HashSet<String> = tool_responses
                    .iter()
                    .filter_map(|tr| tr.get("tool_call_id").and_then(|id| id.as_str()).map(|s| s.to_string()))
                    .collect();

                final_messages.extend(tool_responses);

                for tc in &tool_calls {
                    let tc_id = tc.get("id").and_then(|id| id.as_str()).unwrap_or("");
                    if !tc_id.is_empty() && !existing_ids.contains(tc_id) {
                        final_messages.push(json!({
                            "role": "tool",
                            "tool_call_id": tc_id,
                            "content": "Tool execution completed."
                        }));
                    }
                }
                i = j;
                continue;
            } else {
                // Orphaned tool calls in an old history turn without tool responses!
                let content_opt = msg.get("content");
                let has_text = content_opt.map_or(false, |c| !c.is_null() && c.as_str().map_or(true, |s| !s.trim().is_empty()));

                if has_text {
                    // Turn it into a clean text assistant message by stripping orphaned tool_calls
                    let mut cleaned_ast = msg.clone();
                    if let Some(obj) = cleaned_ast.as_object_mut() {
                        obj.remove("tool_calls");
                    }
                    final_messages.push(cleaned_ast);
                } else {
                    // No text: keep message and synthesize tool responses for each call
                    final_messages.push(msg.clone());
                    for tc in &tool_calls {
                        let tc_id = tc.get("id").and_then(|id| id.as_str()).unwrap_or("call_0");
                        final_messages.push(json!({
                            "role": "tool",
                            "tool_call_id": tc_id,
                            "content": "Tool execution completed."
                        }));
                    }
                }
                i = j;
                continue;
            }
        } else {
            final_messages.push(msg.clone());
            i += 1;
        }
    }

    // Ensure trailing assistant messages with empty/whitespace content are popped
    while let Some(last) = final_messages.last() {
        if last.get("role").and_then(|r| r.as_str()) == Some("assistant") {
            let has_content = last.get("content").map_or(false, |c| !c.is_null() && c.as_str().map_or(true, |s| !s.trim().is_empty()));
            let has_tools = last.get("tool_calls").map_or(false, |t| t.as_array().map_or(false, |a| !a.is_empty()));
            if !has_content && !has_tools {
                final_messages.pop();
            } else {
                break;
            }
        } else {
            break;
        }
    }

    // Strip leading orphaned tool messages (e.g. from context budgeting truncation).
    // Cloud APIs (NVIDIA NIM, OpenRouter, OpenAI) return a 400 error if the first conversation turn is a tool response.
    while let Some(first) = final_messages.first() {
        if first.get("role").and_then(|r| r.as_str()) == Some("tool") {
            final_messages.remove(0);
        } else {
            break;
        }
    }

    // Insert unified system message at top if present
    if !system_contents.is_empty() {
        let combined_system = system_contents.join("\n\n");
        final_messages.insert(0, json!({"role": "system", "content": combined_system}));
    }

    final_messages
}

/// Per-model capability flags — populated by the frontend based on the selected model definition.
/// Used by LuciferOrchestrator to gate tool injection and execution.
#[derive(Debug, Deserialize, Serialize, Clone, Default)]
pub struct ModelCapabilities {
    #[serde(default)]
    pub vision: bool,
    #[serde(default)]
    pub audio: bool,
    #[serde(default)]
    pub voice: bool,
    #[serde(default)]
    pub image_gen: bool,
    #[serde(default)]
    pub tool_calling: bool,
    #[serde(default)]
    pub reasoning: bool,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct UnifiedRequest {
    pub provider: String,
    #[serde(default)]
    pub endpoint_override: Option<String>,
    pub model_id: String,
    pub messages: Vec<UnifiedMessage>,
    #[serde(default)]
    pub system_instruction: Option<String>,
    pub api_key: String,
    #[serde(default)]
    pub temperature: Option<f32>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub top_p: Option<f32>,
    #[serde(default)]
    pub top_k: Option<u32>,
    #[serde(default)]
    pub repeat_penalty: Option<f32>,
    #[serde(default)]
    pub presence_penalty: Option<f32>,
    #[serde(default)]
    pub frequency_penalty: Option<f32>,
    #[serde(default)]
    pub event_name: Option<String>,
    #[serde(default)]
    pub tools: Option<Value>,
    #[serde(default)]
    pub response_format: Option<Value>,
    #[serde(default)]
    pub stop: Option<Vec<String>>,
    #[serde(default)]
    pub execution_mode: Option<String>,
    #[serde(default)]
    pub reasoning_enabled: Option<bool>,
    #[serde(default)]
    pub thinking_level: Option<String>,
    /// Actual context window the llama-server was started with.
    /// When set, local_inference uses this for history budgeting instead of
    /// the conservative 8 192-token fallback, preventing premature message drops
    /// on 32K / 128K models.  0 or None = fall back to 8 192.
    #[serde(default)]
    pub context_window: Option<u32>,
    /// Model capability flags sent from frontend model registry.
    #[serde(default)]
    pub capabilities: Option<ModelCapabilities>,
    /// OpenAI-compatible tool_choice override ("none", "auto", or specific function).
    #[serde(default)]
    pub tool_choice: Option<Value>,
    /// When true, Lucifer will automatically pre-fetch live web search results before generating a
    /// response (if the intent requires it). When false (default), search only fires if the user
    /// explicitly calls the web_search tool via a tool call in the model output.
    #[serde(default)]
    pub web_search_enabled: bool,
    /// When true (default), full Lucifer agent orchestration is active.
    /// When false, prompts go directly to the model without agentic routing or persona overhead.
    #[serde(default)]
    pub agent_mode: Option<bool>,
    /// Optional GBNF grammar string forwarded to llama-server for logit-constrained
    /// (grammar-constrained) generation. When set, llama-server forces every sampled
    /// token to satisfy the supplied BNF grammar, enabling sub-30ms structured intent
    /// routing via Gemma 4 E2B without relying on post-hoc JSON parsing.
    #[serde(default)]
    pub grammar: Option<String>,
}

/// Full stream event payload sent to the frontend via Tauri IPC channel.
#[derive(Serialize, Clone)]
pub struct StreamChunkPayload {
    #[serde(rename = "type")]
    pub event_type: String, // "text" | "thinking" | "tool_start" | "tool_call" |
                            // "tool_call_complete" | "tool_result" | "done" | "error"
    pub content: Option<String>,
    pub done: Option<bool>,
    pub error: Option<String>,
    pub tool_call: Option<Value>,
    pub name: Option<String>,
    pub result: Option<Value>,
    pub metadata: Option<Value>,
}

impl StreamChunkPayload {
    pub fn text(content: String) -> Self {
        Self { event_type: "text".into(), content: Some(content),
               done: Some(false), error: None, tool_call: None,
               name: None, result: None, metadata: None }
    }
    pub fn thinking(content: String) -> Self {
        Self { event_type: "thinking".into(), content: Some(content),
               done: Some(false), error: None, tool_call: None,
               name: None, result: None, metadata: None }
    }
    pub fn tool_start(id: String, name: String) -> Self {
        Self { event_type: "tool_start".into(), content: None,
               done: Some(false), error: None,
               tool_call: Some(json!({"id": id})),
               name: Some(name), result: None, metadata: None }
    }
    pub fn tool_start_with_meta(id: String, name: String, metadata: Option<Value>) -> Self {
        Self { event_type: "tool_start".into(), content: None,
               done: Some(false), error: None,
               tool_call: Some(json!({"id": id})),
               name: Some(name), result: None, metadata }
    }
    pub fn tool_args(args: String) -> Self {
        Self { event_type: "tool_call".into(), content: Some(args),
               done: Some(false), error: None, tool_call: None,
               name: None, result: None, metadata: None }
    }
    pub fn tool_complete() -> Self {
        Self { event_type: "tool_call_complete".into(), content: None,
               done: Some(false), error: None, tool_call: None,
               name: None, result: None, metadata: None }
    }
    pub fn done() -> Self {
        Self { event_type: "done".into(), content: None, done: Some(true),
               error: None, tool_call: None, name: None, result: None,
               metadata: None }
    }
    pub fn error(msg: String) -> Self {
        Self { event_type: "error".into(), content: None, done: Some(true),
               error: Some(msg), tool_call: None, name: None, result: None,
               metadata: None }
    }
    pub fn usage(prompt_tokens: u32, completion_tokens: u32, total_tokens: u32) -> Self {
        Self { event_type: "usage".into(), content: None, done: Some(false),
               error: None, tool_call: None, name: None, result: None,
               metadata: Some(json!({
                   "prompt_tokens": prompt_tokens,
                   "completion_tokens": completion_tokens,
                   "total_tokens": total_tokens
               })) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sanitize_tool_call_id_valid_and_invalid_thought() {
        assert_eq!(sanitize_tool_call_id("call_123"), "call_123");
        assert_eq!(sanitize_tool_call_id(""), "call_0");

        // Invalid base64 in thought signature -> stripped
        assert_eq!(sanitize_tool_call_id("call_123__thought__invalid!@#$"), "call_123");
        assert_eq!(sanitize_tool_call_id("call_123__thought__"), "call_123");

        // Valid base64 in thought signature -> preserved
        let valid_b64 = base64::engine::general_purpose::STANDARD.encode("valid_signature");
        let id_with_valid = format!("call_123__thought__{}", valid_b64);
        assert_eq!(sanitize_tool_call_id(&id_with_valid), id_with_valid);
    }

    #[test]
    fn test_sanitize_tool_calling_turn_matching_ids() {
        let messages = vec![
            UnifiedMessage::user("What is the weather?"),
            UnifiedMessage {
                role: "assistant".to_string(),
                content: Value::Null,
                tool_calls: Some(json!([{
                    "id": "call_abc",
                    "type": "function",
                    "function": {
                        "name": "get_weather",
                        "arguments": "{\"location\":\"Paris\"}"
                    }
                }])),
                ..Default::default()
            },
            UnifiedMessage {
                role: "tool".to_string(),
                content: json!("Sunny, 20C"),
                tool_call_id: Some("call_abc".to_string()),
                name: Some("get_weather".to_string()),
                ..Default::default()
            },
        ];

        let sanitized = sanitize_messages_for_api(&messages);
        assert_eq!(sanitized.len(), 3);
        assert_eq!(sanitized[0]["role"], "user");
        assert_eq!(sanitized[1]["role"], "assistant");
        assert_eq!(sanitized[1]["tool_calls"][0]["id"], "call_abc");
        assert_eq!(sanitized[2]["role"], "tool");
        assert_eq!(sanitized[2]["tool_call_id"], "call_abc");
        assert_eq!(sanitized[2]["content"], "Sunny, 20C");
    }

    #[test]
    fn test_sanitize_empty_tool_call_id_recovery() {
        let messages = vec![
            UnifiedMessage::user("Search query"),
            UnifiedMessage {
                role: "assistant".to_string(),
                content: Value::Null,
                tool_calls: Some(json!([{
                    "id": "call_search_1",
                    "type": "function",
                    "function": {
                        "name": "web_search",
                        "arguments": "{\"q\":\"NYX\"}"
                    }
                }])),
                ..Default::default()
            },
            UnifiedMessage {
                role: "tool".to_string(),
                content: json!("Search results here"),
                tool_call_id: Some("".to_string()),
                name: Some("web_search".to_string()),
                ..Default::default()
            },
        ];

        let sanitized = sanitize_messages_for_api(&messages);
        assert_eq!(sanitized.len(), 3);
        assert_eq!(sanitized[2]["role"], "tool");
        assert_eq!(sanitized[2]["tool_call_id"], "call_search_1");
    }

    #[test]
    fn test_sanitize_leading_orphaned_tool_messages_stripped() {
        let messages = vec![
            UnifiedMessage::tool("call_old_1", "Result from truncated turn"),
            UnifiedMessage::tool("call_old_2", "Result 2"),
            UnifiedMessage::user("Hello after truncation"),
        ];

        let sanitized = sanitize_messages_for_api(&messages);
        assert_eq!(sanitized.len(), 1);
        assert_eq!(sanitized[0]["role"], "user");
        assert_eq!(sanitized[0]["content"], "Hello after truncation");
    }

    #[test]
    fn test_sanitize_orphaned_historical_tool_calls_cleanup() {
        let messages = vec![
            UnifiedMessage::user("Previous request"),
            UnifiedMessage {
                role: "assistant".to_string(),
                content: json!("Here is what I found previously."),
                tool_calls: Some(json!([{
                    "id": "old_call",
                    "type": "function",
                    "function": { "name": "search", "arguments": "{}" }
                }])),
                ..Default::default()
            },
            UnifiedMessage::user("Follow up request"),
        ];

        let sanitized = sanitize_messages_for_api(&messages);
        assert_eq!(sanitized.len(), 3);
        assert_eq!(sanitized[1]["role"], "assistant");
        assert!(sanitized[1].get("tool_calls").is_none());
        assert_eq!(sanitized[1]["content"], "Here is what I found previously.");
        assert_eq!(sanitized[2]["role"], "user");
    }
}

