export function createMockWhatsApp() {
  return {
    status:'disconnected', qr:null, lastConnected:null, mock:true,
    get connected() {return this.status==='connected';},
    async connect() {this.status='connected';this.lastConnected=Date.now();},
    stop() {this.status='disconnected';},
    async listGroups() {return [{id:'homestay-mock@g.us',name:'Charisna Homestay (mock)'},{id:'uji-mock@g.us',name:'Grup Uji (mock)'}];},
    async send() {if (!this.connected) throw new Error('Mock terputus.');}
  };
}
