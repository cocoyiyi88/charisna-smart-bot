export function createMockWhatsApp({ pairingOnly = false, isPaused = null } = {}) {
  const canSend = !pairingOnly;
  let sendCalls = 0;
  return {
    status:'disconnected', qr:null, lastConnected:null, mock:true,
    get connected() {return this.status==='connected';},
    get pairingOnly() {return pairingOnly;},
    get canSend() {return canSend;},
    get sendCalls() {return sendCalls;},
    async connect() {this.status='connected';this.lastConnected=Date.now();},
    stop() {this.status='disconnected';},
    async listGroups() {
      if (!this.connected) throw new Error('Hubungkan WhatsApp terlebih dahulu.');
      return [{id:'homestay-mock@g.us',name:'Charisna Homestay (mock)'},{id:'uji-mock@g.us',name:'Grup Uji (mock)'}];
    },
    async send() {
      if (pairingOnly || !canSend) {
        throw Object.assign(new Error('Pengiriman WhatsApp diblokir pada mode Pairing Only.'), {
          code:'PAIRING_ONLY_BLOCKED',
          status:403
        });
      }
      if (typeof isPaused === 'function' && isPaused()) {
        throw Object.assign(new Error('Pengiriman ditahan karena jeda global aktif.'), {
          code:'GLOBAL_PAUSE_ACTIVE',
          status:409
        });
      }
      if (!this.connected) throw new Error('Mock terputus.');
      sendCalls += 1;
    }
  };
}
