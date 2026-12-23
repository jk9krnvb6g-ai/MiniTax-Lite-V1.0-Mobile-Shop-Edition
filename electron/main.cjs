/**
 * MiniTax Lite V2.0 — Simple Mobile Shop Edition (SAM-DEV V1.3 Desktop Adaptation)
 * Production Windows Desktop Main Process (Electron + Native SQLite WAL + Safe Migration + PDF Archiver)
 *
 * Canonical Portable Directory Structure:
 * MiniTax/
 * ├── MiniTax.exe
 * ├── config.json
 * ├── Data/
 * │   └── minitax.db
 * ├── Documents/
 * ├── Attachments/
 * ├── Backup/
 * ├── Reports/
 * ├── Assets/
 * ├── System/
 * │   ├── schema.sql
 * │   ├── maintenanceEngine.cjs
 * │   ├── updater.cjs
 * │   ├── Recovery/
 * │   └── Logs/
 * └── Tools/
 */

const PROCESS_START_NS = process.hrtime.bigint();

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const maintenance = require('./maintenanceEngine.cjs');

const STARTUP_MILESTONE_NAMES = [
  'Process Launch',
  'Electron Initialization',
  'Configuration Loading',
  'SQLite Connection',
  'Schema Validation',
  'Database Migration',
  'Automatic Backup',
  'BrowserWindow Creation',
  'Renderer Loading',
  'Dashboard Initialization',
  'Application Ready'
];

function parseCliFlag(flagName) {
  if (!Array.isArray(process.argv)) return null;
  const eqPrefix = `--${flagName}=`;
  for (let i = 0; i < process.argv.length; i++) {
    const arg = String(process.argv[i] || '');
    if (arg.startsWith(eqPrefix)) {
      return arg.slice(eqPrefix.length).trim();
    }
    if (arg === `--${flagName}` && process.argv[i + 1]) {
      return String(process.argv[i + 1]).trim();
    }
  }
  return null;
}

function getDistributionMode() {
  const portableEnv = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portableEnv && !isTempOrAsarPath(portableEnv)) {
    return 'SINGLE_PORTABLE';
  }
  if (app && app.isPackaged) {
    return 'UNPACKED_PORTABLE';
  }
  return 'DEV';
}

function createStartupProfiler(startNs = PROCESS_START_NS) {
  const milestones = {};
  let lastNs = startNs;
  let flushed = false;
  let cachedKind = null;

  const toMs = (ns) => Number((Number(ns) / 1e6).toFixed(2));

  const record = (name, overrideDurationMs = null) => {
    const nowNs = process.hrtime.bigint();
    const elapsedMs = toMs(nowNs - startNs);
    const deltaMs = overrideDurationMs !== null ? Number(Number(overrideDurationMs).toFixed(2)) : toMs(nowNs - lastNs);
    milestones[name] = {
      elapsedMs,
      durationMs: Math.max(0, deltaMs)
    };
    lastNs = nowNs;
    return milestones[name];
  };

  milestones['Process Launch'] = { elapsedMs: 0, durationMs: 0 };

  const detectStartupKind = (dirs) => {
    if (cachedKind) return cachedKind;
    const cliPerfMode = (parseCliFlag('perf-mode') || '').toLowerCase();
    if (cliPerfMode === 'cold') {
      cachedKind = 'COLD_START';
      return cachedKind;
    }
    if (cliPerfMode === 'warm') {
      cachedKind = 'WARM_START';
      return cachedKind;
    }
    try {
      const markerPath = path.join(dirs.logs, '.last_startup.json');
      if (fs.existsSync(markerPath)) {
        const raw = maintenance.stripUtf8Bom(fs.readFileSync(markerPath, 'utf8'));
        const parsed = JSON.parse(raw);
        const lastMs = Number(parsed?.timestampMs || 0);
        if (lastMs > 0 && Date.now() - lastMs <= 5 * 60 * 1000) {
          cachedKind = 'WARM_START';
          return cachedKind;
        }
      }
    } catch {
      // fallback to COLD_START
    }
    cachedKind = 'COLD_START';
    return cachedKind;
  };

  const getSummary = (dirs) => {
    const nowNs = process.hrtime.bigint();
    const totalMs = milestones['Application Ready']?.elapsedMs ?? toMs(nowNs - startNs);
    const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
    return {
      timestamp: new Date().toISOString(),
      version: maintenance.MINITAX_APP_VERSION,
      distributionMode: getDistributionMode(),
      startupKind: dirs ? detectStartupKind(dirs) : 'COLD_START',
      totalStartupMs: totalMs,
      rssMb,
      milestones: STARTUP_MILESTONE_NAMES.map((name) => ({
        stage: name,
        elapsedMs: milestones[name]?.elapsedMs ?? null,
        durationMs: milestones[name]?.durationMs ?? null
      }))
    };
  };

  const flush = (dirs, extraContext = {}) => {
    if (flushed || !dirs || !dirs.logs) return null;
    flushed = true;
    const summary = {
      ...getSummary(dirs),
      ...extraContext
    };
    try {
      if (!fs.existsSync(dirs.logs)) {
        fs.mkdirSync(dirs.logs, { recursive: true });
      }
      const logFile = path.join(dirs.logs, 'startup-performance.log');
      const stageParts = summary.milestones
        .map((m) => `${m.stage}=${m.elapsedMs ?? '-'}ms(+${m.durationMs ?? '-'}ms)`)
        .join(' | ');
      const line = `[${summary.timestamp}] [${summary.startupKind}] [${summary.distributionMode}] total=${summary.totalStartupMs}ms rss=${summary.rssMb}MB | ${stageParts}\n`;
      fs.appendFileSync(logFile, line, 'utf8');

      const markerPath = path.join(dirs.logs, '.last_startup.json');
      fs.writeFileSync(
        markerPath,
        JSON.stringify({ timestampMs: Date.now(), distributionMode: summary.distributionMode }),
        'utf8'
      );
    } catch {
      // Non-fatal logging error
    }
    return summary;
  };

  return {
    record,
    getSummary,
    flush
  };
}

function createAuditLogId() {
  if (typeof crypto.randomUUID === 'function') {
    return `log-${crypto.randomUUID()}`;
  }
  return `log-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Handle CLI updater invocation before GUI initialization (avoids external node.exe requirement)
if (Array.isArray(process.argv) && process.argv.includes('--updater-mode')) {
  const idx = process.argv.indexOf('--updater-mode');
  const updater = require('./updater.cjs');
  const exitCode = updater.runUpdaterCli(process.argv.slice(idx + 1));
  if (app && typeof app.exit === 'function') {
    app.exit(exitCode);
  } else {
    process.exit(exitCode);
  }
}

const PRINT_LAYOUT_MAP = {
  A4_PORTRAIT_ORIGINAL_AND_COPY: { pageSize: 'A4', orientation: 'PORTRAIT' },
  A4_PORTRAIT_TOP: { pageSize: 'A4', orientation: 'PORTRAIT' },
  A4_PORTRAIT_BOTTOM: { pageSize: 'A4', orientation: 'PORTRAIT' },
  A4_PORTRAIT: { pageSize: 'A4', orientation: 'PORTRAIT' },
  A4_PORTRAIT_TWO_DOCS_PER_SHEET: { pageSize: 'A4', orientation: 'PORTRAIT' },
  A5_LANDSCAPE: { pageSize: 'A5', orientation: 'LANDSCAPE' },
  A5_PORTRAIT: { pageSize: 'A5', orientation: 'PORTRAIT' },
  A4_LANDSCAPE_LEFT: { pageSize: 'A4', orientation: 'LANDSCAPE' },
  A4_LANDSCAPE_RIGHT: { pageSize: 'A4', orientation: 'LANDSCAPE' },
  A4_LANDSCAPE_ORIGINAL_AND_COPY: { pageSize: 'A4', orientation: 'LANDSCAPE' }
};

function createDefaultSettings(dirs) {
  return {
    shopName: 'ร้านค้าของคุณ',
    legalName: '',
    address: '',
    taxId: '',
    branchType: 'HEAD_OFFICE',
    branchCode: '00000',
    phone: '',
    email: '',
    isVatRegistered: true,
    vatEffectiveDate: '2026-01-01',
    defaultVatRate: 7,
    defaultPricingMode: 'INCLUSIVE',
    canIssueAbbreviatedTaxInvoice: true,
    numberingMode: 'ANNUAL',
    digitLength: 6,
    numberingScope: '',
    prefixes: {
      TAX: 'TAX',
      STAX: 'STAX',
      REC: 'REC',
      TR: 'TR',
      CN: 'CN',
      DN: 'DN'
    },
    dataDirectory: dirs ? dirs.data : 'MiniTax/Data',
    backupDirectory: dirs ? dirs.backup : 'MiniTax/Backup',
    backupDestinationType: 'EXTERNAL_HDD',
    autoBackupEnabled: true,
    autoBackupFrequency: 'DAILY',
    autoBackupTime: '18:00',
    backupOnExit: true,
    retentionDailyDays: 14,
    retentionWeeklyWeeks: 8,
    retentionMonthlyMonths: 12,
    encryptBackups: false,
    paperSize: 'A4',
    orientation: 'PORTRAIT',
    printLayout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
    defaultCopies: 2,
    printerName: 'เครื่องพิมพ์เลเซอร์ A4 มาตรฐาน',
    showLogoOnDocument: true,
    showSignatureBlocks: true,
    showImeiOnDocument: true,
    templateFooterNote: '',
    trustedUpdateRepo: 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition',
    theme: 'light',
    firstTimeSetupCompleted: false
  };
}

function isTempOrAsarPath(targetPath) {
  if (!targetPath) return true;
  const resolved = path.resolve(String(targetPath)).toLowerCase();
  const tmpResolved = path.resolve(os.tmpdir()).toLowerCase();
  if (resolved.includes('.asar')) return true;
  if (resolved === tmpResolved || resolved.startsWith(tmpResolved + path.sep)) return true;
  if (resolved.includes('\\appdata\\local\\temp\\') || resolved.includes('/appdata/local/temp/')) {
    return true;
  }
  return false;
}

function resolvePortableRoot() {
  const portableEnv = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portableEnv && !isTempOrAsarPath(portableEnv)) {
    return path.resolve(portableEnv);
  }
  if (app && app.isPackaged) {
    const execDir = path.dirname(process.execPath);
    if (!isTempOrAsarPath(execDir)) {
      return execDir;
    }
    try {
      return path.join(app.getPath('documents'), 'MiniTax');
    } catch {
      return path.join(os.homedir(), 'MiniTax');
    }
  }
  return path.resolve(__dirname, '..', 'MiniTax_Portable_Data');
}

function ensurePortableDirectories() {
  const dirs = maintenance.ensurePortableLayout(resolvePortableRoot());

  // Sync essential maintenance/schema files into portable System/ directory for offline tools
  const supportFiles = ['schema.sql', 'maintenanceEngine.cjs', 'updater.cjs'];
  for (const filename of supportFiles) {
    const dest = path.join(dirs.system, filename);
    if (fs.existsSync(dest)) continue;
    const candidates = [
      path.join(__dirname, filename),
      process.resourcesPath ? path.join(process.resourcesPath, 'System', filename) : null
    ].filter(Boolean);
    for (const src of candidates) {
      try {
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
          break;
        }
      } catch {
        // Non-fatal; will use bundled __dirname fallback
      }
    }
  }

  return dirs;
}

let dbInstance = null;
let dbInitError = null;
let currentSchemaVersion = maintenance.MINITAX_SCHEMA_VERSION;

function loadBetterSqlite3() {
  try {
    return require('better-sqlite3');
  } catch (primaryErr) {
    // Attempt explicit lookup inside app.asar.unpacked when packaged with ASAR
    if (process.resourcesPath) {
      const unpackedModule = path.join(
        process.resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        'better-sqlite3'
      );
      if (fs.existsSync(unpackedModule)) {
        return require(unpackedModule);
      }
    }
    throw primaryErr;
  }
}

function resolveSchemaSqlPath(dirs) {
  const candidates = [
    path.join(__dirname, 'schema.sql'),
    process.resourcesPath ? path.join(process.resourcesPath, 'System', 'schema.sql') : null,
    dirs ? path.join(dirs.system, 'schema.sql') : null
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function initSqliteDatabase(dirs, options = {}) {
  dbInitError = null;
  let candidateDb = null;
  const profiler = options.profiler || null;
  try {
    const Database = loadBetterSqlite3();
    candidateDb = new Database(dirs.dbFile);
    candidateDb.pragma('journal_mode = WAL');
    candidateDb.pragma('foreign_keys = ON');
    candidateDb.pragma('synchronous = NORMAL');
    candidateDb.pragma('busy_timeout = 5000');
    candidateDb.pragma('temp_store = MEMORY');
    candidateDb.pragma('cache_size = -16384');
    if (profiler) profiler.record('SQLite Connection');

    const hasMetaTable = Boolean(
      candidateDb
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='app_metadata' LIMIT 1")
        .get()
    );
    const hasDocsTable = Boolean(
      candidateDb
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='documents' LIMIT 1")
        .get()
    );
    const existingMeta = hasMetaTable
      ? candidateDb.prepare('SELECT schema_version, application_version FROM app_metadata LIMIT 1').get()
      : null;
    const isUpToDateFastSchema =
      hasMetaTable &&
      hasDocsTable &&
      existingMeta &&
      Number(existingMeta.schema_version || 0) >= maintenance.MINITAX_SCHEMA_VERSION;

    if (isUpToDateFastSchema && !options.fullSchemaSync) {
      // Ensure composite query indexes and master_suggestions tables/flags exist without re-running full DDL
      candidateDb.exec(
        'CREATE INDEX IF NOT EXISTS idx_documents_issue_created ON documents(issue_date DESC, created_at DESC);' +
          'CREATE INDEX IF NOT EXISTS idx_document_items_doc_line ON document_items(document_id, line_number ASC);' +
          'CREATE INDEX IF NOT EXISTS idx_device_identifiers_item_id ON device_identifiers(document_item_id);' +
          'CREATE INDEX IF NOT EXISTS idx_documents_status_deleted_issue_created ON documents(status, is_deleted, issue_date DESC, created_at DESC);' +
          'CREATE INDEX IF NOT EXISTS idx_documents_period_status ON documents(tax_period, status, is_deleted);'
      );
      if (typeof maintenance.ensureMasterDataTablesAndSeed === 'function') {
        maintenance.ensureMasterDataTablesAndSeed(candidateDb);
      }
      if (typeof maintenance.ensureSoftDeleteAndAuditColumns === 'function') {
        maintenance.ensureSoftDeleteAndAuditColumns(candidateDb);
      }
      if (String(existingMeta.application_version || '') !== maintenance.MINITAX_APP_VERSION) {
        const upgradeStamp = new Date().toISOString();
        candidateDb
          .prepare('UPDATE app_metadata SET application_version = ?')
          .run(maintenance.MINITAX_APP_VERSION);
        maintenance.appendMaintenanceLog(
          dirs.root,
          'INFO',
          'APP_VERSION_UPGRADE',
          `บันทึกการอัปเกรดโปรแกรมจาก v${existingMeta.application_version || 'unknown'} เป็น v${maintenance.MINITAX_APP_VERSION} โดยคง Database UUID และ Schema v${existingMeta.schema_version} เดิมครบถ้วน (${upgradeStamp})`
        );
      }
      currentSchemaVersion = Number(existingMeta.schema_version || maintenance.MINITAX_SCHEMA_VERSION);
      if (profiler) profiler.record('Database Migration', 0);
    } else if (hasMetaTable && hasDocsTable) {
      // Existing DB needing upgrade (e.g. v1 -> v2): backup + ALTER TABLE BEFORE running schema.sql indexes
      const migrationResult = maintenance.migrateDatabaseIfNeeded(candidateDb, dirs.root);
      currentSchemaVersion = migrationResult.schemaVersion || maintenance.MINITAX_SCHEMA_VERSION;
      const schemaPath = resolveSchemaSqlPath(dirs);
      if (!schemaPath) {
        throw new Error('ไม่พบไฟล์โครงสร้างฐานข้อมูล (electron/schema.sql)');
      }
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      candidateDb.exec(schemaSql);
      if (profiler) profiler.record('Database Migration');
    } else {
      // Fresh DB: execute schema.sql first, then initialize app_metadata
      const schemaPath = resolveSchemaSqlPath(dirs);
      if (!schemaPath) {
        throw new Error('ไม่พบไฟล์โครงสร้างฐานข้อมูล (electron/schema.sql)');
      }
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      candidateDb.exec(schemaSql);
      const migrationResult = maintenance.migrateDatabaseIfNeeded(candidateDb, dirs.root);
      currentSchemaVersion = migrationResult.schemaVersion || maintenance.MINITAX_SCHEMA_VERSION;
      if (profiler) profiler.record('Database Migration');
    }

    const integrityPragma = options.fullIntegrityCheck ? 'PRAGMA integrity_check' : 'PRAGMA quick_check(1)';
    const checkRow = candidateDb.prepare(integrityPragma).get();
    const checkVal = checkRow ? String(Object.values(checkRow)[0] || '').toLowerCase() : '';
    if (checkVal !== 'ok') {
      throw new Error(`ตรวจพบความเสียหายของฐานข้อมูล (${integrityPragma}: ${checkVal})`);
    }
    if (profiler) profiler.record('Schema Validation');

    dbInstance = candidateDb;
    return dbInstance;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    dbInitError = message;
    try {
      if (candidateDb && typeof candidateDb.close === 'function') {
        candidateDb.close();
      }
    } catch {
      // Ignore close error
    }
    dbInstance = null;
    maintenance.appendMaintenanceLog(
      dirs.root,
      'ERROR',
      'SQLITE_INIT',
      `ไม่สามารถเปิดฐานข้อมูล SQLite ได้: ${message}`
    );
    if (!options.silentDialog && dialog && typeof dialog.showErrorBox === 'function') {
      dialog.showErrorBox(
        'ไม่สามารถเปิดฐานข้อมูล SQLite ของ MiniTax Lite ได้',
        `ระบบไม่สามารถเชื่อมต่อหรือตรวจสอบไฟล์ฐานข้อมูล:\n${dirs.dbFile}\n\nสาเหตุ: ${message}\n\nกรุณาตรวจสอบสิทธิ์การเขียนโฟลเดอร์ หรือรัน Check_MiniTax.bat เพื่อตรวจสอบและกู้คืนข้อมูลจาก Backup/`
      );
    }
    return null;
  }
}

function isAutoGeneratedSystemFooter(note) {
  if (!note) return false;
  const trimmed = String(note).trim();
  if (!trimmed) return false;
  return (
    trimmed.includes('เอกสารนี้จัดทำโดยระบบ MiniTax Lite') ||
    trimmed.includes('กรุณาตรวจสอบสินค้าและหมายเลขเครื่อง (IMEI / Serial) ก่อนออกจากร้าน')
  );
}

function validateAndNormalizePhoneBackend(phone) {
  if (phone === undefined || phone === null || phone === '') return '';
  const str = String(phone);
  if (!/^[0-9-]+$/.test(str) || !/[0-9]/.test(str)) {
    throw new Error('เบอร์โทรศัพท์อนุญาตเฉพาะตัวเลข 0–9 และเครื่องหมายขีดกลาง (-) เท่านั้น');
  }
  return str;
}

function validateAndNormalizeTaxIdBackend(taxId, required = false) {
  const raw = taxId === undefined || taxId === null ? '' : String(taxId);
  if (raw === '') {
    if (required) {
      throw new Error('กรุณาระบุเลขประจำตัวผู้เสียภาษีอากรให้ครบ 13 หลัก');
    }
    return '';
  }
  if (!/^[0-9-]+$/.test(raw)) {
    throw new Error('เลขประจำตัวผู้เสียภาษีอากรอนุญาตเฉพาะตัวเลข 0–9 และเครื่องหมายขีดกลาง (-) เท่านั้น');
  }
  const digits = raw.replace(/-/g, '');
  if (!/^\d{13}$/.test(digits)) {
    throw new Error('เลขประจำตัวผู้เสียภาษีอากรต้องเป็นตัวเลขครบ 13 หลัก');
  }
  return digits;
}

function validateDocumentDiscountBackend(payload) {
  const rawDisc = payload && payload.documentDiscountSatang !== undefined ? payload.documentDiscountSatang : 0;
  if (typeof rawDisc !== 'number' || !Number.isFinite(rawDisc) || !Number.isInteger(rawDisc)) {
    throw new Error('ส่วนลดท้ายบิลไม่ถูกต้อง: ต้องเป็นตัวเลขจำนวนเต็มบาทที่ถูกต้อง (ห้ามเป็น NaN หรือ Infinity)');
  }
  if (rawDisc < 0) {
    throw new Error('ส่วนลดท้ายบิลต้องไม่ติดลบ');
  }
  if (rawDisc % 100 !== 0) {
    throw new Error('ส่วนลดท้ายบิลต้องเป็นจำนวนเต็มบาท (0–9) เท่านั้น ไม่รองรับจุดทศนิยม');
  }
  const items = Array.isArray(payload && payload.items) ? payload.items : [];
  let maxDiscountableSatang = 0;
  if (items.length > 0) {
    for (const item of items) {
      const qty = Math.max(0, Number(item.quantity) || 0);
      const unitPrice = Math.max(0, Math.round(Number(item.unitPriceSatang) || 0));
      const gross = Math.round(qty * unitPrice);
      const itemDisc = Math.min(gross, Math.max(0, Math.round(Number(item.discountSatang) || 0)));
      maxDiscountableSatang += Math.max(0, gross - itemDisc);
    }
  } else if (payload && payload.subtotalSatang !== undefined) {
    maxDiscountableSatang = Math.max(
      0,
      Number(payload.subtotalSatang || 0) - Number(payload.itemDiscountTotalSatang || 0)
    );
  }
  if (rawDisc > maxDiscountableSatang) {
    throw new Error('ส่วนลดท้ายบิลต้องไม่เกินยอดรวมหลังหักส่วนลดรายการสินค้า');
  }
  return rawDisc;
}

function readSettingsFromDb(db, dirs) {
  const defaults = createDefaultSettings(dirs);
  const row = db.prepare('SELECT * FROM settings WHERE id = 1 LIMIT 1').get();
  if (!row) {
    const docCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM documents').get();
    if (docCountRow && Number(docCountRow.cnt) > 0) {
      defaults.firstTimeSetupCompleted = true;
    }
    return defaults;
  }

  const safeParse = (raw) => {
    try {
      return raw ? JSON.parse(maintenance.stripUtf8Bom(raw)) : {};
    } catch {
      return {};
    }
  };

  const merged = {
    ...defaults,
    ...safeParse(row.shop_json),
    ...safeParse(row.vat_json),
    ...safeParse(row.numbering_json),
    ...safeParse(row.printing_json),
    ...safeParse(row.preferences_json)
  };

  if (isAutoGeneratedSystemFooter(merged.templateFooterNote)) {
    merged.templateFooterNote = '';
  }

  if (!merged.printLayout || !PRINT_LAYOUT_MAP[merged.printLayout]) {
    merged.printLayout = 'A4_PORTRAIT_ORIGINAL_AND_COPY';
  }
  const spec = PRINT_LAYOUT_MAP[merged.printLayout];
  if (spec) {
    merged.paperSize = spec.pageSize;
    merged.orientation = spec.orientation;
  }
  return merged;
}

function saveSettingsToDb(db, dirs, partial) {
  const current = readSettingsFromDb(db, dirs);
  const nextLayout =
    partial && partial.printLayout && PRINT_LAYOUT_MAP[partial.printLayout]
      ? partial.printLayout
      : current.printLayout;
  const spec = PRINT_LAYOUT_MAP[nextLayout] || { pageSize: 'A4', orientation: 'PORTRAIT' };

  const updated = {
    ...current,
    ...(partial || {}),
    printLayout: nextLayout,
    paperSize: partial && partial.printLayout ? spec.pageSize : partial?.paperSize || current.paperSize,
    orientation:
      partial && partial.printLayout ? spec.orientation : partial?.orientation || current.orientation
  };

  if (isAutoGeneratedSystemFooter(updated.templateFooterNote)) {
    updated.templateFooterNote = '';
  }
  if (updated.phone) {
    updated.phone = validateAndNormalizePhoneBackend(updated.phone);
  }
  if (updated.taxId) {
    updated.taxId = validateAndNormalizeTaxIdBackend(updated.taxId, false);
  }

  const shopJson = JSON.stringify({
    shopName: updated.shopName,
    legalName: updated.legalName,
    address: updated.address,
    taxId: updated.taxId,
    branchType: updated.branchType,
    branchCode: updated.branchCode,
    phone: updated.phone,
    email: updated.email,
    logoDataUrl: updated.logoDataUrl
  });

  const vatJson = JSON.stringify({
    isVatRegistered: updated.isVatRegistered,
    vatEffectiveDate: updated.vatEffectiveDate,
    defaultVatRate: updated.defaultVatRate,
    defaultPricingMode: updated.defaultPricingMode,
    canIssueAbbreviatedTaxInvoice: updated.canIssueAbbreviatedTaxInvoice
  });

  const numberingJson = JSON.stringify({
    numberingMode: updated.numberingMode,
    digitLength: updated.digitLength,
    numberingScope: updated.numberingScope,
    prefixes: updated.prefixes
  });

  const printingJson = JSON.stringify({
    paperSize: updated.paperSize,
    orientation: updated.orientation,
    printLayout: updated.printLayout,
    defaultCopies: updated.defaultCopies,
    printerName: updated.printerName,
    showLogoOnDocument: updated.showLogoOnDocument,
    showSignatureBlocks: updated.showSignatureBlocks,
    showImeiOnDocument: updated.showImeiOnDocument,
    templateFooterNote: updated.templateFooterNote
  });

  const preferencesJson = JSON.stringify({
    dataDirectory: updated.dataDirectory,
    backupDirectory: updated.backupDirectory,
    backupDestinationType: updated.backupDestinationType,
    autoBackupEnabled: updated.autoBackupEnabled,
    autoBackupFrequency: updated.autoBackupFrequency,
    autoBackupTime: updated.autoBackupTime,
    backupOnExit: updated.backupOnExit,
    retentionDailyDays: updated.retentionDailyDays,
    retentionWeeklyWeeks: updated.retentionWeeklyWeeks,
    retentionMonthlyMonths: updated.retentionMonthlyMonths,
    encryptBackups: updated.encryptBackups,
    trustedUpdateRepo: updated.trustedUpdateRepo,
    theme: updated.theme,
    firstTimeSetupCompleted: updated.firstTimeSetupCompleted
  });

  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO settings (id, shop_json, vat_json, numbering_json, printing_json, preferences_json, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       shop_json = excluded.shop_json,
       vat_json = excluded.vat_json,
       numbering_json = excluded.numbering_json,
       printing_json = excluded.printing_json,
       preferences_json = excluded.preferences_json,
       updated_at = excluded.updated_at`
  ).run(shopJson, vatJson, numberingJson, printingJson, preferencesJson, nowIso);

  db.prepare(
    `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
     VALUES (?, 'UPDATE_SETTINGS', 'SETTINGS', 'Default', ?, 'DESKTOP', ?)`
  ).run(createAuditLogId(), nowIso, 'บันทึกการตั้งค่าร้านค้าและระบบลงฐานข้อมูล SQLite');

  return updated;
}

