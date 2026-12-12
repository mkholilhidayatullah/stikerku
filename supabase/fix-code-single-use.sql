-- ============================================================================
-- STIKERKU.ID — PERBAIKAN KODE PREMIUM SEKALI PAKAI (12 Des 2026)
-- Jalankan SEKALI di Supabase Dashboard → SQL Editor, proyek "stikerku"
-- (ref peagzyjdicvddwaewnik). Aman dijalankan ulang (idempoten).
--
-- Bug lama: activate_premium() hanya menolak kode yang sedang aktif
-- milik ORANG LAIN. Kode milik sendiri yang ditempel berulang lolos
-- dan masa berlakunya ditambah lagi setiap kali (terbukti sampai
-- berbulan-bulan). Selain itu binding lama tertimpa kode baru,
-- sehingga riwayat kode terpakai hilang dan kode lama bisa dipakai
-- lagi oleh orang lain.
--
-- Perbaikan: kode diberi penanda hangus permanen di premium_codes
-- (used_at/used_by/used_email/used_until). Sekali ditempel, kode
-- hangus untuk siapa pun — termasuk pemilik pertama, walau binding
-- sudah kedaluwarsa atau tertimpa kode lain. Penempelan ulang
-- mengembalikan {ok:false, error:'code_used'} TANPA menambah masa
-- berlaku. Baris kode dikunci (SELECT ... FOR UPDATE) agar dua
-- penempelan bersamaan tidak bisa sama-sama lolos.
--
-- Data lama tidak dihapus dan masa berlaku pengguna yang sudah
-- aktif tidak diubah; kode yang saat ini tercatat di
-- premium_bindings hanya ditandai sudah terpakai (backfill).
-- ============================================================================

-- ---------- Penanda hangus di premium_codes ----------
alter table public.premium_codes
  add column if not exists used_at timestamptz,
  add column if not exists used_by uuid,
  add column if not exists used_email text,
  add column if not exists used_until timestamptz;

-- Backfill: kode yang sekarang tercatat di binding = sudah terpakai.
update public.premium_codes c
   set used_at    = coalesce(c.used_at, b.activated_at, now()),
       used_by    = coalesce(c.used_by, b.user_id),
       used_email = coalesce(c.used_email, b.email),
       used_until = coalesce(c.used_until, b.expires_at)
  from public.premium_bindings b
 where b.code = c.code
   and c.used_at is null;

-- ---------- activate_premium: satu kode, sekali pakai, lalu hangus ----------
drop function if exists public.activate_premium(text);
create function public.activate_premium(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_row public.premium_codes%rowtype;
  v_email text;
  v_days int;
  v_current timestamptz;
  v_new timestamptz;
  v_updated int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_logged_in');
  end if;
  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  -- Kunci baris kode: penempelan bersamaan antre di sini, yang
  -- kedua akan melihat used_at sudah terisi lalu ditolak.
  select * into v_row
    from public.premium_codes
   where code = v_code
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  -- Sudah pernah dipakai → hangus, untuk siapa pun, tanpa
  -- menambah masa berlaku sedikit pun.
  if v_row.used_at is not null then
    return jsonb_build_object('ok', false, 'error', 'code_used');
  end if;

  -- Pengaman warisan: kode tercatat di binding mana pun tapi
  -- penandanya belum terisi (mis. data lama sebelum backfill
  -- sempat jalan) tetap dianggap sudah terpakai.
  if exists (select 1 from public.premium_bindings b where b.code = v_code) then
    update public.premium_codes c
       set used_at    = coalesce(b.activated_at, now()),
           used_by    = b.user_id,
           used_email = b.email,
           used_until = b.expires_at
      from public.premium_bindings b
     where b.code = c.code
       and c.code = v_code
       and c.used_at is null;
    return jsonb_build_object('ok', false, 'error', 'code_used');
  end if;

  v_days := coalesce(v_row.days, 30);
  if v_days < 1 or v_days > 3650 then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  select u.email into v_email from auth.users u where u.id = v_uid;
  v_email := coalesce(v_email, auth.jwt() ->> 'email');

  -- Masa berlaku baru: ditambah dari yang lebih akhir antara
  -- sekarang dan kedaluwarsa yang masih berjalan (perilaku lama
  -- untuk kode BARU yang berbeda tetap dipertahankan).
  select b.expires_at into v_current
    from public.premium_bindings b
   where b.user_id = v_uid
   for update;
  v_new := greatest(coalesce(v_current, now()), now())
           + make_interval(days => v_days);

  -- Tandai hangus dulu, masih dalam transaksi yang sama. Syarat
  -- used_at is null adalah pengaman atomik kedua setelah kunci baris.
  update public.premium_codes
     set used_at = now(),
         used_by = v_uid,
         used_email = v_email,
         used_until = v_new
   where code = v_code
     and used_at is null;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return jsonb_build_object('ok', false, 'error', 'code_used');
  end if;

  insert into public.premium_bindings
    (user_id, email, code, activated_at, expires_at, updated_at)
  values
    (v_uid, v_email, v_code, now(), v_new, now())
  on conflict (user_id) do update
    set email = excluded.email,
        code = excluded.code,
        expires_at = excluded.expires_at,
        updated_at = now();

  return jsonb_build_object(
    'ok', true,
    'expires_at', v_new,
    'days', v_days
  );
end;
$$;

grant execute on function public.activate_premium(text) to anon, authenticated;

-- ---------- Panel admin membaca penanda hangus ----------
-- used_by/used_until tetap benar walau binding pemiliknya sudah
-- tertimpa kode lain: sumber utamanya penanda di premium_codes,
-- binding hanya cadangan untuk data sebelum penanda ada.
drop function if exists public.admin_list_codes();
create function public.admin_list_codes()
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
        c.code as code,
        coalesce(c.days, 30) as days,
        c.created_at as created_at,
        coalesce(
          c.used_email,
          (select u.email from public.premium_bindings b
             join auth.users u on u.id = b.user_id
            where b.code = c.code
            limit 1)
        ) as used_by,
        coalesce(
          c.used_until,
          (select max(b.expires_at) from public.premium_bindings b
            where b.code = c.code)
        ) as used_until,
        c.used_at as used_at
      from public.premium_codes c
    ) t
  ), '[]'::jsonb);
end;
$$;

-- Statistik kode terpakai ikut membaca penanda hangus, bukan lagi
-- binding yang bisa tertimpa.
drop function if exists public.admin_overview();
create function public.admin_overview()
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
   where b.expires_at > now();
  select count(*) into v_codes_total from public.premium_codes;
  select count(*) into v_codes_used
    from public.premium_codes c
   where c.used_at is not null
      or exists (select 1 from public.premium_bindings b where b.code = c.code);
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

grant execute on function public.admin_list_codes() to anon, authenticated;
grant execute on function public.admin_overview() to anon, authenticated;
