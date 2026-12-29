-- ============================================================
-- سوق المواشي — مخطط قاعدة البيانات وقواعد الأمان
-- Supabase project: qdckpxjpfcfmneafyads (org: hisabatek)
-- المخطط كله في schema اسمه sooq، منفصل عن باقي التطبيقات في نفس المشروع.
-- شغّل الملف ده كامل في SQL Editor مرة واحدة.
-- ============================================================

create schema if not exists sooq;
grant usage on schema sooq to anon, authenticated;

-- ---------- الأدمن ----------
create table if not exists sooq.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);
alter table sooq.admins enable row level security;

create or replace function sooq.is_admin() returns boolean
language sql stable security definer set search_path = sooq, pg_temp as $$
  select exists (select 1 from sooq.admins a where a.user_id = auth.uid());
$$;

-- ---------- الإعلانات ----------
create table if not exists sooq.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  type text not null check (type in ('bakari','gamusi','ghanam','maaez','hmar','hsan')),
  title text not null check (char_length(title) between 3 and 120),
  price numeric(10,0) not null check (price >= 100 and price <= 100000000),
  age text not null default '' check (char_length(age) <= 40),
  weight numeric(8,0) check (weight is null or (weight > 0 and weight <= 5000)),
  area text not null check (char_length(area) between 2 and 40),
  name text not null check (char_length(name) between 2 and 60),
  phone text not null check (phone ~ '^01[0125][0-9]{8}$'),
  notes text not null default '' check (char_length(notes) <= 1200),
  photos text[] not null check (array_length(photos, 1) between 1 and 2),
  pinned boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists listings_market_idx on sooq.listings (status, expires_at, created_at desc);
create index if not exists listings_owner_idx on sooq.listings (owner_id, created_at desc);
create index if not exists listings_pinned_idx on sooq.listings (pinned);

alter table sooq.listings enable row level security;

-- قراءة: المنشور اللي لسه ما وقفش للكل، وصاحب الإعلان يشوف بتاعه، والأدمن يشوف الكل.
drop policy if exists listings_read on sooq.listings;
create policy listings_read on sooq.listings for select to anon, authenticated
  using (
    (status = 'approved' and expires_at > now())
    or owner_id = auth.uid()
    or sooq.is_admin()
  );

-- إنشاء: بحساب الجهاز نفسه، «قيد المراجعة»، مش مثبت، ومش بتاريخ متلاعب فيه.
drop policy if exists listings_insert on sooq.listings;
create policy listings_insert on sooq.listings for insert to authenticated
  with check (
    owner_id = auth.uid()
    and status = 'pending'
    and pinned = false
    and created_at > now() - interval '10 minutes'
    and created_at < now() + interval '10 minutes'
    and expires_at > now()
    and expires_at <= now() + interval '31 days'
  );

-- حذف: صاحب الإعلان يحذف إعلانه **قبل** الموافقة بس. المنشور يتشال من الأدمن.
drop policy if exists listings_delete_own_pending on sooq.listings;
create policy listings_delete_own_pending on sooq.listings for delete to authenticated
  using (owner_id = auth.uid() and status = 'pending');

-- مفيش أي صلاحية تعديل للزوار. الموافقة والرفض والتثبيت بيمرّوا على دوال الأدمن تحت.

-- ---------- البلاغات وطلبات الحذف ----------
create table if not exists sooq.reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references sooq.listings(id) on delete cascade,
  reporter_id uuid not null default auth.uid(),
  kind text not null default 'report' check (kind in ('report','removal')),
  reason text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  unique (listing_id, reporter_id, kind)
);
create index if not exists reports_listing_idx on sooq.reports (listing_id, created_at desc);

alter table sooq.reports enable row level security;

