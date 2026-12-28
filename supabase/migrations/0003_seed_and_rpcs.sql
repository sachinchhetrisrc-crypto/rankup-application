-- =============================================================================
-- RankUp v5 — Migration 0003: RPC Functions & Starter Seed Data
-- =============================================================================

-- 1. Returns authenticated user's live entitlement & role (safe for Android + Web)
create or replace function public.get_my_entitlement()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  prof record;
  sub record;
begin
  if auth.uid() is null then
    return jsonb_build_object(
      'authenticated', false,
      'role', 'anon',
      'plan', 'free',
      'is_pro', false,
      'expires_at', null
    );
  end if;

  select * into prof from public.profiles where id = auth.uid();

  select s.*, p.name as plan_name, p.slug as plan_slug
  into sub
  from public.subscriptions s
  left join public.plans p on p.id = s.plan_id
  where s.user_id = auth.uid()
    and s.status in ('active','trialing')
    and s.expires_at > now()
  order by s.expires_at desc
  limit 1;

  return jsonb_build_object(
    'authenticated', true,
    'user_id', auth.uid(),
    'email', prof.email,
    'full_name', prof.full_name,
    'role', prof.role,
    'nec_verified', prof.nec_verified,
    'streak_days', prof.streak_days,
    'xp_points', prof.xp_points,
    'plan', case when sub.id is not null then coalesce(sub.plan_slug, 'pro') else 'free' end,
    'plan_name', case when sub.id is not null then coalesce(sub.plan_name, 'RankUp Pro') else 'Free Plan' end,
    'is_pro', sub.id is not null,
    'expires_at', sub.expires_at
  );
end;
$$;

-- 2. Validate promo code server-side without exposing all codes via SELECT
create or replace function public.validate_promo_code(p_code text, p_plan_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  pc record;
  pl record;
  discount_amount numeric(10,2);
  final_price numeric(10,2);
begin
  select * into pl from public.plans where id = p_plan_id and is_active = true;
  if pl.id is null then
    return jsonb_build_object('valid', false, 'reason', 'Plan not found.');
  end if;

  select * into pc
  from public.promo_codes
  where upper(code) = upper(trim(p_code))
    and is_active = true
    and (valid_from is null or valid_from <= now())
    and (valid_until is null or valid_until >= now());

  if pc.id is null then
    return jsonb_build_object('valid', false, 'reason', 'Invalid or expired promo code.');
  end if;

  if pc.max_redemptions is not null and pc.redemptions_count >= pc.max_redemptions then
    return jsonb_build_object('valid', false, 'reason', 'Promo code usage limit reached.');
  end if;

  if pc.discount_type = 'percent' then
    discount_amount := round((pl.price_npr * least(pc.discount_value, 100)) / 100.0, 2);
  else
    discount_amount := least(pc.discount_value, pl.price_npr);
  end if;

  final_price := greatest(0, pl.price_npr - discount_amount);

  return jsonb_build_object(
    'valid', true,
    'promo_code_id', pc.id,
    'code', pc.code,
    'original_npr', pl.price_npr,
    'discount_npr', discount_amount,
    'final_npr', final_price
  );
end;
$$;

-- 3. Weight-matched mock exam sampling RPC (exact syllabus percentages)
create or replace function public.sample_weighted_mock(p_track_slug text, p_total_questions integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tr record;
  bp record;
  ch record;
  need integer;
  picked uuid[] := '{}';
  chunk uuid[];
  remaining integer;
  result jsonb;
begin
  select * into tr from public.tracks where slug = p_track_slug and is_active = true limit 1;
  if tr.id is null then
    raise exception 'Track % not found.', p_track_slug;
  end if;

  select * into bp
  from public.syllabus_blueprints
  where track_id = tr.id and is_published = true
  order by version desc
  limit 1;

  if bp.id is not null then
    for ch in
      select * from public.chapters where blueprint_id = bp.id order by display_order asc
    loop
      need := case when ch.weight_pct > 0 then greatest(1, round((p_total_questions * ch.weight_pct) / 100.0)::integer) else 0 end;
      if array_length(picked, 1) is not null and array_length(picked, 1) + need > p_total_questions then
        need := p_total_questions - array_length(picked, 1);
      end if;
      exit when need <= 0;

      select coalesce(array_agg(q.id), '{}') into chunk
      from (
        select m.id from public.mcqs m
        where m.chapter_id = ch.id and m.status = 'published'
          and not (m.id = any(picked))
        order by random()
        limit need
      ) q;

      picked := picked || chunk;
    end loop;
  end if;

  remaining := p_total_questions - coalesce(array_length(picked, 1), 0);
  if remaining > 0 then
    select coalesce(array_agg(q.id), '{}') into chunk
    from (
      select m.id from public.mcqs m
      where m.status = 'published'
        and (m.track_id = tr.id or m.track_id is null)
        and not (m.id = any(picked))
      order by random()
      limit remaining
    ) q;
    picked := picked || chunk;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'chapter_id', m.chapter_id,
    'question_text', m.question_text,
    'option_a', m.option_a,
    'option_b', m.option_b,
    'option_c', m.option_c,
    'option_d', m.option_d,
    'diagram_path', m.diagram_path,
    'difficulty', m.difficulty
  )), '[]'::jsonb) into result
  from public.mcqs m
  where m.id = any(picked);

  return jsonb_build_object(
    'track_id', tr.id,
    'track_name', tr.name,
    'blueprint_id', bp.id,
    'duration_minutes', coalesce(bp.duration_minutes, tr.duration_minutes),
    'negative_marking_ratio', case when coalesce(bp.negative_marking_enabled, true) then coalesce(bp.negative_marking_ratio, tr.negative_marking_ratio) else 0 end,
    'questions', result
  );
