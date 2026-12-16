// Mandi Desk AP for Windows and Mac: the same tested web app, served from inside the app (works offline),
// in its own window. Live prices and accounts come from the same Supabase database as the phone app.
const { app, BrowserWindow, protocol, net, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "app");
const HOME = "app://mandi/index.html";

// app:// behaves like a normal secure web origin: storage (login), fetch and offline cache work.
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, allowServiceWorkers: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

function serve(request) {
  const { pathname } = new URL(request.url);
  const file = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
  if (!file.startsWith(ROOT)) return new Response("Not found", { status: 404 });     // no ../ outside the app
  return net.fetch(pathToFileURL(file).toString());
}

function openOutside(url) {
  if (/^(https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url);                    // WhatsApp, e-mail, phone
}

function createWindow() {
  const win = new BrowserWindow({
    width: 460, height: 900, minWidth: 360, minHeight: 600, backgroundColor: "#F3E6C8",
    title: "Mandi Desk AP", autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("app://mandi/")) { e.preventDefault(); openOutside(url); } });
  win.once("ready-to-show", () => win.show());
  win.loadURL(HOME);
  return win;
}

app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.whenReady().then(() => {
  protocol.handle("app", serve);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
