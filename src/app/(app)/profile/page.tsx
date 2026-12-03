import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase-server';
export default async function MyProfile() {
  const sb = await createServerSupabase(); const { data: { user } } = await sb.auth.getUser(); if (!user) redirect('/login');
  const { data } = await sb.from('profiles').select('username').eq('id', user.id).maybeSingle();
  redirect(data?.username ? `/u/${data.username}` : '/profile/edit');
}
