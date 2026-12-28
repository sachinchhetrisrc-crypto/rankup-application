-- =============================================================================
-- RankUp v5 — Migration 0001: Core Schema
-- Online-first Civil Engineering & GK/IQ Exam Prep (Web PWA + Android 6.0–16)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum (
    'super_admin',
    'lead_reviewer',
    'payment_verifier',
    'writer',
    'learner'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.content_status as enum (
    'draft',
    'pending_review',
    'approved',
    'published',
    'rejected',
    'archived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.difficulty_level as enum ('easy', 'medium', 'hard');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum ('esewa', 'khalti', 'fonepay', 'ime_pay', 'bank_qr');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.verification_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.subscription_status as enum ('active', 'trialing', 'expired', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.discount_type as enum ('percent', 'fixed_npr');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 2. Utility updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. RBAC Profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  avatar_url text,
  phone text,
  role public.user_role not null default 'learner',
  active_track_id uuid,
  nec_license_no text,
  nec_verified boolean not null default false,
  streak_days integer not null default 0 check (streak_days >= 0),
  best_streak_days integer not null default 0 check (best_streak_days >= 0),
  streak_shields integer not null default 1 check (streak_shields between 0 and 2),
  last_daily_completed_on date,
  xp_points integer not null default 0 check (xp_points >= 0),
  preferred_theme text not null default 'dark' check (preferred_theme in ('dark', 'light')),
  is_suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create profile row on auth.users signup (defaults strictly to 'learner')
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, 'User'), '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    'learner'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent non-super_admin users from escalating their own role
create or replace function public.prevent_role_self_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role public.user_role;
  is_privileged boolean;
begin
  is_privileged := current_user in ('postgres', 'supabase_admin')
    or coalesce(auth.role(), '') = 'service_role';
  if is_privileged then
    return new;
  end if;

  select role into caller_role from public.profiles where id = auth.uid();

  if new.role is distinct from old.role then
    if coalesce(caller_role::text, '') <> 'super_admin' then
      raise exception 'Only super_admin can change user roles.';
    end if;
  end if;
  if new.nec_verified is distinct from old.nec_verified then
    if coalesce(caller_role::text, '') not in ('super_admin', 'lead_reviewer') then
      raise exception 'Only admins can modify nec_verified status.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_role on public.profiles;
create trigger trg_profiles_protect_role
  before update on public.profiles
  for each row execute function public.prevent_role_self_escalation();

-- -----------------------------------------------------------------------------
-- 4. Exam Taxonomy: Tracks, Syllabus Blueprints, Chapters
-- -----------------------------------------------------------------------------
create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  total_marks integer not null default 50 check (total_marks > 0),
  duration_minutes integer not null default 30 check (duration_minutes > 0),
  negative_marking_ratio numeric(4,3) not null default 0.200 check (negative_marking_ratio >= 0 and negative_marking_ratio <= 1),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_tracks_updated_at on public.tracks;
create trigger trg_tracks_updated_at
  before update on public.tracks
  for each row execute function public.set_updated_at();

do $$ begin
  alter table public.profiles
    add constraint fk_profiles_active_track
    foreign key (active_track_id) references public.tracks(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.syllabus_blueprints (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.tracks(id) on delete cascade,
  code text not null unique,
  title text not null,
  version integer not null default 1 check (version > 0),
  total_questions integer not null default 50 check (total_questions > 0),
  total_marks integer not null default 50 check (total_marks > 0),
  duration_minutes integer not null default 30 check (duration_minutes > 0),
  negative_marking_enabled boolean not null default true,
  negative_marking_ratio numeric(4,3) not null default 0.200 check (negative_marking_ratio >= 0 and negative_marking_ratio <= 1),
  weight_sum_pct numeric(6,2) not null default 0,
  is_published boolean not null default false,
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_blueprints_updated_at on public.syllabus_blueprints;
create trigger trg_blueprints_updated_at
  before update on public.syllabus_blueprints
  for each row execute function public.set_updated_at();

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.tracks(id) on delete cascade,
  blueprint_id uuid references public.syllabus_blueprints(id) on delete cascade,
  code text not null,
  name text not null,
  weight_pct numeric(5,2) not null default 0 check (weight_pct >= 0 and weight_pct <= 100),
  target_pool_size integer not null default 0 check (target_pool_size >= 0),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (blueprint_id, code)
);

drop trigger if exists trg_chapters_updated_at on public.chapters;
create trigger trg_chapters_updated_at
  before update on public.chapters
  for each row execute function public.set_updated_at();

-- Keep weight_sum_pct updated and ENFORCE exact 100.00% sum on published blueprints
create or replace function public.sync_blueprint_weight_sum()
returns trigger
language plpgsql
as $$
declare
  bp_id uuid;
  wsum numeric(6,2);
  bp_published boolean;
begin
  bp_id := coalesce(new.blueprint_id, old.blueprint_id);
  if bp_id is null then
    return coalesce(new, old);
  end if;

  select coalesce(sum(weight_pct), 0) into wsum
  from public.chapters
  where blueprint_id = bp_id;

  select is_published into bp_published
  from public.syllabus_blueprints
  where id = bp_id;

  if bp_published and round(wsum, 2) <> 100.00 then
    raise exception 'Published syllabus blueprint % must have chapter weights summing to 100%% (got %%)', bp_id, wsum;
  end if;

  update public.syllabus_blueprints
  set weight_sum_pct = wsum
  where id = bp_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_chapters_weight_sum on public.chapters;
create constraint trigger trg_chapters_weight_sum
  after insert or update or delete on public.chapters
  deferrable initially deferred
  for each row execute function public.sync_blueprint_weight_sum();

create or replace function public.enforce_blueprint_publish_100()
returns trigger
language plpgsql
as $$
declare
  wsum numeric(6,2);
begin
  select coalesce(sum(weight_pct), 0) into wsum
  from public.chapters
  where blueprint_id = new.id;

  new.weight_sum_pct := wsum;

  if new.is_published and round(wsum, 2) <> 100.00 then
    raise exception 'Cannot publish blueprint %: chapter weights must sum to exactly 100%% (currently %%)', new.code, wsum;
  end if;

  if new.is_published and (old is null or not old.is_published) then
    new.published_at := coalesce(new.published_at, now());
  end if;

  return new;
end;
$$;

drop trigger if exists trg_blueprint_publish_100 on public.syllabus_blueprints;
create trigger trg_blueprint_publish_100
  before insert or update on public.syllabus_blueprints
  for each row execute function public.enforce_blueprint_publish_100();

-- -----------------------------------------------------------------------------
-- 5. Content: Writers, Packs, MCQs, Past Papers, Daily Challenges
-- -----------------------------------------------------------------------------
create table if not exists public.writers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  name text not null,
  book_title text not null default '',
  bio text not null default '',
  is_verified boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_writers_updated_at on public.writers;
create trigger trg_writers_updated_at
  before update on public.writers
  for each row execute function public.set_updated_at();

create table if not exists public.packs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  track_id uuid references public.tracks(id) on delete set null,
  writer_id uuid references public.writers(id) on delete set null,
  is_premium boolean not null default false,
  status public.content_status not null default 'draft',
  source_filename text,
  submitted_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_packs_updated_at on public.packs;
create trigger trg_packs_updated_at
  before update on public.packs
  for each row execute function public.set_updated_at();

create table if not exists public.mcqs (
  id uuid primary key default gen_random_uuid(),
  track_id uuid references public.tracks(id) on delete set null,
  chapter_id uuid references public.chapters(id) on delete set null,
  writer_id uuid references public.writers(id) on delete set null,
  pack_id uuid references public.packs(id) on delete set null,
  question_text text not null,
  option_a text not null,
  option_b text not null,
  option_c text not null,
  option_d text not null,
  correct_option smallint not null check (correct_option between 0 and 3),
  explanation text not null default '',
  diagram_path text,
  difficulty public.difficulty_level not null default 'medium',
  tags text[] not null default '{}',
  source_ref text not null default '',
  status public.content_status not null default 'draft',
  is_premium boolean not null default false,
  submitted_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_mcqs_lookup on public.mcqs (status, track_id, chapter_id);
create index if not exists idx_mcqs_writer on public.mcqs (writer_id, status);
create index if not exists idx_mcqs_pack on public.mcqs (pack_id);

drop trigger if exists trg_mcqs_updated_at on public.mcqs;
create trigger trg_mcqs_updated_at
  before update on public.mcqs
  for each row execute function public.set_updated_at();

create table if not exists public.past_papers (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.tracks(id) on delete cascade,
  title text not null,
  exam_year integer not null check (exam_year between 1990 and 2100),
  exam_body text not null default '',
  question_count integer not null default 50,
  duration_minutes integer not null default 30,
  mcq_ids uuid[] not null default '{}',
  pdf_url text,
  is_premium boolean not null default false,
  status public.content_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_past_papers_updated_at on public.past_papers;
create trigger trg_past_papers_updated_at
  before update on public.past_papers
  for each row execute function public.set_updated_at();

create table if not exists public.daily_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge_date date not null unique,
  code text not null unique,
  title text not null,
  description text not null default '',
  track_id uuid references public.tracks(id) on delete set null,
  duration_minutes integer not null default 8 check (duration_minutes > 0),
  xp_reward integer not null default 10 check (xp_reward >= 0),
  negative_marking_enabled boolean not null default false,
  mcq_ids uuid[] not null default '{}',
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_daily_challenges_updated_at on public.daily_challenges;
create trigger trg_daily_challenges_updated_at
  before update on public.daily_challenges
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Learner Activity: Attempts, Wrong Bank, Bookmarks, Reports
-- -----------------------------------------------------------------------------
create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  track_id uuid references public.tracks(id) on delete set null,
  blueprint_id uuid references public.syllabus_blueprints(id) on delete set null,
  daily_challenge_id uuid references public.daily_challenges(id) on delete set null,
  past_paper_id uuid references public.past_papers(id) on delete set null,
  mode text not null check (mode in ('daily', 'practice', 'mock', 'past_paper', 'wrong_bank', 'writer', 'chapter')),
  title text not null default 'Practice Session',
  total_questions integer not null default 0,
  answered_count integer not null default 0,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  skipped_count integer not null default 0,
  negative_marking_ratio numeric(4,3) not null default 0,
  raw_score numeric(8,2) not null default 0,
  max_score numeric(8,2) not null default 0,
  percentage numeric(5,2) not null default 0,
  duration_seconds integer not null default 0,
  answers jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_attempts_user on public.attempts (user_id, started_at desc);

create table if not exists public.wrong_bank (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mcq_id uuid not null references public.mcqs(id) on delete cascade,
  times_wrong integer not null default 1 check (times_wrong > 0),
  times_retried_right integer not null default 0 check (times_retried_right >= 0),
  last_selected_option smallint check (last_selected_option between 0 and 3),
  resolved boolean not null default false,
  last_wrong_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, mcq_id)
);

create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mcq_id uuid not null references public.mcqs(id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, mcq_id)
);

drop trigger if exists trg_bookmarks_updated_at on public.bookmarks;
create trigger trg_bookmarks_updated_at
  before update on public.bookmarks
  for each row execute function public.set_updated_at();

create table if not exists public.reported_mcqs (
  id uuid primary key default gen_random_uuid(),
  mcq_id uuid not null references public.mcqs(id) on delete cascade,
  reporter_id uuid default auth.uid() references public.profiles(id) on delete set null,
  reason text not null,
  details text not null default '',
  source_screen text not null default 'exam-runner',
  status public.report_status not null default 'open',
  resolution_note text not null default '',
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_reported_mcqs_updated_at on public.reported_mcqs;
create trigger trg_reported_mcqs_updated_at
  before update on public.reported_mcqs
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Social & Rewards: Study Rooms (Realtime), Badges, Reward Payouts
-- -----------------------------------------------------------------------------
create table if not exists public.study_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  track_id uuid references public.tracks(id) on delete set null,
  host_id uuid references public.profiles(id) on delete set null,
  max_members integer not null default 20 check (max_members between 2 and 200),
  active_count integer not null default 0 check (active_count >= 0),
  is_active boolean not null default true,
  scheduled_at timestamptz,
  current_challenge jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_study_rooms_updated_at on public.study_rooms;
create trigger trg_study_rooms_updated_at
  before update on public.study_rooms
  for each row execute function public.set_updated_at();

create table if not exists public.badges (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  icon text not null default 'emoji_events',
  criteria_json jsonb not null default '{}'::jsonb,
  xp_bonus integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.user_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_id uuid not null references public.badges(id) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create table if not exists public.reward_payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  reward_type text not null default 'free_premium_days' check (reward_type in ('free_premium_days', 'cash_npr', 'badge', 'xp')),
  reward_value numeric(10,2) not null default 0,
  status public.verification_status not null default 'pending',
  reference_note text not null default '',
  processed_by uuid references public.profiles(id) on delete set null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 8. NEC ID Verification
-- -----------------------------------------------------------------------------
create table if not exists public.nec_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  license_number text not null,
  discipline text not null default 'Civil Engineering',
  document_path text,
  status public.verification_status not null default 'pending',
  reviewer_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_nec_verifications_updated_at on public.nec_verifications;
create trigger trg_nec_verifications_updated_at
  before update on public.nec_verifications
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. Billing & Monetization: Plans, Promo Codes, QR Configs, Proofs, Subscriptions
-- -----------------------------------------------------------------------------
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  duration_days integer not null check (duration_days > 0),
  price_npr numeric(10,2) not null check (price_npr >= 0),
  features text[] not null default '{}',
  is_popular boolean not null default false,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_plans_updated_at on public.plans;
create trigger trg_plans_updated_at
  before update on public.plans
  for each row execute function public.set_updated_at();

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null default '',
  discount_type public.discount_type not null default 'percent',
  discount_value numeric(10,2) not null check (discount_value > 0),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  redemptions_count integer not null default 0 check (redemptions_count >= 0),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_qr_configs (
  id uuid primary key default gen_random_uuid(),
  provider public.payment_method not null unique,
  display_name text not null,
  merchant_name text not null,
  merchant_id text not null default '',
  qr_image_path text,
  instructions text not null default '',
  is_active boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  promo_code_id uuid references public.promo_codes(id) on delete set null,
  provider public.payment_method not null,
  transaction_ref text not null,
  amount_npr numeric(10,2) not null check (amount_npr >= 0),
  receipt_path text not null,
  status public.verification_status not null default 'pending',
  reviewer_note text not null default '',
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  source text not null default 'web_qr' check (source in ('web_qr', 'play_billing', 'promo', 'reward', 'admin_grant')),
  payment_proof_id uuid references public.payment_proofs(id) on delete set null,
  status public.subscription_status not null default 'active',
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_subscriptions_user_active
  on public.subscriptions (user_id, status, expires_at desc);

-- -----------------------------------------------------------------------------
-- 10. Announcements & Legal Config
-- -----------------------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'banner' check (kind in ('banner', 'notice', 'legal_disclaimer', 'terms', 'privacy')),
  title text not null,
  body text not null,
  severity text not null default 'info' check (severity in ('info', 'success', 'warning', 'error')),
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 11. Append-Only SHA-256 Hash-Chained Audit Logs
-- -----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  seq bigserial primary key,
  id uuid not null default gen_random_uuid() unique,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null default 'system',
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  prev_hash text not null,
  entry_hash text not null unique,
  created_at timestamptz not null default now()
);

create or replace function public.audit_logs_compute_hash()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  last_hash text;
  payload text;
  real_role public.user_role;
begin
  -- Serialize chain appends to avoid forks under concurrent writes
  perform pg_advisory_xact_lock(hashtext('rankup_audit_logs_chain'));

  select entry_hash into last_hash
  from public.audit_logs
  order by seq desc
  limit 1;

  new.prev_hash := coalesce(last_hash, repeat('0', 64));
  new.created_at := coalesce(new.created_at, now());
  if auth.uid() is not null then
    new.actor_id := auth.uid();
    select role into real_role from public.profiles where id = auth.uid();
    new.actor_role := coalesce(real_role::text, 'learner');
  else
    new.actor_role := coalesce(new.actor_role, 'system');
  end if;

  payload := concat_ws('|',
    new.prev_hash,
    coalesce(new.actor_id::text, ''),
    coalesce(new.actor_role, ''),
    new.action,
    new.entity_type,
    coalesce(new.entity_id, ''),
    coalesce(new.metadata::text, '{}'),
    to_char(new.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  );

  new.entry_hash := encode(digest(payload, 'sha256'), 'hex');
  return new;
end;
$$;

drop trigger if exists trg_audit_logs_hash on public.audit_logs;
create trigger trg_audit_logs_hash
  before insert on public.audit_logs
  for each row execute function public.audit_logs_compute_hash();

create or replace function public.audit_logs_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_logs is append-only; % operations are forbidden.', tg_op;
end;
$$;

drop trigger if exists trg_audit_logs_no_update on public.audit_logs;
create trigger trg_audit_logs_no_update
  before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();

-- Enable Supabase Realtime on study_rooms and announcements
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.study_rooms;
    exception when duplicate_object then null; end;
    begin
      alter publication supabase_realtime add table public.announcements;
    exception when duplicate_object then null; end;
  end if;
end;
$$;
