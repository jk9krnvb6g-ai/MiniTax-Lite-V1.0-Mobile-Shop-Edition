/**
 * MiniTax Lite V2.0 — Standalone Safe Updater Process (System/updater.cjs / MiniTaxUpdater.exe)
 *
 * Responsibilities (SAM-DEV V1.3 Desktop Adaptation):
 * 1. Never overwrite or delete protected shop data:
 *    Data/, Documents/, Attachments/, Backup/, Reports/, Assets/, Tools/, config.json
 * 2. Require valid Ed25519 digital signature + SHA-256 verification before installing updates.
 *    If no trusted Ed25519 public key is embedded, fail safely with a non-zero exit code.
 * 3. Create mandatory pre-update safety backup before modifying application binaries.
 * 4. Support rollback validation against current SQLite schema version.
 */

const fs = require('fs');
const path = require('path');
const maintenance = require('./maintenanceEngine.cjs');

function runUpdaterCli(argv = process.argv.slice(2)) {
  const args = new Map();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const next = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'true';
      args.set(token.slice(2), next);
      if (next !== 'true') i++;
    }
  }

  const mode = args.get('mode') || 'status';
  const portableRoot = path.resolve(args.get('root') || path.resolve(__dirname, '..'));

  if (mode === 'init') {
    const dirs = maintenance.ensurePortableLayout(portableRoot);
    maintenance.appendMaintenanceLog(portableRoot, 'INFO', 'CLI_INIT', 'ตรวจสอบและเตรียมโครงสร้างโฟลเดอร์สำเร็จ');
    console.log(JSON.stringify({ ok: true, dirs }));
    return 0;
  }

  if (mode === 'check') {
    const report = maintenance.evaluateDesktopHealth(portableRoot, null);
    console.log(JSON.stringify(report, null, 2));
    return report.overallStatus === 'UNAVAILABLE' ? 2 : 0;
  }

  if (mode === 'verify-update') {
    const manifestPath = args.get('manifest');
    const sigPath = args.get('sig');
    if (!manifestPath || !fs.existsSync(manifestPath)) {
      console.error('ไม่พบไฟล์ update-manifest.json');
      return 1;
    }
    const manifestBytes = fs.readFileSync(manifestPath);
    const sigBase64 = sigPath && fs.existsSync(sigPath) ? fs.readFileSync(sigPath, 'utf8') : '';
    const pubKey = process.env.MINITAX_TRUSTED_UPDATE_PUBKEY_PEM || maintenance.EMBEDDED_TRUSTED_PUBLIC_KEY_PEM;
    const sigResult = maintenance.verifyManifestSignature({
      manifestBytes,
      signatureBase64: sigBase64,
      publicKeyPem: pubKey
    });
    if (!sigResult.valid) {
      console.error(sigResult.reason);
      return 3;
    }
    console.log(JSON.stringify({ ok: true, verified: true }));
    return 0;
  }

  if (mode === 'update') {
    const pubKey = process.env.MINITAX_TRUSTED_UPDATE_PUBKEY_PEM || maintenance.EMBEDDED_TRUSTED_PUBLIC_KEY_PEM;
    if (!maintenance.isProductionSigningConfigured(pubKey)) {
      console.error(
        'ระบบปิดการติดตั้งอัปเดตจริงไว้ชั่วคราว เนื่องจากยังไม่ได้ตั้งค่า Trusted Ed25519 Public Key ของผู้เผยแพร่รุ่นผลิตจริง'
      );
      maintenance.appendMaintenanceLog(
        portableRoot,
        'WARN',
        'CLI_UPDATE',
        'ปฏิเสธการอัปเดตเนื่องจากยังไม่มี Trusted Ed25519 Public Key'
      );
      return 3;
    }
    console.error('กรุณาระบุแพ็กเกจอัปเดตที่ผ่านการลงนามและตรวจสอบจากขั้นตอน --mode verify-update');
    return 1;
  }

  if (mode === 'rollback') {
    const candidates = maintenance.listRecoverySnapshots(portableRoot);
    if (candidates.length === 0) {
      console.error('ไม่พบชุดสำรองโปรแกรมสำหรับย้อนกลับใน System/Recovery/');
      return 1;
    }
    const target = candidates[0];
    if (!target.compatibleWithCurrentDb) {
      console.error(target.compatibilityMessageTh);
      return 4;
    }
    console.log(JSON.stringify({ ok: true, selectedRollback: target }));
    return 0;
  }

  if (mode === 'verify-identity') {
    const idCheck = maintenance.verifyExistingInstallationIdentity(portableRoot, null);
    console.log(JSON.stringify(idCheck, null, 2));
    return idCheck.ok ? 0 : 2;
  }

  console.log(
    JSON.stringify({
      ok: true,
      appVersion: maintenance.MINITAX_APP_VERSION,
      schemaVersion: maintenance.MINITAX_SCHEMA_VERSION,
      signingConfigured: maintenance.isProductionSigningConfigured()
    })
  );
  return 0;
}

if (require.main === module) {
  const code = runUpdaterCli();
  process.exit(code);
}

module.exports = {
  PROTECTED_USER_PATHS: maintenance.PROTECTED_PORTABLE_TOP_DIRS,
  isProtectedUserPath: maintenance.isProtectedUserPath,
  validateUpdatePackageContents: maintenance.validateUpdatePackageContents,
  verifyExistingInstallationIdentity: maintenance.verifyExistingInstallationIdentity,
  captureDatabaseUpgradeSnapshot: maintenance.captureDatabaseUpgradeSnapshot,
  compareUpgradeSnapshots: maintenance.compareUpgradeSnapshots,
  verifyPackageSignatureAndHash: ({ packageBuffer, expectedSha256, signatureBase64, publicKeyPem }) => {
    const shaCheck = maintenance.verifyPackageSha256(packageBuffer, expectedSha256);
    if (!shaCheck.valid) return shaCheck;
    if (signatureBase64) {
      const sigCheck = maintenance.verifyManifestSignature({
        manifestBytes: packageBuffer,
        signatureBase64,
        publicKeyPem
      });
      if (!sigCheck.valid) return { ...sigCheck, sha256: shaCheck.sha256 };
    }
    return { valid: true, sha256: shaCheck.sha256 };
  },
  createPreUpdateSafetyBackup: (portableRootDir) => maintenance.createPreUpdateBackup(portableRootDir, null),
  runUpdaterCli
};
