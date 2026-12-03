-- MARO creator monetization, advertising, payments, copyright, platform settings. Safe to re-run. Run after 006.

-- ---------- Platform settings (admin-configurable; service role only) ----------
insert into public.app_settings (key, value) values
 ('monetization', '{"min_followers":1000,"min_likes":10000000,"min_shorts_views":10000000,"window_days":0,"note":"window_days=0 means lifetime"}'::jsonb),
 ('ads', '{"cost_per_view_cents":2,"cost_per_click_cents":10,"cost_per_1000_impressions_cents":50,"min_daily_budget_cents":500,"currency":"USD","min_qualifying_view_seconds":5,"frequency_cap_per_user_per_day":3,"enabled_placements":["video_feed","shorts_feed","stories","home_feed","music","search"]}'::jsonb),
 ('limits', '{"max_video_mb":2048,"max_audio_mb":100,"max_image_mb":10,"max_story_video_mb":100,"max_short_seconds":180}'::jsonb),
 ('categories', '["Music","Gaming","Education","News","Entertainment","Sports","Technology","Comedy","Lifestyle","Travel","Food","Health"]'::jsonb),
 ('revenue_share', '{"creator_percent":55}'::jsonb)
on conflict (key) do nothing;

-- ---------- Monetization ----------
create table if not exists public.creator_monetization (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'not_applied' check (status in ('not_applied','pending','approved','rejected','suspended')),
  applied_at timestamptz, reviewed_at timestamptz, reviewed_by uuid references auth.users(id),
  rejection_reason text, suspension_reason text,
  policy_accepted_at timestamptz,
  snapshot jsonb,   -- eligibility numbers at application time
  updated_at timestamptz not null default now()
);
create table if not exists public.creator_earnings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_start date not null, period_end date not null,
  source text not null default 'ads', amount_cents bigint not null check (amount_cents >= 0),
  currency text not null default 'USD',
  status text not null default 'pending' check (status in ('pending','approved','paid','void')),
  note text, created_at timestamptz not null default now()
);
create index if not exists creator_earnings_user_idx on public.creator_earnings (user_id, period_start desc);
create table if not exists public.creator_payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0), currency text not null default 'USD',
  method text not null check (method in ('mtn_momo','airtel_money','bank','stripe','manual')),
  destination text,
  status text not null default 'requested' check (status in ('requested','processing','paid','failed','cancelled','unconfigured')),
  provider_ref text, failure_reason text,
  created_at timestamptz not null default now(), processed_at timestamptz
);
create index if not exists creator_payouts_user_idx on public.creator_payouts (user_id, created_at desc);

