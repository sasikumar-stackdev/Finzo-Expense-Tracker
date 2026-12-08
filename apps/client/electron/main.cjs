const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const isDev = !app.isPackaged && Boolean(process.env.ELECTRON_DEV_URL || process.argv.includes('--dev'));

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 400,
    minHeight: 640,
    title: 'Fynvo',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (process.env.ELECTRON_DEV_URL) {
    mainWindow.loadURL(process.env.ELECTRON_DEV_URL);
  } else if (!app.isPackaged && process.argv.includes('--dev')) {
    mainWindow.loadURL('http://localhost:4200');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'fynvo-client', 'index.html'));
  }
}

ipcMain.handle('fynvo:save-file', async (_event, payload) => {
  const { defaultPath, filters, content, encoding = 'utf8' } = payload;
  const result = await dialog.showSaveDialog({
    defaultPath,
    filters: filters || [{ name: 'All Files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePath) {
    return { saved: false };
  }
  const data = encoding === 'base64' ? Buffer.from(content, 'base64') : content;
  await fs.writeFile(result.filePath, data, encoding === 'base64' ? undefined : 'utf8');
  return { saved: true, filePath: result.filePath };
});

ipcMain.handle('fynvo:open-file', async (_event, payload) => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: payload?.filters || [{ name: 'JSON Backup', extensions: ['json'] }]
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  const content = await fs.readFile(result.filePaths[0], 'utf8');
  return { canceled: false, filePath: result.filePaths[0], content };
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
