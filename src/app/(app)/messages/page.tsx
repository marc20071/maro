'use client';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Pin, Plus, Search, Users, BellOff } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { api, COUNTRIES, timeAgo } from '@/lib/m/client';
import { ChatView, type Conv } from '@/components/m/chat';
import { Avatar, Empty, LoginPrompt, Modal, Skeleton, Tabs, useToast, useViewer } from '@/components/m/ui';

function NewChat({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const toast = useToast(); const [tab, setTab] = useState<'username' | 'phone' | 'group'>('username'); const [q, setQ] = useState(''); const [res, setRes] = useState<any[]>([]); const [dial, setDial] = useState('+250'); const [phone, setPhone] = useState(''); const [busy, setBusy] = useState(false);
  const [gname, setGname] = useState(''); const [picked, setPicked] = useState<any[]>([]);
  useEffect(() => { if (q.trim().length < 2) { setRes([]); return; } const t = setTimeout(() => api(`/search?q=${encodeURIComponent(q.replace(/^@/, ''))}&tab=users&limit=8`).then((r) => setRes(r.users)).catch(() => {}), 300); return () => clearTimeout(t); }, [q]);
  const flag = useMemo(() => COUNTRIES.find((c) => c.dial === dial)?.flag ?? '🌍', [dial]);
  const start = async (body: any) => { setBusy(true); try { const r = await api('/dm', { body }); onOpen(r.id); onClose(); } catch (e) { toast('err', e instanceof Error ? e.message : 'Failed'); } setBusy(false); };
  return (
    <Modal title="New message" onClose={onClose}>
      <Tabs label="Start a chat" value={tab} onChange={setTab} tabs={[{ id: 'username', label: 'Username' }, { id: 'phone', label: 'Phone number' }, { id: 'group', label: 'New group' }]} />
      <div className="mt-4">
        {(tab === 'username' || tab === 'group') && <>{tab === 'group' && <input className="input mb-2" placeholder="Group name" value={gname} onChange={(e) => setGname(e.target.value)} maxLength={80} aria-label="Group name" />}
          <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-mute" /><input className="input !pl-9" placeholder="Search people by name or @username" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
          {tab === 'group' && picked.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{picked.map((p) => <button key={p.id} className="chip !min-h-[28px]" onClick={() => setPicked(picked.filter((x) => x.id !== p.id))}>{p.display_name} ✕</button>)}</div>}
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">{res.map((u) => <li key={u.id}><button disabled={busy} onClick={() => (tab === 'username' ? start({ userId: u.id }) : setPicked((p) => (p.some((x) => x.id === u.id) ? p : [...p, u])))} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-ink-700"><Avatar src={u.avatar_url} name={u.display_name} size={36} /><span className="min-w-0"><span className="block truncate text-sm">{u.display_name}</span><span className="text-xs text-mute">@{u.username}</span></span></button></li>)}{q.length >= 2 && !res.length && <li className="py-3 text-center text-sm text-mute">No people found.</li>}</ul>
          {tab === 'group' && <button className="btn btn-primary mt-3 w-full" disabled={busy || !gname.trim() || !picked.length} onClick={() => start({ group: { name: gname, memberIds: picked.map((p) => p.id) } })}>Create group</button>}</>}
        {tab === 'phone' && <><p className="mb-2 text-xs text-mute">You can only message people who have allowed phone discovery. Numbers are never shown to anyone.</p>
          <div className="flex gap-2"><label className="sr-only" htmlFor="dial">Country</label><select id="dial" value={dial} onChange={(e) => setDial(e.target.value)} className="input !w-40 shrink-0">{COUNTRIES.map((c) => <option key={c.iso} value={c.dial}>{c.flag} {c.name} ({c.dial})</option>)}</select>
            <div className="relative flex-1"><span className="absolute left-3 top-2.5 text-lg" aria-hidden>{flag}</span><input className="input !pl-10" inputMode="tel" autoComplete="tel-national" placeholder="788 123 456" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone number" /></div></div>
          <button className="btn btn-primary mt-3 w-full" disabled={busy || phone.replace(/\D/g, '').length < 6} onClick={() => start({ phone, dial })}>Find and message</button></>}
      </div>
    </Modal>
  );
}

