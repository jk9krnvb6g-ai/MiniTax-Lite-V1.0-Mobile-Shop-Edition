/**
 * MiniTax Lite V2.0 — SAM-DEV V1.3 Shared Maintenance, Migration, Update, Backup & Health Engine
 *
 * Used by:
 * - electron/main.cjs (GUI / IPC + startup migration + health check + restart)
 * - electron/updater.cjs (Standalone MiniTaxUpdater CLI / offline update + rollback)
 *
 * Security & Integrity Guarantees:
 * - Real SHA-256 + Ed25519 signature verification (never bypassed or simulated).
 * - If trusted Ed25519 public key is not provisioned, real update installation is disabled.
 * - Protected portable folders (Data, Documents, Attachments, Backup, Reports, Assets, Tools, config.json)
 *   are NEVER overwritten or deleted by updates or rollbacks.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MINITAX_APP_ID = 'com.minitax.lite.mobileshop';
const MINITAX_APP_VERSION = '2.0.0';
const MINITAX_SCHEMA_VERSION = 4;

const INITIAL_BRAND_SEEDS = [
  'Apple',
  'Samsung',
  'Huawei',
  'realme',
  'OPPO',
  'vivo',
  'Xiaomi',
  'Redmi',
  'POCO',
  'HONOR',
  'Infinix',
  'TECNO',
  'Sony',
  'Sharp',
  'Nokia',
  'Motorola',
  'ASUS',
  'OnePlus',
  'Google',
  'Nothing'
];

const INITIAL_RAM_SEEDS = [
  '2GB',
  '3GB',
  '4GB',
  '6GB',
  '8GB',
  '12GB',
  '16GB',
  '24GB',
  '32GB'
];

const INITIAL_STORAGE_SEEDS = [
  '32GB',
  '64GB',
  '128GB',
  '256GB',
  '512GB',
  '1TB',
  '2TB'
];

const MASTER_SEED_FLAGS = {
  BRANDS: 'seeded_brands_v1',
  RAM: 'seeded_ram_v1',
  STORAGE: 'seeded_storage_v1'
};

function normalizeSuggestionText(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function cleanSuggestionText(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function ensureMasterDataTablesAndSeed(db, nowIso) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS master_suggestions (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN ('PRODUCT_NAME', 'BRAND', 'MODEL', 'RAM', 'STORAGE', 'COLOR', 'WARRANTY')),
      value TEXT NOT NULL,
      normalized_value TEXT NOT NULL,
      parent_brand TEXT NOT NULL DEFAULT '',
      normalized_parent_brand TEXT NOT NULL DEFAULT '',
      default_category TEXT,
      default_unit_price_satang INTEGER,
      usage_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT,
      is_seed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(category, normalized_parent_brand, normalized_value)
    );
    CREATE TABLE IF NOT EXISTS app_flags (
      flag_key TEXT PRIMARY KEY,
      flag_value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_master_suggestions_cat_norm ON master_suggestions(category, normalized_parent_brand, normalized_value);
    CREATE INDEX IF NOT EXISTS idx_master_suggestions_usage ON master_suggestions(category, usage_count DESC, last_used_at DESC);
  `);

  const ts = nowIso || new Date().toISOString();
  const hasFlagStmt = db.prepare('SELECT flag_value FROM app_flags WHERE flag_key = ?');
  const setFlagStmt = db.prepare(
    'INSERT OR REPLACE INTO app_flags (flag_key, flag_value, updated_at) VALUES (?, ?, ?)'
  );
  const insertSeedStmt = db.prepare(
    `INSERT OR IGNORE INTO master_suggestions (
      id, category, value, normalized_value, parent_brand, normalized_parent_brand,
      default_category, default_unit_price_satang, usage_count, last_used_at, is_seed, created_at, updated_at
    ) VALUES (?, ?, ?, ?, '', '', NULL, NULL, 0, NULL, 1, ?, ?)`
  );

  const seedGroupIfNeeded = (flagKey, category, items) => {
    const existingFlag = hasFlagStmt.get(flagKey);
    if (existingFlag && existingFlag.flag_value === '1') {
      return; // Never re-seed after initial seeding (deleted seeds stay permanently deleted!)
    }
    items.forEach((rawValue, index) => {
      const value = cleanSuggestionText(rawValue);
      const norm = normalizeSuggestionText(value);
      if (!norm) return;
      const id = `seed-${category.toLowerCase()}-${norm.replace(/[^a-z0-9]+/g, '-')}-${index}`;
      insertSeedStmt.run(id, category, value, norm, ts, ts);
    });
    setFlagStmt.run(flagKey, '1', ts);
  };

  seedGroupIfNeeded(MASTER_SEED_FLAGS.BRANDS, 'BRAND', INITIAL_BRAND_SEEDS);
  seedGroupIfNeeded(MASTER_SEED_FLAGS.RAM, 'RAM', INITIAL_RAM_SEEDS);
  seedGroupIfNeeded(MASTER_SEED_FLAGS.STORAGE, 'STORAGE', INITIAL_STORAGE_SEEDS);
}

function ensureSoftDeleteAndAuditColumns(db) {
  const docsTableExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='documents'")
    .get();
  if (docsTableExists) {
    const docCols = new Set(db.prepare('PRAGMA table_info(documents)').all().map((c) => c.name));
    if (!docCols.has('cancelled_by')) {
      db.exec('ALTER TABLE documents ADD COLUMN cancelled_by TEXT;');
    }
    if (!docCols.has('is_deleted')) {
      db.exec('ALTER TABLE documents ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0;');
    }
    if (!docCols.has('deleted_at')) {
      db.exec('ALTER TABLE documents ADD COLUMN deleted_at TEXT;');
    }
    if (!docCols.has('deleted_by')) {
      db.exec('ALTER TABLE documents ADD COLUMN deleted_by TEXT;');
    }
    if (!docCols.has('deleted_reason')) {
      db.exec('ALTER TABLE documents ADD COLUMN deleted_reason TEXT;');
    }
    db.exec('CREATE INDEX IF NOT EXISTS idx_documents_is_deleted ON documents(is_deleted);');
    db.exec('CREATE INDEX IF NOT EXISTS idx_documents_status_deleted ON documents(status, is_deleted);');
  }

  const auditTableExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='audit_logs'")
    .get();
  if (auditTableExists) {
    const auditCols = new Set(db.prepare('PRAGMA table_info(audit_logs)').all().map((c) => c.name));
    const additions = [
      ['document_id', 'TEXT'],
      ['document_number', 'TEXT'],
      ['reason', 'TEXT'],
      ['previous_values_json', 'TEXT'],
      ['new_values_json', 'TEXT'],
      ['related_document_id', 'TEXT'],
      ['application_version', 'TEXT']
    ];
    for (const [colName, colType] of additions) {
      if (!auditCols.has(colName)) {
        db.exec(`ALTER TABLE audit_logs ADD COLUMN ${colName} ${colType};`);
      }
    }
    db.exec('CREATE INDEX IF NOT EXISTS idx_audit_logs_document_id ON audit_logs(document_id, timestamp DESC);');
  }
}

/**
 * Trusted Ed25519 Public Key PEM for production release verification.
 * Empty by default until the maintainer provisions an offline release signing keypair.
 * Can only be explicitly overridden via trusted env/test parameter in controlled test suites.
 */
