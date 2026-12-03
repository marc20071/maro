'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '@/lib/m/client';
import StoriesTray, { useStories } from '@/components/m/StoriesTray';
import { StoryEditor } from '@/components/m/stories';
import Sponsored from '@/components/m/Sponsored';
import { Empty, Notice, useRequireLogin, useViewer } from '@/components/m/ui';

export default function StoriesPage() {
  const { groups, reload } = useStories(); const [create, setCreate] = useState(false); const login = useRequireLogin(); const viewer = useViewer(); void api;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold tracking-tight">Stories</h1><button className="btn btn-primary" onClick={() => login() && setCreate(true)}><Plus size={16} /> New story</button></div>
      <Notice>Stories disappear after 24 hours. Expired stories and their files are deleted on the server.</Notice>
      <StoriesTray />
      {groups && !groups.length && <Empty title="No active stories" text={viewer.id ? 'Follow people to see their stories, or share your own.' : 'Log in to see and share stories.'} />}
      <Sponsored placement="stories" />
      {create && <StoryEditor onClose={() => setCreate(false)} onDone={reload} />}
    </div>
  );
}
