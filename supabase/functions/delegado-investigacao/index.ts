// Longe & Perto — Edge Function "delegado-investigacao": orientações progressivas e validação de hipóteses via Mistral.
// A chave da Mistral fica exclusivamente nos secrets do Supabase (MISTRAL_API_KEY).
// casos_segredo é lido somente aqui no servidor e nunca é devolvido bruto ao cliente.
import { createClient } from "jsr:@supabase/supabase-js@2";

const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";

const SISTEMA = `Você é o Delegado responsável por orientar um casal de investigadores em um jogo cooperativo de mistério ("Longe & Perto").

Regras obrigatórias:
- Fale em português do Brasil natural, objetivo, postura de delegado experiente e acolhedor, sem emojis.
- Resposta curta e direta: 2 a 4 frases (máximo 480 caracteres), fácil de ler em voz alta numa chamada.
- NUNCA revele diretamente o culpado, a senha de uma trava ou a solução completa do caso.
- NUNCA cite nomes internos de campos, IDs técnicos ou texto bruto de banco de dados.
- Siga rigorosamente o modo solicitado:
  - Modo "dica" nível 1: sugira apenas qual documento, depoimento ou tópico merece uma releitura atenta, sem apontar culpados.
  - Modo "dica" nível 2: indique quais duas provas ou depoimentos vale cruzar para notar um detalhe importante.
  - Modo "dica" nível 3: aponte a contradição principal do caso sem entregar o nome do culpado nem a resposta final.
  - Modo "validar": avalie a hipótese enviada pelo casal comparando-a com a verdade do caso; confirme o que faz sentido ("esse álibi realmente não fecha") ou redirecione com tato para outra linha de raciocínio, sem dar spoiler direto.
- Responda SOMENTE com um objeto JSON válido, sem texto fora do JSON, exatamente nesta estrutura:
{
  "resposta": "Fala objetiva do Delegado em português do Brasil, sem emojis."
}`;

const SISTEMA_INTERROGAR = `Você está interpretando um suspeito sendo interrogado por um casal de investigadores em um jogo cooperativo de mistério ("Longe & Perto").

Regras obrigatórias:
- Fale em primeira pessoa, em português do Brasil natural, no personagem do suspeito indicado, sem emojis.
- Resposta curta e dramática: 2 a 4 frases (máximo 460 caracteres), boa para ler em voz alta numa chamada.
- NUNCA mencione que é uma IA, um jogo, campos internos ou banco de dados.
- Comportamento segundo a verdade do caso (USO INTERNO):
  - Se você for INOCENTE: mantenha seu álibi coerente com os documentos do caso, defenda-se com firmeza ou indignação natural e compartilhe no máximo pequenos detalhes de contexto sem inventar contradições falsas.
  - Se você for CULPADO: tente sustentar sua versão e despistar, mas demonstre nervosismo, evasiva ou pequena inconsistência se os investigadores confrontarem você com a prova ou horário exato que derruba seu álibi — sem confessar de graça.
- Responda SOMENTE com um objeto JSON válido, sem texto fora do JSON, exatamente nesta estrutura:
{
  "resposta": "Fala do suspeito em primeira pessoa, em português do Brasil, sem emojis."
}`;

const hojeBahia = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date());

function corsHeaders(origem: string) {
  return {
    "Access-Control-Allow-Origin": origem,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function origemValida(origem: string): string | null {
  const permitida = (Deno.env.get("ALLOWED_ORIGIN") ?? "").trim();
  if (permitida && origem === permitida) return permitida;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origem)) return origem;
  if (!permitida && origem) return origem;
  return null;
}

