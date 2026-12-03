-- MARO platform core: profiles extension, follows, content (posts/videos/shorts), engagement,
-- comments, views, notifications, reports. Additive and safe to re-run. Run after 004.
-- NOTE: existing AI tables public.conversations / public.messages are NOT modified.
-- Social messaging uses dm_* tables (see 006).

-- ---------- Profiles (extend, never replace) ----------
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists cover_url text;
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists country text;
alter table public.profiles add column if not exists website text;
alter table public.profiles add column if not exists links jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists is_private boolean not null default false;
alter table public.profiles add column if not exists show_likes boolean not null default false;
alter table public.profiles add column if not exists phone_discoverable boolean not null default false;
alter table public.profiles add column if not exists last_seen_visible boolean not null default true;
alter table public.profiles add column if not exists last_seen_at timestamptz;
alter table public.profiles add column if not exists is_creator boolean not null default false;
alter table public.profiles add column if not exists admin_role text check (admin_role in ('super','moderator','finance','copyright'));
alter table public.profiles add column if not exists followers_count integer not null default 0;
alter table public.profiles add column if not exists following_count integer not null default 0;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
create unique index if not exists profiles_username_uidx on public.profiles (lower(username)) where username is not null;
alter table public.profiles drop constraint if exists profiles_username_fmt;
alter table public.profiles add constraint profiles_username_fmt check (username is null or username ~ '^[a-zA-Z0-9_.]{3,30}$');

-- Backfill usernames for existing users without requiring any action from them.
update public.profiles p set username = left(lower(regexp_replace(split_part(coalesce(p.email,'user'),'@',1),'[^a-zA-Z0-9_.]','','g')), 20) || '_' || substr(replace(p.id::text,'-',''),1,4)
where p.username is null;
update public.profiles set username = 'user_' || substr(replace(id::text,'-',''),1,8) where username is null or char_length(username) < 3;

-- New users get a username automatically (existing registration flow is unchanged).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; cand text;
begin
  base := lower(regexp_replace(split_part(coalesce(new.email,'user'),'@',1),'[^a-zA-Z0-9_.]','','g'));
  if char_length(base) < 3 then base := 'user'; end if;
  cand := left(base,20) || '_' || substr(replace(new.id::text,'-',''),1,4);
  insert into public.profiles (id, email, display_name, username)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)), cand)
  on conflict (id) do nothing;
  return new;
end $$;

-- Users may edit these profile columns only. is_admin, is_suspended, admin_role, is_creator, counters are server-controlled.
grant update (display_name, username, avatar_url, cover_url, bio, country, website, links, is_private, show_likes, phone_discoverable, last_seen_visible) on public.profiles to authenticated;

-- Private phone numbers live in their own owner-only table. Never exposed in public views.
create table if not exists public.user_phones (
  user_id uuid primary key references auth.users(id) on delete cascade,
  e164 text unique not null check (e164 ~ '^\+[1-9][0-9]{6,14}$'),
  country_code text,
  created_at timestamptz not null default now()
);
alter table public.user_phones enable row level security;
drop policy if exists user_phones_own on public.user_phones;
create policy user_phones_own on public.user_phones for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Public-safe profile view (no email, no phone, no admin flags). Suspended accounts hidden.
create or replace view public.public_profiles as
  select id, username, display_name, avatar_url, cover_url, bio, country, website, links, is_private,
         is_creator, followers_count, following_count, created_at,
         case when last_seen_visible then last_seen_at else null end as last_seen_at
  from public.profiles where coalesce(is_suspended,false) = false and username is not null;
grant select on public.public_profiles to anon, authenticated;

-- ---------- Social graph ----------
create table if not exists public.follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followee_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists follows_followee_idx on public.follows (followee_id, created_at desc);