end;
$$;

-- 4. Server-authoritative exam grading & Wrong Bank / Streak update RPC
create or replace function public.submit_exam_attempt(
  p_mode text,
  p_title text,
  p_track_id uuid,
  p_blueprint_id uuid,
  p_daily_challenge_id uuid,
  p_past_paper_id uuid,
  p_negative_ratio numeric,
  p_duration_seconds integer,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  elem jsonb;
  qid uuid;
  sel integer;
  m record;
  total_q integer := 0;
  answered_q integer := 0;
  correct_q integer := 0;
  wrong_q integer := 0;
  skipped_q integer := 0;
  raw_s numeric(8,2);
  pct numeric(5,2);
  graded jsonb := '[]'::jsonb;
  att_id uuid;
  today_d date := (now() at time zone 'Asia/Kathmandu')::date;
begin
  if uid is null then
    raise exception 'Authentication required to submit attempts.';
  end if;

  for elem in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb))
  loop
    total_q := total_q + 1;
    qid := (elem ->> 'mcq_id')::uuid;
    sel := case when (elem ->> 'selected_option') is null then null else (elem ->> 'selected_option')::integer end;

    select id, correct_option, explanation into m from public.mcqs where id = qid;
    if m.id is null then
      continue;
    end if;

    if sel is null or sel < 0 then
      skipped_q := skipped_q + 1;
      graded := graded || jsonb_build_object(
        'mcq_id', qid, 'selected_option', null, 'correct_option', m.correct_option,
        'is_correct', false, 'explanation', m.explanation
      );
    else
      answered_q := answered_q + 1;
      if sel = m.correct_option then
        correct_q := correct_q + 1;
        update public.wrong_bank
          set times_retried_right = times_retried_right + 1,
              resolved = true,
              updated_at = now()
          where user_id = uid and mcq_id = qid;
        graded := graded || jsonb_build_object(
          'mcq_id', qid, 'selected_option', sel, 'correct_option', m.correct_option,
          'is_correct', true, 'explanation', m.explanation
        );
      else
        wrong_q := wrong_q + 1;
        insert into public.wrong_bank (user_id, mcq_id, times_wrong, last_selected_option, resolved, last_wrong_at)
        values (uid, qid, 1, sel, false, now())
        on conflict (user_id, mcq_id) do update
          set times_wrong = public.wrong_bank.times_wrong + 1,
              last_selected_option = sel,
              resolved = false,
              last_wrong_at = now(),
              updated_at = now();
        graded := graded || jsonb_build_object(
          'mcq_id', qid, 'selected_option', sel, 'correct_option', m.correct_option,
          'is_correct', false, 'explanation', m.explanation
        );
      end if;
    end if;
  end loop;

  raw_s := round(correct_q - (wrong_q * greatest(0, coalesce(p_negative_ratio, 0))), 2);
  pct := case when total_q > 0 then round(greatest(0, (raw_s / total_q) * 100.0), 2) else 0 end;

  insert into public.attempts (
    user_id, track_id, blueprint_id, daily_challenge_id, past_paper_id,
    mode, title, total_questions, answered_count, correct_count, wrong_count, skipped_count,
    negative_marking_ratio, raw_score, max_score, percentage, duration_seconds, answers, completed_at
  ) values (
    uid, p_track_id, p_blueprint_id, p_daily_challenge_id, p_past_paper_id,
    p_mode, coalesce(p_title, 'Practice Session'), total_q, answered_q, correct_q, wrong_q, skipped_q,
    coalesce(p_negative_ratio, 0), raw_s, total_q, pct, greatest(0, coalesce(p_duration_seconds, 0)), graded, now()
  ) returning id into att_id;

  -- Update streak & XP when completing a daily challenge (award daily +10 XP once per day)
  if p_mode = 'daily' then
    update public.profiles
      set streak_days = case
            when last_daily_completed_on = today_d then streak_days
            when last_daily_completed_on = today_d - 1 then streak_days + 1
            else 1
          end,
          best_streak_days = greatest(
            best_streak_days,
            case
              when last_daily_completed_on = today_d then streak_days
              when last_daily_completed_on = today_d - 1 then streak_days + 1
              else 1
            end
          ),
          xp_points = case
            when last_daily_completed_on = today_d then xp_points
            else xp_points + 10
          end,
          last_daily_completed_on = today_d
      where id = uid;
  else
    update public.profiles set xp_points = xp_points + greatest(1, correct_q) where id = uid;
  end if;

  return jsonb_build_object(
    'attempt_id', att_id,
    'total_questions', total_q,
    'correct_count', correct_q,
    'wrong_count', wrong_q,
    'skipped_count', skipped_q,
    'raw_score', raw_s,
    'percentage', pct,
    'graded', graded
  );
