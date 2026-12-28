# TradeCopilot architecture

TradeCopilot is a cryptocurrency market dashboard and trading-research assistant. It combines a Next.js browser UI, a FastAPI service, deterministic Python market analysis, live exchange data, a Gemini-powered chat flow, and a Pinecone index built from trading PDFs.

This guide describes the checked-out source and configuration. It excludes generated output and dependencies such as `node_modules`, `.next`, Python virtual environments, caches, and isolated `.claude/worktrees`.

## System at a glance

```mermaid
flowchart LR
    Browser["Next.js browser app"]
    API["FastAPI app"]
    Analysis["Deterministic analysis"]
    Market["Binance / Coinbase / CoinGecko"]
    Chat["Chat RAG chain"]
    SQLite[("SQLite chat history")]
    Gemini["Google Gemini"]
    Pinecone[("Pinecone vector index")]
    PDFs["Trading PDFs"]
    TV["TradingView chart embed"]

    Browser -->|"analysis, prices, chat, history"| API
    Browser --> TV
    API --> Analysis
    Analysis --> Market
    API --> Chat
    Chat --> SQLite
    Chat --> Gemini
    Chat --> Pinecone
    Chat --> Analysis
    PDFs -->|"offline ingestion"| Pinecone
```

The UI is not an order-entry system. The analysis engine returns rule-based context and possible setups; the chat model explains that data and retrieved research. It does not place trades.

## Main runtime flows

### Dashboard and market analysis

1. `/` renders `Dashboard`. The selected symbol and timeframe live in the URL query string, such as `/?symbol=BTCUSDT&tf=1h`.
2. `useAnalysis` polls `GET /api/analysis/{symbol}?timeframe={tf}`. It aborts a prior request when the selection changes, prevents overlapping polls, and backs off after upstream/network failures.
3. `routes/analysis.py` normalizes and validates the pair and timeframe, then calls `analysis_service.analyze_market`.
4. The analysis service caches results in process memory for ten minutes (LRU, up to 256 symbol/timeframe keys) and serializes simultaneous calculations for the same key.
5. `analysis/market_analysis.py` requests OHLCV candles, calculates indicators and structure, detects active FVGs and liquidity, scores confluence, then validates a LONG/SHORT/NO_SETUP candidate.
6. The route returns a response validated against `schemas/analysis.py`. Dashboard cards display that response; the chart itself is a separate TradingView embed configured to the same symbol/timeframe.

The frontend analysis request uses the route's default `limit=500`. The endpoint also accepts an explicit limit from 200 to 1000.

### Market data

- OHLCV candles come from Binance. `market/binance.py` falls back to Coinbase if Binance has a network/server failure; invalid Binance request responses are surfaced as input errors instead. The fallback supports fewer intervals than the analysis engine.
- `GET /api/market/{ticker}/price` obtains the current quote, 24-hour change, and quote volume from Binance's 24-hour ticker endpoint. Although the route/helper names refer to CoinGecko, the current-price implementation uses Binance.
- `GET /api/market/{ticker}/chart?days=7` gets historical chart arrays from CoinGecko. The dashboard does not call this route: it embeds TradingView for the chart and uses the price route for its watchlist.
- Market symbols use two conventions: analysis routes expect pairs such as `BTCUSDT`; price and chart routes expect bare tickers such as `BTC`.

### Chat and grounded answers

1. The browser posts `{message, conversation_id}` to `POST /api/chat`. If there is no ID, the backend creates a UUID conversation. The browser stores the returned ID in local storage and restores messages with `GET /api/chat/{id}/history`.
2. The route stores the user's message in SQLite, then calls `rag_chain.ask_trade_copilot`.
3. The chain loads up to 20 chronological messages for context (excluding the just-saved current question), embeds the question, and retrieves up to five passages from the Pinecone namespace `trading-v1`.
4. If the question appears market-related, symbol and timeframe are extracted from the question or the most recent matching conversation context. The same deterministic analysis service is called to build a live-market context. If no symbol can be resolved, the prompt is asked to clarify instead of pretending data was fetched.
5. Gemini receives the history, retrieved passages, live analysis (when applicable), and question. The backend stores the answer and returns it with source metadata. The UI renders citations in a collapsible list.

The intended division of responsibility is: deterministic Python analysis for market values and setups; Pinecone passages for static trading concepts; Gemini for explanation. The chat prompt instructs the model not to invent live data or claim a strategy guarantees profit.