function readCustomersFromDb(db) {
  const rows = db
    .prepare(
      `SELECT id, customer_type, name, company_name, tax_id, address, branch_type, branch_code,
              phone, email, notes, created_at, updated_at
       FROM customers
       ORDER BY updated_at DESC`
    )
    .all();

  return rows.map((r) => ({
    id: r.id,
    customerType: r.customer_type,
    name: r.name,
    companyName: r.company_name || undefined,
    taxId: r.tax_id || '',
    address: r.address || '',
    branchType: r.branch_type || 'HEAD_OFFICE',
    branchCode: r.branch_code || '00000',
    phone: r.phone || '',
    email: r.email || undefined,
    notes: r.notes || undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }));
}

function saveCustomerToDb(db, customerInput) {
  const normalizedPhone = customerInput.phone
    ? validateAndNormalizePhoneBackend(customerInput.phone)
    : undefined;
  const normalizedTaxId = customerInput.taxId
    ? validateAndNormalizeTaxIdBackend(customerInput.taxId, false)
    : undefined;
  const normalizedInput = {
    ...customerInput,
    phone: normalizedPhone || undefined,
    taxId: normalizedTaxId || undefined,
  };

  const nowIso = new Date().toISOString();
  const id = normalizedInput.id || `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const existing = db.prepare('SELECT id, created_at FROM customers WHERE id = ? LIMIT 1').get(id);
  const createdAt = existing ? existing.created_at : nowIso;

  db.prepare(
    `INSERT INTO customers (
       id, customer_type, name, company_name, tax_id, address, branch_type, branch_code,
       phone, email, notes, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       customer_type = excluded.customer_type,
       name = excluded.name,
       company_name = excluded.company_name,
       tax_id = excluded.tax_id,
       address = excluded.address,
       branch_type = excluded.branch_type,
       branch_code = excluded.branch_code,
       phone = excluded.phone,
       email = excluded.email,
       notes = excluded.notes,
       updated_at = excluded.updated_at`
  ).run(
    id,
    normalizedInput.customerType || 'INDIVIDUAL',
    normalizedInput.name || '',
    normalizedInput.companyName || null,
    normalizedInput.taxId || null,
    normalizedInput.address || null,
    normalizedInput.branchType || 'HEAD_OFFICE',
    normalizedInput.branchCode || '00000',
    normalizedInput.phone || null,
    normalizedInput.email || null,
    normalizedInput.notes || null,
    createdAt,
    nowIso
  );

  db.prepare(
    `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
     VALUES (?, ?, 'CUSTOMER', ?, ?, 'DESKTOP', ?)`
  ).run(
    createAuditLogId(),
    existing ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER',
    id,
    nowIso,
    `${existing ? 'แก้ไขข้อมูลลูกค้า' : 'เพิ่มลูกค้าใหม่'}: ${normalizedInput.companyName || normalizedInput.name}`
  );

  return {
    ...normalizedInput,
    id,
    createdAt,
    updatedAt: nowIso
  };
}

function deleteCustomerFromDb(db, customerId) {
  const cleanId = String(customerId || '').trim();
  if (!cleanId) {
    return { ok: false, deletedId: '', messageTh: 'ไม่สามารถลบข้อมูลได้' };
  }
  const tx = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM customers WHERE id = ? LIMIT 1').get(cleanId);
    if (!existing) {
      throw new Error('ไม่พบข้อมูลลูกค้าที่ต้องการลบ');
    }
    // Hard delete customer ONLY; NEVER cascade-delete financial documents or alter issued snapshots
    const info = db.prepare('DELETE FROM customers WHERE id = ?').run(cleanId);
    if (!info || info.changes < 1) {
      throw new Error('ไม่สามารถลบข้อมูลลูกค้าได้');
    }
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
       VALUES (?, 'HARD_DELETE_CUSTOMER', 'CUSTOMER', ?, ?, 'DESKTOP', ?)`
    ).run(createAuditLogId(), cleanId, nowIso, `ลบข้อมูลลูกค้าถาวร (ID: ${cleanId})`);
    return { ok: true, deletedId: cleanId, messageTh: 'ลบข้อมูลสำเร็จ' };
  });
  return tx();
}