create table if not exists public.user_relations (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('block','restrict','close_friend','story_hidden')),
  created_at timestamptz not null default now(),
  primary key (user_id, target_id, kind),
  check (user_id <> target_id)
);
create index if not exists user_relations_target_idx on public.user_relations (target_id, kind);

create or replace function public.follows_counter() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set followers_count = followers_count + 1 where id = new.followee_id;
    update public.profiles set following_count = following_count + 1 where id = new.follower_id;
  else
    update public.profiles set followers_count = greatest(followers_count - 1,0) where id = old.followee_id;
    update public.profiles set following_count = greatest(following_count - 1,0) where id = old.follower_id;
  end if; return null;
end $$;
drop trigger if exists follows_count_trg on public.follows;
create trigger follows_count_trg after insert or delete on public.follows for each row execute function public.follows_counter();

-- ---------- Content: posts, videos, shorts share one table (kind) ----------
create table if not exists public.content (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('post','video','short')),
  title text check (title is null or char_length(title) <= 150),
  body text check (body is null or char_length(body) <= 5000),
  link_url text,
  category text,
  tags text[] not null default '{}',
  visibility text not null default 'public' check (visibility in ('public','unlisted','private','followers')),
  audience text not null default 'general' check (audience in ('general','made_for_kids','adults')),
  comments_enabled boolean not null default true,
  thumbnail_url text,
  duration_seconds integer,
  music_track_id uuid,
  status text not null default 'published' check (status in ('draft','processing','published','failed','removed')),
  copyright_status text not null default 'pending' check (copyright_status in ('pending','scanning','no_match','potential_match','claim_submitted','restricted','removed','disputed','reviewed','not_configured')),
  repost_of uuid references public.content(id) on delete set null,
  views_count bigint not null default 0,
  likes_count integer not null default 0,
  comments_count integer not null default 0,
  shares_count integer not null default 0,
  reposts_count integer not null default 0,
  saves_count integer not null default 0,
  watch_seconds_total bigint not null default 0,
  completions_count bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_feed_idx on public.content (kind, status, visibility, created_at desc);
create index if not exists content_author_idx on public.content (author_id, created_at desc);
create index if not exists content_trending_idx on public.content (kind, likes_count desc, views_count desc);
create index if not exists content_category_idx on public.content (category);
create index if not exists content_tags_idx on public.content using gin (tags);
create index if not exists content_search_idx on public.content using gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(body,'')));

