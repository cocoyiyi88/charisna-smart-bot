import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { photoLimit } from './whatsapp-photos.mjs';

function maskPhoneJid(raw) {
  const digits = String(raw || '').split(':')[0].split('@')[0].replace(/\D/g, '');
  if (digits.length < 6) return digits ? '***' : null;
  return digits.slice(0, 4) + '****' + digits.slice(-3);
}

function readMaskedCredsNumber(directory) {
  try {
    const file = join(directory, 'creds.json');
    if (!existsSync(file)) return null;
    const creds = JSON.parse(readFileSync(file, 'utf8'));
    return maskPhoneJid(creds?.me?.id);
  } catch {
    return null;
  }
}

function normalizeJid(jid) {
  if (typeof jid !== 'string' || !jid) return '';
  return jid.replace(/:\d+(?=@)/, '');
}

async function resolveSenders(currentSocket, key) {
  const list = [];
  for (const candidate of [key?.participant, key?.participantAlt]) {
    const normalized = normalizeJid(candidate);
    if (normalized && !list.includes(normalized)) list.push(normalized);
  }
  const lid = list.find(id => id.endsWith('@lid'));
  if (lid && !list.some(id => id.endsWith('@s.whatsapp.net'))) {
    try {
      const pn = await currentSocket?.signalRepository?.lidMapping?.getPNForLID?.(lid);
      const normalized = normalizeJid(pn);
      if (normalized && !list.includes(normalized)) list.push(normalized);
    } catch {
      // Ignore missing LID mapping.
    }
  }
  return list;
}