function mergeCustomersInDb(db, primaryCustomerId, duplicateCustomerIds) {
  const primaryId = String(primaryCustomerId || '').trim();
  const dupIds = Array.from(
    new Set((duplicateCustomerIds || []).map((x) => String(x || '').trim()).filter((x) => x && x !== primaryId))
  );
  if (!primaryId || dupIds.length === 0) {
    throw new Error('กรุณาเลือกลูกค้าหลักและลูกค้าซ้ำที่ต้องการรวม');
  }
  const tx = db.transaction(() => {
    const primary = db.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').get(primaryId);
    if (!primary) {
      throw new Error('ไม่พบข้อมูลลูกค้าหลักที่เลือก');
    }
    const nowIso = new Date().toISOString();
    const deletedIds = [];
    // Only update DRAFT documents' buyer_snapshot.customerId; NEVER modify ISSUED/CANCELLED/REPLACED snapshots
    const draftRows = db
      .prepare("SELECT id, buyer_snapshot_json FROM documents WHERE status = 'DRAFT'")
      .all();
    const updateDraftStmt = db.prepare(
      'UPDATE documents SET buyer_snapshot_json = ?, updated_at = ? WHERE id = ?'
    );
    const deleteStmt = db.prepare('DELETE FROM customers WHERE id = ?');

    for (const dupId of dupIds) {
      const exists = db.prepare('SELECT id FROM customers WHERE id = ? LIMIT 1').get(dupId);
      if (!exists) continue;
      for (const draft of draftRows) {
        try {
          const snap = JSON.parse(draft.buyer_snapshot_json || '{}');
          if (snap.customerId === dupId) {
            snap.customerId = primaryId;
            updateDraftStmt.run(JSON.stringify(snap), nowIso, draft.id);
          }
        } catch {
          // Skip malformed draft snapshot
        }
      }
      const res = deleteStmt.run(dupId);
      if (res && res.changes > 0) {
        deletedIds.push(dupId);
      }
    }

    db.prepare(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
       VALUES (?, 'MERGE_CUSTOMERS', 'CUSTOMER', ?, ?, 'DESKTOP', ?)`
    ).run(
      createAuditLogId(),
      primaryId,
      nowIso,
      `รวมข้อมูลลูกค้าซ้ำ ${deletedIds.length} รายการเข้าสู่รายการหลัก (ID: ${primaryId})`
    );

    return {
      ok: true,
      primaryCustomer: {
        id: primary.id,
        customerType: primary.customer_type,
        name: primary.name,
        companyName: primary.company_name || undefined,
        taxId: primary.tax_id || undefined,
        address: primary.address || undefined,
        branchType: primary.branch_type || 'HEAD_OFFICE',
        branchCode: primary.branch_code || '00000',
        phone: primary.phone || undefined,
        email: primary.email || undefined,
        notes: primary.notes || undefined,
        createdAt: primary.created_at,
        updatedAt: primary.updated_at
      },
      deletedIds,
      messageTh: 'รวมข้อมูลสำเร็จ'
    };
  });
  return tx();
}

const ALLOWED_SUGGESTION_CATEGORIES = new Set([
  'PRODUCT_NAME',
  'BRAND',
  'MODEL',
  'RAM',
  'STORAGE',
  'COLOR',
  'WARRANTY'
]);

function mapSuggestionRow(r) {
  return {
    id: r.id,
    category: r.category,
    value: r.value,
    normalizedValue: r.normalized_value,
    parentBrand: r.parent_brand || '',
    normalizedParentBrand: r.normalized_parent_brand || '',
    defaultCategory: r.default_category || undefined,
    defaultUnitPriceSatang: r.default_unit_price_satang != null ? Number(r.default_unit_price_satang) : undefined,
    usageCount: Number(r.usage_count || 0),
    lastUsedAt: r.last_used_at || undefined,
    isSeed: Boolean(r.is_seed),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function readMasterSuggestionsFromDb(db, category = null) {
  if (!db) return [];
  if (category && ALLOWED_SUGGESTION_CATEGORIES.has(category)) {
    const rows = db
      .prepare(
        `SELECT * FROM master_suggestions
         WHERE category = ?
         ORDER BY usage_count DESC, COALESCE(last_used_at, '') DESC, value COLLATE NOCASE ASC`
      )
      .all(category);
    return rows.map(mapSuggestionRow);
  }
  const rows = db
    .prepare(
      `SELECT * FROM master_suggestions
       ORDER BY category ASC, usage_count DESC, COALESCE(last_used_at, '') DESC, value COLLATE NOCASE ASC`
    )
    .all();
  return rows.map(mapSuggestionRow);
}

function readAppFlagsFromDb(db) {
  if (!db) return [];
  try {
    return db.prepare('SELECT flag_key, flag_value, updated_at FROM app_flags').all();
  } catch {
    return [];
  }
}

function saveMasterSuggestionToDb(db, input) {
  const category = String(input?.category || '').trim().toUpperCase();
  const value = maintenance.cleanSuggestionText(input?.value);
  const normVal = maintenance.normalizeSuggestionText(value);
  const parentBrand = category === 'MODEL' ? maintenance.cleanSuggestionText(input?.parentBrand) : '';
  const normParent = category === 'MODEL' ? maintenance.normalizeSuggestionText(parentBrand) : '';

  if (!ALLOWED_SUGGESTION_CATEGORIES.has(category) || !normVal) {
    return { ok: false, messageTh: 'ไม่สามารถบันทึกข้อมูลได้' };
  }

  const nowIso = new Date().toISOString();
  const existingByKey = db
    .prepare(
      `SELECT * FROM master_suggestions
       WHERE category = ? AND normalized_parent_brand = ? AND normalized_value = ? LIMIT 1`
    )
    .get(category, normParent, normVal);

  if (existingByKey && (!input.id || existingByKey.id !== input.id)) {
    return {
      ok: false,
      duplicateWith: mapSuggestionRow(existingByKey),
      messageTh: 'พบข้อมูลซ้ำ'
    };
  }

  const isUpdate = Boolean(input.id && db.prepare('SELECT id FROM master_suggestions WHERE id = ?').get(input.id));
  const id = input.id || `sug-${category.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (isUpdate) {
    db.prepare(
      `UPDATE master_suggestions
       SET value = ?, normalized_value = ?, parent_brand = ?, normalized_parent_brand = ?,
           default_category = COALESCE(?, default_category),
           default_unit_price_satang = COALESCE(?, default_unit_price_satang),
           updated_at = ?
       WHERE id = ?`
    ).run(
      value,
      normVal,
      parentBrand,
      normParent,
      input.defaultCategory || null,
      input.defaultUnitPriceSatang != null ? Number(input.defaultUnitPriceSatang) : null,
      nowIso,
      id
    );
  } else {
    db.prepare(
      `INSERT INTO master_suggestions (
        id, category, value, normalized_value, parent_brand, normalized_parent_brand,
        default_category, default_unit_price_satang, usage_count, last_used_at, is_seed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 0, ?, ?)`
    ).run(
      id,
      category,
      value,
      normVal,
      parentBrand,
      normParent,
      input.defaultCategory || null,
      input.defaultUnitPriceSatang != null ? Number(input.defaultUnitPriceSatang) : null,
      nowIso,
      nowIso
    );
  }

  db.prepare(
    `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
     VALUES (?, ?, 'MASTER_DATA', ?, ?, 'DESKTOP', ?)`
  ).run(
    createAuditLogId(),
    isUpdate ? 'UPDATE_SUGGESTION' : 'CREATE_SUGGESTION',
    id,
    nowIso,
    `${isUpdate ? 'แก้ไข' : 'เพิ่ม'}ข้อมูลแนะนำ (${category}): ${value}`
  );

  const saved = db.prepare('SELECT * FROM master_suggestions WHERE id = ? LIMIT 1').get(id);
  return {
    ok: true,
    suggestion: mapSuggestionRow(saved),
    messageTh: isUpdate ? 'แก้ไขข้อมูลสำเร็จ' : 'เพิ่มข้อมูลสำเร็จ'
  };
}

function renameMasterSuggestionInDb(db, id, newValue, parentBrandOverride = undefined) {
  const cleanId = String(id || '').trim();
  const existing = db.prepare('SELECT * FROM master_suggestions WHERE id = ? LIMIT 1').get(cleanId);
  if (!existing) {
    return { ok: false, messageTh: 'ไม่สามารถบันทึกข้อมูลได้' };
  }
  const value = maintenance.cleanSuggestionText(newValue);
  const normVal = maintenance.normalizeSuggestionText(value);
  if (!normVal) {
    return { ok: false, messageTh: 'ไม่สามารถบันทึกข้อมูลได้' };
  }
  const parentBrand =
    existing.category === 'MODEL'
      ? maintenance.cleanSuggestionText(parentBrandOverride !== undefined ? parentBrandOverride : existing.parent_brand)
      : '';
  const normParent = existing.category === 'MODEL' ? maintenance.normalizeSuggestionText(parentBrand) : '';

  const collision = db
    .prepare(
      `SELECT * FROM master_suggestions
       WHERE category = ? AND normalized_parent_brand = ? AND normalized_value = ? AND id != ? LIMIT 1`
    )
    .get(existing.category, normParent, normVal, cleanId);

  if (collision) {
    return {
      ok: false,
      duplicateWith: mapSuggestionRow(collision),
      messageTh: 'พบข้อมูลซ้ำ'
    };
  }

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE master_suggestions
     SET value = ?, normalized_value = ?, parent_brand = ?, normalized_parent_brand = ?, updated_at = ?
     WHERE id = ?`
  ).run(value, normVal, parentBrand, normParent, nowIso, cleanId);

  db.prepare(
    `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
     VALUES (?, 'RENAME_SUGGESTION', 'MASTER_DATA', ?, ?, 'DESKTOP', ?)`
  ).run(createAuditLogId(), cleanId, nowIso, `แก้ไขชื่อรายการแนะนำ (${existing.category}): ${value}`);

  const updated = db.prepare('SELECT * FROM master_suggestions WHERE id = ? LIMIT 1').get(cleanId);
  return {
    ok: true,
    suggestion: mapSuggestionRow(updated),
    messageTh: 'แก้ไขข้อมูลสำเร็จ'
  };
}

function deleteMasterSuggestionFromDb(db, id) {
  const cleanId = String(id || '').trim();
  if (!cleanId) {
    return { ok: false, deletedId: '', messageTh: 'ไม่สามารถลบข้อมูลได้' };
  }
  const tx = db.transaction(() => {
    const existing = db.prepare('SELECT id, category FROM master_suggestions WHERE id = ? LIMIT 1').get(cleanId);
    if (!existing) {
      throw new Error('ไม่พบรายการที่ต้องการลบ');
    }
    const info = db.prepare('DELETE FROM master_suggestions WHERE id = ?').run(cleanId);
    if (!info || info.changes < 1) {
      throw new Error('ไม่สามารถลบข้อมูลได้');
    }
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
       VALUES (?, 'HARD_DELETE_SUGGESTION', 'MASTER_DATA', ?, ?, 'DESKTOP', ?)`
    ).run(createAuditLogId(), cleanId, nowIso, `ลบข้อมูลแนะนำถาวร (${existing.category})`);
    return { ok: true, deletedId: cleanId, messageTh: 'ลบข้อมูลสำเร็จ' };
  });
  return tx();
}

function mergeMasterSuggestionsInDb(db, sourceId, targetId) {
  const srcId = String(sourceId || '').trim();
  const tgtId = String(targetId || '').trim();
  if (!srcId || !tgtId || srcId === tgtId) {
    return { ok: false, messageTh: 'ไม่สามารถบันทึกข้อมูลได้' };
  }
  const tx = db.transaction(() => {
    const src = db.prepare('SELECT * FROM master_suggestions WHERE id = ? LIMIT 1').get(srcId);
    const tgt = db.prepare('SELECT * FROM master_suggestions WHERE id = ? LIMIT 1').get(tgtId);
    if (!src || !tgt || src.category !== tgt.category) {
      throw new Error('ข้อมูลที่ต้องการรวมไม่ถูกต้อง');
    }
    const nowIso = new Date().toISOString();
    const totalUsage = Number(src.usage_count || 0) + Number(tgt.usage_count || 0);
    const latestUsed =
      [src.last_used_at, tgt.last_used_at].filter(Boolean).sort().pop() || null;

    db.prepare(
      `UPDATE master_suggestions
       SET usage_count = ?, last_used_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(totalUsage, latestUsed, nowIso, tgtId);
    db.prepare('DELETE FROM master_suggestions WHERE id = ?').run(srcId);

    db.prepare(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
       VALUES (?, 'MERGE_SUGGESTIONS', 'MASTER_DATA', ?, ?, 'DESKTOP', ?)`
    ).run(createAuditLogId(), tgtId, nowIso, `รวมข้อมูลแนะนำซ้ำ (${tgt.category})`);

    const updated = db.prepare('SELECT * FROM master_suggestions WHERE id = ? LIMIT 1').get(tgtId);
    return { ok: true, suggestion: mapSuggestionRow(updated), messageTh: 'รวมข้อมูลสำเร็จ' };
  });
  return tx();
}

function upsertLearnedSuggestion(db, category, rawValue, nowIso, opts = {}) {
  const value = maintenance.cleanSuggestionText(rawValue);
  const normVal = maintenance.normalizeSuggestionText(value);
  if (!normVal || !ALLOWED_SUGGESTION_CATEGORIES.has(category)) return;
  const parentBrand = category === 'MODEL' ? maintenance.cleanSuggestionText(opts.parentBrand) : '';
  const normParent = category === 'MODEL' ? maintenance.normalizeSuggestionText(parentBrand) : '';

  const existing = db
    .prepare(
      `SELECT id FROM master_suggestions
       WHERE category = ? AND normalized_parent_brand = ? AND normalized_value = ? LIMIT 1`
    )
    .get(category, normParent, normVal);

  if (existing) {
    db.prepare(
      `UPDATE master_suggestions
       SET usage_count = usage_count + 1,
           last_used_at = ?,
           default_category = COALESCE(?, default_category),
           default_unit_price_satang = COALESCE(?, default_unit_price_satang),
           updated_at = ?
       WHERE id = ?`
    ).run(
      nowIso,
      opts.defaultCategory || null,
      opts.defaultUnitPriceSatang != null ? Number(opts.defaultUnitPriceSatang) : null,
      nowIso,
      existing.id
    );
  } else {
    const id = `sug-${category.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    db.prepare(
      `INSERT INTO master_suggestions (
        id, category, value, normalized_value, parent_brand, normalized_parent_brand,
        default_category, default_unit_price_satang, usage_count, last_used_at, is_seed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?)`
    ).run(
      id,
      category,
      value,
      normVal,
      parentBrand,
      normParent,
      opts.defaultCategory || null,
      opts.defaultUnitPriceSatang != null ? Number(opts.defaultUnitPriceSatang) : null,
      nowIso,
      nowIso,
      nowIso
    );
  }
}

/**
 * Smart Learning: Called ONLY when a document is successfully ISSUED.
 * NEVER learns while typing, on DRAFT, or on failed issuance.
 * NEVER learns IMEI 1, IMEI 2, or Serial Number.
 */
function learnMasterDataFromIssuedDocument(db, items, nowIso) {
  const ts = nowIso || new Date().toISOString();
  for (const item of items || []) {
    if (item.description) {
      upsertLearnedSuggestion(db, 'PRODUCT_NAME', item.description, ts, {
        defaultCategory: item.category || undefined,
        defaultUnitPriceSatang: item.unitPriceSatang != null ? Number(item.unitPriceSatang) : undefined
      });
    }
    for (const dev of item.devices || []) {
      // Strictly exclude IMEI 1, IMEI 2, and Serial Number
      if (dev.brand) upsertLearnedSuggestion(db, 'BRAND', dev.brand, ts);
      if (dev.model) {
        upsertLearnedSuggestion(db, 'MODEL', dev.model, ts, {
          parentBrand: dev.brand || ''
        });
      }
      if (dev.ram) upsertLearnedSuggestion(db, 'RAM', dev.ram, ts);
      if (dev.storageCapacity) upsertLearnedSuggestion(db, 'STORAGE', dev.storageCapacity, ts);
      if (dev.color) upsertLearnedSuggestion(db, 'COLOR', dev.color, ts);
      if (dev.warrantyPeriod) upsertLearnedSuggestion(db, 'WARRANTY', dev.warrantyPeriod, ts);
    }
  }
}

function mapDocumentRows(docRows, itemRows, deviceRows) {
  const devicesByItem = new Map();
  for (const d of deviceRows) {
    if (!devicesByItem.has(d.document_item_id)) {
      devicesByItem.set(d.document_item_id, []);
    }
    devicesByItem.get(d.document_item_id).push({
      id: d.id,
      imei1: d.imei_1 || undefined,
      imei2: d.imei_2 || undefined,
      serialNumber: d.serial_number || undefined,
      brand: d.brand || undefined,
      model: d.model || undefined,
      storageCapacity: d.storage_capacity || undefined,
      ram: d.ram || undefined,
      color: d.color || undefined,
      condition: d.condition || undefined,
      warrantyPeriod: d.warranty_period || undefined,
      warrantyExpireDate: d.warranty_expire_date || undefined,
      notes: d.notes || undefined
    });
  }

  const itemsByDoc = new Map();
  for (const it of itemRows) {
    if (!itemsByDoc.has(it.document_id)) {
      itemsByDoc.set(it.document_id, []);
    }
    const gross = Math.round(Number(it.quantity) * Number(it.unit_price_satang));
    const afterItemDisc = Math.max(0, gross - Number(it.discount_satang || 0));
    itemsByDoc.get(it.document_id).push({
      id: it.id,
      productCode: it.product_code || undefined,
      category: it.category,
      description: it.description,
      unit: it.unit || undefined,
      quantity: Number(it.quantity),
      unitPriceSatang: Number(it.unit_price_satang),
      discountSatang: Number(it.discount_satang || 0),
      taxTreatment: it.tax_treatment || 'STANDARD',
      vatRate: Number(it.vat_rate ?? 7),
      devices: devicesByItem.get(it.id) || [],
      grossBeforeDiscountSatang: gross,
      lineTotalAfterItemDiscountSatang: afterItemDisc,
      allocatedDocDiscountSatang: 0,
      netLineAmountSatang: Number(it.line_grand_total_satang),
      taxBaseSatang: Number(it.tax_base_satang),
      vatAmountSatang: Number(it.vat_amount_satang),
      lineGrandTotalSatang: Number(it.line_grand_total_satang)
    });
  }

  const safeJson = (str) => {
    try {
      return str ? JSON.parse(str) : {};
    } catch {
      return {};
    }
  };

  return docRows.map((r) => ({
    id: r.id,
    idempotencyKey: r.idempotency_key || undefined,
    documentType: r.document_type,
    documentNumber: r.document_number,
    status: r.status,
    transactionId: r.transaction_id,
    countsAsPrimarySale: Boolean(r.counts_as_primary_sale),
    recognizesOutputVat: Boolean(r.recognizes_output_vat),
    issueDate: r.issue_date,
    salesDate: r.sales_date,
    taxDate: r.tax_date,
    taxPeriod: r.tax_period,
    pricingMode: r.pricing_mode,
    vatRate: Number(r.vat_rate),
    sellerSnapshot: safeJson(r.seller_snapshot_json),
    buyerSnapshot: safeJson(r.buyer_snapshot_json),
    contractNumber: r.contract_number ?? null,
    items: itemsByDoc.get(r.id) || [],
    subtotalSatang: Number(r.subtotal_satang),
    itemDiscountTotalSatang: Number(r.item_discount_total_satang),
    documentDiscountSatang: Number(r.document_discount_satang),
    totalDiscountSatang: Number(r.total_discount_satang),
    standardTaxBaseSatang: Number(r.standard_tax_base_satang),
    zeroRatedBaseSatang: Number(r.zero_rated_base_satang),
    exemptBaseSatang: Number(r.exempt_base_satang),
    taxableAmountSatang: Number(r.taxable_amount_satang),
    totalBeforeVatSatang: Number(r.total_before_vat_satang),
    vatAmountSatang: Number(r.vat_amount_satang),
    grandTotalSatang: Number(r.grand_total_satang),
    thaiAmountInWords: r.thai_amount_in_words,
    paymentMethod: r.payment_method,
    paidAmountSatang: Number(r.paid_amount_satang),
    outstandingSatang: Number(r.outstanding_satang),
    referenceDocumentId: r.reference_document_id || undefined,
    referenceDocumentNumber: r.reference_document_number || undefined,
    referenceDocumentDate: r.reference_document_date || undefined,
    adjustmentReason: r.adjustment_reason || undefined,
    originalAmountSatang:
      r.original_amount_satang !== null && r.original_amount_satang !== undefined
        ? Number(r.original_amount_satang)
        : undefined,
    correctedAmountSatang:
      r.corrected_amount_satang !== null && r.corrected_amount_satang !== undefined
        ? Number(r.corrected_amount_satang)
        : undefined,
    differenceAmountSatang:
      r.difference_amount_satang !== null && r.difference_amount_satang !== undefined
        ? Number(r.difference_amount_satang)
        : undefined,
    cancelledAt: r.cancelled_at || undefined,
    cancelledBy: r.cancelled_by || undefined,
    cancellationReason: r.cancellation_reason || undefined,
    replacedByDocumentId: r.replaced_by_document_id || undefined,
    replacedByDocumentNumber: r.replaced_by_document_number || undefined,
    isDeleted: Boolean(r.is_deleted),
    deletedAt: r.deleted_at || undefined,
    deletedBy: r.deleted_by || undefined,
    deletedReason: r.deleted_reason || undefined,
    notes: r.notes || undefined,
    templateVersion: r.template_version,
    archivedPdfPath: r.archived_pdf_path || undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }));
}

function summarizeDocForAudit(doc) {
  if (!doc) return null;
  const buyer = doc.buyerSnapshot || {};
  const items = Array.isArray(doc.items) ? doc.items : [];
  return {
    status: doc.status,
    isDeleted: Boolean(doc.isDeleted),
    deletedReason: doc.deletedReason || undefined,
    cancellationReason: doc.cancellationReason || undefined,
    buyerName: buyer.name || '',
    buyerTaxId: buyer.taxId || '',
    buyerPhone: buyer.phone || '',
    buyerAddress: buyer.address || '',
    buyerBranch:
      buyer.branchType === 'BRANCH'
        ? `สาขา ${buyer.branchCode || ''}`.trim()
        : 'สำนักงานใหญ่',
    contractNumber: doc.contractNumber || '',
    itemsSummary: items.map((it) => `${it.description || ''} x${it.quantity || 1}`).join(', '),
    documentDiscountSatang: Number(doc.documentDiscountSatang || 0),
    vatAmountSatang: Number(doc.vatAmountSatang || 0),
    grandTotalSatang: Number(doc.grandTotalSatang || 0),
    notes: doc.notes || ''
  };
}

function writeStructuredAuditLog(db, entry) {
  const nowIso = entry.timestamp || new Date().toISOString();
  const id = createAuditLogId();
  const prevJson = entry.previousValues ? JSON.stringify(entry.previousValues) : null;
  const nextJson = entry.newValues ? JSON.stringify(entry.newValues) : null;
  const operator = entry.operatorInfo || 'DESKTOP';
  const appVer = entry.applicationVersion || maintenance.MINITAX_APP_VERSION;
  db.prepare(
    `INSERT INTO audit_logs (
       id, action, entity_type, entity_id, timestamp, operator_info, details,
       document_id, document_number, reason, previous_values_json, new_values_json,
       related_document_id, application_version
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.action,
    entry.entityType || 'DOCUMENT',
    entry.entityId || entry.documentId || '',
    nowIso,
    operator,
    entry.details || '',
    entry.documentId || null,
    entry.documentNumber || null,
    entry.reason || null,
    prevJson,
    nextJson,
    entry.relatedDocumentId || null,
    appVer
  );
  return {
    id,
    action: entry.action,
    entityType: entry.entityType || 'DOCUMENT',
    entityId: entry.entityId || entry.documentId || '',
    timestamp: nowIso,
    operatorInfo: operator,
    details: entry.details || '',
    documentId: entry.documentId || undefined,
    documentNumber: entry.documentNumber || undefined,
    reason: entry.reason || undefined,
    previousValues: entry.previousValues || null,
    newValues: entry.newValues || null,
    relatedDocumentId: entry.relatedDocumentId || undefined,
    applicationVersion: appVer
  };
}

function readSingleDocumentFromDb(db, docId) {
  const row = db.prepare('SELECT * FROM documents WHERE id = ? LIMIT 1').get(docId);
  if (!row) return null;
  const itemRows = db
    .prepare('SELECT * FROM document_items WHERE document_id = ? ORDER BY line_number ASC')
    .all(docId);
  const deviceRows = db
    .prepare(
      `SELECT dev.* FROM device_identifiers dev
       INNER JOIN document_items di ON di.id = dev.document_item_id
       WHERE di.document_id = ?`
    )
    .all(docId);
  return mapDocumentRows([row], itemRows, deviceRows)[0] || null;
}

function readDocumentsFromDb(db, options = {}) {
  const limit = Number(options.limit || 0);
  const docRows =
    limit > 0
      ? db
          .prepare(`SELECT * FROM documents ORDER BY issue_date DESC, created_at DESC LIMIT ?`)
          .all(limit)
      : db.prepare(`SELECT * FROM documents ORDER BY issue_date DESC, created_at DESC`).all();

  if (docRows.length === 0) return [];

  if (limit > 0) {
    const itemRows = db
      .prepare(
        `SELECT di.* FROM document_items di
         INNER JOIN (
           SELECT id FROM documents ORDER BY issue_date DESC, created_at DESC LIMIT ?
         ) rd ON rd.id = di.document_id
         ORDER BY di.document_id, di.line_number ASC`
      )
      .all(limit);
    const deviceRows = db
      .prepare(
        `SELECT dev.* FROM device_identifiers dev
         INNER JOIN document_items di ON di.id = dev.document_item_id
         INNER JOIN (
           SELECT id FROM documents ORDER BY issue_date DESC, created_at DESC LIMIT ?
         ) rd ON rd.id = di.document_id`
      )
      .all(limit);
    return mapDocumentRows(docRows, itemRows, deviceRows);
  }

  const itemRows = db
    .prepare(`SELECT * FROM document_items ORDER BY document_id, line_number ASC`)
    .all();
  const deviceRows = db.prepare(`SELECT * FROM device_identifiers`).all();
  return mapDocumentRows(docRows, itemRows, deviceRows);
}

function loadStartupSnapshotFromDb(db, dirs, limit = 150) {
  if (!db) {
    return {
      settings: createDefaultSettings(dirs),
      customers: [],
      masterSuggestions: [],
      documents: [],
      purchaseVatRecords: [],
      auditLogs: [],
      backupHistory: [],
      totalDocumentCount: 0,
      isPartialSnapshot: false,
      dbError: dbInitError || 'ไม่สามารถเชื่อมต่อฐานข้อมูล SQLite ได้'
    };
  }
  const settings = readSettingsFromDb(db, dirs);
  const documents = readDocumentsFromDb(db, { limit });
  const totalDocumentCount = Number(db.prepare('SELECT COUNT(*) AS cnt FROM documents').get()?.cnt || 0);
  const totalCustomerCount = Number(db.prepare('SELECT COUNT(*) AS cnt FROM customers').get()?.cnt || 0);
  const backupHistory = listBackupHistoryFromDisk(dirs, totalDocumentCount, totalCustomerCount);
  return {
    settings,
    customers: [],
    masterSuggestions: [],
    documents,
    purchaseVatRecords: [],
    auditLogs: [],
    backupHistory,
    totalDocumentCount,
    isPartialSnapshot: totalDocumentCount > documents.length,
    dbError: null
  };
}

function insertDocumentItemsAndDevices(db, docId, items) {
  const insertItem = db.prepare(
    `INSERT INTO document_items (
      id, document_id, line_number, product_code, category, description, unit,
      quantity, unit_price_satang, discount_satang, tax_treatment, vat_rate,
      tax_base_satang, vat_amount_satang, line_grand_total_satang
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertDevice = db.prepare(
    `INSERT INTO device_identifiers (
      id, document_item_id, imei_1, imei_2, serial_number, brand, model,
      storage_capacity, ram, color, condition, warranty_period, warranty_expire_date, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const itemExistsStmt = db.prepare('SELECT 1 FROM document_items WHERE id = ? LIMIT 1');
  const devExistsStmt = db.prepare('SELECT 1 FROM device_identifiers WHERE id = ? LIMIT 1');

  (items || []).forEach((item, idx) => {
    let itemId = item.id || `${docId}-item-${idx + 1}`;
    if (itemExistsStmt.get(itemId)) {
      itemId = `${docId}-item-${idx + 1}`;
      let suffix = 1;
      while (itemExistsStmt.get(itemId)) {
        itemId = `${docId}-item-${idx + 1}-${suffix++}`;
      }
    }
    insertItem.run(
      itemId,
      docId,
      idx + 1,
      item.productCode || null,
      item.category || 'โทรศัพท์มือถือ',
      item.description || '',
      item.unit || 'ชิ้น',
      item.quantity || 1,
      item.unitPriceSatang || 0,
      item.discountSatang || 0,
      item.taxTreatment || 'STANDARD',
      item.vatRate ?? 7,
      item.taxBaseSatang || 0,
      item.vatAmountSatang || 0,
      item.lineGrandTotalSatang || 0
    );

    (item.devices || []).forEach((dev, dIdx) => {
      let devId = dev.id || `${itemId}-dev-${dIdx + 1}`;
      if (devExistsStmt.get(devId)) {
        devId = `${itemId}-dev-${dIdx + 1}`;
        let suffix = 1;
        while (devExistsStmt.get(devId)) {
          devId = `${itemId}-dev-${dIdx + 1}-${suffix++}`;
        }
      }
      insertDevice.run(
        devId,
        itemId,
        dev.imei1 || null,
        dev.imei2 || null,
        dev.serialNumber || null,
        dev.brand || null,
        dev.model || null,
        dev.storageCapacity || null,
        dev.ram || null,
        dev.color || null,
        dev.condition || null,
        dev.warrantyPeriod || null,
        dev.warrantyExpireDate || null,
        dev.notes || null
      );
    });
  });
}

function deleteDraftDocumentFromDb(db, docId) {
  const cleanId = String(docId || '').trim();
  if (!cleanId) {
    throw new Error('ไม่พบรหัสเอกสารฉบับร่างที่ต้องการลบ');
  }
  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, document_number, status, transaction_id FROM documents WHERE id = ? LIMIT 1')
      .get(cleanId);
    if (!existing) {
      throw new Error('ไม่พบเอกสารที่ต้องการลบ');
    }
    if (existing.status !== 'DRAFT' || !String(existing.document_number || '').startsWith('DRAFT-')) {
      throw new Error('ไม่อนุญาตให้ลบเอกสารที่ออกเลขที่ทางการหรือยกเลิกแล้ว');
    }
    db.prepare('DELETE FROM documents WHERE id = ?').run(cleanId);
    if (existing.transaction_id) {
      const sibling = db
        .prepare('SELECT id FROM documents WHERE transaction_id = ? LIMIT 1')
        .get(existing.transaction_id);
      if (!sibling) {
        db.prepare('DELETE FROM sales_transactions WHERE id = ?').run(existing.transaction_id);
      }
    }
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
       VALUES (?, 'HARD_DELETE_DRAFT', 'DOCUMENT', ?, ?, 'DESKTOP', ?)`
    ).run(createAuditLogId(), cleanId, nowIso, `ลบเอกสารฉบับร่างถาวร (${existing.document_number})`);
    return { ok: true, deletedId: cleanId, messageTh: 'ลบข้อมูลสำเร็จ' };
  });
  return tx();
}

function saveDraftDocumentToDb(db, doc, options = {}) {
  const tx = db.transaction(() => {
    const nowIso = new Date().toISOString();
    const issueDate = doc.issueDate || nowIso.slice(0, 10);
    const docId = doc.id || `draft-${Date.now()}`;
    const existingDoc = readSingleDocumentFromDb(db, docId);
    if (existingDoc && existingDoc.status !== 'DRAFT') {
      throw new Error('ไม่อนุญาตให้แก้ไขเอกสารที่ออกเลขที่ทางการแล้วโดยตรง กรุณาใช้กระบวนการออกเอกสารทดแทน ใบลดหนี้ หรือใบเพิ่มหนี้');
    }
    const draftNumber =
      existingDoc && existingDoc.documentNumber && String(existingDoc.documentNumber).startsWith('DRAFT-')
        ? existingDoc.documentNumber
        : doc.documentNumber && String(doc.documentNumber).startsWith('DRAFT-')
        ? doc.documentNumber
        : `DRAFT-${Date.now().toString().slice(-6)}`;
    const txId = existingDoc?.transactionId || doc.transactionId || `tx-draft-${Date.now()}`;
    const contractNumber =
      typeof doc.contractNumber === 'string' && doc.contractNumber.trim() !== ''
        ? doc.contractNumber.trim()
        : null;

    db.prepare(
      `INSERT OR IGNORE INTO sales_transactions (id, sales_date, primary_document_id, sale_total_satang, paid_total_satang, sale_status, created_at)
       VALUES (?, ?, ?, ?, ?, 'DRAFT', ?)`
    ).run(txId, doc.salesDate || issueDate, docId, doc.grandTotalSatang || 0, doc.paidAmountSatang || 0, nowIso);

    db.prepare(
      'DELETE FROM device_identifiers WHERE document_item_id IN (SELECT id FROM document_items WHERE document_id = ?)'
    ).run(docId);
    db.prepare('DELETE FROM document_items WHERE document_id = ?').run(docId);

    db.prepare(
      `INSERT INTO documents (
        id, idempotency_key, document_type, document_number, status, transaction_id,
        counts_as_primary_sale, recognizes_output_vat, issue_date, sales_date, tax_date, tax_period,
        pricing_mode, vat_rate, seller_snapshot_json, buyer_snapshot_json, contract_number,
        subtotal_satang, item_discount_total_satang, document_discount_satang, total_discount_satang,
        standard_tax_base_satang, zero_rated_base_satang, exempt_base_satang, taxable_amount_satang,
        total_before_vat_satang, vat_amount_satang, grand_total_satang, thai_amount_in_words,
        payment_method, paid_amount_satang, outstanding_satang,
        reference_document_id, reference_document_number, reference_document_date, adjustment_reason,
        original_amount_satang, corrected_amount_satang, difference_amount_satang,
        notes, template_version, archived_pdf_path, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        document_type = excluded.document_type,
        issue_date = excluded.issue_date,
        sales_date = excluded.sales_date,
        tax_date = excluded.tax_date,
        tax_period = excluded.tax_period,
        pricing_mode = excluded.pricing_mode,
        vat_rate = excluded.vat_rate,
        seller_snapshot_json = excluded.seller_snapshot_json,
        buyer_snapshot_json = excluded.buyer_snapshot_json,
        contract_number = excluded.contract_number,
        subtotal_satang = excluded.subtotal_satang,
        item_discount_total_satang = excluded.item_discount_total_satang,
        document_discount_satang = excluded.document_discount_satang,
        total_discount_satang = excluded.total_discount_satang,
        standard_tax_base_satang = excluded.standard_tax_base_satang,
        zero_rated_base_satang = excluded.zero_rated_base_satang,
        exempt_base_satang = excluded.exempt_base_satang,
        taxable_amount_satang = excluded.taxable_amount_satang,
        total_before_vat_satang = excluded.total_before_vat_satang,
        vat_amount_satang = excluded.vat_amount_satang,
        grand_total_satang = excluded.grand_total_satang,
        thai_amount_in_words = excluded.thai_amount_in_words,
        payment_method = excluded.payment_method,
        paid_amount_satang = excluded.paid_amount_satang,
        outstanding_satang = excluded.outstanding_satang,
        notes = excluded.notes,
        updated_at = excluded.updated_at`
    ).run(
      docId,
      null,
      doc.documentType || 'TR',
      draftNumber,
      txId,
      doc.countsAsPrimarySale === false ? 0 : 1,
      doc.recognizesOutputVat === false ? 0 : 1,
      issueDate,
      doc.salesDate || issueDate,
      doc.taxDate || issueDate,
      doc.taxPeriod || issueDate.slice(0, 7),
      doc.pricingMode || 'INCLUSIVE',
      doc.vatRate ?? 7,
      JSON.stringify(doc.sellerSnapshot || {}),
      JSON.stringify(doc.buyerSnapshot || {}),
      contractNumber,
      doc.subtotalSatang || 0,
      doc.itemDiscountTotalSatang || 0,
      doc.documentDiscountSatang || 0,
      doc.totalDiscountSatang || 0,
      doc.standardTaxBaseSatang || 0,
      doc.zeroRatedBaseSatang || 0,
      doc.exemptBaseSatang || 0,
      doc.taxableAmountSatang || 0,
      doc.totalBeforeVatSatang || 0,
      doc.vatAmountSatang || 0,
      doc.grandTotalSatang || 0,
      doc.thaiAmountInWords || '',
      doc.paymentMethod || 'เงินสด',
      doc.paidAmountSatang || 0,
      doc.outstandingSatang || 0,
      doc.referenceDocumentId || null,
      doc.referenceDocumentNumber || null,
      doc.referenceDocumentDate || null,
      doc.adjustmentReason || null,
      doc.originalAmountSatang ?? null,
      doc.correctedAmountSatang ?? null,
      doc.differenceAmountSatang ?? null,
      doc.notes || null,
      doc.templateVersion || maintenance.MINITAX_APP_VERSION,
      null,
      existingDoc?.createdAt || doc.createdAt || nowIso,
      nowIso
    );

    insertDocumentItemsAndDevices(db, docId, doc.items || []);

    const editReason = String(options?.editReason || '').trim();
    const afterSummary = summarizeDocForAudit({ ...doc, contractNumber, status: 'DRAFT' });
    writeStructuredAuditLog(db, {
      action: existingDoc ? 'EDIT' : 'CREATE',
      entityType: 'DOCUMENT',
      entityId: docId,
      documentId: docId,
      documentNumber: draftNumber,
      timestamp: nowIso,
      reason: editReason || (existingDoc ? 'แก้ไขฉบับร่าง' : 'สร้างฉบับร่าง'),
      details: existingDoc
        ? `แก้ไขฉบับร่าง ${draftNumber}${editReason ? ` เหตุผล: ${editReason}` : ''}`
        : `สร้างฉบับร่าง ${draftNumber}`,
      previousValues: existingDoc ? summarizeDocForAudit(existingDoc) : null,
      newValues: afterSummary
    });

    return {
      ...doc,
      id: docId,
      documentNumber: draftNumber,
      contractNumber,
      status: 'DRAFT',
      isDeleted: Boolean(existingDoc?.isDeleted),
      createdAt: existingDoc?.createdAt || doc.createdAt || nowIso,
      updatedAt: nowIso
    };
  });

  return tx();
}

function formatNumberingPeriodKey(issueDate, mode) {
  const yearBE = Number(String(issueDate || '').slice(0, 4)) + 543;
  const monthPart = String(issueDate || '').slice(5, 7) || '01';
  if (mode === 'MONTHLY') return `${yearBE}-${monthPart}`;
  if (mode === 'CONTINUOUS') return 'CONTINUOUS';
  return String(yearBE);
}

/**
 * Atomic Document Issuance Transaction in SQLite aligned with Schema v2 (incl. contract_number)
 */
function issueDocumentTransactional(db, payload, status = 'ISSUED', settingsOverride = null, options = {}) {
  const validatedDocDiscount = validateDocumentDiscountBackend(payload);
  const rawBuyer = payload.buyerSnapshot || {};
  const normalizedBuyerPhone = rawBuyer.phone
    ? validateAndNormalizePhoneBackend(rawBuyer.phone)
    : rawBuyer.phone;
  const normalizedBuyerTaxId = rawBuyer.taxId
    ? validateAndNormalizeTaxIdBackend(rawBuyer.taxId, false)
    : rawBuyer.taxId;
  const normalizedBuyerSnapshot = {
    ...rawBuyer,
    ...(normalizedBuyerPhone !== undefined ? { phone: normalizedBuyerPhone || undefined } : {}),
    ...(normalizedBuyerTaxId !== undefined ? { taxId: normalizedBuyerTaxId || undefined } : {}),
  };

  const tx = db.transaction(() => {
    const issueDate = payload.issueDate || new Date().toISOString().slice(0, 10);
    const issueYearBE = Number(issueDate.slice(0, 4)) + 543;
    const settingsRow = settingsOverride || readSettingsFromDb(db, null);
    const numberingMode = settingsRow?.numberingMode || 'ANNUAL';
    const digitLength = payload.digitLength || settingsRow?.digitLength || 6;
    const periodKey = payload.periodKey || formatNumberingPeriodKey(issueDate, numberingMode);
    const docType = payload.documentType || 'TR';
    const scope = payload.scope ?? settingsRow?.numberingScope ?? '';
    const prefix = payload.prefix || settingsRow?.prefixes?.[docType] || docType;
    const nowIso = new Date().toISOString();

    // Idempotency protection BEFORE sequence increment to prevent duplicate document numbers on retry/double-click
    if (payload.idempotencyKey) {
      const existing = db
        .prepare(
          `SELECT id, document_number, contract_number, created_at, updated_at
           FROM documents
           WHERE idempotency_key = ? AND status = ?
           LIMIT 1`
        )
        .get(payload.idempotencyKey, status);
      if (existing) {
        return {
          ...payload,
          id: existing.id,
          documentNumber: existing.document_number,
          contractNumber: existing.contract_number ?? null,
          status,
          createdAt: existing.created_at,
          updatedAt: existing.updated_at
        };
      }
    }

    db.prepare(
      `INSERT INTO sequences (id, document_type, period_key, prefix, scope, current_sequence, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT(document_type, period_key, scope) DO NOTHING`
    ).run(`seq-${docType}-${periodKey}-${scope || 'default'}`, docType, periodKey, prefix, scope, nowIso);

    const seqRow = db
      .prepare(`SELECT current_sequence FROM sequences WHERE document_type = ? AND period_key = ? AND scope = ?`)
      .get(docType, periodKey, scope);

    let nextSeq = Number(seqRow?.current_sequence || 0) + 1;
    const buildNumber = (seq) => {
      const padded = String(seq).padStart(digitLength, '0');
      const scopePart = scope ? `${scope}-` : '';
      return periodKey === 'CONTINUOUS'
        ? `${prefix}-${scopePart}${padded}`
        : `${prefix}-${scopePart}${periodKey}-${padded}`;
    };

    let docNo = payload.documentNumber || buildNumber(nextSeq);
    if (!payload.documentNumber) {
      while (db.prepare('SELECT 1 FROM documents WHERE document_number = ? LIMIT 1').get(docNo)) {
        nextSeq += 1;
        docNo = buildNumber(nextSeq);
      }
    }

    db.prepare(
      `UPDATE sequences
       SET current_sequence = ?, prefix = ?, updated_at = ?
       WHERE document_type = ? AND period_key = ? AND scope = ?`
    ).run(nextSeq, prefix, nowIso, docType, periodKey, scope);

    // If upgrading from a DRAFT, remove draft record before issuing new immutable document
    if (payload.id && String(payload.id).startsWith('draft-')) {
      db.prepare('DELETE FROM documents WHERE id = ? AND status = ?').run(payload.id, 'DRAFT');
    }

    const docId =
      payload.id && !String(payload.id).startsWith('draft-')
        ? payload.id
        : `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const txId = payload.transactionId || `tx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const contractNumber =
      typeof payload.contractNumber === 'string' && payload.contractNumber.trim() !== ''
        ? payload.contractNumber.trim()
        : null;
    const archivedPdfPath =
      payload.archivedPdfPath || `Documents/${issueYearBE}/${issueDate.slice(5, 7)}/${docNo}.pdf`;

    db.prepare(
      `INSERT OR IGNORE INTO sales_transactions (id, sales_date, primary_document_id, sale_total_satang, paid_total_satang, sale_status, created_at)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?)`
    ).run(txId, payload.salesDate || issueDate, docId, payload.grandTotalSatang || 0, payload.paidAmountSatang || 0, nowIso);

    db.prepare(
      `INSERT INTO documents (
        id, idempotency_key, document_type, document_number, status, transaction_id,
        counts_as_primary_sale, recognizes_output_vat, issue_date, sales_date, tax_date, tax_period,
        pricing_mode, vat_rate, seller_snapshot_json, buyer_snapshot_json, contract_number,
        subtotal_satang, item_discount_total_satang, document_discount_satang, total_discount_satang,
        standard_tax_base_satang, zero_rated_base_satang, exempt_base_satang, taxable_amount_satang,
        total_before_vat_satang, vat_amount_satang, grand_total_satang, thai_amount_in_words,
        payment_method, paid_amount_satang, outstanding_satang,
        reference_document_id, reference_document_number, reference_document_date, adjustment_reason,
        original_amount_satang, corrected_amount_satang, difference_amount_satang,
        notes, template_version, archived_pdf_path, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      docId,
      payload.idempotencyKey || null,
      docType,
      docNo,
      status,
      txId,
      payload.countsAsPrimarySale === false ? 0 : 1,
      payload.recognizesOutputVat === false ? 0 : 1,
      issueDate,
      payload.salesDate || issueDate,
      payload.taxDate || issueDate,
      payload.taxPeriod || issueDate.slice(0, 7),
      payload.pricingMode || 'INCLUSIVE',
      payload.vatRate ?? 7,
      JSON.stringify(payload.sellerSnapshot || {}),
      JSON.stringify(normalizedBuyerSnapshot),
      contractNumber,
      payload.subtotalSatang || 0,
      payload.itemDiscountTotalSatang || 0,
      validatedDocDiscount,
      payload.totalDiscountSatang || 0,
      payload.standardTaxBaseSatang || 0,
      payload.zeroRatedBaseSatang || 0,
      payload.exemptBaseSatang || 0,
      payload.taxableAmountSatang || 0,
      payload.totalBeforeVatSatang || 0,
      payload.vatAmountSatang || 0,
      payload.grandTotalSatang || 0,
      payload.thaiAmountInWords || '',
      payload.paymentMethod || 'เงินสด',
      payload.paidAmountSatang || 0,
      payload.outstandingSatang || 0,
      payload.referenceDocumentId || null,
      payload.referenceDocumentNumber || null,
      payload.referenceDocumentDate || null,
      payload.adjustmentReason || null,
      payload.originalAmountSatang ?? null,
      payload.correctedAmountSatang ?? null,
      payload.differenceAmountSatang ?? null,
      payload.notes || null,
      payload.templateVersion || maintenance.MINITAX_APP_VERSION,
      archivedPdfPath,
      nowIso,
      nowIso
    );

    insertDocumentItemsAndDevices(db, docId, payload.items || []);

    // Smart Learning: strictly after successful ISSUED write inside transaction (never on DRAFT or failure; never IMEI/SN)
    if (status === 'ISSUED') {
      learnMasterDataFromIssuedDocument(db, payload.items || [], nowIso);
    }

    // If replacing STAX -> TAX OR explicitly issuing a correction replacement doc from HOTFIX #06.2:
    // Mark original document as REPLACED (never overwrite original items/amounts/number/PDF!)
    const explicitReplaceId = options && options.replaceOriginalDocumentId ? String(options.replaceOriginalDocumentId).trim() : '';
    const replaceReason = options && options.replacementReason ? String(options.replacementReason).trim() : '';
    if (explicitReplaceId) {
      const origDoc = readSingleDocumentFromDb(db, explicitReplaceId);
      if (origDoc && origDoc.status === 'ISSUED') {
        db.prepare(
          `UPDATE documents
           SET status = 'REPLACED',
               replaced_by_document_id = ?,
               replaced_by_document_number = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(docId, docNo, nowIso, explicitReplaceId);
        writeStructuredAuditLog(db, {
          action: 'REPLACE',
          entityType: 'DOCUMENT',
          entityId: explicitReplaceId,
          documentId: explicitReplaceId,
          documentNumber: origDoc.documentNumber,
          relatedDocumentId: docId,
          timestamp: nowIso,
          reason: replaceReason || 'ออกเอกสารทดแทน',
          details: `ออกเอกสารทดแทน ${docNo} แทน ${origDoc.documentNumber}${replaceReason ? ` เหตุผล: ${replaceReason}` : ''}`,
          previousValues: { status: origDoc.status, grandTotalSatang: origDoc.grandTotalSatang },
          newValues: { status: 'REPLACED', replacedByDocumentNumber: docNo }
        });
      }
    } else if (docType === 'TAX' && payload.referenceDocumentId) {
      const origStax = db
        .prepare("SELECT id, document_number, status FROM documents WHERE id = ? AND document_type = 'STAX' LIMIT 1")
        .get(payload.referenceDocumentId);
      if (origStax) {
        db.prepare(
          `UPDATE documents
           SET status = 'REPLACED',
               replaced_by_document_id = ?,
               replaced_by_document_number = ?,
               updated_at = ?
           WHERE id = ? AND document_type = 'STAX'`
        ).run(docId, docNo, nowIso, payload.referenceDocumentId);
        writeStructuredAuditLog(db, {
          action: 'REPLACE',
          entityType: 'DOCUMENT',
          entityId: origStax.id,
          documentId: origStax.id,
          documentNumber: origStax.document_number,
          relatedDocumentId: docId,
          timestamp: nowIso,
          reason: 'ออกใบกำกับภาษีเต็มรูปแทนใบอย่างย่อ',
          details: `ออกใบกำกับภาษีเต็มรูป ${docNo} แทน ${origStax.document_number}`,
          previousValues: { status: origStax.status },
          newValues: { status: 'REPLACED', replacedByDocumentNumber: docNo }
        });
      }
    }

    // If issuing a follow-up REC against an unpaid TAX invoice, update original invoice payment balances
    if (docType === 'REC' && payload.countsAsPrimarySale === false && payload.referenceDocumentId) {
      const orig = db
        .prepare('SELECT id, grand_total_satang, paid_amount_satang FROM documents WHERE id = ? LIMIT 1')
        .get(payload.referenceDocumentId);
      if (orig) {
        const newPaid = Math.min(
          Number(orig.grand_total_satang || 0),
          Number(orig.paid_amount_satang || 0) + Number(payload.paidAmountSatang || 0)
        );
        const newOutstanding = Math.max(0, Number(orig.grand_total_satang || 0) - newPaid);
        db.prepare(
          `UPDATE documents
           SET paid_amount_satang = ?, outstanding_satang = ?, updated_at = ?
           WHERE id = ?`
        ).run(newPaid, newOutstanding, nowIso, orig.id);
      }
    }

    writeStructuredAuditLog(db, {
      action: 'ISSUE',
      entityType: 'DOCUMENT',
      entityId: docId,
      documentId: docId,
      documentNumber: docNo,
      relatedDocumentId: explicitReplaceId || payload.referenceDocumentId || undefined,
      timestamp: nowIso,
      reason: replaceReason || payload.adjustmentReason || undefined,
      details: `ออกเอกสาร ${docNo}${contractNumber ? ` (สัญญา ${contractNumber})` : ''}`,
      newValues: summarizeDocForAudit({
        ...payload,
        buyerSnapshot: normalizedBuyerSnapshot,
        documentDiscountSatang: validatedDocDiscount,
        contractNumber,
        status
      })
    });

    return {
      ...payload,
      buyerSnapshot: normalizedBuyerSnapshot,
      documentDiscountSatang: validatedDocDiscount,
      id: docId,
      documentNumber: docNo,
      contractNumber,
      status,
      isDeleted: false,
      templateVersion: payload.templateVersion || maintenance.MINITAX_APP_VERSION,
      archivedPdfPath,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  });

  return tx();
}

function cancelDocumentTransactional(db, docId, reason, detail = '') {
  const cleanReason = String(reason || '').trim();
  const cleanDetail = String(detail || '').trim();
  const combinedReason = cleanDetail ? `${cleanReason} — ${cleanDetail}` : cleanReason;
  if (!cleanReason) {
    throw new Error('กรุณาระบุสาเหตุการยกเลิกเอกสาร');
  }
  const nowIso = new Date().toISOString();
  const tx = db.transaction(() => {
    const existing = readSingleDocumentFromDb(db, docId);
    if (!existing) {
      throw new Error('ไม่พบเอกสารที่ต้องการยกเลิกในฐานข้อมูล SQLite');
    }
    if (existing.status === 'DRAFT') {
      throw new Error('ฉบับร่างไม่สามารถยกเลิกทางภาษีได้ กรุณาแก้ไขหรือลบเอกสาร');
    }
    if (existing.status === 'CANCELLED') {
      throw new Error('เอกสารนี้ถูกยกเลิกไปแล้ว');
    }
    if (existing.status === 'REPLACED') {
      throw new Error(`เอกสารนี้ถูกออกใบทดแทนแล้ว (${existing.replacedByDocumentNumber || '-'})`);
    }
    db.prepare(
      `UPDATE documents
       SET status = 'CANCELLED', cancelled_at = ?, cancelled_by = 'DESKTOP', cancellation_reason = ?, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, combinedReason, nowIso, docId);

    writeStructuredAuditLog(db, {
      action: 'CANCEL',
      entityType: 'DOCUMENT',
      entityId: docId,
      documentId: docId,
      documentNumber: existing.documentNumber,
      timestamp: nowIso,
      reason: combinedReason,
      details: `ยกเลิกเอกสาร ${existing.documentNumber} สาเหตุ: ${combinedReason}`,
      previousValues: { status: existing.status, isDeleted: Boolean(existing.isDeleted) },
      newValues: { status: 'CANCELLED', isDeleted: Boolean(existing.isDeleted), cancellationReason: combinedReason }
    });
    const updated = readSingleDocumentFromDb(db, docId);
    return { ...updated, ok: true };
  });
  return tx();
}

function softDeleteDocumentTransactional(db, docId, reason) {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new Error('กรุณาระบุเหตุผลการลบเอกสาร');
  }
  const nowIso = new Date().toISOString();
  const tx = db.transaction(() => {
    const existing = readSingleDocumentFromDb(db, docId);
    if (!existing) {
      throw new Error('ไม่พบเอกสารที่ต้องการลบในฐานข้อมูล SQLite');
    }
    if (existing.isDeleted) {
      throw new Error('เอกสารนี้อยู่ในรายการเอกสารที่ลบแล้ว');
    }
    // HOTFIX #06.2: STRICTLY Soft Delete — NEVER execute SQL DELETE, NEVER overwrite tax status!
    db.prepare(
      `UPDATE documents
       SET is_deleted = 1, deleted_at = ?, deleted_by = 'DESKTOP', deleted_reason = ?, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, cleanReason, nowIso, docId);

    writeStructuredAuditLog(db, {
      action: 'SOFT_DELETE',
      entityType: 'DOCUMENT',
      entityId: docId,
      documentId: docId,
      documentNumber: existing.documentNumber,
      timestamp: nowIso,
      reason: cleanReason,
      details: `ลบเอกสาร (ซ่อนจากรายการปกติ) ${existing.documentNumber} เหตุผล: ${cleanReason}`,
      previousValues: { status: existing.status, isDeleted: false },
      newValues: { status: existing.status, isDeleted: true, deletedReason: cleanReason }
    });
    return readSingleDocumentFromDb(db, docId);
  });
  return tx();
}

function restoreDocumentTransactional(db, docId, reason) {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new Error('กรุณาระบุเหตุผลการกู้คืนเอกสาร');
  }
  const nowIso = new Date().toISOString();
  const tx = db.transaction(() => {
    const existing = readSingleDocumentFromDb(db, docId);
    if (!existing) {
      throw new Error('ไม่พบเอกสารที่ต้องการกู้คืนในฐานข้อมูล SQLite');
    }
    if (!existing.isDeleted) {
      throw new Error('เอกสารนี้ไม่ได้อยู่ในสถานะถูกลบ');
    }
    // HOTFIX #06.2: Preserve original tax status (CANCELLED stays CANCELLED, ISSUED stays ISSUED!)
    db.prepare(
      `UPDATE documents
       SET is_deleted = 0, deleted_at = NULL, deleted_by = NULL, deleted_reason = NULL, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, docId);

    writeStructuredAuditLog(db, {
      action: 'RESTORE',
      entityType: 'DOCUMENT',
      entityId: docId,
      documentId: docId,
      documentNumber: existing.documentNumber,
      timestamp: nowIso,
      reason: cleanReason,
      details: `กู้คืนเอกสาร ${existing.documentNumber} (คงสถานะ ${existing.status}) เหตุผล: ${cleanReason}`,
      previousValues: { status: existing.status, isDeleted: true, deletedReason: existing.deletedReason },
      newValues: { status: existing.status, isDeleted: false }
    });
    return readSingleDocumentFromDb(db, docId);
  });
  return tx();
}

function bulkCancelDocumentsTransactional(db, docIds, reason, detail = '') {
  const ids = Array.from(new Set((Array.isArray(docIds) ? docIds : []).filter(Boolean)));
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) throw new Error('กรุณาระบุสาเหตุการยกเลิกเอกสาร');
  const succeededIds = [];
  const ineligible = [];
  const tx = db.transaction(() => {
    for (const id of ids) {
      const existing = readSingleDocumentFromDb(db, id);
      if (!existing) {
        ineligible.push({ id, documentNumber: id, reasonTh: 'ไม่พบเอกสารในระบบ' });
        continue;
      }
      if (existing.status !== 'ISSUED') {
        ineligible.push({
          id,
          documentNumber: existing.documentNumber,
          reasonTh:
            existing.status === 'DRAFT'
              ? 'ฉบับร่างไม่สามารถยกเลิกทางภาษีได้'
              : existing.status === 'CANCELLED'
              ? 'เอกสารถูกยกเลิกไปแล้ว'
              : 'เอกสารถูกออกใบทดแทนแล้ว'
        });
        continue;
      }
      cancelDocumentTransactional(db, id, cleanReason, detail);
      succeededIds.push(id);
    }
  });
  tx();
  return {
    ok: succeededIds.length > 0,
    totalCount: ids.length,
    succeededIds,
    ineligible,
    messageTh: `ยกเลิกสำเร็จ ${succeededIds.length}/${ids.length} เอกสาร`
  };
}

function bulkSoftDeleteDocumentsTransactional(db, docIds, reason) {
  const ids = Array.from(new Set((Array.isArray(docIds) ? docIds : []).filter(Boolean)));
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) throw new Error('กรุณาระบุเหตุผลการลบเอกสาร');
  const succeededIds = [];
  const ineligible = [];
  const tx = db.transaction(() => {
    for (const id of ids) {
      const existing = readSingleDocumentFromDb(db, id);
      if (!existing) {
        ineligible.push({ id, documentNumber: id, reasonTh: 'ไม่พบเอกสารในระบบ' });
        continue;
      }
      if (existing.isDeleted) {
        ineligible.push({ id, documentNumber: existing.documentNumber, reasonTh: 'อยู่ในรายการที่ลบแล้ว' });
        continue;
      }
      softDeleteDocumentTransactional(db, id, cleanReason);
      succeededIds.push(id);
    }
  });
  tx();
  return {
    ok: succeededIds.length > 0,
    totalCount: ids.length,
    succeededIds,
    ineligible,
    messageTh: `ลบ (ซ่อน) สำเร็จ ${succeededIds.length}/${ids.length} เอกสาร`
  };
}

function bulkRestoreDocumentsTransactional(db, docIds, reason) {
  const ids = Array.from(new Set((Array.isArray(docIds) ? docIds : []).filter(Boolean)));
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) throw new Error('กรุณาระบุเหตุผลการกู้คืนเอกสาร');
  const succeededIds = [];
  const ineligible = [];
  const tx = db.transaction(() => {
    for (const id of ids) {
      const existing = readSingleDocumentFromDb(db, id);
      if (!existing) {
        ineligible.push({ id, documentNumber: id, reasonTh: 'ไม่พบเอกสารในระบบ' });
        continue;
      }
      if (!existing.isDeleted) {
        ineligible.push({ id, documentNumber: existing.documentNumber, reasonTh: 'ไม่ได้อยู่ในสถานะถูกลบ' });
        continue;
      }
      restoreDocumentTransactional(db, id, cleanReason);
      succeededIds.push(id);
    }
  });
  tx();
  return {
    ok: succeededIds.length > 0,
    totalCount: ids.length,
    succeededIds,
    ineligible,
    messageTh: `กู้คืนสำเร็จ ${succeededIds.length}/${ids.length} เอกสาร`
  };
}

function recordDocumentAuditEventInDb(db, input) {
  const existing = input.documentId ? readSingleDocumentFromDb(db, input.documentId) : null;
  return writeStructuredAuditLog(db, {
    action: input.action,
    entityType: 'DOCUMENT',
    entityId: input.documentId,
    documentId: input.documentId,
    documentNumber: input.documentNumber || existing?.documentNumber || undefined,
    relatedDocumentId: input.relatedDocumentId || undefined,
    reason: input.reason || undefined,
    details: input.details || `${input.action} ${input.documentNumber || existing?.documentNumber || ''}`.trim(),
    previousValues: input.previousValues || null,
    newValues: input.newValues || null
  });
}

function readPurchaseVatFromDb(db) {
  const rows = db
    .prepare(`SELECT * FROM purchase_vat ORDER BY invoice_date DESC, created_at DESC`)
    .all();

  return rows.map((r) => ({
    id: r.id,
    invoiceDate: r.invoice_date,
    receiveDate: r.receive_date,
    taxPeriod: r.tax_period,
    invoiceNumber: r.invoice_number,
    supplierName: r.supplier_name,
    supplierTaxId: r.supplier_tax_id,
    branchType: r.branch_type,
    branchCode: r.branch_code,
    taxableAmountSatang: Number(r.taxable_amount_satang),
    vatAmountSatang: Number(r.vat_amount_satang),
    totalAmountSatang: Number(r.total_amount_satang),
    deductibilityStatus: r.deductibility_status,
    deductibleVatSatang: Number(r.deductible_vat_satang),
    nonDeductibleVatSatang: Number(r.non_deductible_vat_satang),
    adjustmentReference: r.adjustment_reference || undefined,
    notes: r.notes || undefined,
    attachments: [],
    createdAt: r.created_at
  }));
}

function savePurchaseVatToDb(db, recordInput) {
  const nowIso = new Date().toISOString();
  const cleanTaxId = String(recordInput.supplierTaxId || '').replace(/\D/g, '');
  const cleanInvNo = String(recordInput.invoiceNumber || '').trim();

  const dup = db
    .prepare(
      `SELECT id FROM purchase_vat
       WHERE lower(trim(invoice_number)) = lower(?) AND replace(supplier_tax_id, '-', '') = ? AND id != ?
       LIMIT 1`
    )
    .get(cleanInvNo, cleanTaxId, recordInput.id || '');
  if (dup) {
    throw new Error(
      `เลขที่ใบกำกับภาษีซื้อซ้ำ: ผู้ขายเลขผู้เสียภาษี ${recordInput.supplierTaxId} มีใบกำกับภาษีเลขที่ ${recordInput.invoiceNumber} ในระบบแล้ว`
    );
  }

  const id = recordInput.id || `pvat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  db.prepare(
    `INSERT INTO purchase_vat (
       id, invoice_date, receive_date, tax_period, invoice_number, supplier_name,
       supplier_tax_id, branch_type, branch_code, taxable_amount_satang, vat_amount_satang,
       total_amount_satang, deductibility_status, deductible_vat_satang, non_deductible_vat_satang,
       adjustment_reference, notes, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       invoice_date = excluded.invoice_date,
       receive_date = excluded.receive_date,
       tax_period = excluded.tax_period,
       invoice_number = excluded.invoice_number,
       supplier_name = excluded.supplier_name,
       supplier_tax_id = excluded.supplier_tax_id,
       branch_type = excluded.branch_type,
       branch_code = excluded.branch_code,
       taxable_amount_satang = excluded.taxable_amount_satang,
       vat_amount_satang = excluded.vat_amount_satang,
       total_amount_satang = excluded.total_amount_satang,
       deductibility_status = excluded.deductibility_status,
       deductible_vat_satang = excluded.deductible_vat_satang,
       non_deductible_vat_satang = excluded.non_deductible_vat_satang,
       adjustment_reference = excluded.adjustment_reference,
       notes = excluded.notes`
  ).run(
    id,
    recordInput.invoiceDate,
    recordInput.receiveDate || recordInput.invoiceDate,
    recordInput.taxPeriod || String(recordInput.invoiceDate).slice(0, 7),
    cleanInvNo,
    recordInput.supplierName,
    recordInput.supplierTaxId,
    recordInput.branchType || 'HEAD_OFFICE',
    recordInput.branchCode || '00000',
    recordInput.taxableAmountSatang || 0,
    recordInput.vatAmountSatang || 0,
    recordInput.totalAmountSatang || 0,
    recordInput.deductibilityStatus || 'DEDUCTIBLE',
    recordInput.deductibleVatSatang || 0,
    recordInput.nonDeductibleVatSatang || 0,
    recordInput.adjustmentReference || null,
    recordInput.notes || null,
    nowIso
  );

  db.prepare(
    `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
     VALUES (?, 'SAVE_PURCHASE_VAT', 'PURCHASE_VAT', ?, ?, 'DESKTOP', ?)`
  ).run(createAuditLogId(), id, nowIso, `บันทึกภาษีซื้อ ${cleanInvNo} จาก ${recordInput.supplierName}`);

  return {
    ...recordInput,
    id,
    createdAt: nowIso
  };
}

function readAuditLogsFromDb(db) {
  const safeParse = (txt) => {
    if (!txt) return null;
    try {
      return JSON.parse(txt);
    } catch {
      return null;
    }
  };
  const rows = db
    .prepare(
      `SELECT id, action, entity_type, entity_id, timestamp, operator_info, details,
              document_id, document_number, reason, previous_values_json, new_values_json,
              related_document_id, application_version
       FROM audit_logs ORDER BY timestamp DESC LIMIT 1000`
    )
    .all();
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    timestamp: r.timestamp,
    operatorInfo: r.operator_info || undefined,
    details: r.details,
    documentId: r.document_id || undefined,
    documentNumber: r.document_number || undefined,
    reason: r.reason || undefined,
    previousValues: safeParse(r.previous_values_json),
    newValues: safeParse(r.new_values_json),
    relatedDocumentId: r.related_document_id || undefined,
    applicationVersion: r.application_version || undefined
  }));
}

function listBackupHistoryFromDisk(dirs, docCount, custCount) {
  if (!dirs || !fs.existsSync(dirs.backup)) return [];
  const files = fs
    .readdirSync(dirs.backup)
    .filter((f) => f.startsWith('MiniTax_Backup_') && (f.endsWith('.zip') || f.endsWith('.db')))
    .map((name) => {
      const fullPath = path.join(dirs.backup, name);
      const stat = fs.statSync(fullPath);
      const upper = name.toUpperCase();
      let triggerType = 'MANUAL';
      if (upper.includes('PREUPDATE') || upper.includes('PRE_UPDATE')) triggerType = 'PRE_UPDATE';
      else if (upper.includes('PRERESTORE') || upper.includes('PRE_RESTORE')) triggerType = 'PRE_RESTORE';
      else if (upper.includes('AUTO')) triggerType = 'ON_EXIT';
      return {
        id: `bk-file-${name}`,
        fileName: name,
        destinationPath: fullPath,
        destinationType: 'LOCAL_FOLDER',
        createdAt: stat.mtime.toISOString(),
        sizeBytes: stat.size,
        status: 'SUCCESS',
        triggerType,
        verified: true,
        isProtected: triggerType === 'PRE_UPDATE' || triggerType === 'PRE_RESTORE',
        isEncrypted: false,
        documentCount: docCount,
        customerCount: custCount,
        manifest: {
          backupFormatVersion: '1.3',
          applicationVersion: maintenance.MINITAX_APP_VERSION,
          databaseSchemaVersion: currentSchemaVersion,
          databaseUuid: 'sqlite-local',
          profileId: 'Default',
          shopName: 'MiniTax Lite',
          createdAt: stat.mtime.toISOString(),
          documentCount: docCount,
          customerCount: custCount,
          purchaseVatCount: 0,
          files: []
        }
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return files;
}

function runIntegrityCheckOnDb(db) {
  const checkedAt = new Date().toISOString();
  const checkRow = db.prepare('PRAGMA integrity_check').get();
  const checkVal = checkRow ? String(Object.values(checkRow)[0] || '') : '';
  const integrityOk = checkVal.toLowerCase() === 'ok';
  const fkViolations = db.prepare('PRAGMA foreign_key_check').all();
  const docCount = Number(db.prepare('SELECT COUNT(*) AS cnt FROM documents').get()?.cnt || 0);
  const seqCount = Number(db.prepare('SELECT COUNT(*) AS cnt FROM sequences').get()?.cnt || 0);

  if (!integrityOk || fkViolations.length > 0) {
    return {
      ok: false,
      messageTh: `พบปัญหาความสมบูรณ์ของฐานข้อมูล SQLite: integrity=${checkVal}, foreign_key_errors=${fkViolations.length}`,
      checkedAt
    };
  }

  db.prepare(
    `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
     VALUES (?, 'INTEGRITY_CHECK', 'DATABASE', 'Default', ?, 'DESKTOP', ?)`
  ).run(
    createAuditLogId(),
    checkedAt,
    `ตรวจสอบความสมบูรณ์ฐานข้อมูล SQLite ปกติ (${docCount} เอกสาร, ${seqCount} ลำดับเลขที่)`
  );

  return {
    ok: true,
    messageTh: `ฐานข้อมูล minitax.db สมบูรณ์ 100% (Schema v${currentSchemaVersion} • PRAGMA integrity_check: OK • เอกสาร ${docCount} รายการ)`,
    checkedAt
  };
}

function reconcileSequencesOnDb(db) {
  const nowIso = new Date().toISOString();
  const docs = db
    .prepare(`SELECT document_type, document_number, status FROM documents WHERE status != 'DRAFT'`)
    .all();
  const existingSeqs = db.prepare(`SELECT * FROM sequences`).all();

  const maxMap = new Map();
  for (const s of existingSeqs) {
    const key = `${s.document_type}|${s.period_key}|${s.scope || ''}`;
    maxMap.set(key, { ...s });
  }

  for (const d of docs) {
    const parts = String(d.document_number || '').split('-');
    const lastPart = parts[parts.length - 1] || '';
    const parsedNum = parseInt(lastPart, 10);
    if (!Number.isFinite(parsedNum) || parsedNum <= 0) continue;

    // Infer periodKey (second-to-last segment if 3+ parts like TAX-2569-000001)
    let periodKey = 'CONTINUOUS';
    if (parts.length >= 3) {
      periodKey = parts.slice(1, parts.length - 1).join('-');
      if (/^\d{4}$/.test(parts[1]) && parts.length === 4 && /^\d{2}$/.test(parts[2])) {
        periodKey = `${parts[1]}-${parts[2]}`;
      }
    }
    const key = `${d.document_type}|${periodKey}|`;
    const cur = maxMap.get(key) || {
      id: `seq-${d.document_type}-${periodKey}-default`,
      document_type: d.document_type,
      period_key: periodKey,
      prefix: parts[0] || d.document_type,
      scope: '',
      current_sequence: 0
    };
    if (parsedNum > Number(cur.current_sequence || 0)) {
      cur.current_sequence = parsedNum;
    }
    maxMap.set(key, cur);
  }

  const upsertSeq = db.prepare(
    `INSERT INTO sequences (id, document_type, period_key, prefix, scope, current_sequence, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(document_type, period_key, scope) DO UPDATE SET
       current_sequence = excluded.current_sequence,
       updated_at = excluded.updated_at`
  );

  const tx = db.transaction(() => {
    for (const row of maxMap.values()) {
      upsertSeq.run(
        row.id,
        row.document_type,
        row.period_key,
        row.prefix,
        row.scope || '',
        row.current_sequence,
        nowIso
      );
    }
    db.prepare(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
       VALUES (?, 'RECONCILE_SEQUENCES', 'DATABASE', 'Default', ?, 'DESKTOP', ?)`
    ).run(createAuditLogId(), nowIso, 'ตรวจสอบและซิงค์ลำดับเลขที่เอกสารใน SQLite เรียบร้อยแล้ว');
  });
  tx();

  return Array.from(maxMap.values()).map((r) => ({
    id: r.id,
    documentType: r.document_type,
    periodKey: r.period_key,
    prefix: r.prefix,
    scope: r.scope || '',
    currentSequence: Number(r.current_sequence),
    updatedAt: nowIso
  }));
}