const EMBEDDED_TRUSTED_PUBLIC_KEY_PEM = '';

const PROTECTED_PORTABLE_TOP_DIRS = new Set([
  'data',
  'documents',
  'attachments',
  'backup',
  'reports',
  'assets',
  'tools',
  'config.json'
]);

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function getPortablePaths(portableRootDir) {
  return {
    root: portableRootDir,
    data: path.join(portableRootDir, 'Data'),
    dbFile: path.join(portableRootDir, 'Data', 'minitax.db'),
    documents: path.join(portableRootDir, 'Documents'),
    attachments: path.join(portableRootDir, 'Attachments'),
    backup: path.join(portableRootDir, 'Backup'),
    reports: path.join(portableRootDir, 'Reports'),
    assets: path.join(portableRootDir, 'Assets'),
    system: path.join(portableRootDir, 'System'),
    recovery: path.join(portableRootDir, 'System', 'Recovery'),
    logs: path.join(portableRootDir, 'System', 'Logs'),
    tools: path.join(portableRootDir, 'Tools'),
    configFile: path.join(portableRootDir, 'config.json'),
    lockFile: path.join(portableRootDir, 'System', 'maintenance.lock')
  };
}

function stripUtf8Bom(text) {
  if (typeof text !== 'string') return '';
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function readJsonFileSafe(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(stripUtf8Bom(raw));
}

function writeJsonNoBomSync(filePath, data) {
  const jsonText = typeof data === 'string' ? stripUtf8Bom(data) : JSON.stringify(data, null, 2);
  fs.writeFileSync(filePath, jsonText, 'utf8');
}

function readPortableConfig(portableRootDir) {
  const dirs = getPortablePaths(portableRootDir);
  if (!fs.existsSync(dirs.configFile)) return null;
  return readJsonFileSafe(dirs.configFile);
}

function ensurePortableLayout(portableRootDir) {
  const dirs = getPortablePaths(portableRootDir);
  [
    dirs.root,
    dirs.data,
    dirs.documents,
    dirs.attachments,
    dirs.backup,
    dirs.reports,
    dirs.assets,
    dirs.system,
    dirs.recovery,
    dirs.logs,
    dirs.tools
  ].forEach((d) => {
    if (!fs.existsSync(d)) {
      fs.mkdirSync(d, { recursive: true });
    }
  });

  if (!fs.existsSync(dirs.configFile)) {
    const initialConfig = {
      appName: 'MiniTax Lite',
      version: MINITAX_APP_VERSION,
      schemaVersion: MINITAX_SCHEMA_VERSION,
      edition: 'Simple Mobile Shop Edition - SAM-DEV V1.3 Desktop',
      databasePath: 'Data/minitax.db',
      backupPath: 'Backup',
      documentsPath: 'Documents',
      attachmentsPath: 'Attachments',
      reportsPath: 'Reports',
      assetsPath: 'Assets',
      systemPath: 'System',
      toolsPath: 'Tools',
      defaultPrintLayout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
      trustedUpdateRepo: 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition',
      autoBackupOnStart: true,
      autoBackupOnClose: true,
      retentionPolicy: {
        daily: 14,
        weekly: 8,
        monthly: 12,
        yearly: 5
      }
    };
    writeJsonNoBomSync(dirs.configFile, initialConfig);
  }

  return dirs;
}

function appendMaintenanceLog(portableRootDir, level, action, message) {
  try {
    const dirs = ensurePortableLayout(portableRootDir);
    const stamp = new Date().toISOString().slice(0, 10);
    const logPath = path.join(dirs.logs, `maintenance_${stamp}.log`);
    const line = `[${new Date().toISOString()}] [${level}] [${action}] ${message}\n`;
    fs.appendFileSync(logPath, line, 'utf8');
  } catch {
    // Non-fatal logging fallback
  }
}

function acquireMaintenanceLock(portableRootDir, operationName) {
  const dirs = ensurePortableLayout(portableRootDir);
  if (fs.existsSync(dirs.lockFile)) {
    try {
      const content = readJsonFileSafe(dirs.lockFile);
      const ageMs = Date.now() - new Date(content.createdAt || 0).getTime();
      if (ageMs < 15 * 60 * 1000) {
        return {
          acquired: false,
          reason: `มีงานบำรุงรักษากำลังทำงานอยู่ (${content.operation || 'unknown'})`
        };
      }
    } catch {
      // Stale or corrupt lockfile older or unreadable -> allow overwrite
    }
  }
  fs.writeFileSync(
    dirs.lockFile,
    JSON.stringify(
      {
        operation: operationName,
        pid: process.pid,
        createdAt: new Date().toISOString()
      },
      null,
      2
    ),
    'utf8'
  );
  return { acquired: true, lockFile: dirs.lockFile };
}

function releaseMaintenanceLock(portableRootDir) {
  const dirs = getPortablePaths(portableRootDir);
  try {
    if (fs.existsSync(dirs.lockFile)) {
      fs.unlinkSync(dirs.lockFile);
    }
  } catch {
    // Ignore cleanup errors
  }
}

function isProtectedUserPath(relativeEntryPath) {
  const normalized = String(relativeEntryPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return true;
  }
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((s) => s === '..' || s === '.')) {
    return true;
  }
  const topLower = (segments[0] || '').toLowerCase();
  if (PROTECTED_PORTABLE_TOP_DIRS.has(topLower)) {
    return true;
  }
  const normLower = normalized.toLowerCase();
  if (normLower.startsWith('system/recovery/') || normLower.startsWith('system/logs/')) {
    return true;
  }
  return false;
}

