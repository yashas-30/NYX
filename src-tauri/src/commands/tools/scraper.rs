// ─────────────────────────────────────────────────────────────────────────────
// NYX — Web Scraper & HTML Clean Content Extractor
// ─────────────────────────────────────────────────────────────────────────────

use std::sync::LazyLock;
use std::time::Duration;
use scraper::ElementRef;
use super::cache::{HTTP_CLIENT, PAGE_CACHE, CachedSearchResult, insert_bounded_cache};

/// Fetches the actual page content from a URL, extracts meaningful body text
/// using the `scraper` crate, strips boilerplate (nav/header/footer/script/style),
/// and returns clean text capped at `max_chars`. Returns None on timeout or error.
pub async fn fetch_page_content(url: &str, max_chars: usize) -> Option<String> {
    if !url.starts_with("http") {
        return None;
    }
    let lower = url.to_lowercase();
    if lower.ends_with(".pdf") || lower.ends_with(".jpg") || lower.ends_with(".png")
        || lower.ends_with(".mp4") || lower.ends_with(".zip") || lower.ends_with(".exe")
    {
        return None;
    }

    if let Some(cached) = PAGE_CACHE.get(url) {
        if cached.timestamp.elapsed().as_secs() < 10 {
            let limit = if max_chars == 0 { 500_000 } else { max_chars };
            return Some(cached.content.chars().take(limit).collect());
        } else {
            drop(cached);
            PAGE_CACHE.remove(url);
        }
    }

    let resp = match tokio::time::timeout(
        Duration::from_millis(7000),
        HTTP_CLIENT
            .get(url)
            .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8")
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
            .header("Accept-Language", "en-US,en;q=0.9")
            .header("Sec-Ch-Ua", "\"Google Chrome\";v=\"131\", \"Chromium\";v=\"131\", \"Not_A Brand\";v=\"24\"")
            .header("Sec-Ch-Ua-Mobile", "?0")
            .header("Sec-Ch-Ua-Platform", "\"Windows\"")
            .header("Sec-Fetch-Dest", "document")
            .header("Sec-Fetch-Mode", "navigate")
            .header("Sec-Fetch-Site", "none")
            .header("Sec-Fetch-User", "?1")
            .header("Upgrade-Insecure-Requests", "1")
            .send(),
    )
    .await
    {
        Ok(Ok(r)) => r,
        _ => return None,
    };

    if !resp.status().is_success() {
        return None;
    }

    if let Some(len) = resp.content_length() {
        if len > 20_000_000 {
            return None;
        }
    }

    let html = resp.text().await.ok()?;
    let markdown = extract_clean_text(&html, url);
    if markdown.trim().is_empty() {
        return None;
    }

    insert_bounded_cache(&PAGE_CACHE, url.to_string(), CachedSearchResult {
        content: markdown.clone(),
        timestamp: std::time::Instant::now(),
    }, 50);

    let limit = if max_chars == 0 { 500_000 } else { max_chars };
    let result: String = markdown.chars().take(limit).collect();
    Some(result)
}

/// Extracts the primary OpenGraph or Twitter meta image URL directly from webpage HTML.
#[allow(dead_code)]
pub fn extract_opengraph_image(html: &str) -> Option<String> {
    let document = scraper::Html::parse_document(html);
    let meta_sel = scraper::Selector::parse("meta").ok()?;
    for el in document.select(&meta_sel) {
        let val = el.value();
        let property = val.attr("property").or_else(|| val.attr("name")).unwrap_or("");
        if property.eq_ignore_ascii_case("og:image")
            || property.eq_ignore_ascii_case("og:image:url")
            || property.eq_ignore_ascii_case("twitter:image")
            || property.eq_ignore_ascii_case("twitter:image:src")
        {
            if let Some(content) = val.attr("content") {
                let trimmed = content.trim();
                if trimmed.starts_with("http") && !trimmed.ends_with(".svg") {
                    return Some(trimmed.to_string());
                }
            }
        }
    }
    None
}

#[tauri::command]
pub async fn fetch_page_html_command(url: String) -> Result<(String, bool), String> {
    let res = HTTP_CLIENT.get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        return Err(format!("Fetch failed with status: {}", res.status()));
    }

    let is_raw = url.to_lowercase().ends_with(".md")
        || url.to_lowercase().ends_with(".txt")
        || url.to_lowercase().ends_with(".csv")
        || url.to_lowercase().ends_with(".json")
        || res.headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(|s| {
                let s = s.to_lowercase();
                s.contains("text/markdown") || s.contains("text/plain") || s.contains("text/csv") || s.contains("application/json")
            })
            .unwrap_or(false);

    let html = res.text().await.map_err(|e| e.to_string())?;
    Ok((html, is_raw))
}

