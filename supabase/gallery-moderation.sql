-- ============================================================================
-- STIKERKU.ID — MODERASI GALERI (14 Des 2026)
-- Jalankan SEKALI di Supabase Dashboard → SQL Editor, proyek "stikerku"
-- (ref peagzyjdicvddwaewnik). Aman dijalankan ulang (idempoten).
-- Prasyarat: supabase/admin.sql sudah jalan (admin_users + assert_admin).
--
-- Cara kerja: stiker yang "dihapus" admin dicatat di gallery_hidden.
-- Proxy Cloudflare (functions/api) menyaring daftar galeri publik dan
-- menolak berkas stiker tersembunyi (404) untuk publik. Berkas asli di
-- panel TIDAK dihapus, jadi admin bisa memulihkan kapan pun (unhide).
-- Keamanan: hide/unhide/list hanya lewat RPC SECURITY DEFINER yang
-- memeriksa assert_admin() — hanya akun Google Kholi. Daftar ID
-- tersembunyi boleh dibaca publik (gallery_hidden_ids) karena proxy
-- tepi membutuhkannya; isinya hanya ID acak, tanpa data pengguna.
-- ============================================================================

create table if not exists public.gallery_hidden (
  sticker_id text primary key,
  hidden_at timestamptz not null default now(),
  hidden_by text
);

alter table public.gallery_hidden enable row level security;
revoke all on public.gallery_hidden from anon, authenticated;

-- Daftar ID tersembunyi untuk proxy tepi (publik, hanya ID).
create or replace function public.gallery_hidden_ids()
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(jsonb_agg(sticker_id), '[]'::jsonb)
    from public.gallery_hidden;
$$;

create or replace function public.admin_hide_gallery(p_sticker_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  if coalesce(p_sticker_id, '') !~ '^[A-Za-z0-9_-]{8,128}$' then
    raise exception 'invalid_sticker_id';
  end if;
  insert into public.gallery_hidden (sticker_id, hidden_by)
  values (p_sticker_id, lower(coalesce(auth.jwt() ->> 'email', '')))
  on conflict (sticker_id) do nothing;
  return jsonb_build_object('ok', true, 'sticker_id', p_sticker_id, 'hidden', true);
end;
$$;

create or replace function public.admin_unhide_gallery(p_sticker_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  if coalesce(p_sticker_id, '') !~ '^[A-Za-z0-9_-]{8,128}$' then
    raise exception 'invalid_sticker_id';
  end if;
  delete from public.gallery_hidden where sticker_id = p_sticker_id;
  return jsonb_build_object('ok', true, 'sticker_id', p_sticker_id, 'hidden', false);
end;
$$;

create or replace function public.admin_list_hidden_gallery()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.hidden_at desc)
    from (
      select sticker_id, hidden_at, hidden_by
        from public.gallery_hidden
       order by hidden_at desc
       limit 500
    ) t
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.gallery_hidden_ids() to anon, authenticated;
grant execute on function public.admin_hide_gallery(text) to anon, authenticated;
grant execute on function public.admin_unhide_gallery(text) to anon, authenticated;
grant execute on function public.admin_list_hidden_gallery() to anon, authenticated;
