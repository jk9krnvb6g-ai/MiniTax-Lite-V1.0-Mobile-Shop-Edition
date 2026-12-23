import type JSZip from 'jszip';
import {
  BackupHistoryItem,
  FinancialDocument,
  HealthCheckItem,
  HealthStatusLevel,
  RollbackCandidate,
  SystemHealthReport,
  UpdateHistoryItem,
  UpdateManifest,
} from '../types/minitax';
import { compareSemver } from './finance';

export const MINITAX_APP_ID = 'com.minitax.lite.mobileshop';
export const MINITAX_APP_VERSION = '2.0.0';
export const MINITAX_BUILD_REVISION = '2.0.0-hotfix-unified-engine.1';
export const MINITAX_APP_NAME = 'MiniTax Lite V2.0 — Mobile Shop Edition';
export const MINITAX_SCHEMA_VERSION = 4;
export const DEFAULT_TRUSTED_UPDATE_REPO = 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition';

/**
 * Embedded Production Ed25519 Public Verification Key (SPKI Base64).
 * Intentionally empty until the release maintainer provisions an external offline Ed25519 keypair.
 * When empty, real update installation is strictly disabled rather than bypassed.
 */
export const EMBEDDED_TRUSTED_ED25519_PUBLIC_KEY_SPKI_BASE64 = '';

export function isProductionUpdateSigningConfigured(overridePublicKeyBase64?: string): boolean {
  const key = (overridePublicKeyBase64 ?? EMBEDDED_TRUSTED_ED25519_PUBLIC_KEY_SPKI_BASE64).trim();
  return key.length >= 40;
}

export const PROTECTED_PORTABLE_TOP_DIRS = new Set([
  'data',
  'documents',
  'attachments',
  'backup',
  'reports',
  'assets',
  'tools',
  'config.json',
]);

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const binary = atob(clean);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

/**
 * Real SHA-256 hex digest using WebCrypto subtle.digest (works in browser & Node 22+).
 */
