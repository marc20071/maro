'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCheck, CornerUpLeft, Forward, Info, Paperclip, Pin, Search, Send, Smile, Trash2, Pencil, X, Palette, FileText } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { api, privateUrl, timeAgo, uploadFile } from '@/lib/m/client';
import { Avatar, Confirm, Modal, ProgressBar, Spinner, useToast, useViewer } from './ui';
import { ReportModal } from './content';
import { VoicePlayer, VoiceRecorder, MicButton } from './voice';

export type Conv = { id: string; is_group: boolean; name: string; avatar_url: string | null; username: string | null; other_id: string | null; last_seen_at: string | null; last: any; unread: number; muted: boolean; pinned: boolean; member_count: number };
const EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

/* ---------- Chat appearance (per user, per conversation) ---------- */
type Settings = { theme_mode: 'default' | 'light' | 'dark'; background_type: 'default' | 'solid' | 'gradient' | 'custom_color' | 'image'; background_value: string | null; background_opacity: number; background_blur: number; background_pos_x: number; background_pos_y: number; background_zoom: number; bubble_own: string | null; bubble_other: string | null; accent: string | null };
const DEFAULTS: Settings = { theme_mode: 'default', background_type: 'default', background_value: null, background_opacity: 1, background_blur: 0, background_pos_x: 50, background_pos_y: 50, background_zoom: 1, bubble_own: null, bubble_other: null, accent: null };
const SOLIDS = ['#0B0E13', '#0f2a22', '#2a1536', '#10213f', '#3b1d1d', '#1f2937', '#f5f1e8', '#e8f0fe'];

