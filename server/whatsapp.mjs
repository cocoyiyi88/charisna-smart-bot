import { photoLimit } from './whatsapp-photos.mjs';

export function createWhatsApp(directory, handleCommand, handlePhoto) {
  let socket, timer, retries = 0, generation = 0;
  let downloading=0;
  const provider = {
    status: 'disconnected',
    qr: null,
    lastConnected: null,
    get connected() { return this.status === 'connected'; },
    async connect() {
      if (['connected','connecting','reconnecting','qr'].includes(this.status)) return;
      this.status = 'connecting';
      const attempt = ++generation;
      try {
        const { default: makeSocket, useMultiFileAuthState, DisconnectReason, downloadContentFromMessage } = await import('@whiskeysockets/baileys');
        const { state, saveCreds } = await useMultiFileAuthState(directory);
        if (attempt !== generation) return;
        const silent = { level:'silent', trace(){}, debug(){}, info(){}, warn(){}, error(){}, fatal(){}, child(){return this;} };
        socket = makeSocket({ auth: state, logger: silent, markOnlineOnConnect:false });
        const current = socket;
        socket.ev.on('messages.upsert', ({type,messages}) => {
          if (type!=='notify' || socket!==current || !handleCommand) return;
          for (const message of messages) {
            const key=message.key;
            if (!key.remoteJid?.endsWith('@g.us') || !key.participant || key.fromMe) continue;
            const image=message.message?.imageMessage;
            if (image && handlePhoto) {
              if (downloading>=2 || Number(image.fileLength || 0)>photoLimit) continue;
              downloading++;
              const event={id:key.id,group:key.remoteJid,sender:key.participant,caption:image.caption,mime:image.mimetype,
                sentAt:Number(message.messageTimestamp)*1000};
              void handlePhoto(event,async()=>{
                if (current!==socket) return null;
                const stream=await downloadContentFromMessage(image,'image',{options:{signal:AbortSignal.timeout(12000)}});
                const chunks=[];
                let bytes=0;
                for await (const chunk of stream) {
                  bytes+=chunk.length;
                  if (bytes>photoLimit || current!==socket) return null;
                  chunks.push(chunk);
                }
                return Buffer.concat(chunks,bytes);
              }).catch(()=>{}).finally(()=>{downloading--;});
              continue;
            }
            const text=message.message?.conversation || message.message?.extendedTextMessage?.text || '';
            try {
              const answer=handleCommand({id:key.id,group:key.remoteJid,sender:key.participant,text,fromMe:key.fromMe});
              if (answer) void current.sendMessage(key.remoteJid,{text:answer}).catch(()=>{});
            } catch {
              // Do not log group content or WhatsApp identifiers.
            }
          }
        });
        socket.ev.on('creds.update', () => {
          if (socket === current && attempt === generation) saveCreds().catch(() => { this.status='error'; });
        });
        socket.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {
          if (socket !== current || attempt !== generation) return;
          if (qr) { this.qr=qr; this.status='qr'; }
          if (connection === 'open') {
            retries=0;
            this.status='connected';
            this.qr=null;
            this.lastConnected=Date.now();
          }
          if (connection === 'close') {
            this.qr=null;
            socket=null;
            if (lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut) {
              this.status='authentication';
              return;
            }
            this.status='reconnecting';
            timer=setTimeout(() => { this.status='disconnected'; void this.connect(); }, Math.min(120_000, 2000*2**retries++));
          }
        });
      } catch {
        this.status='error';
      }
    },
    stop() {
      generation++;
      clearTimeout(timer);
      const current=socket;
      socket=null;
      current?.end();
      this.qr=null;
      this.status='disconnected';
    },
    async listGroups() {
      if (!this.connected) throw new Error('Hubungkan WhatsApp terlebih dahulu.');
      return Object.values(await socket.groupFetchAllParticipating()).map(group => ({
        id:group.id, name:group.subject || group.id
      }));
    },
    async send(id,text,attachment) {
      if (!this.connected) throw new Error('WhatsApp terputus.');
      if (!attachment) await socket.sendMessage(id,{text});
      else if (attachment.mime==='application/pdf') {
        await socket.sendMessage(id,{document:Buffer.from(attachment.content),mimetype:attachment.mime,fileName:attachment.name,caption:text});
      } else {
        await socket.sendMessage(id,{image:Buffer.from(attachment.content),mimetype:attachment.mime,caption:text});
      }
    }
  };
  return provider;
}
