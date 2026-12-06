// ─────────────────────────────────────────────────────────────────────────────
// NYX — Native Document Ingestion & Chunking Engine
// ─────────────────────────────────────────────────────────────────────────────
// Parses PDF, DOCX, XLSX, XLS, and CSV files into structured Markdown and
// embeds/indexes them directly into SQLite (long_term_memories) for contextual retrieval.

use tauri::State;
use sqlx::SqlitePool;
use std::path::Path;
use serde::{Serialize, Deserialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentManifest {
    pub page_count: usize,
    pub headings: Vec<String>,
    pub sheet_names: Vec<String>,
    pub summary: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ParsedDocument {
    pub filename: String,
    pub format: String,
    pub markdown: String,
    pub total_chars: usize,
    pub manifest: DocumentManifest,
}

#[tauri::command]
pub async fn parse_document_to_markdown(path: String) -> Result<ParsedDocument, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("File does not exist: {}", path));
    }
    let filename = p.file_name().and_then(|n| n.to_str()).unwrap_or("document").to_string();
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();

    let mut detected_page_count = 1;
    let mut detected_sheet_names = Vec::new();

    let markdown = match ext.as_str() {
        "pdf" => {
            let extracted = pdf_extract::extract_text(&path).map_err(|e| format!("PDF extraction error: {}", e))?;
            detected_page_count = extracted.matches('\x0c').count().max(1);
            extracted
        },
        "docx" => {
            let file = std::fs::File::open(&path).map_err(|e| e.to_string())?;
            let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("Failed to read DOCX archive: {}", e))?;
            let mut doc_xml = String::new();
            if let Ok(mut doc_entry) = archive.by_name("word/document.xml") {
                use std::io::Read;
                doc_entry.read_to_string(&mut doc_xml).map_err(|e| e.to_string())?;
            }

            let mut paras = Vec::new();
            for p_chunk in doc_xml.split("<w:p") {
                let mut p_text = String::new();
                for t_chunk in p_chunk.split("<w:t") {
                    if let Some((_prefix, after_tag)) = t_chunk.split_once('>') {
                        if let Some((content, _)) = after_tag.split_once("</w:t>") {
                            p_text.push_str(content);
                        }
                    }
                }
                let trimmed = p_text.trim();
                if !trimmed.is_empty() {
                    paras.push(trimmed.to_string());
                }
            }
            paras.join("\n\n")
        },
        "xlsx" | "xls" => {
            use calamine::{open_workbook_auto, Reader};
            let mut wb = open_workbook_auto(&path).map_err(|e| format!("Excel open error: {}", e))?;
            let mut md = String::new();
            let sheets = wb.sheet_names().to_owned();
            detected_sheet_names = sheets.clone();
            for sheet in sheets {
                if let Ok(range) = wb.worksheet_range(&sheet) {
                    md.push_str(&format!("### Sheet: {}\n\n", sheet));
                    for row in range.rows() {
                        let cells: Vec<String> = row.iter().map(|c| c.to_string().trim().to_string()).collect();
                        md.push_str(&format!("| {} |\n", cells.join(" | ")));
                    }
                    md.push('\n');
                }
            }
            md
        },
        "csv" | "tsv" => {
            let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
            let (cow, _, _) = encoding_rs::UTF_8.decode(&bytes);
            let text = cow.into_owned();
            let delim = if ext == "tsv" { '\t' } else { ',' };
            let mut lines = text.lines();
            let mut out = String::new();
            if let Some(header) = lines.next() {
                let cols: Vec<&str> = header.split(delim).map(|s| s.trim()).collect();
                out.push_str(&format!("| {} |\n", cols.join(" | ")));
                out.push_str(&format!("|{}|\n", cols.iter().map(|_| "---").collect::<Vec<_>>().join("|")));
                for line in lines.take(500) {
                    let cells: Vec<&str> = line.split(delim).map(|s| s.trim()).collect();
                    out.push_str(&format!("| {} |\n", cells.join(" | ")));
                }
            }
            out
        },
        _ => return Err(format!("Unsupported document format: .{}", ext)),
    };

    // Extract headings from generated markdown
    let mut headings = Vec::new();
    for line in markdown.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("# ") || trimmed.starts_with("## ") || trimmed.starts_with("### ") {
            headings.push(trimmed.trim_start_matches('#').trim().to_string());
            if headings.len() >= 30 { break; }
        }
    }

    let summary = format!(
        "Document: {} | Format: .{} | Pages/Sheets: {} | Headings: {}",
        filename,
        ext,
        detected_page_count.max(detected_sheet_names.len()).max(1),
        headings.len()
    );

    let manifest = DocumentManifest {
        page_count: detected_page_count,
        headings,
        sheet_names: detected_sheet_names,
        summary: summary.clone(),
    };

    let full_markdown = format!(
        "[DOCUMENT MANIFEST: {}]\n- Structure: {}\n\n{}",
        filename,
        summary,
        markdown
    );

    let total_chars = full_markdown.len();
    Ok(ParsedDocument {
        filename,
        format: ext,
        markdown: full_markdown,
        total_chars,
        manifest,
    })
}