async function restoreFullJsonStateToDb(db, dirs, jsonContent) {
  let parsed;
  try {
    parsed = JSON.parse(maintenance.stripUtf8Bom(jsonContent));
  } catch {
    throw new Error('ไฟล์สำรองข้อมูลไม่สมบูรณ์: รูปแบบ JSON ไม่ถูกต้อง');
  }
  if (!parsed.settings || !Array.isArray(parsed.documents) || !Array.isArray(parsed.customers)) {
    throw new Error('ไฟล์สำรองข้อมูลไม่สมบูรณ์: ไม่พบตารางข้อมูลหลัก (settings, documents, customers)');
  }
  if (
    parsed.manifest?.databaseSchemaVersion &&
    Number(parsed.manifest.databaseSchemaVersion) > maintenance.MINITAX_SCHEMA_VERSION
  ) {
    throw new Error('ฐานข้อมูลไม่รองรับโปรแกรมเวอร์ชันนี้ (Schema เวอร์ชันใหม่กว่าโปรแกรมปัจจุบัน)');
  }

  // Create pre-restore safety backup before touching SQLite rows
  if (dirs && dirs.backup) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const preRestorePath = path.join(dirs.backup, `MiniTax_Backup_PreRestore_${stamp}.db`);
    if (typeof db.backup === 'function') {
      await db.backup(preRestorePath);
    }
  }

  const nowIso = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM device_identifiers').run();
    db.prepare('DELETE FROM document_items').run();
    db.prepare('DELETE FROM documents').run();
    db.prepare('DELETE FROM sales_transactions').run();
    db.prepare('DELETE FROM customers').run();
    db.prepare('DELETE FROM purchase_vat').run();
    db.prepare('DELETE FROM sequences').run();

    saveSettingsToDb(db, dirs, parsed.settings);

    for (const c of parsed.customers) {
      saveCustomerToDb(db, c);
    }

    for (const doc of parsed.documents) {
      const txId = doc.transactionId || `tx-rest-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      db.prepare(
        `INSERT OR IGNORE INTO sales_transactions (id, sales_date, primary_document_id, sale_total_satang, paid_total_satang, sale_status, created_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?)`
      ).run(txId, doc.salesDate || doc.issueDate, doc.id, doc.grandTotalSatang || 0, doc.paidAmountSatang || 0, doc.createdAt || nowIso);

      db.prepare(
        `INSERT INTO documents (
          id, idempotency_key, document_type, document_number, status, transaction_id,
          counts_as_primary_sale, recognizes_output_vat, issue_date, sales_date, tax_date, tax_period,
          pricing_mode, vat_rate, seller_snapshot_json, buyer_snapshot_json, contract_number,
          subtotal_satang, item_discount_total_satang, document_discount_satang, total_discount_satang,
          standard_tax_base_satang, zero_rated_base_satang, exempt_base_satang, taxable_amount_satang,
          total_before_vat_satang, vat_amount_satang, grand_total_satang, thai_amount_in_words,
          payment_method, paid_amount_satang, outstanding_satang,
          reference_document_id, reference_document_number, reference_document_date, adjustment_reason,
          original_amount_satang, corrected_amount_satang, difference_amount_satang,
          cancelled_at, cancelled_by, cancellation_reason, replaced_by_document_id, replaced_by_document_number,
          is_deleted, deleted_at, deleted_by, deleted_reason,
          notes, template_version, archived_pdf_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        doc.id,
        doc.idempotencyKey || null,
        doc.documentType,
        doc.documentNumber,
        doc.status || 'ISSUED',
        txId,
        doc.countsAsPrimarySale === false ? 0 : 1,
        doc.recognizesOutputVat === false ? 0 : 1,
        doc.issueDate,
        doc.salesDate || doc.issueDate,
        doc.taxDate || doc.issueDate,
        doc.taxPeriod || String(doc.issueDate).slice(0, 7),
        doc.pricingMode || 'INCLUSIVE',
        doc.vatRate ?? 7,
        JSON.stringify(doc.sellerSnapshot || {}),
        JSON.stringify(doc.buyerSnapshot || {}),
        doc.contractNumber ?? null,
        doc.subtotalSatang || 0,
        doc.itemDiscountTotalSatang || 0,
        doc.documentDiscountSatang || 0,
        doc.totalDiscountSatang || 0,
        doc.standardTaxBaseSatang || 0,
        doc.zeroRatedBaseSatang || 0,
        doc.exemptBaseSatang || 0,
        doc.taxableAmountSatang || 0,
        doc.totalBeforeVatSatang || 0,
        doc.vatAmountSatang || 0,
        doc.grandTotalSatang || 0,
        doc.thaiAmountInWords || '',
        doc.paymentMethod || 'เงินสด',
        doc.paidAmountSatang || 0,
        doc.outstandingSatang || 0,
        doc.referenceDocumentId || null,
        doc.referenceDocumentNumber || null,
        doc.referenceDocumentDate || null,
        doc.adjustmentReason || null,
        doc.originalAmountSatang ?? null,
        doc.correctedAmountSatang ?? null,
        doc.differenceAmountSatang ?? null,
        doc.cancelledAt || null,
        doc.cancelledBy || null,
        doc.cancellationReason || null,
        doc.replacedByDocumentId || null,
        doc.replacedByDocumentNumber || null,
        doc.isDeleted ? 1 : 0,
        doc.deletedAt || null,
        doc.deletedBy || null,
        doc.deletedReason || null,
        doc.notes || null,
        doc.templateVersion || maintenance.MINITAX_APP_VERSION,
        doc.archivedPdfPath || null,
        doc.createdAt || nowIso,
        doc.updatedAt || nowIso
      );

      insertDocumentItemsAndDevices(db, doc.id, doc.items || []);
    }

    for (const pv of parsed.purchaseVat || []) {
      savePurchaseVatToDb(db, pv);
    }

    // Restore master_suggestions & app_flags if included in backup JSON (backward-compatible with older v1/v2 backups)
    if (Array.isArray(parsed.masterSuggestions)) {
      db.prepare('DELETE FROM master_suggestions').run();
      const insertSug = db.prepare(
        `INSERT OR REPLACE INTO master_suggestions (
          id, category, value, normalized_value, parent_brand, normalized_parent_brand,
          default_category, default_unit_price_satang, usage_count, last_used_at, is_seed, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of parsed.masterSuggestions) {
        if (!s || !ALLOWED_SUGGESTION_CATEGORIES.has(s.category)) continue;
        const val = maintenance.cleanSuggestionText(s.value);
        const normVal = maintenance.normalizeSuggestionText(val);
        if (!normVal) continue;
        const pBrand = s.category === 'MODEL' ? maintenance.cleanSuggestionText(s.parentBrand) : '';
        const normPBrand = s.category === 'MODEL' ? maintenance.normalizeSuggestionText(pBrand) : '';
        insertSug.run(
          s.id || `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          s.category,
          val,
          normVal,
          pBrand,
          normPBrand,
          s.defaultCategory || null,
          s.defaultUnitPriceSatang != null ? Number(s.defaultUnitPriceSatang) : null,
          Number(s.usageCount || 0),
          s.lastUsedAt || null,
          s.isSeed ? 1 : 0,
          s.createdAt || nowIso,
          s.updatedAt || nowIso
        );
      }
    }
    if (Array.isArray(parsed.appFlags)) {
      const insertFlag = db.prepare(
        'INSERT OR REPLACE INTO app_flags (flag_key, flag_value, updated_at) VALUES (?, ?, ?)'
      );
      for (const f of parsed.appFlags) {
        const key = f.flag_key || f.flagKey;
        const val = f.flag_value ?? f.flagValue;
        if (key && val != null) {
          insertFlag.run(String(key), String(val), f.updated_at || f.updatedAt || nowIso);
        }
      }
    }

    // Restore audit logs if included in backup JSON (backward-compatible with older backups)
    if (Array.isArray(parsed.auditLogs)) {
      const insertAudit = db.prepare(
        `INSERT OR REPLACE INTO audit_logs (
          id, action, entity_type, entity_id, timestamp, operator_info, details,
          document_id, document_number, reason, previous_values_json, new_values_json,
          related_document_id, application_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const a of parsed.auditLogs) {
        if (!a || !a.id) continue;
        insertAudit.run(
          a.id,
          a.action || 'UNKNOWN',
          a.entityType || 'DOCUMENT',
          a.entityId || '',
          a.timestamp || nowIso,
          a.operatorInfo || 'DESKTOP',
          a.details || '',
          a.documentId || null,
          a.documentNumber || null,
          a.reason || null,
          a.previousValues ? JSON.stringify(a.previousValues) : null,
          a.newValues ? JSON.stringify(a.newValues) : null,
          a.relatedDocumentId || null,
          a.applicationVersion || null
        );
      }
    }

    reconcileSequencesOnDb(db);

    writeStructuredAuditLog(db, {
      action: 'RESTORE_BACKUP',
      entityType: 'RESTORE',
      entityId: 'Default',
      timestamp: nowIso,
      details: `กู้คืนข้อมูลลง SQLite สำเร็จ (${parsed.documents.length} เอกสาร, ${parsed.customers.length} ลูกค้า)`
    });
  });

  tx();
  return { ok: true };
}

function clearAllDataInDb(db, dirs) {
  const nowIso = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM device_identifiers').run();
    db.prepare('DELETE FROM document_items').run();
    db.prepare('DELETE FROM documents').run();
    db.prepare('DELETE FROM sales_transactions').run();
    db.prepare('DELETE FROM customers').run();
    db.prepare('DELETE FROM purchase_vat').run();
    db.prepare('DELETE FROM sequences').run();
    db.prepare('DELETE FROM master_suggestions').run();
    db.prepare('DELETE FROM app_flags').run();
    db.prepare('DELETE FROM audit_logs').run();
    db.prepare('DELETE FROM settings').run();

    db.prepare(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, timestamp, operator_info, details)
       VALUES (?, 'CLEAR_ALL_DATA', 'DATABASE', 'Default', ?, 'DESKTOP', ?)`
    ).run(createAuditLogId(), nowIso, 'ล้างข้อมูลทั้งหมดในฐานข้อมูล SQLite โดยคำสั่งผู้ดูแลร้าน');
  });
  tx();
  return loadInitialStateFromDb(db, dirs);
}

