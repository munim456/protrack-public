-- ProTrack: order tracking for Design -> Print -> Heat press.
-- Rules live here, not in the website: the browser can only read rows its role may see,
-- and every change goes through one of the functions at the bottom.
-- Runs as one transaction. If tables with these names already exist it stops and changes nothing.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create type public.staff_role as enum ('admin', 'manager', 'designer', 'printer', 'heatpress');
create type public.work_step as enum ('design', 'print', 'press');

-- One row. The time zone decides when a factory day starts.
create table private.settings (
  only_row boolean primary key default true check (only_row),
  time_zone text not null default 'Asia/Dhaka'
);
insert into private.settings default values;

create function private.zone() returns text
language sql stable security definer set search_path = '' as
$$ select time_zone from private.settings $$;

create function private.today() returns date
language sql stable security definer set search_path = '' as
$$ select (now() at time zone (select time_zone from private.settings))::date $$;

-- Tables ---------------------------------------------------------------------

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  requested_role public.staff_role,             -- what the person asked for at sign-up
  role public.staff_role,                       -- what the owner gave them
  active boolean not null default false,        -- nobody gets in until the owner approves
  created_at timestamptz not null default now(),
  check (not active or role is not null)
);

create table public.customers (
  id bigint generated always as identity primary key,
  name text not null check (length(btrim(name)) between 1 and 120),
  phone text check (length(phone) <= 40),
  created_at timestamptz not null default now()
);
create unique index customers_name_key on public.customers (lower(btrim(name)));

create table public.orders (
  id uuid primary key,                          -- made by the browser, so a retry can't add an order twice
  order_no bigint generated always as identity unique,
  customer_id bigint not null references public.customers (id),
  pieces integer not null check (pieces between 1 and 1000000),
  notes text not null default '' check (length(notes) <= 2000),
  order_day date not null default private.today(),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.staff (user_id),
  design_done_at timestamptz, design_done_by uuid references public.staff (user_id),
  print_done_at timestamptz,  print_done_by uuid references public.staff (user_id),
  press_done_at timestamptz,  press_done_by uuid references public.staff (user_id),
  cancelled_at timestamptz,   cancelled_by uuid references public.staff (user_id),
  constraint design_pair check ((design_done_at is null) = (design_done_by is null)),
  constraint print_pair check ((print_done_at is null) = (print_done_by is null)),
  constraint press_pair check ((press_done_at is null) = (press_done_by is null)),
  constraint cancel_pair check ((cancelled_at is null) = (cancelled_by is null)),
  constraint print_after_design check (print_done_at is null or design_done_at is not null),
  constraint press_after_print check (press_done_at is null or print_done_at is not null)
);
create index orders_day on public.orders (order_day);
create index orders_customer on public.orders (customer_id);
create index orders_open on public.orders (created_at) where press_done_at is null and cancelled_at is null;
create index orders_press_done on public.orders (press_done_at) where press_done_at is not null;

-- Who did what, and when. Nothing can edit or delete a line, including the functions below.
create table public.activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,                                   -- empty when changed from the Supabase dashboard
  action text not null,
  order_id uuid,
  staff_id uuid,
  before jsonb,
  after jsonb
);
create index activity_order on public.activity (order_id, at desc);
create index activity_at on public.activity (at desc);

create function private.no_change() returns trigger language plpgsql set search_path = '' as
$$ begin raise exception 'Activity history cannot be changed' using errcode = '42501'; end $$;
create trigger activity_locked before update or delete on public.activity
  for each row execute function private.no_change();
create trigger activity_no_truncate before truncate on public.activity
  for each statement execute function private.no_change();
create trigger orders_never_deleted before delete on public.orders
  for each row execute function private.no_change();

create function private.log_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare what text;
begin
  if tg_op = 'INSERT' then
    insert into public.activity (actor, action, order_id, after) values (auth.uid(), 'order added', new.id, to_jsonb(new));
    return null;
  end if;
  if new is not distinct from old then return null; end if;
  what := case
    when (new.cancelled_at is null) <> (old.cancelled_at is null) then case when new.cancelled_at is null then 'order restored' else 'order cancelled' end
    when (new.design_done_at is null) <> (old.design_done_at is null) then case when new.design_done_at is null then 'design undone' else 'design done' end
    when (new.print_done_at is null) <> (old.print_done_at is null) then case when new.print_done_at is null then 'print undone' else 'print done' end
    when (new.press_done_at is null) <> (old.press_done_at is null) then case when new.press_done_at is null then 'heat press undone' else 'heat press done' end
    else 'order edited' end;
  insert into public.activity (actor, action, order_id, before, after) values (auth.uid(), what, new.id, to_jsonb(old), to_jsonb(new));
  return null;
end $$;
create trigger orders_log after insert or update on public.orders
  for each row execute function private.log_order();

