'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/m/client';
import { PostCard, type Item } from '@/components/m/content';
import { ErrorBox, Skeleton } from '@/components/m/ui';
import { useRouter } from 'next/navigation';
export default function PostPage() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const [item, setItem] = useState<Item | null>(null); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api(`/content/${id}`).then(setItem).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <ErrorBox message={err} />; if (!item) return <Skeleton className="mx-auto h-64 w-full max-w-2xl" />;
  return <div className="mx-auto w-full max-w-2xl"><PostCard item={item} onChange={(p) => setItem({ ...item, ...p })} onDelete={() => router.replace('/home')} /></div>;
}