-- Eligibility is computed from VALID (fraud-filtered) data only, inside the database, so the client cannot influence it.
create or replace function public.creator_eligibility(p_user uuid, p_window_days int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare f int; l bigint; sv bigint; since timestamptz := case when p_window_days > 0 then now() - make_interval(days => p_window_days) else '-infinity'::timestamptz end;
begin
  select followers_count into f from public.profiles where id = p_user;
  -- Eligible likes: distinct likers who are not the author, on published, non-removed content, within the window.
  select count(*) into l from public.content_likes cl join public.content c on c.id = cl.content_id
    where c.author_id = p_user and cl.user_id <> p_user and c.status = 'published' and c.copyright_status not in ('removed','restricted') and cl.created_at >= since;
  -- Eligible Shorts views: valid views only (no self views / velocity-flagged), Shorts only.
  select count(*) into sv from public.content_views v join public.content c on c.id = v.content_id
    where c.author_id = p_user and c.kind = 'short' and c.status = 'published' and v.is_valid and v.created_at >= since;
  return jsonb_build_object('followers', coalesce(f,0), 'eligible_likes', l, 'eligible_shorts_views', sv);
end $$;
revoke all on function public.creator_eligibility(uuid,int) from public, anon, authenticated;

-- ---------- Advertising ----------
create table if not exists public.advertisers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  business_name text not null, contact_email text, country text,
  status text not null default 'pending' check (status in ('pending','approved','suspended')),
  balance_cents bigint not null default 0 check (balance_cents >= 0),
  currency text not null default 'USD',
  created_at timestamptz not null default now()
);
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.advertisers(user_id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  description text,
  objective text not null check (objective in ('video_views','website_clicks','awareness')),
  placements text[] not null check (array_length(placements,1) >= 1),
  target_countries text[] not null default '{}', target_interests text[] not null default '{}',
  audience text not null default 'all',
  total_budget_cents bigint not null check (total_budget_cents >= 100),
  daily_budget_cents bigint not null check (daily_budget_cents >= 100),
  spent_cents bigint not null default 0,
  cost_per_view_cents numeric(10,4), cost_per_click_cents numeric(10,4), cost_per_1000_cents numeric(10,4),
  start_at timestamptz not null, end_at timestamptz not null,
  status text not null default 'pending_review' check (status in ('draft','pending_review','approved','rejected','active','paused','completed','suspended')),
  review_note text, reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
  impressions bigint not null default 0, eligible_views bigint not null default 0, invalid_views bigint not null default 0, clicks bigint not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (end_at > start_at), check (daily_budget_cents <= total_budget_cents)
);
create index if not exists ad_campaigns_adv_idx on public.ad_campaigns (advertiser_id, created_at desc);
create index if not exists ad_campaigns_status_idx on public.ad_campaigns (status, start_at, end_at);
create table if not exists public.ad_creatives (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  media_type text not null check (media_type in ('image','video')),
  media_url text not null, thumbnail_url text,
  headline text check (headline is null or char_length(headline) <= 90),
  body text check (body is null or char_length(body) <= 300),
  destination_url text not null check (destination_url ~* '^https?://'),
  cta text not null default 'Learn more',
  duration_seconds integer,
  created_at timestamptz not null default now()
);
create index if not exists ad_creatives_campaign_idx on public.ad_creatives (campaign_id);
create table if not exists public.ad_daily_spend (campaign_id uuid not null references public.ad_campaigns(id) on delete cascade, day date not null, spent_cents bigint not null default 0, primary key (campaign_id, day));
create table if not exists public.ad_events (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  creative_id uuid references public.ad_creatives(id) on delete set null,
  event_type text not null check (event_type in ('impression','view','click')),
  placement text not null,
  viewer_id uuid references auth.users(id) on delete set null,
  session_key text not null, ip_hash text, country text,
  watch_seconds integer, is_valid boolean not null default true, invalid_reason text,
  cost_cents numeric(10,4) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ad_events_campaign_idx on public.ad_events (campaign_id, created_at desc);
create index if not exists ad_events_freq_idx on public.ad_events (campaign_id, session_key, event_type, created_at desc);
create unique index if not exists ad_events_dedupe_idx on public.ad_events (campaign_id, session_key, event_type, placement, (date_trunc('minute', created_at at time zone 'utc'))) where event_type <> 'impression';
create table if not exists public.ad_transactions (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.advertisers(user_id) on delete cascade,
  campaign_id uuid references public.ad_campaigns(id) on delete set null,
  kind text not null check (kind in ('deposit','campaign_charge','refund','adjustment')),
  amount_cents bigint not null, currency text not null default 'USD',
  provider text, provider_ref text,
  status text not null default 'pending' check (status in ('pending','succeeded','failed','unconfigured','cancelled')),
  note text, created_at timestamptz not null default now()
);
create index if not exists ad_tx_adv_idx on public.ad_transactions (advertiser_id, created_at desc);

-- Atomic, server-side billing. The client never supplies cost or validity.
-- Returns {ok, charged_cents, reason}. Campaign is auto-completed when budget is exhausted; never overspends total or daily budget.
create or replace function public.ad_record_event(p_campaign uuid, p_creative uuid, p_type text, p_placement text, p_viewer uuid, p_session text, p_ip_hash text, p_country text, p_watch int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.ad_campaigns; s jsonb; cost numeric := 0; valid boolean := true; reason text; today date := (now() at time zone 'utc')::date;
  spent_today bigint; remaining bigint; freq int; minsec int; cap int; charge bigint; adv_owner uuid; bal bigint;
begin
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if c.status <> 'active' or now() < c.start_at or now() > c.end_at then return jsonb_build_object('ok', false, 'reason', 'inactive'); end if;
  if not (p_placement = any (c.placements)) then return jsonb_build_object('ok', false, 'reason', 'bad_placement'); end if;
  select value into s from public.app_settings where key = 'ads';
  minsec := coalesce((s->>'min_qualifying_view_seconds')::int, 5);
  cap := coalesce((s->>'frequency_cap_per_user_per_day')::int, 3);
  adv_owner := c.advertiser_id;

  if p_viewer is not null and p_viewer = adv_owner then valid := false; reason := 'own_ad'; end if;
  if p_type = 'view' and coalesce(p_watch,0) < minsec then valid := false; reason := coalesce(reason,'too_short'); end if;
  if p_type = 'impression' then
    select count(*) into freq from public.ad_events where campaign_id = p_campaign and session_key = p_session and event_type = 'impression' and created_at > now() - interval '1 day';
    if freq >= cap then return jsonb_build_object('ok', false, 'reason', 'frequency_cap'); end if;
  end if;
  if p_type <> 'impression' then
    select count(*) into freq from public.ad_events where campaign_id = p_campaign and ip_hash = p_ip_hash and event_type = p_type and created_at > now() - interval '1 hour';
    if freq >= 3 then valid := false; reason := coalesce(reason,'ip_velocity'); end if;
    if not exists (select 1 from public.ad_events e where e.campaign_id = p_campaign and e.session_key = p_session and e.event_type = 'impression' and e.created_at > now() - interval '1 day') then
      valid := false; reason := coalesce(reason,'no_prior_impression');
    end if;
  end if;

  if valid then
    cost := case
      when p_type = 'view' and c.objective = 'video_views' then coalesce(c.cost_per_view_cents, (s->>'cost_per_view_cents')::numeric)
      when p_type = 'click' and c.objective = 'website_clicks' then coalesce(c.cost_per_click_cents, (s->>'cost_per_click_cents')::numeric)
      when p_type = 'impression' and c.objective = 'awareness' then coalesce(c.cost_per_1000_cents, (s->>'cost_per_1000_impressions_cents')::numeric) / 1000.0
      else 0 end;
  end if;

  insert into public.ad_daily_spend (campaign_id, day) values (p_campaign, today) on conflict do nothing;
  select spent_cents into spent_today from public.ad_daily_spend where campaign_id = p_campaign and day = today for update;
  remaining := least(c.total_budget_cents - c.spent_cents, c.daily_budget_cents - spent_today);
  if cost > 0 and remaining < ceil(cost) then
    if c.total_budget_cents - c.spent_cents < ceil(cost) then update public.ad_campaigns set status = 'completed', updated_at = now() where id = p_campaign; end if;
    return jsonb_build_object('ok', false, 'reason', 'budget_exhausted');
  end if;
  charge := ceil(cost)::bigint;   -- whole cents; fractional impression costs round up per event but are small
  if charge > 0 then
    select balance_cents into bal from public.advertisers where user_id = adv_owner for update;
    if coalesce(bal,0) < charge then
      update public.ad_campaigns set status = 'paused', review_note = 'Paused: insufficient advertiser balance', updated_at = now() where id = p_campaign;
      return jsonb_build_object('ok', false, 'reason', 'insufficient_balance');
    end if;
    update public.advertisers set balance_cents = balance_cents - charge where user_id = adv_owner;
    update public.ad_daily_spend set spent_cents = spent_cents + charge where campaign_id = p_campaign and day = today;
    insert into public.ad_transactions (advertiser_id, campaign_id, kind, amount_cents, status, provider, note) values (adv_owner, p_campaign, 'campaign_charge', -charge, 'succeeded', 'internal_ledger', p_type);
  end if;

  begin
    insert into public.ad_events (campaign_id, creative_id, event_type, placement, viewer_id, session_key, ip_hash, country, watch_seconds, is_valid, invalid_reason, cost_cents)
    values (p_campaign, p_creative, p_type, p_placement, p_viewer, p_session, p_ip_hash, p_country, p_watch, valid, reason, charge);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end;
  update public.ad_campaigns set
    impressions = impressions + (case when p_type='impression' then 1 else 0 end),
    eligible_views = eligible_views + (case when p_type='view' and valid then 1 else 0 end),
    invalid_views = invalid_views + (case when p_type='view' and not valid then 1 else 0 end),
    clicks = clicks + (case when p_type='click' and valid then 1 else 0 end),
    spent_cents = spent_cents + charge, updated_at = now()
  where id = p_campaign;
  if c.spent_cents + charge >= c.total_budget_cents then update public.ad_campaigns set status = 'completed' where id = p_campaign; end if;
  return jsonb_build_object('ok', valid, 'charged_cents', charge, 'reason', reason);
end $$;
revoke all on function public.ad_record_event(uuid,uuid,text,text,uuid,text,text,text,int) from public, anon, authenticated;

-- Move campaign lifecycle by time: approved -> active at start, active -> completed at end.
create or replace function public.ad_advance_lifecycle() returns void language sql security definer set search_path = public as $$
  update public.ad_campaigns set status = 'active', updated_at = now() where status = 'approved' and now() >= start_at and now() < end_at;
  update public.ad_campaigns set status = 'completed', updated_at = now() where status in ('active','approved','paused') and now() >= end_at;
$$;
revoke all on function public.ad_advance_lifecycle() from public, anon, authenticated;

-- ---------- Copyright ----------
create table if not exists public.copyright_scans (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('content','track')), target_id uuid not null,
  provider text not null, status text not null check (status in ('pending','scanning','no_match','potential_match','failed','not_configured')),
  match_title text, match_owner text, confidence real, raw jsonb,
  created_at timestamptz not null default now(), completed_at timestamptz
);
create index if not exists copyright_scans_target_idx on public.copyright_scans (target_type, target_id);
create table if not exists public.copyright_claims (
  id uuid primary key default gen_random_uuid(),
  claimant_id uuid references auth.users(id) on delete set null,
  claimant_name text not null, claimant_email text not null,
  target_type text not null check (target_type in ('content','track')), target_id uuid not null,
  work_description text not null check (char_length(work_description) between 10 and 4000),
  evidence_url text, good_faith_statement boolean not null default false, signature text not null,
  status text not null default 'submitted' check (status in ('submitted','reviewing','upheld','rejected','withdrawn')),
  decision_note text, decided_by uuid references auth.users(id), decided_at timestamptz,
  source text not null default 'manual' check (source in ('manual','scan')),
  created_at timestamptz not null default now()
);
create index if not exists copyright_claims_status_idx on public.copyright_claims (status, created_at desc);
create table if not exists public.copyright_disputes (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.copyright_claims(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'dispute' check (kind in ('dispute','appeal')),
  statement text not null check (char_length(statement) between 10 and 4000),
  status text not null default 'open' check (status in ('open','accepted','rejected')),
  decision_note text, decided_by uuid references auth.users(id), decided_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.copyright_strikes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  claim_id uuid references public.copyright_claims(id) on delete set null,
  active boolean not null default true, created_at timestamptz not null default now(), expires_at timestamptz not null default (now() + interval '90 days')
);
create index if not exists copyright_strikes_user_idx on public.copyright_strikes (user_id, active);

-- ---------- Payment provider records (honest status; nothing is marked paid without a provider confirmation) ----------
create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('advertiser_deposit','creator_payout')),
  provider text not null, amount_cents bigint not null check (amount_cents > 0), currency text not null default 'USD',
  status text not null default 'pending' check (status in ('pending','requires_action','succeeded','failed','unconfigured','cancelled')),
  provider_ref text, redirect_url text, error text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists payment_intents_user_idx on public.payment_intents (user_id, created_at desc);

-- ---------- RLS ----------
alter table public.creator_monetization enable row level security; alter table public.creator_earnings enable row level security; alter table public.creator_payouts enable row level security;
alter table public.advertisers enable row level security; alter table public.ad_campaigns enable row level security; alter table public.ad_creatives enable row level security;
alter table public.ad_daily_spend enable row level security; alter table public.ad_events enable row level security; alter table public.ad_transactions enable row level security;
alter table public.copyright_scans enable row level security; alter table public.copyright_claims enable row level security; alter table public.copyright_disputes enable row level security;
alter table public.copyright_strikes enable row level security; alter table public.payment_intents enable row level security;

drop policy if exists cm_read on public.creator_monetization; create policy cm_read on public.creator_monetization for select using (auth.uid() = user_id);
drop policy if exists ce_read on public.creator_earnings; create policy ce_read on public.creator_earnings for select using (auth.uid() = user_id);
drop policy if exists cp_read on public.creator_payouts; create policy cp_read on public.creator_payouts for select using (auth.uid() = user_id);
-- All writes to the three tables above, plus payment_intents / ad_events / ad_transactions / copyright_* decisions, are server-side (service role).
drop policy if exists adv_read on public.advertisers; create policy adv_read on public.advertisers for select using (auth.uid() = user_id);
drop policy if exists adc_read on public.ad_campaigns; create policy adc_read on public.ad_campaigns for select using (auth.uid() = advertiser_id);
drop policy if exists adcr_read on public.ad_creatives; create policy adcr_read on public.ad_creatives for select using (exists (select 1 from public.ad_campaigns c where c.id = campaign_id and c.advertiser_id = auth.uid()));
drop policy if exists atx_read on public.ad_transactions; create policy atx_read on public.ad_transactions for select using (auth.uid() = advertiser_id);
drop policy if exists ads_read on public.ad_daily_spend; create policy ads_read on public.ad_daily_spend for select using (exists (select 1 from public.ad_campaigns c where c.id = campaign_id and c.advertiser_id = auth.uid()));
drop policy if exists cc_read on public.copyright_claims; create policy cc_read on public.copyright_claims for select using (claimant_id = auth.uid() or exists (select 1 from public.content c where c.id = target_id and c.author_id = auth.uid()) or exists (select 1 from public.music_tracks t where t.id = target_id and t.owner_id = auth.uid()));
drop policy if exists cd_read on public.copyright_disputes; create policy cd_read on public.copyright_disputes for select using (user_id = auth.uid());
drop policy if exists cs_read2 on public.copyright_strikes; create policy cs_read2 on public.copyright_strikes for select using (user_id = auth.uid());
drop policy if exists csc_read on public.copyright_scans; create policy csc_read on public.copyright_scans for select using (
  exists (select 1 from public.content c where c.id = target_id and c.author_id = auth.uid()) or exists (select 1 from public.music_tracks t where t.id = target_id and t.owner_id = auth.uid()));
drop policy if exists pi_read on public.payment_intents; create policy pi_read on public.payment_intents for select using (auth.uid() = user_id);
