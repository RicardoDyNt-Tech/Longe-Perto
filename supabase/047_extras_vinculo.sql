-- Longe & Perto v2.1 — Frente 3: Extras de Vínculo e Baralho.
-- 1) Avatar ilustrado (16 SVGs) em public.manuais
-- 2) Coluna especial + 20 cartas especiais no nível Romântico em public.cartas
-- 3) 25 verdades exclusivas do modo Juntos (presencial) em public.cartas
-- 4) Tabela public.dias_ruins (Modo Dias Ruins na Casa do Casal) com RLS e Realtime
-- Migração 100% idempotente e sem emojis.

------------------------------------------------------------------------------
-- 1) Avatar ilustrado em public.manuais
------------------------------------------------------------------------------
alter table public.manuais add column if not exists avatar_ilustracao text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'manuais_avatar_ilustracao_check') then
    alter table public.manuais add constraint manuais_avatar_ilustracao_check
      check (avatar_ilustracao is null or length(avatar_ilustracao) <= 40);
  end if;
end $$;

------------------------------------------------------------------------------
-- 2) Cartas especiais no nível Romântico (20 cartas inéditas)
------------------------------------------------------------------------------
alter table public.cartas add column if not exists especial boolean not null default false;

insert into public.cartas (sala, tipo, nivel, modo, especial, texto)
select null, v.tipo, 'romantico', v.modo, true, v.texto
from (values
  ('verdade', 'ambos', 'Qual foi o momento exato em que você percebeu que queria construir uma história longa comigo?'),
  ('verdade', 'ambos', 'Que detalhe pequeno do meu jeito de ser faz você se sentir em casa, mesmo nos dias corridos?'),
  ('verdade', 'ambos', 'Se pudéssemos congelar uma tarde inteira que já vivemos juntos para revisitar sempre, qual você escolheria?'),
  ('verdade', 'ambos', 'Qual mania minha que no começo você só observava e hoje te faz sorrir sozinho(a)?'),
  ('verdade', 'ambos', 'O que você mais admira na forma como a gente resolve as coisas quando algo sai do planejado?'),
  ('verdade', 'ambos', 'Que sonho nosso ainda não tem data marcada, mas já mora nos seus planos quando você fecha os olhos?'),
  ('verdade', 'ambos', 'Qual foi o gesto de cuidado meu que ficou guardado em você por mais tempo do que eu imagino?'),
  ('verdade', 'ambos', 'Em que tipo de dia difícil você sente que só a minha voz já muda o clima inteiro?'),
  ('verdade', 'ambos', 'Se escrevêssemos uma carta para nós dois daqui a cinco anos, qual frase não poderia faltar?'),
  ('verdade', 'ambos', 'O que você aprendeu sobre amar melhor desde que a gente começou a caminhar junto?'),
  ('desafio', 'ambos', 'Olhe para mim (ou na câmera) e diga três coisas que você ama em nós dois sem usar nenhuma palavra genérica.'),
  ('desafio', 'ambos', 'Escolha uma música que represente a nossa fase atual e explique em 30 segundos por que ela combina com a gente.'),
  ('desafio', 'ambos', 'Crie agora um título e uma sinopse de duas linhas para o filme da nossa história até aqui.'),
  ('desafio', 'ambos', 'Faça uma promessa simples e real para cumprirmos no nosso próximo fim de semana juntos.'),
  ('desafio', 'ambos', 'Descreva com detalhes o nosso domingo perfeito daqui a um ano, do café da manhã até a noite.'),
  ('desafio', 'ambos', 'Diga algo que você tem vontade de me agradecer há tempos e ainda não tinha parado para falar com calma.'),
  ('desafio', 'ambos', 'Conte em voz alta qual lembrança nossa você colocaria na primeira página de um álbum do casal.'),
  ('desafio', 'ambos', 'Feche os olhos por 10 segundos, pense no nosso próximo reencontro e descreva a primeira cena que vem à mente.'),
  ('desafio', 'ambos', 'Invente agora um ritual novo só nosso para fazer sempre antes de dormir quando estivermos juntos.'),
  ('desafio', 'ambos', 'Troque o papel por 30 segundos: fale de mim do jeito que você acha que eu falo de você para quem eu amo.')
) as v(tipo, modo, texto)
where not exists (
  select 1 from public.cartas c
  where c.sala is null and c.texto = v.texto
);

