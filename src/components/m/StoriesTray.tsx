'use client';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '@/lib/m/client';
import { Avatar, Skeleton, useRequireLogin, useViewer } from './ui';
import { StoryEditor, StoryViewer, type Group } from './stories';

export function useStories() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const load = useCallback(() => api('/stories').then((r) => setGroups(r.groups)).catch(() => setGroups([])), []);
  useEffect(() => { load(); }, [load]);
  return { groups, reload: load };
}
export default function StoriesTray() {
  const { groups, reload } = useStories(); const viewer = useViewer(); const login = useRequireLogin(); const [open, setOpen] = useState<number | null>(null); const [create, setCreate] = useState(false);
  if (!groups) return <div className="flex gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-16" />)}</div>;
  const mineIdx = groups.findIndex((g) => g.mine);
  return (
    <>
      <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1" aria-label="Stories">
        <button onClick={() => (login() ? (mineIdx >= 0 ? setOpen(mineIdx) : setCreate(true)) : undefined)} className="flex w-16 shrink-0 flex-col items-center gap-1 text-xs" aria-label={mineIdx >= 0 ? 'View your story' : 'Create a story'}>
          <span className="relative"><Avatar name={viewer.name || '+'} size={56} /><span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-saffron text-ink-950" onClick={(e) => { e.stopPropagation(); login() && setCreate(true); }}><Plus size={14} /></span></span><span className="truncate">Your story</span></button>
        {groups.map((g, i) => g.mine ? null : <button key={g.author.id} onClick={() => setOpen(i)} className="flex w-16 shrink-0 flex-col items-center gap-1 text-xs"><span className={`rounded-full p-[3px] ${g.unseen ? 'bg-gradient-to-tr from-saffron to-pink-500' : 'bg-ink-600'}`}><span className="block rounded-full bg-ink-900 p-[2px]"><Avatar src={g.author.avatar_url} name={g.author.display_name} size={50} /></span></span><span className="w-full truncate">{g.author.display_name}</span></button>)}
      </div>
      {open !== null && <StoryViewer groups={groups} start={open} onClose={() => { setOpen(null); reload(); }} onChanged={reload} />}
      {create && <StoryEditor onClose={() => setCreate(false)} onDone={reload} />}
    </>
  );
}