create function private.log_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new is not distinct from old then return null; end if;
  insert into public.activity (actor, action, staff_id, before, after)
  values (auth.uid(), case tg_op when 'INSERT' then 'staff signed up' else 'staff changed' end, new.user_id,
          case tg_op when 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return null;
end $$;
create trigger staff_log after insert or update on public.staff
  for each row execute function private.log_staff();

-- Sign-up ---------------------------------------------------------------------
-- The sign-up form's role is only a request. Asking for admin is ignored.

create function private.new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare wanted text := new.raw_user_meta_data ->> 'role';
begin
  insert into public.staff (user_id, full_name, requested_role)
  values (new.id,
          left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'New staff'), 120),
          case when wanted in ('manager', 'designer', 'printer', 'heatpress') then wanted::public.staff_role end);
  return new;
end $$;
create trigger protrack_new_user after insert on auth.users
  for each row execute function private.new_user();

-- Run once from the Supabase SQL editor to make yourself the owner:
--   select private.make_owner('you@example.com');
create function private.make_owner(owner_email text) returns text
language plpgsql set search_path = '' as $$
declare who uuid;
begin
  select id into who from auth.users where lower(email) = lower(btrim(owner_email));
  if who is null then raise exception 'No account uses that email. Sign up first.'; end if;
  insert into public.staff (user_id, full_name, role, active) values (who, split_part(owner_email, '@', 1), 'admin', true)
  on conflict (user_id) do update set role = 'admin', active = true;
  return 'Owner set';
end $$;

-- Who may see what --------------------------------------------------------------

create function private.my_role() returns public.staff_role
language sql stable security definer set search_path = '' as
$$ select role from public.staff where user_id = auth.uid() and active $$;

alter table private.settings enable row level security;
alter table public.staff enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.activity enable row level security;

revoke all on public.staff, public.customers, public.orders, public.activity from public, anon, authenticated;
revoke all on private.settings from public, anon, authenticated;
grant select on public.staff, public.customers, public.orders, public.activity to authenticated;

create policy "see yourself, or everyone if you run the floor" on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or (select private.my_role()) in ('admin', 'manager'));

-- Operators see open work, plus what they marked today so they can undo it.
-- Finished orders stay hidden from them, which keeps daily totals with the owner and manager.
create policy "see orders for your role" on public.orders for select to authenticated using (
  (select private.my_role()) in ('admin', 'manager')
  or ((select private.my_role()) in ('designer', 'printer', 'heatpress') and cancelled_at is null
      and (press_done_at is null
           or (press_done_by = (select auth.uid())
               and press_done_at >= ((select private.today())::timestamp at time zone (select private.zone())))))
);
create policy "see customers of orders you can see" on public.customers for select to authenticated using (
  (select private.my_role()) in ('admin', 'manager')
  or exists (select 1 from public.orders o where o.customer_id = customers.id)
);
create policy "owner reads history" on public.activity for select to authenticated
  using ((select private.my_role()) = 'admin');

-- What the website may call --------------------------------------------------------

