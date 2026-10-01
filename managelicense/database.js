import fs from 'fs';

const LICENSE_FILE = './data/licenses.json';
const LOG_FILE = './data/license-logs.json';

export function readLicenses() {
  if (!fs.existsSync(LICENSE_FILE)) {
    fs.writeFileSync(LICENSE_FILE, JSON.stringify([], null, 2));
  }
  return JSON.parse(fs.readFileSync(LICENSE_FILE, 'utf8'));
}

export function writeLicensesData(data) {
  fs.writeFileSync(LICENSE_FILE, JSON.stringify(data, null, 2));
}

export function createLicense(licenseData) {
  const licenses = readLicenses();
  licenses.push(licenseData);
  writeLicensesData(licenses);
  return licenseData;
}

export function checkLicense(licenseKey) {
  const licenses = readLicenses();
  return licenses.find(l => l.licenseKey === licenseKey);
}

export function isLicenseUsed(licenseKey) {
  const license = checkLicense(licenseKey);
  return license ? license.deployed : false;
}

export function getLicenseInfo(licenseKey) {
  return checkLicense(licenseKey);
}

export function hasValidLicense(userId) {
  const licenses = readLicenses();
  const now = Date.now();
  return licenses.some(l => 
    l.userId === userId && 
    (!l.expiresAt || l.expiresAt > now)
  );
}

export function addLog(logEntry) {
  if (!fs.existsSync(LOG_FILE)) {
    fs.writeFileSync(LOG_FILE, JSON.stringify([], null, 2));
  }
  const logs = JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
  logs.push({ ...logEntry, timestamp: Date.now() });
  fs.writeFileSync(LOG_FILE, JSON.stringify(logs, null, 2));
}