function loadInitialStateFromDb(db, dirs) {
  if (!db) {
    return {
      settings: createDefaultSettings(dirs),
      customers: [],
      masterSuggestions: [],
      appFlags: [],
      documents: [],
      purchaseVatRecords: [],
      auditLogs: [],
      backupHistory: [],
      dbError: dbInitError || 'ไม่สามารถเชื่อมต่อฐานข้อมูล SQLite ได้'
    };
  }
  const settings = readSettingsFromDb(db, dirs);
  const customers = readCustomersFromDb(db);
  const masterSuggestions = readMasterSuggestionsFromDb(db);
  const appFlags = readAppFlagsFromDb(db);
  const documents = readDocumentsFromDb(db);
  const purchaseVatRecords = readPurchaseVatFromDb(db);
  const auditLogs = readAuditLogsFromDb(db);
  const backupHistory = listBackupHistoryFromDisk(dirs, documents.length, customers.length);
  return {
    settings,
    customers,
    masterSuggestions,
    appFlags,
    documents,
    purchaseVatRecords,
    auditLogs,
    backupHistory,
    dbError: null
  };
}

/**
 * Backup Retention Pruning (Daily 14, Weekly 8, Monthly 12, Yearly 5)
 */
function applyBackupRetentionPolicy(backupDir) {
  if (!fs.existsSync(backupDir)) return;
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('MiniTax_Backup_') && !f.includes('PreUpdate') && (f.endsWith('.zip') || f.endsWith('.db')))
    .map((name) => {
      const fullPath = path.join(backupDir, name);
      const stat = fs.statSync(fullPath);
      return { name, fullPath, mtime: stat.mtime };
    })
    .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

  const maxTotalSnapshots = 14 + 8 + 12 + 5;
  if (files.length > maxTotalSnapshots) {
    files.slice(maxTotalSnapshots).forEach((oldFile) => {
      try {
        fs.unlinkSync(oldFile.fullPath);
      } catch {
        // Ignore deletion errors
      }
    });
  }
}

