const args=['--startup-minimized'];
function loginControl(app,{platform,mode,portable=false}) {
  if (platform!=='win32' || mode!=='production' || portable || !app.isPackaged) return null;
  const enabled=()=>app.getLoginItemSettings({args}).openAtLogin;
  return {
    enabled,
    set(openAtLogin) {
      app.setLoginItemSettings({args,openAtLogin});
      return enabled();
    }
  };
}
module.exports={loginControl};