function isSafeUpdateArchivePath(rawPath) {
  const normalized = String(rawPath || '').replace(/\\/g, '/').trim();
  if (!normalized) {
    return { safe: false, reason: 'พบเส้นทางไฟล์ว่างเปล่าในแพ็กเกจ' };
  }
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return { safe: false, reason: `เส้นทางไฟล์ไม่ปลอดภัย (Absolute Path): ${rawPath}` };
  }
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((s) => s === '..' || s === '.')) {
    return { safe: false, reason: `ตรวจพบ Path Traversal ที่ไม่ได้รับอนุญาต: ${rawPath}` };
  }
  const topLower = (segments[0] || '').toLowerCase();
  if (PROTECTED_PORTABLE_TOP_DIRS.has(topLower)) {
    return {
      safe: false,
      reason: `แพ็กเกจพยายามเขียนทับโฟลเดอร์ข้อมูลร้านค้าที่ได้รับการปกป้อง (${rawPath})`
    };
  }
  const normLower = normalized.toLowerCase();
  if (normLower.startsWith('system/recovery/') || normLower.startsWith('system/logs/')) {
    return {
      safe: false,
      reason: `ไม่อนุญาตให้แก้ไขโฟลเดอร์ระบบ (${rawPath})`
    };
  }
  const isUnpackedRuntimeRootFile =
    segments.length === 1 &&
    (/\.(dll|pak|bin|dat|json)$/i.test(normLower) ||
      normLower === 'minitax.exe' ||
      normLower === 'version' ||
      normLower.startsWith('license'));

  const allowedTop =
    topLower === 'application' ||
    topLower === 'updater' ||
    topLower === 'resources' ||
    topLower === 'locales' ||
    topLower === 'swiftshader' ||
    isUnpackedRuntimeRootFile ||
    normLower === 'system/minitaxupdater.exe' ||
    normLower === 'system/updater.cjs' ||
    normLower === 'system/maintenanceengine.cjs' ||
    normLower === 'system/schema.sql' ||
    normLower === 'update-manifest.json' ||
    normLower === 'manifest.sig' ||
    normLower === 'release-notes-th.txt';

  if (!allowedTop) {
    return {
      safe: false,
      reason: `พบไฟล์นอกเหนือรายการที่ได้รับอนุญาตในแพ็กเกจอัปเดต: ${rawPath}`
    };
  }
  return { safe: true };
}

function isProductionSigningConfigured(publicKeyPem) {
  const key = String(publicKeyPem ?? EMBEDDED_TRUSTED_PUBLIC_KEY_PEM).trim();
  return key.includes('BEGIN PUBLIC KEY') && key.length >= 60;
}

function verifyManifestSignature({
  manifestBytes,
  signatureBase64,
  publicKeyPem = EMBEDDED_TRUSTED_PUBLIC_KEY_PEM
}) {
  if (!isProductionSigningConfigured(publicKeyPem)) {
    return {
      valid: false,
      signingConfigured: false,
      reason:
        'ระบบปิดการติดตั้งอัปเดตจริงไว้ชั่วคราว เนื่องจากยังไม่ได้ตั้งค่า Trusted Ed25519 Public Key ของผู้พัฒนา'
    };
  }
  if (!signatureBase64 || !String(signatureBase64).trim()) {
    return {
      valid: false,
      signingConfigured: true,
      reason: 'ไม่พบไฟล์ลายเซ็นดิจิทัล (manifest.sig)'
    };
  }
  try {
    const ok = crypto.verify(
      null,
      manifestBytes,
      publicKeyPem,
      Buffer.from(String(signatureBase64).trim(), 'base64')
    );
    return ok
      ? { valid: true, signingConfigured: true }
      : {
          valid: false,
          signingConfigured: true,
          reason: 'ลายเซ็นดิจิทัล Ed25519 ไม่ถูกต้อง'
        };
  } catch (err) {
    return {
      valid: false,
      signingConfigured: true,
      reason: `ตรวจสอบลายเซ็น Ed25519 ล้มเหลว: ${err.message}`
    };
  }
}

function verifyPackageSha256(fileBuffer, expectedSha256) {
  const actualSha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
  if (expectedSha256 && actualSha256.toLowerCase() !== String(expectedSha256).toLowerCase()) {
    return {
      valid: false,
      sha256: actualSha256,
      reason: 'ค่าตรวจสอบ SHA-256 ไม่ตรงกัน'
    };
  }
  return { valid: true, sha256: actualSha256 };
}

function getAvailableDiskSpaceBytes(targetDir) {
  try {
    if (typeof fs.statfsSync === 'function') {
      const stat = fs.statfsSync(targetDir);
      return Number(stat.bavail) * Number(stat.bsize);
    }
  } catch {
    // Fallback
  }
  return null;
}

