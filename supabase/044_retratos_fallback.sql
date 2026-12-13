-- Longe & Perto — Fallback automático de retratos na RPC inv_dossie.
-- Quando um suspeito em casos_segredo.dados->'suspeitos' vier sem o campo 'retrato'
-- (null ou vazio), a RPC preenche automaticamente 'casos/' || r.caso || '/' || (s->>'id').
-- Migração idempotente (CREATE OR REPLACE FUNCTION).

create or replace function public.inv_dossie(p_sala text, p_inv uuid, p_jogador integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  r public.investigacoes;
  d jsonb;
  meu text;
  lim jsonb;
begin
  if p_jogador not in (0, 1) then
    raise exception 'jogador inválido';
  end if;

  select * into r from public.investigacoes where id = p_inv and sala = p_sala;
  if not found then
    raise exception 'investigação não encontrada nesta sala';
  end if;

  select dados into d from public.casos_segredo where caso = r.caso;
  meu := case when r.pacote_a = p_jogador then 'a' else 'b' end;
  lim := coalesce(d->'limites', '{}'::jsonb);

  return jsonb_build_object(
    'meu_envelope', case when r.um_celular then 'ambos' else meu end,
    'suspeitos', coalesce((
      select jsonb_agg(
        case
          when nullif(trim(s.item->>'retrato'), '') is null
               and nullif(trim(s.item->>'id'), '') is not null
          then s.item || jsonb_build_object('retrato', 'casos/' || r.caso || '/' || (s.item->>'id'))
          else s.item
        end
        order by s.ord
      )
      from jsonb_array_elements(coalesce(d->'suspeitos', '[]'::jsonb)) with ordinality s(item, ord)
    ), '[]'::jsonb),
    'docs', coalesce((
      select jsonb_agg((k.doc - 'trava') || jsonb_build_object(
               'exclusivo', (k.doc->>'para') <> 'ambos' and not r.um_celular,
               'mostrado',  (k.doc->>'id') = any(r.mostrados),
               'de_trava',  k.doc->>'trava') order by k.ord)
        from jsonb_array_elements(d->'docs') with ordinality k(doc, ord)
       where (k.doc->>'trava' is null or k.doc->>'trava' = any(r.travas_abertas))
         and (r.um_celular or k.doc->>'para' in ('ambos', meu) or k.doc->>'id' = any(r.mostrados))
    ), '[]'::jsonb),
    -- o que o parceiro tem e eu não: só título e tipo, para eu saber o que perguntar
    'do_parceiro', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.doc->>'id', 'titulo', k.doc->>'titulo', 'tipo', k.doc->>'tipo') order by k.ord)
        from jsonb_array_elements(d->'docs') with ordinality k(doc, ord)
       where not r.um_celular
         and (k.doc->>'trava' is null or k.doc->>'trava' = any(r.travas_abertas))
         and k.doc->>'para' not in ('ambos', meu) and not (k.doc->>'id' = any(r.mostrados))
    ), '[]'::jsonb),
    'travas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t->>'id', 'titulo', t->>'titulo', 'descricao', t->>'descricao', 'formato', t->>'formato',
               'opcoes', t->'opcoes',
               'aberta', (t->>'id') = any(r.travas_abertas),
               'bloqueada_ate', r.travas_erros->(t->>'id')->>'ate'))
        from jsonb_array_elements(coalesce(d->'travas', '[]'::jsonb)) t
    ), '[]'::jsonb),
    'perguntas', (
      select jsonb_agg(q - 'certa') from jsonb_array_elements(d->'perguntas') q),
    'dicas', coalesce((
      select jsonb_agg(x.dica order by x.ord)
        from jsonb_array_elements(coalesce(d->'dicas', '[]'::jsonb)) with ordinality x(dica, ord)
       where x.ord <= r.dicas), '[]'::jsonb),
    'dicas_total', jsonb_array_length(coalesce(d->'dicas', '[]'::jsonb)),
    'limites', jsonb_build_object(
      'mostrar', coalesce((lim->>'mostrar')::int, 3),
      'mostrei', r.mostrou[p_jogador + 1],
      'espera_min', coalesce((lim->>'espera_min')::int, 5))
  );
end $function$;

grant execute on function public.inv_dossie(text, uuid, integer) to anon, authenticated;
