import React, { useState } from 'react';
import { KeyRound, Laptop, LogOut, ShieldCheck } from 'lucide-react';
import { wibDateTime } from '../api';
import { Accounts } from '../accounts';
import type { Dashboard } from '../types';

export function SecurityCenterPage({
  data,
  busy,
  mutate,
  onLogoutAll,
  onRevokeCurrent
}: {
  data: Dashboard;
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
  onLogoutAll: () => void;
  onRevokeCurrent: (id: string) => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const isLocal = window.location.hostname === '127.0.0.1';
  const sessions = data.sessions ?? [];
  const securityAudit = data.audit.filter(a => /Masuk|Keluar|Sesi|Kata sandi|Akun|Izin/i.test(a.action));

  return (
    <>
      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2><Laptop size={18} style={{ verticalAlign: 'text-bottom' }} /> Perangkat Terpercaya & Sesi Aktif</h2>
            <div className="section-actions">
              <button
                type="button"
                className="sm-btn"
                disabled={busy || sessions.length <= 1}
                onClick={() => void mutate('sessions/revoke', { all: true, keepCurrent: true, scope: 'all_users' }, 'Seluruh sesi perangkat lain dicabut.')}
              >
                Cabut sesi lain
              </button>
              <button type="button" className="danger-btn sm-btn" disabled={busy} onClick={onLogoutAll}>
                <LogOut size={14} /> Logout semua perangkat
              </button>
            </div>
          </div>

          <p className="sub">Token sesi disimpan sebagai hash SHA-256 pada server dengan cookie HttpOnly + SameSite=Strict (+ Secure di HTTPS).</p>

          {sessions.length ? (
            <ul className="rows">
              {sessions.map(s => (
                <li key={s.id}>
                  <div>
                    <strong>{s.deviceLabel} {s.current ? '(Perangkat ini)' : ''}</strong>
                    <span className="sub">
                      Akun: {s.account} · {s.persistent ? `Dipercaya ${s.durationDays} hari` : 'Sesi 8 jam'}
                    </span>
                    <span className="sub">
                      Login: {wibDateTime.format(s.createdAt)} · Aktif terakhir: {wibDateTime.format(s.lastSeen)} · Kadaluarsa: {wibDateTime.format(s.expiresAt)}
                    </span>
                  </div>
                  <div className="row-actions">
                    <span className={`status ${s.current ? 'good' : 'info'}`}>{s.persistent ? 'Trusted' : 'Sementara'}</span>
                    {s.current ? (
                      <button
                        type="button"
                        className="danger-btn sm-btn"
                        disabled={busy}
                        onClick={() => onRevokeCurrent(s.id)}
                      >
                        Cabut sesi ini
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="danger-btn sm-btn"
                        disabled={busy}
                        onClick={() => void mutate('sessions/revoke', { id: s.id }, 'Akses perangkat dicabut.')}
                      >
                        Cabut
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Belum ada sesi perangkat aktif tercatat.</p>
          )}
        </section>

        <section className="panel">
          <div className="section-head">
            <h2><KeyRound size={18} style={{ verticalAlign: 'text-bottom' }} /> Ubah Kata Sandi Owner</h2>
          </div>
          {!isLocal ? (
            <p className="warn-banner">Perubahan kata sandi Owner dibatasi hanya dari dashboard lokal laptop server (127.0.0.1) untuk keamanan.</p>
          ) : (
            <form onSubmit={event => {
              event.preventDefault();
              void mutate('account/password', { currentPassword, newPassword, revokeOthers }, 'Kata sandi Owner diperbarui.').then(() => {
                setCurrentPassword('');
                setNewPassword('');
              });
            }}>
              <label>
                Kata sandi saat ini
                <input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required autoComplete="current-password" />
              </label>
              <label>
                Kata sandi baru (minimal 12 karakter)
                <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" />
              </label>
              <label className="check">
                <input type="checkbox" checked={revokeOthers} onChange={e => setRevokeOthers(e.target.checked)} />
                Cabut seluruh sesi perangkat lain setelah kata sandi diubah
              </label>
              <button type="submit" className="primary" disabled={busy}>Perbarui kata sandi</button>
            </form>
          )}
        </section>
      </div>

      <div className="grid-2">
        <Accounts users={data.accounts} groups={data.groups} busy={busy} mutate={mutate} />

        <section className="panel">
          <div className="section-head">
            <h2><ShieldCheck size={18} style={{ verticalAlign: 'text-bottom' }} /> Log Audit Keamanan</h2>
            <span className="muted">{securityAudit.length} catatan</span>
          </div>
          {securityAudit.length ? (
            <ul className="rows">
              {securityAudit.slice(0, 25).map(a => (
                <li key={a.id}>
                  <div>
                    <strong>{a.action}</strong>
                    {a.target && <span className="sub">Target: {a.target}</span>}
                  </div>
                  <time>{wibDateTime.format(a.time)} WIB</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Belum ada log keamanan tercatat.</p>
          )}
        </section>
      </div>
    </>
  );
}
