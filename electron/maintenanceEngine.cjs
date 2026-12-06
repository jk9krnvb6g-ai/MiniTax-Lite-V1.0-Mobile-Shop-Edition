/**
 * MiniTax Lite V1.1 — SAM-DEV V1.3 Shared Maintenance, Migration, Update, Backup & Health Engine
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
const MINITAX_APP_VERSION = '1.1.0';
const MINITAX_SCHEMA_VERSION = 2;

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

  if (currentVersion < 2) {
    // Mandatory backup before any schema migration (Section 04)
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
        const preMigPath = path.join(dirs.backup, `MiniTax_Backup_PreMigration_${stamp}.db`);
        try {
          if (typeof db.backup === 'function') {
            // Synchronous fallback copy ensures immediate pre-migration snapshot before ALTER TABLE
            fs.copyFileSync(dirs.dbFile, preMigPath);
          } else {
            fs.copyFileSync(dirs.dbFile, preMigPath);
          }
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

    // Safe migration v1 -> v2: add contract_number column without touching existing rows or wiping DB
    const columns = db.prepare('PRAGMA table_info(documents)').all();
    const hasContractCol = columns.some((c) => c.name === 'contract_number');

    const migrateTx = db.transaction(() => {
      if (!hasContractCol) {
        db.exec('ALTER TABLE documents ADD COLUMN contract_number TEXT;');
      }
      db.exec('CREATE INDEX IF NOT EXISTS idx_documents_contract_number ON documents(contract_number);');
      db.exec('CREATE INDEX IF NOT EXISTS idx_documents_issue_created ON documents(issue_date DESC, created_at DESC);');
      db.exec('CREATE INDEX IF NOT EXISTS idx_document_items_doc_line ON document_items(document_id, line_number ASC);');
      db.prepare(
        `UPDATE app_metadata SET schema_version = ?, application_version = ?, migration_metadata = ?`
      ).run(2, MINITAX_APP_VERSION, JSON.stringify({ lastMigration: 'v1_to_v2_contract_number', at: nowIso }));
      db.prepare(
        `INSERT OR IGNORE INTO schema_migrations (migration_id, source_schema_version, target_schema_version, executed_at, migration_result)
         VALUES (?, ?, ?, ?, ?)`
      ).run(`mig-1-to-2-${Date.now()}`, currentVersion, 2, nowIso, 'SUCCESS');
    });

    migrateTx();
    if (portableRootDir) {
      appendMaintenanceLog(
        portableRootDir,
        'INFO',
        'MIGRATE_DB',
        'อัปเกรดโครงสร้างฐานข้อมูล v1 -> v2 (เพิ่มคอลัมน์ contract_number) สำเร็จโดยรักษาข้อมูลเดิมครบถ้วน'
      );
    }
    return { migrated: true, fromVersion: currentVersion, schemaVersion: 2 };
  }

  // Also ensure index exists if column existed already
  try {
    const columns = db.prepare('PRAGMA table_info(documents)').all();
    if (!columns.some((c) => c.name === 'contract_number')) {
      db.exec('ALTER TABLE documents ADD COLUMN contract_number TEXT;');
    }
    db.exec('CREATE INDEX IF NOT EXISTS idx_documents_contract_number ON documents(contract_number);');
  } catch {
    // Ignore if table not created yet
  }

  return { migrated: false, schemaVersion: currentVersion };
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

function checkRollbackCompatibility({ previousVersion, previousSchemaVersion, currentSchemaVersion }) {
  if (Number(previousSchemaVersion) < Number(currentSchemaVersion)) {
    return {
      compatible: false,
      messageTh: `ไม่สามารถย้อนกลับไปยัง V${previousVersion} ได้โดยตรง เนื่องจากฐานข้อมูลถูกอัปเกรดเป็น Schema v${currentSchemaVersion} แล้ว (เวอร์ชันเก่ารองรับสูงสุด v${previousSchemaVersion})`
    };
  }
  return {
    compatible: true,
    messageTh: `สามารถย้อนกลับไปยัง V${previousVersion} ได้อย่างปลอดภัย (Schema v${currentSchemaVersion})`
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
  readPortableConfig
};