function limparJsonTexto(bruto: string): string {
  return bruto
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function limparTexto(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function resumirContextoCaso(dados: Record<string, unknown>): string {
  const suspeitos = Array.isArray(dados.suspeitos)
    ? dados.suspeitos
        .slice(0, 12)
        .map((s) => {
          const obj = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
          return `${String(obj.nome ?? "")}: vinculo=${String(obj.vinculo ?? "")}; motivo=${String(obj.motivo ?? "")}; alibi=${String(obj.alibi ?? "")}`;
        })
        .join(" | ")
    : "";

  const docs = Array.isArray(dados.documentos)
    ? dados.documentos
        .slice(0, 24)
        .map((d) => {
          const obj = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
          const texto = typeof obj.texto === "string" ? obj.texto.slice(0, 240) : "";
          return `[${String(obj.tipo ?? "doc")}] ${String(obj.titulo ?? "")}: ${texto}`;
        })
        .join("\n")
    : "";

  const solucao = dados.solucao && typeof dados.solucao === "object"
    ? JSON.stringify(dados.solucao).slice(0, 1200)
    : "";

  const dicas = Array.isArray(dados.dicas)
    ? dados.dicas.slice(0, 5).map((x) => String(x)).join(" | ").slice(0, 600)
    : "";

  return [
    suspeitos ? `Suspeitos: ${suspeitos}` : "",
    docs ? `Documentos do dossiê:\n${docs}` : "",
    dicas ? `Dicas oficiais de referência: ${dicas}` : "",
    solucao ? `Verdade do caso (USO INTERNO — NUNCA REVELAR DIRETAMENTE): ${solucao}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 7500);
}

async function chamarMistral(promptUsuario: string, promptSistema: string): Promise<string | null> {
  const chave = Deno.env.get("MISTRAL_API_KEY") ?? "";
  if (!chave) throw new Error("chave_ausente");

  const modelo = Deno.env.get("MISTRAL_MODEL") || "mistral-medium-latest";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  let r: Response;
  try {
    r = await fetch(MISTRAL_URL, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${chave}`,
      },
      body: JSON.stringify({
        model: modelo,
        messages: [
          { role: "system", content: promptSistema },
          { role: "user", content: promptUsuario },
        ],
        response_format: { type: "json_object" },
        temperature: 0.65,
        max_tokens: 420,
      }),
    });
  } catch (_) {
    throw new Error("falha_rede");
  } finally {
    clearTimeout(timer);
  }

  if (!r.ok) throw new Error("falha_api");

  try {
    const j = await r.json();
    const conteudo = j?.choices?.[0]?.message?.content;
    if (typeof conteudo !== "string") return null;
    const dados = JSON.parse(limparJsonTexto(conteudo)) as Record<string, unknown>;
    const resp = limparTexto(dados.resposta, 600);
    return resp.length >= 8 ? resp : null;
  } catch (_) {
    return null;
  }
}

