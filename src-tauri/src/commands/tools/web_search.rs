// ─────────────────────────────────────────────────────────────────────────────
// NYX — Web Search Orchestrator & Multi-Engine Intelligence
// ─────────────────────────────────────────────────────────────────────────────

use std::sync::LazyLock;
use std::time::Duration;
use super::cache::{HTTP_CLIENT, SEARCH_CACHE, CachedSearchResult, insert_bounded_cache};
use super::scraper::fetch_page_content;
use super::media_search::{execute_duckduckgo_image_search, execute_duckduckgo_video_search};

#[derive(Debug, Clone, Default)]
pub struct QueryIntent {
    pub temporal: bool,
    pub weather_city: Option<String>,
    pub scientific: bool,
    pub github_query: Option<String>,
    pub arxiv_query: Option<String>,
    pub stock_ticker: Option<String>,
    pub news_query: bool,
    pub skip_search: bool,
}

pub fn classify_query(q: &str) -> QueryIntent {
    static WEATHER_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)(?:weather|temperature|forecast|rain|sunny|humidity|wind)\s+(?:in|at|for|near)?\s+([\w\s]+?)(?:\?|$)").unwrap()
    });
    static TEMPORAL_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)\b(?:latest|recent|today|current|now|2025|2026|breaking|live|right now|this week|this month|news about|just released|just announced|this year)\b").unwrap()
    });
    static SCIENCE_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)\b(?:research paper|arxiv|study|published|journal|doi|preprint|scientific paper|machine learning paper|ai paper)\b").unwrap()
    });
    static GITHUB_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)\b(?:github|repository|repo|open.?source|crate|npm package|pypi)\b").unwrap()
    });
    static STOCK_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)\b(?:stock price|share price|market cap|ticker|nasdaq|nyse|\$[A-Z]{1,5}|price of [A-Z]{1,5})\b").unwrap()
    });
    static NEWS_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)\b(?:news|headlines|breaking|happened|update on|latest on|what happened|announcement)\b").unwrap()
    });
    static SKIP_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)^\s*(?:hi|hello|hey|greetings|howdy|yo|sup|thanks|thank you|good\s+(?:morning|afternoon|evening)|who are you|what are you|what can you do|how are you|test|ping|help|calculate|compute|what is \d|\d+\s*[+\-\*/]|write (?:a |the )?code|translate to|convert \d)").unwrap()
    });

    let mut intent = QueryIntent::default();

    if let Some(cap) = WEATHER_RE.captures(q) {
        let city = cap.get(1).map(|m| m.as_str().trim().to_string()).unwrap_or_default();
        if !city.is_empty() {
            intent.weather_city = Some(city);
            intent.temporal = true;
        }
    }

    if TEMPORAL_RE.is_match(q) {
        intent.temporal = true;
    }

    if SCIENCE_RE.is_match(q) {
        intent.scientific = true;
        let arxiv_terms: String = q.split_whitespace()
            .filter(|w| !matches!(w.to_lowercase().as_str(),
                "research" | "paper" | "papers" | "arxiv" | "study" | "find" | "show" | "get" | "the" | "a" | "an"))
            .collect::<Vec<_>>()
            .join(" ");
        if !arxiv_terms.is_empty() {
            intent.arxiv_query = Some(arxiv_terms);
        }
    }

    if GITHUB_RE.is_match(q) {
        let terms: String = q.split_whitespace()
            .filter(|w| !matches!(w.to_lowercase().as_str(),
                "github" | "repo" | "repository" | "find" | "show" | "the" | "a" | "an" | "best" | "top" | "open" | "source"))
            .collect::<Vec<_>>()
            .join(" ");
        if !terms.is_empty() {
            intent.github_query = Some(terms);
        }
        intent.temporal = true;
    }

    if STOCK_RE.is_match(q) {
        static TICKER_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
            regex::Regex::new(r"\$?\b([A-Z]{1,5})\b").unwrap()
        });
        if let Some(cap) = TICKER_RE.captures(q) {
            intent.stock_ticker = Some(cap.get(1).map(|m| m.as_str().to_string()).unwrap_or_default());
        }
        intent.temporal = true;
    }

    if NEWS_RE.is_match(q) {
        intent.news_query = true;
        intent.temporal = true;
    }

    if SKIP_RE.is_match(q) && q.split_whitespace().count() < 10 {
        intent.skip_search = true;
    }

    intent
}

#[allow(dead_code)]
pub fn bm25_score(query: &str, document: &str) -> f32 {
    let k1: f32 = 1.5;
    let b: f32 = 0.75;
    let avg_doc_len: f32 = 100.0;

    let doc_words: Vec<&str> = document.split_whitespace().collect();
    let doc_len = doc_words.len() as f32;

    static SHORT_WHITELIST: LazyLock<std::collections::HashSet<&'static str>> = LazyLock::new(|| {
        ["us", "uk", "eu", "ai", "ml", "db", "io", "os", "ip", "pr", "ca", "va", "un", "qa", "who", "ceo", "potus"].into_iter().collect()
    });

    let query_terms: Vec<String> = query.split_whitespace()
        .map(|w| w.to_lowercase().trim_matches(|c: char| !c.is_alphanumeric()).to_string())
        .filter(|w| w.len() >= 3 || SHORT_WHITELIST.contains(w.as_str()))
        .collect();

    if query_terms.is_empty() || doc_words.is_empty() {
        return 0.0;
    }

    let doc_lower = document.to_lowercase();
    let mut score: f32 = 0.0;

    for term in &query_terms {
        let tf = doc_words.iter()
            .filter(|w| w.to_lowercase().trim_matches(|c: char| !c.is_alphanumeric()) == *term)
            .count() as f32;

        let idf = if doc_lower.contains(term.as_str()) { 2.3_f32 } else { 0.0_f32 };
        let normalized_tf = (tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b + b * doc_len / avg_doc_len));
        score += idf * normalized_tf;
    }

    let clean_query_lower = query.to_lowercase().trim_end_matches('?').to_string();
    if doc_lower.contains(&clean_query_lower) {
        score += 3.0;
    }

    (score / 10.0_f32).min(1.0)
}