### Knowledge-base ingestion (offline/admin task)

`backend/data/pdfs/` contains the source PDFs. Running `backend/app/rag/ingest.py` loads each PDF, splits pages into overlapping chunks, embeds them with Google's embedding model, then upserts text and source/page metadata into the configured Pinecone index and `trading-v1` namespace. Ingestion is not run as part of API startup. Query embeddings use the same 768-dimensional model in `rag_chain.py`.

### Separate agent prototype

`backend/app/agent/agent.py` is a separate asynchronous Gemini tool-calling loop with tools for knowledge search, prices, charts, and analysis. The FastAPI chat route does **not** call this loop; it calls the prompt-based `rag_chain.ask_trade_copilot` path described above. Treat the agent package as an alternate/prototype execution path unless it is explicitly wired into a route.

## HTTP API

| Method and path | Purpose | Main implementation |
| --- | --- | --- |
| `GET /` | API welcome response | `backend/app/main.py` |
| `GET /health` | Basic process health response | `backend/app/main.py` |
| `GET /api/analysis/{symbol}?timeframe=15m&limit=500` | Complete deterministic analysis | `routes/analysis.py`, `services/analysis_service.py` |
| `GET /api/market/{symbol}/price` | Current USD quote, 24-hour change and volume | `routes/markets.py`, `market/coingecko.py` |
| `GET /api/market/{symbol}/chart?days=7` | Historical price, market-cap and volume arrays | `routes/markets.py`, `market/coingecko.py` |
| `POST /api/chat` | Ask a question; starts a conversation when ID is omitted | `routes/chat.py`, `rag/rag_chain.py` |
| `GET /api/chat/{conversation_id}/history` | Full chronological stored conversation | `routes/chat.py`, `services/chat_history.py` |

FastAPI also exposes its generated OpenAPI documentation at `/docs`. The route schemas define the public response shapes and a common `{"detail": "..."}` error body.

## Analysis pipeline

`backend/app/analysis/market_analysis.py` orchestrates the production analysis sequence:

1. **Candles:** get OHLCV data from the market adapter; require at least 200 rows.
2. **Indicators:** SMA 20/50, EMA 20/50/200, and RSI 14. A flat-price RSI resolves to neutral 50 rather than NaN.
3. **Simple trend:** compare current price, EMA 50 and EMA 200.
4. **Structure:** find confirmed swing and internal pivots, label higher/lower highs/lows, and detect close-confirmed BOS/CHoCH events.
5. **Fair Value Gaps:** detect three-candle gaps, mark fully traversed gaps as mitigated, and return the active count plus a recent subset.
6. **Liquidity:** find swing highs/lows and cluster nearby equal levels into buy-side and sell-side liquidity.
7. **Confluence:** score the two structure layers, latest events, relevant FVGs and available liquidity; preserve conflicting factors.
8. **Setup:** only emit LONG/SHORT when directional confluence, FVG entry, stop/target geometry, minimum target distance and at least 1.5R are all satisfied. Otherwise return `NO_SETUP` with reasons.

Other analysis modules are supporting/experimental rather than all being part of this endpoint. In particular, `displacement.py`, `fibonacci.py`, `strategies/liquidity_fvg_fib.py`, and `backtesting/engine.py` implement a separate sweep + displacement + FVG/Fibonacci strategy and backtester. No HTTP route currently exposes that strategy or backtest. `analysis/risk.py` is an empty placeholder.

## Repository map

### Repository root

| Path | Use |
| --- | --- |
| `.claude/launch.json` | VS Code/Claude launch entry for starting the frontend dev server. |
| `.env.example` | Names/default examples for backend credentials, CORS origins and frontend API URL; it is not a secrets file. |
| `.gitignore` | Ignores local secrets, databases, virtual environments, dependencies, build output and caches. |
| `docker-compose.yml` | Local two-service deployment: backend on 8000 and frontend on 3000. Expects `backend/.env`. |
| `pytest.ini` | Adds `backend` to Python imports and configures pytest to discover tests under `backend/tests`. |
| `requirements.txt` | Root-level Python dependency list, largely mirroring the backend list. `backend/requirements.txt` is the backend install manifest and additionally includes `requests` for the Binance/Coinbase adapter. |
| `package-lock.json` | Root npm lockfile with no packages; there is no root `package.json`, so the frontend's package files are the active Node setup. |
| `render.yaml` | Render backend build/start commands and deployment environment variables. |
| `vercel.json` | Vercel Next.js build configuration and `/api/*` rewrite to the deployed Render backend. |
| `ARCHITECTURE.md` | This system and file guide. |