create function private.need(variadic allowed public.staff_role[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.my_role() is null then raise exception 'Your account is waiting for the owner to approve it' using errcode = '42501'; end if;
  if not private.my_role() = any (allowed) then raise exception 'Your role cannot do this' using errcode = '42501'; end if;
end $$;

create function public.add_order(p_id uuid, p_customer text, p_pieces integer, p_notes text default '') returns public.orders
language plpgsql security definer set search_path = '' as $$
declare cust bigint; o public.orders;
begin
  perform private.need('admin', 'manager');
  if coalesce(btrim(p_customer), '') = '' then raise exception 'Enter the customer' using errcode = '22023'; end if;
  if p_pieces is null or p_pieces < 1 then raise exception 'Pieces must be 1 or more' using errcode = '22023'; end if;
  insert into public.customers (name) values (btrim(p_customer)) on conflict ((lower(btrim(name)))) do nothing;
  select id into cust from public.customers where lower(btrim(name)) = lower(btrim(p_customer));
  insert into public.orders (id, customer_id, pieces, notes, created_by)
  values (p_id, cust, p_pieces, coalesce(btrim(p_notes), ''), auth.uid()) on conflict (id) do nothing;
  select * into o from public.orders where id = p_id;
  return o;
end $$;

create function public.edit_order(p_id uuid, p_customer text, p_pieces integer, p_notes text) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare cust bigint; o public.orders;
begin
  perform private.need('admin', 'manager');
  if coalesce(btrim(p_customer), '') = '' then raise exception 'Enter the customer' using errcode = '22023'; end if;
  if p_pieces is null or p_pieces < 1 then raise exception 'Pieces must be 1 or more' using errcode = '22023'; end if;
  insert into public.customers (name) values (btrim(p_customer)) on conflict ((lower(btrim(name)))) do nothing;
  select id into cust from public.customers where lower(btrim(name)) = lower(btrim(p_customer));
  update public.orders set customer_id = cust, pieces = p_pieces, notes = coalesce(btrim(p_notes), '')
  where id = p_id and cancelled_at is null returning * into o;
  if o.id is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  return o;
end $$;

create function public.cancel_order(p_id uuid, p_cancel boolean default true) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  perform private.need('admin', 'manager');
  select * into o from public.orders where id = p_id for update;
  if o.id is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if (o.cancelled_at is not null) = p_cancel then return o; end if;
  update public.orders set cancelled_at = case when p_cancel then now() end, cancelled_by = case when p_cancel then auth.uid() end
  where id = p_id returning * into o;
  return o;
end $$;

-- p_done true marks the step done, false undoes it. Pressing twice is harmless.
create function public.set_step(p_id uuid, p_step public.work_step, p_done boolean default true) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders; t timestamptz := case when p_done then now() end; me uuid := case when p_done then auth.uid() end;
begin
  perform private.need('admin', case p_step when 'design' then 'designer' when 'print' then 'printer' else 'heatpress' end::public.staff_role);
  select * into o from public.orders where id = p_id for update;
  if o.id is null or o.cancelled_at is not null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if (case p_step when 'design' then o.design_done_at when 'print' then o.print_done_at else o.press_done_at end is not null) = p_done then return o; end if;
  if p_done and p_step = 'print' and o.design_done_at is null then raise exception 'Design is not done yet' using errcode = '55000'; end if;
  if p_done and p_step = 'press' and o.print_done_at is null then raise exception 'Print is not done yet' using errcode = '55000'; end if;
  if not p_done and ((p_step = 'design' and o.print_done_at is not null) or (p_step = 'print' and o.press_done_at is not null)) then
    raise exception 'The next step is already done' using errcode = '55000'; end if;
  if p_step = 'design' then update public.orders set design_done_at = t, design_done_by = me where id = p_id returning * into o;
  elsif p_step = 'print' then update public.orders set print_done_at = t, print_done_by = me where id = p_id returning * into o;
  else update public.orders set press_done_at = t, press_done_by = me where id = p_id returning * into o; end if;
  return o;
end $$;

-- The owner approves people, changes roles and switches accounts off.
create function public.set_staff(p_user uuid, p_role public.staff_role, p_active boolean) returns public.staff
language plpgsql security definer set search_path = '' as $$
declare s public.staff;
begin
  perform private.need('admin');
  lock table public.staff in share row exclusive mode;
  update public.staff set role = p_role, active = p_active where user_id = p_user returning * into s;
  if s.user_id is null then raise exception 'Person not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.staff where role = 'admin' and active) then
    raise exception 'ProTrack needs at least one owner' using errcode = '55000'; end if;
  return s;
end $$;

-- Owner only. finished_pieces counts by the day heat press finished, whatever day the order came in.
create function public.daily_totals(p_from date default null, p_to date default null)
returns table (day date, orders bigint, pieces bigint, completed_pieces bigint, pending_pieces bigint, finished_pieces bigint)
language plpgsql stable security definer set search_path = '' as $$
declare z text := private.zone(); a date := coalesce(p_from, private.today()); b date := coalesce(p_to, p_from, private.today());
begin
  perform private.need('admin');
  if b < a or b - a > 366 then raise exception 'Choose a range of up to a year' using errcode = '22023'; end if;
  return query
  with taken as (
    select o.order_day d, count(*) n, sum(o.pieces) p, coalesce(sum(o.pieces) filter (where o.press_done_at is not null), 0) c
    from public.orders o where o.cancelled_at is null and o.order_day between a and b group by 1),
  finished as (
    select (o.press_done_at at time zone z)::date d, sum(o.pieces) p from public.orders o
    where o.cancelled_at is null and o.press_done_at >= a::timestamp at time zone z and o.press_done_at < (b + 1)::timestamp at time zone z group by 1)
  select g::date, coalesce(t.n, 0)::bigint, coalesce(t.p, 0)::bigint, coalesce(t.c, 0)::bigint, coalesce(t.p - t.c, 0)::bigint, coalesce(f.p, 0)::bigint
  from generate_series(a::timestamp, b::timestamp, interval '1 day') g
  left join taken t on t.d = g::date left join finished f on f.d = g::date order by 1 desc;
end $$;

-- Supabase lets everyone run new functions unless told otherwise.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_role(), private.today(), private.zone() to authenticated;
revoke execute on function public.add_order(uuid, text, integer, text), public.edit_order(uuid, text, integer, text),
  public.cancel_order(uuid, boolean), public.set_step(uuid, public.work_step, boolean),
  public.set_staff(uuid, public.staff_role, boolean), public.daily_totals(date, date) from public, anon;
grant execute on function public.add_order(uuid, text, integer, text), public.edit_order(uuid, text, integer, text),
  public.cancel_order(uuid, boolean), public.set_step(uuid, public.work_step, boolean),
  public.set_staff(uuid, public.staff_role, boolean), public.daily_totals(date, date) to authenticated;

-- Live updates on every open screen.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.staff;
  end if;
end $$;

commit;