function verifyOfflineUpdatePackage(filePath, signatureBase64, publicKeyPem = maintenance.EMBEDDED_TRUSTED_PUBLIC_KEY_PEM) {
  if (!fs.existsSync(filePath)) {
    return { valid: false, reason: 'ไม่พบไฟล์แพ็กเกจอัปเดต' };
  }
  const fileBuffer = fs.readFileSync(filePath);
  const shaCheck = maintenance.verifyPackageSha256(fileBuffer);
  const sigCheck = maintenance.verifyManifestSignature({
    manifestBytes: fileBuffer,
    signatureBase64,
    publicKeyPem
  });

  if (!sigCheck.valid) {
    return {
      valid: false,
      sha256: shaCheck.sha256,
      signingConfigured: sigCheck.signingConfigured,
      reason: sigCheck.reason
    };
  }

  return { valid: true, sha256: shaCheck.sha256, signingConfigured: true };
}

function resolvePrintPdfOptions(printLayout) {
  switch (printLayout) {
    case 'A4_LANDSCAPE_LEFT':
    case 'A4_LANDSCAPE_RIGHT':
    case 'A4_LANDSCAPE_ORIGINAL_AND_COPY':
      return { pageSize: 'A4', landscape: true };
    case 'A5_PORTRAIT':
      return { pageSize: 'A5', landscape: false };
    case 'A5_LANDSCAPE':
      return { pageSize: 'A5', landscape: true };
    case 'A4_PORTRAIT_ORIGINAL_AND_COPY':
    case 'A4_PORTRAIT_TOP':
    case 'A4_PORTRAIT_BOTTOM':
    case 'A4_PORTRAIT':
    case 'A4_PORTRAIT_TWO_DOCS_PER_SHEET':
    default:
      return { pageSize: 'A4', landscape: false };
  }
}

