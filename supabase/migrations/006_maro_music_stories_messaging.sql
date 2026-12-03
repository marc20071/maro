-- MARO music, stories, messaging (dm_*), chat customization, storage buckets. Safe to re-run. Run after 005.

-- ---------- Music ----------
create table if not exists public.artists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  slug text unique,
  bio text, image_url text,
  followers_count integer not null default 0,
  plays_count bigint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists artists_owner_idx on public.artists (owner_id);
create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null, album_type text not null default 'album' check (album_type in ('album','single','ep')),
  cover_url text, release_date date, genre text,
  status text not null default 'published' check (status in ('draft','published','removed')),
  created_at timestamptz not null default now()
);
create index if not exists albums_artist_idx on public.albums (artist_id, release_date desc);
create table if not exists public.music_tracks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  artist_id uuid not null references public.artists(id) on delete cascade,
  album_id uuid references public.albums(id) on delete set null,
  title text not null check (char_length(title) between 1 and 150),
  genre text, description text, lyrics text,
  release_date date not null default current_date,
  explicit boolean not null default false,
  cover_url text,
  bucket text, storage_path text, mime_type text, size_bytes bigint,
  duration_seconds integer,
  downloadable boolean not null default false,
  ownership_declared boolean not null default false,
  copyright_declared boolean not null default false,
  status text not null default 'published' check (status in ('draft','processing','published','failed','removed')),
  copyright_status text not null default 'pending' check (copyright_status in ('pending','scanning','no_match','potential_match','claim_submitted','restricted','removed','disputed','reviewed','not_configured')),
  plays_count bigint not null default 0,
  likes_count integer not null default 0,
  created_at timestamptz not null default now(),
  check (ownership_declared and copyright_declared)
);
create index if not exists tracks_release_idx on public.music_tracks (status, release_date desc);
create index if not exists tracks_pop_idx on public.music_tracks (plays_count desc);
create index if not exists tracks_genre_idx on public.music_tracks (genre);
create index if not exists tracks_artist_idx on public.music_tracks (artist_id);
create index if not exists tracks_search_idx on public.music_tracks using gin (to_tsvector('simple', title || ' ' || coalesce(genre,'')));
alter table public.content drop constraint if exists content_music_fk;
alter table public.content add constraint content_music_fk foreign key (music_track_id) references public.music_tracks(id) on delete set null;