create table if not exists public.content_media (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.content(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  position smallint not null default 0,
  media_type text not null check (media_type in ('image','video')),
  provider text not null default 'supabase' check (provider in ('supabase','cloudflare_stream','external')),
  bucket text,
  storage_path text,
  public_url text,
  provider_asset_id text,
  playback_url text,
  mime_type text,
  size_bytes bigint,
  width integer, height integer,
  processing_status text not null default 'ready' check (processing_status in ('uploading','processing','ready','failed','unconfigured')),
  created_at timestamptz not null default now()
);
create index if not exists content_media_content_idx on public.content_media (content_id, position);

create table if not exists public.content_likes (content_id uuid not null references public.content(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key (content_id, user_id));
create table if not exists public.content_saves (content_id uuid not null references public.content(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key (content_id, user_id));
create table if not exists public.content_reposts (content_id uuid not null references public.content(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key (content_id, user_id));
create table if not exists public.content_shares (id bigint generated always as identity primary key, content_id uuid not null references public.content(id) on delete cascade, user_id uuid references auth.users(id) on delete set null, channel text not null default 'link', created_at timestamptz not null default now());
create index if not exists content_likes_user_idx on public.content_likes (user_id, created_at desc);
create index if not exists content_saves_user_idx on public.content_saves (user_id, created_at desc);
create index if not exists content_reposts_user_idx on public.content_reposts (user_id, created_at desc);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.content(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  likes_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists comments_content_idx on public.comments (content_id, parent_id, created_at desc);
create table if not exists public.comment_likes (comment_id uuid not null references public.comments(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, primary key (comment_id, user_id));

-- Views are recorded server-side only. is_valid marks fraud-filtered views (used for monetization).
create table if not exists public.content_views (
  id bigint generated always as identity primary key,
  content_id uuid not null references public.content(id) on delete cascade,
  viewer_id uuid references auth.users(id) on delete set null,
  session_key text not null,
  ip_hash text,
  watch_seconds integer not null default 0,
  completed boolean not null default false,
  is_valid boolean not null default true,
  invalid_reason text,
  created_at timestamptz not null default now()
);
create index if not exists content_views_content_idx on public.content_views (content_id, created_at desc);
create unique index if not exists content_views_dedupe_idx on public.content_views (content_id, session_key, (date_trunc('hour', created_at at time zone 'utc')));

create table if not exists public.hashtag_trends (tag text primary key, uses integer not null default 0, updated_at timestamptz not null default now());
create table if not exists public.search_history (id bigint generated always as identity primary key, user_id uuid references auth.users(id) on delete cascade, query text not null, created_at timestamptz not null default now());
create index if not exists search_history_idx on public.search_history (created_at desc);
create index if not exists search_history_user_idx on public.search_history (user_id, created_at desc);

-- Counter triggers (security definer so clients can never write counters).
create or replace function public.bump_content_counter() returns trigger language plpgsql security definer set search_path = public as $$
declare col text := tg_argv[0]; cid uuid; d int;
begin
  if tg_op = 'INSERT' then cid := new.content_id; d := 1; else cid := old.content_id; d := -1; end if;
  execute format('update public.content set %I = greatest(%I + %s, 0) where id = $1', col, col, d) using cid;
  return null;
end $$;
drop trigger if exists cl_cnt on public.content_likes; create trigger cl_cnt after insert or delete on public.content_likes for each row execute function public.bump_content_counter('likes_count');
drop trigger if exists cs_cnt on public.content_saves; create trigger cs_cnt after insert or delete on public.content_saves for each row execute function public.bump_content_counter('saves_count');
drop trigger if exists cr_cnt on public.content_reposts; create trigger cr_cnt after insert or delete on public.content_reposts for each row execute function public.bump_content_counter('reposts_count');
drop trigger if exists csh_cnt on public.content_shares; create trigger csh_cnt after insert on public.content_shares for each row execute function public.bump_content_counter('shares_count');
drop trigger if exists cm_cnt on public.comments; create trigger cm_cnt after insert or delete on public.comments for each row execute function public.bump_content_counter('comments_count');

create or replace function public.comment_like_counter() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op='INSERT' then update public.comments set likes_count = likes_count + 1 where id = new.comment_id;
  else update public.comments set likes_count = greatest(likes_count - 1,0) where id = old.comment_id; end if; return null;
end $$;
drop trigger if exists cml_cnt on public.comment_likes; create trigger cml_cnt after insert or delete on public.comment_likes for each row execute function public.comment_like_counter();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists content_touch on public.content; create trigger content_touch before update on public.content for each row execute function public.touch_updated_at();

-- Server-side view recording. Called only with the service role. Dedupes per session/hour and filters obvious abuse.
create or replace function public.record_content_view(p_content uuid, p_viewer uuid, p_session text, p_ip_hash text, p_watch int, p_completed boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare c public.content; valid boolean := true; reason text; recent int; inserted boolean := false;
begin
  select * into c from public.content where id = p_content and status = 'published';
  if not found then return false; end if;
  if p_viewer is not null and p_viewer = c.author_id then valid := false; reason := 'self_view'; end if;
  select count(*) into recent from public.content_views where content_id = p_content and ip_hash = p_ip_hash and created_at > now() - interval '10 minutes';
  if recent >= 5 then valid := false; reason := coalesce(reason,'ip_velocity'); end if;
  begin
    insert into public.content_views (content_id, viewer_id, session_key, ip_hash, watch_seconds, completed, is_valid, invalid_reason)
    values (p_content, p_viewer, p_session, p_ip_hash, greatest(p_watch,0), p_completed, valid, reason);
    inserted := true;
  exception when unique_violation then
    update public.content_views set watch_seconds = greatest(watch_seconds, p_watch), completed = completed or p_completed
      where content_id = p_content and session_key = p_session and date_trunc('hour', created_at at time zone 'utc') = date_trunc('hour', now() at time zone 'utc');
  end;
  if inserted and valid then
    update public.content set views_count = views_count + 1, watch_seconds_total = watch_seconds_total + greatest(p_watch,0), completions_count = completions_count + (case when p_completed then 1 else 0 end) where id = p_content;
  end if;
  return inserted and valid;
end $$;
revoke all on function public.record_content_view(uuid,uuid,text,text,int,boolean) from public, anon, authenticated;

-- ---------- Notifications ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  type text not null check (type in ('follow','like','comment','reply','repost','mention','message','group_invite','story_reaction','creator_update','campaign_update','monetization','copyright','system')),
  entity_type text, entity_id text, message text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;
create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  muted_types text[] not null default '{}',
  push_enabled boolean not null default false
);
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text unique not null, p256dh text not null, auth text not null,
  created_at timestamptz not null default now()
);

-- ---------- Reports & moderation ----------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  target_type text not null check (target_type in ('content','comment','user','track','story','dm_message','dm_group','campaign')),
  target_id text not null,
  reason text not null check (char_length(reason) between 2 and 80),
  details text check (details is null or char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open','reviewing','actioned','dismissed')),
  resolved_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists reports_status_idx on public.reports (status, created_at desc);
create unique index if not exists reports_once_idx on public.reports (reporter_id, target_type, target_id) where status in ('open','reviewing');
create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users(id) on delete set null,
  target_type text not null, target_id text not null, action text not null, reason text,
  created_at timestamptz not null default now()
);

-- ---------- RLS ----------
alter table public.follows enable row level security;
alter table public.user_relations enable row level security;
alter table public.content enable row level security;
alter table public.content_media enable row level security;
alter table public.content_likes enable row level security;
alter table public.content_saves enable row level security;
alter table public.content_reposts enable row level security;
alter table public.content_shares enable row level security;
alter table public.comments enable row level security;
alter table public.comment_likes enable row level security;
alter table public.content_views enable row level security;
alter table public.hashtag_trends enable row level security;
alter table public.search_history enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_settings enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;

create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_relations where kind='block' and ((user_id=a and target_id=b) or (user_id=b and target_id=a)));
$$;
create or replace function public.can_view_content(c public.content) returns boolean language sql stable security definer set search_path = public as $$
  select c.status in ('published','processing') and c.copyright_status not in ('removed') and (
    c.author_id = auth.uid()
    or (c.visibility in ('public','unlisted') and not coalesce(auth.uid() is not null and public.is_blocked_between(auth.uid(), c.author_id), false))
    or (c.visibility = 'followers' and auth.uid() is not null and exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = c.author_id))
  );
$$;

drop policy if exists follows_read on public.follows; create policy follows_read on public.follows for select using (true);
drop policy if exists follows_ins on public.follows; create policy follows_ins on public.follows for insert with check (auth.uid() = follower_id and not public.is_blocked_between(follower_id, followee_id));
drop policy if exists follows_del on public.follows; create policy follows_del on public.follows for delete using (auth.uid() = follower_id);

drop policy if exists rel_own on public.user_relations; create policy rel_own on public.user_relations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists content_read on public.content; create policy content_read on public.content for select using (public.can_view_content(content));
drop policy if exists content_ins on public.content; create policy content_ins on public.content for insert with check (auth.uid() = author_id and copyright_status in ('pending','not_configured') and views_count = 0 and likes_count = 0);
drop policy if exists content_upd on public.content; create policy content_upd on public.content for update using (auth.uid() = author_id) with check (auth.uid() = author_id);
drop policy if exists content_del on public.content; create policy content_del on public.content for delete using (auth.uid() = author_id);
-- Authors cannot edit counters or moderation state directly.
revoke update on public.content from authenticated;
grant update (title, body, link_url, category, tags, visibility, audience, comments_enabled, thumbnail_url, music_track_id) on public.content to authenticated;

drop policy if exists cmedia_read on public.content_media; create policy cmedia_read on public.content_media for select using (exists (select 1 from public.content c where c.id = content_id and public.can_view_content(c)));
drop policy if exists cmedia_ins on public.content_media; create policy cmedia_ins on public.content_media for insert with check (auth.uid() = owner_id and exists (select 1 from public.content c where c.id = content_id and c.author_id = auth.uid()));
drop policy if exists cmedia_del on public.content_media; create policy cmedia_del on public.content_media for delete using (auth.uid() = owner_id);

drop policy if exists cl_read on public.content_likes; create policy cl_read on public.content_likes for select using (auth.uid() = user_id);
drop policy if exists cl_ins on public.content_likes; create policy cl_ins on public.content_likes for insert with check (auth.uid() = user_id and exists (select 1 from public.content c where c.id = content_id and public.can_view_content(c)));
drop policy if exists cl_del on public.content_likes; create policy cl_del on public.content_likes for delete using (auth.uid() = user_id);
drop policy if exists cs_all on public.content_saves; create policy cs_all on public.content_saves for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists cr_read on public.content_reposts; create policy cr_read on public.content_reposts for select using (true);
drop policy if exists cr_ins on public.content_reposts; create policy cr_ins on public.content_reposts for insert with check (auth.uid() = user_id and exists (select 1 from public.content c where c.id = content_id and c.visibility = 'public' and public.can_view_content(c)));
drop policy if exists cr_del on public.content_reposts; create policy cr_del on public.content_reposts for delete using (auth.uid() = user_id);
drop policy if exists csh_ins on public.content_shares; create policy csh_ins on public.content_shares for insert with check (auth.uid() = user_id);

drop policy if exists cmt_read on public.comments; create policy cmt_read on public.comments for select using (exists (select 1 from public.content c where c.id = content_id and public.can_view_content(c)));
drop policy if exists cmt_ins on public.comments; create policy cmt_ins on public.comments for insert with check (auth.uid() = author_id and exists (select 1 from public.content c where c.id = content_id and c.comments_enabled and public.can_view_content(c)));
drop policy if exists cmt_del on public.comments; create policy cmt_del on public.comments for delete using (auth.uid() = author_id or exists (select 1 from public.content c where c.id = content_id and c.author_id = auth.uid()));
drop policy if exists cml_all on public.comment_likes; create policy cml_all on public.comment_likes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- content_views: no client policies (server/service role only).
drop policy if exists htr_read on public.hashtag_trends; create policy htr_read on public.hashtag_trends for select using (true);
drop policy if exists sh_own on public.search_history; create policy sh_own on public.search_history for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists notif_read on public.notifications; create policy notif_read on public.notifications for select using (auth.uid() = user_id);
drop policy if exists notif_upd on public.notifications; create policy notif_upd on public.notifications for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists notif_del on public.notifications; create policy notif_del on public.notifications for delete using (auth.uid() = user_id);
revoke update on public.notifications from authenticated; grant update (read_at) on public.notifications to authenticated;
drop policy if exists ns_own on public.notification_settings; create policy ns_own on public.notification_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists ps_own on public.push_subscriptions; create policy ps_own on public.push_subscriptions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists rep_ins on public.reports; create policy rep_ins on public.reports for insert with check (auth.uid() = reporter_id);
drop policy if exists rep_read on public.reports; create policy rep_read on public.reports for select using (auth.uid() = reporter_id);
-- moderation_actions: service role only.
