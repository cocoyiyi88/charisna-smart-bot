import React from 'react';
import { X } from 'lucide-react';
import type { ToastMessage } from '../types';

export function ToastStack({ items, dismiss }: { items: ToastMessage[]; dismiss: (id: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="true">
      {items.map(item => (
        <div key={item.id} className={`toast ${item.tone}`} role="status">
          <span>{item.text}</span>
          <button
            type="button"
            className="ghost-btn sm-btn"
            aria-label="Tutup notifikasi"
            onClick={() => dismiss(item.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
