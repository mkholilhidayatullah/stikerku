-- ============================================================================
-- STIKERKU.ID — SUPER ADMIN (12 Des 2026)
-- Jalankan SEKALI di Supabase Dashboard → SQL Editor, proyek "stikerku"
-- (ref peagzyjdicvddwaewnik). Aman dijalankan ulang (idempoten).
--
-- Keamanan: semua fungsi admin adalah SECURITY DEFINER dan memeriksa
-- assert_admin() di server — pemanggil harus login Google dengan email
-- yang terdaftar di public.admin_users (hanya Kholi). Pengguna lain /
-- anon ditolak dengan error 'not_admin'. Tidak ada service_role key di web.
-- Tabel baru: admin_users, site_settings, sticker_records — RLS aktif,
-- tanpa policy tulis; hanya pengumuman yang bisa dibaca publik.
-- Data lama (premium_codes, premium_bindings, pengguna) tidak diubah
-- isinya oleh skrip ini; fungsi admin hanya membaca/menulis lewat panel.
--
-- CATATAN KEADAAN SEBELUM SKRIP INI (12 Des 2026): premium_codes +
-- premium_bindings + RPC activate_premium/premium_status sudah ada;
-- belum ada tabel admin/pengumuman/pencatatan pembuat stiker.
-- ============================================================================

-- ---------- Tabel ----------
create table if not exists public.admin_users (
  email text primary key,
  created_at timestamptz not null default now()
);
insert into public.admin_users (email)
values ('mkholilhidayatullah@gmail.com')
on conflict (email) do nothing;

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Pencatatan pembuat stiker BARU (sejak fitur ini live). Stiker lama
-- tidak punya catatan — pembuatnya memang tidak pernah tercatat.
create table if not exists public.sticker_records (
  job_id text primary key,
  user_id uuid not null,
  creator_name text,
  creator_email text,
  kind text,
  status text not null default 'dibuat',
  created_at timestamptz not null default now(),
  published_at timestamptz
);

alter table public.admin_users enable row level security;
alter table public.site_settings enable row level security;
alter table public.sticker_records enable row level security;

revoke all on public.admin_users from anon, authenticated;
revoke all on public.sticker_records from anon, authenticated;
revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon, authenticated;

drop policy if exists "pengumuman dibaca publik" on public.site_settings;
create policy "pengumuman dibaca publik"
  on public.site_settings for select
  to anon, authenticated
  using (key = 'announcement');