create table if not exists public.music_likes (track_id uuid not null references public.music_tracks(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key (track_id, user_id));
create table if not exists public.artist_follows (artist_id uuid not null references public.artists(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key (artist_id, user_id));
create table if not exists public.music_plays (
  id bigint generated always as identity primary key,
  track_id uuid not null references public.music_tracks(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  session_key text not null, listened_seconds integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists music_plays_track_idx on public.music_plays (track_id, created_at desc);
create index if not exists music_plays_user_idx on public.music_plays (user_id, created_at desc);
create unique index if not exists music_plays_dedupe on public.music_plays (track_id, session_key, (date_trunc('hour', created_at at time zone 'utc')));
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text, cover_url text,
  is_public boolean not null default true,
  followers_count integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists playlists_owner_idx on public.playlists (owner_id);
create table if not exists public.playlist_tracks (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  track_id uuid not null references public.music_tracks(id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (playlist_id, track_id)
);
create index if not exists playlist_tracks_pos_idx on public.playlist_tracks (playlist_id, position);
create table if not exists public.playlist_follows (playlist_id uuid not null references public.playlists(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, primary key (playlist_id, user_id));

create or replace function public.music_counters() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'music_likes' then
    if tg_op='INSERT' then update public.music_tracks set likes_count = likes_count + 1 where id = new.track_id;
    else update public.music_tracks set likes_count = greatest(likes_count-1,0) where id = old.track_id; end if;
  elsif tg_table_name = 'artist_follows' then
    if tg_op='INSERT' then update public.artists set followers_count = followers_count + 1 where id = new.artist_id;
    else update public.artists set followers_count = greatest(followers_count-1,0) where id = old.artist_id; end if;
  elsif tg_table_name = 'playlist_follows' then
    if tg_op='INSERT' then update public.playlists set followers_count = followers_count + 1 where id = new.playlist_id;
    else update public.playlists set followers_count = greatest(followers_count-1,0) where id = old.playlist_id; end if;
  end if; return null;
end $$;
drop trigger if exists ml_cnt on public.music_likes; create trigger ml_cnt after insert or delete on public.music_likes for each row execute function public.music_counters();
drop trigger if exists af_cnt on public.artist_follows; create trigger af_cnt after insert or delete on public.artist_follows for each row execute function public.music_counters();
drop trigger if exists pf_cnt on public.playlist_follows; create trigger pf_cnt after insert or delete on public.playlist_follows for each row execute function public.music_counters();

create or replace function public.record_music_play(p_track uuid, p_user uuid, p_session text, p_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare t public.music_tracks; ok boolean := false;
begin
  select * into t from public.music_tracks where id = p_track and status = 'published';
  if not found or p_seconds < 20 then return false; end if; -- a play counts after 20 seconds of listening
  begin
    insert into public.music_plays (track_id, user_id, session_key, listened_seconds) values (p_track, p_user, p_session, p_seconds); ok := true;
  exception when unique_violation then ok := false; end;
  if ok then
    update public.music_tracks set plays_count = plays_count + 1 where id = p_track;
    update public.artists set plays_count = plays_count + 1 where id = t.artist_id;
  end if; return ok;
end $$;
revoke all on function public.record_music_play(uuid,uuid,text,int) from public, anon, authenticated;

-- ---------- Stories ----------
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  story_type text not null check (story_type in ('text','image','video')),
  text_content text check (text_content is null or char_length(text_content) <= 700),
  style jsonb not null default '{}'::jsonb,   -- background, gradient, font, align, size, text position/color
  media_bucket text, media_path text, media_url text, mime_type text,
  music_track_id uuid references public.music_tracks(id) on delete set null,
  music_volume real not null default 1, original_volume real not null default 1, mute_original boolean not null default false,
  audience text not null default 'followers' check (audience in ('public','followers','close_friends')),
  views_count integer not null default 0,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);
create index if not exists stories_author_idx on public.stories (author_id, created_at desc);
create index if not exists stories_expiry_idx on public.stories (expires_at);
create table if not exists public.story_views (story_id uuid not null references public.stories(id) on delete cascade, viewer_id uuid not null references auth.users(id) on delete cascade, viewed_at timestamptz not null default now(), primary key (story_id, viewer_id));
create table if not exists public.story_reactions (story_id uuid not null references public.stories(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, emoji text not null check (char_length(emoji) <= 8), created_at timestamptz not null default now(), primary key (story_id, user_id));
create or replace function public.story_view_counter() returns trigger language plpgsql security definer set search_path = public as $$
begin update public.stories set views_count = views_count + 1 where id = new.story_id; return null; end $$;
drop trigger if exists sv_cnt on public.story_views; create trigger sv_cnt after insert on public.story_views for each row execute function public.story_view_counter();

-- Server-side expiry: deletes expired rows and returns media paths so the server can remove files.
create or replace function public.purge_expired_stories() returns table (media_bucket text, media_path text)
language plpgsql security definer set search_path = public as $$
begin
  return query with d as (delete from public.stories where expires_at < now() returning stories.media_bucket, stories.media_path)
    select d.media_bucket, d.media_path from d where d.media_path is not null;
end $$;
revoke all on function public.purge_expired_stories() from public, anon, authenticated;

create or replace function public.can_view_story(s public.stories) returns boolean language sql stable security definer set search_path = public as $$
  select s.expires_at > now() and (
    s.author_id = auth.uid()
    or (not exists (select 1 from public.user_relations r where r.kind = 'story_hidden' and r.user_id = s.author_id and r.target_id = auth.uid())
        and not coalesce(auth.uid() is not null and public.is_blocked_between(auth.uid(), s.author_id), false)
        and (s.audience = 'public'
          or (s.audience = 'followers' and auth.uid() is not null and exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = s.author_id))
          or (s.audience = 'close_friends' and auth.uid() is not null and exists (select 1 from public.user_relations r where r.kind='close_friend' and r.user_id = s.author_id and r.target_id = auth.uid()))))
  );
$$;

-- ---------- Messaging (dm_*) ----------
create table if not exists public.dm_conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  name text check (name is null or char_length(name) <= 80),
  description text, avatar_url text,
  created_by uuid references auth.users(id) on delete set null,
  direct_key text unique,            -- sorted "uidA:uidB" prevents duplicate direct chats
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists public.dm_members (
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  muted boolean not null default false,
  pinned boolean not null default false,
  last_read_at timestamptz not null default now(),
  deleted_before timestamptz,       -- "delete conversation" hides history for this member only
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists dm_members_user_idx on public.dm_members (user_id);
create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  kind text not null default 'text' check (kind in ('text','image','video','document','file','voice','post','video_share','short','music','profile','system')),
  body text check (body is null or char_length(body) <= 4000),
  reply_to uuid references public.dm_messages(id) on delete set null,
  forwarded boolean not null default false,
  share_ref jsonb,                    -- {type:'content'|'track'|'profile', id}
  edited_at timestamptz, deleted_at timestamptz,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists dm_messages_conv_idx on public.dm_messages (conversation_id, created_at desc);
create index if not exists dm_messages_search_idx on public.dm_messages using gin (to_tsvector('simple', coalesce(body,'')));
create table if not exists public.dm_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.dm_messages(id) on delete cascade,
  bucket text not null, storage_path text not null, mime_type text, size_bytes bigint, file_name text,
  duration_seconds integer, waveform jsonb
);
create index if not exists dm_attachments_msg_idx on public.dm_attachments (message_id);
create table if not exists public.dm_reactions (message_id uuid not null references public.dm_messages(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, emoji text not null check (char_length(emoji) <= 8), primary key (message_id, user_id));
create table if not exists public.dm_receipts (message_id uuid not null references public.dm_messages(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, delivered_at timestamptz not null default now(), read_at timestamptz, primary key (message_id, user_id));

-- Per-user, per-conversation appearance. Never shared with the other participants.
create table if not exists public.chat_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  theme_mode text not null default 'default' check (theme_mode in ('default','light','dark')),
  background_type text not null default 'default' check (background_type in ('default','solid','gradient','custom_color','image')),
  background_value text,           -- css color, gradient preset id, or storage path
  background_opacity real not null default 1 check (background_opacity between 0.2 and 1),
  background_blur smallint not null default 0 check (background_blur between 0 and 20),
  background_pos_x real not null default 50 check (background_pos_x between 0 and 100),
  background_pos_y real not null default 50 check (background_pos_y between 0 and 100),
  background_zoom real not null default 1 check (background_zoom between 1 and 3),
  bubble_own text, bubble_other text, accent text,
  updated_at timestamptz not null default now(),
  primary key (user_id, conversation_id)
);
create table if not exists public.chat_themes (  -- curated presets, admin managed
  id text primary key, name text not null, kind text not null check (kind in ('solid','gradient')), value text not null, sort_order int not null default 0
);
insert into public.chat_themes (id, name, kind, value, sort_order) values
 ('ink','Ink','solid','#0B0E13',1),('forest','Forest','solid','#0f2a22',2),('plum','Plum','solid','#2a1536',3),('navy','Navy','solid','#10213f',4),
 ('sunrise','Sunrise','gradient','linear-gradient(160deg,#f5a524,#e5484d)',5),('lagoon','Lagoon','gradient','linear-gradient(160deg,#0ea5a4,#2563eb)',6),
 ('dusk','Dusk','gradient','linear-gradient(160deg,#4c1d95,#be185d)',7),('meadow','Meadow','gradient','linear-gradient(160deg,#14532d,#65a30d)',8)
on conflict (id) do nothing;

create table if not exists public.typing_state (conversation_id uuid not null references public.dm_conversations(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, updated_at timestamptz not null default now(), primary key (conversation_id, user_id));

create or replace function public.dm_is_member(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dm_members where conversation_id = cid and user_id = auth.uid());
$$;
create or replace function public.dm_is_admin(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.dm_members where conversation_id = cid and user_id = auth.uid() and role = 'admin');
$$;
create or replace function public.dm_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin update public.dm_conversations set last_message_at = new.created_at where id = new.conversation_id; return null; end $$;
drop trigger if exists dm_touch_trg on public.dm_messages; create trigger dm_touch_trg after insert on public.dm_messages for each row execute function public.dm_touch();

-- Start (or fetch) a direct conversation atomically, honoring blocks. Called by the server with the caller's id.
create or replace function public.dm_start_direct(p_me uuid, p_other uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare k text; cid uuid;
begin
  if p_me = p_other then raise exception 'cannot message yourself'; end if;
  if public.is_blocked_between(p_me, p_other) then raise exception 'blocked'; end if;
  k := case when p_me::text < p_other::text then p_me::text || ':' || p_other::text else p_other::text || ':' || p_me::text end;
  select id into cid from public.dm_conversations where direct_key = k;
  if cid is null then
    insert into public.dm_conversations (is_group, direct_key, created_by) values (false, k, p_me) returning id into cid;
    insert into public.dm_members (conversation_id, user_id, role) values (cid, p_me, 'member'), (cid, p_other, 'member');
  end if; return cid;
end $$;
revoke all on function public.dm_start_direct(uuid,uuid) from public, anon, authenticated;

alter table public.artists enable row level security; alter table public.albums enable row level security; alter table public.music_tracks enable row level security;
alter table public.music_likes enable row level security; alter table public.artist_follows enable row level security; alter table public.music_plays enable row level security;
alter table public.playlists enable row level security; alter table public.playlist_tracks enable row level security; alter table public.playlist_follows enable row level security;
alter table public.stories enable row level security; alter table public.story_views enable row level security; alter table public.story_reactions enable row level security;
alter table public.dm_conversations enable row level security; alter table public.dm_members enable row level security; alter table public.dm_messages enable row level security;
alter table public.dm_attachments enable row level security; alter table public.dm_reactions enable row level security; alter table public.dm_receipts enable row level security;
alter table public.chat_settings enable row level security; alter table public.chat_themes enable row level security; alter table public.typing_state enable row level security;

drop policy if exists art_read on public.artists; create policy art_read on public.artists for select using (true);
drop policy if exists art_ins on public.artists; create policy art_ins on public.artists for insert with check (auth.uid() = owner_id);
drop policy if exists art_upd on public.artists; create policy art_upd on public.artists for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
revoke update on public.artists from authenticated; grant update (name, bio, image_url) on public.artists to authenticated;
drop policy if exists alb_read on public.albums; create policy alb_read on public.albums for select using (status = 'published' or owner_id = auth.uid());
drop policy if exists alb_ins on public.albums; create policy alb_ins on public.albums for insert with check (auth.uid() = owner_id and exists (select 1 from public.artists a where a.id = artist_id and a.owner_id = auth.uid()));
drop policy if exists alb_upd on public.albums; create policy alb_upd on public.albums for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists alb_del on public.albums; create policy alb_del on public.albums for delete using (auth.uid() = owner_id);
drop policy if exists trk_read on public.music_tracks; create policy trk_read on public.music_tracks for select using ((status = 'published' and copyright_status not in ('removed','restricted')) or owner_id = auth.uid());
drop policy if exists trk_ins on public.music_tracks; create policy trk_ins on public.music_tracks for insert with check (auth.uid() = owner_id and exists (select 1 from public.artists a where a.id = artist_id and a.owner_id = auth.uid()) and copyright_status in ('pending','not_configured') and plays_count = 0);
drop policy if exists trk_upd on public.music_tracks; create policy trk_upd on public.music_tracks for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
revoke update on public.music_tracks from authenticated; grant update (title, genre, description, lyrics, explicit, cover_url, album_id, downloadable) on public.music_tracks to authenticated;
drop policy if exists trk_del on public.music_tracks; create policy trk_del on public.music_tracks for delete using (auth.uid() = owner_id);
drop policy if exists ml_own on public.music_likes; create policy ml_own on public.music_likes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists af_own on public.artist_follows; create policy af_own on public.artist_follows for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- music_plays: server only.
drop policy if exists pl_read on public.playlists; create policy pl_read on public.playlists for select using (is_public or owner_id = auth.uid());
drop policy if exists pl_ins on public.playlists; create policy pl_ins on public.playlists for insert with check (auth.uid() = owner_id);
drop policy if exists pl_upd on public.playlists; create policy pl_upd on public.playlists for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists pl_del on public.playlists; create policy pl_del on public.playlists for delete using (auth.uid() = owner_id);
drop policy if exists plt_read on public.playlist_tracks; create policy plt_read on public.playlist_tracks for select using (exists (select 1 from public.playlists p where p.id = playlist_id and (p.is_public or p.owner_id = auth.uid())));
drop policy if exists plt_w on public.playlist_tracks; create policy plt_w on public.playlist_tracks for all using (exists (select 1 from public.playlists p where p.id = playlist_id and p.owner_id = auth.uid())) with check (exists (select 1 from public.playlists p where p.id = playlist_id and p.owner_id = auth.uid()));
drop policy if exists plf_own on public.playlist_follows; create policy plf_own on public.playlist_follows for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists st_read on public.stories; create policy st_read on public.stories for select using (public.can_view_story(stories));
drop policy if exists st_ins on public.stories; create policy st_ins on public.stories for insert with check (auth.uid() = author_id);
drop policy if exists st_del on public.stories; create policy st_del on public.stories for delete using (auth.uid() = author_id);
drop policy if exists sv_ins on public.story_views; create policy sv_ins on public.story_views for insert with check (auth.uid() = viewer_id and exists (select 1 from public.stories s where s.id = story_id and public.can_view_story(s)));
drop policy if exists sv_read on public.story_views; create policy sv_read on public.story_views for select using (viewer_id = auth.uid() or exists (select 1 from public.stories s where s.id = story_id and s.author_id = auth.uid()));
drop policy if exists sr_ins on public.story_reactions; create policy sr_ins on public.story_reactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id and exists (select 1 from public.stories s where s.id = story_id and public.can_view_story(s)));
drop policy if exists sr_read on public.story_reactions; create policy sr_read on public.story_reactions for select using (user_id = auth.uid() or exists (select 1 from public.stories s where s.id = story_id and s.author_id = auth.uid()));

drop policy if exists dmc_read on public.dm_conversations; create policy dmc_read on public.dm_conversations for select using (public.dm_is_member(id));
drop policy if exists dmc_upd on public.dm_conversations; create policy dmc_upd on public.dm_conversations for update using (public.dm_is_admin(id) and is_group) with check (public.dm_is_admin(id));
revoke update on public.dm_conversations from authenticated; grant update (name, description, avatar_url) on public.dm_conversations to authenticated;
drop policy if exists dmm_read on public.dm_members; create policy dmm_read on public.dm_members for select using (public.dm_is_member(conversation_id));
drop policy if exists dmm_upd_self on public.dm_members; create policy dmm_upd_self on public.dm_members for update using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.dm_members from authenticated; grant update (muted, pinned, last_read_at, deleted_before) on public.dm_members to authenticated;
drop policy if exists dmm_leave on public.dm_members; create policy dmm_leave on public.dm_members for delete using (user_id = auth.uid());
-- adding/removing others and role changes go through the server (service role) after an admin check.
drop policy if exists dmsg_read on public.dm_messages; create policy dmsg_read on public.dm_messages for select using (public.dm_is_member(conversation_id));
drop policy if exists dmsg_ins on public.dm_messages; create policy dmsg_ins on public.dm_messages for insert with check (sender_id = auth.uid() and public.dm_is_member(conversation_id));
drop policy if exists dmsg_upd on public.dm_messages; create policy dmsg_upd on public.dm_messages for update using (sender_id = auth.uid() or public.dm_is_admin(conversation_id)) with check (public.dm_is_member(conversation_id));
revoke update on public.dm_messages from authenticated; grant update (body, edited_at, deleted_at, pinned) on public.dm_messages to authenticated;
drop policy if exists dma_read on public.dm_attachments; create policy dma_read on public.dm_attachments for select using (exists (select 1 from public.dm_messages m where m.id = message_id and public.dm_is_member(m.conversation_id)));
drop policy if exists dma_ins on public.dm_attachments; create policy dma_ins on public.dm_attachments for insert with check (exists (select 1 from public.dm_messages m where m.id = message_id and m.sender_id = auth.uid()));
drop policy if exists dmr_all on public.dm_reactions; create policy dmr_all on public.dm_reactions for all using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (select 1 from public.dm_messages m where m.id = message_id and public.dm_is_member(m.conversation_id)));
drop policy if exists dmr_read on public.dm_reactions; create policy dmr_read on public.dm_reactions for select using (exists (select 1 from public.dm_messages m where m.id = message_id and public.dm_is_member(m.conversation_id)));
drop policy if exists dmrc_read on public.dm_receipts; create policy dmrc_read on public.dm_receipts for select using (exists (select 1 from public.dm_messages m where m.id = message_id and public.dm_is_member(m.conversation_id)));
drop policy if exists dmrc_w on public.dm_receipts; create policy dmrc_w on public.dm_receipts for insert with check (user_id = auth.uid() and exists (select 1 from public.dm_messages m where m.id = message_id and public.dm_is_member(m.conversation_id)));
drop policy if exists dmrc_u on public.dm_receipts; create policy dmrc_u on public.dm_receipts for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists cs_own on public.chat_settings; create policy cs_own on public.chat_settings for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.dm_is_member(conversation_id));
drop policy if exists ct_read on public.chat_themes; create policy ct_read on public.chat_themes for select using (true);
drop policy if exists ty_read on public.typing_state; create policy ty_read on public.typing_state for select using (public.dm_is_member(conversation_id));
drop policy if exists ty_w on public.typing_state; create policy ty_w on public.typing_state for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.dm_is_member(conversation_id));

-- Realtime for live messaging (ignored if publication does not exist).
do $$ begin
  begin alter publication supabase_realtime add table public.dm_messages; exception when others then null; end;
  begin alter publication supabase_realtime add table public.dm_reactions; exception when others then null; end;
  begin alter publication supabase_realtime add table public.typing_state; exception when others then null; end;
  begin alter publication supabase_realtime add table public.notifications; exception when others then null; end;
end $$;

-- ---------- Storage buckets (logical separation). Public = world-readable; private = signed URLs only. ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('profile-images','profile-images',true, 5242880, array['image/png','image/jpeg','image/webp']),
 ('cover-images','cover-images',true, 8388608, array['image/png','image/jpeg','image/webp']),
 ('post-media','post-media',true, 524288000, array['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm','video/quicktime']),
 ('story-media','story-media',true, 104857600, array['image/png','image/jpeg','image/webp','video/mp4','video/webm','video/quicktime']),
 ('video-thumbnails','video-thumbnails',true, 5242880, array['image/png','image/jpeg','image/webp']),
 ('videos','videos',true, 2147483648, array['video/mp4','video/webm','video/quicktime']),
 ('music','music',true, 104857600, array['audio/mpeg','audio/wav','audio/x-wav','audio/flac','audio/aac','audio/mp4','audio/ogg','audio/webm']),
 ('music-covers','music-covers',true, 5242880, array['image/png','image/jpeg','image/webp']),
 ('voice-notes','voice-notes',false, 26214400, array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav']),
 ('chat-attachments','chat-attachments',false, 104857600, null),
 ('chat-backgrounds','chat-backgrounds',false, 5242880, array['image/png','image/jpeg','image/webp']),
 ('ad-creatives','ad-creatives',true, 209715200, array['image/png','image/jpeg','image/webp','video/mp4','video/webm'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Objects are written through server-issued signed upload URLs; path convention is <user_id>/<random>.<ext>.
-- Clients may additionally delete their own objects; private buckets are readable only by the owner (others use signed URLs from the server).
do $$ declare b text; begin
  foreach b in array array['profile-images','cover-images','post-media','story-media','video-thumbnails','videos','music','music-covers','ad-creatives','voice-notes','chat-attachments','chat-backgrounds'] loop
    execute format('drop policy if exists %I on storage.objects', 'maro_del_' || b);
    execute format('create policy %I on storage.objects for delete using (bucket_id = %L and (storage.foldername(name))[1] = auth.uid()::text)', 'maro_del_' || b, b);
  end loop;
  foreach b in array array['voice-notes','chat-attachments','chat-backgrounds'] loop
    execute format('drop policy if exists %I on storage.objects', 'maro_own_read_' || b);
    execute format('create policy %I on storage.objects for select using (bucket_id = %L and (storage.foldername(name))[1] = auth.uid()::text)', 'maro_own_read_' || b, b);
  end loop;
end $$;