pub fn decontextualize_query(raw_query: &str) -> String {
    let mut text = raw_query.trim();

    if text.starts_with("/web") {
        text = text.trim_start_matches("/web").trim();
    } else if text.starts_with("/search") {
        text = text.trim_start_matches("/search").trim();
    } else if text.starts_with("/deep") {
        text = text.trim_start_matches("/deep").trim();
    } else if text.starts_with("/image") {
        text = text.trim_start_matches("/image").trim();
    } else if text.starts_with("/img") {
        text = text.trim_start_matches("/img").trim();
    }

    static GREETING_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)^(?:hello|hi|hey|greetings|good\s+(?:morning|afternoon|evening)|yo|sup)[\s,!.:\-]*").unwrap()
    });

    if let Some(mat) = GREETING_RE.find(text) {
        let stripped = text[mat.end()..].trim();
        if !stripped.is_empty() {
            text = stripped;
        }
    }

    // Strip politeness and imperative artifact generation commands (e.g. "create a pie chart for ...")
    static ARTIFACT_PREFIX_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)^(?:(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:create|generate|make|draw|build|write|plot|render|design)\s+(?:an?\s+)?(?:pie\s*chart|donut\s*chart|bar\s*(?:chart|graph)|line\s*(?:chart|graph)|chart|diagram|flowchart|architecture\s*diagram|visual|graphic|presentation|slides?|slide\s*deck|ppt|table|comparison\s*table|matrix|python\s*script|script|code|svg)\s*(?:of|for|about|showing|depicting|illustrating|regarding|with)?\s*").unwrap()
    });

    if let Some(mat) = ARTIFACT_PREFIX_RE.find(text) {
        let stripped = text[mat.end()..].trim();
        if !stripped.is_empty() {
            text = stripped;
        }
    }

    static PREFIX_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)^(?:(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:search\s+(?:the\s+)?web\s+for|search\s+online\s+for|search\s+for|google\s+for|look\s*up\s+online|find\s+(?:out\s+)?about|tell\s+me\s+about|tell\s+me|give\s+me\s+(?:images?|photos?|pictures?)\s+of|show\s+me\s+(?:images?|photos?|pictures?)\s+of|show\s+me|images?\s+of|photos?\s+of|pictures?\s+of|draw\s+(?:an?\s+)?image\s+of|generate\s+(?:an?\s+)?image\s+of|visualize|deep\s+research\s+on|research\s+(?:about|on)?)\s*").unwrap()
    });

    if let Some(mat) = PREFIX_RE.find(text) {
        let stripped = text[mat.end()..].trim();
        if !stripped.is_empty() {
            text = stripped;
        }
    }

    // Strip subordinate conversational instructions (e.g. "and it should also show on each country what are the majority religions")
    static SUBORDINATE_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)\s+(?:and\s+)?(?:it\s+should|it\s+must|make\s+sure\s+to|be\s+sure\s+to|ensure\s+to|please\s+include|also\s+show|and\s+show|and\s+tell\s+me|and\s+also\s+how|and\s+how|and\s+explain)[\s\S]*$").unwrap()
    });

    if let Some(mat) = SUBORDINATE_RE.find(text) {
        let stripped = text[..mat.start()].trim();
        if stripped.len() >= 6 {
            text = stripped;
        }
    }

    static SUFFIX_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)\s+(?:in\s+detail|in\s+full\s+detail|explained\s+in\s+detail|for\s+me|please|with\s+images|with\s+photos|and\s+show\s+images|and\s+show\s+photos|and\s+pictures)[?.!]*$").unwrap()
    });

    let cleaned = SUFFIX_RE.replace(text, "").trim().to_string();
    let final_clean = if cleaned.is_empty() { text.to_string() } else { cleaned };

    // Cap token count and length for web search engine reliability
    let tokens: Vec<&str> = final_clean.split_whitespace().collect();
    if tokens.len() > 12 {
        tokens[..12].join(" ")
    } else if final_clean.len() > 120 {
        final_clean.chars().take(120).collect()
    } else {
        final_clean
    }
}

pub fn decode_html_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&nbsp;", " ")
}

pub fn parse_duckduckgo_html(html: &str, num_results: usize) -> Vec<(String, String, String)> {
    let mut results = Vec::new();
    let mut seen_urls = std::collections::HashSet::new();
    let document = scraper::Html::parse_document(html);

    if let (Ok(result_sel), Ok(link_sel), Ok(snip_sel)) = (
        scraper::Selector::parse(".result, .web-result, .results_links"),
        scraper::Selector::parse(".result__a, .result__title a, a.result__url"),
        scraper::Selector::parse(".result__snippet, a.result__snippet, div.result__snippet"),
    ) {
        for result_el in document.select(&result_sel) {
            let link_el = match result_el.select(&link_sel).next() {
                Some(el) => el,
                None => continue,
            };

            let raw_url = link_el.value().attr("href").unwrap_or("");
            let raw_title: String = link_el.text().collect::<Vec<_>>().join(" ").trim().to_string();
            let title = decode_html_entities(&raw_title);

            if title.is_empty() || title.len() < 2 || title.contains("DuckDuckGo") {
                continue;
            }

            let real_url = if let Some(pos) = raw_url.find("uddg=") {
                let encoded = &raw_url[pos + 5..];
                let end_pos = encoded.find('&').unwrap_or(encoded.len());
                urlencoding::decode(&encoded[..end_pos]).unwrap_or(std::borrow::Cow::Borrowed(raw_url)).to_string()
            } else if raw_url.starts_with("http") && !raw_url.contains("duckduckgo.com") {
                raw_url.to_string()
            } else {
                continue;
            };

            if real_url.is_empty() || seen_urls.contains(&real_url) {
                continue;
            }

            let snippet = if let Some(snip_el) = result_el.select(&snip_sel).next() {
                let raw_snip: String = snip_el.text().collect::<Vec<_>>().join(" ").trim().to_string();
                decode_html_entities(&raw_snip)
            } else {
                title.clone()
            };

            seen_urls.insert(real_url.clone());
            results.push((title, real_url, snippet));
            if results.len() >= num_results {
                break;
            }
        }
    }

    if results.is_empty() {
        return parse_duckduckgo_lite(html, num_results);
    }

    results
}

