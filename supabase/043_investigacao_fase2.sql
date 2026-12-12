-- Longe & Perto — Investigação Fase 2: Linha do Tempo, Interrogatório, Dossiê e Teoria às Cegas (sigilo via RPC).
-- Migração idempotente: pode ser executada novamente sem duplicar dados.

------------------------------------------------------------------------------
-- 1) Novas colunas em public.investigacao_imersao
------------------------------------------------------------------------------
alter table public.investigacao_imersao
  add column if not exists linha_tempo    jsonb       not null default '[]'::jsonb,
  add column if not exists interrogatorio jsonb       not null default '{"perguntas_usadas":0,"limite":5,"historico":[]}'::jsonb,
  add column if not exists dossie         jsonb       not null default '{}'::jsonb,
  add column if not exists iniciado_em    timestamptz not null default now();

------------------------------------------------------------------------------
-- 2) Tabela public.investigacao_teorias (sem policy pública — acesso só via RPC)
------------------------------------------------------------------------------
create table if not exists public.investigacao_teorias (
  id            uuid        primary key default gen_random_uuid(),
  sala_codigo   text        not null references public.salas(codigo) on delete cascade,
  caso_id       text        not null references public.casos(id) on delete cascade,
  jogador       text        not null,
  teoria        jsonb       not null,
  revelado      boolean     not null default false,
  atualizado_em timestamptz not null default now(),
  constraint investigacao_teorias_unico_uk unique (sala_codigo, caso_id, jogador)
);

create index if not exists investigacao_teorias_sala_caso_idx
  on public.investigacao_teorias (sala_codigo, caso_id);

alter table public.investigacao_teorias enable row level security;
-- Nenhuma policy pública de SELECT/INSERT/UPDATE/DELETE para anon ou authenticated.

------------------------------------------------------------------------------
-- 3) RPCs security definer para Teoria às Cegas
------------------------------------------------------------------------------
create or replace function public.inv_enviar_teoria(
  p_sala_codigo text,
  p_caso_id     text,
  p_jogador     text,
  p_teoria      jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_sala_codigo is null or length(trim(p_sala_codigo)) = 0 then
    raise exception 'sala_codigo obrigatorio';
  end if;
  if not exists (select 1 from public.salas s where s.codigo = p_sala_codigo) then
    raise exception 'sala nao encontrada';
  end if;
  if p_caso_id is null or length(trim(p_caso_id)) = 0 then
    raise exception 'caso_id obrigatorio';
  end if;
  if p_jogador is null or p_jogador not in ('0', '1') then
    raise exception 'jogador invalido';
  end if;
  if p_teoria is null or jsonb_typeof(p_teoria) <> 'object' then
    raise exception 'teoria invalida';
  end if;

  insert into public.investigacao_teorias (sala_codigo, caso_id, jogador, teoria, revelado, atualizado_em)
  values (p_sala_codigo, p_caso_id, p_jogador, p_teoria, false, now())
  on conflict (sala_codigo, caso_id, jogador)
  do update set
    teoria = excluded.teoria,
    revelado = false,
    atualizado_em = now();

  return jsonb_build_object('ok', true, 'jogador', p_jogador);
end;
$$;

create or replace function public.inv_status_teorias(
  p_sala_codigo text,
  p_caso_id     text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res jsonb;
begin
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'jogador', t.jogador,
        'enviado', true,
        'revelado', t.revelado
      )
      order by t.jogador
    ),
    '[]'::jsonb
  )
  into v_res
  from public.investigacao_teorias t
  where t.sala_codigo = p_sala_codigo
    and t.caso_id = p_caso_id;

  return v_res;
end;
$$;

create or replace function public.inv_revelar_teorias(
  p_sala_codigo text,
  p_caso_id     text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qtd int;
  v_res jsonb;
begin
  select count(*)
  into v_qtd
  from public.investigacao_teorias t
  where t.sala_codigo = p_sala_codigo
    and t.caso_id = p_caso_id;

  if v_qtd < 2 then
    return jsonb_build_object('ok', false, 'motivo', 'aguardando', 'teorias', '[]'::jsonb);
  end if;

  update public.investigacao_teorias
  set revelado = true,
      atualizado_em = now()
  where sala_codigo = p_sala_codigo
    and caso_id = p_caso_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'jogador', t.jogador,
        'teoria', t.teoria
      )
      order by t.jogador
    ),
    '[]'::jsonb
  )
  into v_res
  from public.investigacao_teorias t
  where t.sala_codigo = p_sala_codigo
    and t.caso_id = p_caso_id;

  return jsonb_build_object('ok', true, 'teorias', v_res);
end;
$$;

create or replace function public.inv_limpar_teorias(
  p_sala_codigo text,
  p_caso_id     text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.investigacao_teorias
  where sala_codigo = p_sala_codigo
    and caso_id = p_caso_id;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.inv_enviar_teoria(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.inv_status_teorias(text, text) to anon, authenticated;
grant execute on function public.inv_revelar_teorias(text, text) to anon, authenticated;
grant execute on function public.inv_limpar_teorias(text, text) to anon, authenticated;