### Backend API and shared services

| Path | Use |
| --- | --- |
| `backend/app/main.py` | Creates FastAPI, initializes SQLite chat tables, configures logging/CORS, and mounts the three API routers. |
| `backend/app/routes/__init__.py` | Empty Python package marker. |
| `backend/app/routes/analysis.py` | Analysis endpoint, symbol/timeframe validation and HTTP error mapping. |
| `backend/app/routes/markets.py` | Current-price and historical-chart endpoints. |
| `backend/app/routes/chat.py` | Chat send and conversation-history endpoints; persists each turn. |
| `backend/app/schemas/__init__.py` | Empty Python package marker. |
| `backend/app/schemas/analysis.py` | Pydantic models for the full analysis response. |
| `backend/app/schemas/chat.py` | Pydantic request/response and conversation message models. |
| `backend/app/schemas/common.py` | Shared error response model and OpenAPI response fragments. |
| `backend/app/services/analysis_service.py` | In-process analysis cache and same-key request coordination. |
| `backend/app/services/chat_history.py` | SQLite conversation/message schema and read/write helpers; database path is `backend/chat_history.db`. |

### Backend market data and analysis

| Path | Use |
| --- | --- |
| `backend/app/market/__init__.py` | Empty Python package marker. |
| `backend/app/market/binance.py` | Binance candle adapter, numeric/timestamp normalization and Coinbase fallback. |
| `backend/app/market/coingecko.py` | Coin ticker map, Binance current-price lookup and CoinGecko history lookup. |
| `backend/app/analysis/__init__.py` | Empty Python package marker. |
| `backend/app/analysis/market_analysis.py` | Orchestrates the deterministic analysis endpoint pipeline. |
| `backend/app/analysis/indicators.py` | SMA, EMA, RSI, ATR and convenience price-analysis functions. |
| `backend/app/analysis/structure.py` | Pivot confirmation, swing labels, swing/internal trend and BOS/CHoCH events. |
| `backend/app/analysis/patterns.py` | FVG detection, mitigation, relevant-zone helpers and older swing/pattern helpers. |
| `backend/app/analysis/liquidity.py` | Equal-high/equal-low liquidity clustering and sweep detection. |
| `backend/app/analysis/confluence.py` | Directional factor scoring and selection of FVG/liquidity context. |
| `backend/app/analysis/setup.py` | Validates LONG/SHORT geometry and risk/reward; returns NO_SETUP when conditions fail. |
| `backend/app/analysis/displacement.py` | Detects directional candle bodies relative to ATR. |
| `backend/app/analysis/fibonacci.py` | Fibonacci retracement zones and zone-overlap utilities. |
| `backend/app/analysis/risk.py` | Empty placeholder; no current runtime behavior. |
| `backend/app/analysis/strategies/liquidity_fvg_fib.py` | Separate deterministic liquidity-sweep + displacement + FVG/Fibonacci strategy detector. |
| `backend/app/analysis/backtesting/engine.py` | Candle-by-candle simulated entries/exits, fees/slippage, position sizing and performance metrics. |

### Backend chat, retrieval and reference data

