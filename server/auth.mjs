import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password,salt,64).toString('hex');
}
export function verifyPassword(password, stored) {
  const [salt,hash] = stored.split(':');
  return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(hash,'hex'));
}
export function sessionManager() {
  const tokens=new Map();
  const read=request=>request.headers.cookie?.split(';').map(value=>value.trim())
    .find(value=>value.startsWith('charisna_session='))?.slice('charisna_session='.length);
  return {
    valid(request) {
      const token=read(request);
      return !!token && (tokens.get(token) || 0)>Date.now();
    },
    create(response,secure=false) {
      const now=Date.now();
      for (const [token,expiry] of tokens) if (expiry<=now) tokens.delete(token);
      if (tokens.size>=25) tokens.delete(tokens.keys().next().value);
      const token=randomBytes(32).toString('hex');
      tokens.set(token,now+28_800_000);
      response.setHeader('Set-Cookie','charisna_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800'+(secure?'; Secure':''));
    },
    clear(response,request) {
      tokens.delete(read(request));
      response.setHeader('Set-Cookie','charisna_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'+(request.socket.encrypted?'; Secure':''));
    }
  };
}