export async function sha256Hex(data: Uint8Array | ArrayBuffer | string): Promise<string> {
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : data instanceof Uint8Array
      ? data
      : new Uint8Array(data);
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Real Ed25519 digital signature verification using WebCrypto subtle.verify.
 */
export async function verifyEd25519Signature(params: {
  payloadBytes: Uint8Array;
  signatureBase64: string;
  publicKeySpkiBase64: string;
}): Promise<{ valid: boolean; reason?: string }> {
  const pubKeyClean = params.publicKeySpkiBase64.trim();
  if (!pubKeyClean) {
    return {
      valid: false,
      reason:
        'ระบบปิดการติดตั้งอัปเดตจริงไว้ชั่วคราว เนื่องจากยังไม่ได้ฝัง Trusted Ed25519 Public Key ของผู้เผยแพร่รุ่นผลิตจริง',
    };
  }
  const sigClean = params.signatureBase64.trim();
  if (!sigClean) {
    return {
      valid: false,
      reason: 'ไม่พบลายเซ็นดิจิทัล (manifest.sig) ในไฟล์อัปเดต',
    };
  }

  try {
    const spkiBytes = base64ToUint8Array(pubKeyClean);
    const sigBytes = base64ToUint8Array(sigClean);
    const cryptoKey = await crypto.subtle.importKey(
      'spki',
      spkiBytes as unknown as BufferSource,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const verified = await crypto.subtle.verify(
      { name: 'Ed25519' },
      cryptoKey,
      sigBytes as unknown as BufferSource,
      params.payloadBytes as unknown as BufferSource
    );
    return verified
      ? { valid: true }
      : { valid: false, reason: 'ลายเซ็นดิจิทัล Ed25519 ไม่ถูกต้อง (แพ็กเกจอาจถูกแก้ไขหรือไม่ได้ลงนามโดยผู้พัฒนาที่เชื่อถือได้)' };
  } catch (err) {
    return {
      valid: false,
      reason: `ตรวจสอบลายเซ็น Ed25519 ล้มเหลว: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Check archive path safety: reject path traversal, drive letters, absolute paths, and protected user data directories.
 */
export function isSafeUpdateArchivePath(rawPath: string): { safe: boolean; reason?: string } {
  const normalized = rawPath.replace(/\\/g, '/').trim();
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
      reason: `แพ็กเกจพยายามเขียนทับโฟลเดอร์ข้อมูลร้านค้าที่ได้รับการปกป้อง (${rawPath})`,
    };
  }
  const normLower = normalized.toLowerCase();
  if (normLower.startsWith('system/recovery/') || normLower.startsWith('system/logs/')) {
    return {
      safe: false,
      reason: `ไม่อนุญาตให้แก้ไขโฟลเดอร์ระบบ (${rawPath})`,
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
      reason: `พบไฟล์นอกเหนือรายการที่ได้รับอนุญาตในแพ็กเกจอัปเดต: ${rawPath}`,
    };
  }

  return { safe: true };
}

export interface UpdateZipVerificationResult {
  valid: boolean;
  signingKeyConfigured: boolean;
  packageSha256: string;
  manifest?: UpdateManifest;
  signatureBase64?: string;
  errors: string[];
}

/**
 * Verify a real Update ZIP Archive end-to-end:
 * 1. Check archive paths for traversal & protected UserData paths.
 * 2. Parse `update-manifest.json` and `manifest.sig`.
 * 3. Verify real Ed25519 digital signature over the raw `update-manifest.json` bytes.
 * 4. Verify Application ID, OS/Arch, target version >= current, min source version, and schema compatibility.
 * 5. Verify real SHA-256 checksums of all authorized files inside the ZIP.
 */
export async function verifyUpdateZipArchive(params: {
  zipBytes: Uint8Array | ArrayBuffer;
  currentAppVersion: string;
  currentSchemaVersion: number;
  trustedPublicKeySpkiBase64?: string;
}): Promise<UpdateZipVerificationResult> {
  const errors: string[] = [];
  const rawBytes =
    params.zipBytes instanceof Uint8Array ? params.zipBytes : new Uint8Array(params.zipBytes);
  const packageSha256 = await sha256Hex(rawBytes);

  const pubKey = (
    params.trustedPublicKeySpkiBase64 ?? EMBEDDED_TRUSTED_ED25519_PUBLIC_KEY_SPKI_BASE64
  ).trim();
  const signingKeyConfigured = isProductionUpdateSigningConfigured(pubKey);

  let zip: JSZip;
  try {
    const { default: JSZipCtor } = await import('jszip');
    zip = await JSZipCtor.loadAsync(rawBytes);
  } catch {
    return {
      valid: false,
      signingKeyConfigured,
      packageSha256,
      errors: ['ไม่สามารถเปิดอ่านไฟล์ ZIP ได้ ไฟล์อาจเสียหายหรือไม่ใช่รูปแบบ ZIP มาตรฐาน'],
    };
  }

  // 1. Validate every entry path inside the ZIP before reading
  for (const [entryName, entry] of Object.entries(zip.files)) {
    if (entry.dir) {
      const dirClean = entryName.replace(/\/+$/, '');
      if (dirClean) {
        const checkDir = isSafeUpdateArchivePath(dirClean);
        if (!checkDir.safe && checkDir.reason) {
          errors.push(checkDir.reason);
        }
      }
      continue;
    }
    const check = isSafeUpdateArchivePath(entryName);
    if (!check.safe && check.reason) {
      errors.push(check.reason);
    }
  }

  const manifestEntry = zip.file('update-manifest.json');
  if (!manifestEntry) {
    errors.push('ไม่พบไฟล์ update-manifest.json ในแพ็กเกจอัปเดต');
    return { valid: false, signingKeyConfigured, packageSha256, errors };
  }

  const manifestBytes = await manifestEntry.async('uint8array');
  let manifest: UpdateManifest;
  try {
    manifest = JSON.parse(new TextDecoder('utf-8').decode(manifestBytes)) as UpdateManifest;
  } catch {
    errors.push('ไฟล์ update-manifest.json มีรูปแบบ JSON ไม่ถูกต้อง');
    return { valid: false, signingKeyConfigured, packageSha256, errors };
  }

  const sigEntry = zip.file('manifest.sig');
  const signatureBase64 = sigEntry ? (await sigEntry.async('string')).trim() : '';

  if (!signingKeyConfigured) {
    errors.push(
      'ระบบปิดการติดตั้งอัปเดตจริงไว้ชั่วคราว เนื่องจากยังไม่ได้ฝังกุญแจสาธารณะ Ed25519 ที่เชื่อถือได้สำหรับรุ่นผลิตจริง'
    );
  } else {
    const sigCheck = await verifyEd25519Signature({
      payloadBytes: manifestBytes,
      signatureBase64,
      publicKeySpkiBase64: pubKey,
    });
    if (!sigCheck.valid && sigCheck.reason) {
      errors.push(sigCheck.reason);
    }
  }

  if (manifest.applicationIdentifier !== MINITAX_APP_ID) {
    errors.push(`รหัสโปรแกรมไม่ตรงกัน (พบ "${manifest.applicationIdentifier || '-'}")`);
  }

  if (manifest.supportedOs !== 'win32-x64' || manifest.supportedArchitecture !== 'x64') {
    errors.push('แพ็กเกจอัปเดตนี้ไม่รองรับ Windows x64');
  }

  if (compareSemver(manifest.targetApplicationVersion || '0.0.0', params.currentAppVersion) < 0) {
    errors.push(
      `ไม่อนุญาตให้ลดเวอร์ชันผ่านการอัปเดต (${params.currentAppVersion} → ${manifest.targetApplicationVersion})`
    );
  }

  if (
    manifest.minimumSupportedSourceVersion &&
    compareSemver(params.currentAppVersion, manifest.minimumSupportedSourceVersion) < 0
  ) {
    errors.push(
      `เวอร์ชันปัจจุบัน (${params.currentAppVersion}) ต่ำกว่าเวอร์ชันขั้นต่ำที่รองรับ (${manifest.minimumSupportedSourceVersion})`
    );
  }

  if (
    typeof manifest.requiredDatabaseSchemaVersion === 'number' &&
    params.currentSchemaVersion < manifest.requiredDatabaseSchemaVersion
  ) {
    errors.push(
      `เวอร์ชันฐานข้อมูลปัจจุบัน (v${params.currentSchemaVersion}) ต่ำกว่าที่แพ็กเกจต้องการ (v${manifest.requiredDatabaseSchemaVersion})`
    );
  }

  if (
    typeof manifest.targetDatabaseSchemaVersion === 'number' &&
    manifest.targetDatabaseSchemaVersion < params.currentSchemaVersion
  ) {
    errors.push(
      `โครงสร้างฐานข้อมูลในแพ็กเกจ (v${manifest.targetDatabaseSchemaVersion}) ต่ำกว่าฐานข้อมูลปัจจุบัน (v${params.currentSchemaVersion})`
    );
  }

  if (!Array.isArray(manifest.authorizedFilePaths) || manifest.authorizedFilePaths.length === 0) {
    errors.push('Manifest ไม่ได้ระบุรายการไฟล์ที่ได้รับอนุญาต');
  } else {
    for (const relPath of manifest.authorizedFilePaths) {
      const pathSafety = isSafeUpdateArchivePath(relPath);
      if (!pathSafety.safe) {
        errors.push(pathSafety.reason || `เส้นทางไฟล์ไม่ได้รับอนุญาต: ${relPath}`);
        continue;
      }
      const fileEntry = zip.file(relPath);
      if (!fileEntry) {
        errors.push(`ไม่พบไฟล์ที่ระบุใน Manifest: ${relPath}`);
        continue;
      }
      const expectedHash = (manifest.fileChecksums?.[relPath] || '').toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(expectedHash)) {
        errors.push(`ไม่พบค่า SHA-256 ที่ถูกต้องใน Manifest สำหรับไฟล์ ${relPath}`);
        continue;
      }
      const actualBytes = await fileEntry.async('uint8array');
      const actualHash = await sha256Hex(actualBytes);
      if (actualHash !== expectedHash) {
        errors.push(`ไฟล์ ${relPath} เสียหายหรือถูกแก้ไข (SHA-256 ไม่ตรงกับ Manifest)`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    signingKeyConfigured,
    packageSha256,
    manifest,
    signatureBase64,
    errors,
  };
}

/**
 * Evaluate Rollback safety against current database schema version.
 */
export function checkRollbackCompatibility(params: {
  previousVersion: string;
  previousSchemaVersion: number;
  currentSchemaVersion: number;
}): { compatible: boolean; messageTh: string } {
  if (params.previousSchemaVersion < params.currentSchemaVersion) {
    return {
      compatible: false,
      messageTh: `ไม่สามารถย้อนกลับไปยัง V${params.previousVersion} ได้โดยตรง เนื่องจากฐานข้อมูลถูกอัปเกรดเป็น Schema v${params.currentSchemaVersion} แล้ว (เวอร์ชันเก่ารองรับสูงสุด v${params.previousSchemaVersion}) กรุณาตรวจสอบหรือกู้คืนฐานข้อมูลแยกต่างหากอย่างระมัดระวัง`,
    };
  }
  return {
    compatible: true,
    messageTh: `เข้ากันได้กับฐานข้อมูลปัจจุบัน (Schema v${params.currentSchemaVersion}) พร้อมสำรองข้อมูลก่อนย้อนกลับ`,
  };
}

export function buildRollbackCandidatesFromHistory(
  updateHistory: UpdateHistoryItem[],
  currentSchemaVersion: number
): RollbackCandidate[] {
  return updateHistory
    .filter((u) => u.status === 'COMMITTED')
    .map((u) => {
      const compat = checkRollbackCompatibility({
        previousVersion: u.fromVersion,
        previousSchemaVersion: currentSchemaVersion,
        currentSchemaVersion,
      });
      return {
        id: u.id,
        version: u.fromVersion,
        backupDate: u.executedAt,
        schemaVersion: currentSchemaVersion,
        backupPath: `System/Recovery/v${u.fromVersion}`,
        compatibleWithCurrentDb: compat.compatible,
        compatibilityMessageTh: compat.messageTh,
      };
    });
}

/**
 * Read-only System Health Evaluation returning exact Thai labels:
 * - ระบบทำงานปกติ
 * - มีรายการที่ต้องตรวจสอบ
 * - ไม่สามารถใช้งานได้
 */
export function evaluateSystemHealth(params: {
  applicationVersion: string;
  schemaVersion: number;
  databaseLocation: string;
  databaseAccessible: boolean;
  integrityOk: boolean;
  integrityMessageTh: string;
  availableDiskSpaceBytes: number | null;
  documents: FinancialDocument[];
  backupHistory: BackupHistoryItem[];
  autoBackupEnabled: boolean;
  pendingRecovery: boolean;
  recentErrorsCount: number;
  missingPdfCount?: number;
  checkedAt?: string;
}): SystemHealthReport {
  const checkedAt = params.checkedAt || new Date().toISOString();
  const items: HealthCheckItem[] = [];

  items.push({
    id: 'app-version',
    labelTh: 'เวอร์ชันโปรแกรม',
    status: 'HEALTHY',
    detailTh: `MiniTax Lite V${params.applicationVersion} (Schema v${params.schemaVersion})`,
  });

  items.push({
    id: 'db-access',
    labelTh: 'การเข้าถึงและตำแหน่งฐานข้อมูล',
    status: params.databaseAccessible ? 'HEALTHY' : 'UNAVAILABLE',
    detailTh: params.databaseAccessible
      ? `เชื่อมต่อได้ปกติ (${params.databaseLocation})`
      : `ไม่สามารถเข้าถึงฐานข้อมูลได้ที่ ${params.databaseLocation}`,
  });

  items.push({
    id: 'db-integrity',
    labelTh: 'ความสมบูรณ์ของฐานข้อมูล',
    status: params.integrityOk ? 'HEALTHY' : 'UNAVAILABLE',
    detailTh: params.integrityMessageTh,
  });

  const minDiskBytes = 100 * 1024 * 1024; // 100 MB minimum recommended
  items.push({
    id: 'disk-space',
    labelTh: 'พื้นที่ว่างดิสก์',
    status:
      params.availableDiskSpaceBytes === null
        ? 'HEALTHY'
        : params.availableDiskSpaceBytes < minDiskBytes
        ? 'NEEDS_CHECK'
        : 'HEALTHY',
    detailTh:
      params.availableDiskSpaceBytes === null
        ? 'เบราว์เซอร์พรีวิว (ตรวจสอบพื้นที่ดิสก์จริงบน Windows Desktop)'
        : `ว่าง ${(params.availableDiskSpaceBytes / (1024 * 1024)).toFixed(0)} MB`,
  });

  const lastBackup = params.backupHistory.find((b) => b.status === 'SUCCESS') || null;
  let backupStatus: HealthStatusLevel = 'HEALTHY';
  let backupDetail = lastBackup
    ? `สำรองล่าสุดเมื่อ ${lastBackup.createdAt.slice(0, 16).replace('T', ' ')}`
    : 'ยังไม่มีประวัติการสำรองข้อมูล';

  if (!lastBackup && params.documents.some((d) => d.status !== 'DRAFT')) {
    backupStatus = 'NEEDS_CHECK';
    backupDetail = 'มีบิลในระบบแล้วแต่ยังไม่มีไฟล์สำรองข้อมูล ควรสำรองข้อมูลทันที';
  } else if (lastBackup && params.autoBackupEnabled) {
    const ageHours = (Date.now() - new Date(lastBackup.createdAt).getTime()) / (1000 * 60 * 60);
    if (ageHours > 26) {
      backupStatus = 'NEEDS_CHECK';
      backupDetail = `สำรองล่าสุดเกิน 24 ชั่วโมง (${lastBackup.createdAt.slice(0, 10)})`;
    }
  }
  items.push({
    id: 'latest-backup',
    labelTh: 'ไฟล์สำรองข้อมูลล่าสุด',
    status: backupStatus,
    detailTh: backupDetail,
  });

  const missingPdfs = params.missingPdfCount ?? 0;
  items.push({
    id: 'document-files',
    labelTh: 'ความครบถ้วนของไฟล์ PDF เอกสาร',
    status: missingPdfs > 0 ? 'NEEDS_CHECK' : 'HEALTHY',
    detailTh:
      missingPdfs > 0
        ? `พบไฟล์ PDF หายไปจากโฟลเดอร์ Documents จำนวน ${missingPdfs} ฉบับ (สามารถสั่งสร้างซ้ำได้)`
        : 'พร้อมใช้งาน (ไม่มีไฟล์เอกสารสูญหาย)',
  });

  items.push({
    id: 'pending-recovery',
    labelTh: 'สถานะการกู้คืนการอัปเดตค้าง',
    status: params.pendingRecovery ? 'NEEDS_CHECK' : 'HEALTHY',
    detailTh: params.pendingRecovery
      ? 'พบงานอัปเดตที่ค้างอยู่และต้องตรวจสอบใน System/Recovery'
      : 'ไม่มีรายการอัปเดตค้าง',
  });

  items.push({
    id: 'recent-errors',
    labelTh: 'ข้อผิดพลาดล่าสุดของระบบ',
    status: params.recentErrorsCount > 0 ? 'NEEDS_CHECK' : 'HEALTHY',
    detailTh:
      params.recentErrorsCount > 0
        ? `พบการแจ้งเตือนหรือข้อผิดพลาด ${params.recentErrorsCount} รายการ`
        : 'ไม่พบข้อผิดพลาด',
  });

  let overallStatus: HealthStatusLevel = 'HEALTHY';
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
    applicationVersion: params.applicationVersion,
    schemaVersion: params.schemaVersion,
    databaseLocation: params.databaseLocation,
    availableDiskSpaceBytes: params.availableDiskSpaceBytes,
    latestBackupAt: lastBackup ? lastBackup.createdAt : null,
    pendingRecovery: params.pendingRecovery,
    items,
  };
}

export interface GithubReleaseCheckResult {
  ok: boolean;
  repo: string;
  currentVersion: string;
  latestVersion?: string;
  hasNewerVersion: boolean;
  releaseName?: string;
  releaseNotesTh?: string;
  publishedAt?: string;
  updateZipUrl?: string;
  updateZipName?: string;
  signatureAssetUrl?: string;
  signingKeyConfigured: boolean;
  errorTh?: string;
}

/**
 * Validate repository format (owner/repo) to prevent arbitrary SSRF/URL injection.
 */
export function normalizeTrustedGithubRepo(input: string): string | null {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function parseGithubReleasePayload(params: {
  repo: string;
  currentVersion: string;
  releaseJson: {
    tag_name?: string;
    name?: string;
    body?: string;
    draft?: boolean;
    prerelease?: boolean;
    published_at?: string;
    assets?: Array<{
      name?: string;
      browser_download_url?: string;
    }>;
  };
  signingKeyConfigured: boolean;
}): GithubReleaseCheckResult {
  const { repo, currentVersion, releaseJson, signingKeyConfigured } = params;
  if (releaseJson.draft || releaseJson.prerelease) {
    return {
      ok: false,
      repo,
      currentVersion,
      hasNewerVersion: false,
      signingKeyConfigured,
      errorTh: 'ไม่พบรุ่น Release อย่างเป็นทางการ (Draft/Prerelease จะไม่ถูกนำมาอัปเดตอัตโนมัติ)',
    };
  }

  const rawTag = (releaseJson.tag_name || '').trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+/.test(rawTag)) {
    return {
      ok: false,
      repo,
      currentVersion,
      hasNewerVersion: false,
      signingKeyConfigured,
      errorTh: 'รูปแบบหมายเลขเวอร์ชันบน GitHub Releases ไม่ใช่ SemVer ที่รองรับ',
    };
  }

  const versionMatch = rawTag.match(/^(\d+\.\d+\.\d+)/);
  const latestVersion = versionMatch ? versionMatch[1] : rawTag;
  const assets = Array.isArray(releaseJson.assets) ? releaseJson.assets : [];

  // Prefer approved Update ZIP package artifact (never source zipball from main branch)
  const updateAsset = assets.find(
    (a) =>
      a.name &&
      a.name.toLowerCase().endsWith('.zip') &&
      a.name.toLowerCase().includes('update') &&
      a.browser_download_url?.startsWith('https://')
  );

  const sigAsset = assets.find(
    (a) =>
      a.name &&
      (a.name.toLowerCase().endsWith('.sig') || a.name.toLowerCase() === 'manifest.sig') &&
      a.browser_download_url?.startsWith('https://')
  );

  const hasNewerVersion = compareSemver(latestVersion, currentVersion) > 0;

  return {
    ok: true,
    repo,
    currentVersion,
    latestVersion,
    hasNewerVersion,
    releaseName: releaseJson.name || `MiniTax Lite V${latestVersion}`,
    releaseNotesTh: releaseJson.body || 'ไม่มีรายละเอียดเพิ่มเติม',
    publishedAt: releaseJson.published_at,
    updateZipUrl: updateAsset?.browser_download_url,
    updateZipName: updateAsset?.name,
    signatureAssetUrl: sigAsset?.browser_download_url,
    signingKeyConfigured,
  };
}
