// CNC-BOOK updater: checks the repository and downloads the latest site files.
// Pure Node module (no Electron) so it can be tested separately.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const SITE_FILES = [
  'index.html', 'app.js', 'data.js', 'calc.js', 'styles.css', 'manifest.json',
  'icon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png'
];

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

function fetchBuffer(url, timeout = 20000, redirects = 5) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(String(url));
    } catch (e) {
      reject(new Error('Некорректный URL: ' + url));
      return;
    }
    const mod = target.protocol === 'https:' ? https : http;
    const req = mod.get(target, { headers: { 'User-Agent': 'CNC-BOOK-updater' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects <= 0) {
          reject(new Error('Слишком много редиректов: ' + url));
          return;
        }
        const next = new URL(res.headers.location, target);
        if (target.protocol === 'https:' && next.protocol !== 'https:') {
          reject(new Error('Запрещён редирект с HTTPS на ' + next.protocol));
          return;
        }
        if (target.protocol === 'https:' && next.origin !== target.origin) {
          reject(new Error('Запрещён редирект на другой домен: ' + next.origin));
          return;
        }
        resolve(fetchBuffer(next.toString(), timeout, redirects - 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode + ': ' + url));
        return;
      }
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
      res.on('close', () => {
        if (!res.complete) reject(new Error('Соединение прервано: ' + url));
      });
    });
    req.on('error', reject);
    req.setTimeout(timeout, () => req.destroy(new Error('Таймаут загрузки: ' + url)));
  });
}

function splitVersion(value) {
  const raw = String(value || '').trim().replace(/^v/i, '').split('+')[0];
  const dash = raw.indexOf('-');
  const core = dash === -1 ? raw : raw.slice(0, dash);
  const pre = dash === -1 ? '' : raw.slice(dash + 1);
  const nums = core.split('.').map((part) => parseInt(part, 10) || 0);
  return { nums, pre };
}

function parseVersion(value) {
  return splitVersion(value).nums;
}

function compareVersions(a, b) {
  const va = splitVersion(a);
  const vb = splitVersion(b);
  const length = Math.max(va.nums.length, vb.nums.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (va.nums[i] || 0) - (vb.nums[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  // Предрелиз (2.0.2-beta) ниже релиза (2.0.2).
  if (va.pre && !vb.pre) return -1;
  if (!va.pre && vb.pre) return 1;
  if (va.pre !== vb.pre) return va.pre > vb.pre ? 1 : -1;
  return 0;
}

async function fetchManifest(baseUrl) {
  const base = String(baseUrl).replace(/\/?$/, '/');
  const buf = await fetchBuffer(base + 'version.json?ts=' + Date.now());
  let data;
  try {
    data = JSON.parse(buf.toString('utf8'));
  } catch (e) {
    throw new Error('version.json повреждён: ' + e.message);
  }
  if (!data.version) throw new Error('В version.json нет поля version');
  return data;
}

async function downloadSite(baseUrl, destDir, files = SITE_FILES) {  const base = String(baseUrl).replace(/\/?$/, '/');
  const ts = Date.now(); // один момент времени на все файлы, чтобы не смешать версии
  fs.mkdirSync(destDir, { recursive: true });
  const saved = [];
  for (const name of files) {
    if (path.basename(name) !== name) throw new Error('Недопустимое имя файла: ' + name);
    const buf = await fetchBuffer(base + name + '?ts=' + ts);
    if (!buf.length) throw new Error('Пустой файл: ' + name);
    if (name === 'manifest.json') JSON.parse(buf.toString('utf8'));
    if (name.endsWith('.png') && !buf.slice(0, 4).equals(PNG_SIGNATURE)) throw new Error('Файл не является PNG: ' + name);
    fs.writeFileSync(path.join(destDir, name), buf);
    saved.push(name);
  }

  const index = fs.readFileSync(path.join(destDir, 'index.html'), 'utf8');
  if (!/<html[\s>]/i.test(index) || !/app\.js/.test(index)) throw new Error('index.html выглядит повреждённым');
  const app = fs.readFileSync(path.join(destDir, 'app.js'), 'utf8');
  if (app.length < 1000 || !/function/.test(app)) throw new Error('app.js выглядит повреждённым');
  return saved;
}

// Обновление считается установленным, только если на месте все файлы сайта.
function isUpdateComplete(dir) {
  try {
    if (!fs.existsSync(path.join(dir, '.complete'))) return false;
    return SITE_FILES.every((name) => fs.existsSync(path.join(dir, name)));
  } catch (e) {
    return false;
  }
}

module.exports = { SITE_FILES, fetchBuffer, fetchManifest, downloadSite, compareVersions, parseVersion, isUpdateComplete };