end;
$$;

-- 5. Verify SHA-256 hash chain integrity of audit_logs (Admin only)
create or replace function public.verify_audit_chain()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  row_rec record;
  expected_prev text := repeat('0', 64);
  payload text;
  calc_hash text;
  checked bigint := 0;
begin
  if not public.is_admin_staff() then
    raise exception 'Admin privileges required.';
  end if;

  for row_rec in select * from public.audit_logs order by seq asc
  loop
    checked := checked + 1;
    if row_rec.prev_hash <> expected_prev then
      return jsonb_build_object('valid', false, 'checked', checked, 'broken_seq', row_rec.seq, 'reason', 'prev_hash mismatch');
    end if;

    payload := concat_ws('|',
      row_rec.prev_hash,
      coalesce(row_rec.actor_id::text, ''),
      coalesce(row_rec.actor_role, ''),
      row_rec.action,
      row_rec.entity_type,
      coalesce(row_rec.entity_id, ''),
      coalesce(row_rec.metadata::text, '{}'),
      to_char(row_rec.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    );
    calc_hash := encode(digest(payload, 'sha256'), 'hex');
    if calc_hash <> row_rec.entry_hash then
      return jsonb_build_object('valid', false, 'checked', checked, 'broken_seq', row_rec.seq, 'reason', 'entry_hash mismatch');
    end if;
    expected_prev := row_rec.entry_hash;
  end loop;

  return jsonb_build_object('valid', true, 'checked', checked, 'head_hash', expected_prev);
end;
$$;

-- 6. Atomic blueprint update & publish RPC (validates exact 100.00% sum)
create or replace function public.publish_syllabus_blueprint(
  p_blueprint_id uuid,
  p_weights jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  elem jsonb;
  wsum numeric(6,2);
begin
  if not public.has_any_role(array['super_admin','lead_reviewer']::public.user_role[]) then
    raise exception 'Admin privileges required to publish blueprints.';
  end if;

  for elem in select * from jsonb_array_elements(coalesce(p_weights, '[]'::jsonb))
  loop
    update public.chapters
      set weight_pct = coalesce((elem ->> 'weight_pct')::numeric, weight_pct)
      where blueprint_id = p_blueprint_id
        and code = elem ->> 'code';
  end loop;

  select coalesce(sum(weight_pct), 0) into wsum
  from public.chapters
  where blueprint_id = p_blueprint_id;

  if round(wsum, 2) <> 100.00 then
    raise exception 'Cannot publish blueprint: weights sum to %% (must equal 100%%).', wsum;
  end if;

  update public.syllabus_blueprints
    set is_published = true,
        weight_sum_pct = wsum,
        published_at = now(),
        published_by = auth.uid()
    where id = p_blueprint_id;

  return jsonb_build_object('ok', true, 'weight_sum_pct', wsum);
end;
$$;

-- -----------------------------------------------------------------------------
-- Seed Starter Data (Idempotent)
-- -----------------------------------------------------------------------------
insert into public.tracks (slug, name, description, total_marks, duration_minutes, negative_marking_ratio, display_order)
values
  ('nec-license', 'NEC License Only', 'Nepal Engineering Council Civil Engineering registration exam.', 50, 30, 0.000, 1),
  ('psc-only', 'PSC / Lok Sewa Only', 'Public Service Commission Civil Engineering + GK/IQ syllabus.', 50, 30, 0.200, 2),
  ('masters-entrance', 'Master''s Entrance', 'IOE / PU / KU M.Sc. Civil Engineering entrance preparation.', 50, 30, 0.100, 3),
  ('civil-engg-50', 'Civil Engg 50-Mark Mock', 'Pure technical Civil Engineering weight-matched sprint.', 50, 30, 0.200, 4),
  ('gk-ability-50', 'GK & Ability 50-Mark Mock', 'Nepal Constitution, Geography, Current Affairs & IQ.', 50, 30, 0.200, 5)
on conflict (slug) do nothing;

-- Draft blueprint -> insert 10 chapters totaling 100% -> mark published
do $$
declare
  tr_id uuid;
  bp_id uuid;
begin
  select id into tr_id from public.tracks where slug = 'nec-license';
  if tr_id is not null then
    insert into public.syllabus_blueprints (track_id, code, title, version, total_questions, total_marks, duration_minutes, negative_marking_enabled, negative_marking_ratio, is_published)
    values (tr_id, 'BP-CIVIL-V1', 'Civil Engineering 10-Chapter Blueprint', 1, 50, 50, 30, true, 0.200, false)
    on conflict (code) do nothing;

    select id into bp_id from public.syllabus_blueprints where code = 'BP-CIVIL-V1';

    if bp_id is not null and not exists (select 1 from public.chapters where blueprint_id = bp_id) then
      insert into public.chapters (track_id, blueprint_id, code, name, weight_pct, target_pool_size, display_order) values
        (tr_id, bp_id, 'CH-01', 'Structural Analysis & RCC', 14, 1500, 1),
        (tr_id, bp_id, 'CH-02', 'Soil Mechanics & Foundation', 12, 1200, 2),
        (tr_id, bp_id, 'CH-03', 'Fluid Mechanics & Hydraulics', 12, 1200, 3),
        (tr_id, bp_id, 'CH-04', 'Surveying & Geomatics', 10, 1000, 4),
        (tr_id, bp_id, 'CH-05', 'Highway & Transportation', 10, 1000, 5),
        (tr_id, bp_id, 'CH-06', 'Building Materials & Construction', 10, 1000, 6),
        (tr_id, bp_id, 'CH-07', 'Water Supply & Sanitary', 10, 1000, 7),
        (tr_id, bp_id, 'CH-08', 'Estimating, Costing & Valuation', 8, 800, 8),
        (tr_id, bp_id, 'CH-09', 'Irrigation & Water Resources', 8, 800, 9),
        (tr_id, bp_id, 'CH-10', 'Engineering Economics & Ethics', 6, 600, 10);

      update public.syllabus_blueprints set is_published = true, published_at = now() where id = bp_id;
    end if;
  end if;
end $$;

insert into public.plans (slug, name, description, duration_days, price_npr, features, is_popular, display_order)
values
  ('free', 'Free Starter', 'Daily Challenge, limited chapter practice, and Wrong Bank basics.', 3650, 0, array['Daily 10-Q Challenge', 'Starter question sets', 'Wrong Bank tracking'], false, 1),
  ('pro-monthly', 'Pro Engineer · Monthly', 'Unlimited weighted mock tests, writer packs, and full analytics.', 30, 299, array['Unlimited 50-Mark Mocks', 'All writer packs & past papers', 'Full Wrong Bank & analytics', 'Realtime Study Rooms'], true, 2),
  ('pro-annual', 'Pro Engineer · Annual', 'Best value full-year access for PSC, NEC & Master''s prep.', 365, 1999, array['Everything in Monthly Pro', 'Priority question errata fixes', 'NEC Verified badge eligibility'], false, 3)
on conflict (slug) do nothing;

insert into public.payment_qr_configs (provider, display_name, merchant_name, merchant_id, instructions, is_active)
values
  ('esewa', 'eSewa', 'RankUp Education Pvt. Ltd.', '9800000000', 'Scan QR in eSewa app, enter plan amount, and upload receipt screenshot.', true),
  ('khalti', 'Khalti', 'RankUp Education Pvt. Ltd.', 'rankup-khalti', 'Pay via Khalti wallet and attach transaction reference ID & screenshot.', true),
  ('fonepay', 'Fonepay / IME', 'RankUp Education Pvt. Ltd.', 'FONEPAY-RANKUP', 'Works with any Nepal bank mobile app supporting Fonepay QR.', true)
on conflict (provider) do nothing;

insert into public.badges (slug, title, description, icon, xp_bonus)
values
  ('streak-7', '7-Day Consistency', 'Completed Daily Challenge 7 days in a row.', 'local_fire_department', 50),
  ('mock-master', 'Mock Veteran', 'Completed 10 full 50-mark weighted mock tests.', 'emoji_events', 100),
  ('nec-verified', 'NEC Verified Engineer', 'Verified Nepal Engineering Council license holder.', 'verified', 75)
on conflict (slug) do nothing;

insert into public.announcements (kind, title, body, severity, is_active)
select 'legal_disclaimer', 'Independent Study Platform', 'RankUp is an independent exam preparation tool and is not affiliated with Lok Sewa Aayog, Nepal Engineering Council, or any government body.', 'info', true
where not exists (
  select 1 from public.announcements where kind = 'legal_disclaimer' and title = 'Independent Study Platform'
);

insert into public.audit_logs (actor_role, action, entity_type, entity_id, metadata)
select 'system', 'SCHEMA_INIT', 'database', 'v5.0.0', '{"note":"Initial online-first Supabase schema seeded"}'::jsonb
where not exists (
  select 1 from public.audit_logs where action = 'SCHEMA_INIT' and entity_id = 'v5.0.0'
);
