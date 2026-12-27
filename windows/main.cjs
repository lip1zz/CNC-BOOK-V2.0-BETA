const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const updater = require('./updater.cjs');

// Источник обновлений: развёрнутый сайт в репозитории. Можно переопределить для тестов.
const UPDATE_BASE = process.env.CNC_UPDATE_BASE || 'https://lip1zz.github.io/CNC-BOOK-V2.0-BETA/';
const REPO_URL = 'https://github.com/lip1zz/CNC-BOOK-V2.0-BETA';

const userDataPath = (...parts) => path.join(app.getPath('userData'), ...parts);
const updatedSiteDir = () => userDataPath('site-update');
const markerFile = () => path.join(updatedSiteDir(), '.complete');

let win = null;
let updateBusy = null;
let updateUpgradedToExplicit = false;

function readMarker() {
  try {
    return JSON.parse(fs.readFileSync(markerFile(), 'utf8'));
  } catch (e) {
    return null;
  }
}

// Обновление считается установленным, только если на месте все файлы сайта
// и его версия новее установленного приложения (иначе встроенный сайт свежее).
function updateReady() {
  if (!updater.isUpdateComplete(updatedSiteDir())) return false;
  const marker = readMarker();
  return Boolean(marker && marker.version && updater.compareVersions(marker.version, app.getVersion()) > 0);
}

function readInstalledVersion() {
  if (!updateReady()) return app.getVersion();
  const marker = readMarker();
  return marker && marker.version ? marker.version : app.getVersion();
}

function currentSiteDir() {
  return updateReady() ? updatedSiteDir() : path.join(__dirname, 'site');
}

// Неполное обновление (например, после сбоя) удаляем: приложение вернётся к встроенной версии.
function cleanBrokenUpdate() {
  const dir = updatedSiteDir();
  if (fs.existsSync(dir) && !updateReady()) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* занято — просто игнорируем */ }
  }
}

function windowAlive() {
  return Boolean(win) && !win.isDestroyed();
}

function loadSite() {
  if (!windowAlive()) return;
  win.loadFile(path.join(currentSiteDir(), 'index.html'));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 360,
    minHeight: 560,
    autoHideMenuBar: true,
    backgroundColor: '#0b111a',
    title: 'CNC-BOOK',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.on('closed', () => { win = null; });
  loadSite();
  win.webContents.on('did-finish-load', () => {
    if (windowAlive()) win.webContents.insertCSS('#installBtn,#iosHelp{display:none!important}');
  });
}

function messageBox(options) {
  if (!windowAlive()) return Promise.resolve({ response: 1 });
  return dialog.showMessageBox(win, options);
}

function checkForUpdates(options = {}) {
  const silent = options.silent === true;
  if (updateBusy) {
    // Пользователь нажал «Проверить обновления», пока идёт тихая проверка:
    // показываем результат этой проверки, а не глотаем его.
    if (!silent) updateUpgradedToExplicit = true;
    return updateBusy;
  }
  updateUpgradedToExplicit = false;
  updateBusy = doCheckForUpdates(silent).finally(() => { updateBusy = null; });
  return updateBusy;
}

async function doCheckForUpdates(silent = false) {
  const isSilent = () => silent && !updateUpgradedToExplicit;
  let remote;
  try {
    remote = await updater.fetchManifest(UPDATE_BASE);
  } catch (err) {
    if (!isSilent()) {
      await messageBox({
        type: 'warning',
        title: 'Проверка обновлений',
        message: 'Не удалось проверить обновления',
        detail: 'Нет подключения к интернету или репозиторий недоступен.\n' + String(err.message || err)
      });
    }
    return;
  }

  const local = readInstalledVersion();
  if (updater.compareVersions(remote.version, local) <= 0) {
    if (!isSilent()) {
      await messageBox({ type: 'info', title: 'Проверка обновлений', message: 'Установлена последняя версия', detail: 'Версия ' + local + '.' });
    }
    return;
  }

  const { response } = await messageBox({
    type: 'info',
    title: 'Доступно обновление',
    buttons: ['Обновить', 'Позже'],
    defaultId: 0,
    cancelId: 1,
    message: `Доступна новая версия ${remote.version} (установлена ${local}).`,
    detail: (remote.notes ? remote.notes + '\n\n' : '') + 'Обновление загрузится из репозитория CNC-BOOK.'
  });
  if (response !== 0) return;
  await applyUpdate(remote.version);
}

async function applyUpdate(version) {
  const tmp = userDataPath('site-update-tmp');
  const dest = updatedSiteDir();
  const backup = dest + '.bak';
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
    await updater.downloadSite(UPDATE_BASE, tmp);
    fs.writeFileSync(path.join(tmp, '.complete'), JSON.stringify({ version, updatedAt: new Date().toISOString() }, null, 2));

    fs.rmSync(backup, { recursive: true, force: true });
    if (fs.existsSync(dest)) fs.renameSync(dest, backup);
    try {
      fs.renameSync(tmp, dest);
      fs.rmSync(backup, { recursive: true, force: true });
    } catch (err) {
      fs.rmSync(dest, { recursive: true, force: true });
      if (fs.existsSync(backup)) fs.renameSync(backup, dest);
      throw err;
    }
  } catch (err) {
    fs.rmSync(tmp, { recursive: true, force: true });
    await messageBox({
      type: 'error',
      title: 'Обновление',
      message: 'Не удалось установить обновление',
      detail: String(err.message || err)
    });
    return;
  }

  buildMenu();
  await messageBox({
    type: 'info',
    title: 'Обновление установлено',
    message: 'CNC-BOOK обновлён до версии ' + version,
    buttons: ['Перезагрузить']
  });
  loadSite();
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Приложение',
      submenu: [
        { role: 'quit', label: 'Выход' }
      ]
    },
    {
      label: 'Вид',
      submenu: [
        { role: 'reload', label: 'Перезагрузить' },
        { role: 'toggleDevTools', label: 'Инструменты разработчика' },
        { role: 'zoomIn', label: 'Увеличить' },
        { role: 'zoomOut', label: 'Уменьшить' },
        { role: 'resetZoom', label: 'Обычный масштаб' },
        { role: 'togglefullscreen', label: 'Полный экран' }
      ]
    },
    {
      label: 'Справка',
      submenu: [
        { label: 'Проверить обновления', accelerator: 'CmdOrCtrl+U', click: () => { checkForUpdates().catch(() => {}); } },
        { type: 'separator' },
        { label: 'Версия ' + readInstalledVersion(), enabled: false },
        { label: 'Открыть репозиторий', click: () => { shell.openExternal(REPO_URL); } }
      ]
    }
  ]));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (windowAlive()) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    cleanBrokenUpdate();
    createWindow();
    buildMenu();
    setTimeout(() => {
      if (windowAlive()) checkForUpdates({ silent: true }).catch(() => {});
    }, 4000);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