function migrateDatabaseIfNeeded(db, portableRootDir) {
  if (!db) return { migrated: false, schemaVersion: MINITAX_SCHEMA_VERSION };

  const metaExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='app_metadata'")
    .get();
  if (!metaExists) {
    return { migrated: false, schemaVersion: 0 };
  }

  let meta = db.prepare('SELECT * FROM app_metadata LIMIT 1').get();
  const nowIso = new Date().toISOString();

  if (!meta) {
    const dbUuid = `db-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
    db.prepare(
      `INSERT INTO app_metadata (database_uuid, schema_version, application_version, creation_date, migration_metadata)
       VALUES (?, ?, ?, ?, ?)`
    ).run(dbUuid, MINITAX_SCHEMA_VERSION, MINITAX_APP_VERSION, nowIso, JSON.stringify({ initial: true }));
    meta = { schema_version: MINITAX_SCHEMA_VERSION };
  }

  const currentVersion = Number(meta.schema_version || 1);
  let migrated = false;

  if (currentVersion < MINITAX_SCHEMA_VERSION) {
    // Mandatory backup before any schema migration (Section 04 / Section 13)
    if (portableRootDir) {
      const dirs = ensurePortableLayout(portableRootDir);
      if (fs.existsSync(dirs.dbFile)) {
        const now = new Date();
        const beYear = now.getFullYear() + 543;
        const stamp = `${beYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
          now.getDate()
        ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
          now.getMinutes()
        ).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
        const preMigPath = path.join(dirs.backup, `MiniTax_Backup_PreMigration_v${currentVersion}_to_v${MINITAX_SCHEMA_VERSION}_${stamp}.db`);
        try {
          fs.copyFileSync(dirs.dbFile, preMigPath);
          appendMaintenanceLog(
            portableRootDir,
            'INFO',
            'PRE_MIGRATION_BACKUP',
            `สำรองฐานข้อมูลก่อน Migration สำเร็จ: ${path.basename(preMigPath)}`
          );
        } catch (bkErr) {
          throw new Error(`ไม่สามารถสร้างไฟล์สำรองก่อนอัปเกรดฐานข้อมูลได้: ${bkErr.message}`);
        }
      }
    }

    const migrateTx = db.transaction(() => {
      // v1 -> v2: contract_number & performance indexes
      if (currentVersion < 2) {
        const docsTableExists = db
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='documents'")
          .get();
        if (docsTableExists) {
          const columns = db.prepare('PRAGMA table_info(documents)').all();
          if (!columns.some((c) => c.name === 'contract_number')) {
            db.exec('ALTER TABLE documents ADD COLUMN contract_number TEXT;');
          }
          db.exec('CREATE INDEX IF NOT EXISTS idx_documents_contract_number ON documents(contract_number);');
          db.exec('CREATE INDEX IF NOT EXISTS idx_documents_issue_created ON documents(issue_date DESC, created_at DESC);');
        }
        const itemsTableExists = db
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='document_items'")
          .get();
        if (itemsTableExists) {
          db.exec('CREATE INDEX IF NOT EXISTS idx_document_items_doc_line ON document_items(document_id, line_number ASC);');
        }
        db.prepare(
          `INSERT OR IGNORE INTO schema_migrations (migration_id, source_schema_version, target_schema_version, executed_at, migration_result)
           VALUES (?, ?, ?, ?, ?)`
        ).run(`mig-1-to-2-${Date.now()}`, currentVersion, 2, nowIso, 'SUCCESS');
      }

      // v2 -> v3: master_suggestions, app_flags, defensive ram column check on device_identifiers, one-time seed
      const devTableExists = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='device_identifiers'")
        .get();
      if (devTableExists) {
        const devCols = db.prepare('PRAGMA table_info(device_identifiers)').all();
        if (!devCols.some((c) => c.name === 'ram')) {
          db.exec('ALTER TABLE device_identifiers ADD COLUMN ram TEXT;');
        }
      }

      ensureMasterDataTablesAndSeed(db, nowIso);

      // v3 -> v4: soft delete fields on documents + structured audit history columns on audit_logs
      ensureSoftDeleteAndAuditColumns(db);

      db.prepare(
        `UPDATE app_metadata SET schema_version = ?, application_version = ?, migration_metadata = ?`
      ).run(
        MINITAX_SCHEMA_VERSION,
        MINITAX_APP_VERSION,
        JSON.stringify({
          lastMigration: `v${currentVersion}_to_v${MINITAX_SCHEMA_VERSION}_soft_delete_and_audit`,
          at: nowIso
        })
      );
      db.prepare(
        `INSERT OR IGNORE INTO schema_migrations (migration_id, source_schema_version, target_schema_version, executed_at, migration_result)
         VALUES (?, ?, ?, ?, ?)`
      ).run(`mig-${currentVersion}-to-4-${Date.now()}`, currentVersion, MINITAX_SCHEMA_VERSION, nowIso, 'SUCCESS');
    });

    migrateTx();
    migrated = true;
    if (portableRootDir) {
      appendMaintenanceLog(
        portableRootDir,
        'INFO',
        'MIGRATE_DB',
        `อัปเกรดโครงสร้างฐานข้อมูล v${currentVersion} -> v${MINITAX_SCHEMA_VERSION} (Document Editing, Soft Delete & Audit History) สำเร็จโดยรักษาข้อมูลเดิมครบถ้วน`
      );
    }
    return { migrated: true, fromVersion: currentVersion, schemaVersion: MINITAX_SCHEMA_VERSION };
  }

  // Defensive idempotent ensure for indexes and tables even when already at v4
  try {
    const docsTableExists = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='documents'")
      .get();
    if (docsTableExists) {
      const columns = db.prepare('PRAGMA table_info(documents)').all();
      if (!columns.some((c) => c.name === 'contract_number')) {
        db.exec('ALTER TABLE documents ADD COLUMN contract_number TEXT;');
      }
      db.exec('CREATE INDEX IF NOT EXISTS idx_documents_contract_number ON documents(contract_number);');
    }
    const devTableExists = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='device_identifiers'")
      .get();
    if (devTableExists) {
      const devCols = db.prepare('PRAGMA table_info(device_identifiers)').all();
      if (!devCols.some((c) => c.name === 'ram')) {
        db.exec('ALTER TABLE device_identifiers ADD COLUMN ram TEXT;');
      }
    }
    ensureMasterDataTablesAndSeed(db, nowIso);
    ensureSoftDeleteAndAuditColumns(db);
  } catch {
    // Ignore if schema not created yet
  }

  return { migrated, schemaVersion: currentVersion };
}

