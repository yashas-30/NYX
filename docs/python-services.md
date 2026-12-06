# Python Services Architecture in NYX

NYX leverages external Python services spawned via `server.ts` to extend the capabilities of the primary Node.js backend. These services act as specialized, self-contained microservices running locally to perform heavy AI inference, prompt processing, and web scraping—tasks that the Python ecosystem excels at.

## 1. Native Web Search & Resilient Scraping (Rust Engine)

**Architecture:** Native Tauri Rust Engine (`src-tauri/src/commands/tools/web_search.rs` & `scraper.rs`)
**Purpose:** Ultra-fast, zero-overhead Web Search and Semantic Markdown Content Scraping

Web Search and scraping in NYX are entirely self-contained inside the native Rust binary, requiring **zero Python runtime, zero local daemon processes, and zero open localhost ports**.

### Key Capabilities

- **Dual-Endpoint DuckDuckGo Architecture**: Automatically queries `html.duckduckgo.com/html/` with timeframe filtering (`df=d|w|m|y`) for rich snippets, with automatic zero-delay fallback to `lite.duckduckgo.com/lite/`.
- **Multi-Engine Concurrency & Reciprocal Rank Fusion (RRF)**: Concurrently searches DuckDuckGo, Bing Web, Google News RSS, and Wikipedia REST API via `tokio::join!`, ranking all candidate results using Reciprocal Rank Fusion ($k=60$) combined with BM25 semantic text scoring.
- **Native HTML-to-Markdown Distillation**: High-throughput DOM parser powered by `scraper` (Servo engine). Distills arbitrary web pages into clean, semantic Markdown with code fence language detection, pipe-wrapped tables, and noise element stripping.
- **Zero Port Polling**: Eliminates fragile Python `ddgs` loops and connection refused errors on ports 3001/3002.

---

## 2. Antigravity SDK (`antigravity_service.py`)

**Port:** 3003 (Default)
**Purpose:** Prompt Preprocessing and Hardware Acceleration

The Antigravity service is a FastAPI application that acts as a prompt preprocessing middleware.

### Key Capabilities

- **google-generativeai Interfacing**: When available, it uses the official Google Generative AI Python SDK to perform advanced tokenization, filtering, or preprocessing before prompts hit the main LLM pipeline.
- **Hardware Agnostic**: Designed to cleanly separate Python-heavy ML libraries from the Node.js Fastify web server, keeping the V8 heap clean.

### Fallback & Resilience

- If the `google-genai` pip package is not installed, the service gracefully degrades: `HAS_GENAI = False`.
- Preprocessing steps are bypassed, and standard instruction sets are passed back to the Node.js backend.
- Like Scrapling, it features strict `EADDRINUSE` checks on startup, preventing Node from repeatedly killing and restarting the process if the port is already occupied.

---

## Technical Details

### Python Path Resolution

NYX uses a highly robust path resolution algorithm (`findPythonPath` in `server/lib/paths.ts`) to locate the active Python interpreter. It checks:

1. `NYX_PYTHON_PATH` environment variable.
2. Default OS commands (`python`, `python3`, `py`).
3. Conda/Miniconda environments in `~/.conda` and `~/miniconda3`.
4. Workspace `.vscode/settings.json` for custom `python.defaultInterpreterPath`.

### Node.js Requirements

The health check system utilizes the native global `fetch` API. This is why NYX mandates **Node.js 20.0.0+** in `package.json`, eliminating the need for `node-fetch` or `axios` polyfills.
