-- 045: RPCs security definer para registrar e remover tokens FCM na tabela public.dispositivos.
-- A tabela public.dispositivos ja existe com RLS ativado e sem SELECT publico.

drop function if exists public.registrar_dispositivo(text, integer, text, text, jsonb);
drop function if exists public.remover_dispositivo(text);

create or replace function public.registrar_dispositivo(
  p_sala text,
  p_jogador integer,
  p_token text,
  p_plataforma text default 'android',
  p_preferencias jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sala text := trim(coalesce(p_sala, ''));
  v_token text := trim(coalesce(p_token, ''));
  v_plat text := lower(trim(coalesce(p_plataforma, 'android')));
begin
  if v_sala = '' or length(v_sala) > 64 then
    raise exception 'Sala invalida';
  end if;
  if p_jogador is null or p_jogador not in (0, 1) then
    raise exception 'Jogador invalido';
  end if;
  if length(v_token) < 20 or length(v_token) > 512 then
    raise exception 'Token invalido';
  end if;
  if v_plat not in ('android', 'ios', 'web') then
    v_plat := 'android';
  end if;
  if not exists (select 1 from public.salas where codigo = v_sala) then
    raise exception 'Sala nao encontrada';
  end if;

  insert into public.dispositivos (sala, jogador, token, plataforma, preferencias, atualizado_em)
  values (v_sala, p_jogador, v_token, v_plat, coalesce(p_preferencias, '{}'::jsonb), now())
  on conflict (token) do update set
    sala = excluded.sala,
    jogador = excluded.jogador,
    plataforma = excluded.plataforma,
    preferencias = coalesce(excluded.preferencias, public.dispositivos.preferencias),
    atualizado_em = now();

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.remover_dispositivo(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := trim(coalesce(p_token, ''));
begin
  if v_token <> '' then
    delete from public.dispositivos where token = v_token;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.registrar_dispositivo(text, integer, text, text, jsonb) from public;
grant execute on function public.registrar_dispositivo(text, integer, text, text, jsonb) to anon, authenticated;

revoke all on function public.remover_dispositivo(text) from public;
grant execute on function public.remover_dispositivo(text) to anon, authenticated;