#[tauri::command]
pub async fn chunk_and_embed_document(
    pool: State<'_, SqlitePool>,
    session_id: String,
    path: String,
) -> Result<usize, String> {
    let parsed = parse_document_to_markdown(path).await?;
    let chunks = chunk_text(&parsed.markdown, 1800); // ~450 tokens per chunk
    let now = chrono::Utc::now().timestamp();
    let category = format!("doc:{}", session_id);

    let mut indexed_count = 0;
    for (idx, chunk) in chunks.iter().enumerate() {
        let chunk_id = uuid::Uuid::new_v4().to_string();
        let fact_text = format!("[Doc: {} (Part {})]\n{}", parsed.filename, idx + 1, chunk);

        sqlx::query(
            "INSERT INTO long_term_memories (id, fact, category, embedding, created_at) VALUES (?, ?, ?, ?, ?)"
        )
        .bind(chunk_id)
        .bind(fact_text)
        .bind(&category)
        .bind(Vec::<u8>::new())
        .bind(now)
        .execute(&*pool)
        .await
        .map_err(|e| e.to_string())?;

        indexed_count += 1;
        if indexed_count >= 60 { break; } // Bounded chunk limit
    }

    Ok(indexed_count)
}

#[tauri::command]
pub async fn parse_document_from_bytes(
    filename: String,
    base64_data: String,
) -> Result<ParsedDocument, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(|e| format!("Base64 decode error: {}", e))?;

    let temp_dir = std::env::temp_dir();
    let temp_file_path = temp_dir.join(format!("nyx_doc_{}_{}", uuid::Uuid::new_v4(), filename));
    std::fs::write(&temp_file_path, bytes).map_err(|e| format!("Temp file write failed: {}", e))?;

    let temp_str = temp_file_path.to_string_lossy().to_string();
    let res = parse_document_to_markdown(temp_str).await;
    let _ = std::fs::remove_file(temp_file_path);
    res
}

#[tauri::command]
pub async fn chunk_and_embed_document_bytes(
    pool: State<'_, SqlitePool>,
    session_id: String,
    filename: String,
    base64_data: String,
) -> Result<usize, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(|e| format!("Base64 decode error: {}", e))?;

    let temp_dir = std::env::temp_dir();
    let temp_file_path = temp_dir.join(format!("nyx_doc_{}_{}", uuid::Uuid::new_v4(), filename));
    std::fs::write(&temp_file_path, bytes).map_err(|e| format!("Temp file write failed: {}", e))?;

    let temp_str = temp_file_path.to_string_lossy().to_string();
    let res = chunk_and_embed_document(pool, session_id, temp_str).await;
    let _ = std::fs::remove_file(temp_file_path);
    res
}

fn chunk_text(text: &str, max_chars: usize) -> Vec<String> {
    let mut chunks = Vec::new();
    let mut start = 0;
    while start < text.len() {
        let end = (start + max_chars).min(text.len());
        let slice = &text[start..end];
        let split_pos = if end < text.len() {
            slice.rfind("\n\n").or_else(|| slice.rfind('\n')).or_else(|| slice.rfind(". ")).map(|p| p + 1).unwrap_or(slice.len())
        } else {
            slice.len()
        };
        let final_chunk = text[start..start + split_pos].trim();
        if !final_chunk.is_empty() {
            chunks.push(final_chunk.to_string());
        }
        start += split_pos;
    }
    chunks
}
