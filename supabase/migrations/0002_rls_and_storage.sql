-- =============================================================================
-- RankUp v5 — Migration 0002: Row-Level Security (RLS) & Storage Buckets
-- =============================================================================

-- Role helper functions (SECURITY DEFINER avoids recursive RLS lookups on profiles)
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'learner'::public.user_role);
$$;

create or replace function public.has_any_role(allowed public.user_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and public.current_user_role() = any(allowed);
$$;

create or replace function public.is_admin_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_any_role(array['super_admin','lead_reviewer','payment_verifier']::public.user_role[]);
$$;

-- Enable RLS on every public table
alter table public.profiles enable row level security;
alter table public.tracks enable row level security;
alter table public.syllabus_blueprints enable row level security;
alter table public.chapters enable row level security;
alter table public.writers enable row level security;
alter table public.packs enable row level security;
alter table public.mcqs enable row level security;
alter table public.past_papers enable row level security;
alter table public.daily_challenges enable row level security;
alter table public.attempts enable row level security;
alter table public.wrong_bank enable row level security;
alter table public.bookmarks enable row level security;
alter table public.reported_mcqs enable row level security;
alter table public.study_rooms enable row level security;
alter table public.badges enable row level security;
alter table public.user_badges enable row level security;
alter table public.reward_payouts enable row level security;
alter table public.nec_verifications enable row level security;
alter table public.plans enable row level security;
alter table public.promo_codes enable row level security;
alter table public.payment_qr_configs enable row level security;
alter table public.payment_proofs enable row level security;
alter table public.subscriptions enable row level security;
alter table public.announcements enable row level security;
alter table public.audit_logs enable row level security;

-- -----------------------------------------------------------------------------
-- Profiles
-- -----------------------------------------------------------------------------
create policy "profiles_select_self_or_staff" on public.profiles
  for select using (id = auth.uid() or public.is_admin_staff());
create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles_admin_all" on public.profiles
  for all using (public.has_any_role(array['super_admin']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- Taxonomy (Tracks, Blueprints, Chapters)
-- -----------------------------------------------------------------------------
create policy "tracks_read_active" on public.tracks
  for select using (is_active = true or public.is_admin_staff());
create policy "tracks_admin_write" on public.tracks
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "blueprints_read_published" on public.syllabus_blueprints
  for select using (is_published = true or public.is_admin_staff());
create policy "blueprints_admin_write" on public.syllabus_blueprints
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "chapters_read_public" on public.chapters
  for select using (
    exists (
      select 1 from public.syllabus_blueprints b
      where b.id = chapters.blueprint_id and b.is_published = true
    ) or public.is_admin_staff()
  );
create policy "chapters_admin_write" on public.chapters
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- Writers, Packs, MCQs, Past Papers, Daily Challenges
-- -----------------------------------------------------------------------------
create policy "writers_read_active" on public.writers
  for select using (is_active = true or public.is_admin_staff());
create policy "writers_admin_write" on public.writers
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "packs_read_published_or_own" on public.packs
  for select using (status = 'published' or submitted_by = auth.uid() or public.is_admin_staff());
create policy "packs_insert_writer_or_auth" on public.packs
  for insert with check (auth.uid() is not null and submitted_by = auth.uid());
create policy "packs_update_own_draft_or_reviewer" on public.packs
  for update using (
    (submitted_by = auth.uid() and status in ('draft','rejected'))
    or public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[])
  );
create policy "packs_delete_admin" on public.packs
  for delete using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "mcqs_read_published_or_own" on public.mcqs
  for select using (status = 'published' or submitted_by = auth.uid() or public.is_admin_staff());
create policy "mcqs_insert_auth" on public.mcqs
  for insert with check (
    auth.uid() is not null
    and submitted_by = auth.uid()
    and (
      status in ('draft','pending_review')
      or public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[])
    )
  );
create policy "mcqs_update_own_or_reviewer" on public.mcqs
  for update using (
    (submitted_by = auth.uid() and status in ('draft','rejected'))
    or public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[])
  );
create policy "mcqs_delete_admin" on public.mcqs
  for delete using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "past_papers_read_published" on public.past_papers
  for select using (status = 'published' or public.is_admin_staff());
create policy "past_papers_admin_write" on public.past_papers
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "daily_challenges_read_published" on public.daily_challenges
  for select using (is_published = true or public.is_admin_staff());
create policy "daily_challenges_admin_write" on public.daily_challenges
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- Learner Activity (Strictly User-Scoped + Admin Visibility)
-- -----------------------------------------------------------------------------
create policy "attempts_own_all" on public.attempts
  for all using (user_id = auth.uid() or public.is_admin_staff())
  with check (user_id = auth.uid() or public.is_admin_staff());

create policy "wrong_bank_own_all" on public.wrong_bank
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "bookmarks_own_all" on public.bookmarks
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "reported_mcqs_insert_auth" on public.reported_mcqs
  for insert with check (auth.uid() is not null and (reporter_id is null or reporter_id = auth.uid()));
create policy "reported_mcqs_select_own_or_reviewer" on public.reported_mcqs
  for select using (reporter_id = auth.uid() or public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));
create policy "reported_mcqs_update_reviewer" on public.reported_mcqs
  for update using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- Social, Badges & Rewards
-- -----------------------------------------------------------------------------
create policy "study_rooms_read_active" on public.study_rooms
  for select using (is_active = true or public.is_admin_staff());
create policy "study_rooms_insert_auth" on public.study_rooms
  for insert with check (auth.uid() is not null and host_id = auth.uid());