------------------------------------------------------------------------------
-- 3) Verdades exclusivas do modo Juntos (25 verdades presenciais)
------------------------------------------------------------------------------
insert into public.cartas (sala, tipo, nivel, modo, especial, texto)
select null, 'verdade', v.nivel, 'presencial', false, v.texto
from (values
  ('romantico', 'Olhando para mim agora, qual detalhe do meu rosto ou expressão você só repara quando estamos perto assim?'),
  ('romantico', 'Qual é o jeito exato de eu te abraçar que faz o seu corpo relaxar na hora?'),
  ('romantico', 'Neste exato momento, o que mais te dá paz em estar no mesmo espaço que eu?'),
  ('romantico', 'Qual cheiro meu ou da nossa casa você reconheceria de olhos fechados em um segundo?'),
  ('romantico', 'O que você mais sente falta de fazer comigo em silêncio quando estamos longe?'),
  ('romantico', 'Qual foi a primeira coisa que passou pela sua cabeça quando me viu hoje pessoalmente?'),
  ('romantico', 'Se pudéssemos ficar aqui sem relógio e sem celular pelas próximas três horas, o que você escolheria fazer comigo?'),
  ('leve', 'Qual hábito meu em casa te faz rir toda vez que a gente passa mais de dois dias juntos?'),
  ('leve', 'Se a gente precisasse cozinhar juntos agora com o que tem na cozinha, qual seria o nosso prato?'),
  ('leve', 'Qual é a melhor parte da nossa rotina quando acordamos no mesmo lugar?'),
  ('leve', 'O que eu faço quando estou distraído(a) ao seu lado que você acha engraçado ou fofo?'),
  ('leve', 'Qual lugar desta cidade você quer muito me levar de mãos dadas ainda este mês?'),
  ('leve', 'Se fôssemos sair agora sem destino por uma hora, você escolheria café, praia, livraria ou estrada?'),
  ('leve', 'Qual música você colocaria tocando baixinho neste quarto agora para combinar com o clima?'),
  ('criativo', 'Se este ambiente em que estamos agora virasse cena de um livro sobre nós dois, qual seria a primeira frase do capítulo?'),
  ('criativo', 'Olhe ao redor: qual objeto daqui representa melhor o jeito como a gente funciona junto?'),
  ('criativo', 'Se você pudesse teleportar nós dois daqui para qualquer lugar do mundo por duas horas e voltar, para onde iríamos?'),
  ('criativo', 'Se inventássemos um código secreto de toque de mão para usar em lugares cheios, qual seria o sinal de "quero ir embora com você"?'),
  ('criativo', 'Qual habilidade minha você acha que só aparece de verdade quando estamos fazendo algo lado a lado?'),
  ('picante', 'Qual tipo de toque meu, mesmo fora da hora íntima, muda o seu ritmo na hora?'),
  ('picante', 'Olhando para mim agora, qual parte do meu corpo você está com mais vontade de puxar para perto?'),
  ('picante', 'O que eu faço no seu ouvido ou no seu pescoço que te desconcentra completamente?'),
  ('picante', 'Qual memória nossa a sós ainda faz você perder o foco quando lembra do nada?'),
  ('picante', 'Se pudéssemos pular direto para a melhor parte desta noite, como você começaria?'),
  ('picante', 'Qual é um desejo que fica muito mais fácil de realizar hoje porque estamos finalmente no mesmo lugar?')
) as v(nivel, texto)
where not exists (
  select 1 from public.cartas c
  where c.sala is null and c.texto = v.texto
);

------------------------------------------------------------------------------
-- 4) Modo Dias Ruins (public.dias_ruins) com RLS e Realtime
------------------------------------------------------------------------------
create table if not exists public.dias_ruins (
  id            uuid primary key default gen_random_uuid(),
  sala          text not null references public.salas(codigo) on delete cascade,
  jogador       integer not null check (jogador in (0, 1)),
  sinal         text not null check (sinal in ('silencio', 'distrair', 'desabafar', 'audio')),
  nota          text check (nota is null or length(nota) <= 140),
  ativo         boolean not null default true,
  resposta      text check (resposta is null or length(resposta) <= 120),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists dias_ruins_sala_ativo_idx
  on public.dias_ruins (sala, ativo, atualizado_em desc);

alter table public.dias_ruins enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'dias_ruins' and policyname = 'dias_ruins_aberto'
  ) then
    create policy dias_ruins_aberto on public.dias_ruins
      for all to anon, authenticated
      using (true)
      with check (true);
  end if;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.dias_ruins;
exception
  when duplicate_object then null;
end $$;
