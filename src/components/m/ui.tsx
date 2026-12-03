'use client';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';

/* ---------- Toasts ---------- */
type Toast = { id: number; kind: 'ok' | 'err'; text: string };
const ToastCtx = createContext<(kind: 'ok' | 'err', text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((kind: 'ok' | 'err', text: string) => { const id = Date.now() + Math.random(); setList((l) => [...l.slice(-3), { id, kind, text }]); setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 4500); }, []);
  return (
    <ToastCtx.Provider value={push}>{children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[80] flex flex-col items-center gap-2 px-3 md:bottom-6">
        {list.map((t) => <div key={t.id} role="status" className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${t.kind === 'ok' ? 'border-emerald-500/40 bg-emerald-950 text-emerald-100' : 'border-red-500/40 bg-red-950 text-red-100'}`}>{t.kind === 'ok' ? <Check size={16} /> : <AlertCircle size={16} />}{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Session / viewer ---------- */
export const ViewerCtx = createContext<{ id: string | null; name: string }>({ id: null, name: '' });
export const useViewer = () => useContext(ViewerCtx);

/** Gate for actions that need an account. Returns false (and prompts) for guests. */
export function useRequireLogin() {
  const v = useViewer(); const toast = useToast();
  return useCallback(() => { if (v.id) return true; toast('err', 'Log in or sign up to do that.'); return false; }, [v.id, toast]);
}

/* ---------- Small building blocks ---------- */
export function Avatar({ src, name, size = 36 }: { src?: string | null; name?: string | null; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} /> : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-ink-600 font-semibold" style={{ width: size, height: size, fontSize: size * 0.4 }}>{(name || '?').slice(0, 1).toUpperCase()}</span>;
}
export function Spinner({ label = 'Loading' }: { label?: string }) { return <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-mute"><Loader2 className="animate-spin" size={18} />{label}…</div>; }
export function Skeleton({ className = '' }: { className?: string }) { return <div aria-hidden className={`animate-pulse rounded-xl bg-ink-700 ${className}`} />; }
export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) { return <div className="rounded-2xl border border-dashed border-ink-600 p-8 text-center"><p className="font-medium">{title}</p>{text && <p className="mx-auto mt-1 max-w-sm text-sm text-mute">{text}</p>}{action && <div className="mt-4 flex justify-center">{action}</div>}</div>; }
export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) { return <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-950/40 p-5 text-center text-sm text-red-200"><p>{message}</p>{retry && <button onClick={retry} className="btn btn-ghost mt-3">Try again</button>}</div>; }
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: ReactNode }) { return <div className={`rounded-xl border px-4 py-3 text-sm ${tone === 'warn' ? 'border-saffron/40 bg-saffron-soft text-saffron' : 'border-ink-600 bg-ink-800 text-mute'}`}>{children}</div>; }
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void; label: string }) {
  return <div role="tablist" aria-label={label} className="no-scrollbar flex gap-1 overflow-x-auto border-b border-ink-700">{tabs.map((t) => <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={`min-h-[44px] shrink-0 border-b-2 px-4 text-sm ${value === t.id ? 'border-saffron text-saffron' : 'border-transparent text-mute hover:text-paper'}`}>{t.label}</button>)}</div>;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); ref.current?.focus(); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-ink-600 bg-ink-800 p-5 outline-none sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><button aria-label="Close" onClick={onClose} className="rounded-lg p-2 hover:bg-ink-700"><X size={18} /></button></div>
        {children}
      </div>
    </div>
  );
}
export function Confirm({ title, text, confirmLabel = 'Confirm', danger, onConfirm, onClose }: { title: string; text: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void | Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return <Modal title={title} onClose={onClose}><p className="text-sm text-mute">{text}</p><div className="mt-5 flex justify-end gap-2"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button disabled={busy} className={`btn ${danger ? 'bg-red-600 text-white hover:bg-red-500' : 'btn-primary'}`} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); onClose(); } }}>{confirmLabel}</button></div></Modal>;
}
export function ProgressBar({ pct, label }: { pct: number; label?: string }) { return <div><div className="h-2 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Progress'}><div className="h-full bg-saffron transition-[width]" style={{ width: `${pct}%` }} /></div>{label && <p className="mt-1 text-xs text-mute">{label} {pct}%</p>}</div>; }
export function LoginPrompt({ what = 'do that' }: { what?: string }) { return <Empty title="Log in to continue" text={`You need an account to ${what}.`} action={<Link href="/login" className="btn btn-primary">Log in or sign up</Link>} />; }

/** Infinite list hook with cursor pagination and request de-duplication. */
export function usePaged<T>(fetcher: (cursor: string | null) => Promise<{ items: T[]; nextCursor: string | null }>, deps: unknown[]) {
  const [items, setItems] = useState<T[]>([]); const [cursor, setCursor] = useState<string | null>(null); const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const gen = useRef(0); const busy = useRef(false);
  const load = useCallback(async (reset: boolean, cur: string | null) => {
    if (busy.current && !reset) return; busy.current = true; const g = reset ? ++gen.current : gen.current; setLoading(true); setError(null);
    try { const r = await fetcher(reset ? null : cur); if (g !== gen.current) return; setItems((p) => (reset ? r.items : [...p, ...r.items])); setCursor(r.nextCursor); setDone(!r.nextCursor); }
    catch (e) { if (g === gen.current) setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { if (g === gen.current) setLoading(false); busy.current = false; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { setItems([]); setDone(false); load(true, null); }, [load]);
  return { items, setItems, loading, error, done, more: () => !done && load(false, cursor), reload: () => load(true, null) };
}
export function useInView(cb: () => void, enabled = true) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!enabled || !ref.current) return; const o = new IntersectionObserver((e) => e[0].isIntersecting && cb(), { rootMargin: '600px' }); o.observe(ref.current); return () => o.disconnect(); }, [cb, enabled]);
  return ref;
}