create policy "study_rooms_update_host_or_admin" on public.study_rooms
  for update using (host_id = auth.uid() or public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));
create policy "study_rooms_delete_admin" on public.study_rooms
  for delete using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "badges_read_all" on public.badges
  for select using (is_active = true or public.is_admin_staff());
create policy "badges_admin_write" on public.badges
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "user_badges_read_own_or_admin" on public.user_badges
  for select using (user_id = auth.uid() or public.is_admin_staff());
create policy "user_badges_admin_write" on public.user_badges
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

create policy "reward_payouts_read_own_or_admin" on public.reward_payouts
  for select using (user_id = auth.uid() or public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));
create policy "reward_payouts_admin_write" on public.reward_payouts
  for all using (public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- NEC Verifications
-- -----------------------------------------------------------------------------
create policy "nec_select_own_or_reviewer" on public.nec_verifications
  for select using (user_id = auth.uid() or public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));
create policy "nec_insert_own" on public.nec_verifications
  for insert with check (auth.uid() = user_id and status = 'pending');
create policy "nec_update_reviewer" on public.nec_verifications
  for update using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- Billing, Plans, Promo Codes, QR Configs, Proofs, Subscriptions
-- -----------------------------------------------------------------------------
create policy "plans_read_active" on public.plans
  for select using (is_active = true or public.is_admin_staff());
create policy "plans_admin_write" on public.plans
  for all using (public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));

create policy "promo_codes_admin_all" on public.promo_codes
  for all using (public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));

create policy "payment_qr_read_active" on public.payment_qr_configs
  for select using (is_active = true or public.is_admin_staff());
create policy "payment_qr_admin_write" on public.payment_qr_configs
  for all using (public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));

create policy "payment_proofs_select_own_or_verifier" on public.payment_proofs
  for select using (user_id = auth.uid() or public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));
create policy "payment_proofs_insert_own" on public.payment_proofs
  for insert with check (auth.uid() = user_id and status = 'pending');
create policy "payment_proofs_update_verifier" on public.payment_proofs
  for update using (public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));

create policy "subscriptions_select_own_or_staff" on public.subscriptions
  for select using (user_id = auth.uid() or public.is_admin_staff());
create policy "subscriptions_admin_write" on public.subscriptions
  for all using (public.has_any_role(array['super_admin','payment_verifier']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- Announcements & Legal Config
-- -----------------------------------------------------------------------------
create policy "announcements_read_active" on public.announcements
  for select using (is_active = true or public.is_admin_staff());
create policy "announcements_admin_write" on public.announcements
  for all using (public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]));

-- -----------------------------------------------------------------------------
-- Append-Only Audit Logs (No UPDATE/DELETE policies; staff read; auth insert)
-- -----------------------------------------------------------------------------
create policy "audit_logs_read_staff" on public.audit_logs
  for select using (public.is_admin_staff());
create policy "audit_logs_insert_staff" on public.audit_logs
  for insert with check (public.is_admin_staff() or auth.uid() = actor_id);

-- -----------------------------------------------------------------------------
-- Storage Buckets & Policies
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('mcq-diagrams', 'mcq-diagrams', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml']),
  ('merchant-qrs', 'merchant-qrs', true, 3145728, array['image/png','image/jpeg','image/webp']),
  ('payment-proofs', 'payment-proofs', false, 8388608, array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do nothing;

-- mcq-diagrams: public read, writers & admins upload
create policy "storage_mcq_diagrams_read" on storage.objects
  for select using (bucket_id = 'mcq-diagrams');
create policy "storage_mcq_diagrams_insert" on storage.objects
  for insert with check (
    bucket_id = 'mcq-diagrams'
    and (
      public.has_any_role(array['super_admin','lead_reviewer','writer']::public.user_role[])
      or (auth.uid() is not null and (storage.foldername(name))[1] = auth.uid()::text)
    )
  );
create policy "storage_mcq_diagrams_delete" on storage.objects
  for delete using (
    bucket_id = 'mcq-diagrams'
    and public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[])
  );

-- merchant-qrs: public read, payment_verifier & super_admin manage
create policy "storage_merchant_qrs_read" on storage.objects
  for select using (bucket_id = 'merchant-qrs');
create policy "storage_merchant_qrs_write" on storage.objects
  for insert with check (
    bucket_id = 'merchant-qrs'
    and public.has_any_role(array['super_admin','payment_verifier']::public.user_role[])
  );
create policy "storage_merchant_qrs_update" on storage.objects
  for update using (
    bucket_id = 'merchant-qrs'
    and public.has_any_role(array['super_admin','payment_verifier']::public.user_role[])
  );
create policy "storage_merchant_qrs_delete" on storage.objects
  for delete using (
    bucket_id = 'merchant-qrs'
    and public.has_any_role(array['super_admin','payment_verifier']::public.user_role[])
  );

-- payment-proofs: private! Users upload/read strictly under <uid>/ prefix; verifiers read all
create policy "storage_payment_proofs_read" on storage.objects
  for select using (
    bucket_id = 'payment-proofs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_any_role(array['super_admin','payment_verifier']::public.user_role[])
    )
  );
create policy "storage_payment_proofs_insert" on storage.objects
  for insert with check (
    bucket_id = 'payment-proofs'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "storage_payment_proofs_delete_admin" on storage.objects
  for delete using (
    bucket_id = 'payment-proofs'
    and public.has_any_role(array['super_admin']::public.user_role[])
  );