-- ---------- Penjaga admin ----------
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select auth.uid() is not null and exists (
    select 1 from public.admin_users
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function public.assert_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end;
$$;

-- Nama kolom premium_bindings/premium_codes dicari dinamis agar fungsi
-- tidak pecah bila skema lama memakai nama kolom yang sedikit berbeda.
create or replace function public.admin_binding_cols()
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select jsonb_build_object(
    'user', (select column_name from information_schema.columns
             where table_schema='public' and table_name='premium_bindings'
               and column_name in ('user_id','uid','id')
             order by case column_name when 'user_id' then 0 when 'uid' then 1 else 2 end limit 1),
    'expiry', (select column_name from information_schema.columns
               where table_schema='public' and table_name='premium_bindings'
                 and column_name in ('expires_at','valid_until','expired_at','expiry')
               limit 1),
    'code', (select column_name from information_schema.columns
             where table_schema='public' and table_name='premium_bindings'
               and column_name in ('code','premium_code')
             limit 1)
  );
$$;

-- ---------- Statistik ----------
create or replace function public.admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_premium_active int := 0;
  v_codes_total int := 0;
  v_codes_used int := 0;
begin
  perform public.assert_admin();
  select count(*) into v_premium_active
    from public.premium_bindings b
   where nullif(to_jsonb(b) ->> 'expires_at', '')::timestamptz > now();
  select count(*) into v_codes_total from public.premium_codes;
  select count(distinct to_jsonb(b) ->> 'code') into v_codes_used
    from public.premium_bindings b
   where to_jsonb(b) ->> 'code' in (
     select to_jsonb(c) ->> 'code' from public.premium_codes c);
  return jsonb_build_object(
    'total_users', (select count(*) from auth.users),
    'premium_active', v_premium_active,
    'codes_total', v_codes_total,
    'codes_used', v_codes_used,
    'codes_unused', greatest(v_codes_total - v_codes_used, 0),
    'new_users_7d', (select count(*) from auth.users
                      where created_at > now() - interval '7 days'),
    'stickers_recorded', (select count(*) from public.sticker_records)
  );
end;
$$;

-- ---------- Daftar pengguna ----------
create or replace function public.admin_list_users(p_search text default '', p_limit int default 200)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t))
    from (
      select
        u.id::text as user_id,
        u.email,
        coalesce(u.raw_user_meta_data ->> 'full_name',
                 u.raw_user_meta_data ->> 'name', '') as name,
        coalesce(u.raw_user_meta_data ->> 'avatar_url',
                 u.raw_user_meta_data ->> 'picture', '') as avatar,
        u.created_at as joined_at,
        (select max(nullif(to_jsonb(b) ->> 'expires_at', '')::timestamptz)
           from public.premium_bindings b
          where to_jsonb(b) ->> 'user_id' = u.id::text) as premium_expires_at,
        (select count(*) from public.sticker_records r
          where r.user_id = u.id) as stickers_made
      from auth.users u
      where coalesce(p_search, '') = ''
         or u.email ilike '%' || p_search || '%'
         or coalesce(u.raw_user_meta_data ->> 'full_name', '') ilike '%' || p_search || '%'
      order by u.created_at desc
      limit greatest(1, least(coalesce(p_limit, 200), 1000))
    ) t
  ), '[]'::jsonb);
end;
$$;

-- ---------- Kelola Premium per pengguna ----------
-- Aktifkan/perpanjang: masa berlaku ditambah dari yang lebih akhir
-- antara sekarang dan kedaluwarsa yang masih berjalan.
create or replace function public.admin_set_premium(p_user_id uuid, p_days int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cols jsonb := public.admin_binding_cols();
  v_user_col text := v_cols ->> 'user';
  v_expiry_col text := v_cols ->> 'expiry';
  v_code_col text := v_cols ->> 'code';
  v_current timestamptz;
  v_new timestamptz;
  v_updated int;
begin
  perform public.assert_admin();
  if p_days is null or p_days < 1 or p_days > 3650 then
    raise exception 'invalid_days';
  end if;
  if v_user_col is null or v_expiry_col is null then
    raise exception 'skema premium_bindings tidak dikenal: %', v_cols;
  end if;
  execute format(
    'select max(%I) from public.premium_bindings where %I::text = $1',
    v_expiry_col, v_user_col)
    into v_current using p_user_id::text;
  v_new := greatest(coalesce(v_current, now()), now()) + make_interval(days => p_days);
  execute format(
    'update public.premium_bindings set %I = $1 where %I::text = $2',
    v_expiry_col, v_user_col)
    using v_new, p_user_id::text;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    if v_code_col is not null then
      execute format(
        'insert into public.premium_bindings (%I, %I, %I) values ($1, $2, $3)',
        v_user_col, v_expiry_col, v_code_col)
        using p_user_id, v_new, 'ADMIN';
    else
      execute format(
        'insert into public.premium_bindings (%I, %I) values ($1, $2)',
        v_user_col, v_expiry_col)
        using p_user_id, v_new;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'expires_at', v_new);
end;
$$;