drop policy if exists reports_insert on sooq.reports;
create policy reports_insert on sooq.reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and (
      (kind = 'report' and exists (
        select 1 from sooq.listings l
         where l.id = listing_id and l.status = 'approved' and l.expires_at > now()))
      or
      (kind = 'removal' and exists (
        select 1 from sooq.listings l
         where l.id = listing_id and l.owner_id = auth.uid()))
    )
  );

-- مفيش قراءة ولا تعديل ولا حذف للبلاغات من الزوار. الأدمن بس عن طريق دالة.

-- ---------- حدود الاستخدام ----------
create or replace function sooq.listings_rate_limit() returns trigger
language plpgsql security definer set search_path = sooq, pg_temp as $$
declare n_hour int; n_day int; n_pending int;
begin
  select count(*) into n_hour from sooq.listings
   where owner_id = new.owner_id and created_at > now() - interval '1 hour';
  if n_hour >= 5 then
    raise exception 'RATE_LIMIT_HOUR' using errcode = 'P0001',
      hint = 'too many listings from this device in the last hour';
  end if;

  select count(*) into n_day from sooq.listings
   where owner_id = new.owner_id and created_at > now() - interval '24 hours';
  if n_day >= 15 then
    raise exception 'RATE_LIMIT_DAY' using errcode = 'P0001',
      hint = 'too many listings from this device in the last day';
  end if;

  select count(*) into n_pending from sooq.listings where status = 'pending';
  if n_pending >= 800 then
    raise exception 'QUEUE_FULL' using errcode = 'P0001',
      hint = 'moderation queue is full';
  end if;

  return new;
end $$;

drop trigger if exists listings_rate on sooq.listings;
create trigger listings_rate before insert on sooq.listings
  for each row execute function sooq.listings_rate_limit();

create or replace function sooq.reports_rate_limit() returns trigger
language plpgsql security definer set search_path = sooq, pg_temp as $$
declare n int;
begin
  select count(*) into n from sooq.reports
   where reporter_id = new.reporter_id and created_at > now() - interval '1 hour';
  if n >= 20 then
    raise exception 'RATE_LIMIT_REPORTS' using errcode = 'P0001',
      hint = 'too many reports from this device in the last hour';
  end if;
  return new;
end $$;

drop trigger if exists reports_rate on sooq.reports;
create trigger reports_rate before insert on sooq.reports
  for each row execute function sooq.reports_rate_limit();

-- ---------- رقم البائع: بيتكشف لإعلان واحد بس وقت الطلب ----------
create or replace function sooq.listing_contact(p_id uuid) returns text
language sql stable security definer set search_path = sooq, pg_temp as $$
  select l.phone from sooq.listings l
   where l.id = p_id
     and (
       (l.status = 'approved' and l.expires_at > now())
       or l.owner_id = auth.uid()
       or sooq.is_admin()
     );
$$;

-- ---------- دوال الأدمن ----------
create or replace function sooq.whoami() returns jsonb
language sql stable security definer set search_path = sooq, pg_temp as $$
  select jsonb_build_object(
    'uid', auth.uid(),
    'email', (select u.email from auth.users u where u.id = auth.uid()),
    'is_admin', sooq.is_admin()
  );
$$;

create or replace function sooq.admin_listings(p_status text default null, p_limit int default 200)
returns setof sooq.listings
language plpgsql stable security definer set search_path = sooq, pg_temp as $$
begin
  if not sooq.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
  return query
    select * from sooq.listings l
     where p_status is null or l.status = p_status
     order by (l.status = 'pending') desc, l.created_at desc
     limit least(coalesce(p_limit, 200), 500);
end $$;

create or replace function sooq.admin_set_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = sooq, pg_temp as $$
begin
  if not sooq.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
  if p_status not in ('approved','rejected','pending') then
    raise exception 'BAD_STATUS' using errcode = '22023';
  end if;
  update sooq.listings
     set status = p_status,
         expires_at = case when p_status = 'approved' then now() + interval '30 days' else expires_at end
   where id = p_id;
end $$;

