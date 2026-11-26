/**
 * MiniTax Lite V1.0 — Mobile Shop Edition
 * Production Windows Desktop Electron Main Process & Preload Bridge
 *
 * Canonical Portable Directory Resolution:
 * Resolves process.env.PORTABLE_EXECUTABLE_DIR (set by electron-builder portable target)
 * so UserData/Profiles/Default/Data/minitax.db is NEVER stored inside %TEMP% extraction directories.
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

function resolvePortableRootDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.resolve(process.env.PORTABLE_EXECUTABLE_DIR, '..');
  }
  return path.resolve(path.dirname(process.execPath), '..');
}

function ensureCanonicalDirectories(rootDir) {
  const dirs = [
    path.join(rootDir, 'UserData', 'Profiles', 'Default', 'Data'),
    path.join(rootDir, 'UserData', 'Profiles', 'Default', 'Documents'),
    path.join(rootDir, 'UserData', 'Profiles', 'Default', 'PurchaseAttachments'),
    path.join(rootDir, 'UserData', 'Profiles', 'Default', 'Assets'),
    path.join(rootDir, 'UserData', 'Profiles', 'Default', 'Templates'),
    path.join(rootDir, 'UserData', 'Profiles', 'Default', 'Reports'),
    path.join(rootDir, 'Backup'),
    path.join(rootDir, 'Recovery'),
    path.join(rootDir, 'Logs'),
  ];
  for (const d of dirs) {
    fs.mkdirSync(d, { recursive: true });
  }
}

let mainWindow = null;

function createMainWindow() {
  const rootDir = resolvePortableRootDir();
  ensureCanonicalDirectories(rootDir);

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    title: 'MiniTax Lite V1.0 — Mobile Shop Edition',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

// Single instance lock to prevent multiple uncontrolled writer processes on the same SQLite profile
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createMainWindow();
  });
}

ipcMain.handle('minitax:printToPDF', async (_event, options) => {
  if (!mainWindow) throw new Error('ไม่สามารถสร้างไฟล์ PDF ได้');
  const pdfBuffer = await mainWindow.webContents.printToPDF({
    pageSize: 'A4',
    printBackground: true,
    landscape: options?.landscape === true,
  });
  return pdfBuffer;
});

ipcMain.handle('minitax:selectDirectory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
  });
  return result.canceled ? null : result.filePaths[0];
});