function readableOn(hex: string | null | undefined) { if (!hex || !COLOR_RE.test(hex)) return undefined; const h = hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex; const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#0B0E13' : '#ffffff'; }

function useChatTheme(convId: string) {
  const [s, setS] = useState<Settings>(DEFAULTS); const [themes, setThemes] = useState<any[]>([]); const [bgUrl, setBgUrl] = useState<string | null>(null); const [member, setMember] = useState<{ muted: boolean; pinned: boolean } | null>(null);
  const load = useCallback(async () => { try { const r = await api(`/dm/${convId}/settings`); setS({ ...DEFAULTS, ...(r.settings ?? {}) }); setThemes(r.themes); setMember(r.member); } catch { /* defaults */ } }, [convId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setBgUrl(null); if (s.background_type === 'image' && s.background_value) privateUrl('chat-backgrounds', s.background_value).then(setBgUrl); }, [s.background_type, s.background_value]);
  const bg = useMemo(() => { if (s.background_type === 'solid' || s.background_type === 'custom_color') return { background: s.background_value ?? undefined }; if (s.background_type === 'gradient') return { background: themes.find((t) => t.id === s.background_value)?.value }; if (s.background_type === 'image' && bgUrl) return { backgroundImage: `url(${bgUrl})`, backgroundSize: `${s.background_zoom * 100}%`, backgroundPosition: `${s.background_pos_x}% ${s.background_pos_y}%`, backgroundRepeat: 'no-repeat', backgroundColor: '#0B0E13' } as React.CSSProperties; return {}; }, [s, themes, bgUrl]);
  const light = s.theme_mode === 'light' || (s.theme_mode === 'default' && s.background_type === 'solid' && readableOn(s.background_value) === '#0B0E13');
  return { s, setS, themes, bg, light, member, setMember, reload: load };
}

function ThemePanel({ convId, th, onClose }: { convId: string; th: ReturnType<typeof useChatTheme>; onClose: () => void }) {
  const toast = useToast(); const [d, setD] = useState<Settings>(th.s); const [busy, setBusy] = useState(false); const [url, setUrl] = useState<string | null>(null);
  const set = (p: Partial<Settings>) => { const n = { ...d, ...p }; setD(n); th.setS(n); }; // live preview
  useEffect(() => { if (d.background_type === 'image' && d.background_value) privateUrl('chat-backgrounds', d.background_value).then(setUrl); }, [d.background_value, d.background_type]);
  const save = async () => { setBusy(true); try { await api(`/dm/${convId}/settings`, { method: 'PUT', body: d }); toast('ok', 'Chat appearance saved.'); onClose(); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } setBusy(false); };
  const reset = async () => { try { await api(`/dm/${convId}/settings`, { method: 'PUT', body: { reset: true } }); th.setS(DEFAULTS); toast('ok', 'Restored default appearance.'); onClose(); } catch { toast('err', 'Failed'); } };
  const pickImg = async (f: File | null) => { if (!f) return; if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return toast('err', 'Use a PNG, JPG or WebP image.'); if (f.size > 5 * 1048576) return toast('err', 'Image must be under 5 MB.'); setBusy(true); try { const up = await uploadFile(f, 'chat-backgrounds'); set({ background_type: 'image', background_value: up.path! }); } catch (e) { toast('err', e instanceof Error ? e.message : 'Upload failed'); } setBusy(false); };
  const cancel = () => { th.setS(th.s === d ? d : th.s); th.reload(); onClose(); };
  return (
    <Modal title="Chat appearance" onClose={cancel} wide>
      <p className="mb-3 text-xs text-mute">Only you see these changes. They apply to this conversation only.</p>
      <div className="space-y-4 text-sm">
        <div><p className="mb-1 font-medium">Theme</p><div className="flex gap-2">{(['default', 'light', 'dark'] as const).map((m) => <button key={m} className="chip capitalize" aria-pressed={d.theme_mode === m} onClick={() => set({ theme_mode: m })}>{m}</button>)}</div></div>
        <div><p className="mb-1 font-medium">Background</p>
          <div className="flex flex-wrap gap-2"><button className="chip" aria-pressed={d.background_type === 'default'} onClick={() => set({ background_type: 'default', background_value: null })}>Default</button>
            {SOLIDS.map((c) => <button key={c} aria-label={`Solid ${c}`} aria-pressed={d.background_type === 'solid' && d.background_value === c} onClick={() => set({ background_type: 'solid', background_value: c })} className={`h-9 w-9 rounded-full border-2 ${d.background_type === 'solid' && d.background_value === c ? 'border-saffron' : 'border-ink-600'}`} style={{ background: c }} />)}
            {th.themes.filter((t) => t.kind === 'gradient').map((t) => <button key={t.id} aria-label={`Gradient ${t.name}`} aria-pressed={d.background_type === 'gradient' && d.background_value === t.id} onClick={() => set({ background_type: 'gradient', background_value: t.id })} className={`h-9 w-9 rounded-full border-2 ${d.background_type === 'gradient' && d.background_value === t.id ? 'border-saffron' : 'border-ink-600'}`} style={{ background: t.value }} />)}
            <label className="chip cursor-pointer">Custom<input type="color" className="ml-1 h-5 w-5 border-0 bg-transparent" value={d.background_type === 'custom_color' && d.background_value && COLOR_RE.test(d.background_value) ? d.background_value : '#222222'} onChange={(e) => set({ background_type: 'custom_color', background_value: e.target.value })} aria-label="Custom background color" /></label>
            <label className="chip cursor-pointer">Upload image<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => pickImg(e.target.files?.[0] ?? null)} /></label></div></div>
        {d.background_type === 'image' && url && <div className="space-y-2 rounded-xl border border-ink-700 p-3"><p className="font-medium">Position & zoom</p>
          <div className="grid gap-2 sm:grid-cols-3"><label className="flex items-center gap-2">Zoom<input type="range" min={1} max={3} step={0.05} value={d.background_zoom} onChange={(e) => set({ background_zoom: +e.target.value })} className="flex-1" /></label><label className="flex items-center gap-2">X<input type="range" min={0} max={100} value={d.background_pos_x} onChange={(e) => set({ background_pos_x: +e.target.value })} className="flex-1" /></label><label className="flex items-center gap-2">Y<input type="range" min={0} max={100} value={d.background_pos_y} onChange={(e) => set({ background_pos_y: +e.target.value })} className="flex-1" /></label></div></div>}
        {d.background_type !== 'default' && <div className="grid gap-2 sm:grid-cols-2"><label className="flex items-center gap-2">Opacity<input type="range" min={0.2} max={1} step={0.05} value={d.background_opacity} onChange={(e) => set({ background_opacity: +e.target.value })} className="flex-1" /></label><label className="flex items-center gap-2">Blur<input type="range" min={0} max={20} value={d.background_blur} onChange={(e) => set({ background_blur: +e.target.value })} className="flex-1" /></label></div>}
        <div className="grid gap-3 sm:grid-cols-3">{([['bubble_own', 'Your bubbles'], ['bubble_other', 'Their bubbles'], ['accent', 'Accent']] as const).map(([k, label]) => <label key={k} className="flex items-center justify-between gap-2 rounded-xl border border-ink-700 px-3 py-2">{label}<input type="color" value={(d[k] && COLOR_RE.test(d[k]!) ? d[k]! : '#444444') as string} onChange={(e) => set({ [k]: e.target.value } as any)} aria-label={label} /></label>)}</div>
        <div className="overflow-hidden rounded-xl border border-ink-700"><div className="relative h-32 p-3" style={{ ...th.bg }}><div className="absolute inset-0 bg-black/30" /><div className="relative space-y-2"><div className="w-fit max-w-[70%] rounded-2xl rounded-bl-md px-3 py-1.5 text-sm" style={{ background: d.bubble_other ?? '#1E2530', color: readableOn(d.bubble_other) ?? '#fff' }}>Preview message</div><div className="ml-auto w-fit max-w-[70%] rounded-2xl rounded-br-md px-3 py-1.5 text-sm" style={{ background: d.bubble_own ?? d.accent ?? '#F5A524', color: readableOn(d.bubble_own ?? d.accent ?? '#F5A524') }}>Looks good</div></div></div></div>
        {busy && <Spinner />}
        <div className="flex justify-between gap-2"><button className="btn btn-ghost" onClick={reset}>Restore default</button><div className="flex gap-2"><button className="btn btn-ghost" onClick={cancel}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={save}>Save</button></div></div>
      </div>
    </Modal>
  );
}