function createPreUpdateBackup(portableRootDir, db) {
  const dirs = ensurePortableLayout(portableRootDir);
  const now = new Date();
  const beYear = now.getFullYear() + 543;
  const stamp = `${beYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  const backupDbPath = path.join(dirs.backup, `MiniTax_Backup_PreUpdate_${stamp}.db`);

  if (db && typeof db.backup === 'function') {
    return Promise.resolve(db.backup(backupDbPath)).then(() => backupDbPath);
  }
  if (fs.existsSync(dirs.dbFile)) {
    fs.copyFileSync(dirs.dbFile, backupDbPath);
  }
  return Promise.resolve(backupDbPath);
}

function checkRollbackCompatibility({
  previousVersion,
  previousSchemaVersion,
  currentSchemaVersion,
  hasTransactionsAfterUpdate = false
}) {
  if (Number(previousSchemaVersion) < Number(currentSchemaVersion)) {
    return {
      compatible: false,
      allowAutoDbRestore: false,
      messageTh: `ไม่สามารถย้อนกลับไปยัง V${previousVersion} ได้โดยตรง เนื่องจากฐานข้อมูลถูกอัปเกรดเป็น Schema v${currentSchemaVersion} แล้ว (เวอร์ชันเก่ารองรับสูงสุด v${previousSchemaVersion})`
    };
  }
  if (hasTransactionsAfterUpdate) {
    return {
      compatible: true,
      allowAutoDbRestore: false,
      messageTh: `สามารถย้อนกลับเฉพาะไฟล์โปรแกรมไปยัง V${previousVersion} ได้ (Schema v${currentSchemaVersion}) แต่ห้ามกู้คืนฐานข้อมูลเก่าโดยอัตโนมัติเนื่องจากมีรายการเอกสารใหม่หลังอัปเดต`
    };
  }
  return {
    compatible: true,
    allowAutoDbRestore: false,
    messageTh: `สามารถย้อนกลับไปยัง V${previousVersion} ได้อย่างปลอดภัย (Schema v${currentSchemaVersion}) โดยรักษาฐานข้อมูลล่าสุดและไฟล์สำรองทุกชุด`
  };
}

/**
 * Validate every entry inside an Update ZIP to guarantee it can NEVER overwrite
 * user data (Data/, Documents/, Attachments/, Backup/, Reports/, Assets/, Tools/, config.json)
 * or inject an empty/default minitax.db.
 */
function validateUpdatePackageContents(entryPaths) {
  const paths = Array.isArray(entryPaths) ? entryPaths : [];
  const errors = [];
  if (paths.length === 0) {
    return { valid: false, errors: ['ไฟล์แพ็กเกจอัปเดตว่างเปล่า'] };
  }
  for (const raw of paths) {
    const normalized = String(raw || '').replace(/\\/g, '/').trim();
    if (!normalized || normalized.endsWith('/')) continue;
    const baseName = normalized.split('/').pop().toLowerCase();
    if (baseName === 'minitax.db' || baseName === 'minitax.db-wal' || baseName === 'minitax.db-shm') {
      errors.push(`ไม่อนุญาตให้มีไฟล์ฐานข้อมูลในแพ็กเกจอัปเดต: ${raw}`);
      continue;
    }
    const safety = isSafeUpdateArchivePath(normalized);
    if (!safety.safe) {
      errors.push(safety.reason);
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Verify that an existing portable installation has valid root identity, config,
 * SQLite database, UUID, and integrity BEFORE any update or migration begins.
 */
function verifyExistingInstallationIdentity(portableRootDir, db) {
  const dirs = getPortablePaths(portableRootDir);
  const errors = [];
  const config = readPortableConfig(portableRootDir);

  if (!fs.existsSync(dirs.data)) {
    errors.push(`ไม่พบโฟลเดอร์ฐานข้อมูล Data/ (${dirs.data})`);
  }
  if (!fs.existsSync(dirs.dbFile) && !db) {
    errors.push(`ไม่พบไฟล์ฐานข้อมูลเดิม Data/minitax.db (${dirs.dbFile})`);
  }
  if (!config || !config.version) {
    errors.push('ไม่พบหรืออ่านไฟล์ config.json ของการติดตั้งเดิมไม่ได้');
  }

  let databaseUuid = null;
  let schemaVersion = 0;
  let applicationVersion = null;
  let integrityOk = false;

  if (db) {
    try {
      const checkRow = db.prepare('PRAGMA integrity_check').get();
      const checkVal = checkRow ? Object.values(checkRow)[0] : '';
      integrityOk = String(checkVal).toLowerCase() === 'ok';
      if (!integrityOk) {
        errors.push(`ฐานข้อมูล SQLite ไม่ผ่านการตรวจสอบความสมบูรณ์: ${checkVal}`);
      }
      const meta = db
        .prepare('SELECT database_uuid, schema_version, application_version FROM app_metadata LIMIT 1')
        .get();
      if (!meta || !meta.database_uuid) {
        errors.push('ไม่พบ Database UUID ในตาราง app_metadata');
      } else {
        databaseUuid = String(meta.database_uuid);
        schemaVersion = Number(meta.schema_version || 0);
        applicationVersion = String(meta.application_version || '');
      }
    } catch (err) {
      errors.push(`ไม่สามารถตรวจสอบข้อมูลประจำตัวฐานข้อมูลได้: ${err.message}`);
    }
  }

  return {
    ok: errors.length === 0,
    portableRoot: path.resolve(portableRootDir),
    dbFile: dirs.dbFile,
    configVersion: config ? String(config.version) : null,
    databaseUuid,
    schemaVersion,
    applicationVersion,
    integrityOk,
    errors
  };
}

/**
 * Capture a non-destructive production fingerprint BEFORE or AFTER an upgrade.
 * Uses the exact same sales/VAT recognition rules as src/utils/finance.ts.
 */
function captureDatabaseUpgradeSnapshot(db, portableRootDir) {
  const dirs = portableRootDir ? getPortablePaths(portableRootDir) : null;
  const meta = db
    .prepare('SELECT database_uuid, schema_version, application_version FROM app_metadata LIMIT 1')
    .get();
  const checkRow = db.prepare('PRAGMA integrity_check').get();
  const integrityOk = String(checkRow ? Object.values(checkRow)[0] : '').toLowerCase() === 'ok';

  const hasTable = (name) =>
    Boolean(
      db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name)
    );

  const customerCount = hasTable('customers')
    ? Number(db.prepare('SELECT COUNT(*) AS cnt FROM customers').get().cnt || 0)
    : 0;
  const documentItemsCount = hasTable('document_items')
    ? Number(db.prepare('SELECT COUNT(*) AS cnt FROM document_items').get().cnt || 0)
    : 0;
  const auditLogsCount = hasTable('audit_logs')
    ? Number(db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get().cnt || 0)
    : 0;
  const masterSuggestionsCount = hasTable('master_suggestions')
    ? Number(db.prepare('SELECT COUNT(*) AS cnt FROM master_suggestions').get().cnt || 0)
    : 0;

  const docCols = hasTable('documents')
    ? new Set(db.prepare('PRAGMA table_info(documents)').all().map((c) => c.name))
    : new Set();
  const hasIsDeleted = docCols.has('is_deleted');

  const documentCounts = {
    total: 0,
    issued: 0,
    cancelled: 0,
    replaced: 0,
    draft: 0,
    hiddenDeleted: 0
  };
  let grossSalesSatang = 0;
  let outputVatSatang = 0;
  let pdfTotalReferenced = 0;
  let pdfPresentCount = 0;
  let pdfMissingCount = 0;

  if (hasTable('documents')) {
    const selectCols = [
      'document_type',
      'status',
      'counts_as_primary_sale',
      'recognizes_output_vat',
      'vat_amount_satang',
      'grand_total_satang',
      'archived_pdf_path',
      hasIsDeleted ? 'is_deleted' : '0 AS is_deleted'
    ].join(', ');
    const rows = db.prepare(`SELECT ${selectCols} FROM documents`).all();
    for (const r of rows) {
      documentCounts.total += 1;
      if (Number(r.is_deleted || 0) === 1) documentCounts.hiddenDeleted += 1;
      if (r.status === 'DRAFT') {
        documentCounts.draft += 1;
        continue;
      }
      if (r.status === 'CANCELLED') {
        documentCounts.cancelled += 1;
        continue;
      }
      if (r.status === 'REPLACED') {
        documentCounts.replaced += 1;
        continue;
      }
      if (r.status === 'ISSUED') {
        documentCounts.issued += 1;
        if (r.document_type === 'CN') {
          grossSalesSatang -= Number(r.grand_total_satang || 0);
          if (Number(r.recognizes_output_vat || 0) === 1) {
            outputVatSatang -= Number(r.vat_amount_satang || 0);
          }
        } else if (r.document_type === 'DN') {
          grossSalesSatang += Number(r.grand_total_satang || 0);
          if (Number(r.recognizes_output_vat || 0) === 1) {
            outputVatSatang += Number(r.vat_amount_satang || 0);
          }
        } else {
          if (Number(r.counts_as_primary_sale || 0) === 1) {
            grossSalesSatang += Number(r.grand_total_satang || 0);
          }
          if (Number(r.recognizes_output_vat || 0) === 1) {
            outputVatSatang += Number(r.vat_amount_satang || 0);
          }
        }
      }

      if (r.archived_pdf_path && dirs) {
        pdfTotalReferenced += 1;
        const fullPdf = path.join(dirs.root, r.archived_pdf_path);
        if (fs.existsSync(fullPdf)) pdfPresentCount += 1;
        else pdfMissingCount += 1;
      }
    }
  }

  const documentSequences = {};
  if (hasTable('document_sequences')) {
    const seqRows = db
      .prepare('SELECT document_type, period_key, current_sequence FROM document_sequences')
      .all();
    for (const s of seqRows) {
      documentSequences[`${s.document_type}:${s.period_key}`] = Number(s.current_sequence || 0);
    }
  }

  let settingsSnapshot = {
    shopName: '',
    taxId: '',
    firstTimeSetupCompleted: false,
    printLayout: ''
  };
  if (hasTable('settings')) {
    const row = db
      .prepare(
        'SELECT shop_json, vat_json, numbering_json, printing_json, preferences_json FROM settings WHERE id = 1 LIMIT 1'
      )
      .get();
    if (row) {
      const safeParse = (raw) => {
        try {
          return raw ? JSON.parse(stripUtf8Bom(raw)) : {};
        } catch {
          return {};
        }
      };
      const merged = {
        ...safeParse(row.shop_json),
        ...safeParse(row.vat_json),
        ...safeParse(row.numbering_json),
        ...safeParse(row.printing_json),
        ...safeParse(row.preferences_json)
      };
      settingsSnapshot = {
        shopName: String(merged.shopName || ''),
        taxId: String(merged.taxId || ''),
        firstTimeSetupCompleted: Boolean(merged.firstTimeSetupCompleted),
        printLayout: String(merged.printLayout || '')
      };
    }
  }

  const backupFilesCount =
    dirs && fs.existsSync(dirs.backup)
      ? fs
          .readdirSync(dirs.backup)
          .filter((f) => f.startsWith('MiniTax_Backup_') && (f.endsWith('.zip') || f.endsWith('.db')))
          .length
      : 0;

  return {
    capturedAt: new Date().toISOString(),
    databaseUuid: meta ? String(meta.database_uuid || '') : '',
    schemaVersion: meta ? Number(meta.schema_version || 0) : 0,
    applicationVersion: meta ? String(meta.application_version || '') : '',
    integrityOk,
    customerCount,
    documentCounts,
    documentItemsCount,
    documentSequences,
    grossSalesSatang,
    outputVatSatang,
    auditLogsCount,
    masterSuggestionsCount,
    backupFilesCount,
    settingsSnapshot,
    historicalPdfCheck: {
      referenced: pdfTotalReferenced,
      present: pdfPresentCount,
      missing: pdfMissingCount
    }
  };
}

/**
 * Compare pre-update and post-update snapshots strictly.
 * Any missing record, UUID change, sequence reset, sales/VAT drift, or setup-flag reset fails.
 */
function compareUpgradeSnapshots(before, after) {
  const mismatches = [];

  if (!after.integrityOk) {
    mismatches.push('ฐานข้อมูลหลังอัปเดตไม่ผ่าน PRAGMA integrity_check');
  }
  if (before.databaseUuid !== after.databaseUuid) {
    mismatches.push(`Database UUID เปลี่ยนแปลง (${before.databaseUuid} -> ${after.databaseUuid})`);
  }
  if (after.customerCount < before.customerCount) {
    mismatches.push(`จำนวนลูกค้าลดลง (${before.customerCount} -> ${after.customerCount})`);
  }
  if (after.documentCounts.total < before.documentCounts.total) {
    mismatches.push(`จำนวนเอกสารทั้งหมดลดลง (${before.documentCounts.total} -> ${after.documentCounts.total})`);
  }
  if (after.documentCounts.issued < before.documentCounts.issued) {
    mismatches.push(`จำนวนเอกสารปกติลดลง (${before.documentCounts.issued} -> ${after.documentCounts.issued})`);
  }
  if (after.documentCounts.cancelled < before.documentCounts.cancelled) {
    mismatches.push(`จำนวนเอกสารยกเลิกลดลง (${before.documentCounts.cancelled} -> ${after.documentCounts.cancelled})`);
  }
  if (after.documentCounts.replaced < before.documentCounts.replaced) {
    mismatches.push(`จำนวนเอกสารที่ถูกแทนที่ลดลง (${before.documentCounts.replaced} -> ${after.documentCounts.replaced})`);
  }
  if (after.documentCounts.draft < before.documentCounts.draft) {
    mismatches.push(`จำนวนฉบับร่างลดลง (${before.documentCounts.draft} -> ${after.documentCounts.draft})`);
  }
  if (after.documentCounts.hiddenDeleted < before.documentCounts.hiddenDeleted) {
    mismatches.push(`จำนวนเอกสารที่ซ่อน/ลบแล้วลดลง (${before.documentCounts.hiddenDeleted} -> ${after.documentCounts.hiddenDeleted})`);
  }
  if (after.documentItemsCount < before.documentItemsCount) {
    mismatches.push(`จำนวนรายการสินค้าในเอกสารลดลง (${before.documentItemsCount} -> ${after.documentItemsCount})`);
  }
  if (after.auditLogsCount < before.auditLogsCount) {
    mismatches.push(`จำนวนบันทึกประวัติ (Audit Logs) ลดลง (${before.auditLogsCount} -> ${after.auditLogsCount})`);
  }
  if (after.masterSuggestionsCount < before.masterSuggestionsCount) {
    mismatches.push(`จำนวนข้อมูลแบรนด์/รายการแนะนำลดลง (${before.masterSuggestionsCount} -> ${after.masterSuggestionsCount})`);
  }
  if (after.grossSalesSatang !== before.grossSalesSatang) {
    mismatches.push(`ยอดขายรวมเปลี่ยนหลังอัปเดต (${before.grossSalesSatang} -> ${after.grossSalesSatang} สตางค์)`);
  }
  if (after.outputVatSatang !== before.outputVatSatang) {
    mismatches.push(`ยอดภาษีขายรวมเปลี่ยนหลังอัปเดต (${before.outputVatSatang} -> ${after.outputVatSatang} สตางค์)`);
  }
  for (const [key, prevSeq] of Object.entries(before.documentSequences || {})) {
    const nextSeq = Number((after.documentSequences || {})[key] || 0);
    if (nextSeq < prevSeq) {
      mismatches.push(`เลขลำดับเอกสาร ${key} ถูกรีเซ็ตหรือลดลง (${prevSeq} -> ${nextSeq})`);
    }
  }
  if (before.settingsSnapshot.firstTimeSetupCompleted && !after.settingsSnapshot.firstTimeSetupCompleted) {
    mismatches.push('สถานะ firstTimeSetupCompleted ถูกรีเซ็ตเป็น false (อาจทำให้ขึ้นหน้าตั้งค่าเริ่มต้นซ้ำ)');
  }
  if (before.settingsSnapshot.shopName && after.settingsSnapshot.shopName !== before.settingsSnapshot.shopName) {
    mismatches.push(`ชื่อร้านค้าเปลี่ยนแปลง (${before.settingsSnapshot.shopName} -> ${after.settingsSnapshot.shopName})`);
  }
  if (before.settingsSnapshot.taxId && after.settingsSnapshot.taxId !== before.settingsSnapshot.taxId) {
    mismatches.push('เลขประจำตัวผู้เสียภาษีร้านค้าเปลี่ยนแปลงหลังอัปเดต');
  }
  if (after.historicalPdfCheck.missing > before.historicalPdfCheck.missing) {
    mismatches.push(
      `พบไฟล์ PDF ย้อนหลังสูญหายเพิ่ม (${before.historicalPdfCheck.missing} -> ${after.historicalPdfCheck.missing})`
    );
  }

  return {
    ok: mismatches.length === 0,
    mismatches,
    summaryTh:
      mismatches.length === 0
        ? 'ตรวจสอบหลังอัปเดตผ่านครบทุกข้อ: UUID, ยอดขาย, VAT, ลำดับบิล, เอกสารทุกสถานะ, Audit Logs และตั้งค่าเดิมอยู่ครบ'
        : `พบความผิดปกติหลังอัปเดต ${mismatches.length} รายการ — กรุณาเข้าสู่โหมดกู้คืน (Recovery Mode)`
  };
}

function listRecoverySnapshots(portableRootDir, currentSchemaVersion = MINITAX_SCHEMA_VERSION) {
  const dirs = getPortablePaths(portableRootDir);
  if (!fs.existsSync(dirs.recovery)) return [];

  const entries = fs.readdirSync(dirs.recovery, { withFileTypes: true }).filter((d) => d.isDirectory());
  return entries
    .map((entry) => {
      const metaPath = path.join(dirs.recovery, entry.name, 'recovery-meta.json');
      let meta = {
        id: entry.name,
        version: entry.name.replace(/^v/i, ''),
        backupDate: new Date().toISOString(),
        schemaVersion: currentSchemaVersion
      };
      if (fs.existsSync(metaPath)) {
        try {
          meta = { ...meta, ...readJsonFileSafe(metaPath) };
        } catch {
          // ignore invalid meta
        }
      }
      const compat = checkRollbackCompatibility({
        previousVersion: meta.version,
        previousSchemaVersion: meta.schemaVersion,
        currentSchemaVersion
      });
      return {
        id: meta.id || entry.name,
        version: meta.version,
        backupDate: meta.backupDate,
        schemaVersion: Number(meta.schemaVersion || currentSchemaVersion),
        backupPath: path.join('System', 'Recovery', entry.name),
        compatibleWithCurrentDb: compat.compatible,
        compatibilityMessageTh: compat.messageTh
      };
    })
    .sort((a, b) => new Date(b.backupDate).getTime() - new Date(a.backupDate).getTime());
}

function evaluateDesktopHealth(portableRootDir, db) {
  const dirs = ensurePortableLayout(portableRootDir);
  const checkedAt = new Date().toISOString();
  const items = [];

  let dbAccessible = fs.existsSync(dirs.dbFile);
  let integrityOk = true;
  let integrityMessage = 'เชื่อมต่อฐานข้อมูลสำเร็จ';
  let schemaVersion = MINITAX_SCHEMA_VERSION;
  let missingPdfCount = 0;

  if (db) {
    try {
      dbAccessible = true;
      const checkRow = db.prepare('PRAGMA integrity_check').get();
      const checkResult = checkRow ? Object.values(checkRow)[0] : 'ok';
      integrityOk = String(checkResult).toLowerCase() === 'ok';
      integrityMessage = integrityOk
        ? 'ฐานข้อมูลสมบูรณ์ 100% (PRAGMA integrity_check: OK)'
        : `พบความผิดปกติของฐานข้อมูล: ${checkResult}`;
      const meta = db.prepare('SELECT schema_version FROM app_metadata LIMIT 1').get();
      if (meta && meta.schema_version) {
        schemaVersion = Number(meta.schema_version);
      }
      const docs = db
        .prepare("SELECT archived_pdf_path FROM documents WHERE status != 'DRAFT' AND archived_pdf_path IS NOT NULL")
        .all();
      docs.forEach((row) => {
        if (row.archived_pdf_path) {
          const full = path.join(dirs.root, row.archived_pdf_path);
          if (!fs.existsSync(full)) missingPdfCount++;
        }
      });
    } catch (err) {
      integrityOk = false;
      integrityMessage = `ตรวจสอบฐานข้อมูลล้มเหลว: ${err.message}`;
    }
  } else if (!dbAccessible) {
    integrityOk = false;
    integrityMessage = 'ไม่พบไฟล์ฐานข้อมูล Data/minitax.db';
  }

  const freeSpace = getAvailableDiskSpaceBytes(dirs.root);
  const backupFiles = fs.existsSync(dirs.backup)
    ? fs
        .readdirSync(dirs.backup)
        .filter((f) => f.startsWith('MiniTax_Backup_') && (f.endsWith('.zip') || f.endsWith('.db')))
        .map((f) => ({
          name: f,
          mtime: fs.statSync(path.join(dirs.backup, f)).mtime
        }))
        .sort((a, b) => b.mtime.getTime() - a.mtime.getTime())
    : [];

  const latestBackupAt = backupFiles.length > 0 ? backupFiles[0].mtime.toISOString() : null;
  const pendingRecovery = fs.existsSync(dirs.lockFile);

  items.push({
    id: 'app-version',
    labelTh: 'เวอร์ชันโปรแกรม',
    status: 'HEALTHY',
    detailTh: `MiniTax Lite V${MINITAX_APP_VERSION} (Schema v${schemaVersion})`
  });
  items.push({
    id: 'db-access',
    labelTh: 'การเข้าถึงและตำแหน่งฐานข้อมูล',
    status: dbAccessible ? 'HEALTHY' : 'UNAVAILABLE',
    detailTh: dbAccessible ? `พบไฟล์ฐานข้อมูล (${dirs.dbFile})` : `ไม่พบฐานข้อมูล (${dirs.dbFile})`
  });
  items.push({
    id: 'db-integrity',
    labelTh: 'ความสมบูรณ์ของฐานข้อมูล',
    status: integrityOk ? 'HEALTHY' : 'UNAVAILABLE',
    detailTh: integrityMessage
  });
  items.push({
    id: 'disk-space',
    labelTh: 'พื้นที่ว่างดิสก์',
    status: freeSpace !== null && freeSpace < 100 * 1024 * 1024 ? 'NEEDS_CHECK' : 'HEALTHY',
    detailTh:
      freeSpace === null
        ? 'ไม่สามารถอ่านขนาดพื้นที่ว่างดิสก์ได้'
        : `พื้นที่ว่าง ${(freeSpace / (1024 * 1024)).toFixed(0)} MB`
  });
  items.push({
    id: 'latest-backup',
    labelTh: 'ไฟล์สำรองข้อมูลล่าสุด',
    status: latestBackupAt ? 'HEALTHY' : 'NEEDS_CHECK',
    detailTh: latestBackupAt ? `สำรองล่าสุดเมื่อ ${latestBackupAt.slice(0, 16).replace('T', ' ')}` : 'ยังไม่มีไฟล์สำรองข้อมูลในโฟลเดอร์ Backup/'
  });
  items.push({
    id: 'document-files',
    labelTh: 'ความครบถ้วนของไฟล์ PDF เอกสาร',
    status: missingPdfCount > 0 ? 'NEEDS_CHECK' : 'HEALTHY',
    detailTh:
      missingPdfCount > 0
        ? `พบไฟล์ PDF สูญหาย ${missingPdfCount} ฉบับ`
        : 'พร้อมใช้งาน (ครบถ้วน)'
  });
  items.push({
    id: 'pending-recovery',
    labelTh: 'สถานะการกู้คืนการอัปเดตค้าง',
    status: pendingRecovery ? 'NEEDS_CHECK' : 'HEALTHY',
    detailTh: pendingRecovery ? 'พบไฟล์ล็อกการทำงานบำรุงรักษาค้าง (System/maintenance.lock)' : 'ไม่มีรายการอัปเดตค้าง'
  });

  let overallStatus = 'HEALTHY';
  if (items.some((i) => i.status === 'UNAVAILABLE')) {
    overallStatus = 'UNAVAILABLE';
  } else if (items.some((i) => i.status === 'NEEDS_CHECK')) {
    overallStatus = 'NEEDS_CHECK';
  }

  const overallLabelTh =
    overallStatus === 'UNAVAILABLE'
      ? 'ไม่สามารถใช้งานได้'
      : overallStatus === 'NEEDS_CHECK'
      ? 'มีรายการที่ต้องตรวจสอบ'
      : 'ระบบทำงานปกติ';

  return {
    overallStatus,
    overallLabelTh,
    checkedAt,
    applicationVersion: MINITAX_APP_VERSION,
    schemaVersion,
    databaseLocation: dirs.dbFile,
    availableDiskSpaceBytes: freeSpace,
    latestBackupAt,
    pendingRecovery,
    items
  };
}

module.exports = {
  MINITAX_APP_ID,
  MINITAX_APP_VERSION,
  MINITAX_SCHEMA_VERSION,
  EMBEDDED_TRUSTED_PUBLIC_KEY_PEM,
  PROTECTED_PORTABLE_TOP_DIRS,
  compareSemver,
  getPortablePaths,
  ensurePortableLayout,
  appendMaintenanceLog,
  acquireMaintenanceLock,
  releaseMaintenanceLock,
  isProtectedUserPath,
  isSafeUpdateArchivePath,
  validateUpdatePackageContents,
  verifyExistingInstallationIdentity,
  captureDatabaseUpgradeSnapshot,
  compareUpgradeSnapshots,
  isProductionSigningConfigured,
  verifyManifestSignature,
  verifyPackageSha256,
  getAvailableDiskSpaceBytes,
  migrateDatabaseIfNeeded,
  createPreUpdateBackup,
  checkRollbackCompatibility,
  listRecoverySnapshots,
  evaluateDesktopHealth,
  stripUtf8Bom,
  readJsonFileSafe,
  writeJsonNoBomSync,
  readPortableConfig,
  INITIAL_BRAND_SEEDS,
  INITIAL_RAM_SEEDS,
  INITIAL_STORAGE_SEEDS,
  MASTER_SEED_FLAGS,
  normalizeSuggestionText,
  cleanSuggestionText,
  ensureMasterDataTablesAndSeed,
  ensureSoftDeleteAndAuditColumns
};