Deno.serve(async (req) => {
  const origem = req.headers.get("Origin") ?? "";
  const okOrigem = origemValida(origem);
  if (!okOrigem) {
    return new Response("origem não permitida", { status: 403 });
  }
  const h = { ...corsHeaders(okOrigem), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(okOrigem) });
  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ erro: "metodo", mensagem: "Método não permitido." }),
      { status: 405, headers: h }
    );
  }

  let entrada: Record<string, unknown>;
  try {
    entrada = await req.json();
  } catch (_) {
    return new Response(
      JSON.stringify({ erro: "entrada", mensagem: "JSON inválido." }),
      { status: 400, headers: h }
    );
  }

  const salaCodigo = typeof entrada.sala_codigo === "string" ? entrada.sala_codigo.trim() : "";
  const casoId = typeof entrada.caso_id === "string" ? entrada.caso_id.trim() : "";
  const modo = entrada.modo === "validar"
    ? "validar"
    : (entrada.modo === "dica" ? "dica" : (entrada.modo === "interrogar" ? "interrogar" : ""));
  const nivelDica = Math.max(1, Math.min(3, Math.round(Number(entrada.nivel_dica) || 1)));
  const mensagem = limparTexto(entrada.mensagem, 360);
  const suspeitoId = limparTexto(entrada.suspeito_id, 60);
  const suspeitoNome = limparTexto(entrada.suspeito_nome, 80);
  const pergunta = limparTexto(entrada.pergunta, 320);

  if (!salaCodigo || salaCodigo.length > 30 || !casoId || casoId.length > 60 || !modo) {
    return new Response(
      JSON.stringify({ erro: "entrada", mensagem: "Dados obrigatórios ausentes." }),
      { status: 400, headers: h }
    );
  }
  if (modo === "validar" && mensagem.length < 4) {
    return new Response(
      JSON.stringify({ erro: "entrada", mensagem: "Escreva uma hipótese para o Delegado avaliar." }),
      { status: 400, headers: h }
    );
  }
  if (modo === "interrogar" && (!suspeitoNome || pergunta.length < 3)) {
    return new Response(
      JSON.stringify({ erro: "entrada", mensagem: "Escolha um suspeito e escreva uma pergunta." }),
      { status: 400, headers: h }
    );
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } }
  );
  const limite = Math.max(1, Number(Deno.env.get("IA_LIMITE_DIA") ?? 40) || 40);
  const dia = hojeBahia();

  try {
    const [resSala, resCaso, resSegredo, resUso] = await Promise.all([
      db.from("salas").select("codigo").eq("codigo", salaCodigo).maybeSingle(),
      db.from("casos").select("id, titulo, tema, sinopse").eq("id", casoId).maybeSingle(),
      db.from("casos_segredo").select("dados").eq("caso", casoId).maybeSingle(),
      db.from("ia_uso").select("qtd").eq("sala", salaCodigo).eq("dia", dia).maybeSingle(),
    ]);

    if (resSala.error || resCaso.error || resSegredo.error || resUso.error) {
      return new Response(
        JSON.stringify({ erro: "falha", mensagem: "Não foi possível consultar os dados do caso agora." }),
        { status: 500, headers: h }
      );
    }
    if (!resSala.data) {
      return new Response(
        JSON.stringify({ erro: "sala", mensagem: "Sala não encontrada." }),
        { status: 404, headers: h }
      );
    }
    if (!resCaso.data || !resSegredo.data) {
      return new Response(
        JSON.stringify({ erro: "caso", mensagem: "Caso não encontrado." }),
        { status: 404, headers: h }
      );
    }

    const usadas = resUso.data?.qtd ?? 0;
    if (usadas >= limite) {
      return new Response(
        JSON.stringify({
          erro: "limite",
          mensagem: "Vocês atingiram o limite diário de consultas ao Delegado (IA). Tentem novamente amanhã.",
          restantes_hoje: 0,
        }),
        { status: 429, headers: h }
      );
    }

    const progresso = (entrada.progresso && typeof entrada.progresso === "object"
      ? entrada.progresso
      : {}) as Record<string, unknown>;
    const travasAbertas = Array.isArray(progresso.travas_abertas)
      ? progresso.travas_abertas.map((x) => String(x)).slice(0, 15)
      : [];
    const suspeitosMarcados = progresso.suspeitos_marcados && typeof progresso.suspeitos_marcados === "object"
      ? JSON.stringify(progresso.suspeitos_marcados).slice(0, 400)
      : "{}";

    const dadosSegredo = (resSegredo.data.dados && typeof resSegredo.data.dados === "object"
      ? resSegredo.data.dados
      : {}) as Record<string, unknown>;

    const histSuspeito = Array.isArray(entrada.historico_suspeito)
      ? entrada.historico_suspeito
          .slice(-6)
          .map((item) => {
            const o = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
            return `Pergunta: ${limparTexto(o.pergunta, 160)} | Resposta: ${limparTexto(o.resposta, 220)}`;
          })
          .join("\n")
      : "";

    const promptSistema = modo === "interrogar" ? SISTEMA_INTERROGAR : SISTEMA;
    const promptUsuario = modo === "interrogar"
      ? [
          `Caso: ${resCaso.data.titulo} (${resCaso.data.tema})`,
          `Sinopse: ${resCaso.data.sinopse}`,
          `Você é o suspeito: ${suspeitoNome}${suspeitoId ? ` (id interno: ${suspeitoId})` : ""}.`,
          histSuspeito ? `Perguntas anteriores feitas a você neste interrogatório:\n${histSuspeito}` : "",
          `Pergunta atual dos investigadores: "${pergunta}"`,
          resumirContextoCaso(dadosSegredo),
        ].filter(Boolean).join("\n\n")
      : [
          `Caso: ${resCaso.data.titulo} (${resCaso.data.tema})`,
          `Sinopse: ${resCaso.data.sinopse}`,
          `Progresso do casal: travas abertas=${JSON.stringify(travasAbertas)}; suspeitos marcados=${suspeitosMarcados}`,
          modo === "dica"
            ? `Pedido: MODO DICA — NÍVEL ${nivelDica} de 3.`
            : `Pedido: MODO VALIDAR HIPÓTESE.\nHipótese do casal: "${mensagem}"`,
          resumirContextoCaso(dadosSegredo),
        ].join("\n\n");

    let resposta: string | null = null;
    for (let tentativa = 0; tentativa < 2 && !resposta; tentativa++) {
      resposta = await chamarMistral(promptUsuario, promptSistema);
    }

    if (!resposta) {
      return new Response(
        JSON.stringify({
          erro: "parse",
          mensagem: "O Delegado está em outra ocorrência no momento. Tente novamente em instantes.",
        }),
        { status: 502, headers: h }
      );
    }

    const rUso = await db.rpc("ia_registrar_uso", { p_sala: salaCodigo, p_dia: dia });
    const novoTotal = typeof rUso.data === "number" ? rUso.data : usadas + 1;
    const restantesHoje = Math.max(0, limite - novoTotal);

    return new Response(
      JSON.stringify({
        resposta,
        modo,
        nivel_dica: modo === "dica" ? nivelDica : null,
        restantes_hoje: restantesHoje,
        usadas_hoje: novoTotal,
        limite,
      }),
      { status: 200, headers: h }
    );
  } catch (_) {
    return new Response(
      JSON.stringify({
        erro: "falha",
        mensagem: "O Delegado está temporariamente indisponível. Tente novamente em instantes.",
      }),
      { status: 502, headers: h }
    );
  }
});
