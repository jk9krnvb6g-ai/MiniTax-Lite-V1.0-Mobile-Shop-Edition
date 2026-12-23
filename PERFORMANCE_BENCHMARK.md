# PERFORMANCE_BENCHMARK.md — MiniTax Lite V2.0

**Date:** 2026-12-23  
**Version:** `2.0.0` (DB Schema `v4`)  
**Environment:** Linux x64 sandbox (`Node.js v22.24.0`, `better-sqlite3`, Vite `8.4.0`, TypeScript `5.9.3`)  
**Integrity Rule:** Every measured value below came from actual tool execution in this sandbox. Windows x64 GUI / GPU / FPS / 60-minute soak metrics are marked **NOT RUN** (never fabricated).

## 1. Frontend Production Bundle (Before vs After)

| Metric | BEFORE | AFTER | Delta |
|---|---:|---:|---:|
| Main entry `dist/assets/index-*.js` | 789.05 kB (gzip 205.09 kB) | **706.04 kB (gzip 186.15 kB)** | **-83.01 kB (-10.5%)** |
| `vendor-exceljs-*.js` eager preload in `index.html` | Loaded statically via UI imports | **Lazy-only (NOT in `index.html`)** | **-929.36 kB (gzip -256.09 kB) off startup** |
| `vendor-jszip-*.js` eager preload in `index.html` | Loaded statically via UI imports | **Lazy-only (NOT in `index.html`)** | **-95.90 kB (gzip -28.47 kB) off startup** |
| Heavy-engine static imports in UI (`src/App.tsx`, `src/components/*`) | 8+ files | **0 files** | **100% removed** |
| Vite `INEFFECTIVE_DYNAMIC_IMPORT` warnings | Present | **0 warnings** | **Clean** |
| Total `dist/` size (including offline Thai fonts) | 2.9 MB | 2.9 MB | Unchanged (same assets, split lazily) |
| Production build time (`npm run build`) | ~1.09 s | 1.19 s | Normal variance |

### Eager `dist/index.html` Preload Modules (After)
Only these scripts load on initial Dashboard startup:
- `./assets/index-ChY52fr_.js`
- `./assets/rolldown-runtime-D5BBy9-T.js`
- `./assets/vendor-icons-4al9h7Yt.js`
- `./assets/vendor-react-CEZ3Imgk.js`
- `./assets/index-ChAeCKt_.css`

All heavy modules load strictly on demand: `pdfEngine` (`5.82 kB`), `printDocumentHtml` (`20.84 kB`), `reportEngine` (`22.67 kB`), `exportEngine` (`36.81 kB`), `vendor-jszip` (`95.90 kB`), `vendor-exceljs` (`929.36 kB`).

## 2. SQLite Scale Benchmark (Before vs After — Temp DB in `/tmp`, Median / P95)

| Docs | DB Size (After) | `startup150_dev_join` BEFORE → AFTER | `page50_issued` BEFORE → AFTER | `period_agg_2026_12` BEFORE → AFTER |
|---:|---:|---:|---:|---:|
| 100 | < 0.5 MB | 0.23/0.50 → 0.26/0.42 ms | 0.10/0.26 → 0.30/0.74 ms | 0.02/0.14 → **0.01/0.03 ms** |
| 1,000 | < 1.5 MB | 0.83/2.01 → **0.50/1.80 ms** | 0.43/0.79 → **0.25/0.28 ms** | 0.16/0.36 → **0.03/0.05 ms** |
| 10,000 | 10.19 MB | 4.71/6.03 → **0.48/0.86 ms** (**9.8×**) | 2.98/5.64 → **0.24/0.42 ms** (**12.4×**) | 1.60/1.85 → **0.36/0.65 ms** (**4.4×**) |
| 50,000 | 51.21 MB | 31.59/57.02 → **0.56/0.75 ms** (**56.4×**) | 31.12/49.50 → **0.24/0.26 ms** (**129.7×**) | 23.69/24.49 → **16.33/21.77 ms** (**-31.1%**) |
| 100,000 | 102.87 MB | **71.45/73.73 → 0.58/0.76 ms (123.2×)** | **60.19/64.85 → 0.24/0.32 ms (250.8×)** | **47.04/48.80 → 31.57/33.86 ms (-32.9%)** |

### `EXPLAIN QUERY PLAN` Verification at 100,000 Rows (After)
1. **`startup150_dev_join`:**
   - `CO-ROUTINE rd` → `SCAN documents USING INDEX idx_documents_issue_created` → `SCAN rd` → `SEARCH di USING INDEX idx_document_items_doc_line (document_id=?)` → **`SEARCH dev USING INDEX idx_device_identifiers_item_id (document_item_id=?)`**
   - Eliminated `SCAN dev` full-table scan completely.
2. **`page50_issued`:**
   - **`SEARCH documents USING INDEX idx_documents_status_deleted_issue_created (status=? AND is_deleted=?)`**
   - Eliminated `USE TEMP B-TREE FOR ORDER BY` completely.
3. **`period_agg_2026_12`:**
   - **`SEARCH documents USING INDEX idx_documents_period_status (tax_period=? AND status=? AND is_deleted=?)`**
   - Covers `tax_period`, `status`, and `is_deleted` in a single composite index seek.

## 3. IPC & DOM Workload Reduction
- Full-DB `reloadElectronState()` calls removed from 11 single-entity mutation paths (Settings save, First-Time Setup save, Customer save/delete/merge, Suggestion save/rename/delete/merge, Audit event log, Purchase VAT save).
- `DocumentHistoryView` rendered DOM rows capped at `25 / 50 / 100` per page (previously unbounded `.map()` over all filtered documents).
- `backdrop-blur` occurrences in `src/`: `2 → 0`.
- Recharts entry animations on Dashboard `<Bar>` / `<Pie>`: `enabled → disabled (isAnimationActive={false})`.

## 4. Metrics Not Measurable in Linux Headless Sandbox (Status: NOT RUN)
| Metric | Status | Notes |
|---|---|---|
| Windows x64 Cold/Warm Startup Duration | NOT RUN | Requires Windows x64 Portable runner |
| CPU Usage / GPU Usage / GPU Process Health | NOT RUN | Requires Electron desktop GUI on Windows |
| Scroll FPS (60 Hz Windows display) | NOT RUN | Requires real display & GPU compositor |
| Hardware Acceleration ON vs OFF A/B | NOT RUN | Read-only diagnostics IPC & `MINITAX_DISABLE_GPU=1` opt-in added |
| React DevTools Profiler Commit Timings | NOT RUN | Requires interactive Electron browser session |
| 60-minute Continuous Soak / Heap Growth | NOT RUN | Requires long-running Windows GUI session |