export function createWhatsApp(directory, handleCommand, handlePhoto, options = {}) {
  const deliveryMode = options.deliveryMode ?? 'pairing';
  if (!['pairing', 'live'].includes(deliveryMode)) {
    throw new Error('Mode pengiriman WhatsApp tidak valid.');
  }
  const canSend = deliveryMode === 'live';
  const pairingOnly = !canSend;
  const loadBaileys = options.loadBaileys || (() => import('@whiskeysockets/baileys'));
  const reconnectDelay = options.reconnectDelay || (count => Math.min(120_000, 2000 * 2 ** count));

  let socket, timer, retries = 0, generation = 0;
  let downloading = 0, sendCalls = 0, reconnectCount = 0;
  let maskedNumber = readMaskedCredsNumber(directory);
  const connectionEvents = [];
  const onStatus = typeof options.onStatus === 'function' ? options.onStatus : null;
  const isPaused = typeof options.isPaused === 'function' ? options.isPaused : null;
  const onReceipt = typeof options.onReceipt === 'function' ? options.onReceipt : null;

  function recordStatus(nextStatus, detail = '') {
    const prev = provider.status;
    provider.status = nextStatus;
    if (prev !== nextStatus) {
      connectionEvents.unshift({ time: Date.now(), status: nextStatus, detail });
      if (connectionEvents.length > 50) connectionEvents.length = 50;
      if (onStatus) {
        try { onStatus(nextStatus, prev, detail); } catch {}
      }
    }
  }

  function assertSendAllowed() {
    if (pairingOnly || !canSend) {
      throw Object.assign(new Error('Pengiriman WhatsApp diblokir pada mode Pairing Only.'), {
        code: 'PAIRING_ONLY_BLOCKED',
        status: 403
      });
    }
  }

  function assertNotPaused() {
    if (isPaused && isPaused()) {
      throw Object.assign(new Error('Pengiriman ditahan karena jeda global aktif.'), {
        code: 'GLOBAL_PAUSE_ACTIVE',
        status: 409
      });
    }
  }

  async function sendGuarded(targetSocket, jid, payload) {
    assertSendAllowed();
    assertNotPaused();
    if (!targetSocket || !provider.connected) throw new Error('WhatsApp terputus.');
    sendCalls += 1;
    return targetSocket.sendMessage(jid, payload);
  }

  const provider = {
    status: 'disconnected',
    qr: null,
    lastConnected: null,
    get connected() { return this.status === 'connected'; },
    get pairingOnly() { return pairingOnly; },
    get canSend() { return canSend; },
    get sendCalls() { return sendCalls; },
    get reconnectCount() { return reconnectCount; },
    get maskedNumber() { return maskedNumber || readMaskedCredsNumber(directory); },
    get connectionEvents() { return connectionEvents.slice(); },
    async connect() {
      if (['connected','connecting','reconnecting','qr'].includes(this.status)) return;
      recordStatus('connecting', 'Membuka koneksi WhatsApp');
      const attempt = ++generation;
      try {
        const { default: makeSocket, useMultiFileAuthState, DisconnectReason, downloadContentFromMessage } = await loadBaileys();
        const { state, saveCreds } = await useMultiFileAuthState(directory);
        if (attempt !== generation) return;
        const silent = { level:'silent', trace(){}, debug(){}, info(){}, warn(){}, error(){}, fatal(){}, child(){return this;} };
        socket = makeSocket({ auth: state, logger: silent, markOnlineOnConnect:false });
        if (pairingOnly || !canSend) {
          const blockedSend = async () => { assertSendAllowed(); };
          socket.sendMessage = blockedSend;
          if (typeof socket.relayMessage === 'function') socket.relayMessage = blockedSend;
        }
        const current = socket;
        socket.ev.on('messages.upsert', ({type,messages}) => {
          if (type!=='notify' || socket!==current || pairingOnly || !canSend) return;
          void (async()=>{
            for (const message of messages) {
              if (socket!==current || pairingOnly || !canSend || (isPaused && isPaused())) return;
              const key=message.key;
              if (!key.remoteJid?.endsWith('@g.us') || !key.participant || key.fromMe) continue;
              const senders=await resolveSenders(current,key);
              if (!senders.length || socket!==current || pairingOnly || !canSend || (isPaused && isPaused())) continue;
              const sender=senders[0];
              const content=message.message?.ephemeralMessage?.message || message.message;
              const image=content?.imageMessage;
              if (image && handlePhoto) {
                if (downloading>=2 || Number(image.fileLength || 0)>photoLimit) continue;
                downloading++;
                const event={id:key.id,group:key.remoteJid,sender,senders,caption:image.caption,mime:image.mimetype,
                  sentAt:Number(message.messageTimestamp)*1000};
                void handlePhoto(event,async()=>{
                  if (current!==socket || pairingOnly || !canSend || (isPaused && isPaused())) return null;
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
              if (!handleCommand || (isPaused && isPaused())) continue;
              const text=content?.conversation || content?.extendedTextMessage?.text || '';
              try {
                if (isPaused && isPaused()) continue;
                const answer=handleCommand({id:key.id,group:key.remoteJid,sender,senders,text,fromMe:key.fromMe});
                if (answer && !(isPaused && isPaused())) void sendGuarded(current,key.remoteJid,{text:answer}).catch(()=>{});
              } catch {
                // Do not log group content or WhatsApp identifiers.
              }
            }
          })();
        });
        socket.ev.on('messages.update', updates => {
          if (!onReceipt || !Array.isArray(updates)) return;
          for (const item of updates) {
            const msgId = item?.key?.id;
            const status = Number(item?.update?.status);
            if (msgId && status >= 3) {
              try { onReceipt(String(msgId)); } catch {}
            }
          }
        });
        socket.ev.on('creds.update', () => {
          if (socket === current && attempt === generation) saveCreds().catch(() => { this.status='error'; });
        });
        socket.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {
          if (socket !== current || attempt !== generation) return;
          if (qr) { this.qr=qr; recordStatus('qr', 'Menunggu pemindaian QR'); }
          if (connection === 'open') {
            if (this.lastConnected !== null) reconnectCount += 1;
            retries=0;
            this.qr=null;
            this.lastConnected=Date.now();
            maskedNumber = maskPhoneJid(current?.user?.id) || readMaskedCredsNumber(directory);
            recordStatus('connected', 'Terhubung');
          }
          if (connection === 'close') {
            this.qr=null;
            socket=null;
            if (lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut) {
              recordStatus('authentication', 'Sesi keluar, perlu taut ulang');
              return;
            }
            recordStatus('reconnecting', 'Terputus sementara, menyambung ulang');
            timer=setTimeout(() => { this.status='disconnected'; void this.connect(); }, reconnectDelay(retries++));
          }
        });
      } catch {
        recordStatus('error', 'Koneksi gagal');
      }
    },
    stop() {
      generation++;
      clearTimeout(timer);
      const current=socket;
      socket=null;
      current?.end();
      this.qr=null;
      recordStatus('disconnected', 'Dihentikan');
    },
    async reconnect() {
      this.stop();
      reconnectCount += 1;
      await this.connect();
    },
    async listGroups() {
      if (!this.connected) throw new Error('Hubungkan WhatsApp terlebih dahulu.');
      return Object.values(await socket.groupFetchAllParticipating()).map(group => ({
        id:group.id, name:group.subject || group.id
      }));
    },
    async send(id,text,attachment,{mentions=[]}={}) {
      assertSendAllowed();
      assertNotPaused();
      if (!this.connected) throw new Error('WhatsApp terputus.');
      let payload;
      if (!attachment) payload={text};
      else if (attachment.mime==='application/pdf') {
        payload={document:Buffer.from(attachment.content),mimetype:attachment.mime,fileName:attachment.name,caption:text};
      } else {
        payload={image:Buffer.from(attachment.content),mimetype:attachment.mime,caption:text};
      }
      if (mentions.length) payload.mentions=mentions;
      return await sendGuarded(socket,id,payload);
    }
  };
  return provider;
}