pub fn parse_duckduckgo_lite(html: &str, num_results: usize) -> Vec<(String, String, String)> {
    let mut results = Vec::new();
    let mut seen_urls = std::collections::HashSet::new();
    let document = scraper::Html::parse_document(html);

    // 1. Zero-click info check (official summary / definition / infobox)
    if let (Ok(zc_link_sel), Ok(zc_desc_sel)) = (
        scraper::Selector::parse("table tr td a"),
        scraper::Selector::parse("table tr td"),
    ) {
        let text_lower = html.to_lowercase();
        if text_lower.contains("zero-click info") {
            let mut zc_url = String::new();
            let mut zc_title = String::new();
            for el in document.select(&zc_link_sel) {
                let href = el.value().attr("href").unwrap_or("");
                let text = el.text().collect::<Vec<_>>().join(" ").trim().to_string();
                if href.starts_with("http") && !href.contains("duckduckgo.com") && !text.is_empty() {
                    zc_url = href.to_string();
                    zc_title = decode_html_entities(&text);
                    break;
                }
            }
            if !zc_url.is_empty() {
                for el in document.select(&zc_desc_sel) {
                    let text = el.text().collect::<Vec<_>>().join(" ").trim().to_string();
                    if text.len() > 60 && !text.contains("Zero-click info") && !text.contains("DuckDuckGo") {
                        let snippet = decode_html_entities(&text);
                        seen_urls.insert(zc_url.clone());
                        results.push((zc_title, zc_url, snippet));
                        break;
                    }
                }
            }
        }
    }

    // 2. Web search results from DDG Lite table (a.result-link and td.result-snippet)
    if let (Ok(link_sel), Ok(snip_sel)) = (
        scraper::Selector::parse("a.result-link"),
        scraper::Selector::parse("td.result-snippet"),
    ) {
        let links: Vec<_> = document.select(&link_sel).collect();
        let snips: Vec<_> = document.select(&snip_sel).collect();

        for (i, link_el) in links.iter().enumerate() {
            let raw_url = link_el.value().attr("href").unwrap_or("");
            let raw_title: String = link_el.text().collect::<Vec<_>>().join(" ").trim().to_string();
            let title = decode_html_entities(&raw_title);

            if title.is_empty() || title.len() < 2 || title.contains("DuckDuckGo") {
                continue;
            }

            let real_url = if let Some(pos) = raw_url.find("uddg=") {
                let encoded = &raw_url[pos + 5..];
                let end_pos = encoded.find('&').unwrap_or(encoded.len());
                urlencoding::decode(&encoded[..end_pos]).unwrap_or(std::borrow::Cow::Borrowed(raw_url)).to_string()
            } else if raw_url.starts_with("http") && !raw_url.contains("duckduckgo.com") {
                raw_url.to_string()
            } else {
                continue;
            };

            if real_url.is_empty() || seen_urls.contains(&real_url) {
                continue;
            }

            let snippet = if let Some(snip_el) = snips.get(i) {
                let raw_snip: String = snip_el.text().collect::<Vec<_>>().join(" ").trim().to_string();
                decode_html_entities(&raw_snip)
            } else {
                title.clone()
            };

            seen_urls.insert(real_url.clone());
            results.push((title, real_url, snippet));
            if results.len() >= num_results {
                return results;
            }
        }
    }

    results
}

pub async fn fetch_google_news_rss(query: &str, limit: usize) -> Vec<(String, String, String)> {
    let url = format!(
        "https://news.google.com/rss/search?q={}&hl=en-US&gl=US&ceid=US:en",
        urlencoding::encode(query)
    );
    let mut results = Vec::new();
    if let Ok(Ok(resp)) = tokio::time::timeout(
        Duration::from_millis(4500),
        HTTP_CLIENT.get(&url)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
            .send()
    ).await {
        if resp.status().is_success() {
            if let Ok(xml) = resp.text().await {
                static ITEM_RE: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"(?s)<item>(.*?)</item>").unwrap());
                static TITLE_RE: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"(?s)<title>(.*?)</title>").unwrap());
                static LINK_RE: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"(?s)<link>(.*?)</link>").unwrap());
                static PUBDATE_RE: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"(?s)<pubDate>(.*?)</pubDate>").unwrap());
                static SOURCE_RE: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r#"(?s)<source[^>]*>(.*?)</source>"#).unwrap());

                for cap in ITEM_RE.captures_iter(&xml) {
                    if let Some(item) = cap.get(1).map(|m| m.as_str()) {
                        let title = TITLE_RE.captures(item).and_then(|c| c.get(1)).map(|m| decode_html_entities(m.as_str().trim())).unwrap_or_default();
                        let link = LINK_RE.captures(item).and_then(|c| c.get(1)).map(|m| m.as_str().trim().to_string()).unwrap_or_default();
                        let pub_date = PUBDATE_RE.captures(item).and_then(|c| c.get(1)).map(|m| m.as_str().trim()).unwrap_or("");
                        let source = SOURCE_RE.captures(item).and_then(|c| c.get(1)).map(|m| decode_html_entities(m.as_str().trim())).unwrap_or_default();

                        if !title.is_empty() && !link.is_empty() {
                            let snippet = if !pub_date.is_empty() && !source.is_empty() {
                                format!("Published: {} by {}. {}", pub_date, source, title)
                            } else if !source.is_empty() {
                                format!("Source: {}. {}", source, title)
                            } else {
                                title.clone()
                            };
                            results.push((title, link, snippet));
                            if results.len() >= limit {
                                break;
                            }
                        }
                    }
                }
            }
        }
    }
    results
}

