/*
 * GWYT — build.
 *
 *   node build/build.mjs          validate + package dist/gwyt-v<version>.zip
 *   node build/build.mjs --check  validate only (used by `npm run check`)
 *
 * No dependencies and no network. The archive is deterministic: files are
 * sorted, stored with a fixed 1980-01-01 timestamp and deflated at a fixed
 * level, so two runs on the same source produce identical bytes.
 */
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT = path.join(ROOT, 'extension');
const DIST = path.join(ROOT, 'dist');
const CHECK_ONLY = process.argv.includes('--check');

const problems = [];
const notes = [];

const manifest = JSON.parse(readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

/* ------------------------------------------------------------- manifest -- */

if (manifest.manifest_version !== 3) problems.push('manifest_version must be 3');
if (manifest.version !== pkg.version) {
  problems.push(`manifest version ${manifest.version} != package version ${pkg.version}`);
}
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) problems.push('manifest version must be x.y.z');

const allowedPermissions = new Set(['storage']);
for (const permission of manifest.permissions || []) {
  if (!allowedPermissions.has(permission)) {
    problems.push(`unexpected permission "${permission}" — GWYT is designed around "storage" only`);
  }
}
for (const pattern of manifest.host_permissions || []) {
  if (!/^https:\/\/www\.youtube\.com\/\*$/.test(pattern)) {
    problems.push(`unexpected host permission "${pattern}"`);
  }
}
if ((manifest.content_scripts || []).some((script) => script.all_frames)) {
  problems.push('content scripts must not run in all frames');
}

const referenced = new Set();
for (const value of Object.values(manifest.icons || {})) referenced.add(value);
for (const value of Object.values((manifest.action && manifest.action.default_icon) || {})) referenced.add(value);
if (manifest.action && manifest.action.default_popup) referenced.add(manifest.action.default_popup);
if (manifest.background && manifest.background.service_worker) referenced.add(manifest.background.service_worker);
for (const script of manifest.content_scripts || []) {
  for (const file of script.js || []) referenced.add(file);
  for (const file of script.css || []) referenced.add(file);
}
for (const relative of referenced) {
  if (!existsSync(path.join(EXT, relative))) problems.push(`manifest references a missing file: ${relative}`);
}

/* --------------------------------------------------------------- sources -- */

const FORBIDDEN = [
  [/\bfetch\s*\(/, 'fetch() — GWYT makes no network requests'],
  [/XMLHttpRequest/, 'XMLHttpRequest — GWYT makes no network requests'],
  [/\beval\s*\(/, 'eval() — remote/dynamic code is not allowed'],
  [/new\s+Function\s*\(/, 'new Function() — remote/dynamic code is not allowed'],
  [/document\.cookie/, 'document.cookie — GWYT never reads cookies'],
  [/sendBeacon/, 'sendBeacon — GWYT has no telemetry'],
  [/<script[^>]+src=["']https?:/i, 'remote script tag']
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const sourceFiles = walk(path.join(EXT, 'src')).filter((file) => /\.(js|css|html|json)$/.test(file));
for (const file of sourceFiles) {
  const text = readFileSync(file, 'utf8');
  const relative = path.relative(EXT, file);
  for (const [pattern, label] of FORBIDDEN) {
    if (pattern.test(text)) problems.push(`${relative}: ${label}`);
  }
  if (/https?:\/\//.test(text) && !/docs|developers\.google|github\.com|youtube\.com/i.test(text)) {
    notes.push(`${relative}: contains an absolute URL — confirm it is documentation only`);
  }
}

const popupHtml = readFileSync(path.join(EXT, 'src/popup/popup.html'), 'utf8');
for (const match of popupHtml.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const target = match[1];
  if (/^https?:/.test(target)) problems.push(`popup.html loads a remote asset: ${target}`);
  else if (!existsSync(path.join(EXT, 'src/popup', target))) problems.push(`popup.html references missing: ${target}`);
}

/* ------------------------------------------------------------------ exit -- */

if (notes.length) {
  console.log('notes:');
  for (const note of notes) console.log('  · ' + note);
}

if (problems.length) {
  console.error('build check failed:');
  for (const problem of problems) console.error('  ✗ ' + problem);
  process.exit(1);
}

console.log(`build check passed · GWYT ${manifest.version} · ${sourceFiles.length} source files`);
if (CHECK_ONLY) process.exit(0);

/* ---------------------------------------------------------------- package -- */

const outDir = path.join(DIST, `gwyt-v${manifest.version}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(EXT, outDir, { recursive: true });

const packaged = walk(outDir).sort();
const entries = packaged.map((file) => {
  const name = path.relative(outDir, file).split(path.sep).join('/');
  const data = readFileSync(file);
  return { name, data, deflated: deflateRawSync(data, { level: 9 }) };
});

const DOS_DATE = 0x0021; // 1980-01-01
const DOS_TIME = 0x0000;

function crc32(buffer) {
  const table = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  let crc = 0xffffffff;
  for (const byte of buffer) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const localParts = [];
const centralParts = [];
let offset = 0;

for (const entry of entries) {
  const nameBuffer = Buffer.from(entry.name, 'utf8');
  const crc = crc32(entry.data);
  const useDeflate = entry.deflated.length < entry.data.length;
  const payload = useDeflate ? entry.deflated : entry.data;
  const method = useDeflate ? 8 : 0;

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(DOS_TIME, 10);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(entry.data.length, 22);
  local.writeUInt16LE(nameBuffer.length, 26);
  local.writeUInt16LE(0, 28);

  localParts.push(local, nameBuffer, payload);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt16LE(DOS_TIME, 12);
  central.writeUInt16LE(DOS_DATE, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(entry.data.length, 24);
  central.writeUInt16LE(nameBuffer.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, nameBuffer);

  offset += local.length + nameBuffer.length + payload.length;
}

const centralSize = centralParts.reduce((total, buffer) => total + buffer.length, 0);
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(0, 4);
eocd.writeUInt16LE(0, 6);
eocd.writeUInt16LE(entries.length, 8);
eocd.writeUInt16LE(entries.length, 10);
eocd.writeUInt32LE(centralSize, 12);
eocd.writeUInt32LE(offset, 16);
eocd.writeUInt16LE(0, 20);

const archive = Buffer.concat([...localParts, ...centralParts, eocd]);
const zipPath = path.join(DIST, `gwyt-v${manifest.version}.zip`);
writeFileSync(zipPath, archive);

const digest = createHash('sha256')
  .update(
    entries.map((entry) => entry.name + ':' + createHash('sha256').update(entry.data).digest('hex')).join('\n')
  )
  .digest('hex');

console.log(`\npackaged ${entries.length} files`);
console.log(`  ${path.relative(ROOT, outDir)}/`);
console.log(`  ${path.relative(ROOT, zipPath)} (${(statSync(zipPath).size / 1024).toFixed(1)} KiB)`);
console.log(`  content sha256 ${digest}`);
