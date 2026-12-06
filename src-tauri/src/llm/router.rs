// ─────────────────────────────────────────────────────────────────────────────
// NYX — Dynamic Intent Classifier & Task Dispatcher
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};
use crate::llm::gateway::{DynamicModelRegistry, LiveQuotaLedger};
use tauri::AppHandle;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum PrimaryIntent {
    DirectChat,
    AutonomousCoding,
    DiagramGeneration,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MediaDecision {
    pub include_images: bool,
    #[serde(default)]
    pub image_search_queries: Vec<String>,
    pub include_youtube: bool,
    #[serde(default)]
    pub youtube_search_queries: Vec<String>,
    #[serde(default)]
    pub media_relevance_rationale: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RouteDecision {
    pub intent: PrimaryIntent,
    pub needs_web_search: bool,
    pub search_depth: u8, // 0 = none, 1 = quick factual, 2 = multi-step deep research
    pub media_requirements: MediaDecision,
    pub target_diagram_format: Option<String>, // "mermaid", "d2", etc.
    pub extracted_core_query: String,
}

impl Default for RouteDecision {
    fn default() -> Self {
        Self {
            intent: PrimaryIntent::DirectChat,
            needs_web_search: false,
            search_depth: 0,
            media_requirements: MediaDecision {
                include_images: false,
                image_search_queries: vec![],
                include_youtube: false,
                youtube_search_queries: vec![],
                media_relevance_rationale: "Default chat routing".to_string(),
            },
            target_diagram_format: None,
            extracted_core_query: String::new(),
        }
    }
}

/// Returns direct chat routing deterministically with zero agentic supervisor overhead
pub async fn classify_intent_dynamically(
    _app: &AppHandle,
    user_prompt: &str,
    _registry: &DynamicModelRegistry,
    _ledger: &LiveQuotaLedger,
    _api_key_override: Option<&str>,
) -> Result<RouteDecision, String> {
    let final_decision = RouteDecision {
        intent: PrimaryIntent::DirectChat,
        needs_web_search: false,
        search_depth: 0,
        extracted_core_query: user_prompt.to_string(),
        ..Default::default()
    };
    Ok(final_decision)
}

