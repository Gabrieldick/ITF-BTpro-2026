-- Pontos do online (estilo Elo): ganhar dá pontos, perder tira; quanto mais forte o adversário, mais vale a vitória
-- (e menos dói a derrota). Todo mundo começa com 1000. Rodar UMA vez no Supabase (SQL Editor → New query →
-- colar → Run), depois do vitorias.sql e do ranking.sql.

alter table public.profiles add column if not exists rating integer not null default 1000;
alter table public.profiles add column if not exists rated_games integer not null default 0;
alter table public.profiles add column if not exists rated_at timestamptz;
create index if not exists profiles_rating_idx on public.profiles (rating desc);

-- won: se você ganhou; opps: contas dos adversários (as que têm conta); cpu_lv: nível da CPU quando o adversário
-- é só a CPU (vale pouco). Devolve a sua pontuação nova e quanto mudou.
create or replace function public.rate_match(won boolean, opps uuid[], cpu_lv integer default 0)
returns table (rating integer, delta integer)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); r integer; n integer; v_last timestamptz; ro numeric; e numeric; k integer; d integer;
begin
  select p.rating, p.rated_games, p.rated_at into r, n, v_last from profiles p where p.user_id = me for update;
  if r is null then return; end if;
  -- no máximo uma partida valendo a cada 45 s (evita somar a mesma partida duas vezes)
  if v_last is not null and now() - v_last < interval '45 seconds' then return query select r, 0; return; end if;
  select avg(p.rating) into ro from profiles p where p.user_id = any(coalesce(opps, '{}')) and p.user_id <> me;
  if ro is null then
    if cpu_lv between 1 and 6 then ro := 700 + cpu_lv * 100; k := 8; else return query select r, 0; return; end if;
  else
    k := case when n < 20 then 40 else 24 end; -- as primeiras 20 partidas mexem mais (acha o seu nível mais rápido)
  end if;
  e := 1 / (1 + power(10, (ro - r) / 400.0));
  d := round(k * ((case when won then 1 else 0 end) - e));
  if won and d < 1 then d := 1; end if;
  if not won and d > -1 then d := -1; end if;
  update profiles p set rating = greatest(0, p.rating + d), rated_games = p.rated_games + 1, rated_at = now()
  where p.user_id = me returning p.rating into r;
  return query select r, d;
end $$;
revoke all on function public.rate_match(boolean, uuid[], integer) from public, anon;
grant execute on function public.rate_match(boolean, uuid[], integer) to authenticated;