/* ---------- Attachment / share rendering ---------- */
function Attachment({ a }: { a: any }) {
  const [url, setUrl] = useState<string | null>(null); useEffect(() => { if (a.mime_type?.startsWith('image') || a.mime_type?.startsWith('video')) privateUrl(a.bucket, a.storage_path).then(setUrl); }, [a]);
  if (a.mime_type?.startsWith('audio/') && a.bucket === 'voice-notes') return <VoicePlayer bucket={a.bucket} path={a.storage_path} bars={a.waveform} duration={a.duration_seconds} />;
  if (a.mime_type?.startsWith('image')) return url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt={a.file_name ?? 'Image'} className="max-h-72 rounded-xl" loading="lazy" /> : <div className="h-32 w-48 animate-pulse rounded-xl bg-white/10" />;
  if (a.mime_type?.startsWith('video')) return url ? <video src={url} controls preload="metadata" className="max-h-72 rounded-xl" /> : <div className="h-32 w-48 animate-pulse rounded-xl bg-white/10" />;
  return <button onClick={async () => { const u = await privateUrl(a.bucket, a.storage_path); if (u) window.open(u, '_blank', 'noopener'); }} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-left text-sm"><FileText size={18} /><span className="min-w-0"><span className="block max-w-[200px] truncate">{a.file_name ?? 'File'}</span><span className="text-xs opacity-70">{a.size_bytes ? (a.size_bytes / 1048576).toFixed(1) + ' MB' : ''}</span></span></button>;
}
function ShareCard({ m }: { m: any }) {
  const r = m.share_ref; if (!r) return null; const href = r.type === 'content' ? (m.kind === 'short' ? `/shorts?v=${r.id}` : m.kind === 'video_share' ? `/watch/${r.id}` : `/post/${r.id}`) : r.type === 'track' ? `/music?track=${r.id}` : `/u/${r.id}`;
  return <Link href={href} className="mb-1 block rounded-xl bg-black/25 px-3 py-2 text-sm underline">{m.kind === 'video_share' ? '▶ Shared video' : m.kind === 'short' ? '▶ Shared Short' : m.kind === 'music' ? '♪ Shared music' : m.kind === 'profile' ? '👤 Shared profile' : '📝 Shared post'}</Link>;
}

