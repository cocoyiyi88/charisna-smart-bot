const { createHash } = require('node:crypto');
const { homedir } = require('node:os');
const { join, resolve } = require('node:path');
function runtime(env=process.env) {
  const mode=env.CHARISNA_MODE || 'production';
  if (!['production','mock'].includes(mode)) throw new Error('CHARISNA_MODE harus production atau mock.');
  const parent=env.LOCALAPPDATA || join(homedir(),'.local','share');
  const production=resolve(parent,'CharisnaSmartBot');
  const mock=resolve(parent,'CharisnaSmartBot-Mock');
  const data=resolve(env.CHARISNA_DATA || (mode==='mock'?mock:production));
  const normalize=value=>process.platform==='win32'?value.toLowerCase():value;
  if (normalize(data)===normalize(mode==='mock'?production:mock)) {
    throw new Error('Folder production dan mock harus terpisah.');
  }
  const port=Number(env.CHARISNA_PORT || (mode==='mock'?4318:4317));
  if (!Number.isInteger(port)||port<1||port>65535) throw new Error('Port tidak valid.');
  const rawWhatsApp=env.CHARISNA_REAL_WHATSAPP;
  const whatsappSetting=rawWhatsApp===undefined || rawWhatsApp===''?'0':rawWhatsApp;
  if (!['0','pairing','1'].includes(whatsappSetting)) {
    throw new Error('CHARISNA_REAL_WHATSAPP harus 0, pairing, atau 1.');
  }
  const pairingOnly=whatsappSetting==='pairing';
  const provider=mode==='mock'
    ?(pairingOnly?'mock-pairing':'mock')
    :(pairingOnly?'pairing':whatsappSetting==='1'?'whatsapp':'disabled');
  const sendAllowed=!pairingOnly && (mode==='mock' || whatsappSetting==='1');
  const profile=createHash('sha256').update(JSON.stringify([mode,normalize(data),provider])).digest('hex');
  return { mode,data,port,profile,provider,pairingOnly,sendAllowed };
}
module.exports={runtime};