function MessagesInner() {
  const viewer = useViewer(); const router = useRouter(); const sp = useSearchParams(); const active = sp.get('c'); const [convs, setConvs] = useState<Conv[] | null>(null); const [q, setQ] = useState(''); const [newChat, setNewChat] = useState(false); const [online, setOnline] = useState<Set<string>>(new Set());
  const load = useCallback(() => api(`/dm${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setConvs(r.items)).catch(() => setConvs([])), [q]);
  useEffect(() => { if (!viewer.id) return; const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, viewer.id, q]);
  useEffect(() => { if (!viewer.id) return; const i = setInterval(load, 20000); return () => clearInterval(i); }, [load, viewer.id]);
  // Presence (online) + last-seen heartbeat + new-message refresh
  useEffect(() => {
    if (!viewer.id) return; const sb = createClient(); const ch = sb.channel('maro-online', { config: { presence: { key: viewer.id } } });
    ch.on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(ch.presenceState())))).subscribe(async (s: string) => { if (s === 'SUBSCRIBED') await ch.track({ at: Date.now() }); });
    const hb = () => fetch('/api/m/presence', { method: 'POST' }).catch(() => {}); hb(); const t = setInterval(hb, 120000);
    const msg = sb.channel('dm-inbox').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages' }, () => load()).subscribe();
    return () => { clearInterval(t); sb.removeChannel(ch); sb.removeChannel(msg); };
  }, [viewer.id, load]);
  if (!viewer.id) return <div className="p-6"><LoginPrompt what="send messages" /></div>;
  const conv = convs?.find((c) => c.id === active) ?? null;
  const open = (id: string) => router.push(`/messages?c=${id}`);
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-0">
      <aside className={`${active ? 'hidden md:flex' : 'flex'} w-full min-w-0 flex-col border-r border-ink-700 md:w-[340px] md:shrink-0`} aria-label="Conversations">
        <div className="flex items-center gap-2 p-3"><h1 className="flex-1 text-xl font-semibold">Messages</h1><button aria-label="New message" onClick={() => setNewChat(true)} className="grid h-10 w-10 place-items-center rounded-full bg-saffron text-ink-950"><Plus size={20} /></button></div>
        <div className="px-3 pb-2"><div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-mute" /><input className="input !pl-9" placeholder="Search conversations" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search conversations" /></div></div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {!convs ? <div className="space-y-2 p-1">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div> : !convs.length ? <div className="p-3"><Empty title={q ? 'No matches' : 'No conversations yet'} text={q ? undefined : 'Start a chat with a username or phone number, or create a group.'} action={!q ? <button className="btn btn-primary" onClick={() => setNewChat(true)}>New message</button> : undefined} /></div>
            : <ul>{convs.map((c) => <li key={c.id}><button onClick={() => open(c.id)} aria-current={c.id === active} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left ${c.id === active ? 'bg-saffron-soft' : 'hover:bg-ink-700'}`}>
              <span className="relative"><Avatar src={c.avatar_url} name={c.name} size={46} />{c.other_id && online.has(c.other_id) && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-ink-900 bg-emerald-400" aria-label="Online" />}{c.is_group && <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-ink-700 p-0.5"><Users size={10} /></span>}</span>
              <span className="min-w-0 flex-1"><span className="flex items-center gap-1"><span className="truncate text-sm font-medium">{c.name}</span>{c.pinned && <Pin size={11} className="text-saffron" />}{c.muted && <BellOff size={11} className="text-mute" />}<span className="ml-auto shrink-0 text-[11px] text-mute">{c.last ? timeAgo(c.last.created_at) : ''}</span></span>
                <span className="flex items-center gap-2"><span className={`truncate text-xs ${c.unread ? 'font-medium text-paper' : 'text-mute'}`}>{c.last ? (c.last.deleted_at ? 'Message deleted' : c.last.body ?? `📎 ${c.last.kind}`) : 'No messages yet'}</span>{c.unread > 0 && <span className="ml-auto grid min-w-[20px] place-items-center rounded-full bg-saffron px-1.5 text-[11px] font-bold text-ink-950">{c.unread}</span>}</span></span></button></li>)}</ul>}
        </div>
      </aside>
      <section className={`${active ? 'flex' : 'hidden md:flex'} min-h-0 min-w-0 flex-1 flex-col`} aria-label="Conversation">
        {conv ? <ChatView key={conv.id} conv={conv} online={online} onChanged={load} onBack={() => { router.push('/messages'); load(); }} /> : active && convs ? <div className="p-6"><Empty title="Conversation not found" action={<button className="btn btn-ghost" onClick={() => router.push('/messages')}>Back</button>} /></div> : <div className="hidden flex-1 place-items-center md:grid"><Empty title="Select a conversation" text="Or start a new one with the + button." /></div>}
      </section>
      {newChat && <NewChat onClose={() => setNewChat(false)} onOpen={(id) => { open(id); load(); }} />}
    </div>
  );
}
export default function MessagesPage() { return <Suspense fallback={null}><MessagesInner /></Suspense>; }
