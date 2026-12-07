import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

/* ---------- icônes (SVG, jamais d'emoji) ---------- */
const S = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
export const Icon = {
  back: () => <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="2.2" {...S}><path d="M15 18l-6-6 6-6" /></svg>,
  plus: () => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2.4" {...S}><path d="M12 5v14M5 12h14" /></svg>,
  x: () => <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="2.2" {...S}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  undo: () => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2.2" {...S}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></svg>,
  edit: () => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...S}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" /></svg>,
  gear: () => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...S}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>,
  check: () => <svg width="14" height="14" viewBox="0 0 24 24" strokeWidth="3" {...S}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  flame: () => <svg width="15" height="15" viewBox="0 0 24 24" fill="#fb923c" aria-hidden="true"><path d="M12 2s5 4.6 5 10a5 5 0 01-10 0c0-2.2 1.2-3.8 1.2-3.8S9 11 11 11c0-4 1-9 1-9z" /></svg>,
  logo: () => (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#7c3aed" />
      <path d="M11 20.5L16 11l5.5 8.5M11 20.5h10.5" stroke="#ede9fe" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="16" cy="11" r="2.6" fill="#fff" /><circle cx="11" cy="20.5" r="2.2" fill="#fff" /><circle cx="21.5" cy="20" r="2.2" fill="#fff" />
    </svg>
  )
};

/* ---------- texte enrichi : `code`, ```bloc```, **gras** (React échappe tout) ---------- */
export function Rich({ text }: { text: string }) {
  const parts = text.split('```');
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <pre key={i}><code>{p.replace(/^[a-z]*\n/, '').replace(/\n$/, '')}</code></pre>
        ) : (
          <span key={i}>
            {p.split('\n').map((line, j, arr) => (
              <span key={j}>
                {line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((seg, k) =>
                  seg.startsWith('`') && seg.endsWith('`') && seg.length > 1 ? <code key={k}>{seg.slice(1, -1)}</code>
                  : seg.startsWith('**') && seg.endsWith('**') && seg.length > 3 ? <b key={k}>{seg.slice(2, -2)}</b>
                  : seg
                )}
                {j < arr.length - 1 && <br />}
              </span>
            ))}
          </span>
        )
      )}
    </>
  );
}

/* ---------- toasts ---------- */
const ToastCtx = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout>>();
  const show = useCallback((m: string) => { setMsg(m); clearTimeout(t.current); t.current = setTimeout(() => setMsg(null), 2600); }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite" className={msg ? 'toast' : 'sr'} role="status">{msg}</div>
    </ToastCtx.Provider>
  );
}

/* ---------- modale (fermeture : Échap, clic dehors) ---------- */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input:not([type=checkbox]),textarea,select,button.pri');
    first?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="md" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={wide ? { maxWidth: 720 } : undefined}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** Bouton de suppression en deux temps (pas de confirm() natif). */
export function ConfirmButton({ label, confirmLabel, onConfirm }: { label: string; confirmLabel: string; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return <button type="button" className="btn danger" onClick={() => (sure ? onConfirm() : setSure(true))}>{sure ? confirmLabel : label}</button>;
}
