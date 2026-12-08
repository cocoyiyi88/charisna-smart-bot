const { app, BrowserWindow, Menu, Tray, nativeImage, shell } = require('electron');
const { spawn } = require('node:child_process');
const { openSync, closeSync, mkdirSync } = require('node:fs');
const path = require('node:path');

const { data, port, profile } = require('../server/runtime.cjs').runtime();
const address = 'http://127.0.0.1:' + port;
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
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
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
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Buka dashboard',click:()=>void openDashboard().catch(error=>console.error(error.message))},
      {label:'Buka di browser',click:()=>void shell.openExternal(address)},
      {label:'Keluar dari dashboard',click:()=>app.quit()}
    ]));
    tray.on('double-click',()=>void openDashboard().catch(error=>console.error(error.message)));
    await openDashboard();
  }).catch(error=>{require('electron').dialog.showErrorBox('Charisna Smart Bot',error.message);app.quit();});
}
