-- Longe & Perto — Investigação: estado colaborativo de imersão (grifos, quadro com barbante e histórico do Delegado).
-- Migração idempotente: pode ser executada novamente sem duplicar dados.

create table if not exists public.investigacao_imersao (
  id                 uuid primary key default gen_random_uuid(),
  sala_codigo        text not null references public.salas(codigo) on delete cascade,
  caso_id            text not null references public.casos(id) on delete cascade,
  grifos             jsonb not null default '{}'::jsonb,
  quadro             jsonb not null default '{"cartoes":[],"fios":[],"status_suspeitos":{}}'::jsonb,
  delegado_historico jsonb not null default '[]'::jsonb,
  atualizado_em      timestamptz not null default now(),
  constraint investigacao_imersao_sala_caso_uk unique (sala_codigo, caso_id)
);

create index if not exists investigacao_imersao_sala_idx
  on public.investigacao_imersao (sala_codigo, atualizado_em desc);

alter table public.investigacao_imersao enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'investigacao_imersao' and policyname = 'investigacao_imersao_ler'
  ) then
    create policy "investigacao_imersao_ler"
      on public.investigacao_imersao for select to anon, authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'investigacao_imersao' and policyname = 'investigacao_imersao_criar'
  ) then
    create policy "investigacao_imersao_criar"
      on public.investigacao_imersao for insert to anon, authenticated
      with check (exists (select 1 from public.salas s where s.codigo = investigacao_imersao.sala_codigo));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'investigacao_imersao' and policyname = 'investigacao_imersao_atualizar'
  ) then
    create policy "investigacao_imersao_atualizar"
      on public.investigacao_imersao for update to anon, authenticated
      using (true)
      with check (exists (select 1 from public.salas s where s.codigo = investigacao_imersao.sala_codigo));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'investigacao_imersao' and policyname = 'investigacao_imersao_apagar'
  ) then
    create policy "investigacao_imersao_apagar"
      on public.investigacao_imersao for delete to anon, authenticated
      using (true);
  end if;

  alter table public.investigacao_imersao replica identity full;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'investigacao_imersao'
  ) then
    alter publication supabase_realtime add table public.investigacao_imersao;
  end if;
end $$;