create or replace function public.admin_revoke_premium(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cols jsonb := public.admin_binding_cols();
begin
  perform public.assert_admin();
  execute format(
    'update public.premium_bindings set %I = now() where %I::text = $1',
    v_cols ->> 'expiry', v_cols ->> 'user')
    using p_user_id::text;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- Kelola kode premium ----------
create or replace function public.admin_list_codes()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc nulls last)
    from (
      select
        to_jsonb(c) ->> 'code' as code,
        coalesce(nullif(to_jsonb(c) ->> 'days', '')::int, 30) as days,
        nullif(to_jsonb(c) ->> 'created_at', '')::timestamptz as created_at,
        (select u.email from public.premium_bindings b
           join auth.users u on u.id::text = to_jsonb(b) ->> 'user_id'
          where to_jsonb(b) ->> 'code' = to_jsonb(c) ->> 'code'
          limit 1) as used_by,
        (select max(nullif(to_jsonb(b) ->> 'expires_at', '')::timestamptz)
           from public.premium_bindings b
          where to_jsonb(b) ->> 'code' = to_jsonb(c) ->> 'code') as used_until
      from public.premium_codes c
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_create_code(p_days int default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_has_days boolean;
  v_tries int := 0;
begin
  perform public.assert_admin();
  if p_days is null or p_days < 1 or p_days > 3650 then
    raise exception 'invalid_days';
  end if;
  select exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'premium_codes'
       and column_name = 'days'
  ) into v_has_days;
  loop
    v_tries := v_tries + 1;
    v_code := 'STIKERKU-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    begin
      if v_has_days then
        insert into public.premium_codes (code, days) values (v_code, p_days);
      else
        insert into public.premium_codes (code) values (v_code);
      end if;
      exit;
    exception when unique_violation then
      if v_tries > 10 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'code', v_code, 'days', p_days);
end;
$$;

-- ---------- Pengumuman web ----------
create or replace function public.admin_set_announcement(p_text text, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  insert into public.site_settings (key, value, updated_at)
  values ('announcement',
          jsonb_build_object('text', coalesce(p_text, ''), 'enabled', coalesce(p_enabled, false)),
          now())
  on conflict (key) do update
    set value = excluded.value, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- Pencatatan pembuat stiker ----------
-- Identitas diambil dari auth.users di server, BUKAN dari kiriman klien,
-- jadi tidak bisa dipalsukan. Hanya pengguna login yang tercatat;
-- tamu tidak tercatat (di panel tampil sebagai tidak tercatat).
create or replace function public.record_sticker(p_job_id text, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if coalesce(p_job_id, '') = '' or length(p_job_id) > 128 then
    raise exception 'invalid_job';
  end if;
  insert into public.sticker_records (job_id, user_id, creator_name, creator_email, kind)
  select p_job_id, u.id,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', ''),
         u.email,
         left(coalesce(p_kind, ''), 32)
    from auth.users u
   where u.id = auth.uid()
  on conflict (job_id) do nothing;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.mark_sticker_published(p_job_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  update public.sticker_records
     set status = 'terbit', published_at = now()
   where job_id = p_job_id and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_list_stickers(p_limit int default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t))
    from (
      select job_id, creator_name, creator_email, kind, status,
             created_at, published_at
        from public.sticker_records
       order by created_at desc
       limit greatest(1, least(coalesce(p_limit, 100), 500))
    ) t
  ), '[]'::jsonb);
end;
$$;

-- ---------- Izin eksekusi RPC ----------
-- Fungsi admin boleh dipanggil siapa pun, tapi assert_admin() di dalam
-- menolak semua selain admin. record_sticker menolak yang belum login.
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.admin_overview() to anon, authenticated;
grant execute on function public.admin_list_users(text, int) to anon, authenticated;
grant execute on function public.admin_set_premium(uuid, int) to anon, authenticated;
grant execute on function public.admin_revoke_premium(uuid) to anon, authenticated;
grant execute on function public.admin_list_codes() to anon, authenticated;
grant execute on function public.admin_create_code(int) to anon, authenticated;
grant execute on function public.admin_set_announcement(text, boolean) to anon, authenticated;
grant execute on function public.admin_list_stickers(int) to anon, authenticated;
grant execute on function public.record_sticker(text, text) to anon, authenticated;
grant execute on function public.mark_sticker_published(text) to anon, authenticated;
revoke execute on function public.assert_admin() from anon, authenticated;
revoke execute on function public.admin_binding_cols() from anon, authenticated;
