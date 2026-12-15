// Opens the Andhra Pradesh Sell Now or Store? mandi desk in its own window.
// Change APP_URL if your Streamlit link is different.
const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const APP_URL = 'https://sell-now-or-store-andhra.streamlit.app';

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 420, minHeight: 600,
    title: 'Mandi Desk AP - Sell Now or Store?', backgroundColor: '#1F3B2D',
    icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
  });
  win.loadURL(APP_URL);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('did-fail-load', (_e, _code, _desc, _url, isMain) => {
    if (isMain) win.loadURL('data:text/html,' + encodeURIComponent(
      '<body style="font-family:sans-serif;padding:40px;color:#1F3D2B"><h2>No internet</h2>' +
      '<p>Sell Now or Store needs the internet to get the forecast.</p><p><a href="' + APP_URL + '">Try again</a></p></body>'));
  });
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
