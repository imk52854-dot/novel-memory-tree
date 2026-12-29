import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appDir = join(rootDir, 'app');
const manifestPath = join(appDir, 'manifest.json');
const distDir = join(rootDir, 'dist');
const siteDir = join(distDir, 'site');

function sha256File(p) {
  return createHash('sha256').update(readFileSync(p)).digest('hex');
}

// Pure JS deterministic ZIP writer (ZIP_STORED, POSIX paths, zero external tools)
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function collectFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const full = join(dir, name);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) throw new Error(`Symlinks are not allowed: ${full}`);
    if (st.isDirectory()) out.push(...collectFiles(full, base));
    else if (st.isFile()) out.push({ full, rel: relative(base, full).replace(/\\/g, '/') });
  }
  return out;
}

function createZip(sourceDir, outFile) {
  const files = collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  // Fixed DOS timestamp: 2026-01-01 00:00:00
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const f of files) {
    const nameBuf = Buffer.from(f.rel, 'utf8');
    const data = readFileSync(f.full);
    const crc = crc32(data);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // UTF-8
    lh.writeUInt16LE(0, 8); // stored
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, data);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE((3 << 8) | 20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  writeFileSync(outFile, Buffer.concat([...localParts, centralBuf, eocd]));
}

// Allow GitHub Actions / CLI override of public base URL, e.g. https://user.github.io/novel-memory-tree/
const baseUrlEnv = process.env.SITE_BASE_URL || '';

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (baseUrlEnv) {
  const normalized = baseUrlEnv.endsWith('/') ? baseUrlEnv : `${baseUrlEnv}/`;
  manifest.update = { url: `${normalized}manifest.json` };
}

const iconFile = join(appDir, manifest.icon.path);
if (!existsSync(iconFile)) throw new Error('Missing app/icon.png');
manifest.icon.sha256 = sha256File(iconFile);
delete manifest.package; // package block must NEVER be inside app/manifest.json
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

rmSync(distDir, { recursive: true, force: true });
const relDir = join(siteDir, 'releases', manifest.version);
mkdirSync(relDir, { recursive: true });

const pkgName = `novel-memory-tree-${manifest.version}.miniapp`;
const pkgPath = join(relDir, pkgName);
createZip(appDir, pkgPath);
copyFileSync(iconFile, join(siteDir, manifest.icon.path));

const updateUrl = new URL(manifest.update.url);
const baseDirUrl = new URL('.', updateUrl);
const distManifest = {
  ...manifest,
  package: {
    url: new URL(`releases/${manifest.version}/${pkgName}`, baseDirUrl).href,
    iconUrl: new URL(manifest.icon.path, baseDirUrl).href,
    sha256: sha256File(pkgPath),
    size: statSync(pkgPath).size,
  },
};
writeFileSync(join(siteDir, 'manifest.json'), JSON.stringify(distManifest, null, 2) + '\n', 'utf8');

// Landing page for GitHub Pages visitors
writeFileSync(
  join(siteDir, 'index.html'),
  `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${manifest.name.zh} · Cherry Studio MiniApp</title><style>
body{margin:0;background:#f7f8fa;color:#18181b;font:15px/1.65 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;padding:36px 18px}
.box{max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e6e8ec;border-radius:16px;padding:28px;box-shadow:0 6px 24px rgba(15,23,42,.06)}
.head{display:flex;align-items:center;gap:14px;margin-bottom:14px}
img{width:64px;height:64px;border-radius:14px;border:1px solid #eee}
h1{margin:0;font-size:22px}
.sub{color:#71717a;font-size:13px}
pre{background:#f3f4f6;padding:12px 14px;border-radius:10px;overflow-x:auto;border:1px solid #e6e8ec;color:#18181b}
.btn{display:inline-block;margin-top:8px;padding:9px 18px;border-radius:10px;background:#18181b;color:#fff;text-decoration:none;font-weight:600}
</style></head><body><div class="box">
<div class="head"><img src="./icon.png" alt=""><div><h1>${manifest.name.zh} <span class="sub">v${manifest.version}</span></h1><div class="sub">${manifest.description.zh}</div></div></div>
<p><b>在 Cherry Studio（电脑端 / 安卓 / iOS 手机端）一键安装：</b></p>
<p>打开 Cherry Studio → <b>小程序 (Mini Apps)</b> → <b>从 URL 安装</b>，粘贴以下链接：</p>
<pre>${distManifest.update.url}</pre>
<a class="btn" href="./releases/${manifest.version}/${pkgName}">或直接下载 .miniapp 本地安装包</a>
</div></body></html>`,
  'utf8'
);

console.log('BUILD_OK', pkgName, 'SIZE=' + distManifest.package.size, 'SHA256=' + distManifest.package.sha256);