/// Extracts clean text content from a URL, stripping boilerplate scripts/styles,
/// up to `max_chars` (defaults to 30,000 chars for high-context agent synthesis).
#[tauri::command]
pub async fn fetch_page_content_command(
    url: String,
    max_chars: Option<usize>,
) -> Result<String, String> {
    let limit = max_chars.unwrap_or(30_000);
    fetch_page_content(&url, limit)
        .await
        .ok_or_else(|| format!("Could not fetch readable text content from: {}", url))
}

pub fn extract_clean_text(html: &str, base_url: &str) -> String {
    let document = scraper::Html::parse_document(html);
    let base_url_parsed = url::Url::parse(base_url).ok();

    let main_selectors = [
        "article", "main", "[role=\"main\"]", "#content", "#main",
        ".main-content", ".post-content", ".article-body", ".entry-content"
    ];

    let mut target_element = document.root_element();
    let mut best_text_len: usize = 0;

    for sel_str in &main_selectors {
        if let Ok(selector) = scraper::Selector::parse(sel_str) {
            for el in document.select(&selector) {
                let el_text_len: usize = el.text().map(|t| t.len()).sum();
                if el_text_len > best_text_len && el_text_len > 250 {
                    best_text_len = el_text_len;
                    target_element = el;
                }
            }
        }
    }

    let mut markdown = String::with_capacity(html.len() / 2);
    walk_and_clean_node(target_element, &mut markdown, &base_url_parsed);

    let lines: Vec<&str> = markdown
        .lines()
        .map(|l| l.trim_end())
        .collect();

    let mut cleaned_lines = Vec::new();
    let mut blank_count = 0;

    for line in lines {
        if line.trim().is_empty() {
            blank_count += 1;
            if blank_count <= 2 {
                cleaned_lines.push("");
            }
        } else {
            blank_count = 0;
            cleaned_lines.push(line);
        }
    }

    cleaned_lines.join("\n").trim().to_string()
}

fn is_noise_element(el: &ElementRef) -> bool {
    let tag = el.value().name();

    let noise_tags = [
        "script", "style", "noscript", "svg", "nav", "footer",
        "aside", "form", "iframe", "head", "dialog", "template",
        "button", "canvas", "select", "option", "textarea"
    ];
    if noise_tags.contains(&tag) {
        return true;
    }

    // Page-level header tag (<header>): only ignore if it's the site banner/nav, not inside article/main
    if tag == "header" {
        let is_article_header = el.value().attr("class").map(|c| c.contains("article") || c.contains("post") || c.contains("entry")).unwrap_or(false);
        if !is_article_header {
            return true;
        }
    }

    let attr_check = |attr_val: Option<&str>| -> bool {
        if let Some(val) = attr_val {
            let lower = val.to_lowercase();
            let keywords = [
                "cookie", "popup", "consent", "social-share", "share-buttons",
                "disqus", "modal-backdrop", "advertisement", "ad-container", "ad-wrapper",
                "adsbygoogle", "adsystem", "dfp-", "gpt-ad", "taboola", "outbrain",
                "revcontent", "sponsored-content", "sidebar", "newsletter-signup",
                "email-subscribe", "paywall-prompt", "author-bio-social"
            ];
            for kw in &keywords {
                if lower.contains(kw) {
                    return true;
                }
            }
        }
        false
    };

    if attr_check(el.value().attr("class"))
        || attr_check(el.value().attr("id"))
        || attr_check(el.value().attr("role"))
    {
        return true;
    }

    false
}

fn extract_code_lang(element: &ElementRef) -> Option<String> {
    let check_class = |class_str: &str| -> Option<String> {
        for part in class_str.split_whitespace() {
            let lower = part.to_lowercase();
            if let Some(rest) = lower.strip_prefix("language-").or_else(|| lower.strip_prefix("lang-")) {
                if !rest.is_empty() && rest.len() < 20 {
                    return Some(rest.to_string());
                }
            }
        }
        None
    };

    if let Some(c) = element.value().attr("class") {
        if let Some(lang) = check_class(c) {
            return Some(lang);
        }
    }

    for child in element.children() {
        if let Some(child_el) = ElementRef::wrap(child) {
            if child_el.value().name() == "code" {
                if let Some(c) = child_el.value().attr("class") {
                    if let Some(lang) = check_class(c) {
                        return Some(lang);
                    }
                }
            }
        }
    }

    None
}

