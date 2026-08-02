const fs = require('fs');
const crypto = require('crypto');
const { app } = require('electron');
const path = require('path');

function dbFilePath() {
  return path.join(app.getPath('userData'), 'billing.db');
}

// Optional password protection: AES-256-GCM (authenticated encryption — detects tampering,
// unlike plain CBC) of the raw db file bytes. "GBAKENC2" is the current format; "GBAKENC1"
// (older CBC backups) is still readable on import for backward compatibility.
function exportBackup(destPath, password) {
  const src = dbFilePath();
  const data = fs.readFileSync(src);
  if (!password) {
    fs.writeFileSync(destPath, data);
    return { success: true, encrypted: false };
  }
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // 8-byte magic header + salt + iv + 16-byte auth tag + ciphertext
  const out = Buffer.concat([Buffer.from('GBAKENC2'), salt, iv, authTag, encrypted]);
  fs.writeFileSync(destPath, out);
  return { success: true, encrypted: true };
}

function importBackup(srcPath, password) {
  const raw = fs.readFileSync(srcPath);
  const magic = raw.subarray(0, 8).toString();
  let data;
  if (magic === 'GBAKENC2') {
    if (!password) throw new Error('This backup is password-protected. Enter the password to restore it.');
    const salt = raw.subarray(8, 24);
    const iv = raw.subarray(24, 36);
    const authTag = raw.subarray(36, 52);
    const encrypted = raw.subarray(52);
    const key = crypto.scryptSync(password, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    data = Buffer.concat([decipher.update(encrypted), decipher.final()]); // throws if tampered/wrong password
  } else if (magic === 'GBAKENC1') {
    if (!password) throw new Error('This backup is password-protected. Enter the password to restore it.');
    const salt = raw.subarray(8, 24);
    const iv = raw.subarray(24, 40);
    const encrypted = raw.subarray(40);
    const key = crypto.scryptSync(password, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    data = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  } else {
    data = raw;
  }
  const dest = dbFilePath();
  // keep a safety copy of the current db before overwriting
  if (fs.existsSync(dest)) fs.copyFileSync(dest, `${dest}.before-restore.bak`);
  fs.writeFileSync(dest, data);
  return { success: true, restartRequired: true };
}

module.exports = { exportBackup, importBackup, dbFilePath };