create or replace function sooq.admin_set_pinned(p_id uuid, p_pinned boolean) returns void
language plpgsql security definer set search_path = sooq, pg_temp as $$
begin
  if not sooq.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
  update sooq.listings set pinned = coalesce(p_pinned, false) where id = p_id;
end $$;

create or replace function sooq.admin_delete(p_id uuid) returns text[]
language plpgsql security definer set search_path = sooq, pg_temp as $$
declare paths text[];
begin
  if not sooq.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
  select photos into paths from sooq.listings where id = p_id;
  delete from sooq.listings where id = p_id;
  return coalesce(paths, '{}');
end $$;

create or replace function sooq.admin_reports(p_limit int default 200)
returns table (
  id uuid, listing_id uuid, kind text, reason text, created_at timestamptz,
  listing_title text, listing_status text, listing_photos text[]
)
language plpgsql stable security definer set search_path = sooq, pg_temp as $$
begin
  if not sooq.is_admin() then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
  return query
    select r.id, r.listing_id, r.kind, r.reason, r.created_at,
           l.title, l.status, l.photos
      from sooq.reports r
      left join sooq.listings l on l.id = r.listing_id
     order by r.created_at desc
     limit least(coalesce(p_limit, 200), 500);
end $$;

create or replace function sooq.admin_stats() returns jsonb
language sql stable security definer set search_path = sooq, pg_temp as $$
  select case when not sooq.is_admin() then '{}'::jsonb else jsonb_build_object(
    'pending',  (select count(*) from sooq.listings where status = 'pending'),
    'approved', (select count(*) from sooq.listings where status = 'approved' and expires_at > now()),
    'expired',  (select count(*) from sooq.listings where status = 'approved' and expires_at <= now()),
    'rejected', (select count(*) from sooq.listings where status = 'rejected'),
    'reports',  (select count(*) from sooq.reports where kind = 'report'),
    'removals', (select count(*) from sooq.reports where kind = 'removal')
  ) end;
$$;

-- ---------- الصلاحيات ----------
revoke all on function sooq.listings_rate_limit() from public;
revoke all on function sooq.reports_rate_limit() from public;

grant execute on function sooq.is_admin() to anon, authenticated;
grant execute on function sooq.listing_contact(uuid) to anon, authenticated;
grant execute on function sooq.whoami() to anon, authenticated;
grant execute on function sooq.admin_listings(text, int) to authenticated;
grant execute on function sooq.admin_set_status(uuid, text) to authenticated;
grant execute on function sooq.admin_set_pinned(uuid, boolean) to authenticated;
grant execute on function sooq.admin_delete(uuid) to authenticated;
grant execute on function sooq.admin_reports(int) to authenticated;
grant execute on function sooq.admin_stats() to authenticated;

-- الزائر بيقرا أعمدة الإعلان المنشور بس. عمود رقم الموبايل **مش** من ضمنها.
grant select (id, owner_id, type, title, price, age, weight, area, name, notes,
              photos, pinned, status, created_at, expires_at)
  on sooq.listings to anon, authenticated;
grant insert on sooq.listings to authenticated;
grant delete on sooq.listings to authenticated;
grant insert on sooq.reports to authenticated;
-- مفيش أي صلاحية على sooq.admins ولا على sooq.reports لغير الأدمن.

-- ---------- صور الإعلانات (Storage) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 1048576,
        array['image/jpeg','image/webp','image/png'])
on conflict (id) do update
  set public = true,
      file_size_limit = 1048576,
      allowed_mime_types = array['image/jpeg','image/webp','image/png'];

drop policy if exists sooq_photos_read on storage.objects;
create policy sooq_photos_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'listing-photos');

-- الرفع لمجلد الجهاز نفسه بس: <uid>/<listing id>/<n>.jpg
drop policy if exists sooq_photos_insert on storage.objects;
create policy sooq_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists sooq_photos_delete on storage.objects;
create policy sooq_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'listing-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or sooq.is_admin())
  );