| Path | Use |
| --- | --- |
| `backend/app/agent/__init__.py` | Empty Python package marker. |
| `backend/app/agent/agent.py` | Alternate async Gemini tool-calling loop; not wired to the chat route. |
| `backend/app/agent/tools.py` | Tools exposed by that alternate agent: knowledge search, market price/chart and analysis. |
| `backend/app/agent/test.py` | Manual helper that prints the registered agent tools and their schemas. |
| `backend/app/rag/rag_chain.py` | Active chat RAG chain: conversation context, Pinecone retrieval, market-query parsing/context, Gemini answer and sources. |
| `backend/app/rag/ingest.py` | Offline PDF-to-chunk-to-embedding-to-Pinecone ingestion script. |
| `backend/app/rag/retrieve.py` | Standalone Pinecone retrieval smoke-test script; the active chat chain has its own retriever implementation. |
| `backend/app/rag/inspect_pincone.py` | Manual Pinecone index/namespace/vector inspection utility. |
| `backend/app/rag/test_context.py` | Offline manual regression script for symbol/timeframe resolution and conversational market context; stubs external services. |
| `backend/app/rag/rag` | Empty, extensionless placeholder file; no runtime behavior. |
| `backend/data/pdfs/2003.11352v5.pdf` | Trading research source document for manual ingestion. |
| `backend/data/pdfs/978-3-030-74817-3.pdf` | Trading research source document for manual ingestion. |
| `backend/data/pdfs/Retail_Traders_Futures_V2_new_ada.pdf` | Trading research source document for manual ingestion. |
| `backend/data/pdfs/a-traders-guide-to-futures.pdf` | Trading research source document for manual ingestion. |
| `backend/chat_history.db` | SQLite conversation database file. The application creates the required tables if absent; do not treat the checked-in file as a source-code module. |

### Backend tests and manual diagnostics

| Path | Use |
| --- | --- |
| `backend/tests/test_analysis_service.py` | Pytest coverage for analysis cache key normalization, TTL and timeframe separation. |
| `backend/tests/test_liquidity_fvg_fib_strategy.py` | Pytest smoke coverage for strategy setup generation on synthetic candles. |
| `backend/app/market/test_binance_fallback.py` | Pytest coverage for Coinbase candle conversion and unsupported fallback intervals. |
| `backend/app/analysis/test_dashboard_fixes.py` | Synthetic-data regression checks for neutral structure validation, recent FVG output and finite RSI. |
| `backend/app/analysis/test_confluence.py` | Manual live-data run that prints a confluence result. |
| `backend/app/analysis/test_fvg.py` | Manual live-data FVG inspection. |
| `backend/app/analysis/test_liquidity.py` | Manual live-data liquidity inspection. |
| `backend/app/analysis/test_marketAnalysis.py` | Manual end-to-end market analysis run. |
| `backend/app/analysis/test_setup.py` | Manual end-to-end analysis output check, including setup fields. |
| `backend/app/analysis/test_structure.py` | Manual live-data market-structure inspection. |
| `backend/app/market/test.py` | Manual Binance OHLCV request and printout. |
| `backend/test.py` | Manual Gemini embedding API smoke test. |

`pytest.ini` limits default pytest collection to `backend/tests`; the scripts under `backend/app/**/test_*.py` are diagnostics/regressions intended to be run explicitly, not all part of the default root test run.

### Frontend