/* ---------- Conversation view ---------- */
export function ChatView({ conv, onBack, onChanged, online }: { conv: Conv; onBack: () => void; onChanged: () => void; online: Set<string> }) {
  const viewer = useViewer(); const toast = useToast(); const th = useChatTheme(conv.id); const sb = useMemo(() => createClient(), []);
  const [msgs, setMsgs] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [text, setText] = useState(''); const [reply, setReply] = useState<any | null>(null); const [editing, setEditing] = useState<any | null>(null); const [typing, setTyping] = useState<Record<string, number>>({}); const [recording, setRecording] = useState(false); const [pct, setPct] = useState<number | null>(null);
  const [theme, setTheme] = useState(false); const [info, setInfo] = useState(false); const [search, setSearch] = useState(''); const [showSearch, setShowSearch] = useState(false); const [menuFor, setMenuFor] = useState<string | null>(null); const [fwd, setFwd] = useState<any | null>(null); const [del, setDel] = useState<any | null>(null); const [report, setReport] = useState<string | null>(null); const [cursor, setCursor] = useState<string | null>(null); const [more, setMore] = useState(false);
  const end = useRef<HTMLDivElement>(null); const chan = useRef<any>(null); const lastTyping = useRef(0); const fileRef = useRef<HTMLInputElement>(null); const atBottom = useRef(true);
  const names = useRef<Record<string, string>>({});

  const load = useCallback(async (older = false) => { try { const r = await api(`/dm/${conv.id}/messages?limit=40${older && cursor ? `&cursor=${cursor}` : ''}${search ? `&q=${encodeURIComponent(search)}` : ''}`); setMsgs((p) => (older ? [...r.items, ...p] : r.items)); setCursor(r.nextCursor); setMore(!!r.nextCursor); } catch (e) { toast('err', e instanceof Error ? e.message : 'Could not load messages'); } setLoading(false); }, [conv.id, cursor, search, toast]);
  useEffect(() => { setLoading(true); setMsgs([]); setCursor(null); load(false); api(`/dm/${conv.id}/messages`, { method: 'PATCH', body: { read: true } }).then(onChanged).catch(() => {}); /* eslint-disable-next-line */ }, [conv.id, search]);
  useEffect(() => { if (atBottom.current) end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);
  useEffect(() => { if (conv.is_group) api(`/dm/${conv.id}/members`).then((r) => r.items.forEach((m: any) => (names.current[m.user_id] = m.profile?.display_name ?? 'Member'))).catch(() => {}); }, [conv.id, conv.is_group]);

  // Realtime: new/updated messages and reactions via Postgres changes (RLS applies); typing via broadcast.
  useEffect(() => {
    const ch = sb.channel(`dm:${conv.id}`, { config: { broadcast: { self: false } } });
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'dm_messages', filter: `conversation_id=eq.${conv.id}` }, () => { load(false); api(`/dm/${conv.id}/messages`, { method: 'PATCH', body: { read: true } }).then(onChanged).catch(() => {}); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dm_reactions' }, () => load(false))
      .on('broadcast', { event: 'typing' }, ({ payload }: any) => setTyping((t) => ({ ...t, [payload.id]: Date.now() }))).subscribe(); chan.current = ch;
    const poll = setInterval(() => load(false), 15000); // fallback when Realtime is unavailable
    return () => { clearInterval(poll); sb.removeChannel(ch); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);
  useEffect(() => { const t = setInterval(() => setTyping((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => Date.now() - v < 3500))), 1500); return () => clearInterval(t); }, []);
  const isTyping = Object.keys(typing).some((k) => k !== viewer.id);

  const send = async (payload: any) => { try { const m = await api(`/dm/${conv.id}/messages`, { body: payload }); setMsgs((p) => [...p, m]); onChanged(); atBottom.current = true; return m; } catch (e) { toast('err', e instanceof Error ? e.message : 'Could not send'); throw e; } };
  const submit = async () => {
    const t = text.trim(); if (!t) return;
    if (editing) { try { await api(`/dm/messages/${editing.id}`, { method: 'PATCH', body: { body: t } }); setMsgs((p) => p.map((m) => (m.id === editing.id ? { ...m, body: t, edited_at: new Date().toISOString() } : m))); setEditing(null); setText(''); } catch (e) { toast('err', e instanceof Error ? e.message : 'Could not edit'); } return; }
    setText(''); const rp = reply; setReply(null); try { await send({ kind: 'text', body: t, replyTo: rp?.id }); } catch { setText(t); setReply(rp); }
  };
  const attach = async (files: FileList | null) => {
    if (!files?.length) return; for (const f of [...files]) { const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'file' : 'document'; if (f.size > 100 * 1048576) { toast('err', `${f.name} is over 100 MB.`); continue; }
      try { setPct(0); const up = await uploadFile(f, 'chat-attachments', setPct); await send({ kind, attachment: { bucket: 'chat-attachments', path: up.path, mime: f.type || 'application/octet-stream', size: f.size, name: f.name } }); } catch (e) { toast('err', e instanceof Error ? e.message : `Could not send ${f.name}`); } finally { setPct(null); } }
    if (fileRef.current) fileRef.current.value = '';
  };
  const sendVoice = async (blob: Blob, secs: number, bars: number[]) => { try { const up = await uploadFile(blob, 'voice-notes'); await send({ kind: 'voice', attachment: { bucket: 'voice-notes', path: up.path, mime: blob.type, size: blob.size, duration: secs, waveform: bars } }); setRecording(false); } catch (e) { toast('err', e instanceof Error ? e.message : 'Could not send voice note'); } };
  const onType = (v: string) => { setText(v); if (Date.now() - lastTyping.current > 2000 && chan.current && viewer.id) { lastTyping.current = Date.now(); chan.current.send({ type: 'broadcast', event: 'typing', payload: { id: viewer.id } }); } };
  const react = async (m: any, emoji: string) => { const mine = m.reactions.find((r: any) => r.user_id === viewer.id); setMenuFor(null); try { await api(`/dm/messages/${m.id}`, { method: 'PATCH', body: { react: mine?.emoji === emoji ? null : emoji } }); load(false); } catch { toast('err', 'Could not react'); } };
  const pin = async (m: any) => { setMenuFor(null); try { await api(`/dm/messages/${m.id}`, { method: 'PATCH', body: { pinned: !m.pinned } }); load(false); } catch { toast('err', 'Only admins can pin in groups'); } };
  const pinned = msgs.filter((m) => m.pinned && !m.deleted_at);
  const lastSeen = conv.last_seen_at ? `last seen ${timeAgo(conv.last_seen_at)}` : '';
  const presence = conv.is_group ? `${conv.member_count} members` : online.has(conv.other_id ?? '') ? 'online' : lastSeen;
  const own = th.s.bubble_own ?? th.s.accent ?? '#F5A524'; const other = th.s.bubble_other ?? (th.light ? '#e5e7eb' : '#1E2530');
  const groups = useMemo(() => { const out: { day: string; items: any[] }[] = []; for (const m of msgs) { const d = new Date(m.created_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); const last = out[out.length - 1]; if (last?.day === d) last.items.push(m); else out.push({ day: d, items: [m] }); } return out; }, [msgs]);

  return (
    <div className={`relative flex h-full min-h-0 flex-col ${th.light ? 'text-ink-950' : 'text-paper'}`}>
      <div className="absolute inset-0 -z-0 overflow-hidden" aria-hidden><div className="absolute inset-0 transition-opacity" style={{ ...th.bg, opacity: th.s.background_opacity, filter: th.s.background_blur ? `blur(${th.s.background_blur}px)` : undefined, transform: th.s.background_blur ? 'scale(1.05)' : undefined }} />{th.s.background_type !== 'default' && <div className={`absolute inset-0 ${th.light ? 'bg-white/20' : 'bg-black/35'}`} />}</div>
      <header className="relative z-10 flex items-center gap-3 border-b border-ink-700 bg-ink-900/90 px-3 py-2 text-paper backdrop-blur">
        <button aria-label="Back to conversations" onClick={onBack} className="rounded-lg p-2 hover:bg-ink-700 md:hidden"><ArrowLeft size={20} /></button>
        <Avatar src={conv.avatar_url} name={conv.name} size={38} />
        <button className="min-w-0 flex-1 text-left" onClick={() => setInfo(true)}><p className="truncate font-medium">{conv.name}</p><p className="truncate text-xs text-mute">{isTyping ? <span className="text-saffron">typing…</span> : presence}</p></button>
        <button aria-label="Search in chat" onClick={() => { setShowSearch(!showSearch); if (showSearch) setSearch(''); }} className="rounded-lg p-2 hover:bg-ink-700"><Search size={18} /></button>
        <button aria-label="Chat appearance" onClick={() => setTheme(true)} className="rounded-lg p-2 hover:bg-ink-700"><Palette size={18} /></button>
        <button aria-label="Conversation info" onClick={() => setInfo(true)} className="rounded-lg p-2 hover:bg-ink-700"><Info size={18} /></button>
      </header>
      {showSearch && <div className="relative z-10 border-b border-ink-700 bg-ink-900/90 p-2"><input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search messages" aria-label="Search messages" className="input" /></div>}
      {pinned.length > 0 && <div className="relative z-10 flex items-center gap-2 border-b border-ink-700 bg-ink-900/90 px-3 py-1.5 text-xs text-paper"><Pin size={12} className="text-saffron" /><span className="truncate">{pinned[pinned.length - 1].body ?? 'Pinned attachment'}</span></div>}
      <div className="relative z-10 min-h-0 flex-1 overflow-y-auto px-3 py-3" onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} role="log" aria-live="polite" aria-label="Messages">
        {more && <button className="mx-auto mb-3 block rounded-full bg-black/40 px-3 py-1 text-xs text-white" onClick={() => load(true)}>Load earlier messages</button>}
        {loading ? <Spinner /> : !msgs.length ? <p className="py-10 text-center text-sm opacity-70">{search ? 'No messages match your search.' : 'No messages yet. Say hello 👋'}</p> : groups.map((g) => <div key={g.day}><p className="my-3 text-center"><span className="rounded-full bg-black/40 px-3 py-0.5 text-[11px] text-white">{g.day}</span></p>
          {g.items.map((m) => { const mine = m.sender_id === viewer.id; if (m.kind === 'system') return <p key={m.id} className="my-2 text-center text-xs opacity-70">{m.body}</p>; const rp = m.reply_to ? msgs.find((x) => x.id === m.reply_to) : null;
            return <div key={m.id} className={`group mb-1.5 flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className="relative max-w-[82%] sm:max-w-[65%]">
                {conv.is_group && !mine && <p className="ml-2 text-[11px] opacity-70">{names.current[m.sender_id] ?? ''}</p>}
                <div className={`rounded-2xl px-3 py-1.5 text-[15px] ${mine ? 'rounded-br-md' : 'rounded-bl-md'}`} style={{ background: mine ? own : other, color: readableOn(mine ? own : other) ?? (mine ? '#0B0E13' : undefined) }} onContextMenu={(e) => { e.preventDefault(); setMenuFor(m.id); }}>
                  {m.forwarded && <p className="mb-0.5 text-[11px] italic opacity-70">↪ Forwarded</p>}
                  {rp && <div className="mb-1 rounded-lg bg-black/20 px-2 py-1 text-xs opacity-90"><p className="line-clamp-2">{rp.deleted_at ? 'Deleted message' : rp.body ?? '📎 Attachment'}</p></div>}
                  {m.deleted_at ? <p className="text-sm italic opacity-70">This message was deleted</p> : <>
                    <ShareCard m={m} />{m.attachments?.map((a: any) => <div key={a.id} className="mb-1"><Attachment a={a} /></div>)}
                    {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}</>}
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-70">{m.pinned && <Pin size={10} />}{m.edited_at && 'edited · '}{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{mine && !m.deleted_at && (m.status === 'read' ? <CheckCheck size={13} className="text-sky-300" aria-label="Read" /> : m.status === 'delivered' ? <CheckCheck size={13} aria-label="Delivered" /> : <Check size={13} aria-label="Sent" />)}</p>
                </div>
                {m.reactions?.length > 0 && <div className="-mt-1.5 ml-2 flex gap-1">{Object.entries(m.reactions.reduce((a: any, r: any) => ({ ...a, [r.emoji]: (a[r.emoji] ?? 0) + 1 }), {})).map(([e, n]: any) => <button key={e} onClick={() => react(m, e)} className="rounded-full bg-ink-800 px-1.5 text-xs text-paper shadow">{e}{n > 1 && n}</button>)}</div>}
                {!m.deleted_at && <button aria-label="Message actions" onClick={() => setMenuFor(menuFor === m.id ? null : m.id)} className={`absolute top-1 hidden rounded-full bg-black/50 p-1 text-white group-hover:block ${mine ? '-left-7' : '-right-7'}`}><Smile size={14} /></button>}
                {menuFor === m.id && <div className={`absolute z-20 mt-1 w-52 rounded-xl border border-ink-600 bg-ink-800 p-1 text-sm text-paper shadow-xl ${mine ? 'right-0' : 'left-0'}`} onMouseLeave={() => setMenuFor(null)}>
                  <div className="flex justify-around p-1">{EMOJI.map((e) => <button key={e} onClick={() => react(m, e)} className="text-lg" aria-label={`React ${e}`}>{e}</button>)}</div>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-ink-700" onClick={() => { setReply(m); setMenuFor(null); }}><CornerUpLeft size={14} /> Reply</button>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-ink-700" onClick={() => { setFwd(m); setMenuFor(null); }}><Forward size={14} /> Forward</button>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-ink-700" onClick={() => pin(m)}><Pin size={14} /> {m.pinned ? 'Unpin' : 'Pin'}</button>
                  {m.body && <button className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-ink-700" onClick={async () => { try { await navigator.clipboard.writeText(m.body); toast('ok', 'Copied'); } catch { toast('err', 'Copy failed'); } setMenuFor(null); }}>Copy text</button>}
                  {mine && m.kind === 'text' && Date.now() - new Date(m.created_at).getTime() < 15 * 60000 && <button className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-ink-700" onClick={() => { setEditing(m); setText(m.body); setMenuFor(null); }}><Pencil size={14} /> Edit</button>}
                  {mine && <button className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-red-300 hover:bg-ink-700" onClick={() => { setDel(m); setMenuFor(null); }}><Trash2 size={14} /> Delete</button>}
                  {!mine && <button className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-ink-700" onClick={() => { setReport(m.id); setMenuFor(null); }}>Report</button>}</div>}
              </div></div>; })}</div>)}
        {isTyping && <p className="ml-2 text-xs opacity-70">typing…</p>}<div ref={end} /></div>
      <footer className="relative z-10 border-t border-ink-700 bg-ink-900/90 p-2 text-paper backdrop-blur">
        {(reply || editing) && <div className="mb-2 flex items-center gap-2 rounded-xl bg-ink-700 px-3 py-1.5 text-xs"><CornerUpLeft size={14} className="text-saffron" /><span className="flex-1 truncate">{editing ? 'Editing message' : `Replying: ${reply.body ?? 'attachment'}`}</span><button aria-label="Cancel" onClick={() => { setReply(null); setEditing(null); setText(''); }}><X size={14} /></button></div>}
        {pct !== null && <div className="mb-2"><ProgressBar pct={pct} label="Uploading" /></div>}
        {recording ? <VoiceRecorder onSend={sendVoice} onCancel={() => setRecording(false)} /> : <div className="flex items-end gap-2"><input ref={fileRef} type="file" multiple hidden onChange={(e) => attach(e.target.files)} /><button aria-label="Attach file" onClick={() => fileRef.current?.click()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink-700 text-saffron"><Paperclip size={18} /></button>
          <textarea value={text} onChange={(e) => onType(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); submit(); } }} rows={1} maxLength={4000} placeholder="Message" aria-label="Message" className="input max-h-32 min-h-[40px] flex-1 resize-none" />
          {text.trim() ? <button aria-label="Send" onClick={submit} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-saffron text-ink-950"><Send size={18} /></button> : <MicButton onClick={() => setRecording(true)} />}</div>}
      </footer>
      {theme && <ThemePanel convId={conv.id} th={th} onClose={() => setTheme(false)} />}
      {info && <ConvInfo conv={conv} th={th} onClose={() => setInfo(false)} onChanged={onChanged} onLeft={onBack} />}
      {fwd && <ForwardModal msg={fwd} onClose={() => setFwd(null)} />}
      {del && <Confirm danger title="Delete message?" text="It will be removed for everyone in this chat." confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={async () => { try { await api(`/dm/messages/${del.id}`, { method: 'DELETE' }); load(false); } catch { toast('err', 'Could not delete'); } }} />}
      {report && <ReportModal target={{ type: 'dm_message', id: report }} onClose={() => setReport(null)} />}
    </div>
  );
}

function ForwardModal({ msg, onClose }: { msg: any; onClose: () => void }) {
  const toast = useToast(); const [list, setList] = useState<Conv[] | null>(null); useEffect(() => { api('/dm').then((r) => setList(r.items)); }, []);
  return <Modal title="Forward to…" onClose={onClose}>{!list ? <Spinner /> : <ul className="max-h-72 space-y-1 overflow-y-auto">{list.map((c) => <li key={c.id}><button className="flex w-full items-center gap-3 rounded-xl px-2 py-2 hover:bg-ink-700" onClick={async () => { try { const a = msg.attachments?.[0]; if (a) { toast('err', 'Attachments cannot be forwarded yet. Forward text and shared items only.'); return; } await api(`/dm/${c.id}/messages`, { body: { kind: msg.kind === 'text' ? 'text' : msg.kind, body: msg.body, shareRef: msg.share_ref, forwarded: true } }); toast('ok', `Forwarded to ${c.name}`); onClose(); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } }}><Avatar src={c.avatar_url} name={c.name} size={32} /><span className="truncate text-sm">{c.name}</span></button></li>)}</ul>}</Modal>;
}

function ConvInfo({ conv, th, onClose, onChanged, onLeft }: { conv: Conv; th: ReturnType<typeof useChatTheme>; onClose: () => void; onChanged: () => void; onLeft: () => void }) {
  const toast = useToast(); const viewer = useViewer(); const [members, setMembers] = useState<any[]>([]); const [muted, setMuted] = useState(conv.muted); const [pinned, setPinned] = useState(conv.pinned); const [report, setReport] = useState(false); const [confirm, setConfirm] = useState<'delete' | 'leave' | 'block' | null>(null); const [form, setForm] = useState({ name: conv.name, description: '' }); const [adding, setAdding] = useState(''); const [found, setFound] = useState<any[]>([]);
  const load = useCallback(() => conv.is_group && api(`/dm/${conv.id}/members`).then((r) => setMembers(r.items)), [conv.id, conv.is_group]); useEffect(() => { load(); }, [load]);
  const amAdmin = members.find((m) => m.user_id === viewer.id)?.role === 'admin';
  const patch = async (p: any) => { try { await api(`/dm/${conv.id}/settings`, { method: 'PATCH', body: p }); onChanged(); } catch { toast('err', 'Failed'); } };
  const act = async (b: any) => { try { await api(`/dm/${conv.id}/members`, { body: b }); load(); onChanged(); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } };
  useEffect(() => { if (adding.length < 2) { setFound([]); return; } const t = setTimeout(() => api(`/search?q=${encodeURIComponent(adding)}&tab=users&limit=6`).then((r) => setFound(r.users)).catch(() => {}), 300); return () => clearTimeout(t); }, [adding]);
  return (
    <Modal title={conv.is_group ? 'Group info' : 'Conversation info'} onClose={onClose}>
      <div className="flex flex-col items-center gap-2 text-center"><Avatar src={conv.avatar_url} name={conv.name} size={72} /><p className="text-lg font-semibold">{conv.name}</p>{conv.username && <Link href={`/u/${conv.username}`} onClick={onClose} className="text-sm text-saffron">@{conv.username} · View profile</Link>}</div>
      <div className="mt-4 space-y-1 text-sm">
        <label className="flex items-center justify-between rounded-xl px-2 py-2 hover:bg-ink-700">Mute notifications<input type="checkbox" checked={muted} onChange={(e) => { setMuted(e.target.checked); patch({ muted: e.target.checked }); }} className="accent-[#F5A524]" /></label>
        <label className="flex items-center justify-between rounded-xl px-2 py-2 hover:bg-ink-700">Pin conversation<input type="checkbox" checked={pinned} onChange={(e) => { setPinned(e.target.checked); patch({ pinned: e.target.checked }); }} className="accent-[#F5A524]" /></label>
      </div>
      {conv.is_group && <div className="mt-3"><h3 className="mb-1 text-sm font-semibold">Members ({members.length})</h3>
        {amAdmin && <div className="mb-2 space-y-1"><input className="input" placeholder="Add members by name or username" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Add members" />{found.filter((u) => !members.some((m) => m.user_id === u.id)).map((u) => <button key={u.id} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-ink-700" onClick={() => { act({ add: [u.id] }); setAdding(''); }}><Avatar src={u.avatar_url} name={u.display_name} size={24} />{u.display_name} <span className="text-xs text-mute">@{u.username}</span><span className="ml-auto text-saffron">Add</span></button>)}</div>}
        <ul className="max-h-48 space-y-1 overflow-y-auto">{members.map((m) => <li key={m.user_id} className="flex items-center gap-2 text-sm"><Avatar src={m.profile?.avatar_url} name={m.profile?.display_name} size={28} /><span className="flex-1 truncate">{m.profile?.display_name}{m.role === 'admin' && <span className="ml-1 rounded bg-saffron-soft px-1 text-[10px] text-saffron">admin</span>}</span>
          {amAdmin && m.user_id !== viewer.id && <><button className="text-xs text-mute hover:text-paper" onClick={() => act({ role: { userId: m.user_id, role: m.role === 'admin' ? 'member' : 'admin' } })}>{m.role === 'admin' ? 'Demote' : 'Make admin'}</button><button className="text-xs text-red-300" onClick={() => act({ remove: m.user_id })}>Remove</button></>}</li>)}</ul></div>}
      <div className="mt-4 flex flex-col gap-1">
        {conv.is_group ? <><button className="btn btn-ghost justify-start text-red-300" onClick={() => setConfirm('leave')}>Leave group</button><button className="btn btn-ghost justify-start" onClick={() => setReport(true)}>Report group</button></> : conv.other_id && <><button className="btn btn-ghost justify-start" onClick={() => setReport(true)}>Report user</button><button className="btn btn-ghost justify-start text-red-300" onClick={() => setConfirm('block')}>Block user</button></>}
        <button className="btn btn-ghost justify-start text-red-300" onClick={() => setConfirm('delete')}>Delete conversation (for me)</button></div>
      {report && <ReportModal target={{ type: conv.is_group ? 'dm_group' : 'user', id: conv.is_group ? conv.id : conv.other_id! }} onClose={() => setReport(false)} />}
      {confirm && <Confirm danger title={confirm === 'delete' ? 'Delete conversation?' : confirm === 'leave' ? 'Leave group?' : 'Block this user?'} text={confirm === 'delete' ? 'This clears the chat history for you only.' : confirm === 'leave' ? 'You will stop receiving messages from this group.' : 'They will no longer be able to message or follow you, and you will not see their content.'} confirmLabel="Confirm" onClose={() => setConfirm(null)} onConfirm={async () => { try { if (confirm === 'delete') await patch({ deleteConversation: true }); else if (confirm === 'leave') await api(`/dm/${conv.id}/members`, { body: { leave: true } }); else await api('/relations', { body: { userId: conv.other_id, kind: 'block' } }); onChanged(); onClose(); onLeft(); } catch { toast('err', 'Failed'); } }} />}
    </Modal>
  );
}