pub async fn fetch_wikipedia_summary(query: &str) -> Option<(String, String, String)> {
    let clean_term = query.trim().trim_end_matches('?');
    if clean_term.is_empty() {
        return None;
    }

    // Step 1: Query OpenSearch API to resolve exact Wikipedia article title
    let search_url = format!(
        "https://en.wikipedia.org/w/api.php?action=opensearch&search={}&limit=1&namespace=0&format=json",
        urlencoding::encode(clean_term)
    );

    let search_resp = tokio::time::timeout(
        Duration::from_millis(2500),
        HTTP_CLIENT.get(&search_url)
            .header("User-Agent", "NYX-AI-Desktop/1.0 (https://github.com/yashas-30/NYX; nyx@nyx.app)")
            .send()
    ).await.ok()?.ok()?;

    if !search_resp.status().is_success() {
        return None;
    }

    let search_json = search_resp.json::<serde_json::Value>().await.ok()?;
    let titles = search_json.get(1)?.as_array()?;
    let best_title = titles.first()?.as_str()?;
    if best_title.is_empty() {
        return None;
    }

    // Step 2: Fetch structured page summary from Wikipedia REST v1 API
    let summary_url = format!(
        "https://en.wikipedia.org/api/rest_v1/page/summary/{}",
        urlencoding::encode(best_title)
    );

    let sum_resp = tokio::time::timeout(
        Duration::from_millis(2500),
        HTTP_CLIENT.get(&summary_url)
            .header("User-Agent", "NYX-AI-Desktop/1.0 (https://github.com/yashas-30/NYX; nyx@nyx.app)")
            .send()
    ).await.ok()?.ok()?;

    if !sum_resp.status().is_success() {
        return None;
    }

    let sum_json = sum_resp.json::<serde_json::Value>().await.ok()?;
    let extract = sum_json.get("extract")?.as_str()?.trim();
    let page_url = sum_json.get("content_urls")
        .and_then(|cu| cu.get("desktop"))
        .and_then(|d| d.get("page"))
        .and_then(|p| p.as_str())
        .unwrap_or("");
    let display_title = sum_json.get("title").and_then(|t| t.as_str()).unwrap_or(best_title);

    if !extract.is_empty() && !page_url.is_empty() {
        Some((
            format!("{} (Wikipedia)", display_title),
            page_url.to_string(),
            extract.to_string(),
        ))
    } else {
        None
    }
}

pub fn calculate_domain_authority_score(url: &str) -> f32 {
    let lower = url.to_lowercase();
    let host = lower
        .split("://")
        .nth(1)
        .unwrap_or(&lower)
        .split('/')
        .next()
        .unwrap_or("");

    // Only recognize structural government or educational TLDs if requested;
    // ZERO hardcoded domain names (no hardcoded Wikipedia, BBC, Reuters, etc.)
    if host.ends_with(".gov") || host.contains(".gov.") || host.ends_with(".mil") {
        return 3.0;
    }
    if host.ends_with(".edu") || host.contains(".edu.") || host.contains(".ac.") {
        return 2.0;
    }

    0.0
}