function fetchGithubLatestReleaseJson(repoSlug) {
  return new Promise((resolve, reject) => {
    const clean = String(repoSlug || '')
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/\/+$/, '');
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(clean)) {
      reject(new Error('รูปแบบชื่อ Repository ไม่ถูกต้อง (ต้องเป็น owner/repo)'));
      return;
    }

    const req = https.get(
      `https://api.github.com/repos/${clean}/releases/latest`,
      {
        headers: {
          'User-Agent': `MiniTax-Lite-Desktop-Updater/${maintenance.MINITAX_APP_VERSION}`,
          Accept: 'application/vnd.github+json'
        },
        timeout: 12000
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`GitHub API HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(raw));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('หมดเวลาเชื่อมต่อ GitHub Releases'));
    });
  });
}

let mainWindowRef = null;

function createMainWindow(options = {}) {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    show: options.show !== false,
    title: `MiniTax Lite V2.0 — โปรแกรมออกใบกำกับภาษีและใบเสร็จรับเงินสำหรับร้านมือถือ`,
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  return mainWindow;
}

let backgroundMaintenancePromise = null;
let startupBackupCompletedThisSession = false;

async function createSqliteBackupFile(db, dirs, prefix = 'MiniTax_Backup') {
  const now = new Date();
  const beYear = now.getFullYear() + 543;
  const stamp = `${beYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  const backupDbPath = path.join(dirs.backup, `${prefix}_${stamp}.db`);

  if (db && typeof db.backup === 'function') {
    await db.backup(backupDbPath);
  } else if (fs.existsSync(dirs.dbFile)) {
    fs.copyFileSync(dirs.dbFile, backupDbPath);
  } else {
    throw new Error('ไม่พบฐานข้อมูล SQLite สำหรับสำรองข้อมูล');
  }

  applyBackupRetentionPolicy(dirs.backup);
  maintenance.appendMaintenanceLog(
    dirs.root,
    'INFO',
    'BACKUP',
    `สร้างไฟล์สำรอง ${path.basename(backupDbPath)} สำเร็จ`
  );
  return backupDbPath;
}

function runBackgroundStartupMaintenance(db, dirs, profiler = null) {
  if (!db || !dirs) {
    return Promise.resolve({ ran: false, skipped: true, reason: 'no_db' });
  }
  if (startupBackupCompletedThisSession) {
    return Promise.resolve({ ran: false, skipped: true, reason: 'already_completed' });
  }
  if (backgroundMaintenancePromise) {
    return backgroundMaintenancePromise;
  }

  backgroundMaintenancePromise = (async () => {
    const startNs = process.hrtime.bigint();
    try {
      const settings = readSettingsFromDb(db, dirs);
      const issuedCount = Number(
        db.prepare(`SELECT COUNT(*) AS cnt FROM documents WHERE status != 'DRAFT'`).get()?.cnt || 0
      );
      if (!settings.autoBackupEnabled || issuedCount === 0) {
        startupBackupCompletedThisSession = true;
        return { ran: false, skipped: true, reason: 'auto_backup_not_required' };
      }

      const existing = listBackupHistoryFromDisk(dirs, issuedCount, 0);
      const latestSuccess = existing.find((b) => b.status === 'SUCCESS');
      const needsCatchUp =
        !latestSuccess ||
        Date.now() - new Date(latestSuccess.createdAt).getTime() > 24 * 60 * 60 * 1000;

      if (!needsCatchUp) {
        startupBackupCompletedThisSession = true;
        return { ran: false, skipped: true, reason: 'recent_backup_exists' };
      }

      const backupFilePath = await createSqliteBackupFile(db, dirs, 'MiniTax_Backup_Auto');
      startupBackupCompletedThisSession = true;
      const durationMs = Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2));
      if (profiler) {
        profiler.record('Automatic Backup', durationMs);
      }
      return { ran: true, skipped: false, backupFilePath, durationMs };
    } finally {
      backgroundMaintenancePromise = null;
    }
  })();

  return backgroundMaintenancePromise;
}

function writeSmokeTestResultAtomically(resultFilePath, payload) {
  if (!resultFilePath) return null;
  const resolvedTarget = path.resolve(String(resultFilePath));
  const parentDir = path.dirname(resolvedTarget);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  const tmpPath = `${resolvedTarget}.tmp.${process.pid}.${Date.now()}`;
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  try {
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8' });
    fs.renameSync(tmpPath, resolvedTarget);
    return resolvedTarget;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore temp cleanup failure
    }
    throw err;
  }
}

async function runHeadlessSmokeTest() {
  const smokeRunId =
    parseCliFlag('smoke-run-id') ||
    (typeof crypto.randomUUID === 'function'
      ? `smoke-${crypto.randomUUID()}`
      : `smoke-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const smokeResultFile = parseCliFlag('smoke-result-file');

  const profiler = createStartupProfiler(PROCESS_START_NS);
  profiler.record('Electron Initialization');

  const dirs = ensurePortableDirectories();
  const parsedConfig = maintenance.readPortableConfig(dirs.root);
  profiler.record('Configuration Loading');

  const db = initSqliteDatabase(dirs, {
    silentDialog: true,
    fullIntegrityCheck: true,
    profiler
  });
  if (!db) {
    const errMsg = `SQLite init failed: ${dbInitError || 'unknown error'}`;
    try {
      if (smokeResultFile) {
        writeSmokeTestResultAtomically(smokeResultFile, {
          runId: smokeRunId,
          applicationVersion: maintenance.MINITAX_APP_VERSION,
          distributionMode: getDistributionMode(),
          applicationReady: false,
          testStatus: 'FAIL',
          error: errMsg,
          completedAt: new Date().toISOString()
        });
      }
    } catch {
      // ignore write failure during abort
    }
    console.error(`[SMOKE_TEST_FAIL] runId=${smokeRunId} ${errMsg}`);
    app.exit(1);
    return;
  }

  let closedDb = false;
  try {
    const journalMode = String(db.pragma('journal_mode', { simple: true }) || '').toLowerCase();
    if (journalMode !== 'wal') {
      throw new Error(`Expected SQLite WAL mode, got: ${journalMode}`);
    }

    const integrityResult = String(db.pragma('integrity_check', { simple: true }) || '').toLowerCase();
    if (integrityResult !== 'ok') {
      throw new Error(`SQLite integrity_check failed: ${integrityResult}`);
    }

    if (!parsedConfig || !parsedConfig.version) {
      throw new Error('Failed to read portable config.json without BOM corruption');
    }

    const requiredTables = [
      'app_metadata',
      'settings',
      'customers',
      'sales_transactions',
      'documents',
      'document_items',
      'device_identifiers',
      'purchase_vat',
      'sequences',
      'audit_logs'
    ];
    for (const tbl of requiredTables) {
      const exists = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1`)
        .get(tbl);
      if (!exists) {
        throw new Error(`Missing required SQLite table: ${tbl}`);
      }
    }

    const metaRow = db
      .prepare('SELECT database_uuid, schema_version FROM app_metadata LIMIT 1')
      .get();
    if (!metaRow || !metaRow.database_uuid || Number(metaRow.schema_version) !== currentSchemaVersion) {
      throw new Error(
        `Invalid app_metadata state: uuid=${metaRow?.database_uuid || 'missing'}, schema=${metaRow?.schema_version}`
      );
    }

    profiler.record('Automatic Backup', 0);

    const smokeWin = createMainWindow({ show: false });
    profiler.record('BrowserWindow Creation');

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out loading dist/index.html')), 15000);
      smokeWin.webContents.once('did-finish-load', () => {
        clearTimeout(timer);
        profiler.record('Renderer Loading');
        resolve();
      });
      smokeWin.webContents.once('did-fail-load', (_e, code, desc) => {
        clearTimeout(timer);
        reject(new Error(`Failed to load UI: ${code} ${desc}`));
      });
    });

    const uiReady = await smokeWin.webContents.executeJavaScript(
      `Boolean(document.getElementById('root') && document.body)`
    );
    if (!uiReady) {
      throw new Error('Renderer root element failed to initialize');
    }
    profiler.record('Dashboard Initialization');
    profiler.record('Application Ready');

    const perfSummary = profiler.flush(dirs, { smokeTest: true });

    if (!smokeWin.isDestroyed()) {
      smokeWin.destroy();
    }

    db.close();
    dbInstance = null;
    closedDb = true;

    const totalSmokeTestMs = Number((Number(process.hrtime.bigint() - PROCESS_START_NS) / 1e6).toFixed(2));
    const milestoneMap = {};
    if (perfSummary && Array.isArray(perfSummary.milestones)) {
      for (const m of perfSummary.milestones) {
        milestoneMap[m.stage] = m.elapsedMs;
      }
    }

    const smokePayload = {
      runId: smokeRunId,
      applicationVersion: maintenance.MINITAX_APP_VERSION,
      distributionMode: perfSummary?.distributionMode || getDistributionMode(),
      startupKind: perfSummary?.startupKind || 'COLD_START',
      startupDurationMs: Number(perfSummary?.totalStartupMs ?? 0),
      electronInitMs: milestoneMap['Electron Initialization'] ?? null,
      rendererLoadMs: milestoneMap['Renderer Loading'] ?? null,
      dashboardInitMs: milestoneMap['Dashboard Initialization'] ?? null,
      totalSmokeTestMs,
      memoryRssMb: Number(perfSummary?.rssMb ?? 0),
      databasePath: dirs.dbFile,
      databaseUuid: String(metaRow.database_uuid),
      schemaVersion: Number(metaRow.schema_version),
      journalMode,
      integrityResult,
      applicationReady: true,
      testStatus: 'PASS',
      completedAt: new Date().toISOString()
    };

    if (smokeResultFile) {
      writeSmokeTestResultAtomically(smokeResultFile, smokePayload);
    }

    console.log(
      `[SMOKE_TEST_PASS] runId=${smokeRunId} version=${smokePayload.applicationVersion} schema=v${smokePayload.schemaVersion} journal=${smokePayload.journalMode} config=${parsedConfig.version} mode=${smokePayload.distributionMode} startupKind=${smokePayload.startupKind} startupMs=${smokePayload.startupDurationMs} smokeMs=${smokePayload.totalSmokeTestMs} rssMb=${smokePayload.memoryRssMb} root="${dirs.root}" db="${dirs.dbFile}" integrity=${smokePayload.integrityResult}`
    );
    app.exit(0);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    try {
      if (!closedDb && db && typeof db.close === 'function') {
        db.close();
        dbInstance = null;
      }
    } catch {
      // ignore close error
    }
    try {
      if (smokeResultFile) {
        writeSmokeTestResultAtomically(smokeResultFile, {
          runId: smokeRunId,
          applicationVersion: maintenance.MINITAX_APP_VERSION,
          distributionMode: getDistributionMode(),
          applicationReady: false,
          testStatus: 'FAIL',
          error: errMsg,
          completedAt: new Date().toISOString()
        });
      }
    } catch {
      // ignore atomic failure write error
    }
    console.error(`[SMOKE_TEST_FAIL] runId=${smokeRunId} ${errMsg}`);
    app.exit(1);
  }
}

const isSmokeTestMode = Array.isArray(process.argv) && process.argv.includes('--smoke-test');
const isUpdaterMode = Array.isArray(process.argv) && process.argv.includes('--updater-mode');

