const { app, BrowserWindow, Menu, Tray, nativeImage, shell, dialog } = require('electron');
const { spawn } = require('node:child_process');
const { openSync, closeSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { loginControl } = require('./startup.cjs');

const { data, port, profile, mode } = require('../server/runtime.cjs').runtime();
const address = 'http://127.0.0.1:' + port;
const releasePage = 'https://github.com/cocoyiyi88/charisna-smart-bot/releases';
async function workerMatches() {
  let response;
  try {response=await fetch(address+'/api/health',{signal:AbortSignal.timeout(1500)});}
  catch {return false;}
  if (!response.ok || (await response.json()).profile!==profile) {
    throw new Error('Port digunakan worker dari versi atau profil lain. Tutup worker lama sebelum membuka dashboard ini.');
  }
  return true;
}
let window, tray;
const startup=loginControl(app,{platform:process.platform,mode,portable:!!process.env.PORTABLE_EXECUTABLE_FILE});

async function ensureServer() {
  if (await workerMatches()) return;
  mkdirSync(data,{recursive:true});
  const log = openSync(path.join(data,'worker.log'),'a');
  try {
    const worker = spawn(process.execPath,[path.join(app.getAppPath(),'server','watchdog.mjs')],{
      cwd:path.dirname(process.execPath),
      detached:true,
      windowsHide:true,
      stdio:['ignore',log,log],
      env:{...process.env,ELECTRON_RUN_AS_NODE:'1',CHARISNA_DATA:data,CHARISNA_WEB:path.join(app.getAppPath(),'dist')}
    });
    worker.on('error',error=>console.error(error.message));
    worker.unref();
  } finally { closeSync(log); }
  for (let attempt=0;attempt<40;attempt++) {
    await new Promise(resolve=>setTimeout(resolve,250));
    if (await workerMatches()) return;
  }
  throw new Error('Server tidak dapat dijalankan. Periksa worker.log.');
}
async function openDashboard() {
  if (window) {window.show();window.focus();return;}
  await ensureServer();
  Menu.setApplicationMenu(null);
  window=new BrowserWindow({
    width:1200,height:800,minWidth:460,
    title:'Charisna Smart Bot',
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}
  });
  window.webContents.setWindowOpenHandler(({url})=>{
    if (url===releasePage) void shell.openExternal(releasePage).catch(error=>console.error(error.message));
    return {action:'deny'};
  });
  window.webContents.on('will-navigate',(event,url)=>{if (new URL(url).origin!==address) event.preventDefault();});
  window.on('closed',()=>{window=null;});
  await window.loadURL(address);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>void openDashboard().catch(error=>console.error(error.message)));
  app.on('window-all-closed',()=>{if (!tray) app.quit();});
  app.whenReady().then(async()=>{
    const icon=nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));
    tray=new Tray(icon.resize({width:16,height:16}));
    tray.setToolTip('Charisna Smart Bot');
    function trayMenu() {
      tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Buka dashboard',click:()=>void openDashboard().catch(error=>console.error(error.message))},
      {label:'Buka di browser',click:()=>void shell.openExternal(address)},
      ...(startup?[{label:'Jalankan saat masuk Windows',type:'checkbox',checked:startup.enabled(),click:item=>{
        try {startup.set(item.checked);}
        catch {dialog.showErrorBox('Startup Windows','Pengaturan startup tidak dapat disimpan.');}
        trayMenu();
      }}]:[]),
      {label:'Keluar dari dashboard',click:()=>app.quit()}
      ]));
    }
    trayMenu();
    tray.on('double-click',()=>void openDashboard().catch(error=>console.error(error.message)));
    if (process.argv.includes('--startup-minimized')) await ensureServer();
    else await openDashboard();
  }).catch(error=>{require('electron').dialog.showErrorBox('Charisna Smart Bot',error.message);app.quit();});
}
