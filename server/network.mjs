import { createServer } from 'node:https';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { readFileSync } from 'node:fs';
import QRCode from 'qrcode';

export function validateNetworkCertificate(cert,name,now=Date.now()) {
  const from=Date.parse(cert.validFrom);
  const until=Date.parse(cert.validTo);
  if (!Number.isFinite(from) || !Number.isFinite(until) || now<from || now>=until) {
    throw new Error('Sertifikat HTTPS di luar masa berlaku.');
  }
  const match=isIP(name)?cert.checkIP(name):cert.checkHost(name,{subject:'never',wildcards:false});
  if (!match) throw new Error('Sertifikat HTTPS tidak mencakup nama atau IP dashboard.');
}
export function networkDashboard(env=process.env) {
  const bind=env.CHARISNA_NETWORK_IP;
  if (!bind) return null;
  const match=/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(bind);
  const [,a,b]=match?.map(Number) ?? [];
  const privateNetwork=a===10 || (a===172 && b>=16 && b<=31) || (a===192 && b===168);
  const tailnet=a===100 && b>=64 && b<=127;
  const assigned=Object.values(networkInterfaces()).flat().some(item=>item?.family==='IPv4' && item.address===bind);
  if ((!privateNetwork&&!tailnet)||!assigned) throw new Error('Pilih alamat LAN atau Tailscale yang terpasang pada laptop.');
  const port=Number(env.CHARISNA_NETWORK_PORT || 44317);
  if (!Number.isInteger(port)||port<1024||port>65535) throw new Error('Port jaringan tidak valid.');
  const name=env.CHARISNA_NETWORK_NAME || bind;
  if (!/^[\w.-]+$/.test(name)) throw new Error('Nama jaringan tidak valid.');
  const url='https://'+name+':'+port;
  const tls={key:readFileSync(env.CHARISNA_TLS_KEY),cert:readFileSync(env.CHARISNA_TLS_CERT),minVersion:'TLSv1.2'};
  const certificate=new X509Certificate(tls.cert);
  validateNetworkCertificate(certificate,name);
  if (!certificate.checkPrivateKey(createPrivateKey(tls.key))) throw new Error('Kunci privat tidak cocok dengan sertifikat HTTPS.');
  let qr;
  return {
    url, bind,
    async details() { qr ??=await QRCode.toDataURL(url); return {url,bind,qr}; },
    listen(handler) {
      const server=createServer(tls,(request,response)=>handler(request,response,url,false));
      server.on('error',error=>console.error('Akses jaringan gagal:',error.code || error.name));
      server.listen(port,bind);
      return server;
    }
  };
}