if (app && !isUpdaterMode) {
  if (!isSmokeTestMode) {
    const gotLock = app.requestSingleInstanceLock();
    if (!gotLock) {
      app.quit();
    } else {
      app.on('second-instance', () => {
        if (mainWindowRef && !mainWindowRef.isDestroyed()) {
          if (mainWindowRef.isMinimized()) mainWindowRef.restore();
          mainWindowRef.focus();
        }
      });
    }
  }

  if (
    process.env.MINITAX_DISABLE_GPU === '1' &&
    typeof app.disableHardwareAcceleration === 'function'
  ) {
    app.disableHardwareAcceleration();
  }

  app.whenReady().then(() => {
    if (isSmokeTestMode) {
      void runHeadlessSmokeTest();
      return;
    }

    const startupProfiler = createStartupProfiler(PROCESS_START_NS);
    startupProfiler.record('Electron Initialization');

    const dirs = ensurePortableDirectories();
    maintenance.readPortableConfig(dirs.root);
    startupProfiler.record('Configuration Loading');

    const db = initSqliteDatabase(dirs, {
      silentDialog: false,
      fullIntegrityCheck: false,
      profiler: startupProfiler
    });
    startupProfiler.record('Automatic Backup', 0);

    ipcMain.handle('minitax:get-runtime-info', () => ({
      isElectron: true,
      version: (app.getVersion && app.getVersion()) || maintenance.MINITAX_APP_VERSION,
      schemaVersion: currentSchemaVersion,
      distributionMode: getDistributionMode(),
      signingKeyConfigured: maintenance.isProductionSigningConfigured(),
      dbConnected: Boolean(db),
      dbError: dbInitError,
      paths: dirs
    }));

    ipcMain.handle('minitax:select-folder', async () => {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory', 'createDirectory']
      });
      if (result.canceled || !result.filePaths.length) return null;
      return result.filePaths[0];
    });

    ipcMain.handle('minitax:load-startup-snapshot', () => {
      return loadStartupSnapshotFromDb(db, dirs, 150);
    });

    ipcMain.handle('minitax:load-initial-state', () => {
      return loadInitialStateFromDb(db, dirs);
    });

    ipcMain.handle('minitax:report-dashboard-ready', () => {
      startupProfiler.record('Dashboard Initialization');
      startupProfiler.record('Application Ready');
      return startupProfiler.flush(dirs) || startupProfiler.getSummary(dirs);
    });

    ipcMain.handle('minitax:get-startup-performance', () => {
      return startupProfiler.getSummary(dirs);
    });

    ipcMain.handle('minitax:run-background-maintenance', async () => {
      return await runBackgroundStartupMaintenance(db, dirs, startupProfiler);
    });

    ipcMain.handle('minitax:save-settings', (_event, partial) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return saveSettingsToDb(db, dirs, partial);
    });

    ipcMain.handle('minitax:save-customer', (_event, customerInput) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return saveCustomerToDb(db, customerInput);
    });

    ipcMain.handle('minitax:delete-customer', (_event, customerId) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return deleteCustomerFromDb(db, customerId);
    });

    ipcMain.handle('minitax:merge-customers', (_event, { primaryCustomerId, duplicateCustomerIds }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return mergeCustomersInDb(db, primaryCustomerId, duplicateCustomerIds);
    });

    ipcMain.handle('minitax:get-customers', () => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return readCustomersFromDb(db);
    });

    ipcMain.handle('minitax:get-purchase-vat', () => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return readPurchaseVatFromDb(db);
    });

    ipcMain.handle('minitax:get-audit-logs', () => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return readAuditLogsFromDb(db);
    });

    ipcMain.handle('minitax:get-gpu-diagnostics', () => {
      const mem = process.memoryUsage();
      const gpuStatus = typeof app.getGPUFeatureStatus === 'function' ? app.getGPUFeatureStatus() : null;
      return {
        hardwareAccelerationDisabled:
          process.env.MINITAX_DISABLE_GPU === '1' ||
          (Array.isArray(process.argv) && process.argv.includes('--disable-gpu')),
        gpuFeatureStatus: gpuStatus,
        memory: {
          rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
          heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
          heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10
        }
      };
    });

    ipcMain.handle('minitax:query-documents-page', (_event, query = {}) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 500);
      const offset = Math.max(Number(query.offset) || 0, 0);
      const whereParts = [];
      const params = [];
      if (query.status) {
        whereParts.push('status = ?');
        params.push(String(query.status));
      }
      if (typeof query.isDeleted === 'boolean') {
        whereParts.push('is_deleted = ?');
        params.push(query.isDeleted ? 1 : 0);
      }
      if (query.taxPeriod) {
        whereParts.push('tax_period = ?');
        params.push(String(query.taxPeriod));
      }
      if (query.documentType) {
        whereParts.push('document_type = ?');
        params.push(String(query.documentType));
      }
      const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';
      const summary = db
        .prepare(
          `SELECT COUNT(*) AS totalCount,
                  COALESCE(SUM(grand_total_satang), 0) AS grandTotalSatang,
                  COALESCE(SUM(vat_amount_satang), 0) AS vatAmountSatang
           FROM documents ${whereSql}`
        )
        .get(...params);
      const pageRows = db
        .prepare(
          `SELECT * FROM documents ${whereSql}
           ORDER BY issue_date DESC, created_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset);
      if (pageRows.length === 0) {
        return {
          items: [],
          totalCount: Number(summary?.totalCount || 0),
          grandTotalSatang: Number(summary?.grandTotalSatang || 0),
          vatAmountSatang: Number(summary?.vatAmountSatang || 0)
        };
      }
      const idPlaceholders = pageRows.map(() => '?').join(',');
      const docIds = pageRows.map((r) => r.id);
      const itemRows = db
        .prepare(
          `SELECT * FROM document_items WHERE document_id IN (${idPlaceholders}) ORDER BY document_id, line_number ASC`
        )
        .all(...docIds);
      const deviceRows = db
        .prepare(
          `SELECT dev.* FROM device_identifiers dev
           INNER JOIN document_items di ON di.id = dev.document_item_id
           WHERE di.document_id IN (${idPlaceholders})`
        )
        .all(...docIds);
      return {
        items: mapDocumentRows(pageRows, itemRows, deviceRows),
        totalCount: Number(summary?.totalCount || 0),
        grandTotalSatang: Number(summary?.grandTotalSatang || 0),
        vatAmountSatang: Number(summary?.vatAmountSatang || 0)
      };
    });

    ipcMain.handle('minitax:get-master-suggestions', (_event, category) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return readMasterSuggestionsFromDb(db, category || null);
    });

    ipcMain.handle('minitax:save-master-suggestion', (_event, input) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return saveMasterSuggestionToDb(db, input);
    });

    ipcMain.handle('minitax:rename-master-suggestion', (_event, { id, newValue, parentBrand }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return renameMasterSuggestionInDb(db, id, newValue, parentBrand);
    });

    ipcMain.handle('minitax:delete-master-suggestion', (_event, id) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return deleteMasterSuggestionFromDb(db, id);
    });

    ipcMain.handle('minitax:merge-master-suggestions', (_event, { sourceId, targetId }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return mergeMasterSuggestionsInDb(db, sourceId, targetId);
    });

    ipcMain.handle('minitax:save-draft-document', (_event, payload) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      if (payload && typeof payload === 'object' && 'doc' in payload) {
        return saveDraftDocumentToDb(db, payload.doc, payload.options || {});
      }
      return saveDraftDocumentToDb(db, payload, {});
    });

    ipcMain.handle('minitax:delete-draft-document', (_event, docId) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return deleteDraftDocumentFromDb(db, docId);
    });

    ipcMain.handle('minitax:create-document', (_event, { payload, status, options }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return issueDocumentTransactional(db, payload, status || 'ISSUED', null, options || {});
    });

    ipcMain.handle('minitax:verify-document', (_event, docId) => {
      if (!db || !docId) return { exists: false };
      const row = db
        .prepare(`SELECT id, document_number, status, is_deleted FROM documents WHERE id = ? LIMIT 1`)
        .get(docId);
      if (!row) return { exists: false };
      return {
        exists: true,
        id: row.id,
        documentNumber: row.document_number,
        status: row.status,
        isDeleted: Boolean(row.is_deleted)
      };
    });

    ipcMain.handle('minitax:cancel-document', (_event, { docId, reason, detail }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return cancelDocumentTransactional(db, docId, reason, detail || '');
    });

    ipcMain.handle('minitax:soft-delete-document', (_event, { docId, reason }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return softDeleteDocumentTransactional(db, docId, reason);
    });

    ipcMain.handle('minitax:restore-document', (_event, { docId, reason }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return restoreDocumentTransactional(db, docId, reason);
    });

    ipcMain.handle('minitax:bulk-cancel-documents', (_event, { docIds, reason, detail }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return bulkCancelDocumentsTransactional(db, docIds, reason, detail || '');
    });

    ipcMain.handle('minitax:bulk-soft-delete-documents', (_event, { docIds, reason }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return bulkSoftDeleteDocumentsTransactional(db, docIds, reason);
    });

    ipcMain.handle('minitax:bulk-restore-documents', (_event, { docIds, reason }) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return bulkRestoreDocumentsTransactional(db, docIds, reason);
    });

    ipcMain.handle('minitax:record-document-audit-event', (_event, input) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return recordDocumentAuditEventInDb(db, input);
    });

    ipcMain.handle('minitax:save-purchase-vat', (_event, recordInput) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return savePurchaseVatToDb(db, recordInput);
    });

    ipcMain.handle('minitax:run-integrity-check', () => {
      if (!db) {
        return {
          ok: false,
          messageTh: dbInitError || 'ไม่สามารถเปิดไฟล์ฐานข้อมูล SQLite ได้',
          checkedAt: new Date().toISOString()
        };
      }
      return runIntegrityCheckOnDb(db);
    });

    ipcMain.handle('minitax:reconcile-sequences', () => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return reconcileSequencesOnDb(db);
    });

    ipcMain.handle('minitax:restore-backup-json', async (_event, jsonContent) => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return await restoreFullJsonStateToDb(db, dirs, jsonContent);
    });

    ipcMain.handle('minitax:clear-all-data', () => {
      if (!db) throw new Error(dbInitError || 'ไม่พบการเชื่อมต่อฐานข้อมูล SQLite');
      return clearAllDataInDb(db, dirs);
    });

    function resolveBundledFontsDir() {
      const candidates = [
        path.join(process.resourcesPath || '', 'fonts'),
        path.join(__dirname, '..', 'dist', 'fonts'),
        path.join(__dirname, '..', 'public', 'fonts')
      ];
      for (const dir of candidates) {
        if (dir && fs.existsSync(path.join(dir, 'NotoSansThai-Regular.ttf'))) {
          return dir;
        }
      }
      return null;
    }

    function injectBundledThaiFonts(htmlContent) {
      const raw = String(htmlContent || '');
      const fontsDir = resolveBundledFontsDir();
      if (!fontsDir) return raw;
      const regularUrl = pathToFileURL(path.join(fontsDir, 'NotoSansThai-Regular.ttf')).href;
      const boldPath = path.join(fontsDir, 'NotoSansThai-Bold.ttf');
      const boldUrl = fs.existsSync(boldPath) ? pathToFileURL(boldPath).href : regularUrl;
      const fontStyleTag = `<style data-minitax-bundled-fonts="1">
@font-face {
  font-family: 'Noto Sans Thai';
  src: url('${regularUrl}') format('truetype');
  font-weight: 400;
  font-style: normal;
}
@font-face {
  font-family: 'Noto Sans Thai';
  src: url('${boldUrl}') format('truetype');
  font-weight: 700;
  font-style: normal;
}
html, body {
  font-family: 'Noto Sans Thai', 'Sarabun', 'Leelawadee UI', 'Tahoma', sans-serif !important;
}
</style>`;
      if (/<\/head>/i.test(raw)) {
        return raw.replace(/<\/head>/i, `${fontStyleTag}\n</head>`);
      }
      return `${fontStyleTag}\n${raw}`;
    }

    async function waitForWindowAssetsReady(win) {
      try {
        await win.webContents.executeJavaScript(
          `(async () => {
            if (document.fonts && document.fonts.ready) {
              await document.fonts.ready;
            }
            const imgs = Array.from(document.images || []);
            await Promise.all(imgs.map((img) => {
              if (img.complete) return Promise.resolve();
              return new Promise((resolve) => {
                const done = () => resolve();
                img.addEventListener('load', done, { once: true });
                img.addEventListener('error', done, { once: true });
                setTimeout(done, 4000);
              });
            }));
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            return true;
          })()`,
          true
        );
      } catch {
        // Proceed after short settle if page script execution isn't available
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }

    function resolveSafePortablePath(relativePath) {
      const rel = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!rel || rel.includes('..') || path.isAbsolute(rel)) {
        return null;
      }
      const rootResolved = path.resolve(dirs.root);
      const targetPath = path.resolve(rootResolved, rel);
      if (!targetPath.startsWith(rootResolved + path.sep)) {
        return null;
      }
      return targetPath;
    }

    async function renderHtmlToPdfBuffer(htmlContent, opts = {}) {
      const enrichedHtml = injectBundledThaiFonts(htmlContent);
      const tmpHtmlPath = path.join(
        os.tmpdir(),
        `minitax_pdf_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.html`
      );
      fs.writeFileSync(tmpHtmlPath, enrichedHtml, 'utf8');
      const pdfWin = new BrowserWindow({
        show: false,
        webPreferences: {
          offscreen: true,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      });
      try {
        await pdfWin.loadFile(tmpHtmlPath);
        await waitForWindowAssetsReady(pdfWin);
        const baseOpts = opts.printLayout
          ? resolvePrintPdfOptions(opts.printLayout)
          : {
              landscape: Boolean(opts.landscape),
              pageSize: opts.pageSize || 'A4'
            };
        const pdfBuffer = await pdfWin.webContents.printToPDF({
          ...baseOpts,
          preferCSSPageSize: true,
          margins: opts.margins || { top: 0, bottom: 0, left: 0, right: 0 },
          printBackground: true
        });
        if (!pdfBuffer || pdfBuffer.length < 16 || pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
          throw new Error('ระบบสร้างไฟล์ PDF ไม่สมบูรณ์ (ไม่พบโครงสร้าง PDF ที่ถูกต้อง)');
        }
        return pdfBuffer;
      } finally {
        if (!pdfWin.isDestroyed()) pdfWin.destroy();
        try {
          if (fs.existsSync(tmpHtmlPath)) fs.unlinkSync(tmpHtmlPath);
        } catch {
          // ignore temp cleanup failure
        }
      }
    }

    ipcMain.handle('minitax:print-document', async (_event, payload) => {
      let tmpHtmlPath = null;
      let printWin = null;
      try {
        if (!payload || !payload.htmlContent) {
          return { ok: false, error: 'ไม่มีเนื้อหาเอกสารสำหรับสั่งพิมพ์' };
        }
        const enrichedHtml = injectBundledThaiFonts(payload.htmlContent);
        tmpHtmlPath = path.join(
          os.tmpdir(),
          `minitax_print_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.html`
        );
        fs.writeFileSync(tmpHtmlPath, enrichedHtml, 'utf8');
        printWin = new BrowserWindow({
          show: false,
          webPreferences: {
            offscreen: false,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
          }
        });
        await printWin.loadFile(tmpHtmlPath);
        await waitForWindowAssetsReady(printWin);
        const pdfOpts = resolvePrintPdfOptions(payload.printLayout);
        const outcome = await new Promise((resolve) => {
          printWin.webContents.print(
            {
              silent: false,
              printBackground: true,
              landscape: Boolean(pdfOpts.landscape),
              pageSize: pdfOpts.pageSize
            },
            (success, failureReason) => {
              resolve({
                ok: Boolean(success),
                error: success ? undefined : failureReason || 'ยกเลิกการพิมพ์หรือไม่สามารถเชื่อมต่อเครื่องพิมพ์ได้'
              });
            }
          );
        });
        return outcome;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        if (printWin && !printWin.isDestroyed()) printWin.close();
        try {
          if (tmpHtmlPath && fs.existsSync(tmpHtmlPath)) fs.unlinkSync(tmpHtmlPath);
        } catch {
          // ignore temp cleanup error
        }
      }
    });

    ipcMain.handle('minitax:save-document-pdf', async (_event, payload) => {
      try {
        const targetPath = resolveSafePortablePath(payload?.relativePath);
        if (!targetPath) {
          return { ok: false, error: 'เส้นทางไฟล์ PDF ไม่ปลอดภัยหรืออยู่นอกโฟลเดอร์โปรแกรม' };
        }

        const allowOverwrite = payload && payload.overwrite === true;
        if (!allowOverwrite && fs.existsSync(targetPath)) {
          const existingBytes = payload.returnPdfBytes ? fs.readFileSync(targetPath) : undefined;
          return {
            ok: true,
            savedPath: targetPath,
            preservedExisting: true,
            pdfBytesBase64: existingBytes ? existingBytes.toString('base64') : undefined
          };
        }

        const targetFolder = path.dirname(targetPath);
        if (!fs.existsSync(targetFolder)) {
          fs.mkdirSync(targetFolder, { recursive: true });
        }

        let returnedBase64;
        if (payload.htmlContent) {
          const pdfBuffer = await renderHtmlToPdfBuffer(payload.htmlContent, {
            printLayout: payload.printLayout
          });
          fs.writeFileSync(targetPath, pdfBuffer);
          if (payload.returnPdfBytes) {
            returnedBase64 = pdfBuffer.toString('base64');
          }
        } else if (payload.pdfBytesBase64) {
          const buf = Buffer.from(payload.pdfBytesBase64, 'base64');
          fs.writeFileSync(targetPath, buf);
          if (payload.returnPdfBytes) {
            returnedBase64 = buf.toString('base64');
          }
        } else {
          return { ok: false, error: 'ไม่มีข้อมูลเอกสารสำหรับบันทึกไฟล์ PDF' };
        }

        return { ok: true, savedPath: targetPath, preservedExisting: false, pdfBytesBase64: returnedBase64 };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    });

    ipcMain.handle('minitax:render-html-to-pdf', async (_event, payload) => {
      try {
        if (!payload || !payload.htmlContent) {
          return { ok: false, error: 'ไม่มีเนื้อหาเอกสารหรือรายงานสำหรับสร้างไฟล์ PDF' };
        }
        const pdfBuffer = await renderHtmlToPdfBuffer(payload.htmlContent, {
          printLayout: payload.printLayout,
          landscape: payload.landscape,
          pageSize: payload.pageSize
        });

        let savedPath;
        if (payload.saveAsDialog) {
          const defaultDir = path.join(dirs.root, 'Reports');
          if (!fs.existsSync(defaultDir)) fs.mkdirSync(defaultDir, { recursive: true });
          const defaultName = path.basename(String(payload.defaultFileName || 'MiniTax_Report.pdf'));
          const saveRes = await dialog.showSaveDialog({
            title: 'บันทึกไฟล์ PDF',
            defaultPath: path.join(defaultDir, defaultName),
            filters: [{ name: 'PDF Document', extensions: ['pdf'] }]
          });
          if (saveRes.canceled || !saveRes.filePath) {
            return { ok: false, canceled: true };
          }
          savedPath = saveRes.filePath;
          fs.writeFileSync(savedPath, pdfBuffer);
        } else if (payload.relativePath) {
          const safePath = resolveSafePortablePath(payload.relativePath);
          if (!safePath) {
            return { ok: false, error: 'เส้นทางไฟล์ปลายทางไม่ปลอดภัย' };
          }
          const parentDir = path.dirname(safePath);
          if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });
          fs.writeFileSync(safePath, pdfBuffer);
          savedPath = safePath;
        }

        return {
          ok: true,
          savedPath,
          pdfBytesBase64: payload.returnPdfBytes !== false ? pdfBuffer.toString('base64') : undefined
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    });

    ipcMain.handle('minitax:save-binary-file', async (_event, payload) => {
      try {
        if (!payload || !payload.bytesBase64 || !payload.defaultFileName) {
          return { ok: false, error: 'ไม่มีข้อมูลไฟล์สำหรับบันทึก' };
        }
        const buf = Buffer.from(payload.bytesBase64, 'base64');
        let targetPath;
        if (payload.saveAsDialog) {
          const defaultDir = path.join(dirs.root, 'Reports');
          if (!fs.existsSync(defaultDir)) fs.mkdirSync(defaultDir, { recursive: true });
          const saveRes = await dialog.showSaveDialog({
            title: 'เลือกตำแหน่งบันทึกไฟล์',
            defaultPath: path.join(defaultDir, path.basename(String(payload.defaultFileName))),
            filters: Array.isArray(payload.filters) && payload.filters.length > 0
              ? payload.filters
              : undefined
          });
          if (saveRes.canceled || !saveRes.filePath) {
            return { ok: false, canceled: true };
          }
          targetPath = saveRes.filePath;
        } else {
          const rel = payload.relativePath || path.join('Reports', path.basename(String(payload.defaultFileName)));
          targetPath = resolveSafePortablePath(rel);
          if (!targetPath) {
            return { ok: false, error: 'เส้นทางไฟล์ไม่ปลอดภัย' };
          }
        }
        const parentDir = path.dirname(targetPath);
        if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });
        fs.writeFileSync(targetPath, buf);
        return { ok: true, savedPath: targetPath };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    });

    ipcMain.handle('minitax:read-attachment-file', (_event, { relativePath }) => {
      try {
        const safePath = resolveSafePortablePath(relativePath);
        if (!safePath) {
          return { ok: false, exists: false, error: 'เส้นทางไฟล์แนบไม่ปลอดภัย' };
        }
        if (!fs.existsSync(safePath)) {
          return { ok: true, exists: false, fileName: path.basename(safePath) };
        }
        const bytes = fs.readFileSync(safePath);
        return {
          ok: true,
          exists: true,
          fileName: path.basename(safePath),
          sizeBytes: bytes.length,
          bytesBase64: bytes.toString('base64')
        };
      } catch (err) {
        return { ok: false, exists: false, error: err instanceof Error ? err.message : String(err) };
      }
    });

    ipcMain.handle('minitax:check-file-exists', (_event, { relativePath }) => {
      const safePath = resolveSafePortablePath(relativePath);
      if (!safePath) return { ok: false, exists: false };
      if (!fs.existsSync(safePath)) return { ok: true, exists: false, fullPath: safePath };
      const stat = fs.statSync(safePath);
      return { ok: true, exists: true, fullPath: safePath, sizeBytes: stat.size };
    });

    ipcMain.handle('minitax:open-path', async (_event, { targetPath }) => {
      try {
        if (!targetPath || !fs.existsSync(String(targetPath))) {
          return { ok: false, error: 'ไม่พบไฟล์ปลายทาง' };
        }
        const errMsg = await shell.openPath(String(targetPath));
        return errMsg ? { ok: false, error: errMsg } : { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    });

    ipcMain.handle('minitax:show-item-in-folder', (_event, { targetPath }) => {
      try {
        if (!targetPath || !fs.existsSync(String(targetPath))) {
          return { ok: false, error: 'ไม่พบไฟล์หรือโฟลเดอร์ปลายทาง' };
        }
        shell.showItemInFolder(String(targetPath));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    });

    ipcMain.handle('minitax:run-backup-now', async () => {
      const backupFilePath = await createSqliteBackupFile(db, dirs, 'MiniTax_Backup');
      return { ok: true, backupFilePath };
    });

    ipcMain.handle('minitax:verify-update-package', (_event, { filePath, signatureBase64 }) => {
      return verifyOfflineUpdatePackage(filePath, signatureBase64);
    });

    ipcMain.handle('minitax:get-health-report', () => {
      return maintenance.evaluateDesktopHealth(dirs.root, db);
    });

    ipcMain.handle('minitax:get-rollback-candidates', () => {
      return maintenance.listRecoverySnapshots(dirs.root, currentSchemaVersion);
    });

    ipcMain.handle('minitax:check-github-release', async (_event, repoSlug) => {
      return fetchGithubLatestReleaseJson(repoSlug);
    });

    ipcMain.handle('minitax:restart-app', () => {
      try {
        maintenance.appendMaintenanceLog(dirs.root, 'INFO', 'RESTART', 'ผู้ใช้สั่งรีสตาร์ทเฉพาะโปรแกรม MiniTax');
        if (dbInstance && typeof dbInstance.close === 'function') {
          dbInstance.close();
          dbInstance = null;
        }
      } catch {
        // Ignore close error during restart
      }
      app.relaunch();
      app.exit(0);
      return { ok: true };
    });

    mainWindowRef = createMainWindow();
    startupProfiler.record('BrowserWindow Creation');
    mainWindowRef.webContents.once('did-finish-load', () => {
      startupProfiler.record('Renderer Loading');
    });
  });

  app.on('window-all-closed', () => {
    try {
      if (dbInstance && typeof dbInstance.close === 'function') {
        dbInstance.close();
        dbInstance = null;
      }
    } catch {
      // ignore
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

module.exports = {
  STARTUP_MILESTONE_NAMES,
  parseCliFlag,
  writeSmokeTestResultAtomically,
  getDistributionMode,
  createStartupProfiler,
  isTempOrAsarPath,
  resolvePortableRoot,
  ensurePortableDirectories,
  initSqliteDatabase,
  loadStartupSnapshotFromDb,
  loadInitialStateFromDb,
  runBackgroundStartupMaintenance,
  readSettingsFromDb,
  saveSettingsToDb,
  readCustomersFromDb,
  saveCustomerToDb,
  deleteCustomerFromDb,
  mergeCustomersInDb,
  readMasterSuggestionsFromDb,
  readAppFlagsFromDb,
  saveMasterSuggestionToDb,
  renameMasterSuggestionInDb,
  deleteMasterSuggestionFromDb,
  mergeMasterSuggestionsInDb,
  learnMasterDataFromIssuedDocument,
  readDocumentsFromDb,
  readSingleDocumentFromDb,
  readAuditLogsFromDb,
  saveDraftDocumentToDb,
  deleteDraftDocumentFromDb,
  issueDocumentTransactional,
  cancelDocumentTransactional,
  softDeleteDocumentTransactional,
  restoreDocumentTransactional,
  bulkCancelDocumentsTransactional,
  bulkSoftDeleteDocumentsTransactional,
  bulkRestoreDocumentsTransactional,
  recordDocumentAuditEventInDb,
  readPurchaseVatFromDb,
  savePurchaseVatToDb,
  runIntegrityCheckOnDb,
  reconcileSequencesOnDb,
  restoreFullJsonStateToDb,
  clearAllDataInDb,
  applyBackupRetentionPolicy,
  verifyOfflineUpdatePackage,
  resolvePrintPdfOptions
};
