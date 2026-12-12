import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const DAY_MS = 86_400_000;
const EPHEMERAL_MS = 28_800_000;
const RENEW_INTERVAL_MS = DAY_MS;
const ROTATION_GRACE_MS = 60_000;
const ALLOWED_DAYS = new Set([30, 90, 365]);

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}

export function hashSessionToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function inferDeviceLabel(userAgent = '', explicit = '') {
  const custom = typeof explicit === 'string' ? explicit.trim().slice(0, 80) : '';
  if (custom) return custom;
  const ua = String(userAgent || '');
  if (/Electron/i.test(ua)) return 'Aplikasi Desktop Windows';
  if (/Android/i.test(ua)) return 'Perangkat Android';
  if (/iPhone|iPad/i.test(ua)) return 'Perangkat iOS';
  if (/Windows/i.test(ua)) return 'Browser Windows';
  if (/Mac/i.test(ua)) return 'Browser macOS';
  if (/Linux/i.test(ua)) return 'Browser Linux';
  return 'Perangkat Terpercaya';
}

function cookieString(token, maxAgeSeconds, secure) {
  return `charisna_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

export function sessionManager(getDb = null) {
  const memoryTokens = new Map();
  const readToken = request => request.headers.cookie?.split(';').map(value => value.trim())
    .find(value => value.startsWith('charisna_session='))?.slice('charisna_session='.length);

  function activeDb() {
    return typeof getDb === 'function' ? getDb() : null;
  }

  function resolveDbSession(request, now = Date.now()) {
    const db = activeDb();
    const token = readToken(request);
    if (!token) return null;
    if (!db) {
      const mem = memoryTokens.get(token);
      if (!mem || mem.expiry <= now) return null;
      return { id: mem.id, account: mem.account, persistent: mem.persistent, durationDays: mem.durationDays, expiresAt: mem.expiry, lastSeen: mem.lastSeen, needsRenewal: false, token };
    }
    const hash = hashSessionToken(token);
    const row = db.prepare(`SELECT id, token_hash, prev_token_hash, prev_valid_until, account, device_label,
      persistent, duration_days, created_at, last_seen, expires_at, revoked_at
      FROM trusted_sessions WHERE token_hash=? OR prev_token_hash=?`).get(hash, hash);
    if (!row || row.revoked_at !== null || row.expires_at <= now) return null;
    const matchedCurrent = row.token_hash === hash;
    if (!matchedCurrent && (!row.prev_valid_until || row.prev_valid_until <= now)) return null;
    const needsRenewal = matchedCurrent && Boolean(row.persistent) && (now - row.last_seen >= RENEW_INTERVAL_MS);
    return {
      id: row.id,
      account: row.account,
      deviceLabel: row.device_label,
      persistent: Boolean(row.persistent),
      durationDays: row.duration_days,
      createdAt: row.created_at,
      lastSeen: row.last_seen,
      expiresAt: row.expires_at,
      needsRenewal,
      tokenHash: row.token_hash,
      token
    };
  }

  return {
    account(request, now = Date.now()) {
      return resolveDbSession(request, now)?.account ?? null;
    },
    info(request, now = Date.now()) {
      const resolved = resolveDbSession(request, now);
      if (!resolved) return null;
      return {
        id: resolved.id,
        account: resolved.account,
        deviceLabel: resolved.deviceLabel || 'Sesi Lokal',
        persistent: resolved.persistent,
        durationDays: resolved.durationDays,
        expiresAt: resolved.expiresAt
      };
    },
    valid(request, now = Date.now()) {
      return this.account(request, now) !== null;
    },
    touchAndMaybeRenew(request, response, secure = false, now = Date.now()) {
      const resolved = resolveDbSession(request, now);
      if (!resolved) return null;
      const db = activeDb();
      if (!db || !resolved.needsRenewal) return resolved;
      const ttlMs = resolved.durationDays * DAY_MS;
      const newToken = randomBytes(32).toString('hex');
      const newExpires = now + ttlMs;
      const graceUntil = now + ROTATION_GRACE_MS;
      const updated = db.prepare(`UPDATE trusted_sessions
        SET prev_token_hash=token_hash, prev_valid_until=?, token_hash=?, last_seen=?, expires_at=?
        WHERE id=? AND token_hash=? AND revoked_at IS NULL`)
        .run(graceUntil, hashSessionToken(newToken), now, newExpires, resolved.id, resolved.tokenHash);
      if (updated.changes === 1) {
        response.setHeader('Set-Cookie', cookieString(newToken, Math.floor(ttlMs / 1000), secure));
        return { ...resolved, lastSeen: now, expiresAt: newExpires };
      }
      return resolveDbSession(request, now);
    },
    create(response, secure = false, account = 'owner', options = {}) {
      const now = Date.now();
      const persistent = options.remember === true;
      const rawDays = Number(options.durationDays ?? 90);
      const durationDays = ALLOWED_DAYS.has(rawDays) ? rawDays : 90;
      const ttlMs = persistent ? durationDays * DAY_MS : EPHEMERAL_MS;
      const expiresAt = now + ttlMs;
      const token = randomBytes(32).toString('hex');
      const id = randomBytes(12).toString('hex');
      const ua = typeof options.userAgent === 'string' ? options.userAgent.slice(0, 200) : '';
      const deviceLabel = inferDeviceLabel(ua, options.deviceLabel);
      const db = activeDb();
      if (db) {
        db.prepare('DELETE FROM trusted_sessions WHERE (expires_at<=? OR revoked_at IS NOT NULL) AND created_at<?')
          .run(now, now - 7 * DAY_MS);
        const count = db.prepare('SELECT count(*) AS c FROM trusted_sessions WHERE account=? AND revoked_at IS NULL AND expires_at>?')
          .get(account, now).c;
        if (count >= 25) {
          db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE id=(SELECT id FROM trusted_sessions WHERE account=? AND revoked_at IS NULL ORDER BY last_seen ASC LIMIT 1)')
            .run(now, account);
        }
        db.prepare(`INSERT INTO trusted_sessions(id,token_hash,prev_token_hash,prev_valid_until,account,device_label,user_agent,persistent,duration_days,created_at,last_seen,expires_at,revoked_at)
          VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`)
          .run(id, hashSessionToken(token), account, deviceLabel, ua, Number(persistent), durationDays, now, now, expiresAt);
      } else {
        for (const [key, session] of memoryTokens) if (session.expiry <= now) memoryTokens.delete(key);
        if (memoryTokens.size >= 25) memoryTokens.delete(memoryTokens.keys().next().value);
        memoryTokens.set(token, { id, expiry: expiresAt, account, persistent, durationDays, lastSeen: now });
      }
      response.setHeader('Set-Cookie', cookieString(token, Math.floor(ttlMs / 1000), secure));
      return { id, account, deviceLabel, persistent, durationDays, expiresAt };
    },
    list(account = null, now = Date.now()) {
      const db = activeDb();
      if (!db) return [];
      const rows = account
        ? db.prepare('SELECT id,account,device_label,user_agent,persistent,duration_days,created_at,last_seen,expires_at,revoked_at FROM trusted_sessions WHERE account=? AND revoked_at IS NULL AND expires_at>? ORDER BY last_seen DESC').all(account, now)
        : db.prepare('SELECT id,account,device_label,user_agent,persistent,duration_days,created_at,last_seen,expires_at,revoked_at FROM trusted_sessions WHERE revoked_at IS NULL AND expires_at>? ORDER BY last_seen DESC').all(now);
      return rows.map(row => ({
        id: row.id,
        account: row.account,
        deviceLabel: row.device_label,
        persistent: Boolean(row.persistent),
        durationDays: row.duration_days,
        createdAt: row.created_at,
        lastSeen: row.last_seen,
        expiresAt: row.expires_at
      }));
    },
    revoke(account, exceptId = null) {
      const now = Date.now();
      const db = activeDb();
      if (db) {
        if (exceptId) {
          return db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE account=? AND id!=? AND revoked_at IS NULL').run(now, account, exceptId).changes;
        }
        return db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE account=? AND revoked_at IS NULL').run(now, account).changes;
      }
      let removed = 0;
      for (const [token, session] of memoryTokens) {
        if (session.account === account && (!exceptId || session.id !== exceptId)) {
          memoryTokens.delete(token);
          removed++;
        }
      }
      return removed;
    },
    revokeById(id, account = null) {
      const now = Date.now();
      const db = activeDb();
      if (db) {
        if (account) {
          return db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE id=? AND account=? AND revoked_at IS NULL').run(now, id, account).changes;
        }
        return db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE id=? AND revoked_at IS NULL').run(now, id).changes;
      }
      return 0;
    },
    revokeAll(exceptId = null) {
      const now = Date.now();
      const db = activeDb();
      if (db) {
        if (exceptId) return db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE id!=? AND revoked_at IS NULL').run(now, exceptId).changes;
        return db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE revoked_at IS NULL').run(now).changes;
      }
      const size = memoryTokens.size;
      memoryTokens.clear();
      return size;
    },
    clearCookieOnly(response, secure = false) {
      response.setHeader('Set-Cookie', cookieString('', 0, secure));
    },
    clear(response, request, secure = false) {
      const token = readToken(request);
      const db = activeDb();
      if (db && token) {
        const hash = hashSessionToken(token);
        db.prepare('UPDATE trusted_sessions SET revoked_at=?, prev_token_hash=NULL, prev_valid_until=NULL WHERE (token_hash=? OR prev_token_hash=?) AND revoked_at IS NULL')
          .run(Date.now(), hash, hash);
      } else if (token) {
        memoryTokens.delete(token);
      }
      response.setHeader('Set-Cookie', cookieString('', 0, Boolean(secure || request.socket?.encrypted)));
    }
  };
}