fn walk_and_clean_node(
    element: ElementRef,
    out: &mut String,
    base_url: &Option<url::Url>,
) {
    if is_noise_element(&element) {
        return;
    }

    let tag = element.value().name();

    match tag {
        "h1" => out.push_str("\n\n# "),
        "h2" => out.push_str("\n\n## "),
        "h3" => out.push_str("\n\n### "),
        "h4" => out.push_str("\n\n#### "),
        "h5" => out.push_str("\n\n##### "),
        "h6" => out.push_str("\n\n###### "),
        "p" => out.push_str("\n\n"),
        "br" => out.push('\n'),
        "li" => out.push_str("\n- "),
        "blockquote" => out.push_str("\n\n> "),
        "pre" => {
            let lang = extract_code_lang(&element).unwrap_or_default();
            out.push_str(&format!("\n\n```{}\n", lang));
        }
        "code" => {
            if !out.ends_with("```\n") && !out.ends_with('`') {
                out.push('`');
            }
        }
        "strong" | "b" => out.push_str("**"),
        "em" | "i" => out.push('*'),
        "table" => out.push_str("\n\n"),
        "tr" => out.push_str("\n| "),
        "td" | "th" => out.push_str(" | "),
        "hr" => out.push_str("\n\n---\n\n"),
        "a" => {
            // Check if link has a valid target href
            if let Some(href) = element.value().attr("href") {
                let clean_href = href.trim();
                if !clean_href.starts_with('#') && !clean_href.starts_with("javascript:") {
                    let abs_url = if clean_href.starts_with("http") {
                        Some(clean_href.to_string())
                    } else if let Some(base) = base_url {
                        base.join(clean_href).ok().map(|u| u.to_string())
                    } else {
                        None
                    };
                    if let Some(u) = abs_url {
                        let link_text = element.text().collect::<Vec<_>>().join(" ").trim().to_string();
                        if !link_text.is_empty() && link_text.len() < 120 {
                            out.push_str(&format!(" [{}]({}) ", link_text, u));
                            return; // Children already processed as link text
                        }
                    }
                }
            }
        }
        "img" => {
            if let Some(src) = element.value().attr("src") {
                let alt = element.value().attr("alt").unwrap_or("Web Image");
                let abs_url = if src.starts_with("http") {
                    Some(src.to_string())
                } else if let Some(base) = base_url {
                    base.join(src).ok().map(|u| u.to_string())
                } else {
                    None
                };
                if let Some(abs) = abs_url {
                    if abs.starts_with("http") && !abs.ends_with(".svg") {
                        out.push_str(&format!("\n\n![{}]({})\n\n", alt, abs));
                    }
                }
            }
        }
        _ => {}
    }

    static WS_RE: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"[ \t]+").unwrap());
    for child in element.children() {
        if let Some(text_node) = child.value().as_text() {
            let t = text_node.trim();
            if !t.is_empty() {
                let clean_text = WS_RE.replace_all(text_node, " ");
                out.push_str(&clean_text);
            }
        } else if let Some(child_el) = ElementRef::wrap(child) {
            walk_and_clean_node(child_el, out, base_url);
        }
    }

    match tag {
        "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "p" | "blockquote" => out.push_str("\n\n"),
        "li" => out.push('\n'),
        "pre" => out.push_str("\n```\n\n"),
        "code" => {
            if !out.ends_with('`') {
                out.push('`');
            }
        }
        "strong" | "b" => out.push_str("**"),
        "em" | "i" => out.push('*'),
        "tr" => out.push_str(" |"),
        "table" => out.push_str("\n\n"),
        _ => {}
    }
}

#[tauri::command]
pub async fn fetch_multiple_pages_command(
    _app: tauri::AppHandle,
    urls: Vec<String>,
    max_chars_per_page: Option<usize>,
) -> Result<Vec<(String, Option<String>)>, String> {
    let limit = max_chars_per_page.unwrap_or(100_000);
    let mut unique_urls = Vec::new();
    let mut domain_counts = std::collections::HashMap::new();

    for url in urls {
        if let Ok(parsed) = url::Url::parse(&url) {
            if let Some(host) = parsed.host_str() {
                let count = domain_counts.entry(host.to_string()).or_insert(0);
                if *count < 4 && unique_urls.len() < 80 {
                    *count += 1;
                    unique_urls.push(url);
                }
            }
        }
    }

    let fetch_futs: Vec<_> = unique_urls
        .into_iter()
        .map(|u| {
            let target_url = u.clone();
            async move {
                let content = fetch_page_content(&target_url, limit).await;
                (target_url, content)
            }
        })
        .collect();

    let results = futures_util::future::join_all(fetch_futs).await;
    Ok(results)
}