| Path | Use |
| --- | --- |
| `frontend/app/layout.tsx` | Root layout, global shell, top bar/sidebar and metadata. |
| `frontend/app/page.tsx` | Dashboard route and Suspense boundary for URL search parameters. |
| `frontend/app/chat/page.tsx` | Chat route and Suspense boundary for deep-linked questions. |
| `frontend/app/globals.css` | Tailwind v4 import, dark theme tokens and TradingView embed sizing. |
| `frontend/components/dashboard/Dashboard.tsx` | Dashboard composition and shared selected symbol/timeframe state. |
| `frontend/components/dashboard/ActionCard.tsx` | Shows LONG/SHORT/NO_SETUP, entry, stop, target and invalidation. |
| `frontend/components/dashboard/AlertsFeed.tsx` | Merges structure events and equal-level clusters into recent alerts. |
| `frontend/components/dashboard/AskCopilot.tsx` | Dashboard question input; deep-links to chat instead of duplicating chat transport. |
| `frontend/components/dashboard/BiasCard.tsx` | Current price, confluence bias/score and trend/EMA context. |
| `frontend/components/dashboard/DataPanel.tsx` | RSI, directional score bars, moving averages and factor lists. |
| `frontend/components/dashboard/MarketFeed.tsx` | Watchlist prices, 24-hour changes and volume. |
| `frontend/components/dashboard/PatternsCard.tsx` | Swing and internal structure state/latest event. |
| `frontend/components/dashboard/RsiGauge.tsx` | Accessible visual display of RSI-14 and backend thresholds. |
| `frontend/components/dashboard/ScoreMeter.tsx` | Five discrete confluence-score pips. |
| `frontend/components/dashboard/TradingViewChart.tsx` | Lifecycle-managed TradingView Advanced Chart embed. |
| `frontend/components/dashboard/ZonesCard.tsx` | Recent active FVG zones and nearest buy/sell-side liquidity. |
| `frontend/components/shell/Sidebar.tsx` | Navigation; unfinished sections are shown disabled. |
| `frontend/components/shell/TopBar.tsx` | Dashboard symbol/timeframe controls and chat header. |
| `frontend/components/ui/Panel.tsx` | Shared panel frame and loading/error/stale/empty states. |
| `frontend/components/Chat.tsx` | Chat composer, local-storage conversation restore, history, answers and citations. |
| `frontend/lib/api.ts` | Typed backend client, wire types, request errors and endpoint functions. |
| `frontend/lib/hooks.ts` | Analysis and watchlist polling hooks, aborts, stale-state handling and backoff. |
| `frontend/lib/params.ts` | URL-backed symbol/timeframe state. |
| `frontend/lib/symbols.ts` | Supported frontend symbols/timeframes, ticker/pair mapping and polling cadence. |
| `frontend/lib/format.ts` | Null-safe price, percentage, number and directional formatting. |
| `frontend/lib/time.ts` | Timestamp parsing and display formatting for API timestamps. |
| `frontend/tools/mock-api.py` | Standard-library-only local fake API for UI development without external services. |
| `frontend/README.md` | Frontend setup and behavior notes. |
| `frontend/package.json` / `frontend/package-lock.json` | Frontend scripts and pinned dependency resolution. |
| `frontend/next.config.mjs` | Next.js strict-mode configuration. |
| `frontend/postcss.config.mjs` | Tailwind CSS PostCSS plugin configuration. |
| `frontend/tsconfig.json` / `frontend/next-env.d.ts` | Strict TypeScript configuration and generated Next.js type references. |
| `frontend/.env.local.example` | Local frontend API base URL example. |
| `frontend/.env.production` | Production frontend API base URL value. |
| `frontend/.gitignore` | Frontend dependency, build, environment and TypeScript artifact ignores. |

### Build and deployment files

| Path | Use |
| --- | --- |
| `backend/Dockerfile` | Python 3.12 image, backend dependencies and Uvicorn startup. |
| `backend/.gitignore` | Backend-local ignores. |
| `backend/requirements.txt` | Backend Python dependencies, including `requests` for candle retrieval. |
| `frontend/Dockerfile` | Node 20 image, frontend install/build and Next.js startup. |
| `docker-compose.yml` | Local frontend/backend containers; frontend points at backend port 8000. |
| `render.yaml` | Render FastAPI service declaration. |
| `vercel.json` | Vercel frontend build and API rewrite configuration. |

## Configuration and running locally

The backend needs `GEMINI_API_KEY`, `PINECONE_API_KEY`, and `PINECONE_INDEX_NAME`; `FRONTEND_ORIGINS` and `LOG_LEVEL` are optional settings. The RAG module validates its required keys when imported, so a backend without them cannot initialize the chat router. Keep real keys in environment variables or an ignored local env file, never in source control.

For the local frontend, set `NEXT_PUBLIC_API_BASE_URL` to the FastAPI origin (default `http://localhost:8000`). For Docker Compose, create `backend/.env` because Compose explicitly loads that file.

Typical development commands:

```bash
# Terminal 1
cd backend
python -m pip install -r requirements.txt
uvicorn app.main:app --reload

# Terminal 2
cd frontend
npm install
npm run dev

# Root: default pytest suite
pytest
```

To test frontend rendering without the real backend and upstream services, run `python3 tools/mock-api.py` from `frontend/`, and point `NEXT_PUBLIC_API_BASE_URL` at `http://localhost:8000`. The mock is a development aid only; its fixture data is not used by production code.

## Practical boundaries

- SQLite chat history and the analysis cache are local to the backend process. Pinecone is the external persistent vector store; there is no application-owned relational database service in the deployment configuration.
- The analysis pipeline is deterministic with respect to its input candles, but live results can change as upstream exchange data changes.
- The analysis endpoint's 10-minute in-memory cache means a dashboard refresh can receive a recently computed result rather than trigger a new candle fetch.
- The Coinbase fallback and the primary exchange do not have identical pair/interval coverage.
- The chart is supplied by TradingView; backend-derived SMC zones and structure are shown in separate panels rather than drawn onto the embed.
- Sidebar sections such as Portfolio, Knowledge Base and Settings are placeholders, not implemented pages.
