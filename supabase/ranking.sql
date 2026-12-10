-- Ranking global do online (saldo = vitórias − derrotas; geral e da semana).
-- Rodar UMA vez no Supabase (SQL Editor → New query → colar → Run), depois do vitorias.sql.

alter table public.profiles add column if not exists saldo integer generated always as (wins - losses) stored;
alter table public.profiles add column if not exists wk text;
alter table public.profiles add column if not exists wk_wins integer not null default 0;
alter table public.profiles add column if not exists wk_losses integer not null default 0;
alter table public.profiles add column if not exists wk_saldo integer generated always as (wk_wins - wk_losses) stored;
create index if not exists profiles_saldo_idx on public.profiles (saldo desc, wins desc);
create index if not exists profiles_wk_idx on public.profiles (wk, wk_saldo desc);

-- semana ISO no horário de Brasília (ex.: 2026-50)
create or replace function public.week_key() returns text language sql stable as $$
  select to_char(now() at time zone 'America/Sao_Paulo', 'IYYY-IW');
$$;
grant execute on function public.week_key() to anon, authenticated;

-- add_result agora também soma na semana (zera quando a semana vira)
create or replace function public.add_result(w integer, l integer) returns table (wins integer, losses integer)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare k text := public.week_key(); w2 integer := greatest(0, least(w, 50)); l2 integer := greatest(0, least(l, 50));
begin
  return query
  update profiles p set wins = p.wins + w2, losses = p.losses + l2,
    wk_wins = case when p.wk = k then p.wk_wins else 0 end + w2,
    wk_losses = case when p.wk = k then p.wk_losses else 0 end + l2,
    wk = k
  where p.user_id = auth.uid() returning p.wins, p.losses;
end $$;
revoke all on function public.add_result(integer, integer) from public, anon;
grant execute on function public.add_result(integer, integer) to authenticated;
