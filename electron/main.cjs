const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.gear95.pdfeditor');
}

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    title: 'Gear95 - PDF Editor',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#0F172A',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Remove the default top file menu completely for a clean native look
  Menu.setApplicationMenu(null);
  mainWindow.setMenuBarVisibility(false);

  const devUrl = process.env.GEAR95_DEV_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Allow Firebase/Google OAuth & Razorpay popups in-app; open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      /^https:\/\/(gear95\.firebaseapp\.com|accounts\.google\.com|checkout\.razorpay\.com|api\.razorpay\.com)\b/i.test(
        url
      )
    ) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          parent: mainWindow,
        },
      };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
}

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