pub async fn fetch_duckduckgo_results(
    query: &str,
    limit: usize,
    timeframe: Option<&str>,
) -> Vec<(String, String, String)> {
    let df_param = timeframe.and_then(|tf| {
        let lower = tf.to_lowercase();
        match lower.as_str() {
            "d" | "day" | "past_day" => Some("d"),
            "w" | "week" | "past_week" => Some("w"),
            "m" | "month" | "past_month" => Some("m"),
            "y" | "year" | "past_year" => Some("y"),
            _ => None,
        }
    });

    let q_ddg = query.to_string();
    let df_clone = df_param.map(|s| s.to_string());
    let ddg_fut = async move {
        let mut post_body = format!("q={}&kl=us-en", urlencoding::encode(&q_ddg));
        if let Some(ref df) = df_clone {
            post_body.push_str(&format!("&df={}", df));
        }

        // Primary: DuckDuckGo HTML endpoint with date filtering
        if let Ok(Ok(resp)) = tokio::time::timeout(
            Duration::from_millis(5000),
            HTTP_CLIENT.post("https://html.duckduckgo.com/html/")
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
                .header("Content-Type", "application/x-www-form-urlencoded")
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .header("Origin", "https://html.duckduckgo.com")
                .header("Referer", "https://html.duckduckgo.com/")
                .body(post_body.clone())
                .send()
        ).await {
            if resp.status().is_success() {
                if let Ok(html) = resp.text().await {
                    let parsed = parse_duckduckgo_html(&html, limit * 2);
                    if !parsed.is_empty() {
                        return parsed;
                    }
                }
            }
        }

        // Resilient Fallback: DuckDuckGo Lite endpoint
        if let Ok(Ok(resp)) = tokio::time::timeout(
            Duration::from_millis(5000),
            HTTP_CLIENT.post("https://lite.duckduckgo.com/lite/")
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
                .header("Content-Type", "application/x-www-form-urlencoded")
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .header("Origin", "https://lite.duckduckgo.com")
                .header("Referer", "https://lite.duckduckgo.com/")
                .body(post_body)
                .send()
        ).await {
            if resp.status().is_success() {
                if let Ok(html) = resp.text().await {
                    let parsed = parse_duckduckgo_lite(&html, limit * 2);
                    if !parsed.is_empty() {
                        return parsed;
                    }
                }
            }
        }
        Vec::new()
    };

    let q_bing = query.to_string();
    let bing_fut = async move {
        let bing_url = format!("https://www.bing.com/search?q={}&count=20", urlencoding::encode(&q_bing));
        if let Ok(Ok(resp)) = tokio::time::timeout(
            Duration::from_millis(5000),
            HTTP_CLIENT.get(&bing_url)
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
                .header("Accept-Language", "en-US,en;q=0.9")
                .send()
        ).await {
            if resp.status().is_success() {
                if let Ok(html) = resp.text().await {
                    let document = scraper::Html::parse_document(&html);
                    let mut results = Vec::new();
                    let mut seen = std::collections::HashSet::new();

                    if let (Ok(block_sel), Ok(link_sel), Ok(snip_sel)) = (
                        scraper::Selector::parse("li.b_algo, .b_algo"),
                        scraper::Selector::parse("h2 a, .b_title a"),
                        scraper::Selector::parse("p, .b_caption p, .b_snippet"),
                    ) {
                        for block in document.select(&block_sel) {
                            if let Some(link_el) = block.select(&link_sel).next() {
                                let url = link_el.value().attr("href").unwrap_or("").to_string();
                                let raw_title: String = link_el.text().collect::<Vec<_>>().join(" ").trim().to_string();
                                let title = decode_html_entities(&raw_title);

                                let snippet = if let Some(snip_el) = block.select(&snip_sel).next() {
                                    let raw_snip: String = snip_el.text().collect::<Vec<_>>().join(" ").trim().to_string();
                                    decode_html_entities(&raw_snip)
                                } else {
                                    title.clone()
                                };

                                if url.starts_with("http") && !url.contains("bing.com") && !url.contains("microsoft.com") && !seen.contains(&url) && !title.is_empty() {
                                    seen.insert(url.clone());
                                    results.push((title, url, snippet));
                                    if results.len() >= limit * 2 { break; }
                                }
                            }
                        }
                    }
                    return results;
                }
            }
        }
        Vec::new()
    };

    let q_news = query.to_string();
    let news_fut = async move {
        fetch_google_news_rss(&q_news, limit).await
    };

    let (ddg_res, bing_res, news_res) = tokio::join!(ddg_fut, bing_fut, news_fut);

    // Reciprocal Rank Fusion (RRF, k = 60) across search sources
    let mut rrf_scores: std::collections::HashMap<String, f32> = std::collections::HashMap::new();
    let mut item_meta: std::collections::HashMap<String, (String, String)> = std::collections::HashMap::new();

    let engine_lists = vec![ddg_res, bing_res, news_res];
    for list in engine_lists {
        for (rank, (title, url, snippet)) in list.into_iter().enumerate() {
            if url.is_empty() || title.is_empty() {
                continue;
            }
            let score = 1.0 / (60.0 + rank as f32);
            *rrf_scores.entry(url.clone()).or_insert(0.0) += score;
            item_meta.entry(url.clone()).or_insert((title, snippet));
        }
    }

    let mut ranked_candidates: Vec<(String, f32)> = rrf_scores.into_iter().collect();
    ranked_candidates.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    let mut combined = Vec::new();
    for (url, _score) in ranked_candidates {
        if let Some((title, snippet)) = item_meta.remove(&url) {
            combined.push((title, url, snippet));
            if combined.len() >= limit * 3 {
                break;
            }
        }
    }

    combined
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct SectionalTopicPlan {
    pub section_title: String,
    pub photo_query: String,
    pub video_query: Option<String>,
    pub source_preference: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ModelQueryPlan {
    pub intent: Option<String>,
    pub requires_search: Option<bool>,
    pub web_search_query: String,
    pub deep_research_queries: Vec<String>,
    pub photo_search_query: String,
    pub video_search_query: String,
    pub audio_music_query: Option<String>,
    pub sectional_topics: Option<Vec<SectionalTopicPlan>>,
    pub primary_subject: String,
    pub domain_category: String,
    pub source_preference: Option<String>,
    pub response_style: Option<String>,
    pub target_depth: Option<String>,
}

#[tauri::command]
pub async fn generate_search_queries_with_model(
    app: tauri::AppHandle,
    prompt: String,
    provider: Option<String>,
    model_id: Option<String>,
    api_key: Option<String>,
) -> Vec<String> {
    let prov = provider.unwrap_or_else(|| "nyx-native".to_string());
    let is_local = prov == "nyx-native" || prov.contains("local");
    let model = model_id.unwrap_or_else(|| if is_local { "local-default".to_string() } else { "gemini-3.5-flash-lite".to_string() });
    let key = api_key.unwrap_or_default();

    let planner_prompt = format!(
        "User Prompt: \"{}\"\n\n\
        Analyze this prompt and output 3 to 5 targeted search query strings needed to get full, accurate data from actual websites to answer this prompt completely.\n\
        Output ONLY a valid JSON array of strings: [\"search term 1\", \"search term 2\", \"search term 3\"] with no markdown code fences or extra text.",
        prompt
    );

    let req = crate::llm::types::UnifiedRequest {
        provider: prov,
        endpoint_override: None,
        model_id: model,
        messages: vec![crate::llm::types::UnifiedMessage::user(planner_prompt)],
        system_instruction: Some(
            "You are an expert Web Search Planner. Output ONLY valid JSON array of search query strings."
                .to_string(),
        ),
        api_key: key,
        temperature: Some(0.2),
        max_tokens: Some(1024),
        event_name: None,
        tools: None,
        response_format: None,
        stop: None,
        repeat_penalty: None,
        presence_penalty: None,
        frequency_penalty: None,
        top_k: None,
        top_p: None,
        execution_mode: Some("chat".to_string()),
        reasoning_enabled: None,
        thinking_level: None,
        context_window: None,
        capabilities: None,
        tool_choice: None,
        web_search_enabled: false,
        agent_mode: None,
        grammar: None,
    };

    if let Ok(mut rx) = crate::llm::execute_any_stream(&app, &req).await {
        let mut full_text = String::new();
        while let Some(msg) = rx.recv().await {
            if let Ok(payload) = msg {
                if payload.event_type == "text" {
                    if let Some(c) = payload.content {
                        full_text.push_str(&c);
                    }
                }
            }
        }

        let trimmed = full_text.trim();
        let array_str = if let (Some(s), Some(e)) = (trimmed.find('['), trimmed.rfind(']')) {
            if s < e { &trimmed[s..=e] } else { trimmed }
        } else {
            trimmed
                .trim_start_matches("```json")
                .trim_start_matches("```")
                .trim_end_matches("```")
                .trim()
        };

        if let Ok(queries) = serde_json::from_str::<Vec<String>>(array_str) {
            let valid: Vec<String> = queries.into_iter().filter(|q| !q.trim().is_empty()).collect();
            if !valid.is_empty() {
                return valid;
            }
        }
    }

    vec![decontextualize_query(&prompt)]
}

#[tauri::command]
pub async fn generate_intelligent_query_plan_command(
    app: tauri::AppHandle,
    prompt: String,
    provider: Option<String>,
    model_id: Option<String>,
    api_key: Option<String>,
) -> ModelQueryPlan {
    let prov = provider.unwrap_or_else(|| "nyx-native".to_string());
    let is_local = prov == "nyx-native" || prov.contains("local");
    let model = model_id.unwrap_or_else(|| if is_local { "local-default".to_string() } else { "gemini-3.5-flash-lite".to_string() });
    let key = api_key.unwrap_or_default();

    let planner_prompt = format!(
        r#"Analyze this user prompt: "{}"

Decompose this inquiry into specialized execution instructions and high-accuracy web search vectors:
1. "intent": One of "fictional_lore", "factual_overview", "historical_biography", "code_engineering", "deep_research", "conversational".
2. "requires_search": true if prompt requires real-time facts, current news, recent data, or external references; false for pure reasoning, common knowledge, or greeting.
3. "web_search_query": Clean, high-precision search query for web search engines. Strip conversational prefixes and focus on key terms.
4. "deep_research_queries": Array of 3 to 4 ORTHOGONAL search queries covering foundational origins, key story/technical arcs, benchmarks, or implementations.
5. "photo_search_query": Exact named entity or specific subject query for DuckDuckGo & Bing Web Image search.
6. "video_search_query": Dynamic motion, action, or cinematic timelapse query for video footage.
7. "audio_music_query": Atmospheric soundtrack, ambient soundscape, or musical mood query for background audio.
8. "sectional_topics": Array of 3 to 5 distinct subtopics for response headings with sharp subtopic image queries.
9. "primary_subject": The exact named entity or core subject.
10. "domain_category": One of "technology", "science", "automotive", "space", "nature", "business", "history", "entertainment", "general".
11. "target_depth": "exhaustive" for multi-part breakdowns, research, lore, or architectural guides; "concise" for simple factual questions.

Output ONLY a valid JSON object matching this exact schema:
{{
  "intent": "...",
  "requires_search": true,
  "web_search_query": "...",
  "deep_research_queries": ["...", "...", "..."],
  "photo_search_query": "...",
  "video_search_query": "...",
  "audio_music_query": "...",
  "sectional_topics": [
    {{ "section_title": "...", "photo_query": "..." }}
  ],
  "primary_subject": "...",
  "domain_category": "...",
  "target_depth": "exhaustive"
}}"#,
        prompt
    );

    let req = crate::llm::types::UnifiedRequest {
        provider: prov,
        endpoint_override: None,
        model_id: model,
        messages: vec![crate::llm::types::UnifiedMessage::user(planner_prompt)],
        system_instruction: Some("Output ONLY valid JSON matching the requested schema.".to_string()),
        api_key: key,
        temperature: Some(0.1),
        max_tokens: Some(1024),
        event_name: None,
        tools: None,
        response_format: None,
        stop: None,
        repeat_penalty: None,
        presence_penalty: None,
        frequency_penalty: None,
        top_k: None,
        top_p: None,
        execution_mode: Some("chat".to_string()),
        reasoning_enabled: None,
        thinking_level: None,
        context_window: None,
        capabilities: None,
        tool_choice: None,
        web_search_enabled: false,
        agent_mode: None,
        grammar: None,
    };

    if let Ok(mut rx) = crate::llm::execute_any_stream(&app, &req).await {
        let mut full_text = String::new();
        while let Some(msg) = rx.recv().await {
            if let Ok(payload) = msg {
                if payload.event_type == "text" {
                    if let Some(c) = payload.content {
                        full_text.push_str(&c);
                    }
                }
            }
        }

        let trimmed = full_text.trim();
        let obj_str = if let (Some(s), Some(e)) = (trimmed.find('{'), trimmed.rfind('}')) {
            if s < e { &trimmed[s..=e] } else { trimmed }
        } else {
            trimmed
                .trim_start_matches("```json")
                .trim_start_matches("```")
                .trim_end_matches("```")
                .trim()
        };

        if let Ok(plan) = serde_json::from_str::<ModelQueryPlan>(obj_str) {
            if !plan.web_search_query.trim().is_empty() {
                return plan;
            }
        }
    }

    let raw_clean = prompt
        .replace(['?', '!', '"', '`', '#', '*', ';', ':'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");

    let primary = if raw_clean.len() > 100 {
        raw_clean.chars().take(100).collect::<String>()
    } else {
        raw_clean.clone()
    };

    let sub_parts: Vec<String> = prompt
        .split(|c| c == ',' || c == ';' || c == '?' || c == '.' || c == '\n')
        .map(|s| s.trim())
        .filter(|s| s.len() > 4)
        .map(|s| s.to_string())
        .collect();

    let sub_queries = if sub_parts.len() >= 2 {
        sub_parts.into_iter().take(4).collect()
    } else {
        vec![primary.clone()]
    };

    let sectional_topics = sub_queries.iter().map(|q| SectionalTopicPlan {
        section_title: q.clone(),
        photo_query: q.clone(),
        video_query: None,
        source_preference: Some("all".to_string()),
    }).collect();

    ModelQueryPlan {
        intent: Some("factual_overview".to_string()),
        requires_search: Some(true),
        web_search_query: primary.clone(),
        deep_research_queries: sub_queries,
        photo_search_query: primary.clone(),
        video_search_query: primary.clone(),
        audio_music_query: Some(primary.clone()),
        sectional_topics: Some(sectional_topics),
        primary_subject: primary,
        domain_category: "general".to_string(),
        source_preference: Some("all".to_string()),
        response_style: Some("textbook".to_string()),
        target_depth: Some("exhaustive".to_string()),
    }
}

#[tauri::command]
pub async fn search_web_command(
    query: String,
    num_results: Option<usize>,
    search_provider: Option<String>,
    api_key: Option<String>,
    category: Option<String>,
    include_domains: Option<Vec<String>>,
    timeframe: Option<String>,
) -> Result<String, String> {
    match tokio::time::timeout(
        Duration::from_secs(18),
        search_web_internal(
            query,
            num_results,
            search_provider,
            api_key,
            category,
            include_domains,
            timeframe,
        ),
    )
    .await
    {
        Ok(res) => res,
        Err(_) => {
            tracing::warn!("[search_web_command] Overall search execution timed out after 18s");
            Ok("Web search timed out. Proceeding with conversation.".to_string())
        }
    }
}

async fn search_web_internal(
    query: String,
    num_results: Option<usize>,
    search_provider: Option<String>,
    api_key: Option<String>,
    category: Option<String>,
    include_domains: Option<Vec<String>>,
    timeframe: Option<String>,
) -> Result<String, String> {
    let search_provider = search_provider.unwrap_or_else(|| "duckduckgo".to_string());
    let limit = num_results.unwrap_or(5);
    let cleaned_query = decontextualize_query(&query);
    let mut intent = classify_query(&cleaned_query);

    if let Some(ref cat) = category {
        if cat.eq_ignore_ascii_case("news") {
            intent.news_query = true;
            intent.temporal = true;
        }
    }
    if let Some(ref tf) = timeframe {
        if !tf.eq_ignore_ascii_case("all") && !tf.is_empty() {
            intent.temporal = true;
        }
    }

    if intent.skip_search {
        return Ok(String::new());
    }

    // Always search fresh: do not return stale cached searches from previous queries
    let cache_key = format!("{}:{}:{}:{:?}", search_provider, limit, cleaned_query.to_lowercase(), category);

    let mut tavily_failed = false;
    let mut tavily_result = String::new();
    if search_provider == "tavily" {
        if let Some(key) = api_key.as_ref().filter(|k| !k.trim().is_empty()) {
            match HTTP_CLIENT.post("https://api.tavily.com/search")
                .header("Authorization", format!("Bearer {}", key))
                .json(&serde_json::json!({
                    "query": cleaned_query,
                    "max_results": limit,
                    "include_raw_content": false,
                    "search_depth": if intent.temporal { "advanced" } else { "basic" }
                }))
                .send()
                .await
            {
                Ok(res) if res.status().is_success() => {
                    if let Ok(data) = res.json::<serde_json::Value>().await {
                        if let Some(results) = data["results"].as_array() {
                            let mut formatted = Vec::new();
                            for (idx, r) in results.iter().enumerate() {
                                let title = r["title"].as_str().unwrap_or("").to_string();
                                let url = r["url"].as_str().unwrap_or("").to_string();
                                let content = r["content"].as_str().unwrap_or("").to_string();
                                if !title.is_empty() && !url.is_empty() {
                                    formatted.push(format!("[Source {}] {}\nURL: {}\nContent: {}", idx + 1, title, url, content));
                                }
                            }
                            if !formatted.is_empty() {
                                tavily_result = formatted.join("\n\n");
                            } else {
                                tavily_failed = true;
                            }
                        } else { tavily_failed = true; }
                    } else { tavily_failed = true; }
                }
                _ => { tavily_failed = true; }
            }
        } else { tavily_failed = true; }
    } else {
        tavily_failed = true;
    }

    if search_provider == "tavily" && !tavily_failed && !tavily_result.is_empty() {
        let result = tavily_result;
        insert_bounded_cache(&SEARCH_CACHE, cache_key, CachedSearchResult { content: result.clone(), timestamp: std::time::Instant::now() }, 50);
        return Ok(result);
    }

    // Weather routing: Open-Meteo
    if let Some(ref city) = intent.weather_city.clone() {
        let city_clone = city.clone();
        let geo_url = format!("https://geocoding-api.open-meteo.com/v1/search?name={}&count=1&language=en&format=json", urlencoding::encode(&city_clone));
        if let Ok(geo_resp) = HTTP_CLIENT.get(&geo_url).send().await {
            if let Ok(geo_json) = geo_resp.json::<serde_json::Value>().await {
                if let Some(loc) = geo_json["results"].get(0) {
                    let lat = loc["latitude"].as_f64().unwrap_or(0.0);
                    let lon = loc["longitude"].as_f64().unwrap_or(0.0);
                    let country = loc["country"].as_str().unwrap_or("");
                    let weather_url = format!(
                        "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&current_weather=true&hourly=temperature_2m,relativehumidity_2m,precipitation,windspeed_10m&forecast_days=1",
                        lat, lon
                    );
                    if let Ok(wx_resp) = HTTP_CLIENT.get(&weather_url).send().await {
                        if let Ok(wx_json) = wx_resp.json::<serde_json::Value>().await {
                            let cw = &wx_json["current_weather"];
                            let temp = cw["temperature"].as_f64().unwrap_or(0.0);
                            let windspeed = cw["windspeed"].as_f64().unwrap_or(0.0);
                            let is_day = cw["is_day"].as_i64().unwrap_or(1);
                            let weather_desc = match cw["weathercode"].as_i64().unwrap_or(0) {
                                0 => "Clear sky",
                                1..=3 => "Partly cloudy",
                                45 | 48 => "Foggy",
                                51..=67 => "Rainy/Drizzle",
                                71..=77 => "Snowy",
                                80..=82 => "Rain showers",
                                85 | 86 => "Snow showers",
                                95..=99 => "Thunderstorm",
                                870 => "Variable",
                                _ => "Variable",
                            };
                            let time_of_day = if is_day == 1 { "daytime" } else { "nighttime" };
                            let weather_text = format!(
                                "[Source 1] Live Weather in {}, {}\nURL: https://open-meteo.com\nContent: Current weather in {} as of {} (UTC): {}°C, {}. Wind speed: {} km/h. It is currently {}.",
                                city_clone, country,
                                city_clone,
                                chrono::Utc::now().format("%Y-%m-%d %H:%M"),
                                temp, weather_desc, windspeed, time_of_day
                            );
                            let result = weather_text;
                            SEARCH_CACHE.insert(cache_key, CachedSearchResult { content: result.clone(), timestamp: std::time::Instant::now() });
                            return Ok(result);
                        }
                    }
                }
            }
        }
    }

    let wiki_fut = {
        let q = cleaned_query.clone();
        async move {
            fetch_wikipedia_summary(&q).await
        }
    };

    let ddg_instant_fut = {
        let q = cleaned_query.clone();
        async move {
            let url = format!("https://api.duckduckgo.com/?q={}&format=json&no_html=1&skip_disambig=1", urlencoding::encode(&q));
            if let Ok(resp) = HTTP_CLIENT.get(&url).send().await {
                if let Ok(json) = resp.json::<serde_json::Value>().await {
                    let abstract_text = json["AbstractText"].as_str().unwrap_or("").to_string();
                    let abstract_url = json["AbstractURL"].as_str().unwrap_or("").to_string();
                    let heading = json["Heading"].as_str().unwrap_or("").to_string();
                    if !abstract_text.is_empty() {
                        return Some((heading, abstract_url, abstract_text));
                    }
                }
            }
            None
        }
    };

    let ddg_html_fut = {
        let q = cleaned_query.clone();
        let candidate_limit = (limit * 3).max(30);
        let tf_str = timeframe.clone();
        async move {
            fetch_duckduckgo_results(&q, candidate_limit, tf_str.as_deref()).await
        }
    };

    let (ddg_results, instant_answer, wiki_answer) = tokio::join!(ddg_html_fut, ddg_instant_fut, wiki_fut);
    let mut parsed_items = ddg_results;

    if let Some((heading, abs_url, abs_text)) = instant_answer {
        if !heading.is_empty() && !abs_text.is_empty() {
            let url_not_dup = !parsed_items.iter().any(|(_, u, _)| u == &abs_url);
            if url_not_dup {
                parsed_items.insert(0, (heading, abs_url, abs_text));
            }
        }
    }

    if let Some((w_title, w_url, w_extract)) = wiki_answer {
        if !w_title.is_empty() && !w_extract.is_empty() {
            let url_not_dup = !parsed_items.iter().any(|(_, u, _)| u == &w_url);
            if url_not_dup {
                parsed_items.insert(0, (w_title, w_url, w_extract));
            }
        }
    }

    const AD_DOMAINS: &[&str] = &[
        "doubleclick.net", "googlesyndication.com", "adnxs.com",
        "adsrvr.org", "rubiconproject.com", "pubmatic.com",
        "taboola.com", "outbrain.com", "revcontent.com",
        "ads.yahoo.com", "bing.com/aclick", "googleadservices.com",
        "adservice.google", "ad.doubleclick", "adfarm.mediaplex.com",
    ];

    static SPONSORED_PREFIX_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"(?i)^(?:sponsored|ad|promoted|advertisement)\s*[·•\-\u2013:]+\s*").unwrap()
    });

    let result = if parsed_items.is_empty() {
        "No web search results found for query.".to_string()
    } else {
        let now = chrono::Utc::now();
        let date_str = now.format("%Y-%m-%d %H:%M UTC").to_string();
        let temporal_marker = if intent.temporal {
            format!("REAL-TIME SEARCH RESULTS (retrieved: {}) — Use this data; do NOT rely on pre-trained knowledge:\n\n", date_str)
        } else {
            format!("WEB SEARCH RESULTS (retrieved: {}):\n\n", date_str)
        };

        // Score candidates purely by natural search engine rank position + BM25 relevance
        // Zero hardcoded domain name whitelists or artificial favoritism
        let mut scored_candidates: Vec<(f32, String, String, String)> = Vec::new();

        for (rank_idx, (title, page_url, snippet)) in parsed_items.into_iter().enumerate() {
            if AD_DOMAINS.iter().any(|d| page_url.contains(d)) {
                continue;
            }

            let clean_snip = SPONSORED_PREFIX_RE
                .replace(&snippet, "")
                .chars()
                .take(2000)
                .collect::<String>();
            if clean_snip.trim().len() < 15 {
                continue;
            }

            let position_bonus = (6.0 - (rank_idx as f32 * 0.3)).max(0.0);
            let mut score = bm25_score(&cleaned_query, &format!("{} {}", title, clean_snip)) * 10.0 + position_bonus;
            score += calculate_domain_authority_score(&page_url);

            if let Some(ref domains) = include_domains {
                let lower_url = page_url.to_lowercase();
                if domains.iter().any(|d| lower_url.contains(&d.to_lowercase())) {
                    score += 25.0;
                }
            }

            if let Some(ref cat) = category {
                if cat.eq_ignore_ascii_case("official") && calculate_domain_authority_score(&page_url) > 0.0 {
                    score += 10.0;
                } else if cat.eq_ignore_ascii_case("news") && clean_snip.contains("Published:") {
                    score += 10.0;
                }
            }

            scored_candidates.push((score, title, page_url, clean_snip));
        }

        // Rank highest relevance + search rank candidates first
        scored_candidates.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

        let mut seen_domains = std::collections::HashSet::new();
        let mut candidate_sources: Vec<(String, String, String)> = Vec::new();

        for (_score, title, page_url, snippet) in scored_candidates {
            let domain = page_url
                .split("://")
                .nth(1)
                .unwrap_or(&page_url)
                .split('/')
                .next()
                .unwrap_or("")
                .to_string();
            if !domain.is_empty() && seen_domains.insert(domain) {
                candidate_sources.push((title, page_url, snippet));
            }
            if candidate_sources.len() >= limit {
                break;
            }
        }

        // Concurrently deep-scrape all top candidate websites into rich, clean Markdown (up to 20,000 chars each)
        // 7000ms timeout per page allows rich webpage contents to be completely retrieved without aborting
        let scrape_limit = limit.min(candidate_sources.len());
        let scrape_futs = candidate_sources.iter().take(scrape_limit).map(|(_, url, _)| {
            let u = url.clone();
            async move {
                tokio::time::timeout(Duration::from_millis(7000), fetch_page_content(&u, 20000))
                    .await
                    .ok()
                    .flatten()
            }
        });

        let images_fut = {
            let q = cleaned_query.clone();
            let wants_images = {
                let lq = q.to_lowercase();
                lq.contains("image") || lq.contains("photo") || lq.contains("picture") || lq.contains("wallpaper")
            };
            async move {
                if wants_images {
                    tokio::time::timeout(Duration::from_secs(3), execute_duckduckgo_image_search(&q, 4))
                        .await
                        .unwrap_or_default()
                } else {
                    Vec::new()
                }
            }
        };
        let videos_fut = {
            let q = cleaned_query.clone();
            let wants_video = {
                let lq = q.to_lowercase();
                lq.contains("video") || lq.contains("youtube")
            };
            async move {
                if wants_video {
                    tokio::time::timeout(Duration::from_secs(3), execute_duckduckgo_video_search(&q, 2))
                        .await
                        .unwrap_or_default()
                } else {
                    Vec::new()
                }
            }
        };
        let (scraped_docs, verified_images, verified_videos) = tokio::join!(
            futures::future::join_all(scrape_futs),
            images_fut,
            videos_fut,
        );

        let mut sources_text_vec = Vec::new();
        for (i, (title, page_url, snippet)) in candidate_sources.into_iter().enumerate() {
            let full_md = if i < scraped_docs.len() {
                scraped_docs[i].as_ref().filter(|doc| doc.trim().len() > 100)
            } else {
                None
            };

            if let Some(md) = full_md {
                sources_text_vec.push(format!(
                    "[Source {}] {}\nURL: {}\nFull Webpage Content (Markdown):\n{}",
                    i + 1,
                    title,
                    page_url,
                    md.trim()
                ));
            } else {
                sources_text_vec.push(format!(
                    "[Source {}] {}\nURL: {}\nContent:\n{}",
                    i + 1,
                    title,
                    page_url,
                    snippet.trim()
                ));
            }
        }

        let media_json_block = if !verified_images.is_empty() || !verified_videos.is_empty() {
            let payload = serde_json::json!({
                "images": verified_images,
                "videos": verified_videos,
            });
            format!("\n\n<!-- NYX_MEDIA_DATA: {} -->", payload)
        } else {
            String::new()
        };

        let sources_text = sources_text_vec.join("\n\n---\n\n");

        format!("{}{}{}", temporal_marker, sources_text, media_json_block)
    };

    Ok(result)
}
