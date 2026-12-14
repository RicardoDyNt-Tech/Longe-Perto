// Longe & Perto — sala sincronizada via Supabase Realtime.
// Fonte da verdade: a linha da tabela `salas` (coluna `estado`). Cada ação grava o estado
// inteiro; os dois celulares escutam o UPDATE e redesenham.

(() => {
  const $ = id => document.getElementById(id);
  const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const SEGMENTOS = 8;
  const GIRO_MS = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? 350 : 3300;
  const LEVEL_NAMES = { romantico: "Romântico", leve: "Leve", criativo: "Criativo", picante: "Picante", pesado: "Pesado +18" };
  const TIPO_NOMES = {
    verdade: "Verdade", desafio: "Desafio", prenda: "Prenda",
    efeito: "Efeito contínuo", duelo: "Duelo", sintonia: "Sintonia", missao_dupla: "Missão em dupla", missao_secreta: "Missão secreta",
    sequencia: "Carta em etapas"
  };
  // Eventos especiais: chance de um giro virar evento e peso de cada tipo
  const CHANCE_EVENTO = { desligado: 0, raro: 0.10, normal: 0.20, frequente: 0.35 };
  const PESOS_EVENTO = [["efeito", 30], ["duelo", 25], ["sintonia", 17], ["missao_dupla", 13], ["sequencia", 15]];
  const PARA_OS_DOIS = ["duelo", "missao_dupla", "sequencia"];
  const OS_DOIS_JOGAM = ["duelo", "missao_dupla", "sintonia", "sequencia"];   // eventos em que os dois agem ao mesmo tempo
  const PONTOS_EFEITO = { leve: 1, criativo: 1, picante: 2, pesado: 3 };   // quem aguenta o efeito até o fim
  const MAX_EFEITOS = 2;                                                     // por pessoa
  const PONTOS_MISSAO = { leve: 2, criativo: 2, picante: 3, pesado: 4 };    // missão secreta confirmada
  // tipos de evento com tratamento próprio (as fases seguintes registram aqui); os demais usam "Concluir evento"
  const EVENTOS_TRATADOS = new Set();
  const ORDEM_NIVEIS = ["leve", "criativo", "picante", "pesado"];
  const PONTOS = {
    verdade: { romantico: 1, leve: 1, criativo: 1, picante: 2, pesado: 3 },
    desafio: { romantico: 2, leve: 2, criativo: 2, picante: 3, pesado: 4 }
  };
  const METAS = [10, 20, 30];
  const PULOS_OPCOES = [0, 1, 2, 3, 5, 10];
  const DEVOLVE = { romantico: 1, leve: 1, criativo: 1, picante: 2, pesado: 3 };   // pulos devolvidos ao cumprir prenda por pulo

  let sb = null;
  let codigo = null;    // sala atual
  let eu = null;        // 0 ou 1 (num celular só, quem está com o aparelho na vez)
  let euReal = null;    // o jogador deste aparelho
  let estado = null;    // último estado conhecido
  let canal = null;
  let ultimoGiro = null;
  let rotacao = 0;
  let girando = false;
  let timerCarta = null;
  let ultimoAviso = null;
  let ultimaVez = null;     // para vibrar quando a vez passa a ser minha
  let ultimoVencedor = null; // para recarregar o histórico quando a partida acaba
  let timerLocal = null;    // { id, t0 } — início da contagem medido neste aparelho
  let timerTick = null;
  let timerAcabou = null;   // id do timer que já deu "Tempo!" aqui
  const efeitosAbertos = new Set();   // efeitos com o texto completo aberto neste aparelho
  let missaoAberta = false;           // Minha missão aberta neste aparelho
  let vista = "jogo";                 // "casa", "jogo" ou uma vista da Casa (vEnvelopes, vCofre...)
  let presentes = new Set();          // jogadores com o app aberto agora (Presence do Realtime)
  let presencaPronta = false;
  let timerAviso = null;
  let cartas = [];        // cartas padrão + cartas desta sala, vindas da tabela `cartas`
  let cartasOk = false;   // false até a busca terminar (ou se falhar)
  let cofre = [];         // itens do cofre do reencontro desta sala
  let musicas = [];       // músicas padrão + músicas desta sala (tabela `musicas`)

  // ---------- util ----------
  function el(tag, classe, texto) { const x = document.createElement(tag); if (classe) x.className = classe; if (texto !== undefined) x.textContent = texto; return x; }

  // Ícones do sistema (Lucide / Marca)
  const ICONES_CONHECIDOS = new Set([
    "marca", "ponto-neutro", "alarm-clock", "angry", "arrow-down", "arrow-left", "arrow-up", "arrow-up-right", "baby", "ban", "bath",
    "highlighter", "link-2", "message-square", "alert-triangle", "folder-check", "maximize-2", "crosshair",
    "battery-low", "bed", "book-open", "bot", "briefcase", "cake", "calendar", "calendar-heart", "camera", "check",
    "chevron-left", "chevron-right", "clapperboard", "cloud-moon", "cloud-sun", "coffee", "crown", "dices", "door-open",
    "drama", "droplets", "eye", "eye-off", "feather", "film", "flame", "flask-conical", "flower-2", "frame", "frown",
    "gem", "gift", "gamepad-2", "graduation-cap", "guitar", "hand-heart", "handshake", "heart", "heart-handshake", "history",
    "hourglass", "house", "ice-cream-cone", "key-round", "lamp", "laugh", "leaf", "lightbulb", "link", "lock", "mail",
    "map", "map-pin", "martini", "meh", "message-circle", "message-circle-heart", "mic", "moon", "moon-star", "music",
    "music-2", "palette", "party-popper", "paw-print", "pencil", "phone", "plane", "popcorn", "receipt", "refresh-cw",
    "ribbon", "sandwich", "scroll-text", "search", "settings", "shirt", "shopping-basket", "shower-head", "skip-forward",
    "smartphone", "smile", "snowflake", "sofa", "sparkles", "square", "square-stack", "star", "sun", "sunrise", "sunset",
    "target", "thermometer", "ticket", "timer", "tree-palm", "shield", "trophy", "tv", "user", "users", "utensils",
    "utensils-crossed", "volume-2", "volume-x", "wine", "x", "zap",
    "alert-circle", "anchor", "anvil", "award", "bike", "bird", "building", "bus", "castle", "clock",
    "compass", "container", "copy", "cpu", "croissant", "cross", "door-closed", "egg", "file-text", "fish",
    "flame-kindling", "flask-round", "flower", "folder", "footprints", "headphones", "help-circle", "hospital", "mountain", "newspaper",
    "orbit", "phone-off", "pickaxe", "pin", "pause", "play", "plus", "radio", "rocket", "rotate-ccw", "sailboat",
    "satellite", "scale", "scan-face", "scroll", "shield-alert", "ship", "spade", "stamp", "swords", "tornado",
    "train-front", "trash-2", "trees", "unlock", "user-check", "user-x", "waves"
  ]);

  function icone(nome, tamanho = 20, classeExtra = "") {
    let id = (nome || "").trim();
    if (!id || !ICONES_CONHECIDOS.has(id)) {
      if (id) console.warn(`[icone] Ícone não encontrado: "${nome}". Usando ponto neutro.`);
      id = "ponto-neutro";
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", `icone icone-${tamanho}` + (classeExtra ? " " + classeExtra : ""));
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `icones.svg#${id}`);
    svg.appendChild(use);
    return svg;
  }

  function iconeHtml(nome, tamanho = 20, classeExtra = "") {
    let id = (nome || "").trim();
    if (!id || !ICONES_CONHECIDOS.has(id)) {
      if (id) console.warn(`[icone] Ícone não encontrado: "${nome}". Usando ponto neutro.`);
      id = "ponto-neutro";
    }
    const cls = `icone icone-${tamanho}` + (classeExtra ? " " + classeExtra : "");
    return `<svg class="${cls}" aria-hidden="true"><use href="icones.svg#${id}"></use></svg>`;
  }

  // Mapeamento e compatibilidade reversa de ícones/emojis (Fase 4)
  const ICONE_DE_EMOJI = {
    "☕": "coffee", "⚡": "zap", "✈": "plane", "✈️": "plane",
    "✨": "sparkles", "🌄": "sunrise", "🌅": "sunset", "🌙": "moon",
    "🍝": "utensils", "🍦": "ice-cream-cone", "🍸": "martini", "🍹": "wine",
    "🍽": "utensils-crossed", "🍿": "popcorn", "🎀": "ribbon", "🎁": "gift",
    "🎟": "ticket", "🎟️": "ticket", "🎤": "mic", "🎬": "clapperboard",
    "🎞": "film", "🎞️": "film", "🎲": "dices", "🎶": "music",
    "🎵": "music", "🎸": "guitar", "🏖": "tree-palm", "👀": "eye",
    "👑": "crown", "👗": "shirt", "👙": "shirt", "💃": "music-2",
    "💆": "hand-heart", "💋": "heart", "💌": "mail", "💐": "flower-2",
    "💼": "briefcase", "📖": "book-open", "📲": "smartphone", "📱": "smartphone",
    "📸": "camera", "📺": "tv", "🔥": "flame", "🌶": "flame", "🌶️": "flame",
    "🕯": "lamp", "🕯️": "lamp", "🗺": "map", "🗺️": "map", "😴": "bed",
    "🙈": "eye-off", "🚪": "door-open", "🚿": "shower-head", "🛁": "bath",
    "🛋": "sofa", "🧊": "snowflake", "🧺": "shopping-basket", "🧽": "droplets",
    "🪞": "frame", "🫂": "heart-handshake", "🫧": "droplets", "🎨": "palette",
    "💗": "heart", "💞": "heart", "😂": "laugh", "📞": "phone", "🎙": "mic",
    "🍔": "sandwich", "🫶": "hand-heart", "🗣": "message-circle", "🧘": "leaf",
    "🎂": "cake", "💍": "gem", "🏠": "house", "🎓": "graduation-cap",
    "🎉": "party-popper", "⭐": "star", "🏆": "trophy", "📅": "calendar",
    "🕵": "search", "🧪": "flask-conical", "💘": "heart", "🤍": "heart",
    "❤️": "heart", "💛": "heart", "💚": "heart", "🐾": "paw-print",
    "👶": "baby", "🔑": "key-round"
  };
  const EMOJI_DE_ICONE = {
    "calendar-heart": "📅", "plane": "✈️", "house": "🏠", "gem": "💍",
    "cake": "🎂", "graduation-cap": "🎓", "party-popper": "🎉", "star": "⭐",
    "map-pin": "📍", "camera": "📸", "music": "🎵", "gift": "🎁",
    "heart": "💗", "key-round": "🔑", "baby": "👶", "paw-print": "🐾",
    "clapperboard": "🎬", "film": "🎞️", "drama": "🎭", "ticket": "🎟️",
    "receipt": "🧾", "hand-heart": "🫶", "sparkles": "✨", "phone": "📞",
    "coffee": "☕", "moon": "🌙", "sun": "☀️", "bed": "😴", "utensils": "🍽️"
  };
  function iconeDeEmoji(e, padrao = "sparkles") {
    if (!e) return padrao;
    const limpo = String(e).replace(/\uFE0F/g, "").trim();
    return ICONE_DE_EMOJI[limpo] || ICONE_DE_EMOJI[e] || padrao;
  }
  const ROTULO_PLAYLIST = { "🤍": "Calma", "HOT playlist 🔥": "Quente", "🔥": "Quente", "🍀": "Sorte" };
  const rotuloPlaylist = p => (p && ROTULO_PLAYLIST[p]) || p || "";
  const DENGO_ICONES = ["hand-heart", "heart", "phone", "message-circle", "bed", "coffee", "utensils", "film", "moon", "sparkles", "gift", "music", "sun", "flame", "eye-off"];
  const salvarLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const lerLocal = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const mesmoNome = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
  const gerarCodigo = () => Array.from({ length: 5 }, () => ALFABETO[Math.floor(Math.random() * ALFABETO.length)]).join("");
  const SUFIXO = "abcdefghijkmnpqrstuvwxyz23456789";
  const gerarSufixo = () => Array.from({ length: 4 }, () => SUFIXO[Math.floor(Math.random() * SUFIXO.length)]).join("");

  // "Rica e Carol" -> "rica-e-carol" (minúsculas, sem acento, espaço vira hífen)
  const normalizarNomeSala = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 25).replace(/-+$/, "");

  // código digitado ou do link: 5 letras/números (maiúsculas) ou nome de sala fixa (minúsculas com hífens)
  function lerCodigo(raw) {
    const s = (raw || "").trim();
    if (/^[A-Za-z0-9]{5}$/.test(s)) return s.toUpperCase();
    const f = s.toLowerCase();
    return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(f) && f.length >= 5 && f.length <= 30 ? f : null;
  }
  const linkSala = c => location.origin + location.pathname + "?sala=" + c;
  const erro = (onde, msg) => {
    const p = $(onde);
    p.textContent = msg || "";
    // erro que só se resolve recarregando: o botão faz isso por quem lê
    if (msg && /Recarregue a página/.test(msg)) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "linkbtn"; b.textContent = "Recarregar";
      b.addEventListener("click", () => location.reload());
      p.append(" ", b);
    }
  };

  // ---------- perguntas na cara do app (no lugar de confirm/alert/prompt do navegador) ----------
  // perguntar(texto): true/false; com { campo: valor }: texto digitado ou null
  const VERBOS_BOTAO = ["Apagar", "Limpar", "Tirar", "Trocar", "Enviar", "Gerar", "Mostrar", "Parar", "Começar", "Recomeçar", "Sair", "Encerrar", "Usar", "Voltar", "Desistir"];
  function perguntar(texto, opcoes = {}) {
    const d = $("dlgPergunta"), campo = opcoes.campo ?? null;
    if (d.open) return Promise.resolve(campo === null ? false : null);
    const verbo = (/^\p{Lu}\p{Ll}+/u.exec(texto) || [""])[0];
    const ok = opcoes.ok || (VERBOS_BOTAO.includes(verbo) ? verbo : "Confirmar");
    const bOk = $("pergOk"), bNao = $("pergCancelar"), inp = $("pergCampo");
    $("pergTexto").textContent = texto;
    bOk.textContent = ok;
    bOk.classList.toggle("perigo", !!opcoes.perigo || /^(Apagar|Limpar|Tirar|Desistir)$/.test(ok));
    bNao.hidden = opcoes.cancelar === null;
    bNao.textContent = opcoes.cancelar || "Cancelar";
    inp.hidden = campo === null;
    inp.value = campo ?? "";
    d.returnValue = "";
    return new Promise(resolve => {
      d.addEventListener("close", () => {
        const sim = d.returnValue === "ok";
        resolve(campo === null ? sim : sim ? inp.value : null);
      }, { once: true });
      d.showModal();
      if (campo !== null) inp.focus();
    });
  }
  const avisar = texto => perguntar(texto, { ok: "Entendi", cancelar: null });
  $("pergCampo").addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); $("dlgPergunta").close("ok"); } });

  // conexão ao vivo (Realtime): o celular corta a conexão em segundo plano. O supabase-js tenta voltar sozinho;
  // se não voltar, recarrega a sala (a página guarda a sala no endereço; o estado está no banco).
  const MSG_CAIU = "A conexão ao vivo caiu. Reconectando…";
  let conexaoCaiu = false, timerReconectar = null;
  function reconectarSeCaiu(ms) {
    clearTimeout(timerReconectar);
    timerReconectar = setTimeout(() => {
      if (!conexaoCaiu || !codigo) return;
      if (document.hidden || navigator.onLine === false) return;   // tenta de novo ao voltar para a tela ou à internet
      location.reload();
    }, ms);
  }
  addEventListener("online", () => { if (conexaoCaiu) reconectarSeCaiu(1500); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && conexaoCaiu) reconectarSeCaiu(3000); });

  function configurado() {
    const c = window.LP_CONFIG || {};
    return c.url && c.anonKey && !c.url.includes("SEU-PROJETO") && !c.anonKey.includes("SUA-CHAVE");
  }

  // ---------- roleta ----------
  // cores pelo CSS (classes), então a roda acompanha tema e modo presencial sem redesenhar
  function desenharRoleta() {
    const r = 90, rPino = 94.5, passo = 360 / SEGMENTOS;
    const ponto = (raio, graus) => { const a = (graus - 90) * Math.PI / 180; return `${(raio * Math.cos(a)).toFixed(2)} ${(raio * Math.sin(a)).toFixed(2)}`; };
    let html = `<circle class="aro" r="99"/>`;
    for (let i = 0; i < SEGMENTOS; i++) {
      html += `<path class="fatia ${i % 2 === 0 ? "v" : "d"}" data-i="${i}" d="M0 0 L${ponto(r, i * passo)} A${r} ${r} 0 0 1 ${ponto(r, (i + 1) * passo)} Z"/>`;
      html += `<text class="rotulo" transform="rotate(${(i + 0.5) * passo}) translate(0,-55) rotate(-90)" text-anchor="middle" dominant-baseline="middle">${i % 2 === 0 ? "Verdade" : "Desafio"}</text>`;
    }
    for (let i = 0; i < SEGMENTOS; i++) { const [x, y] = ponto(rPino, i * passo).split(" "); html += `<circle class="pino" cx="${x}" cy="${y}" r="2.6"/>`; }
    $("wheel").innerHTML = html;
  }

  function posicionarRoleta(graus, animar) {
    const w = $("wheel");
    w.classList.toggle("anim", !!animar);
    w.querySelectorAll(".vencedora").forEach(f => f.classList.remove("vencedora"));
    if (animar) { w.classList.remove("puxa"); void w.getBoundingClientRect(); w.classList.add("puxa"); }   // a "puxada" antes do giro
    w.style.transform = `rotate(${graus}deg)`;
    rotacao = graus;
  }

  // a fatia que parou sob a ponteira acende
  function marcarVencedora() {
    const passo = 360 / SEGMENTOS;
    const k = Math.floor(((360 - ((rotacao % 360) + 360) % 360) % 360) / passo);
    const f = $("wheel").querySelector(`.fatia[data-i="${k}"]`);
    if (f) f.classList.add("vencedora");
  }

  // ---------- modo da sala: a distância ou juntos (presencial) ----------
  const MODO_AMBOS = ["verdade", "sintonia", "pergunta_dia", "capsula", "boa_noite"];   // como no 025_presencial.sql
  const modoDe = c => (["distancia", "presencial", "ambos"].includes(c.modo) ? c.modo : MODO_AMBOS.includes(c.tipo) ? "ambos" : "distancia");
  const juntos = (e = estado) => !!(e && e.modo === "presencial" && permitido("presencial"));
  // a carta sai no modo atual? (no Juntos, nada que peça WhatsApp)
  function noModo(c) {
    const m = modoDe(c), j = juntos();
    if (m !== "ambos" && m !== (j ? "presencial" : "distancia")) return false;
    return !(j && c.midia);
  }
  const foraDoJuntos = c => modoDe(c) !== "presencial";   // recursos da distância (desafio do dia, envelopes)

  const podeTrocarModo = () => permitido("presencial") && (config.chipsQuemMuda !== "dono" || souDono);
  async function trocarModo() {
    if (!estado || !podeTrocarModo()) return;
    const para = juntos() ? "distancia" : "presencial";
    if (!placarZerado(estado) && !await perguntar("Trocar de modo? O placar continua.")) return;
    gravar(n => {
      n.modo = para;
      n.cegas = null;
      if (para === "presencial" && !n.juntosDesde) n.juntosDesde = hojeISO();
      n.aviso = novoAviso(para === "presencial" ? "Modo Juntos ligado" : "De volta ao modo a distância");
      if (typeof aoTrocarModo === "function") aoTrocarModo(n, para);
    });
  }
  // ---------- num celular só: o aparelho passa de mão em mão ----------
  let passeAberto = null;   // { ator, segredo } enquanto a tela de "passe o celular" cobre o jogo
  const umCelularAqui = e => !!(e && e.umCelular && juntos(e) && e.umCelularDe === euReal && e.jogadores[1]);
  const primeiroSem = (e, arr) => [e.vez, 1 - e.vez].find(j => arr[j] === null || arr[j] === undefined || arr[j] === false);
  // quem precisa estar com o celular agora
  function atorDe(e) {
    const c = e.carta, v = e.vez;
    if (e.avaliacao) return 1 - v;                    // nota do adversário: quem não cumpriu dá as estrelas
    if (!c) return v;
    if (c.tipo === "duelo") return e.duelo && e.duelo.iniciado ? primeiroSem(e, e.duelo.votos) ?? v : v;
    if (c.tipo === "missao_dupla") return e.dupla ? primeiroSem(e, e.dupla.votos) ?? v : v;
    if (c.tipo === "sintonia") { const s = e.sintonia; return s && s.revelado ? s.alvo : s ? primeiroSem(e, s.respostas) ?? v : alvoDe(e, c); }
    if (c.tipo === "sequencia" && e.sequencia && Array.isArray(c.etapas)) {
      const q = quemFaz(girouDe(e, c), c.etapas[e.sequencia.etapa]);
      return q === "dois" ? primeiroSem(e, e.sequencia.feitos) ?? v : q;
    }
    return v;
  }
  // respostas e votos secretos: o primeiro já respondeu e o segundo ainda não
  function segredoAberto(e) {
    const c = e.carta;
    if (!c) return false;
    if (c.tipo === "sintonia") return !!(e.sintonia && !e.sintonia.revelado && e.sintonia.respostas.some(x => x !== null));
    if (c.tipo === "duelo") return !!(e.duelo && e.duelo.iniciado && e.duelo.votos.some(x => x !== null));
    if (c.tipo === "missao_dupla") return !!(e.dupla && e.dupla.votos.some(x => x !== null));
    if (c.tipo === "sequencia") return !!(e.sequencia && e.sequencia.feitos.some(Boolean));
    return false;
  }
  function conferirCelular(e) {
    if (!umCelularAqui(e) || vista !== "jogo") {
      if (eu !== euReal) eu = euReal;
      if (passeAberto) { passeAberto = null; $("passeCelular").hidden = true; }
      return;
    }
    const ator = atorDe(e);
    if (ator === eu) { if (passeAberto) { passeAberto = null; $("passeCelular").hidden = true; } return; }
    const segredo = segredoAberto(e), nome = e.jogadores[ator] || "";
    passeAberto = { ator, segredo };
    $("passeTitulo").textContent = segredo ? `Agora é a vez de ${nome}, não espie` : `Passe o celular para ${nome}`;
    $("passeSub").textContent = segredo ? `Entregue o celular para ${nome} sem olhar a tela.` : "";
    $("passeOk").textContent = `Sou ${nome}, pode mostrar`;
    $("passeCelular").hidden = false;
  }
  function confirmarPasse() {
    if (!passeAberto || !estado) return;
    eu = passeAberto.ator;
    passeAberto = null;
    $("passeCelular").hidden = true;
    $("sintoniaTexto").value = "";                     // nada do rascunho de quem passou o celular
    aplicar(estado, true, true);
  }
  function mudarUmCelular() {
    const v = $("umCelular").checked;
    if (!estado || !juntos() || !podeTrocarModo()) return;
    gravar(n => {
      n.umCelular = v;
      n.umCelularDe = v ? euReal : null;
      if (v) n.secretas = [];                          // missão secreta não dá para esconder num celular só
      n.aviso = novoAviso(v ? "Jogando num celular só" : "Cada um no seu celular de novo");
    });
  }
  const trocaModoFns = [];
  // ---------- v9: descongelar (uma vez por reencontro, ao ligar o Juntos) ----------
  const PASSOS_DC = [
    { t: "Abraço de 2 minutos", x: "Em silêncio. Só o abraço.", s: 120 },
    { t: "Olhar nos olhos", x: "1 minuto, sem falar.", s: 60 },
    { t: "Mãos dadas", x: "Reconheçam as mãos um do outro, com calma.", s: 60 },
    { t: "Uma coisa que eu só consigo dizer ao vivo", x: "Cada um diz uma. Sem pressa.", s: 0 },
    { t: "Respirar juntos", x: "Inspirem quando o círculo crescer e soltem quando ele diminuir.", s: 60, respirar: true }
  ];
  let timerDc = null, dcTocou = null;
  trocaModoFns.push((n, para) => {
    if (para === "presencial" && n.juntosDesde && n.descongelado !== n.juntosDesde) n.descongelar = { passo: -1, inicio: null };
    else if (para !== "presencial") n.descongelar = null;
  });
  function desenharDescongelar(e) {
    const d = juntos(e) && e.descongelar;
    $("descongelar").hidden = !d;
    clearInterval(timerDc); timerDc = null;
    if (!d) return;
    $("dcOferta").hidden = d.passo !== -1;
    $("dcFim").hidden = d.passo < PASSOS_DC.length;
    const p = PASSOS_DC[d.passo];
    $("dcPasso").hidden = !p;
    if (!p) return;
    $("dcConta").textContent = `${d.passo + 1} de ${PASSOS_DC.length}`;
    $("dcTitulo").textContent = p.t;
    $("dcTexto").textContent = p.x;
    $("dcRespirar").hidden = !p.respirar;
    $("dcProximo").textContent = d.passo === PASSOS_DC.length - 1 ? "Terminar" : "Próximo";
    const tick = () => {
      if (!p.s) { $("dcTimer").textContent = ""; return; }
      const s = Math.max(0, Math.ceil((d.inicio + p.s * 1000 - Date.now()) / 1000));
      $("dcTimer").textContent = s ? relogioMs(s * 1000) : "Tempo esgotado";
      if (!s && dcTocou !== d.passo + ":" + d.inicio) { dcTocou = d.passo + ":" + d.inicio; tom(660, 0.3); vibrar(150); }
    };
    tick();
    if (p.s) timerDc = setInterval(tick, 250);
  }
  function passoDescongelar(de) {
    gravarFresco(n => {
      if (!n.descongelar || n.descongelar.passo !== de) return;   // o outro já avançou
      n.descongelar = { passo: de + 1, inicio: Date.now() };
    });
  }
  function terminarDescongelar() {
    gravarFresco(n => { n.descongelar = null; n.descongelado = n.juntosDesde || hojeISO(); });
  }
  function aoTrocarModo(n, para) {
    if (para === "distancia") {
      n.umCelular = false; n.umCelularDe = null;
      // resumo do que fizeram juntos, para os dois verem ao voltar
      if (n.juntosDesde) n.resumoJuntos = { id: Date.now().toString(36), desde: n.juntosDesde, ate: hojeISO(), cumpridas: n.cumpridas.slice(-50) };
      n.juntosDesde = null; n.juntosAte = null; n.cumpridas = []; n.lista = {}; n.sorteioCofre = null;
    } else {
      n.resumoJuntos = null;
      if (!n.juntosAte) n.perguntarAte = euReal;            // ao ligar pela primeira vez: até quando vão ficar
    }
    trocaModoFns.forEach(f => f(n, para));
  }

  // ---------- modos de hoje (só no Juntos) ----------
  let dadoItens = [], modoHoje = null, timerModos = null, ultimoDado = null, avisouFim = new Set(), vendadaLida = null;
  async function carregarDado(c) {
    const { data, error } = await sb.from("dado_itens").select("face, nivel, texto").eq("ativo", true);
    if (c !== codigo || error || !data) return;
    dadoItens = data.filter(x => ["acao", "parte", "tempo"].includes(x.face) && LEVEL_NAMES[x.nivel] && typeof x.texto === "string");
    if (estado) desenharModosHoje(estado);
  }
  // cada face: dos níveis ligados; se faltar, de qualquer nível da sala até o mais alto ligado
  function poolFace(face, n) {
    const ativos = niveisDaPartida(n.niveis), topo = Math.max(...ativos.map(ordCfg));
    const ate = dadoItens.filter(x => x.face === face && config.niveis[x.nivel] && ordCfg(x.nivel) <= topo);
    const nos = ate.filter(x => ativos.includes(x.nivel));
    return nos.length ? nos : ate;
  }
  const umDe = l => l[Math.floor(Math.random() * l.length)];
  function rolarDado() {
    if (!estado || !juntos()) return;
    const faces = {};
    for (const f of ["acao", "parte", "tempo"]) {
      const p = poolFace(f, estado);
      if (!p.length) return erro("erroDado", "O dado ainda não carregou. Confira a internet.");
      faces[f] = umDe(p);
    }
    erro("erroDado", "");
    gravarFresco(n => {
      const quem = n.dado ? 1 - n.dado.quem : n.vez;   // quem faz alterna a cada rolagem
      n.dado = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), quem, faces: { acao: faces.acao.texto, parte: faces.parte.texto, tempo: faces.tempo.texto },
        niveis: [faces.acao.nivel, faces.parte.nivel, faces.tempo.nivel], timer: null
      };
    });
  }
  function iniciarTimerDado() {
    const d = estado && estado.dado, seg = d ? tempoDaCarta(d.faces.tempo) : 0;
    if (!seg) return;
    gravarFresco(n => { if (n.dado && n.dado.id === d.id) n.dado.timer = { inicio: Date.now(), segundos: seg }; });
  }
  const restaMs = t => (t ? t.inicio + t.segundos * 1000 - Date.now() : 0);
  const relogioMs = ms => relogio(Math.max(0, Math.ceil(ms / 1000)));
  // massagem cronometrada: quem faz, quem recebe, tempo e região; no fim, quem recebeu avalia de 1 a 5 estrelas
  function comecarMassagem() {
    if (!estado || !juntos()) return;
    const seg = Number($("massagemTempo").value), regiao = $("massagemRegiao").value;
    if (![120, 300, 600].includes(seg) || !["ombros", "costas", "pés", "mãos", "cabeça"].includes(regiao)) return;
    gravarFresco(n => {
      const quem = n.massagem && n.massagem.proximo !== undefined ? n.massagem.proximo : n.vez;
      n.massagem = { id: Date.now().toString(36), quem, regiao, inicio: Date.now(), segundos: seg, nota: null };
    });
  }
  function terminarMassagem() {
    const m = estado && estado.massagem;
    if (!m || m.nota !== null || m.terminou) return;
    gravarFresco(n => { if (n.massagem && n.massagem.id === m.id) n.massagem.terminou = true; });
  }
  function notaMassagem(v) {
    const m = estado && estado.massagem;
    if (!m || m.nota !== null || ![1, 2, 3, 4, 5].includes(v)) return;
    gravarFresco(n => {
      const x = n.massagem;
      if (!x || x.id !== m.id || x.nota !== null) return;
      x.nota = v;
      const p = n.placar[x.quem];
      p.estrelas += v; p.pontos += v;                  // como a nota do adversário: cada estrela vale 1 ponto
      n.pontos = n.placar.map(q => q.pontos);
      n.aviso = novoAviso(`${n.jogadores[x.quem]} ganhou ${v} ${v === 1 ? "estrela" : "estrelas"} pela massagem`);
      n.massagem = { proximo: 1 - x.quem };            // troca de lugar
      conferirMeta(n);
    });
  }
  // de olhos vendados: a próxima verdade/desafio de quem está na vez; o outro lê em voz alta
  function ligarVendado(v) {
    if (!estado || !juntos()) return;
    gravarFresco(n => { n.vendado = v ? { jogador: n.vez } : null; });
  }
  function desenharVendada(e) {
    const c = e.carta, v = !!(c && c.vendada), quem = e.jogadores[e.vez] || "";
    const leitor = v && (umCelularAqui(e) ? vendadaLida === c.chave : eu !== e.vez);
    $("vendadaAviso").hidden = !v;
    $("vendadaAviso").textContent = !v ? "" : leitor ? `Leia para ${quem} em voz alta (+1 ponto)` : eu === e.vez && !umCelularAqui(e) ? `Você está de olhos vendados. ${e.jogadores[1 - e.vez]} vai ler a carta.` : `${quem} está de olhos vendados`;
    $("vendadaLer").hidden = !(v && umCelularAqui(e) && vendadaLida !== c.chave);
    $("text").hidden = v && !leitor;
  }
  // quente ou frio: melhor de 3; cada rodada, os dois procuram uma vez e vence quem achar mais rápido
  function acaoQuente() {
    const q = estado && estado.noite;
    if (!estado || !juntos()) return;
    if (!q || q.fim) return gravarFresco(n => { n.noite = { vitorias: [0, 0], tempos: [null, null], fase: "esconder", escondedor: n.vez, inicio: null, fim: false }; });
    if (q.fase === "esconder") return gravarFresco(n => { if (n.noite && n.noite.fase === "esconder") { n.noite.fase = "procurando"; n.noite.inicio = Date.now(); } });
    achou(false);
  }
  function achou(desistiu) {
    const q = estado && estado.noite;
    if (!q || q.fase !== "procurando") return;
    const fimEm = Date.now();
    gravarFresco(n => {
      const x = n.noite;
      if (!x || x.fase !== "procurando" || x.inicio !== q.inicio) return;
      const busca = 1 - x.escondedor;
      x.tempos[busca] = desistiu ? 1e9 : fimEm - x.inicio;
      x.fase = "esconder"; x.inicio = null;
      x.escondedor = busca;                              // agora quem procurou esconde
      if (x.tempos[0] === null || x.tempos[1] === null) return;
      const w = x.tempos[0] === x.tempos[1] ? null : x.tempos[0] < x.tempos[1] ? 0 : 1;
      x.ultimos = x.tempos.slice();
      x.tempos = [null, null];
      if (w === null) { n.aviso = novoAviso("Empate na rodada!"); return; }
      x.vitorias[w]++;
      n.aviso = novoAviso(`${n.jogadores[w]} venceu a rodada (${x.vitorias[0]} × ${x.vitorias[1]})`);
      if (x.vitorias[w] < 2) return;
      x.fim = true; x.vencedor = w;
      const prenda = sortearPrenda(nivelDaPrenda(n, "final"), n.usados || [], n);
      if (prenda) { registrarUso(n, prenda); x.prenda = prenda.texto; }
    });
  }
  function desenharModosHoje(e) {
    const box = $("modosHoje");
    box.hidden = !juntos(e) || !e.jogadores[1] || vista !== "jogo";
    if (box.hidden) return pararTimerModos();
    document.querySelectorAll("[data-modo-hoje]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.modoHoje === modoHoje)));
    ["dado", "massagem", "vendado", "quente"].forEach(m => { $("mh" + m[0].toUpperCase() + m.slice(1)).hidden = modoHoje !== m; });
    const nome = i => e.jogadores[i] || "";
    // dado
    const d = e.dado;
    if (d && d.id !== ultimoDado) {
      const animar = ultimoDado !== null && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      ultimoDado = d.id;
      if (animar) { $("dados").classList.remove("rolando"); void $("dados").offsetWidth; $("dados").classList.add("rolando"); }
    }
    $("dadoAcao").textContent = d ? d.faces.acao : "?"; $("dadoParte").textContent = d ? d.faces.parte : "?"; $("dadoTempo").textContent = d ? d.faces.tempo : "?";
    $("dadoTexto").textContent = d ? `${nome(d.quem)} faz: ${d.faces.acao} · ${d.faces.parte} · ${d.faces.tempo}` : "Ação, parte do corpo e tempo, dos níveis ligados. Não vale ponto.";
    const segDado = d ? tempoDaCarta(d.faces.tempo) : 0;
    $("dadoTimer").hidden = !segDado || !!(d.timer && restaMs(d.timer) > 0);
    $("dadoTimer").textContent = segDado ? `Iniciar ${rotuloTempo(segDado)}` : "";
    $("dadoRolar").innerHTML = iconeHtml("dices", 16) + (d ? " <span>Rolar de novo</span>" : " <span>Rolar o dado</span>");
    // massagem
    const m = e.massagem && e.massagem.id ? e.massagem : null;
    $("massagemForm").hidden = !!m; $("massagemVivo").hidden = !m;
    const prox = e.massagem && e.massagem.proximo !== undefined ? e.massagem.proximo : e.vez;
    $("massagemQuem").textContent = `${nome(prox)} faz a massagem em ${nome(1 - prox)}.`;
    if (m) {
      const acabou = m.terminou || restaMs(m) <= 0;
      $("massagemTexto").textContent = `${nome(m.quem)} faz massagem ${{ ombros: "nos", costas: "nas", "pés": "nos", "mãos": "nas", "cabeça": "na" }[m.regiao] || "em"} ${m.regiao} de ${nome(1 - m.quem)}`;
      $("massagemTerminar").hidden = acabou;
      const daNota = acabou && (eu === 1 - m.quem || umCelularAqui(e));
      $("massagemNota").hidden = !daNota;
      $("massagemNotaTexto").textContent = `${nome(1 - m.quem)}, que nota a massagem merece?`;
      $("massagemEspera").textContent = acabou && !daNota ? `Esperando a nota de ${nome(1 - m.quem)}…` : "";
      if (!$("massagemEstrelas").childElementCount) [1, 2, 3, 4, 5].forEach(v => {
        const b = el("button", "estrela-btn"); b.type = "button"; b.setAttribute("aria-label", `${v} ${v === 1 ? "estrela" : "estrelas"}`); for (let k = 0; k < v; k++) { b.appendChild(icone("star", 20, "icone-estrela-cheia")); }
        b.addEventListener("click", () => notaMassagem(v)); $("massagemEstrelas").appendChild(b);
      });
    }
    // vendado
    const vd = e.vendado;
    $("vendadoTexto").textContent = vd ? `A próxima carta de ${nome(vd.jogador)} vai de olhos vendados: ${nome(1 - vd.jogador)} lê em voz alta. Vale +1 ponto.`
      : `Na próxima carta, ${nome(e.vez)} cumpre de olhos vendados (lenço, travesseiro ou a mão) e ${nome(1 - e.vez)} lê a carta. Vale +1 ponto.`;
    $("vendadoLigar").hidden = !!vd;
    $("vendadoLigar").textContent = `Vendar ${nome(e.vez)} na próxima carta`;
    $("vendadoDesligar").hidden = !vd;
    // quente ou frio
    const q = e.noite;
    $("quentePlacar").textContent = q ? `Melhor de 3 · ${nome(0)} ${q.vitorias[0]} × ${q.vitorias[1]} ${nome(1)}` : "";
    $("quenteRelogio").hidden = !(q && q.fase === "procurando" && !q.fim);
    $("quenteDesistir").hidden = $("quenteRelogio").hidden;
    if (!q) { $("quenteTexto").textContent = "Um esconde um objeto ou um bilhete pela casa; o outro procura com dicas de quente ou frio. Quem achar mais rápido vence a rodada."; $("quenteAcao").textContent = "Começar (melhor de 3)"; }
    else if (q.fim) { $("quenteTexto").textContent = `${nome(q.vencedor)} venceu o quente ou frio!` + (q.prenda ? ` ${nome(1 - q.vencedor)} paga: ${q.prenda}` : ""); $("quenteAcao").textContent = "Jogar de novo"; }
    else if (q.fase === "esconder") { $("quenteTexto").textContent = `${nome(q.escondedor)} esconde; ${nome(1 - q.escondedor)} fecha os olhos.` + (q.ultimos ? ` Última rodada: ${nome(0)} ${fmtBusca(q.ultimos[0])}, ${nome(1)} ${fmtBusca(q.ultimos[1])}.` : ""); $("quenteAcao").textContent = "Escondi, valendo!"; }
    else { $("quenteTexto").textContent = `${nome(1 - q.escondedor)} procurando… ${nome(q.escondedor)} dá as dicas: quente ou frio!`; $("quenteAcao").textContent = "Achei!"; }
    tickModos();
    if (!timerModos) timerModos = setInterval(tickModos, 500);
  }
  const fmtBusca = ms => (ms === null || ms === undefined ? "—" : ms >= 1e9 ? "desistiu" : relogioMs(ms));
  function pararTimerModos() { clearInterval(timerModos); timerModos = null; }
  // relógios ao vivo (calculados de Date.now() a partir do início gravado)
  function tickModos() {
    const e = estado;
    if (!e) return;
    const d = e.dado, t = d && d.timer;
    $("dadoRelogio").hidden = !t;
    if (t) {
      const r = restaMs(t);
      $("dadoRelogio").textContent = r > 0 ? relogioMs(r) : "Tempo!";
      if (r <= 0 && !avisouFim.has("d" + d.id)) { avisouFim.add("d" + d.id); tom(880, 0.4); vibrar([200, 100, 200]); $("dadoTimer").hidden = false; }
    }
    const m = e.massagem && e.massagem.id ? e.massagem : null;
    if (m) {
      const r = restaMs(m);
      $("massagemRelogio").textContent = m.terminou ? "Terminou" : r > 0 ? relogioMs(r) : "Tempo!";
      if ((r <= 0 || m.terminou) && !avisouFim.has("m" + m.id)) { avisouFim.add("m" + m.id); if (r <= 0) { tom(880, 0.4); vibrar([200, 100, 200]); } desenharModosHoje(e); }
    }
    const q = e.noite;
    if (q && q.fase === "procurando" && q.inicio) $("quenteRelogio").textContent = relogioMs(Date.now() - q.inicio);
  }

  // ---------- reencontro: o que foi prometido a distância ----------
  const MOMENTOS_OK = () => !!(estado && estado.fixa);
  // tudo o que está esperando os dois, com chave para o check da lista
  function promessas(e) {
    const l = [];
    cofre.forEach(x => l.push({
      chave: "cofre:" + x.id, texto: x.carta + (x.nota ? ` · ${x.nota}` : "") + (x.minutos ? ` (${x.minutos} min)` : ""), ic: TIPO_FATURA[x.tipo] || "heart",
      feito: !!x.feito, cofre: x, tipo: TIPO_FATURA[x.tipo] ? x.tipo : "promessa", credor: x.credor === 0 || x.credor === 1 ? x.credor : null
    }));
    if (permitido("posicoes")) marcasPos.filter(m => m.marca === "testar").forEach(m => {
      const p = posicoes.find(x => x.id === m.posicao_id);
      if (p) l.push({ chave: "pos:" + p.id, texto: `Posição: ${p.nome}`, ic: "book-open", feito: !!e.lista["pos:" + p.id] });
    });
    [0, 1].forEach(j => {
      const sonhos = textoManual(j, "sonhos");
      if (sonhos) sonhos.split(/\n|;/).map(x => x.trim()).filter(Boolean).slice(0, 6).forEach((t, i) =>
        l.push({ chave: `sonho:${j}:${i}`, texto: `Desejo de ${nomeDe(j)}: ${t}`, ic: "sparkles", feito: !!e.lista[`sonho:${j}:${i}`] }));
    });
    return l;
  }
  function desenharCumprir(e) {
    const box = $("casaCumprir");
    box.hidden = !juntos(e) || !e.fixa;
    if (box.hidden) return;
    const l = promessas(e), feitas = l.filter(x => x.feito).length;
    const hoje = hojeISO();
    let dias = "";
    if (e.juntosDesde) {
      const dia = 1 - diasAte(e.juntosDesde);
      const total = e.juntosAte ? diasAte(e.juntosAte) - diasAte(e.juntosDesde) + 1 : null;
      dias = e.juntosAte && hoje === e.juntosAte ? `Último dia juntos · já cumpriram ${feitas} de ${l.length} promessas`
        : total && total > 0 ? `Dia ${dia} de ${total} juntos · ${feitas} de ${l.length} promessas cumpridas`
          : `Dia ${dia} juntos · ${feitas} de ${l.length} promessas cumpridas`;
    }
    $("cumprirDias").textContent = dias;
    $("cumprirAte").hidden = !!e.juntosAte;
    const pend = cofre.filter(x => !x.feito);
    $("cumprirSortear").hidden = !pend.length || !!e.sorteioCofre;
    $("cumprirVazio").hidden = !!l.length;
    const s = e.sorteioCofre && cofre.find(x => x.id === e.sorteioCofre.id && !x.feito);
    $("cumprirSorteio").hidden = !s;
    $("cumprirSorteado").textContent = s ? s.carta + (s.nota ? ` · ${s.nota}` : "") : "";
    // placar: quanto cada um pode cobrar
    const deve = [0, 1].map(j => l.filter(x => x.credor === j && !x.feito).length);
    $("faturaPlacar").hidden = !deve[0] && !deve[1];
    $("faturaPlacar").textContent = `${nomeDe(0)} pode cobrar ${deve[0]} · ${nomeDe(1)} pode cobrar ${deve[1]}`;
    desenharResgate(e);
    const filtro = (document.querySelector('input[name="filtroFatura"]:checked') || {}).value || "todos";
    const ul = $("cumprirLista"); ul.textContent = "";
    [0, 1, null].forEach(cred => {
      const grupo = l.filter(x => (x.credor ?? null) === cred && (filtro === "todos" || (x.tipo || "promessa") === filtro));
      if (!grupo.length) return;
      if (cred !== null || deve[0] || deve[1]) ul.appendChild(el("li", "fatura-grupo", cred === null ? "Dos dois" : `${nomeDe(cred)} pode cobrar`));
      grupo.forEach(x => {
        const li = el("li", x.feito ? "feito" : "");
        if (cred === null) {   // sem credor (promessas antigas, posições, desejos): qualquer um marca
          const lab = el("label", "check"), cb = el("input"); cb.type = "checkbox"; cb.checked = x.feito;
          cb.addEventListener("change", () => marcarPromessa(x, cb.checked));
          lab.append(cb, icone(x.ic || "heart", 16), document.createTextNode(` ${x.texto}`));
          li.appendChild(lab);
        } else {
          const spanItem = el("span", "fatura-item");
          spanItem.append(icone(x.ic || "heart", 16), document.createTextNode(` ${x.texto}`));
          li.appendChild(spanItem);
          if (x.feito) li.appendChild(el("span", "fatura-quitado", x.cofre.quitado_em ? `Quitado em ${dataBR(hojeISO(new Date(x.cofre.quitado_em)))}` : "Quitado"));
          else if (souCredor(cred)) {
            const ac = el("div", "acoes");
            const rb = el("button", "secondary", "Resgatar"); rb.type = "button"; rb.addEventListener("click", () => resgatar(x.cofre));
            const qb = el("button", "done", "Quitado"); qb.type = "button"; qb.addEventListener("click", () => quitar(x));
            ac.append(rb, qb); li.appendChild(ac);
          } else li.appendChild(el("span", "fatura-quem", `Só ${nomeDe(cred)} cobra`));
        }
        ul.appendChild(li);
      });
    });
    // fechados: desafios surpresa e "Abra quando… faltar uma semana" (sem revelar o texto)
    const env = dados.envelopes.filter(x => x.tipo === "desafio" && !x.aberto_em).length;
    const abra = dados.abra_quando.filter(x => !x.aberto_em && /faltar uma semana/i.test(x.ocasiao || "")).length;
    const partes = [];
    if (env) partes.push(`${env} ${env === 1 ? "desafio surpresa fechado" : "desafios surpresa fechados"} (em Envelopes)`);
    if (abra) partes.push(`${abra} ${abra === 1 ? "carta" : "cartas"} "Abra quando… faltar uma semana" (em Abra quando…)`);
    $("cumprirFechados").textContent = partes.length ? "Ainda fechados: " + partes.join(" · ") : "";
  }
  // ---------- v9: cardápio secreto (votos só pelos RPCs desejos_*; antes de enviar, só neste aparelho) ----------
  const CAT_DESEJO = { sair: ["Sair", "leve"], casa: ["Em casa", "leve"], romantico: ["Romântico", "romantico"], picante: ["Picante", "picante"], pesado: ["Pesado", "pesado"] };
  let desejos = [], cardapioEnviaram = [], cardapioMatch = null, cardapioPingVisto = null;
  const rodadaCardapio = e => (e && typeof e.reencontro === "string" && e.reencontro.slice(0, 10)) || null;
  const chaveVotos = () => `lp-desejos:${codigo}:${rodadaCardapio(estado)}:${eu}`;
  const lerVotos = () => { const v = lerLocal(chaveVotos()); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
  const desejoOk = i => i && CAT_DESEJO[i.categoria] && config.niveis[i.nivel];
  async function carregarDesejos() {
    const c = codigo;
    const [pad, sala] = await Promise.all([
      sb.from("desejos_itens").select("*").is("sala", null),
      sb.from("desejos_itens").select("*").eq("sala", c)
    ]);
    if (c !== codigo) return;
    if (pad.error || sala.error) return erro("erroCardapio", "Não consegui abrir o cardápio. Confira a internet.");
    desejos = [...(pad.data || []), ...(sala.data || [])].filter(i => typeof i.texto === "string");
    desenharCardapio();
  }
  async function statusCardapio(revelar = true) {
    const c = codigo, r = rodadaCardapio(estado);
    if (!c || !r) return;
    const { data, error } = await sb.rpc("desejos_status", { p_sala: c, p_rodada: r });
    if (c !== codigo || error || !data) return;
    cardapioEnviaram = Array.isArray(data.enviaram) ? data.enviaram : [];
    if (revelar && cardapioEnviaram.length >= 2 && vista === "vCardapio" && !cardapioMatch) revelarCardapio();
    desenharCardapio();
    desenharCardCardapio(estado);
  }
  function abrirCardapio() {
    cardapioMatch = null;
    erro("erroCardapio", "");
    desenharCardapio();
    carregarDesejos();
    statusCardapio();
  }
  function desenharCardCardapio(e) {
    if (!e) return;
    const ativo = !!e.fixa && config.cardapio.ativo;
    $("cardCardapio").hidden = !ativo;
    const r = rodadaCardapio(e), dias = r ? diasAte(r) : null;
    $("casaCardapio").hidden = !ativo || !r || dias < 0 || dias > 3 || juntos(e) || cardapioEnviaram.includes(eu);
    const outro = cardapioEnviaram.filter(j => j !== eu);
    $("cardCardapioSub").textContent = !r ? "Desejos para o reencontro"
      : cardapioEnviaram.length >= 2 ? "Os dois enviaram"
        : outro.length ? `${nomeDe(outro[0])} já enviou` : cardapioEnviaram.includes(eu) ? "Você já enviou" : "Marque o que você quer";
  }
  function desenharCardapio() {
    if ($("vCardapio").hidden || !estado) return;
    const r = rodadaCardapio(estado);
    $("cardapioSemData").hidden = !!r;
    $("cardapioRodada").textContent = r ? `Para o reencontro de ${dataBR(r)}` : "";
    const enviei = cardapioEnviaram.includes(eu), ambos = cardapioEnviaram.length >= 2;
    const st = $("cardapioStatus"); st.textContent = "";
    if (r) [0, 1].forEach(j => {
      if (!estado.jogadores[j]) return;
      const foi = cardapioEnviaram.includes(j);
      st.appendChild(el("li", foi ? "ok" : "", j === eu && !umCelularAqui(estado) ? (foi ? "Você já enviou o seu" : "Você ainda não enviou")
        : foi ? `${nomeDe(j)} já enviou o cardápio` : `${nomeDe(j)} ainda não enviou`));
    });
    $("cardapioEscolha").hidden = !r || enviei;
    $("cardapioRevelar").hidden = !r || !ambos || !!cardapioMatch;
    $("cardapioMatch").hidden = !cardapioMatch || !cardapioMatch.length;
    $("cardapioSemMatch").hidden = !cardapioMatch || !!cardapioMatch.length;
    if (!r || enviei) return;
    const votos = lerVotos(), box = $("cardapioLista"); box.textContent = "";
    Object.keys(CAT_DESEJO).forEach(cat => {
      const itens = desejos.filter(i => i.categoria === cat && desejoOk(i));
      if (!itens.length) return;
      box.appendChild(el("h3", "casa-h3", CAT_DESEJO[cat][0]));
      const ul = el("ul", "cardapio-lista");
      itens.forEach(i => {
        const li = el("li", votos[i.id] === true ? "quero" : votos[i.id] === false ? "passo" : "");
        const icSpan = el("span", "ic");
        icSpan.appendChild(icone(i.icone || iconeDeEmoji(i.emoji, "sparkles"), 18));
        const tSpan = el("span", "t");
        tSpan.textContent = " " + i.texto;
        li.append(icSpan, tSpan);
        const ac = el("div", "acoes");
        [[true, "Quero"], [false, "Passo"]].forEach(([v, rot]) => {
          const b = el("button", "chip-btn", rot); b.type = "button";
          b.setAttribute("aria-pressed", String(votos[i.id] === v));
          b.addEventListener("click", () => votarDesejo(i.id, v));
          ac.appendChild(b);
        });
        li.appendChild(ac); ul.appendChild(li);
      });
      box.appendChild(ul);
    });
    const sel = $("desejoCat"), atual = sel.value; sel.textContent = "";
    Object.entries(CAT_DESEJO).filter(([, [, niv]]) => config.niveis[niv]).forEach(([k, [rot]]) => { const o = el("option", "", rot); o.value = k; sel.appendChild(o); });
    if (atual && [...sel.options].some(o => o.value === atual)) sel.value = atual;
    const n = desejos.filter(i => desejoOk(i) && votos[i.id] === true).length;
    $("cardapioConta").textContent = `Você marcou ${n} ${n === 1 ? "desejo" : "desejos"}.`;
  }
  function votarDesejo(id, v) {
    const votos = lerVotos();
    if (votos[id] === v) delete votos[id]; else votos[id] = v;
    salvarLocal(chaveVotos(), votos);
    desenharCardapio();
  }
  async function criarDesejo(ev) {
    ev.preventDefault();
    const texto = $("desejoTexto").value.trim(), cat = $("desejoCat").value;
    if (texto.length < 3) return erro("erroCardapio", "Escreva o desejo (pelo menos 3 letras).");
    if (!CAT_DESEJO[cat]) return;
    $("desejoSalvar").disabled = true;
    const { data, error } = await sb.rpc("desejos_item_criar", { p_sala: codigo, p_categoria: cat, p_nivel: CAT_DESEJO[cat][1], p_texto: texto.slice(0, 140), p_emoji: "\u2728" });
    $("desejoSalvar").disabled = false;
    if (error) return erro("erroCardapio", /limite/.test(error.message || "") ? "A sala já tem 100 desejos próprios." : "Não consegui adicionar. Confira a internet.");
    erro("erroCardapio", "");
    $("desejoTexto").value = "";
    if (data) { const v = lerVotos(); v[data] = true; salvarLocal(chaveVotos(), v); }   // quem escreveu já quer
    carregarDesejos();
  }
  async function enviarCardapio() {
    const r = rodadaCardapio(estado);
    if (!r || !await perguntar("Enviar seu cardápio? Depois de enviar não dá para mudar.")) return;
    const votos = lerVotos();
    const lista = desejos.filter(desejoOk).map(i => ({ item: i.id, quer: votos[i.id] === true }));
    $("cardapioEnviar").disabled = true;
    const { error } = await sb.rpc("desejos_enviar", { p_sala: codigo, p_rodada: r, p_jogador: eu, p_votos: lista });
    $("cardapioEnviar").disabled = false;
    if (error && !/já enviado/.test(error.message || "")) return erro("erroCardapio", "Não consegui enviar. Confira a internet.");
    erro("erroCardapio", "");
    gravar(n => { n.cardapioPing = { rodada: r, por: eu, id: Date.now().toString(36) }; });   // o outro confere o status
    await statusCardapio(false);
    // quem completou o envio põe os matches no cofre (o outro só vê)
    if (cardapioEnviaram.length >= 2) revelarCardapio(true);
  }
  async function revelarCardapio(guardar) {
    const c = codigo, r = rodadaCardapio(estado);
    const { data, error } = await sb.rpc("desejos_revelar", { p_sala: c, p_rodada: r });
    if (c !== codigo) return;
    if (error || !data) return erro("erroCardapio", "Não consegui revelar. Confira a internet.");
    if (!data.pronto) return statusCardapio();
    cardapioMatch = Array.isArray(data.itens) ? data.itens.filter(i => i && typeof i.texto === "string") : [];
    const ul = $("cardapioMatch"); ul.textContent = "";
    cardapioMatch.forEach((i, k) => {
      const li = el("li", "virar");
      li.appendChild(icone(i.icone || iconeDeEmoji(i.emoji, "sparkles"), 18));
      const tSpan = el("span", "t");
      tSpan.textContent = " " + i.texto;
      li.appendChild(tSpan);
      li.style.animationDelay = (k * 0.15) + "s";
      ul.appendChild(li);
    });
    desenharCardapio();
    if (guardar === true) matchNoCofre(r, cardapioMatch);
  }
  // cada match vira promessa no cofre, sem credor (uma vez por rodada)
  async function matchNoCofre(r, itens) {
    if (!itens.length || (estado.cardapioNoCofre || []).includes(r)) return;
    gravarFresco(n => { n.cardapioNoCofre = [...(n.cardapioNoCofre || []), r].slice(-20); });
    for (const i of itens) {
      const carta = i.texto.slice(0, 280);
      if (cofre.some(x => x.carta === carta && x.nota === "Cardápio secreto")) continue;
      const { data, error } = await sb.from("cofre").insert({ sala: codigo, carta, nota: "Cardápio secreto", autor: "Cardápio", tipo: "promessa" }).select("*").single();
      if (!error && data) juntarCofre(data);
    }
  }

  // ---------- v9: a fatura (vales, prendas e promessas com credor) ----------
  const TIPO_FATURA = { vale: "ticket", prenda: "receipt", promessa: "heart" };
  let valesModelos = [], timerResgate = null, avisouResgate = null;
  // num celular só, quem segura o aparelho é os dois
  const souCredor = cred => eu === cred || umCelularAqui(estado);
  async function carregarVales(c) {
    const { data, error } = await sb.from("vales_modelos").select("*");
    if (c !== codigo || error || !Array.isArray(data)) return;
    valesModelos = data.filter(v => v && typeof v.texto === "string" && LEVEL_NAMES[v.nivel]);
  }
  function avisarVale(x) {
    const quem = x.credor === eu && !umCelularAqui(estado) ? "Você ganhou" : `${nomeDe(x.credor)} ganhou`;
    // junto com as conquistas da mesma vitória, num aviso só
    filaConquistas.push(`${quem}: ${x.carta}` + (x.minutos ? ` (${x.minutos} min)` : ""));
    clearTimeout(timerConquistas);
    timerConquistas = setTimeout(() => { mostrarAviso(novoAviso(filaConquistas.join(" · ")), false); filaConquistas = []; }, 300);
  }
  // quem venceu ganha um vale dos níveis ligados (grava o aparelho do vencedor)
  const valesDados = new Set();
  async function ganharVale(e) {
    const w = e.vencedor;
    if (!config.fatura.vales || !codigo || (w !== 0 && w !== 1) || !(eu === w || umCelularAqui(e))) return;
    const chave = `${codigo}:${(e.historico || []).length}:${e.placar.map(p => p.pontos).join("-")}`;
    if (valesDados.has(chave)) return;
    valesDados.add(chave);
    const pool = valesModelos.filter(v => config.niveis[v.nivel]);
    if (!pool.length) return;
    const v = pool[Math.floor(Math.random() * pool.length)];
    const { data, error } = await sb.from("cofre")
      .insert({ sala: codigo, carta: v.texto.slice(0, 280), nota: null, autor: nomeDe(w).slice(0, 20), tipo: "vale", credor: w, minutos: v.minutos || null })
      .select("*").single();
    if (!error && data) juntarCofre(data);
  }
  // prenda deixada para o reencontro: sai da mesa e vai para o cofre; quem cobra é o outro
  async function deixarParaReencontro() {
    const c = estado && estado.carta;
    if (!c || c.tipo !== "prenda" || juntos()) return;
    const devedor = estado.vez, credor = 1 - devedor;
    $("deixarReencontro").disabled = true;
    const { data, error } = await sb.from("cofre")
      .insert({ sala: codigo, carta: String(c.texto || "").slice(0, 280), nota: null, autor: nomeDe(devedor).slice(0, 20), tipo: "prenda", credor })
      .select("*").single();
    $("deixarReencontro").disabled = false;
    if (error || !data) return erro("erroJogo", /limite/.test((error && error.message) || "") ? "O cofre desta sala chegou a 300 itens." : "Não consegui guardar a prenda. Confira a internet.");
    juntarCofre(data);
    gravar(n => {
      if (!n.carta || n.carta.chave !== c.chave) return;
      const final = n.carta.motivo === "final", cc = n.carta;
      n.aviso = novoAviso(`Prenda de ${n.jogadores[devedor]} guardada para o reencontro (${n.jogadores[credor]} cobra)`);
      n.carta = null;
      if (!final) passarVez(n, cc);
    });
  }
  function resgatar(x) {
    if (!x) return;
    gravarFresco(n => { n.resgate = { id: x.id, por: eu, ate: null }; });
  }
  function quitar(x) {
    marcarPromessa(x, true);
  }
  function desenharResgate(e) {
    const r = e.resgate, x = r && cofre.find(c => c.id === r.id);
    $("faturaResgate").hidden = !x || !!x.feito;
    clearInterval(timerResgate); timerResgate = null;
    if (!x || x.feito) return;
    const cred = x.credor === 0 || x.credor === 1 ? x.credor : null;
    const credor = cred === null || souCredor(cred);
    $("resgateQuem").textContent = `${nomeDe(r.por)} resgatou:`;
    $("resgateTexto").innerHTML = iconeHtml(TIPO_FATURA[x.tipo] || "heart", 20) + " " + el("span", "", x.carta).outerHTML;
    $("resgateIniciar").hidden = !x.minutos || !!r.ate;
    $("resgateIniciar").innerHTML = iconeHtml("timer", 16) + ` <span>Começar (${x.minutos} min)</span>`;
    $("resgateQuitar").hidden = !credor;
    $("resgateFechar").hidden = !credor;
    $("resgateTimer").hidden = !r.ate;
    if (r.ate) {
      const tick = () => {
        const s = Math.max(0, Math.ceil((r.ate - Date.now()) / 1000));
        $("resgateTimer").textContent = s ? relogioMs(s * 1000) : "Tempo!";
        if (!s) {
          clearInterval(timerResgate); timerResgate = null;
          if (avisouResgate !== r.id + r.ate) { avisouResgate = r.id + r.ate; tom(880, 0.4); vibrar([200, 100, 200]); }
        }
      };
      tick();
      timerResgate = setInterval(tick, 1000);
    }
  }
  function iniciarResgate() {
    const r = estado && estado.resgate, x = r && cofre.find(c => c.id === r.id);
    if (!x || !x.minutos) return;
    gravarFresco(n => { if (n.resgate && n.resgate.id === x.id) n.resgate.ate = Date.now() + x.minutos * 60000; });
  }
  function quitarResgate() {
    const r = estado && estado.resgate, x = r && cofre.find(c => c.id === r.id);
    if (!x) return;
    marcarPromessa({ chave: "cofre:" + x.id, texto: x.carta, cofre: x }, true);
  }

  async function marcarPromessa(x, feito, semMomento) {
    erro("erroCumprir", "");
    if (x.cofre) {
      await marcarCofre(x.cofre, feito);
      if (feito && !semMomento) guardarMomentoCumprido(x.cofre.carta);
    }
    // uma gravação só: o check da lista, o que foi cumprido e o sorteio
    gravarFresco(n => {
      if (!x.cofre) { if (feito) n.lista[x.chave] = hojeISO(); else delete n.lista[x.chave]; }
      if (feito) n.cumpridas = [...n.cumpridas, { texto: x.texto.slice(0, 200), dia: hojeISO() }].slice(-50);
      if (n.sorteioCofre && x.cofre && n.sorteioCofre.id === x.cofre.id) n.sorteioCofre = null;
      if (feito && n.resgate && x.cofre && n.resgate.id === x.cofre.id) n.resgate = null;
    });
  }
  // Cumprimos: vai para o álbum de momentos com a data
  async function guardarMomentoCumprido(texto) {
    if (!MOMENTOS_OK()) return;
    const { data, error } = await sb.from("momentos")
      .insert({ sala: codigo, carta_texto: texto.slice(0, 500), carta_tipo: "desafio", frase: `Cumprido no reencontro em ${dataBR(hojeISO())}`, autor: nomeDe(eu) }).select("*").single();
    if (!error && data) linhaV5("momentos", "INSERT", data);
  }
  function sortearPromessa() {
    const pend = cofre.filter(x => !x.feito);
    if (!pend.length) return;
    const x = pend[Math.floor(Math.random() * pend.length)];
    gravarFresco(n => { n.sorteioCofre = { id: x.id, por: eu }; });
  }
  function cumprirSorteada(sim) {
    const s = estado && estado.sorteioCofre, x = s && cofre.find(c => c.id === s.id);
    if (!s) return;
    if (sim && x) marcarPromessa({ chave: "cofre:" + x.id, texto: x.carta, cofre: x }, true);
    else gravarFresco(n => { n.sorteioCofre = null; });
  }
  // até quando ficam juntos (perguntado ao ligar o modo pela primeira vez)
  function abrirJuntosAte() {
    $("juntosAteData").min = hojeISO();
    $("juntosAteData").value = estado && estado.juntosAte || "";
    if (!$("dlgJuntosAte").open) $("dlgJuntosAte").showModal();
  }
  function salvarJuntosAte(ev) {
    ev.preventDefault();
    const v = $("juntosAteData").value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    $("dlgJuntosAte").close();
    gravarFresco(n => { n.juntosAte = v; n.perguntarAte = null; });
  }
  // resumo ao voltar para a distância (uma vez em cada aparelho)
  const resumosVistos = new Set();
  function talvezResumoJuntos(e, inicial) {
    const r = e.resumoJuntos;
    if (!r || juntos(e) || resumosVistos.has(r.id)) return;
    resumosVistos.add(r.id);
    if (inicial) return;
    $("resumoJuntosPeriodo").textContent = `De ${dataBR(r.desde)} a ${dataBR(r.ate)}`;
    const ul = $("resumoJuntosLista"); ul.textContent = "";
    (r.cumpridas || []).forEach(x => ul.appendChild(el("li", "feito", x.texto)));
    if (!ul.childElementCount) ul.appendChild(el("li", "", "Nenhuma promessa marcada como cumprida."));
    const mom = dados.momentos.filter(m => m.criada_em && hojeISO(new Date(m.criada_em)) >= r.desde).length;
    $("resumoJuntosMomentos").textContent = mom ? `${mom} ${mom === 1 ? "momento salvo" : "momentos salvos"} no álbum` : "";
    $("resumoProximo").min = hojeISO();
    $("resumoProximo").value = "";
    if (!$("dlgResumoJuntos").open) $("dlgResumoJuntos").showModal();
  }
  function salvarProximo(ev) {
    ev.preventDefault();
    const v = $("resumoProximo").value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    $("dlgResumoJuntos").close();
    gravar(n => { n.reencontro = v; });
  }

  // ---------- tempo em chamada (tabela chamadas; escrita só pelos RPCs) ----------
  let chamadas = [], timerSinalPres = null, ultimoToqueCh = 0, timerRelogioCh = null, paginasChamadas = 1;
  const ORIGEM_IC = { presenca: "users", botao: "phone", manual: "pencil", app: "smartphone", android: "bot" };
  const ORIGEM_NOME = { presenca: "pela presença", botao: "pelo botão", manual: "registrada à mão", app: "chamada do app", android: "detectada no Android" };
  const chamadaAberta = () => chamadas.find(r => !r.fim) || null;
  const botaoLigado = () => { const a = chamadaAberta(); return !!(a && a.tolerancia_min >= 360); };
  function fmtDur(min) {
    min = Math.max(0, Math.round(min || 0));
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}h${m ? ` ${String(m).padStart(2, "0")}min` : ""}` : `${m}min`;
  }
  function fmtCrono(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    return (h ? `${h}h ` : "") + `${h ? String(m).padStart(2, "0") : m}min ${String(ss).padStart(2, "0")}s`;
  }
  const quandoChamada = isoX => new Date(isoX).toLocaleString("pt-BR", { timeZone: "America/Bahia", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(/\./g, "");
  async function carregarChamadas(c) {
    const { data, error } = await sb.from("chamadas").select("*").eq("sala", c).order("inicio", { ascending: false }).limit(500);
    if (c !== codigo || error || !data) return;
    chamadas = data;
    chamadasMudou();
    conferirEsquecida();
  }
  function linhaChamada(ev, row) {
    const antes = row && chamadas.find(x => x.id === row.id);
    // encerrada pelo botão (aqui ou no outro celular): "Como foi a call?" para quem está com o app aberto
    if (ev === "UPDATE" && antes && !antes.fim && row.fim && !row.fechada_auto && row.sala === codigo) setTimeout(() => mostrarComoFoi(row.id), 0);
    if (!row || !row.id) return;
    const i = chamadas.findIndex(x => x.id === row.id);
    if (ev === "DELETE") { if (i >= 0) chamadas.splice(i, 1); }
    else if (row.sala === codigo) { if (i >= 0) chamadas[i] = { ...chamadas[i], ...row }; else chamadas.push(row); }
    else return;
    chamadas.sort((a, b) => (a.inicio < b.inicio ? 1 : -1));
    chamadasMudou();
  }
  const chamadasMudouFns = [];   // como foi a call, resumo, conquistas (fases seguintes)
  function chamadasMudou() {
    desenharChamadaTopo();
    if (vista === "vChamadas") desenharChamadas();
    const fechadas = chamadas.filter(r => r.fim);
    const totalLocal = fechadas.reduce((s, r) => s + (r.duracao_minutos || 0), 0);
    $("cardChamadasSub").textContent = fechadas.length ? `${horasTxt(resumoCh ? resumoCh.total_minutos : totalLocal)} conectados` : "Tempo em chamada";
    pedirResumoChamadas();
    if ($("dlgChamadaAjustar").open && chAjustando && !chamadas.some(r => r.id === chAjustando.id && (chAjustando.esquecida ? r.fechada_auto : true))) $("dlgChamadaAjustar").close();
    chamadasMudouFns.forEach(f => f());
    conferirEsquecida();
  }
  async function sinalChamada(origem) {
    if (!codigo) return;
    const { error } = await sb.rpc("chamada_sinal", { p_sala: codigo, p_origem: origem });
    if (error) erro("erroChamadas", "Não consegui registrar a chamada. Confira a internet.");
  }
  // presença: enquanto os dois estão na sala, cada aparelho manda um sinal por minuto (o banco mantém uma sessão só)
  // a companhia silenciosa (v9) não conta como chamada
  const presencaContaChamada = () => ambosPresentes() && config.chamadas.presenca && document.body.dataset.companhia !== "1";
  function conferirPresencaChamada() {
    const deve = !!(codigo && estado && estado.jogadores[1] && presencaContaChamada());
    if (deve && !timerSinalPres) {
      sinalChamada("presenca");
      timerSinalPres = setInterval(() => { if (presencaContaChamada()) sinalChamada("presenca"); }, 60000);
    } else if (!deve && timerSinalPres) { clearInterval(timerSinalPres); timerSinalPres = null; }
  }
  function apertarChamada() {
    if (!codigo || !estado) return;
    if (botaoLigado()) return encerrarChamada();
    sinalChamada("botao");
  }
  async function encerrarChamada() {
    const { data, error } = await sb.rpc("chamada_encerrar", { p_sala: codigo });
    if (error) return erro("erroChamadas", "Não consegui encerrar. Confira a internet.");
    if (data && typeof aoEncerrarChamada === "function") aoEncerrarChamada(data);
  }
  // com o botão ligado, qualquer toque no app vale como sinal (no máximo um por minuto)
  function toqueChamada() {
    if (!botaoLigado() || Date.now() - ultimoToqueCh < 60000) return;
    ultimoToqueCh = Date.now();
    sinalChamada("botao");
  }
  function desenharChamadaTopo() {
    const linha = $("chamadaLinha");
    linha.hidden = !(estado && estado.jogadores[1]);
    const a = chamadaAberta(), lig = botaoLigado();
    $("chamadaBtn").setAttribute("aria-pressed", String(lig));
    $("chamadaBtn").innerHTML = lig ? iconeHtml("square", 16) + " <span>Encerrar chamada</span>" : iconeHtml("phone", 16) + " <span>Em chamada agora</span>";
    $("chamadaRelogio").hidden = !a;
    clearInterval(timerRelogioCh); timerRelogioCh = null;
    if (!a) return;
    const tick = () => { const x = chamadaAberta(); if (x) $("chamadaRelogio").textContent = fmtCrono(Date.now() - new Date(x.inicio).getTime()); };
    tick();
    timerRelogioCh = setInterval(tick, 1000);   // sempre a partir de `inicio`: não acumula erro
  }
  // sessão do botão esquecida: fechou sozinha depois de 6 h sem sinal
  let chAjustando = null;
  const lerOkCh = () => { const v = lerLocal("lp-ch-ok"); return Array.isArray(v) ? v : []; };
  function conferirEsquecida() {
    const x = chamadas.find(r => r.fim && r.fechada_auto && r.tolerancia_min >= 360 && !lerOkCh().includes(r.id));
    if (!x || $("dlgChamadaAjustar").open) return;
    abrirAjuste(x, true);
  }
  function abrirAjuste(x, esquecida) {
    chAjustando = { id: x.id, esquecida };
    const min = x.duracao_minutos || 0;
    $("chAjustarTitulo").textContent = esquecida ? `A chamada de ${diaRelativo(x.inicio)} ficou aberta. Quanto durou?` : "Quanto durou a chamada?";
    $("chAjustarInfo").textContent = `Começou ${quandoChamada(x.inicio)} · registrada: ${fmtDur(min)}`;
    $("chAjHoras").value = Math.floor(min / 60); $("chAjMinutos").value = min % 60;
    $("chAjustarCerto").hidden = !esquecida;
    erro("erroChAjustar", "");
    $("dlgChamadaAjustar").showModal();
  }
  function diaRelativo(isoX) {
    const d = hojeISO(new Date(isoX)), h = hojeISO();
    return d === h ? "hoje" : d === somarDias(h, -1) ? "ontem" : dataBR(d);
  }
  async function salvarAjuste(ev, manter) {
    if (ev) ev.preventDefault();
    if (!chAjustando) return;
    const x = chamadas.find(r => r.id === chAjustando.id);
    const min = manter ? Math.max(1, (x && x.duracao_minutos) || 1) : (Number($("chAjHoras").value) || 0) * 60 + (Number($("chAjMinutos").value) || 0);
    if (min < 1 || min > 720) return erro("erroChAjustar", "A duração vai de 1 minuto a 12 horas.");
    const { error } = await sb.rpc("chamada_ajustar", { p_sala: codigo, p_id: chAjustando.id, p_minutos: min });
    if (error) return erro("erroChAjustar", "Não consegui salvar. Confira a internet.");
    salvarLocal("lp-ch-ok", [chAjustando.id, ...lerOkCh()].slice(0, 50));
    chAjustando = null;
    $("dlgChamadaAjustar").close();
  }
  // "+ Registrar chamada passada"
  function abrirChamadaPassada() {
    $("formChamadaPassada").reset();
    $("chData").max = hojeISO(); $("chData").min = somarDias(hojeISO(), -60); $("chData").value = somarDias(hojeISO(), -2);
    $("chDataLinha").hidden = true;
    erro("erroChPassada", "");
    $("dlgChamadaPassada").showModal();
  }
  async function salvarChamadaPassada(ev) {
    ev.preventDefault();
    const qual = document.querySelector('input[name="chDia"]:checked').value;
    const dia = qual === "hoje" ? hojeISO() : qual === "ontem" ? somarDias(hojeISO(), -1) : $("chData").value;
    const hora = $("chHora").value;
    const min = (Number($("chHoras").value) || 0) * 60 + (Number($("chMinutos").value) || 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || "") || !/^\d{2}:\d{2}$/.test(hora || "")) return erro("erroChPassada", "Escolha o dia e a hora.");
    if (min < 1 || min > 720) return erro("erroChPassada", "A duração vai de 1 minuto a 12 horas.");
    const inicio = `${dia}T${hora}:00-03:00`;   // fuso fixo, como o contador do reencontro
    $("chPassadaSalvar").disabled = true;
    const { error } = await sb.rpc("chamada_registrar", { p_sala: codigo, p_inicio: inicio, p_minutos: min });
    $("chPassadaSalvar").disabled = false;
    if (error) {
      const msg = error.message || "";
      if (/sobreposta/.test(msg)) {
        const ini = new Date(inicio).getTime(), fim = ini + min * 60000;
        const x = chamadas.find(r => new Date(r.inicio).getTime() < fim && ini < (r.fim ? new Date(r.fim).getTime() : Date.now()));
        return erro("erroChPassada", "Já tem uma chamada registrada nesse horário" + (x ? `: ${quandoChamada(x.inicio)}, ${fmtDur(x.duracao_minutos || 0)}.` : "."));
      }
      return erro("erroChPassada", /intervalo/.test(msg) ? "Só dá para registrar chamadas dos últimos 60 dias, sem passar de agora." : "Não consegui registrar. Confira a internet.");
    }
    $("dlgChamadaPassada").close();
  }
  async function apagarChamada(x) {
    if (!await perguntar(`Apagar a chamada de ${quandoChamada(x.inicio)} (${fmtDur(x.duracao_minutos || 0)})?`)) return;
    const { error } = await sb.rpc("chamada_apagar", { p_sala: codigo, p_id: x.id });
    if (error) erro("erroChamadas", "Não consegui apagar. Confira a internet.");
  }
  const HUMOR_CH = { romantica: "heart", intensa: "flame", risadas: "laugh", sono: "moon" };
  function desenharChamadas() {
    if ($("vChamadas").hidden) return;
    const fechadas = chamadas.filter(r => r.fim);
    $("chamadasVazio").hidden = !!fechadas.length;
    const ul = $("chamadasLista"); ul.textContent = "";
    fechadas.slice(0, paginasChamadas * 20).forEach(x => {
      const li = el("li"), info = el("div", "info");
      const spanT = el("span", "t");
      spanT.append(icone(ORIGEM_IC[x.origem] || "phone", 16), document.createTextNode(` ${quandoChamada(x.inicio)} · ${fmtDur(x.duracao_minutos || 0)}`));
      if (x.humor_final && HUMOR_CH[x.humor_final]) {
        spanT.append(document.createTextNode(" · "), icone(HUMOR_CH[x.humor_final], 16), document.createTextNode(` ${HUMOR_NOME[x.humor_final] || ""}`));
      }
      info.append(spanT, el("span", "autor", ORIGEM_NOME[x.origem] || ""));
      const ac = el("div", "acoes");
      const aj = el("button", "linkbtn", "Ajustar"); aj.type = "button"; aj.addEventListener("click", () => abrirAjuste(x, false));
      const ap = el("button", "linkbtn", "Apagar"); ap.type = "button"; ap.addEventListener("click", () => apagarChamada(x));
      ac.append(aj, ap);
      li.append(info, ac); ul.appendChild(li);
    });
    $("chamadasMais").hidden = fechadas.length <= paginasChamadas * 20;
    desenharResumoChamadas();
  }
  // ---------- estatísticas (chamadas_resumo, recarregado ao abrir e a cada mudança) ----------
  let resumoCh = null, timerResumoCh = null, fraseCh = Math.floor(Math.random() * 4);
  const resumoChamadasFns = [];   // marcos (fase 4)
  const PERIODO_CH = { madrugada: "Madrugada", manha: "Manhã", tarde: "Tarde", noite: "Noite" };
  const HUMOR_NOME = { romantica: "Romântica", intensa: "Intensa", risadas: "Risadas", sono: "Caímos no sono" };
  const numBR = n => n.toLocaleString("pt-BR");
  const horasTxt = min => { min = Math.round(min || 0); const h = Math.floor(min / 60); return h ? `${numBR(h)} ${h === 1 ? "hora" : "horas"}` : `${min} ${min === 1 ? "minuto" : "minutos"}`; };
  function pedirResumoChamadas() {
    clearTimeout(timerResumoCh);
    timerResumoCh = setTimeout(carregarResumoChamadas, 400);
  }
  async function carregarResumoChamadas() {
    const c = codigo;
    if (!c) return;
    const { data, error } = await sb.rpc("chamadas_resumo", { p_sala: c });
    if (c !== codigo || error || !data) return;
    const antes = resumoCh;
    resumoCh = data;
    if (chamadas.some(r => r.fim)) $("cardChamadasSub").textContent = `${horasTxt(data.total_minutos)} conectados`;
    desenharResumoChamadas();
    resumoChamadasFns.forEach(f => f(data, antes));
  }
  // "ou 13 dias e meio sem parar"
  function emDias(min) {
    const d = min / 1440, n = Math.floor(d), meio = d - n >= 0.5;
    if (n < 1) return meio ? "ou meio dia sem parar" : "";
    return `ou ${numBR(n)} ${n === 1 ? "dia" : "dias"}${meio ? " e meio" : ""} sem parar`;
  }
  function quandoRecorde(isoX) {
    const d = new Date(isoX), f = o => d.toLocaleString("pt-BR", { timeZone: "America/Bahia", ...o }).replace(/\./g, "");
    const h = Number(f({ hour: "2-digit", hourCycle: "h23" }));
    const per = h < 6 ? "madrugada" : h < 12 ? "manhã" : h < 18 ? "tarde" : "noite";
    return `${per} de ${f({ weekday: "short" })}, ${Number(f({ day: "numeric" }))} de ${f({ month: "short" })}`;
  }
  // minutos por dia nos últimos 14 dias (horário de Brasília/Bahia), pela lista carregada
  function ultimos14() {
    const hoje = hojeISO(), dias = [];
    for (let i = 13; i >= 0; i--) dias.push({ d: somarDias(hoje, -i), m: 0 });
    const dia = isoX => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date(isoX));
    chamadas.filter(r => r.fim).forEach(r => { const x = dias.find(y => y.d === dia(r.inicio)); if (x) x.m += r.duracao_minutos || 0; });
    return dias;
  }
  function frasesEquivalencia(min, total) {
    const v = estado && estado.viagemMin;
    return [
      v ? [Math.floor(min / v), "viagens entre as nossas cidades"] : null,
      [Math.floor(min / 120), "filmes de 2 horas"],
      [Math.floor(min / 686), "vezes a trilogia do Senhor dos Anéis estendida (11h 26min)"],
      [Math.floor(min / 92), "voltas da Terra pela ISS (92 min)"]
    ].filter(x => x && x[0] >= 1).map(([n, resto]) => [`${/minuto/.test(total) ? "Esse" : "Essa"}${total.startsWith("1 ") ? "" : "s"} ${total} dariam `, n === 1 ? resto.replace(/^viagens/, "viagem").replace(/^filmes/, "filme").replace(/^vezes/, "vez").replace(/^voltas/, "volta") : resto, numBR(n)]);
  }
  function desenharResumoChamadas() {
    const box = $("chamadasResumo");
    if (!box || $("vChamadas").hidden) return;
    box.textContent = "";
    const r = resumoCh;
    if (!r || !r.total_chamadas) return;
    const tot = horasTxt(r.total_minutos);
    const topo = el("div", "ch-total");
    topo.append(el("b", "", `${tot} conectados`));
    const dias = emDias(r.total_minutos);
    if (dias) topo.append(el("span", "ch-sub", dias));
    topo.append(el("span", "ch-num", `${numBR(r.total_chamadas)} ${r.total_chamadas === 1 ? "chamada" : "chamadas"}`));
    box.append(topo);
    const ul = el("ul", "ch-stats");
    const item = (rot, txt) => { const li = el("li"); li.append(el("span", "rot", rot), el("span", "", txt)); ul.append(li); };
    if (r.recorde) item("Chamada mais longa", `Recorde: ${fmtDur(r.recorde.minutos)} · ${quandoRecorde(r.recorde.inicio)}`);
    item("Esta semana", r.semana_minutos ? `Média de ${fmtDur(r.semana_minutos / 7)} por dia` : "Nenhuma chamada nos últimos 7 dias");
    if (r.periodo_favorito && PERIODO_CH[r.periodo_favorito]) item("Horário favorito", PERIODO_CH[r.periodo_favorito]);
    if (r.humor_favorito && HUMOR_NOME[r.humor_favorito]) item("Vibe mais comum", HUMOR_NOME[r.humor_favorito]);
    if (r.sequencia_dias >= 2) item("Dias seguidos com chamada", `${r.sequencia_dias} dias seguidos`);
    box.append(ul);
    // gráfico dos últimos 14 dias, em CSS
    const d14 = ultimos14(), max = Math.max(1, ...d14.map(x => x.m));
    const g = el("div", "ch-barras");
    g.setAttribute("role", "img");
    g.setAttribute("aria-label", "Minutos por dia nos últimos 14 dias");
    d14.forEach(x => {
      const col = el("div", "ch-col"), b = el("i");
      b.style.height = Math.round(x.m / max * 100) + "%";
      col.title = `${dataBR(x.d)}: ${fmtDur(x.m)}`;
      col.append(b, el("span", "", String(Number(x.d.slice(8)))));
      g.append(col);
    });
    box.append(el("p", "ch-rotulo", "Últimos 14 dias"), g);
    const selos = CONQ().filter(c => c.codigo.startsWith("call_"));
    if (selos.length) {
      const s = el("div", "ch-selos");
      selos.forEach(c => {
        const f = linhaConquista(c.codigo, null);
        const x = el("span", "ch-selo" + (f ? " ok" : ""));
        x.appendChild(icone(f ? (c.selo || "trophy") : "lock", 16));
        x.append(" " + c.titulo);
        x.title = c.descricao;
        s.append(x);
      });
      box.append(s);
    }
    const frases = frasesEquivalencia(r.total_minutos, tot);
    if (frases.length) {
      const [ini, resto, n] = frases[fraseCh % frases.length];
      const p = el("p", "ch-equiv", ini);
      p.append(el("b", "", `${n} ${resto.split(" ")[0]}`), document.createTextNode(" " + resto.split(" ").slice(1).join(" ")));
      box.append(p);
    }
  }
  // marcos: o selo grava uma vez (conquistas); o recorde só avisa, nos dois aparelhos
  resumoChamadasFns.push((r, antes) => {
    verificarConquistas(c => c.codigo.startsWith("call_"));   // só os marcos de chamada: os outros esperam uma ação
    if (antes && antes.recorde && r.recorde && r.recorde.minutos > antes.recorde.minutos) {
      mostrarAviso(novoAviso(`Novo recorde: ${fmtDur(r.recorde.minutos)} numa chamada só`), false);
      vibrar(80);
    }
  });
  function desenharViagem() {
    if (!estado || [$("chViagemH"), $("chViagemM")].includes(document.activeElement)) return;
    const v = estado.viagemMin;
    $("chViagemH").value = v ? Math.floor(v / 60) : "";
    $("chViagemM").value = v ? v % 60 : "";
  }
  function salvarViagem() {
    const h = $("chViagemH").value, m = $("chViagemM").value;
    const v = (Number(h) || 0) * 60 + (Number(m) || 0);
    gravar(n => { n.viagemMin = v >= 1 && v <= 10080 ? v : null; });
    $("chViagem").open = false;
  }

  // "Como foi a call?": some sozinho em 5 s sem gravar; se os dois votarem, vale o último
  let comoFoiId = null, timerComoFoi = null;
  function mostrarComoFoi(id) {
    if (!id || id === comoFoiId) return;
    comoFoiId = id;
    $("callCard").hidden = false;
    clearTimeout(timerComoFoi);
    timerComoFoi = setTimeout(esconderComoFoi, 5000);
  }
  function esconderComoFoi() { clearTimeout(timerComoFoi); $("callCard").hidden = true; comoFoiId = null; }
  function aoEncerrarChamada(id) { mostrarComoFoi(id); }
  async function votarComoFoi(h) {
    const id = comoFoiId;
    esconderComoFoi();
    if (!id) return;
    const { error } = await sb.rpc("chamada_humor", { p_sala: codigo, p_id: id, p_humor: h });
    if (error) erro("erroChamadas", "Não consegui guardar como foi a call. Confira a internet.");
  }
  // ao abrir o app: a última sessão automática de 15 min ou mais, ainda sem humor (uma vez por aparelho)
  chamadasMudouFns.push(() => {
    const x = chamadas.find(r => r.fim);
    if (!x || !x.fechada_auto || x.tolerancia_min >= 360 || x.humor_final || (x.duracao_minutos || 0) < 15) return;
    if (Date.now() - new Date(x.fim).getTime() > 2 * 86400000) return;
    const vistos = lerLocal("lp-ch-humor"), lista = Array.isArray(vistos) ? vistos : [];
    if (lista.includes(x.id)) return;
    salvarLocal("lp-ch-humor", [x.id, ...lista].slice(0, 50));
    mostrarComoFoi(x.id);
  });

  function desenharModo(e) {
    const j = juntos(e);
    document.body.dataset.modo = j ? "presencial" : "distancia";
    const b = $("modoBtn");
    b.hidden = !permitido("presencial") || !e.jogadores[1];
    b.disabled = !podeTrocarModo();
    b.innerHTML = j ? iconeHtml("heart", 16) + " <span>Juntos</span>" : iconeHtml("map-pin", 16) + " <span>A distância</span>";
    b.setAttribute("aria-pressed", String(j));
    b.title = j ? "Tocar para voltar ao modo a distância" : "Tocar para ligar o modo Juntos";
    const dia = j && e.juntosDesde ? 1 - diasAte(e.juntosDesde) : null;
    const total = j && e.juntosDesde && e.juntosAte ? diasAte(e.juntosAte) - diasAte(e.juntosDesde) + 1 : null;
    $("juntosCab").hidden = !j;
    $("juntosCab").textContent = !j ? "" : total && total > 0 && dia ? `Juntos de novo · dia ${dia} de ${total}` : "Juntos de novo" + (dia ? ` · dia ${dia} do reencontro` : "");
    if (j && e.perguntarAte === euReal && !e.juntosAte && !$("dlgJuntosAte").open) { setTimeout(() => gravar(n => { n.perguntarAte = null; }), 0); abrirJuntosAte(); }
    talvezResumoJuntos(e, false);
    $("umCelularLinha").hidden = !j || !podeTrocarModo();
    $("umCelular").checked = !!e.umCelular;
    desenharAjustes();
  }

  // ---------- sorteio ----------
  // chaves antigas em `usados` (de antes das cartas irem para o banco) não batem com nenhum id e são ignoradas
  function sortear(tipo, niveis, usados) {
    const lista = niveisDaPartida(niveis);
    const doTipo = cartas.filter(c => c.tipo === tipo && cartaPermitida(c) && noModo(c));   // config da sala e modo primeiro
    let pool = filtrarBaralho(doTipo.filter(c => lista.includes(c.nivel)).map(c => ({ ...c, chave: c.id })));
    if (!pool.length) pool = filtrarBaralho(doTipo.filter(c => c.nivel === maisLeve()).map(c => ({ ...c, chave: c.id })));
    if (!pool.length) return null;
    const usadosSet = new Set(usados);
    let livres = pool.filter(p => !usadosSet.has(p.chave));
    let reset = false;
    if (!livres.length) { livres = pool; reset = true; }
    const { p, repetir } = escolherComPeso(pool, livres);
    const carta = montarCarta(p, tipo);
    carta.reset = reset; carta.doPool = pool.map(x => x.chave);
    if (repetir) carta.repetir = true;
    return carta;
  }
  function montarCarta(p, tipo) {
    const carta = { tipo, nivel: p.nivel, texto: p.texto, chave: p.chave || p.id };
    if (p.id) carta.id = p.id;
    if (p.midia) carta.midia = p.midia;
    if (p.autor) carta.autor = p.autor;
    if (p.rodadas) carta.rodadas = p.rodadas;
    if (p.segundos) carta.segundos = p.segundos;
    if (p.especial) carta.especial = true;
    if (p.tipo === "sequencia") carta.etapas = etapasDe(p);
    return carta;
  }

  // prenda do nível pedido; se não houver prenda nesse nível, desce um nível até encontrar.
  // Romântico fica fora da ordem de subida. Com "Prendas fofas", toda prenda sai romântica,
  // guardando em nivelOriginal o nível que ela teria (para a devolução de pulos).
  const temPrendaRomantica = () => cartas.some(c => c.tipo === "prenda" && c.nivel === "romantico" && cartaPermitida(c) && noModo(c));
  function sortearPrenda(nivel, usados, n) {
    if (n && n.prendasFofas && temPrendaRomantica()) {
      const fofa = sortear("prenda", ["romantico"], usados);
      if (fofa && nivel !== "romantico") fofa.nivelOriginal = nivel;
      return fofa;
    }
    if (nivel === "romantico") {
      if (temPrendaRomantica()) return sortear("prenda", ["romantico"], usados);
      nivel = "leve";
    }
    // nível que a sala não tem (ou sem prenda): desce até o permitido mais alto; sem nada, a romântica
    for (let i = ORDEM_NIVEIS.indexOf(nivel); i >= 0; i--) {
      const x = ORDEM_NIVEIS[i];
      if (cartas.some(c => c.tipo === "prenda" && c.nivel === x && cartaPermitida(c) && noModo(c))) return sortear("prenda", [x], usados);
    }
    return temPrendaRomantica() ? sortear("prenda", ["romantico"], usados) : null;
  }

  function registrarUso(novo, carta) {
    let usados = novo.usados || [];
    if (carta.reset) { const tirar = new Set(carta.doPool); usados = usados.filter(k => !tirar.has(k)); }
    usados.push(carta.chave);
    novo.usados = usados.slice(-400);
    delete carta.reset; delete carta.doPool;
  }

  // ---------- banco ----------
  async function gravar(mudar) {
    if (!estado) return;
    const novo = structuredClone(estado);
    mudar(novo);
    // começou uma vez nova (sem carta na mesa): conta as rodadas dos efeitos e traz a prenda pendente
    const novaVez = novo.vez !== estado.vez || (estado.carta && estado.carta.novaVez && !novo.carta);
    if (novaVez && novo.vencedor == null && !novo.carta && novo.jogadores[1]) { inicioDaVez(novo); contarVezRoteiro(novo); }
    // o cronômetro pertence à carta: saiu a carta (cumpri, pular, liberar, nova carta), sai o timer
    if ((novo.carta && novo.carta.chave) !== (estado.carta && estado.carta.chave)) {
      novo.timer = null;
      // a posição e o cardápio pertencem à carta
      if (estado.carta) { novo.posicao = null; novo.cardapio = null; novo.pose = null; }
      if (novo.fixa && estado.carta) guardarNoHistorico(novo, estado);
      if (novo.roteiro && estado.carta && estado.carta.tipo !== "prenda" && estado.carta.texto) novo.roteiro.ultima = estado.carta.texto;
      // carta nova sorteada aqui: conta a visualização e, se era "jogar de novo", tira a marca
      if (novo.fixa && novo.carta && novo.carta.id && cartas.some(x => x.id === novo.carta.id)) {
        contarVista(novo.carta.id, true);
        if (novo.carta.repetir) { delete novo.carta.repetir; if (temMarca(novo.carta.id, "repetir")) setTimeout(() => marcarCarta(novo.carta.id, "repetir"), 0); }
      }
    }
    talvezMorteSubita(novo);
    if (!novo.carta) novo.musica = null;
    const venceuAgora = estado.vencedor == null && novo.vencedor != null;
    aplicar(novo, false, true);   // local: jogada feita neste aparelho
    const sala = codigo;
    const { error } = await sb.from("salas").update({ estado: novo }).eq("codigo", sala);
    if (error) erro("erroJogo", "Não consegui salvar a jogada. Confira a internet e tente de novo.");
    else {
      erro("erroJogo", "");
      // histórico: grava só o aparelho que fez a jogada da vitória (uma linha por partida)
      if (venceuAgora) registrarPartida(sala, novo);
    }
  }

  // Para jogadas que os dois podem fazer ao mesmo tempo (votos, respostas): relê a sala antes de gravar,
  // para uma não apagar a outra.
  async function gravarFresco(mudar) {
    if (!estado || !codigo) return;
    try { const e = await buscarSala(codigo); if (e) estado = normalizar(e); } catch (err) { }
    return gravar(mudar);
  }

  // Jogadas simultâneas: se os dois gravam no mesmo instante, a última gravação pode apagar a outra.
  // Cada aparelho guarda a própria jogada como pendente e, se um estado chegar sem ela, grava de novo.
  const pendentes = new Map();   // nome -> { obsoleto(e), presente(e), refazer(), t }
  function pendente(nome, obsoleto, presente, refazer) {
    const antes = pendentes.get(nome);
    if (antes) clearTimeout(antes.t);
    pendentes.set(nome, { obsoleto, presente, refazer, t: null });
  }
  function conferirPendentes(e) {
    pendentes.forEach((p, nome) => {
      if (p.obsoleto(e)) { clearTimeout(p.t); pendentes.delete(nome); return; }
      if (p.presente(e) || p.t) return;
      p.t = setTimeout(() => {
        p.t = null;
        if (estado && !p.obsoleto(estado) && !p.presente(estado)) p.refazer();
      }, 250 + Math.random() * 450);
    });
  }

  async function carregarCartas(c) {
    cartasOk = false;
    atualizarBotoes();
    // em blocos de 1.000 (o limite de uma consulta no Supabase)
    let data = [], error = null;
    for (let de = 0; ; de += 1000) {
      const r = await sb.from("cartas")
        .select("id, sala, tipo, nivel, texto, midia, autor, rodadas, segundos, etapas, modo, especial")
        .or("sala.is.null,sala.eq." + c)
        .eq("ativa", true)
        .order("id", { ascending: true })
        .range(de, de + 999);
      if (r.error || !r.data) { error = r.error || true; break; }
      data = data.concat(r.data);
      if (r.data.length < 1000) break;
    }
    if (c !== codigo) return;   // saiu da sala enquanto carregava
    if (error || !data || !data.length) {
      cartas = [];
      erro("erroJogo", "Não consegui carregar as cartas. Recarregue a página.");
    } else {
      cartas = data;
      cartasOk = true;
    }
    atualizarBotoes();
    desenharExtras();
    desenharDiario();
    if (estado && estado.fixa) desenharPergunta();
  }

  async function buscarSala(c) {
    const { data, error } = await sb.from("salas").select("estado").eq("codigo", c).maybeSingle();
    if (error) throw error;
    return data ? data.estado : null;
  }

  // ---------- entrar / criar ----------
  async function criarSala(fixa) {
    erro("erroLobby", "");
    const nome = $("nome").value.trim();
    if (!nome) return erro("erroLobby", "Digite seu nome para criar a sala.");
    const base = fixa ? normalizarNomeSala($("nomeSala").value) : "";
    if (fixa && !base) return erro("erroLobby", "Digite um nome para a sala fixa (letras ou números).");
    salvarLocal("lp-nome", nome);
    const inicial = {
      fixa: !!fixa,
      jogadores: [nome, null],
      niveis: ["leve"],
      vez: 0,
      pontos: [0, 0],
      placar: [placarVazio(0, 3), placarVazio(0, 3)],
      meta: 20,
      pulosMax: 3,
      aviso: null,
      vencedor: null,
      giro: null,
      carta: null,
      usados: []
    };
    for (let t = 0; t < 4; t++) {
      const c = fixa ? base + "-" + gerarSufixo() : gerarCodigo();
      const { error } = await sb.from("salas").insert({ codigo: c, estado: inicial });
      if (!error) { abrirSala(c, 0, inicial); assumirDono(0); return; }
      if (error.code !== "23505") return erro("erroLobby", "Não consegui criar a sala: " + error.message);
    }
    erro("erroLobby", "Não consegui gerar um código livre. Tente de novo.");
  }

  async function entrarSala(cRaw) {
    erro("erroLobby", "");
    const c = lerCodigo(cRaw);
    const nome = $("nome").value.trim();
    if (!c) return erro("erroLobby", "Use o código de 5 letras ou números, ou o nome completo da sala fixa (com o final).");
    if (!nome) return erro("erroLobby", "Digite seu nome para entrar.");
    salvarLocal("lp-nome", nome);
    let e;
    try { e = await buscarSala(c); } catch (err) { return erro("erroLobby", "Não consegui acessar a sala: " + err.message); }
    if (!e) return erro("erroLobby", "Sala não encontrada. Confira o código.");

    let idx = e.jogadores.findIndex(j => j && mesmoNome(j, nome));
    if (idx === -1) {
      if (e.jogadores[1]) return erro("erroLobby", `Essa sala já tem ${e.jogadores[0]} e ${e.jogadores[1]}. Use um desses nomes para voltar.`);
      idx = 1;
      e.jogadores[1] = nome;
      const { error } = await sb.from("salas").update({ estado: e }).eq("codigo", c);
      if (error) return erro("erroLobby", "Não consegui entrar: " + error.message);
    }
    abrirSala(c, idx, e);
  }

  function abrirSala(c, idx, e) {
    codigo = c; eu = idx; euReal = idx; ultimoGiro = null; ultimaVez = null; passeAberto = null;
    salvarLocal("lp-ultima-sala", { codigo: c });
    lembrarSala(c, e.jogadores[idx], !!e.fixa);
    $("salaCodigo").classList.toggle("fixa", !!e.fixa);
    $("dicaFixa").hidden = !e.fixa;
    ultimoVencedor = e.vencedor === undefined ? null : e.vencedor;
    carregarHistorico(c);
    invCasoAtual = null; invPartidaAtual = null; invDossie = null; invRelatorio = null; invNotas = []; invCasoParceiro = null;
    invCarregarPrateleira();
    invAplicarVisibilidade();
    jogosAplicarVisibilidade();
    history.replaceState(null, "", "?sala=" + c + (invModoTeste ? "&teste=1" : ""));
    $("lobby").hidden = true;
    $("jogo").hidden = false;
    $("salaCodigo").textContent = c;
    const convite = `Bora jogar Longe & Perto? Entra na sala ${c}: ${linkSala(c)}`;
    $("convidarWa").href = "https://wa.me/?text=" + encodeURIComponent(convite);

    if (canal) sb.removeChannel(canal);
    if (window.LPCoreBroadcast) window.LPCoreBroadcast.conectar(sb, c, idx);
    if (window.LPCoreEstado) window.LPCoreEstado.notificar("sala", { codigo: c, eu: idx });
    presentes = new Set(); presencaPronta = false;
    canal = sb.channel("sala-" + c, { config: { presence: { key: String(idx) } } })
      .on("presence", { event: "sync" }, () => sincronizarPresenca(c))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "salas", filter: `codigo=eq.${c}` },
        payload => { if (payload.new.codigo === c && codigo === c) aplicar(payload.new.estado, false); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cartas", filter: `sala=eq.${c}` },
        payload => juntarCarta(payload.new))
      // o Realtime não filtra DELETE; tirar pelo id basta (ids de outras salas não estão na lista)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "cartas" },
        payload => tirarCarta(payload.old && payload.old.id))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cofre", filter: `sala=eq.${c}` },
        payload => juntarCofre(payload.new))
      .on("postgres_changes", { event: "*", schema: "public", table: "recados", filter: `sala=eq.${c}` },
        payload => { if (c === codigo) linhaRecado(payload.eventType, payload.eventType === "DELETE" ? payload.old : payload.new); })
      .on("postgres_changes", { event: "*", schema: "public", table: "dias_ruins", filter: `sala=eq.${c}` },
        payload => { if (c === codigo) linhaDiaRuim(payload.eventType, payload.eventType === "DELETE" ? payload.old : payload.new); })
      .on("postgres_changes", { event: "*", schema: "public", table: "clausulas_sala", filter: `sala=eq.${c}` },
        payload => { if (c === codigo) linhaClausula(payload.eventType, payload.eventType === "DELETE" ? payload.old : payload.new); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cofre", filter: `sala=eq.${c}` },
        payload => juntarCofre(payload.new))
      // DELETE não é filtrável no Realtime: tira pelo id (itens de outras salas não estão na lista)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "cofre" },
        payload => tirarCofre(payload.old && payload.old.id))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "musicas", filter: `sala=eq.${c}` },
        payload => juntarMusica(payload.new))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "musicas" },
        payload => tirarMusica(payload.old && payload.old.id))
      ;
    canal = comTabelasV5(canal, c)
      .on("broadcast", { event: "mao" }, m => receberMao(m && m.payload))
      .on("broadcast", { event: "mural" }, m => receberMural(m && m.payload))
      .on("postgres_changes", { event: "*", schema: "public", table: "vistos", filter: `sala=eq.${c}` }, p => {
        const r = p.new;
        if (c !== codigo || !r || (r.jogador !== 0 && r.jogador !== 1) || r.jogador === eu) return;
        vistos[r.jogador] = r.visto_em;
        desenharPresenca();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pedidos_modelos", filter: `sala=eq.${c}` }, p => {
        if (c === codigo) linhaModelo(p.eventType, p.eventType === "DELETE" ? p.old : p.new);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "pedidos_modelos" }, p => { if (c === codigo) linhaModelo("DELETE", p.old); })
      .on("postgres_changes", { event: "*", schema: "public", table: "chamadas", filter: `sala=eq.${c}` }, p => {
        if (c === codigo) linhaChamada(p.eventType, p.eventType === "DELETE" ? p.old : p.new);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chamadas" }, p => { if (c === codigo) linhaChamada("DELETE", p.old); })
      .on("postgres_changes", { event: "*", schema: "public", table: "humores", filter: `sala=eq.${c}` }, p => {
        if (c === codigo && p.eventType !== "DELETE") linhaHumor(p.new);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "manuais", filter: `sala=eq.${c}` }, p => {
        if (c === codigo && p.eventType !== "DELETE") receberManual(p.new);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "salas_config", filter: `sala=eq.${c}` }, p => {
        if (c !== codigo || p.eventType === "DELETE" || !p.new) return;
        aplicarLinhaConfig(p.new);
        conferirDono(c);   // ex.: "Gerar novo código" em outro aparelho
        invAplicarVisibilidade();
        jogosAplicarVisibilidade();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "investigacoes", filter: `sala=eq.${c}` }, p => {
        if (c === codigo) invReceberPartida(p.eventType, p.eventType === "DELETE" ? p.old : p.new);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "investigacoes" }, p => {
        if (c === codigo) invReceberPartida("DELETE", p.old);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "investigacoes_notas", filter: `sala=eq.${c}` }, p => {
        if (c === codigo) invReceberNota(p.eventType, p.eventType === "DELETE" ? p.old : p.new);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "investigacoes_notas" }, p => {
        if (c === codigo) invReceberNota("DELETE", p.old);
      })
      .subscribe(status => {
        if (status === "SUBSCRIBED" && canal) {
          canal.track({ jogador: idx, online_em: new Date().toISOString() }).catch(() => { }); marcarVisto(true);
          if (conexaoCaiu) { conexaoCaiu = false; $("conexao").hidden = true; if ($("erroJogo").textContent === MSG_CAIU) erro("erroJogo", ""); }
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          conexaoCaiu = true;
          $("conexao").hidden = false;   // aviso no topo da sala, no lugar de um erro vermelho
          reconectarSeCaiu(8000);
        }
      });

    // sala fixa: Casa do casal (cofre e desafio do dia moram lá); sala comum: cofre no jogo
    const fixa = !!e.fixa;
    if (fixa) $("lugarCofre").appendChild($("cofre")); else $("musicas").before($("cofre"));
    $("cofre").open = fixa;
    // v7: na sala fixa, o reencontro mora no Início e o histórico de partidas na aba Histórico
    if (fixa) { $("lugarReencontro").appendChild($("reencontro")); $("lugarHistorico").appendChild($("historico")); }
    else { $("cofre").before($("historico")); $("historico").before($("reencontro")); }   // sala comum: o reencontro fica abaixo do jogo; no topo, o contador de uma linha
    $("historico").open = fixa;
    $("casaConvite").hidden = fixa;
    $("casaGrade").hidden = !fixa;
    aplicar(e, true);
    mostrarVista(fixa ? "casa" : "jogo");
    carregarCartas(c);
    carregarCofre(c);
    carregarVales(c);
    campanhas = []; roteirosCampanha = {}; carregarCampanhas(c);
    enredos = []; carregarEnredos(c);
    recados = []; marcandoLido = new Set(); carregarRecados(c);
    diasRuins = []; if (fixa) carregarDiasRuins(c); else desenharDiaRuim();
    clausulasCat = []; clausulasSala = []; carregarClausulas(c);
    cardapioEnviaram = []; cardapioMatch = null; cardapioPingVisto = null;
    setTimeout(() => { if (c === codigo) statusCardapio(); }, 800);
    carregarMusicas(c);
    Object.keys(TABELAS_V5).forEach(t => { dados[t] = []; });
    marcas = new Map(); vistas = new Map(); partidasSala = [];
    posicoes = []; marcasPos = []; carregarPosicoes(c);
    vistos = [null, null]; ultimoVistoGravado = 0; carregarVistos(c);
    nossas = []; if (fixa) carregarNossas(c);
    manuais = [{}, {}]; avatarFotos = [null, null]; avatarIlustracoes = [null, null]; avatarModoAba = null; clearTimeout(timerManual); timerManual = null; $("manualForm").textContent = ""; statusManual("");
    if (fixa) carregarManuais(c);
    modelos = []; dengoSel = []; dengoRespondendo = null; $("dengoMeu").hidden = true;
    if (fixa) carregarModelos(c);
    humores = []; faixaHumorFechada = false; $("humorNota").value = ""; $("humorNotaBox").hidden = true; $("humorSalvo").textContent = "";
    if (fixa) carregarHumores(c);
    filtroHist = "tudo"; diasHist = 30;
    tracos = []; pilhaMural = []; muralJuntos = false; muralOutroNoJuntos = false; remotos.clear(); esconderConvite(); $("muralLegenda").value = ""; filtroMural = "todos";
    poses = []; carregarPoses(c);
    roteiros = []; carregarRoteiros(c);
    chamadas = []; resumoCh = null; clearInterval(timerSinalPres); timerSinalPres = null; carregarChamadas(c);
    dadoItens = []; ultimoDado = null; carregarDado(c);
    if (fixa) { carregarV5(c); carregarBaralho(c); }
    config = mesclarConfig({}); temDono = false; donoIndice = null; souDono = false; configPronta = false;
    carregarConfig(c);
  }

  // ---------- reencontro e cofre ----------
  // "hoje" no fuso do casal, como AAAA-MM-DD
  const hojeISO = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(d);
  const diasAte = iso => {
    const [a, m, d] = iso.slice(0, 10).split("-").map(Number), [ha, hm, hd] = hojeISO().split("-").map(Number);
    return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86400000);
  };
  const dataBR = iso => iso.slice(0, 10).split("-").reverse().join("/");
  let editandoData = false;

  // ---------- contador ao vivo ----------
  // `reencontro` é 'AAAA-MM-DD' (salas antigas: meia-noite) ou 'AAAA-MM-DDTHH:MM', sempre no fuso fixo −03:00
  const RE_REENCONTRO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
  const alvoReencontro = r => new Date((r.length === 10 ? r + "T00:00" : r) + ":00-03:00").getTime();
  const JUNTOS_ATE = 14 * 86400000;        // "Vocês estão juntos há…" até 14 dias depois; depois, pede a próxima data
  const AGORA_MS = 60000;                   // "É agora" no primeiro minuto
  let timerContador = null, faltavaAntes = null;
  const dois = n => String(n).padStart(2, "0");
  function partes(ms) {
    const s = Math.floor(Math.max(0, ms) / 1000);
    return { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
  }
  // "8d 14h 32m" (compacto) ou "8 dias, 14 h 32 min 07 s"
  function textoFalta(ms, compacto) {
    const p = partes(ms);
    if (compacto) return (p.d ? `${p.d}d ` : "") + `${p.h}h ${dois(p.m)}m` + (p.d ? "" : ` ${dois(p.s)}s`);
    return (p.d ? `${p.d} ${p.d === 1 ? "dia" : "dias"}, ` : "") + `${p.h} h ${dois(p.m)} min ${dois(p.s)} s`;
  }
  function textoJuntos(ms) {
    const p = partes(ms);
    return p.d ? `${p.d} ${p.d === 1 ? "dia" : "dias"} e ${p.h} h` : p.h ? `${p.h} h ${p.m} min` : `${p.m} min`;
  }
  function quandoReencontro(r) {
    const d = new Date(alvoReencontro(r));
    const f = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Bahia", weekday: "short", day: "numeric", month: "short" }).format(d).replace(/\./g, "");
    return `Encontro em ${f}` + (r.length > 10 ? `, às ${r.slice(11, 16)}` : "");
  }
  // estado do reencontro agora: sem data, contando, é agora, juntos ou passou
  function situacaoReencontro(e) {
    const r = e && e.reencontro;
    if (!r) return { fase: "sem" };
    const falta = alvoReencontro(r) - Date.now();
    if (falta > 0) return { fase: "contando", falta, r };
    if (-falta < AGORA_MS) return { fase: "agora", falta, r };
    if (-falta < JUNTOS_ATE) return { fase: "juntos", falta, r };
    return { fase: "passou", falta, r };
  }
  function tickContador() {
    const e = estado;
    if (!e) return;
    const st = situacaoReencontro(e), contando = st.fase === "contando";
    // cruzou o zero com o app aberto: festa nos dois
    if (faltavaAntes !== null && faltavaAntes > 0 && st.falta !== undefined && st.falta <= 0) festaReencontro();
    faltavaAntes = st.falta === undefined ? null : st.falta;
    $("contador").hidden = !contando;
    if (contando) {
      const p = partes(st.falta);
      $("ctCaixaDias").hidden = p.d === 0;
      $("ctDias").textContent = p.d; $("ctHoras").textContent = dois(p.h); $("ctMin").textContent = dois(p.m); $("ctSeg").textContent = dois(p.s);
      $("contador").classList.toggle("urgente", st.falta < 3600000);
      $("contador").setAttribute("aria-label", `Faltam ${textoFalta(st.falta)}`);
    }
    $("contadorQuando").hidden = !contando;
    if (contando) $("contadorQuando").textContent = quandoReencontro(st.r);
    $("contadorDica").hidden = !(contando && st.r.length === 10);
    const txt = st.fase === "sem" ? "Quando é o reencontro?"
      : contando ? "Contagem para o reencontro"
        : st.fase === "agora" ? "É agora"
          : st.fase === "juntos" ? `Vocês estão juntos há ${textoJuntos(-st.falta)}`
            : `O reencontro foi em ${dataBR(st.r)}. Marcar uma nova data?`;
    if ($("reencontroTxt").textContent !== txt) $("reencontroTxt").textContent = txt;
    // chegou a hora: oferece o modo Juntos (se a sala tiver e ele ainda não estiver ligado)
    $("contadorJuntos").hidden = !((st.fase === "agora" || st.fase === "juntos") && !juntos(e) && podeTrocarModo() && e.jogadores[1]);
    // mapa da saudade (v6), boa noite (v6) e cabeçalho do jogo
    const curto = contando ? `Faltam ${textoFalta(st.falta)} para o reencontro` : st.fase === "agora" ? "É agora" : st.fase === "juntos" ? `Juntos há ${textoJuntos(-st.falta)}` : "";
    if ($("mapaReencontro")) $("mapaReencontro").textContent = curto;
    if ($("noiteReencontro")) $("noiteReencontro").textContent = curto;
    const mini = $("contadorMini");
    mini.hidden = !(contando && vista === "jogo");
    if (!mini.hidden) mini.textContent = textoFalta(st.falta, true);
  }
  function festaReencontro() {
    vibrar([200, 100, 200, 100, 400]);
    const f = $("contadorFesta");
    f.textContent = "";
    for (let i = 0; i < 18; i++) {
      const c = el("span", "marca-chuva"); c.appendChild(icone("marca", 24));
      c.style.left = (5 + Math.random() * 90) + "%";
      c.style.animationDelay = (Math.random() * 0.6) + "s";
      f.appendChild(c);
    }
    f.hidden = false;
    setTimeout(() => { f.hidden = true; f.textContent = ""; }, 3000);
  }
  // um único intervalo de 1 s; parado com a aba oculta, recalculado ao voltar
  function ligarContador() {
    clearInterval(timerContador); timerContador = null;
    if (document.hidden) return;
    tickContador();
    timerContador = setInterval(tickContador, 1000);
  }

  function desenharReencontro(e) {
    const st = situacaoReencontro(e);
    const mostrarForm = st.fase === "sem" || st.fase === "passou" || st.fase === "juntos" || editandoData;
    $("reencontroForm").hidden = !mostrarForm;
    $("reencontroMudar").hidden = mostrarForm;
    $("reencontroSalvar").textContent = st.fase === "juntos" ? "Marcar o próximo" : "Salvar";
    const editando = [$("reencontroData"), $("reencontroHora")].includes(document.activeElement);
    if (mostrarForm && !editando) {
      const vale = st.fase === "contando" || st.fase === "agora";
      $("reencontroData").value = vale ? st.r.slice(0, 10) : "";
      $("reencontroHora").value = vale && st.r.length > 10 ? st.r.slice(11, 16) : "";
    }
    tickContador();
    agendarWidgetNativo();
  }

  let _widgetTimer = null;
  function agendarWidgetNativo() {
    if (_widgetTimer) clearTimeout(_widgetTimer);
    _widgetTimer = setTimeout(() => {
      _widgetTimer = null;
      if (!estado) return;
      const o = 1 - eu;
      const nOutro = nomeDe(o);
      const st = situacaoReencontro(estado);
      let txtReencontro = "Marquem o próximo reencontro";
      if (st.fase === "juntos") {
        txtReencontro = "Juntos de novo";
      } else if (st.fase === "agora") {
        txtReencontro = "É hoje o reencontro";
      } else if (st.fase === "contando" && st.r) {
        const diff = Math.max(0, alvoReencontro(st.r) - Date.now());
        const dias = Math.ceil(diff / 86400000);
        txtReencontro = dias <= 1 ? "Falta menos de 1 dia" : `Faltam ${dias} dias`;
      }
      let txtCarinho = "";
      const recadoRecente = Array.isArray(recados) ? recados.find(x => x.de === o) : null;
      const hOutro = typeof humorDe === "function" ? humorDe(o) : null;
      if (hOutro && HUMOR_ROTULOS[hOutro.valor]) {
        txtCarinho = `${nOutro}: ${HUMOR_ROTULOS[hOutro.valor]}${hOutro.nota ? ` · ${hOutro.nota}` : ""}`;
      } else if (recadoRecente && recadoRecente.texto) {
        txtCarinho = `${nOutro}: ${recadoRecente.texto}`;
      } else {
        txtCarinho = nOutro ? `Sala com ${nOutro}` : "Abra o app para sincronizar";
      }
      window.dispatchEvent(new CustomEvent("lp:widget-dados", {
        detail: {
          titulo: "Longe & Perto",
          reencontro: txtReencontro,
          carinho: txtCarinho
        }
      }));
      if (codigo && (eu === 0 || eu === 1)) {
        window.dispatchEvent(new CustomEvent("lp:sessao-ativa", { detail: { sala: codigo, jogador: eu } }));
      }
    }, 180);
  }

  let _ultimoTokenPush = null;
  let _ultimoRegPushChave = "";
  async function registrarTokenPushAtivo(token, plataforma) {
    if (token) _ultimoTokenPush = String(token);
    if (!_ultimoTokenPush || !codigo || (eu !== 0 && eu !== 1)) return;
    const chave = `${codigo}:${eu}:${_ultimoTokenPush}`;
    if (chave === _ultimoRegPushChave) return;
    _ultimoRegPushChave = chave;
    try {
      await sb.rpc("registrar_dispositivo", {
        p_sala: codigo,
        p_jogador: eu,
        p_token: _ultimoTokenPush,
        p_plataforma: plataforma || "android"
      });
    } catch {
      _ultimoRegPushChave = "";
    }
  }
  window.addEventListener("lp:push-token", ev => {
    const d = ev && ev.detail;
    if (d && d.token) registrarTokenPushAtivo(d.token, d.plataforma);
  });

  function dispararPush(tipo, titulo, corpo) {
    if (!codigo || (eu !== 0 && eu !== 1) || !sb || !sb.functions) return;
    sb.functions.invoke("enviar-push", {
      body: {
        sala: codigo,
        de: eu,
        tipo,
        titulo: String(titulo || "Longe & Perto").slice(0, 80),
        corpo: String(corpo || "").slice(0, 180)
      }
    }).catch(() => {});
  }

  function salvarReencontro() {
    const d = $("reencontroData").value, h = $("reencontroHora").value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const v = /^\d{2}:\d{2}$/.test(h) ? `${d}T${h}` : d;   // sem hora: meia-noite
    editandoData = false;
    faltavaAntes = null;
    gravar(n => { n.reencontro = v; });
  }

  async function carregarCofre(c) {
    const { data, error } = await sb.from("cofre")
      .select("*")
      .eq("sala", c)
      .order("criada_em", { ascending: true });
    if (c !== codigo) return;
    cofre = error || !data ? [] : data;
    desenharCofre();
  }

  function juntarCofre(x) {
    setTimeout(() => estado && desenharCumprir(estado), 0);
    if (!x || !x.id || x.sala !== codigo) return;
    const i = cofre.findIndex(y => y.id === x.id);
    if (i < 0 && x.tipo === "vale" && x.credor !== null && x.credor !== undefined && Date.now() - new Date(x.criada_em).getTime() < 120000) avisarVale(x);
    if (i >= 0) cofre[i] = Object.assign(cofre[i], x); else cofre.push(x);
    cofre.sort((a, b) => (a.criada_em > b.criada_em ? 1 : -1));
    desenharCofre();
  }

  function tirarCofre(id) {
    if (!id || !cofre.some(x => x.id === id)) return;
    cofre = cofre.filter(x => x.id !== id);
    desenharCofre();
  }

  function desenharCofre() {
    const filtro = (document.querySelector('input[name="filtroCofre"]:checked') || {}).value || "todos";
    if (estado) desenharCasa(estado);
    const pend = cofre.filter(x => !x.feito).length;
    $("cofreQtd").textContent = cofre.length ? `(${pend} ${pend === 1 ? "pendente" : "pendentes"} de ${cofre.length})` : "";
    $("cofreDica").hidden = !estado || !!estado.fixa;
    const itens = cofre.filter(x => filtro === "todos" || (filtro === "feitos") === !!x.feito);
    $("cofreVazio").hidden = cofre.length > 0;
    const ul = $("listaCofre");
    ul.textContent = "";
    itens.forEach(x => {
      const li = document.createElement("li");
      if (x.feito) li.className = "feito";
      const info = document.createElement("div");
      info.className = "info";
      const t = document.createElement("span");
      t.className = "t";
      t.textContent = x.carta;
      info.appendChild(t);
      if (x.nota) {
        const nota = document.createElement("span");
        nota.className = "nota";
        nota.textContent = "↳ " + x.nota;
        info.appendChild(nota);
      }
      const autor = document.createElement("span");
      autor.className = "autor";
      autor.textContent = `por ${x.autor} · ${new Date(x.criada_em).toLocaleDateString("pt-BR")}`;
      info.appendChild(autor);
      const acoes = document.createElement("div");
      acoes.className = "acoes";
      const lab = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!x.feito;
      cb.addEventListener("change", () => marcarCofre(x, cb.checked));
      lab.append(cb, document.createTextNode(" Feito"));
      const apagar = document.createElement("button");
      apagar.type = "button";
      apagar.textContent = "Apagar";
      apagar.addEventListener("click", () => apagarCofre(x));
      acoes.append(lab, apagar);
      li.append(info, acoes);
      ul.appendChild(li);
    });
  }

  function abrirGuardar(txt) {
    const t = typeof txt === "string" ? txt : estado && estado.carta && estado.carta.texto;
    if (!t) return;
    $("cofreCarta").textContent = t;
    $("cofreNota").value = "";
    erro("erroCofre", "");
    $("dlgCofre").showModal();
  }

  async function salvarCofre(ev) {
    ev.preventDefault();
    const carta = ($("cofreCarta").textContent || "").trim().slice(0, 280);
    if (!codigo || carta.length < 3) return;
    const nota = $("cofreNota").value.trim().slice(0, 500) || null;
    $("salvarCofre").disabled = true;
    const { data, error } = await sb.from("cofre")
      .insert({ sala: codigo, carta, nota, autor: (estado.jogadores[eu] || "").trim().slice(0, 20) })
      .select("*").single();
    $("salvarCofre").disabled = false;
    if (error) {
      return erro("erroCofre", /limite/.test(error.message || "")
        ? "O cofre desta sala chegou a 300 itens. Apague algum para guardar outro."
        : "Não consegui guardar. Confira a internet e tente de novo.");
    }
    juntarCofre(data);
    $("dlgCofre").close();
  }

  async function marcarCofre(x, feito) {
    const mud = { feito };
    if ("quitado_em" in x) mud.quitado_em = feito ? new Date().toISOString() : null;   // 029: data da quitação
    const { error } = await sb.from("cofre").update(mud).eq("id", x.id);
    if (error) { erro("erroJogo", "Não consegui marcar. Confira a internet e tente de novo."); return desenharCofre(); }
    juntarCofre({ ...x, ...mud });
    if (feito) depoisDeAcao();
  }

  async function apagarCofre(x) {
    if (!await perguntar(`Apagar do cofre?\n\n"${x.carta}"`)) return;
    const { error } = await sb.from("cofre").delete().eq("id", x.id);
    if (error) return erro("erroJogo", "Não consegui apagar. Confira a internet e tente de novo.");
    tirarCofre(x.id);
  }

  // ---------- desafio do dia (só em sala fixa) ----------
  // Sorteio determinístico: mesma sala + mesmo dia + mesmo jogador = mesmo desafio nos dois aparelhos, sem gravar nada.
  function fnv1a(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }

  function desafioDoDia(dia, jogador) {
    // só as cartas padrão, em ordem fixa, para os dois aparelhos terem exatamente a mesma lista
    const nivel = limitarNivel("desafioDoDia", estado.nivelDiario);
    const pool = cartas.filter(c => !c.sala && c.tipo === "desafio" && c.nivel === nivel && cartaPermitida(c) && foraDoJuntos(c))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!pool.length) return null;
    return pool[fnv1a(`${codigo}|${dia}|${jogador}`) % pool.length];
  }

  const diaAnterior = iso => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d - 1)).toISOString().slice(0, 10); };
  const cumpriuNoDia = (dia, jogador) => !!(estado.diario[dia] && estado.diario[dia][jogador]);

  // dias seguidos até hoje (ou até ontem, se hoje ainda não cumpriu)
  function sequencia(jogador) {
    let dia = hojeISO();
    if (!cumpriuNoDia(dia, jogador)) dia = diaAnterior(dia);
    let n = 0;
    while (cumpriuNoDia(dia, jogador) && n < 60) { n++; dia = diaAnterior(dia); }
    return n;
  }

  const textoSeq = n => n ? `${n} ${n === 1 ? "dia seguido" : "dias seguidos"}` : "Ainda sem sequência";

  function desenharDiario() {
    const box = $("diario");
    const cardDia = document.querySelector('.casa-card[data-abre="vDiario"]');
    if (cardDia) cardDia.hidden = !permitido("desafioDoDia");
    if (!estado || !estado.fixa || !permitido("desafioDoDia")) { box.hidden = true; return; }
    box.hidden = false;
    const hoje = hojeISO();
    const nomes = estado.jogadores;
    $("nivelDiario").value = estado.nivelDiario;
    limitarSelectNiveis($("nivelDiario"), v => permitido("desafioDoDia", v));
    $("nivelDiario").closest("label").hidden = !souDono;   // configuração: só o dono vê
    const meu = cartasOk ? desafioDoDia(hoje, eu) : null;
    $("diarioMeuTitulo").textContent = `Desafio do dia de ${nomes[eu]}`;
    $("diarioMeuTexto").textContent = !cartasOk ? "Carregando…" : meu ? meu.texto : "Sem desafios neste nível.";
    $("diarioMeuSeq").textContent = textoSeq(sequencia(eu));
    const feito = cumpriuNoDia(hoje, eu);
    $("diarioCumpri").textContent = feito ? "Cumprido hoje" : "Cumpri hoje";
    $("diarioCumpri").disabled = feito || !meu;
    $("diarioWa").href = "https://wa.me/?text=" + encodeURIComponent(meu ? `Meu desafio do dia: ${meu.texto}` : "");
    const outro = 1 - eu;
    $("diarioOutro").hidden = !nomes[outro];
    if (nomes[outro]) {
      const dele = cartasOk ? desafioDoDia(hoje, outro) : null;
      $("diarioOutroTitulo").textContent = `Desafio do dia de ${nomes[outro]}` + (cumpriuNoDia(hoje, outro) ? " · cumprido" : "");
      $("diarioOutroTexto").textContent = !cartasOk ? "Carregando…" : dele ? dele.texto : "Sem desafios neste nível.";
      $("diarioOutroSeq").textContent = textoSeq(sequencia(outro));
    }
  }

  function cumpriHoje() {
    if (!estado || !estado.fixa) return;
    const hoje = hojeISO();
    gravar(n => {
      n.diario[hoje] = Object.assign({}, n.diario[hoje], { [eu]: true });
      // guarda só os últimos 60 dias
      Object.keys(n.diario).sort().slice(0, -60).forEach(d => { delete n.diario[d]; });
    }).then(depoisDeAcao);
  }

  // ---------- trilha da rodada (Spotify, só links e player embutido) ----------
  const RE_SPOTIFY = /^https:\/\/open\.spotify\.com\/(intl-[a-z-]+\/)?track\/([A-Za-z0-9]+)/;
  const idFaixa = url => { const m = RE_SPOTIFY.exec((url || "").trim()); return m ? m[2] : null; };
  let tocandoUrl = null;   // player carregado neste aparelho (nunca automático)

  // o Supabase devolve no máximo 1.000 linhas por consulta: busca em páginas
  async function carregarMusicas(c) {
    const PAGINA = 1000;
    let todas = [];
    for (let de = 0; ; de += PAGINA) {
      const { data, error } = await sb.from("musicas")
        .select("id, sala, nivel, titulo, artista, url, autor, playlist")
        .or("sala.is.null,sala.eq." + c)
        .eq("ativa", true)
        .order("id", { ascending: true })
        .range(de, de + PAGINA - 1);
      if (c !== codigo) return;
      if (error || !data) break;
      todas = todas.concat(data);
      if (data.length < PAGINA) break;
    }
    musicas = todas;
    desenharMusicas();
  }

  // música do nível da carta; sem música nesse nível, desce até achar; sem nenhuma, null
  function sortearMusica(nivel, evitarUrl) {
    if (!permitido("trilha")) return null;
    if (ordCfg(nivel) > ordCfg(efetivo("trilha"))) nivel = efetivo("trilha");   // romântico usa o leve
    // "Trilha: só as nossas" (com pelo menos 5): ignora o nível
    const niveisPool = soNossasAtivo() ? [null] : null;
    for (let i = Math.max(0, ORDEM_NIVEIS.indexOf(nivel)); i >= 0; i--) {
      let pool = niveisPool ? musicas.filter(m => ehNossa(m.id)) : musicas.filter(m => m.nivel === ORDEM_NIVEIS[i]);
      if (pool.length > 1 && evitarUrl) pool = pool.filter(m => m.url !== evitarUrl);
      if (pool.length) {
        const m = pool[Math.floor(Math.random() * pool.length)];
        return m.playlist ? { id: m.id, titulo: m.titulo, artista: m.artista, url: m.url, playlist: m.playlist } : { id: m.id, titulo: m.titulo, artista: m.artista, url: m.url };
      }
      if (niveisPool) break;
    }
    return null;
  }


  function desenharTrilha(e) {
    const m = e.musica, c = e.carta;
    const box = $("trilha");
    const visivel = !!(m && c && !$("card").hidden && permitido("trilha"));
    box.hidden = !visivel;
    if (!visivel) return;
    $("trilhaTitulo").textContent = /m[úu]sica que eu escolher/i.test(c.texto || "") ? "Sugestão para este desafio" : (m && m.playlist ? `Trilha (${rotuloPlaylist(m.playlist)})` : "Trilha da rodada");
    $("trilhaNome").textContent = m.titulo;
    $("trilhaArtista").textContent = m.artista;
    $("trilhaAbrir").href = m.url;
    $("trilhaOutra").disabled = musicas.length < 2;
    if (tocandoUrl !== m.url) { $("trilhaPlayer").textContent = ""; $("trilhaPlayer").hidden = true; $("trilhaTocar").hidden = false; tocandoUrl = null; }
    desenharNossas();
  }

  function tocarAqui() {
    const m = estado && estado.musica;
    const id = m && idFaixa(m.url);
    if (!id) return;
    const f = document.createElement("iframe");
    f.src = "https://open.spotify.com/embed/track/" + encodeURIComponent(id);
    f.width = "100%";
    f.height = "80";
    f.loading = "lazy";
    f.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    f.title = "Player do Spotify";
    $("trilhaPlayer").textContent = "";
    $("trilhaPlayer").appendChild(f);
    $("trilhaPlayer").hidden = false;
    $("trilhaTocar").hidden = true;
    tocandoUrl = m.url;
  }

  function outraMusica() {
    if (!estado || !estado.carta) return;
    gravar(n => { n.musica = sortearMusica(n.carta.nivel, n.musica && n.musica.url) || n.musica; });
  }

  function juntarMusica(m) {
    if (!m || !m.id || m.sala !== codigo || m.ativa === false || musicas.some(x => x.id === m.id)) return;
    musicas.push({ id: m.id, sala: m.sala, nivel: m.nivel, titulo: m.titulo, artista: m.artista, url: m.url, autor: m.autor, playlist: m.playlist || null });
    desenharMusicas();
  }

  function tirarMusica(id) {
    if (!id || !musicas.some(x => x.id === id)) return;
    musicas = musicas.filter(x => x.id !== id);
    desenharMusicas();
  }

  function desenharMusicas() {
    if (estado) desenharTrilha(estado);   // "Outra música" depende de quantas músicas existem
    const nossas = musicas.filter(m => m.sala);
    $("musicasQtd").textContent = nossas.length ? `(${nossas.length})` : "";
    $("musicasVazio").hidden = nossas.length > 0;
    const ul = $("listaMusicas");
    ul.textContent = "";
    nossas.slice().reverse().forEach(m => {
      const li = document.createElement("li");
      const info = document.createElement("div");
      info.className = "info";
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = LEVEL_NAMES[m.nivel] || m.nivel;
      const t = document.createElement("span");
      t.textContent = `${m.titulo} — ${m.artista}`;
      const autor = document.createElement("span");
      autor.className = "autor";
      autor.textContent = "por " + m.autor;
      info.append(tag, t, autor);
      const apagar = document.createElement("button");
      apagar.type = "button";
      apagar.textContent = "Apagar";
      apagar.addEventListener("click", () => apagarMusica(m));
      li.append(info, apagar);
      ul.appendChild(li);
    });
  }

  function abrirMusica() {
    if (!estado) return;
    $("formMusica").reset();
    erro("erroMusica", "");
    $("dlgMusica").showModal();
    $("linkMusica").focus();
  }

  async function salvarMusica(ev) {
    ev.preventDefault();
    if (!estado || !codigo) return;
    const id = idFaixa($("linkMusica").value);
    if (!id) return erro("erroMusica", "Cole o link de uma música do Spotify (open.spotify.com/track/…).");
    const titulo = $("tituloMusica").value.trim().slice(0, 200);
    const artista = $("artistaMusica").value.trim().slice(0, 200);
    if (!titulo || !artista) return erro("erroMusica", "Preencha o título e o artista.");
    $("salvarMusica").disabled = true;
    const { data, error } = await sb.from("musicas")
      .insert({ sala: codigo, nivel: $("nivelMusica").value, titulo, artista, url: "https://open.spotify.com/track/" + id, autor: (estado.jogadores[eu] || "").trim().slice(0, 20) })
      .select("id, sala, nivel, titulo, artista, url, autor").single();
    $("salvarMusica").disabled = false;
    if (error) {
      return erro("erroMusica", /limite/.test(error.message || "")
        ? "A sala chegou a 300 músicas. Apague alguma para adicionar outra."
        : "Não consegui salvar a música. Confira o link e a internet.");
    }
    juntarMusica(data);
    $("dlgMusica").close();
  }

  async function apagarMusica(m) {
    if (!await perguntar(`Apagar esta música?\n\n${m.titulo} — ${m.artista}`)) return;
    const { error } = await sb.from("musicas").delete().eq("id", m.id);
    if (error) return erro("erroJogo", "Não consegui apagar a música. Confira a internet e tente de novo.");
    tirarMusica(m.id);
  }

  // ---------- Casa do casal e presença ----------
  const VISTAS_CASA = ["vDiario", "vCofre", "vEnvelopes", "vSemana", "vCapsulas", "vAlbum", "vConquistas", "vBaralho", "vMapa", "vHistoria", "vPote", "vAbra", "vDiarioCasal", "vPlaylist", "vHistorico", "vPerfil", "vMural", "vChamadas", "vCardapio", "vRecados", "vInvestigacao", "vJogos"];
  const ABAS = { casa: "abaCasa", jogo: "abaJogo", vJogos: "abaJogo", vHistorico: "abaHistorico", vPerfil: "abaPerfil" };

  function mostrarVista(nome) {
    if (nome === "vJogos" && !permitido("jogos")) nome = "jogo";
    if (!(estado && estado.fixa) && nome !== "vInvestigacao" && nome !== "vJogos") nome = "jogo";   // sala comum: só o jogo (e Investigação/Jogos)
    const mudou = vista !== nome;
    const executarTroca = () => {
      vista = nome;
      if (estado) conferirCelular(estado);
      if (estado) setTimeout(() => estado && desenharModosHoje(estado), 0);
      const naCasa = nome !== "jogo";
      $("telaCasa").hidden = !naCasa;
      $("telaJogo").hidden = naCasa;
      document.body.classList.toggle("vista-casa", naCasa);
      $("casaGrade").hidden = !(estado && estado.fixa) || nome !== "casa";
      VISTAS_CASA.forEach(v => { if ($(v)) $(v).hidden = v !== nome; });
      const aba = ABAS[nome] || "abaCasa";   // as vistas do "Mais" moram no Início
      [...new Set(Object.values(ABAS))].forEach(id => $(id).setAttribute("aria-current", id === aba ? "page" : "false"));
      desenharNav();
    };
    if (mudou && window.LPSensorial && typeof window.LPSensorial.transicao === "function") {
      window.LPSensorial.transicao(executarTroca);
    } else {
      executarTroca();
    }
    if (estado) desenharCasa(estado);
    if (nome === "vSemana") desenharSemana();
    if (nome === "vAlbum") desenharAlbum();
    if (nome === "vBaralho") desenharBaralho();
    if (nome === "vConquistas") desenharConquistas();
    if (nome === "vMapa") desenharMapa();
    if (nome === "vHistoria") desenharHistoria();
    if (nome === "vPote") { desenharPote(); $("motivoPapel").hidden = true; }
    if (nome === "vAbra") desenharAbra();
    if (nome === "vPlaylist") desenharNossas();
    if (nome === "vDiarioCasal") { paginasDiario = 1; desenharDiarioCasal(); }
    if (nome === "vPerfil") desenharPerfil(!editandoManual());
    if (nome === "vChamadas") { paginasChamadas = 1; fraseCh++; desenharViagem(); desenharChamadas(); pedirResumoChamadas(); }
    if (nome === "vHistorico") { diasHist = 30; desenharHistorico(); }
    if (vista !== "vMural" && muralJuntos) sairJuntos();
    if (nome === "vMural") entrarMural();
    if (nome === "vCardapio") abrirCardapio();
    if (nome === "vRecados") desenharRecados();
    if (nome === "vInvestigacao") invAbrirTela();
    if (window.JogosHub && window.JogosHub.partidaAtual) window.JogosHub.sairPartida(true);
    if (nome === "vJogos") jogosAbrirTela();
    if (nome === "vHistorico") desenharHistCompanhia();
    if (nome === "casa") { setTimeout(desenharRecados, 0); invAtualizarResumoInicio(); }
    invAplicarVisibilidade();
    jogosAplicarVisibilidade();
    tickContador();
    window.scrollTo(0, 0);
  }

  // cartões da Casa: um resumo de cada canto
  function desenharCasa(e) {
    if (!e.fixa) return;
    const hoje = hojeISO();
    $("cardDiarioSub").textContent = cumpriuNoDia(hoje, eu) ? "Cumprido hoje" : "Seu desafio de hoje";
    const pend = cofre.filter(x => !x.feito).length;
    $("cardCofreSub").textContent = cofre.length ? `${pend} ${pend === 1 ? "pendente" : "pendentes"}` : "Guardem cartas para o reencontro";
    desenharCabecalho(e);
    desenharCumprir(e);
    desenharDengo();
    desenharHumor();
    desenharMuralInicio();
    desenharCasaExtras(e);
  }

  // ---------- v7: navegação embaixo e cabeçalho do Início ----------
  let navRecolhida = false;
  function desenharNav() {
    const fixa = !!(estado && estado.fixa);
    ["abaCasa", "abaHistorico", "abaPerfil"].forEach(id => { $(id).hidden = !fixa; });
    const comCarta = vista === "jogo" && !!(estado && estado.carta);
    if (!comCarta) navRecolhida = false;   // sem carta na mesa, a barra volta sozinha
    $("navRecolher").hidden = !comCarta;
    $("navBaixo").classList.toggle("recolhida", navRecolhida);
    $("navMostrar").hidden = !navRecolhida;
  }
  function recolherNav(v) { navRecolhida = v; desenharNav(); }

  // ---------- v7: Manual de mim (um por pessoa, tabela manuais) ----------
  let manuais = [{}, {}];            // campos de cada jogador
  let avatarFotos = [null, null];    // foto do avatar (data URL) de cada jogador
  let avatarIlustracoes = [null, null]; // id de ilustração SVG (window.LPAvatares) de cada jogador
  let avatarModoAba = null;          // "inicial" | "ilustrado" | "foto"
  let timerManual = null, salvandoManual = 0;
  const validarFotoAvatar = v => (typeof v === "string" && /^data:image\/(webp|jpeg|png);base64,/i.test(v) && v.length <= 60000) ? v : null;
  const validarIlustracaoAvatar = v => (typeof v === "string" && window.LPAvatares && window.LPAvatares.obter(v)) ? v : null;
  const LINGUAGENS = { palavras: "Palavras de afirmação", tempo: "Tempo de qualidade", presentes: "Presentes", servico: "Atos de serviço", toque: "Toque físico" };
  const TAMANHOS = [["camiseta", "Camiseta"], ["calca", "Calça"], ["calcado", "Calçado"], ["anel", "Anel"]];
  // [campo, rótulo, limite, tipo, dica]
  const CAMPOS_MANUAL = [
    ["acalma", "O que me acalma", 300, "area"],
    ["naoFazer", "O que não fazer quando estou mal", 300, "area"],
    ["naoPerguntar", "O que não me perguntar quando estou mal", 300, "area"],
    ["linguagemAmor", "Minha linguagem do amor", 0, "sel"],
    ["comidaConforto", "Comida de conforto", 120],
    ["doce", "Doce favorito", 80],
    ["delivery", "Pedido de delivery favorito", 200, "area", "Restaurante e o que pedir"],
    ["musicaConforto", "Música que me acalma", 200, "txt", "Nome ou link do Spotify"],
    ["bebida", "Bebida favorita", 80],
    ["tamanhos", "Tamanhos", 20, "tam"],
    ["flores", "Flor favorita", 60],
    ["datas", "Datas importantes para mim", 300, "area"],
    ["apelidos", "Apelidos de que gosto", 120],
    ["sonhos", "Coisas que quero fazer um dia", 300, "area"]
  ];
  const textoManual = (i, campo) => { const v = (manuais[i] || {})[campo]; return typeof v === "string" ? v.trim() : ""; };
  // só o que é texto curto e conhecido vai para o banco (e volta de lá)
  function limparManual(x) {
    const out = {};
    if (!x || typeof x !== "object") return out;
    if (EMOJIS_AVATAR.includes(x.avatar)) out.avatar = x.avatar;
    if (PALETA_AVATAR.includes(x.avatarCor)) out.avatarCor = x.avatarCor;
    CAMPOS_MANUAL.forEach(([k, , max, tipo]) => {
      const v = x[k];
      if (tipo === "sel") { if (LINGUAGENS[v]) out[k] = v; return; }
      if (tipo === "tam") {
        const t = {};
        if (v && typeof v === "object") TAMANHOS.forEach(([c]) => { if (typeof v[c] === "string" && v[c].trim()) t[c] = v[c].trim().slice(0, max); });
        if (Object.keys(t).length) out[k] = t;
        return;
      }
      if (typeof v === "string" && v.trim()) out[k] = v.slice(0, max);
    });
    return out;
  }
  async function carregarManuais(c) {
    let { data, error } = await sb.from("manuais").select("jogador, campos, avatar_foto, avatar_ilustracao").eq("sala", c);
    if (error) {
      const fb = await sb.from("manuais").select("jogador, campos, avatar_foto").eq("sala", c);
      data = fb.data; error = fb.error;
    }
    if (c !== codigo || error || !data) return;
    data.forEach(r => {
      if (r.jogador === 0 || r.jogador === 1) {
        manuais[r.jogador] = limparManual(r.campos);
        if ("avatar_foto" in r) avatarFotos[r.jogador] = validarFotoAvatar(r.avatar_foto);
        if ("avatar_ilustracao" in r) avatarIlustracoes[r.jogador] = validarIlustracaoAvatar(r.avatar_ilustracao);
      }
    });
    manualMudou(true);
  }
  function receberManual(r) {
    if (!r || (r.jogador !== 0 && r.jogador !== 1) || r.sala !== codigo) return;
    if ("avatar_foto" in r) avatarFotos[r.jogador] = validarFotoAvatar(r.avatar_foto);
    if ("avatar_ilustracao" in r) avatarIlustracoes[r.jogador] = validarIlustracaoAvatar(r.avatar_ilustracao);
    // o meu, enquanto estou editando, fica como está neste aparelho
    if (r.jogador === eu && (timerManual || salvandoManual)) { manualMudou(false); return; }
    manuais[r.jogador] = limparManual(r.campos);
    manualMudou(r.jogador === eu && !editandoManual());
  }
  const editandoManual = () => !!(document.activeElement && $("manualForm").contains(document.activeElement));
  // redesenha tudo que usa o Manual; refazForm: também os campos do meu Manual
  function manualMudou(refazForm) {
    if (!estado) return;
    desenharCabecalho(estado);
    desenharPlacar(estado, [estado.jogadores[0] || "Pessoa 1", estado.jogadores[1] || "…"]);
    if (vista === "vPerfil") desenharPerfil(refazForm);
    manualMudouFns.forEach(f => f());
  }
  const manualMudouFns = [];   // dengo, humor… (fases seguintes)
  function mudarManual(fn) {
    fn(manuais[eu]);
    manuais[eu] = limparManual(manuais[eu]);
    statusManual("");
    clearTimeout(timerManual);
    timerManual = setTimeout(salvarManual, 800);
  }
  async function salvarManual() {
    timerManual = null;
    if (!codigo || (eu !== 0 && eu !== 1)) return;
    salvandoManual++;
    statusManual("Salvando…");
    const c = codigo;
    const { error } = await sb.from("manuais").upsert({
      sala: c,
      jogador: eu,
      campos: limparManual(manuais[eu]),
      avatar_foto: avatarFotos[eu] || null,
      avatar_ilustracao: avatarIlustracoes[eu] || null,
      atualizado_em: new Date().toISOString()
    }, { onConflict: "sala,jogador" });
    salvandoManual--;
    if (c !== codigo) return;
    statusManual(error ? "Não consegui salvar. Confira a internet." : "Salvo");
  }
  async function salvarFotoAvatar(novaFoto) {
    if (!codigo || (eu !== 0 && eu !== 1)) return;
    avatarFotos[eu] = validarFotoAvatar(novaFoto);
    manualMudou(false);
    salvandoManual++;
    statusManual("Salvando…");
    const c = codigo;
    const { error } = await sb.from("manuais").upsert({
      sala: c,
      jogador: eu,
      campos: limparManual(manuais[eu]),
      avatar_foto: avatarFotos[eu],
      avatar_ilustracao: avatarIlustracoes[eu] || null,
      atualizado_em: new Date().toISOString()
    }, { onConflict: "sala,jogador" });
    salvandoManual--;
    if (c !== codigo) return;
    statusManual(error ? "Não consegui salvar. Confira a internet." : "Salvo");
  }
  async function salvarIlustracaoAvatar(novaIlustracao, limparFoto) {
    if (!codigo || (eu !== 0 && eu !== 1)) return;
    avatarIlustracoes[eu] = validarIlustracaoAvatar(novaIlustracao);
    if (limparFoto) avatarFotos[eu] = null;
    manualMudou(false);
    salvandoManual++;
    statusManual("Salvando…");
    const c = codigo;
    const { error } = await sb.from("manuais").upsert({
      sala: c,
      jogador: eu,
      campos: limparManual(manuais[eu]),
      avatar_foto: avatarFotos[eu] || null,
      avatar_ilustracao: avatarIlustracoes[eu],
      atualizado_em: new Date().toISOString()
    }, { onConflict: "sala,jogador" });
    salvandoManual--;
    if (c !== codigo) return;
    statusManual(error ? "Não consegui salvar. Confira a internet." : "Salvo");
  }
  function statusManual(t) { $("manualSalvo").textContent = t; $("manualSalvo").classList.toggle("erro-txt", /Não consegui/.test(t)); }

  function desenharPerfil(refazForm) {
    if (!estado) return;
    const pa = $("perfilAvatar");
    pa.textContent = ""; pa.appendChild(avatarEl(eu, "grande"));
    $("perfilNome").textContent = estado.jogadores[eu] || "";
    desenharEscolhaAvatar();
    if (refazForm || !$("manualForm").childElementCount) desenharManualForm();
    desenharManualOutro();
  }
  function desenharEscolhaAvatar() {
    const a = avatarDe(eu), c = $("corGrade"), gIlus = $("avatarIlusGrade");
    if ($("emojiGrade")) $("emojiGrade").hidden = true;
    if (!avatarModoAba) avatarModoAba = a.foto ? "foto" : (a.ilustracao ? "ilustrado" : "inicial");
    const emAjuste = $("avatarAjustePainel") && !$("avatarAjustePainel").hidden;
    if ($("avatarModoSeg")) {
      $("avatarModoSeg").querySelectorAll("[data-avatar-modo]").forEach(b => {
        b.setAttribute("aria-pressed", b.dataset.avatarModo === avatarModoAba ? "true" : "false");
      });
    }
    c.hidden = (avatarModoAba !== "inicial" && avatarModoAba !== "ilustrado") || emAjuste;
    if (gIlus) gIlus.hidden = avatarModoAba !== "ilustrado" || emAjuste;
    if ($("avatarFotoPainel")) $("avatarFotoPainel").hidden = avatarModoAba !== "foto" || emAjuste;
    if ($("avatarFotoPrevia")) {
      $("avatarFotoPrevia").textContent = "";
      $("avatarFotoPrevia").appendChild(avatarEl(eu, "grande"));
    }
    if ($("avatarRemoverFoto")) $("avatarRemoverFoto").disabled = !a.foto;
    c.textContent = "";
    PALETA_AVATAR.forEach(cor => {
      const b = el("button", "cor-op"); b.type = "button"; b.style.background = cor;
      b.setAttribute("aria-label", "Cor " + cor); b.setAttribute("aria-pressed", String(a.cor === cor));
      b.addEventListener("click", () => {
        if (avatarModoAba === "inicial" && (avatarFotos[eu] || avatarIlustracoes[eu])) {
          avatarFotos[eu] = null;
          avatarIlustracoes[eu] = null;
        }
        mudarManual(m => { m.avatarCor = cor; });
        manualMudou(false);
      });
      c.appendChild(b);
    });
    if (gIlus && window.LPAvatares) {
      gIlus.textContent = "";
      window.LPAvatares.LISTA.forEach(item => {
        const b = el("button", "avatar-ilus-op");
        b.type = "button";
        b.setAttribute("aria-label", item.nome);
        b.setAttribute("aria-pressed", String(a.ilustracao === item.id && !a.foto));
        const svg = window.LPAvatares.criarSvg(item.id, "avatar-svg");
        if (svg) b.appendChild(svg);
        b.addEventListener("click", () => {
          if (window.LPSensorial) window.LPSensorial.vibrar("toque");
          salvarIlustracaoAvatar(item.id, true);
        });
        gIlus.appendChild(b);
      });
    }
  }

  // Ajuste e recorte de foto do avatar (256x256 WebP/JPEG <= 60KB)
  let avImg = null, avZoom = 1, avDx = 0, avDy = 0, avArrastando = false, avIniX = 0, avIniY = 0;
  function desenharCanvasAvatar() {
    const cv = $("avatarAjusteCanvas");
    if (!cv || !avImg) return;
    const ctx = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const iw = avImg.naturalWidth || avImg.width || 1;
    const ih = avImg.naturalHeight || avImg.height || 1;
    const base = Math.max(W / iw, H / ih);
    const esc = base * avZoom;
    const dw = iw * esc, dh = ih * esc;
    const maxDx = Math.max(0, (dw - W) / 2);
    const maxDy = Math.max(0, (dh - H) / 2);
    if (avDx > maxDx) avDx = maxDx;
    if (avDx < -maxDx) avDx = -maxDx;
    if (avDy > maxDy) avDy = maxDy;
    if (avDy < -maxDy) avDy = -maxDy;
    const x = (W - dw) / 2 + avDx;
    const y = (H - dh) / 2 + avDy;
    ctx.drawImage(avImg, x, y, dw, dh);
  }
  function abrirAjusteAvatar(arquivo) {
    if (!arquivo) return;
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      avImg = img;
      avZoom = 1; avDx = 0; avDy = 0;
      if ($("avatarAjusteZoom")) $("avatarAjusteZoom").value = "1";
      if ($("avatarAjustePainel")) $("avatarAjustePainel").hidden = false;
      if ($("avatarFotoPainel")) $("avatarFotoPainel").hidden = true;
      if ($("corGrade")) $("corGrade").hidden = true;
      desenharCanvasAvatar();
    };
    img.onerror = () => { URL.revokeObjectURL(url); };
    img.src = url;
  }
  function fecharAjusteAvatar() {
    avImg = null;
    if ($("avatarAjustePainel")) $("avatarAjustePainel").hidden = true;
    if ($("avatarInputFoto")) $("avatarInputFoto").value = "";
    desenharEscolhaAvatar();
  }
  function exportarCanvasAvatar() {
    const cv = $("avatarAjusteCanvas");
    if (!cv || !avImg) return null;
    desenharCanvasAvatar();
    for (const q of [0.8, 0.65, 0.5]) {
      let out = cv.toDataURL("image/webp", q);
      if (!/^data:image\/webp/i.test(out)) out = cv.toDataURL("image/jpeg", q);
      if (out.length <= 60000) return out;
    }
    return cv.toDataURL("image/jpeg", 0.4);
  }
  function desenharManualForm() {
    const f = $("manualForm"), m = manuais[eu] || {};
    f.textContent = "";
    CAMPOS_MANUAL.forEach(([k, rotulo, max, tipo, dica]) => {
      const lab = el("label", "field");
      lab.appendChild(el("span", "", rotulo));
      if (tipo === "sel") {
        const s = el("select"); s.id = "man-" + k;
        s.appendChild(new Option("—", ""));
        Object.entries(LINGUAGENS).forEach(([v, t]) => s.appendChild(new Option(t, v)));
        s.value = m[k] || "";
        s.addEventListener("change", () => mudarManual(x => { x[k] = s.value; }));
        lab.appendChild(s);
      } else if (tipo === "tam") {
        const box = el("div", "manual-tamanhos");
        TAMANHOS.forEach(([c, t]) => {
          const l = el("label", "", t), i = el("input"); i.type = "text"; i.maxLength = max; i.id = "man-tam-" + c;
          i.value = (m.tamanhos && m.tamanhos[c]) || "";
          i.addEventListener("input", () => mudarManual(x => { x.tamanhos = { ...(x.tamanhos || {}), [c]: i.value }; }));
          l.appendChild(i); box.appendChild(l);
        });
        lab.appendChild(box);
      } else {
        const i = tipo === "area" ? el("textarea") : el("input");
        if (tipo === "area") i.rows = 2; else i.type = "text";
        i.id = "man-" + k; i.maxLength = max;
        if (dica) i.placeholder = dica;
        i.value = m[k] || "";
        i.addEventListener("input", () => mudarManual(x => { x[k] = i.value; }));
        lab.appendChild(i);
      }
      f.appendChild(lab);
    });
  }
  function desenharManualOutro() {
    const o = 1 - eu, nome = nomeDe(o), m = manuais[o] || {}, dl = $("manualOutroLista");
    $("manualOutro").hidden = !nome;
    $("manualOutroTitulo").textContent = `Manual ${nome ? "de " + nome : ""}`;
    dl.textContent = "";
    CAMPOS_MANUAL.forEach(([k, rotulo, , tipo]) => {
      let v = "";
      if (tipo === "sel") v = LINGUAGENS[m[k]] || "";
      else if (tipo === "tam") v = m.tamanhos ? TAMANHOS.filter(([c]) => m.tamanhos[c]).map(([c, t]) => `${t}: ${m.tamanhos[c]}`).join(" · ") : "";
      else v = textoManual(o, k);
      if (!v) return;
      const dt = el("dt", "", rotulo), dd = el("dd", "", v);
      dt.id = "outro-" + k;
      dl.append(dt, dd);
    });
    const vazio = !dl.childElementCount;
    $("manualOutroVazio").hidden = !vazio;
    $("manualOutroVazio").textContent = `${nome} ainda não preencheu o Manual.`;
  }
  // ---------- v7: pedir dengo ----------
  let modelos = [];                  // pedidos_modelos: padrões (sala null) + listas próprias desta sala
  let dengoSel = [];                 // ids dos modelos marcados (até 6)
  let dengoRascunho = null;          // itens do diálogo de envio
  let pedidosRascunho = null;        // lista em edição
  let dengoRespondendo = null;       // "indo" | "nao" (painel aberto no cartão recebido)
  const MAX_DENGO = 6;
  const haQuanto = iso => {
    const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (min < 1) return "agora";
    if (min < 60) return `há ${min} min`;
    const h = Math.round(min / 60);
    return h < 24 ? `há ${h} h` : dataCurta(iso);
  };
  async function carregarModelos(c) {
    const { data, error } = await sb.from("pedidos_modelos").select("*").or(`sala.is.null,sala.eq.${c}`).order("ordem", { ascending: true });
    if (c !== codigo || error || !data) return;
    modelos = data;
    desenharDengo();
  }
  function linhaModelo(ev, row) {
    if (!row || !row.id) return;
    const i = modelos.findIndex(x => x.id === row.id);
    if (ev === "DELETE") { if (i >= 0) modelos.splice(i, 1); }
    else if (row.sala === codigo) { if (i >= 0) modelos[i] = { ...modelos[i], ...row }; else modelos.push(row); }
    else return;
    desenharDengo();
  }
  const meusModelos = () => modelos.filter(m => m.sala === codigo && m.jogador === eu).sort((a, b) => a.ordem - b.ordem);
  const padroes = () => modelos.filter(m => m.sala === null || m.sala === undefined).sort((a, b) => a.ordem - b.ordem);
  // a lista própria vale a partir da primeira edição; antes, os padrões
  function minhaLista() { const m = meusModelos(); return (m.length ? m : padroes()).filter(x => x.ativo !== false); }
  const meuPendente = () => dados.dengos.filter(d => d.de === eu && d.status === "pendente").sort((a, b) => a.criada_em < b.criada_em ? 1 : -1)[0] || null;
  const pendenteParaMim = () => dados.dengos.filter(d => d.de === 1 - eu && d.status === "pendente").sort((a, b) => a.criada_em < b.criada_em ? 1 : -1)[0] || null;
  const itensDe = d => Array.isArray(d && d.itens) ? d.itens.filter(x => x && typeof x === "object") : [];
  const temChave = (d, k) => itensDe(d).some(x => x.chave === k);
  function lerOk() { const v = lerLocal("lp-dengo-ok"); return Array.isArray(v) ? v : []; }
  // a resposta mais nova ao meu pedido que eu ainda não fechei (até 24 h)
  function respostaNova() {
    const ok = lerOk();
    return dados.dengos.filter(d => d.de === eu && (d.status === "indo" || d.status === "nao_consigo") && d.respondido_em && !ok.includes(d.id) &&
      Date.now() - new Date(d.respondido_em).getTime() < 86400000).sort((a, b) => a.respondido_em < b.respondido_em ? 1 : -1)[0] || null;
  }
  function itemLi(x) {
    const li = el("li");
    const ic = el("span", "ic");
    ic.appendChild(icone(x.icone || iconeDeEmoji(x.emoji, "hand-heart"), 18));
    li.append(ic, el("b", "", x.titulo || ""));
    if (x.detalhe) li.append(el("span", "det", " — " + x.detalhe));
    return li;
  }

  function desenharDengo() {
    desenharAlertaInicio();
    if (!estado || !estado.fixa) return;
    const outro = nomeDe(1 - eu) || "seu amor";
    // pedido pendente para mim (topo do Início)
    const p = pendenteParaMim(), box = $("dengoRecebido");
    box.hidden = !p;
    if (p) {
      const sozinho = temChave(p, "sozinho");
      $("drTitulo").textContent = sozinho ? `${outro} precisa de um tempo sozinho(a). Não precisa fazer nada agora.` : `${outro} pediu dengo!`;
      const ul = $("drItens"); ul.textContent = "";
      if (!sozinho) itensDe(p).forEach(x => ul.appendChild(itemLi(x)));
      ul.hidden = sozinho;
      $("drMsg").hidden = !p.mensagem; $("drMsg").textContent = p.mensagem || "";
      $("drQuando").textContent = `Pedido ${haQuanto(p.criada_em)}`;
      const lanche = temChave(p, "lanche") && textoManual(1 - eu, "delivery");
      $("drDica").hidden = !lanche; $("drDica").textContent = lanche ? `${outro} costuma pedir: ${lanche}` : "";
      const ex = $("drExtras"); ex.textContent = "";
      if (!sozinho && (temChave(p, "ligar") || temChave(p, "dormir"))) {
        const a = el("a", "wa", "Abrir o WhatsApp"); a.href = "https://wa.me/"; a.target = "_blank"; a.rel = "noopener"; ex.appendChild(a);
      }
      if (!sozinho && temChave(p, "musica") && musicasNossas().length) {
        const b = el("button", "secondary", "Mandar uma da nossa playlist"); b.type = "button";
        b.addEventListener("click", mandarDaPlaylist); ex.appendChild(b);
      }
      $("drAcoes").hidden = sozinho || !!dengoRespondendo;
      $("drAqui").hidden = !sozinho;
      $("drRespIndo").hidden = sozinho || dengoRespondendo !== "indo";
      $("drRespNao").hidden = sozinho || dengoRespondendo !== "nao";
      box.dataset.id = p.id;
    } else dengoRespondendo = null;

    // resposta ao meu pedido
    const r = respostaNova();
    $("dengoResposta").hidden = !r;
    if (r) {
      const indo = r.status === "indo", tempo = temChave(r, "sozinho");
      $("dengoRespTitulo").textContent = tempo ? `${outro}: ${r.resposta || "Tô aqui quando precisar"}` : indo ? `${outro} está a caminho!` : `${outro} não consegue agora`;
      $("dengoResposta").classList.toggle("indo", indo);
      const txt = tempo ? "" : r.resposta || "";
      $("dengoRespTexto").hidden = !txt; $("dengoRespTexto").textContent = txt;
      $("dengoResposta").dataset.id = r.id;
    }

    // meu pedido pendente
    const meu = meuPendente();
    $("dengoPedir").textContent = meu ? "Ver meu pedido" : "Pedir dengo";
    $("dengoPedir").setAttribute("aria-expanded", String(!!meu && !$("dengoMeu").hidden));
    if (!meu) $("dengoMeu").hidden = true;
    else {
      $("dengoEsperando").textContent = `Pedido enviado, esperando ${outro}…`;
      const ul = $("dengoMeuItens"); ul.textContent = "";
      itensDe(meu).forEach(x => ul.appendChild(itemLi(x)));
      $("dengoAvisar").href = "https://wa.me/?text=" + encodeURIComponent("Te pedi dengo no Longe & Perto");
    }

    // grade de pedidos rápidos
    const lista = minhaLista();
    dengoSel = dengoSel.filter(id => lista.some(m => m.id === id));
    const g = $("dengoGrade"); g.textContent = "";
    g.hidden = !!meu;
    lista.forEach(m => {
      const b = el("button", "dengo-op"); b.type = "button";
      b.setAttribute("aria-pressed", String(dengoSel.includes(m.id)));
      const ic = el("span", "ic");
      ic.appendChild(icone(m.icone || iconeDeEmoji(m.emoji, "hand-heart"), 20));
      b.append(ic, el("b", "", m.titulo));
      b.addEventListener("click", () => marcarPedido(m));
      g.appendChild(b);
    });
    $("dengoConta").textContent = meu ? "" : dengoSel.length ? `${dengoSel.length} de ${MAX_DENGO} marcados` : "Marque até 6 ou só toque em Pedir";
    $("dengoEditar").hidden = !!meu;
  }
  function marcarPedido(m) {
    const lista = minhaLista(), sozinhoId = (lista.find(x => x.chave === "sozinho") || {}).id;
    erro("erroDengo", "");
    if (dengoSel.includes(m.id)) dengoSel = dengoSel.filter(x => x !== m.id);
    else if (m.chave === "sozinho") dengoSel = [m.id];          // exclusivo: desmarca os outros
    else {
      dengoSel = dengoSel.filter(x => x !== sozinhoId);
      if (dengoSel.length >= MAX_DENGO) return erro("erroDengo", `Dá para pedir até ${MAX_DENGO} coisas de uma vez.`);
      dengoSel.push(m.id);
    }
    desenharDengo();
  }
  function botaoPedir() {
    if (meuPendente()) { $("dengoMeu").hidden = !$("dengoMeu").hidden; return desenharDengo(); }
    abrirDengo();
  }
  function abrirDengo() {
    if (!estado || !estado.jogadores[1 - eu]) return erro("erroDengo", "Espere a outra pessoa entrar na sala.");
    const lista = minhaLista();
    const escolhidos = dengoSel.map(id => lista.find(m => m.id === id)).filter(Boolean);
    dengoRascunho = escolhidos.length
      ? escolhidos.map(m => ({ icone: m.icone || iconeDeEmoji(m.emoji, "hand-heart"), emoji: m.emoji || "\u{1F497}", titulo: m.titulo, detalhe: m.detalhe || "", chave: m.chave || null }))
      : [{ icone: "hand-heart", emoji: "\u{1F497}", titulo: "Dengo", detalhe: "", chave: null }];
    const ul = $("dengoResumo"); ul.textContent = "";
    dengoRascunho.forEach((x, i) => {
      const li = el("li");
      const ic = el("span", "ic");
      ic.appendChild(icone(x.icone || iconeDeEmoji(x.emoji, "hand-heart"), 18));
      li.append(ic, el("b", "", x.titulo));
      if (x.chave !== "sozinho" && !(dengoRascunho.length === 1 && x.titulo === "Dengo" && !x.chave)) {
        const inp = el("input"); inp.type = "text"; inp.maxLength = 80; inp.value = x.detalhe.slice(0, 80);
        inp.placeholder = "Detalhe (opcional)"; inp.setAttribute("aria-label", "Detalhe de " + x.titulo); inp.dataset.i = i;
        inp.addEventListener("input", () => { dengoRascunho[i].detalhe = inp.value; });
        li.appendChild(inp);
      }
      ul.appendChild(li);
    });
    $("dengoMensagem").value = "";
    erro("erroDlgDengo", "");
    $("dlgDengo").showModal();
  }
  async function enviarDengo(ev) {
    ev.preventDefault();
    if (!dengoRascunho || !codigo) return;
    if (meuPendente()) { $("dlgDengo").close(); return; }
    // o detalhe sugerido sem nada depois ("O que eu quero: ") não vai
    const itens = dengoRascunho.map(x => {
      const d = (x.detalhe || "").trim(), sug = (minhaLista().find(m => m.titulo === x.titulo) || {}).detalhe || "";
      const o = { icone: x.icone || iconeDeEmoji(x.emoji, "hand-heart"), emoji: x.emoji || "\u{1F497}", titulo: x.titulo };
      if (d && d !== sug.trim()) o.detalhe = d.slice(0, 80);
      if (x.chave) o.chave = x.chave;
      return o;
    });
    const mensagem = $("dengoMensagem").value.trim().slice(0, 200) || null;
    $("dengoEnviar").disabled = true;
    const c = codigo;
    const { data, error } = await sb.from("dengos").insert({ sala: c, de: eu, itens, mensagem }).select().single();
    $("dengoEnviar").disabled = false;
    if (error || !data) return erro("erroDlgDengo", "Não consegui enviar. Confira a internet e tente de novo.");
    $("dlgDengo").close();
    dengoSel = [];
    linhaV5("dengos", "INSERT", data);
    dispararPush("dengo", `${nomeDe(eu)} pediu um dengo`, mensagem || "Abra o app para ver o pedido de dengo.");
    $("dengoMeu").hidden = false;
    desenharDengo();
  }
  async function cancelarDengo() {
    const meu = meuPendente();
    if (!meu || !await perguntar("Cancelar o pedido de dengo?", { ok: "Cancelar pedido", cancelar: "Manter" })) return;
    const { data, error } = await sb.from("dengos").update({ status: "cancelado" }).eq("id", meu.id).eq("status", "pendente").select().maybeSingle();
    if (error) return erro("erroDengo", "Não consegui cancelar. Confira a internet.");
    linhaV5("dengos", "UPDATE", data || { ...meu, status: "cancelado" });
  }
  async function responderDengo(status, resposta) {
    const p = pendenteParaMim();
    if (!p) return;
    erro("erroDengoResp", "");
    const txt = (resposta || "").trim().slice(0, 200) || null;
    const { data, error } = await sb.from("dengos").update({ status, resposta: txt, respondido_em: new Date().toISOString() })
      .eq("id", p.id).eq("status", "pendente").select().maybeSingle();
    if (error) return erro("erroDengoResp", "Não consegui responder. Confira a internet e tente de novo.");
    dengoRespondendo = null;
    $("drIndoTexto").value = ""; $("drNaoTexto").value = "";
    if (data) linhaV5("dengos", "UPDATE", data);
    else desenharDengo();   // já tinha sido respondido ou cancelado
  }
  function fecharResposta() {
    const id = $("dengoResposta").dataset.id;
    if (id) salvarLocal("lp-dengo-ok", [id, ...lerOk()].slice(0, 50));
    desenharDengo();
  }
  // Nossa playlist (v6): sorteia uma e abre no Spotify
  const musicasNossas = () => nossas.map(n => musicas.find(m => m.id === n.musica_id)).filter(Boolean);
  function mandarDaPlaylist() {
    const l = musicasNossas();
    if (!l.length) return;
    const m = l[Math.floor(Math.random() * l.length)];
    window.open(m.url, "_blank", "noopener");
  }

  // editar a lista de pedidos rápidos (cópia dos padrões na primeira vez)
  function abrirPedidos() {
    const minhas = meusModelos();
    pedidosRascunho = (minhas.length ? minhas : padroes()).map(m => ({
      id: minhas.length ? m.id : null, chave: m.chave || null, icone: m.icone || iconeDeEmoji(m.emoji, "hand-heart"), emoji: m.emoji || "\u{1F497}", titulo: m.titulo, detalhe: m.detalhe || "", ativo: m.ativo !== false
    }));
    erro("erroPedidos", "");
    desenharPedidosEdit();
    $("dlgPedidos").showModal();
  }
  function desenharPedidosEdit() {
    const ul = $("pedidosEdit"); ul.textContent = "";
    pedidosRascunho.forEach((p, i) => {
      const li = el("li", "pedido-edit" + (p.ativo ? "" : " inativo"));
      const btnIc = el("button", "pe-icone-btn");
      btnIc.type = "button";
      btnIc.title = "Toque para alternar o ícone";
      btnIc.setAttribute("aria-label", "Alternar ícone");
      btnIc.appendChild(icone(p.icone || "hand-heart", 20));
      btnIc.addEventListener("click", () => {
        const idx = DENGO_ICONES.indexOf(p.icone || "hand-heart");
        p.icone = DENGO_ICONES[(idx + 1) % DENGO_ICONES.length];
        p.emoji = EMOJI_DE_ICONE[p.icone] || "\u{1F497}";
        btnIc.textContent = "";
        btnIc.appendChild(icone(p.icone, 20));
      });
      li.appendChild(btnIc);
      const tit = el("input"); tit.type = "text"; tit.value = p.titulo; tit.maxLength = 40; tit.className = "pe-titulo"; tit.setAttribute("aria-label", "Pedido");
      tit.addEventListener("input", () => { p.titulo = tit.value; });
      const det = el("input"); det.type = "text"; det.value = p.detalhe; det.maxLength = 120; det.className = "pe-detalhe"; det.placeholder = "Detalhe sugerido (opcional)";
      det.setAttribute("aria-label", "Detalhe sugerido");
      det.addEventListener("input", () => { p.detalhe = det.value; });
      const ac = el("div", "pe-acoes");
      const mover = (d, txt, rot) => {
        const b = el("button", "linkbtn", txt); b.type = "button"; b.setAttribute("aria-label", rot);
        b.disabled = i + d < 0 || i + d >= pedidosRascunho.length;
        b.addEventListener("click", () => { const [x] = pedidosRascunho.splice(i, 1); pedidosRascunho.splice(i + d, 0, x); desenharPedidosEdit(); });
        return b;
      };
      const at = el("label", "check"), cb = el("input"); cb.type = "checkbox"; cb.checked = p.ativo;
      cb.addEventListener("change", () => { p.ativo = cb.checked; li.classList.toggle("inativo", !p.ativo); });
      at.append(cb, document.createTextNode(" ativo"));
      ac.append(mover(-1, "Subir", "Subir"), mover(1, "Descer", "Descer"), at);
      if (!p.chave) {
        const x = el("button", "linkbtn", "Apagar"); x.type = "button";
        x.addEventListener("click", () => { pedidosRascunho.splice(i, 1); desenharPedidosEdit(); });
        ac.appendChild(x);
      }
      li.append(tit, det, ac);
      ul.appendChild(li);
    });
  }
  async function salvarPedidos() {
    if (!codigo || !pedidosRascunho) return;
    const linhas = pedidosRascunho.map((p, i) => ({
      id: p.id, sala: codigo, jogador: eu, chave: p.chave, icone: p.icone || iconeDeEmoji(p.emoji, "hand-heart"), emoji: (p.emoji || EMOJI_DE_ICONE[p.icone] || "\u{1F497}").trim(), titulo: p.titulo.trim(),
      detalhe: p.detalhe.trim() ? p.detalhe.slice(0, 120) : null, ordem: i + 1, ativo: p.ativo
    }));
    if (linhas.some(l => l.titulo.length < 2)) return erro("erroPedidos", "Cada pedido precisa de um nome (2 letras ou mais).");
    if (!linhas.some(l => l.ativo)) return erro("erroPedidos", "Deixe pelo menos um pedido ativo.");
    $("pedidosSalvar").disabled = true;
    const c = codigo, antes = meusModelos();
    const tirar = antes.filter(m => !linhas.some(l => l.id === m.id)).map(m => m.id);
    const velhas = linhas.filter(l => l.id), novas = linhas.filter(l => !l.id).map(({ id, ...l }) => l);
    let falhou = false;
    if (tirar.length) falhou = !!(await sb.from("pedidos_modelos").delete().in("id", tirar)).error || falhou;
    if (velhas.length) falhou = !!(await sb.from("pedidos_modelos").upsert(velhas, { onConflict: "id" })).error || falhou;
    if (novas.length) falhou = !!(await sb.from("pedidos_modelos").insert(novas)).error || falhou;
    $("pedidosSalvar").disabled = false;
    if (c !== codigo) return;
    await carregarModelos(c);
    if (falhou) return erro("erroPedidos", "Não consegui salvar tudo. Confira a internet e tente de novo.");
    $("dlgPedidos").close();
  }
  async function restaurarPedidos() {
    if (!codigo || !await perguntar("Voltar para os pedidos padrão? A sua lista editada será apagada.")) return;
    const c = codigo;
    const { error } = await sb.from("pedidos_modelos").delete().eq("sala", c).eq("jogador", eu);
    if (error) return erro("erroPedidos", "Não consegui restaurar. Confira a internet.");
    await carregarModelos(c);
    $("dlgPedidos").close();
  }
  function novoPedido() {
    if (pedidosRascunho.length >= 30) return erro("erroPedidos", "Dá para ter até 30 pedidos.");
    pedidosRascunho.push({ id: null, chave: null, emoji: "\u{1F497}", titulo: "", detalhe: "", ativo: true });
    desenharPedidosEdit();
    const ts = $("pedidosEdit").querySelectorAll(".pe-titulo");
    ts[ts.length - 1].focus();
  }

  // ---------- v7: humor do dia ----------
  let humores = [];          // { dia, jogador, valor, nota, atualizado_em } (mais novos primeiro)
  let sugestoes = [];        // sugestoes_cuidado (só leitura)
  let faixaHumorFechada = false;
  const HUMOR_ICONES = { 1: "angry", 2: "frown", 3: "meh", 4: "smile", 5: "laugh" };
  const HUMOR_ROTULOS = { 1: "Péssimo", 2: "Mal", 3: "Mais ou menos", 4: "Bem", 5: "Ótimo" };
  const CARAS = HUMOR_ROTULOS;
  const LIMITE_HUMORES = 800;
  const humorDe = (j, dia = hojeISO()) => humores.find(h => h.jogador === j && h.dia === dia) || null;
  async function carregarHumores(c) {
    const [h, s] = await Promise.all([
      sb.from("humores").select("*").eq("sala", c).order("dia", { ascending: false }).limit(LIMITE_HUMORES),
      sugestoes.length ? { data: sugestoes } : sb.from("sugestoes_cuidado").select("*").order("ordem", { ascending: true })
    ]);
    if (c !== codigo) return;
    if (!h.error && h.data) humores = h.data;
    if (!s.error && s.data) sugestoes = s.data;
    humorMudou();
  }
  function linhaHumor(row) {
    if (!row || row.sala !== codigo || (row.jogador !== 0 && row.jogador !== 1) || !row.dia) return;
    const i = humores.findIndex(h => h.dia === row.dia && h.jogador === row.jogador);
    if (i >= 0) humores[i] = { ...humores[i], ...row }; else humores.unshift(row);
    humores.sort((a, b) => a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0);
    humorMudou();
  }
  const humorMudouFns = [];   // histórico (Fase 6)
  function humorMudou() { desenharHumor(); desenharFaixaHumor(); humorMudouFns.forEach(f => f()); }
  async function gravarHumor(mudar) {
    if (!codigo || (eu !== 0 && eu !== 1)) return;
    const dia = hojeISO(), atual = humorDe(eu, dia) || { valor: 3, nota: null };
    const row = { sala: codigo, dia, jogador: eu, valor: atual.valor, nota: atual.nota || null, atualizado_em: new Date().toISOString() };
    mudar(row);
    linhaHumor(row);   // aparece na hora aqui
    erro("erroHumor", "");
    const { error } = await sb.from("humores").upsert(row, { onConflict: "sala,dia,jogador" });
    if (error) return erro("erroHumor", "Não consegui salvar o humor. Confira a internet e tente de novo.");
    $("humorSalvo").textContent = "Salvo";
  }
  function escolherHumor(v) {
    gravarHumor(r => { r.valor = v; });
    $("humorNotaBox").hidden = false;
  }
  function salvarNotaHumor() {
    if (!humorDe(eu)) return;
    const t = $("humorNota").value.trim().slice(0, 140);
    gravarHumor(r => { r.nota = t || null; });
  }
  // atalhos das sugestões de cuidado (a Fase 4 acrescenta o mural)
  const wa = txt => { const a = el("a", "wa-mini", txt); a.href = "https://wa.me/"; a.target = "_blank"; a.rel = "noopener"; return a; };
  const ACOES_CUIDADO = {
    mensagem: () => wa("Abrir o WhatsApp"),
    audio: () => wa("Abrir o WhatsApp"),
    ligar: () => wa("Abrir o WhatsApp"),
    desculpas: () => wa("Abrir o WhatsApp"),
    abra_quando: () => botaoAcao("Escrever uma carta", () => { mostrarVista("vAbra"); abrirNovaAbra(null); }),
    pensei: () => botaoAcao("Mandar agora", () => mandarCarinho("pensei")),
    dengo_lanche: () => {
      const d = textoManual(1 - eu, "delivery");
      return el("span", "sug-info", d ? `${nomeDe(1 - eu)} costuma pedir: ${d}` : `O pedido favorito ainda não está no Manual de ${nomeDe(1 - eu)}.`);
    },
    manual: () => botaoAcao("Ver o Manual", () => abrirManualOutro("acalma")),
    mural: () => botaoAcao("Abrir o mural", () => abrirMural(false)),
    partida: () => botaoAcao("Ir para o jogo", () => mostrarVista("jogo")),
    musica: () => musicasNossas().length ? botaoAcao("Sortear da nossa playlist", mandarDaPlaylist) : null,
    reencontro: () => botaoAcao("Abrir o Cofre", () => mostrarVista("vCofre"))
  };
  function botaoAcao(txt, fn) { const b = el("button", "linkbtn", txt); b.type = "button"; b.addEventListener("click", fn); return b; }

  function desenharHumor() {
    if (!estado || !estado.fixa) return;
    const meu = humorDe(eu), o = 1 - eu, nome = nomeDe(o);
    document.querySelectorAll("#humorCaras button").forEach(b => b.setAttribute("aria-pressed", String(!!meu && meu.valor === Number(b.dataset.v))));
    if (meu && document.activeElement !== $("humorNota")) $("humorNota").value = meu.nota || "";
    if (!meu) { $("humorNotaBox").hidden = true; $("humorSalvo").textContent = ""; }
    $("humorOutro").hidden = !nome;
    if (!nome) return;
    const h = humorDe(o);
    $("humorOutroTitulo").textContent = `Humor ${nome ? "de " + nome : ""} hoje`;
    $("humorOutroCaras").hidden = !h;
    document.querySelectorAll("#humorOutroCaras span").forEach(s => s.classList.toggle("destaque", !!h && h.valor === Number(s.dataset.v)));
    $("humorOutroCaras").setAttribute("aria-label", h ? `${nome}: ${HUMOR_ROTULOS[h.valor] || ""}` : "");
    $("humorOutroNota").hidden = !(h && h.nota); $("humorOutroNota").textContent = h && h.nota ? `“${h.nota}”` : "";
    $("humorOutroVazio").hidden = !!h; $("humorOutroVazio").textContent = `${nome} ainda não disse como está hoje`;
    agendarWidgetNativo();
    // dicas do Manual no humor baixo
    const dicas = $("humorDicas"); dicas.textContent = "";
    if (h && h.valor <= 2) {
      const acalma = textoManual(o, "acalma"), evitar = textoManual(o, "naoFazer");
      if (acalma) dicas.appendChild(el("p", "humor-dica", `O que acalma ${nome}: ${acalma}`));
      if (evitar) dicas.appendChild(el("p", "humor-dica", `Evite: ${evitar}`));
    }
    // sugestões de cuidado pela faixa do humor
    const ul = $("humorSug"); ul.textContent = "";
    if (h) sugestoes.filter(s => s.humor_min <= h.valor && h.valor <= s.humor_max).sort((a, b) => a.ordem - b.ordem).slice(0, 4).forEach(s => {
      const li = el("li");
      li.appendChild(el("span", "sug-texto", s.texto));
      const f = ACOES_CUIDADO[s.acao], x = f ? f() : null;
      if (x) li.appendChild(x);
      ul.appendChild(li);
    });
  }
  // no Jogo, com a partida zerada e alguém num dia difícil: sugere Romântico + prendas fofas (sem mudar nada sozinho)
  function desenharFaixaHumor() {
    const e = estado, hoje = hojeISO();
    const dificil = !!e && e.fixa && [0, 1].some(j => { const h = humorDe(j, hoje); return h && h.valor <= 2; });
    const podeChips = permitido("nivel", "romantico") && (config.chipsQuemMuda !== "dono" || souDono);
    const jaUsa = !!e && e.prendasFofas && niveisDaPartida(e.niveis).join() === "romantico";
    $("faixaHumor").hidden = !(dificil && podeChips && !faixaHumorFechada && e && placarZerado(e) && !e.carta && e.vencedor === null && !jaUsa);
  }
  function usarFaixaHumor() {
    if (!permitido("nivel", "romantico") || (config.chipsQuemMuda === "dono" && !souDono)) return;
    gravar(n => { if (!placarZerado(n)) return; n.niveis = ["romantico"]; n.prendasFofas = true; });
    faixaHumorFechada = true;
    desenharFaixaHumor();
  }

  // ---------- v7: mural de desenho ----------
  // traços: [{ v: 2, cor, esp, pts: [[x, y], …] }], x, y e esp em milésimos da largura (proporção 3:4)
  const MURAL_CORES = ["#E0405F", "#FF7EB6", "#FF8A3D", "#2E86DE", "#1FA37A", "#1B1530"];
  const MURAL_ESP = { 1: 6, 2: 12, 3: 24 };          // Fina = 6, Média = 12, Grossa = 24 (milésimos da largura)
  const MURAL_FUNDOS = ["papel", "quadriculado", "escuro", "rosa"];
  const MURAL_MAX = 290000;                          // o banco aceita até ~300 KB
  const MURAL_PASSOS = 30;
  let tracos = [], pilhaMural = [], muralCor = MURAL_CORES[0], muralEsp = 2, muralBorracha = false, muralFundo = "papel";
  let tracoAtual = null, muralJuntos = false, muralOutroNoJuntos = false, filtroMural = "todos", muralVendo = null;
  let loteMural = [], timerLote = null, timerCursor = null, conviteMural = null, contTraco = 0;
  const remotos = new Map();   // id -> traço sendo desenhado pelo outro

  function muralEspMil(t) {
    if (!t) return 12;
    if (t.v === 2 && Number.isFinite(t.esp) && t.esp > 0 && t.esp <= 100) return t.esp;
    if (MURAL_ESP[t.esp]) return MURAL_ESP[t.esp];
    if (Number.isFinite(t.esp) && t.esp > 3) {
      if (Number.isFinite(t.largura) && t.largura > 0) return Math.max(2, Math.min(80, t.esp / t.largura * 1000));
      return 12;
    }
    return 12;
  }
  const tracoValido = t => t && (MURAL_CORES.includes(t.cor) || t.cor === "apagar") && (!!MURAL_ESP[t.esp] || (Number.isFinite(t.esp) && t.esp > 0 && t.esp <= 100)) && Array.isArray(t.pts);
  const tracosDe = m => Array.isArray(m && m.tracos) ? m.tracos.filter(tracoValido) : [];
  function tamanhoMural(ts) {
    // jsonb::text tem um espaço depois de ":" e ","
    const s = JSON.stringify(ts.map(t => ({ v: 2, cor: t.cor, esp: muralEspMil(t), pts: t.pts })));
    let extra = 0;
    for (let i = 0; i < s.length; i++) if (s[i] === "," || s[i] === ":") extra++;
    return new TextEncoder().encode(s).length + extra;
  }
  function pintarTraco(ctx, t, w, h, de) {
    const pts = t.pts;
    if (!pts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = t.cor === "apagar" ? "destination-out" : "source-over";
    ctx.strokeStyle = ctx.fillStyle = t.cor === "apagar" ? "#000" : t.cor;
    ctx.lineWidth = muralEspMil(t) * w / 1000;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const px = p => p[0] * w / 1000;
    const py = p => p[1] * h / 1000;
    if (pts.length === 1) {
      ctx.beginPath(); ctx.arc(px(pts[0]), py(pts[0]), ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    if (pts.length === 2) {
      ctx.beginPath(); ctx.moveTo(px(pts[0]), py(pts[0])); ctx.lineTo(px(pts[1]), py(pts[1])); ctx.stroke();
      ctx.restore();
      return;
    }
    const i0 = Math.max(1, (de || 0) - 1);
    ctx.beginPath();
    if (i0 <= 1) {
      ctx.moveTo(px(pts[0]), py(pts[0]));
    } else {
      ctx.moveTo((px(pts[i0 - 1]) + px(pts[i0])) / 2, (py(pts[i0 - 1]) + py(pts[i0])) / 2);
    }
    for (let i = i0; i < pts.length - 1; i++) {
      const mx = (px(pts[i]) + px(pts[i + 1])) / 2;
      const my = (py(pts[i]) + py(pts[i + 1])) / 2;
      ctx.quadraticCurveTo(px(pts[i]), py(pts[i]), mx, my);
    }
    const ult = pts[pts.length - 1];
    ctx.lineTo(px(ult), py(ult));
    ctx.stroke();
    ctx.restore();
  }
  // ajusta o canvas à largura disponível (3:4) e redesenha
  function prepararCanvas(cv, ts, maxW, maxH) {
    const ratio = window.devicePixelRatio || 1;
    let w = Math.max(40, Math.floor(maxW)), h = Math.round(w * 4 / 3);
    if (maxH && h > maxH) { h = Math.max(60, Math.floor(maxH)); w = Math.round(h * 3 / 4); }
    cv.style.width = w + "px"; cv.style.height = h + "px";
    cv.width = Math.round(w * ratio); cv.height = Math.round(h * ratio);
    const ctx = cv.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ts.forEach(t => pintarTraco(ctx, t, w, h));
    return { w, h };
  }
  let muralTam = { w: 300, h: 400 };
  function redesenharMural() {
    const q = $("muralQuadro");
    if (!q || $("vMural").hidden) return;
    // cabe entre as ferramentas e a barra de baixo
    const nav = $("navBaixo").offsetHeight || 0, ferr = document.querySelector(".mural-ferramentas").offsetHeight || 0;
    const livre = Math.max(260, innerHeight - nav - ferr - 40);
    muralTam = prepararCanvas($("muralCanvas"), tracos, q.parentElement.clientWidth, livre);
    q.style.width = muralTam.w + "px";
    MURAL_FUNDOS.forEach(f => q.classList.toggle("fundo-" + f, f === muralFundo));
  }
  function miniatura(m, larg) {
    const box = el("span", "mural-thumb fundo-" + (MURAL_FUNDOS.includes(m.fundo) ? m.fundo : "papel"));
    const cv = el("canvas");
    box.appendChild(cv);
    prepararCanvas(cv, tracosDe(m), larg);
    return box;
  }
  function entrarMural() {
    $("muralEnviar").textContent = `Enviar para ${nomeDe(1 - eu) || "o outro"}`;
    desenharFerramentas();
    requestAnimationFrame(() => { redesenharMural(); document.querySelector(".mural-ferramentas").scrollIntoView({ block: "start" }); });
    desenharMuralEstado();
    desenharGaleria();
  }
  function abrirMural(juntos) {
    mostrarVista("vMural");
    if (juntos && ambosPresentes()) comecarJuntos();
  }
  function desenharFerramentas() {
    const cs = $("muralCores"); cs.textContent = "";
    MURAL_CORES.forEach(c => {
      const b = el("button", "mural-cor"); b.type = "button"; b.style.background = c;
      b.setAttribute("aria-label", "Cor " + c); b.setAttribute("aria-pressed", String(!muralBorracha && c === muralCor));
      b.addEventListener("click", () => { muralCor = c; muralBorracha = false; desenharFerramentas(); });
      cs.appendChild(b);
    });
    const es = $("muralEsps"); es.textContent = "";
    [1, 2, 3].forEach(n => {
      const b = el("button", "mural-esp"); b.type = "button";
      b.setAttribute("aria-label", ["Fina", "Média", "Grossa"][n - 1]); b.setAttribute("aria-pressed", String(n === muralEsp));
      const i = el("i"); i.style.width = i.style.height = (4 + n * 5) + "px"; b.appendChild(i);
      b.addEventListener("click", () => { muralEsp = n; desenharFerramentas(); });
      es.appendChild(b);
    });
    $("muralBorracha").setAttribute("aria-pressed", String(muralBorracha));
    $("muralFundo").value = muralFundo;
    $("muralDesfazer").disabled = muralJuntos ? !tracos.some(t => t.de === eu) : !pilhaMural.length;
  }
  function desenharMuralEstado() {
    const outro = nomeDe(1 - eu) || "o outro";
    $("muralJuntos").hidden = muralJuntos || !ambosPresentes();
    $("muralSairJuntos").hidden = !muralJuntos;
    $("muralGuardar").hidden = !muralJuntos;
    $("muralEnviar").hidden = muralJuntos;
    $("muralJuntosStatus").hidden = !muralJuntos;
    $("muralJuntosStatus").textContent = !muralJuntos ? "" : muralOutroNoJuntos ? `Desenhando junto com ${outro}` : `Esperando ${outro} entrar no desenho…`;
    $("muralCursor").style.background = avatarDe(1 - eu).cor;
  }
  function guardarPasso() {
    pilhaMural.push(tracos.map(t => ({ ...t, pts: t.pts.slice() })));
    if (pilhaMural.length > MURAL_PASSOS) pilhaMural.shift();
  }
  function pontoDe(ev) {
    const r = $("muralCanvas").getBoundingClientRect();
    const x = Math.round((ev.clientX - r.left) / r.width * 1000), y = Math.round((ev.clientY - r.top) / r.height * 1000);
    return [Math.min(1000, Math.max(0, x)), Math.min(1000, Math.max(0, y))];
  }
  function comecarTraco(ev) {
    if (ev.button !== undefined && ev.button > 0) return;
    ev.preventDefault();
    try { $("muralCanvas").setPointerCapture(ev.pointerId); } catch (err) { }
    if (!muralJuntos) guardarPasso();
    tracoAtual = { id: `${eu}-${Date.now().toString(36)}-${contTraco++}`, de: eu, v: 2, cor: muralBorracha ? "apagar" : muralCor, esp: MURAL_ESP[muralEsp], pts: [pontoDe(ev)] };
    tracos.push(tracoAtual);
    pintarTraco($("muralCanvas").getContext("2d"), tracoAtual, muralTam.w, muralTam.h);
    enviarLote(tracoAtual, [tracoAtual.pts[0]]);
    erro("erroMural", "");
    desenharFerramentas();
  }
  function moverTraco(ev) {
    if (!tracoAtual) return;
    ev.preventDefault();
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
    const novos = [];
    (evs.length ? evs : [ev]).forEach(e2 => {
      const p = pontoDe(e2), u = tracoAtual.pts[tracoAtual.pts.length - 1];
      if (Math.hypot(p[0] - u[0], p[1] - u[1]) < 2) return;   // simplifica: pontos a menos de 2 unidades
      tracoAtual.pts.push(p); novos.push(p);
    });
    if (!novos.length) return;
    pintarTraco($("muralCanvas").getContext("2d"), tracoAtual, muralTam.w, muralTam.h, tracoAtual.pts.length - novos.length);
    enviarLote(tracoAtual, novos);
  }
  function fimTraco() {
    if (!tracoAtual) return;
    enviarLote(tracoAtual, [], true);
    tracoAtual = null;
  }
  // ao vivo: os pontos vão por broadcast em lotes de ~50 ms
  function enviarLote(t, pts, fim) {
    if (!muralJuntos) return;
    const ult = loteMural[loteMural.length - 1];
    if (ult && ult.id === t.id) { ult.pts.push(...pts); if (fim) ult.fim = true; }
    else loteMural.push({ id: t.id, v: 2, cor: t.cor, esp: muralEspMil(t), pts: pts.slice(), fim: !!fim });
    if (fim) return soltarLote();
    if (!timerLote) timerLote = setTimeout(soltarLote, 50);
  }
  function soltarLote() {
    clearTimeout(timerLote); timerLote = null;
    const l = loteMural; loteMural = [];
    l.forEach(x => mandarMural({ t: "pts", ...x }));
  }
  function mandarEstadoMural() {
    const partes = [[]];
    let tam = 0;
    tracos.forEach(t => {
      const n = t.pts.length * 12 + 60;
      if (tam + n > 60000 && partes[partes.length - 1].length) { partes.push([]); tam = 0; }
      partes[partes.length - 1].push({ id: t.id, de: t.de, v: 2, cor: t.cor, esp: muralEspMil(t), pts: t.pts });
      tam += n;
    });
    partes.forEach((ts, i) => mandarMural({ t: "estado", parte: i, total: partes.length, tracos: ts, fundo: muralFundo }));
  }
  let recebendoEstado = false;
  function mandarMural(p) {
    try { canal && canal.send({ type: "broadcast", event: "mural", payload: { ...p, jogador: eu } }); } catch (err) { }
  }
  function comecarJuntos() {
    muralJuntos = true; muralOutroNoJuntos = false;
    pilhaMural = [];
    mandarMural({ t: "convite" });
    desenharMuralEstado(); desenharFerramentas();
  }
  function sairJuntos() {
    if (!muralJuntos) return;
    soltarLote();
    muralJuntos = false; muralOutroNoJuntos = false; remotos.clear();
    mandarMural({ t: "saiu" });
    $("muralCursor").hidden = true;
    desenharMuralEstado(); desenharFerramentas();
  }
  function entrarNoConvite() {
    esconderConvite();
    tracos = []; pilhaMural = []; $("muralLegenda").value = "";
    muralJuntos = true; muralOutroNoJuntos = true;
    mostrarVista("vMural");
    mandarMural({ t: "entrou" });
    desenharMuralEstado();
  }
  function esconderConvite() { conviteMural = null; $("muralConvite").hidden = true; }
  function receberMural(p) {
    if (!p || p.jogador !== 1 - eu || !estado || !estado.fixa) return;
    const outro = nomeDe(1 - eu);
    if (p.t === "convite") {
      if (muralJuntos) { muralOutroNoJuntos = true; mandarMural({ t: "entrou" }); mandarEstadoMural(); return desenharMuralEstado(); }
      conviteMural = Date.now();
      $("muralConviteTxt").textContent = `${outro} quer desenhar junto com você`;
      $("muralConvite").hidden = false;
      vibrar([60, 40, 60]);
      return;
    }
    if (p.t === "saiu") { esconderConvite(); if (muralJuntos) { muralOutroNoJuntos = false; remotos.clear(); $("muralCursor").hidden = true; desenharMuralEstado(); } return; }
    if (p.t === "guardado") {
      if (muralJuntos) { tracos = []; pilhaMural = []; $("muralLegenda").value = ""; muralJuntos = false; muralOutroNoJuntos = false; remotos.clear(); redesenharMural(); desenharMuralEstado(); desenharFerramentas(); }
      return;
    }
    if (!muralJuntos) return;
    if (p.t === "entrou") {
      muralOutroNoJuntos = true;
      mandarEstadoMural();
      return desenharMuralEstado();
    }
    if (p.t === "estado") {
      muralOutroNoJuntos = true;
      // a primeira parte só vale se o meu quadro está vazio; as seguintes completam
      if (!p.parte) recebendoEstado = !tracos.length;
      if (recebendoEstado && Array.isArray(p.tracos)) tracos.push(...p.tracos.filter(tracoValido).map(t => ({ ...t, id: typeof t.id === "string" ? t.id : undefined })));
      if (!(p.parte + 1 < p.total)) recebendoEstado = false;
      if (MURAL_FUNDOS.includes(p.fundo)) muralFundo = p.fundo;
      redesenharMural(); desenharMuralEstado(); desenharFerramentas();
      return;
    }
    if (p.t === "pts" && typeof p.id === "string" && Array.isArray(p.pts)) {
      let t = remotos.get(p.id);
      if (!t) {
        if (!tracoValido({ v: p.v, cor: p.cor, esp: p.esp, pts: [] })) return;
        t = { id: p.id, de: 1 - eu, v: p.v || 2, cor: p.cor, esp: p.esp, pts: [] };
        remotos.set(p.id, t); tracos.push(t);
      }
      const antes = t.pts.length;
      p.pts.forEach(q => { if (Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)) t.pts.push([Math.round(q[0]), Math.round(q[1])]); });
      if (!$("vMural").hidden) {
        pintarTraco($("muralCanvas").getContext("2d"), t, muralTam.w, muralTam.h, antes);
        const u = t.pts[t.pts.length - 1];
        if (u) {
          const c = $("muralCursor");
          c.style.left = (u[0] * muralTam.w / 1000) + "px"; c.style.top = (u[1] * muralTam.h / 1000) + "px"; c.hidden = false;
          clearTimeout(timerCursor); timerCursor = setTimeout(() => { c.hidden = true; }, 1500);
        }
      }
      if (p.fim) remotos.delete(p.id);
      return;
    }
    if (p.t === "tirar" && typeof p.id === "string") { tracos = tracos.filter(t => t.id !== p.id); return redesenharMural(); }
    if (p.t === "limpar") { tracos = []; remotos.clear(); return redesenharMural(); }
    if (p.t === "fundo" && MURAL_FUNDOS.includes(p.fundo)) { muralFundo = p.fundo; redesenharMural(); desenharFerramentas(); }
  }
  function desfazerMural() {
    if (muralJuntos) {
      // juntos: desfaz o meu último traço
      for (let i = tracos.length - 1; i >= 0; i--) if (tracos[i].de === eu) { mandarMural({ t: "tirar", id: tracos[i].id }); tracos.splice(i, 1); break; }
    } else if (pilhaMural.length) tracos = pilhaMural.pop();
    redesenharMural(); desenharFerramentas();
  }
  async function limparMural() {
    if (!tracos.length || !await perguntar("Limpar o desenho?")) return;
    if (!muralJuntos) guardarPasso();
    tracos = []; remotos.clear();
    if (muralJuntos) mandarMural({ t: "limpar" });
    redesenharMural(); desenharFerramentas();
  }
  function mudarFundoMural() {
    muralFundo = MURAL_FUNDOS.includes($("muralFundo").value) ? $("muralFundo").value : "papel";
    if (muralJuntos) mandarMural({ t: "fundo", fundo: muralFundo });
    redesenharMural();
  }
  async function salvarMural(juntos) {
    if (!codigo || !estado) return;
    const ts = tracos.filter(t => t.pts.length).map(t => ({ v: 2, cor: t.cor, esp: muralEspMil(t), pts: t.pts }));
    if (!ts.some(t => t.cor !== "apagar")) return erro("erroMural", "Desenhe alguma coisa primeiro.");
    if (tamanhoMural(ts) > MURAL_MAX) return erro("erroMural", "Desenho muito grande, apague alguns traços");
    if (!juntos && !estado.jogadores[1 - eu]) return erro("erroMural", "Espere a outra pessoa entrar na sala.");
    const b = juntos ? $("muralGuardar") : $("muralEnviar");
    b.disabled = true;
    const legenda = $("muralLegenda").value.trim().slice(0, 80) || null;
    const { data, error } = await sb.from("murais").insert({ sala: codigo, de: eu, para: juntos ? null : 1 - eu, tracos: ts, fundo: muralFundo, legenda }).select().single();
    b.disabled = false;
    if (error || !data) return erro("erroMural", /check|grande|300000/.test((error && error.message) || "") ? "Desenho muito grande, apague alguns traços" : "Não consegui guardar o desenho. Confira a internet e tente de novo.");
    linhaV5("murais", "INSERT", data);
    if (juntos) { mandarMural({ t: "guardado" }); muralJuntos = false; muralOutroNoJuntos = false; remotos.clear(); }
    tracos = []; pilhaMural = []; $("muralLegenda").value = "";
    erro("erroMural", juntos ? "Guardado" : `Enviado para ${nomeDe(1 - eu)}`);
    redesenharMural(); desenharMuralEstado(); desenharFerramentas();
  }
  const quemMural = m => m.para === null || m.para === undefined ? "Feito juntos" : m.de === eu ? `Para ${nomeDe(m.para)}` : `De ${nomeDe(m.de)}`;
  function desenharGaleria() {
    if ($("vMural").hidden) return;
    document.querySelectorAll("#muralFiltro [data-f]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === filtroMural)));
    const g = $("muralGaleria"); g.textContent = "";
    const lista = dados.murais.filter(m => filtroMural === "todos" || (filtroMural === "juntos" ? m.para == null : filtroMural === "enviados" ? m.para != null && m.de === eu : m.para === eu))
      .sort((a, b) => a.criada_em < b.criada_em ? 1 : -1);
    $("muralGaleriaVazia").hidden = !!lista.length;
    const larg = Math.floor((g.clientWidth || 300) / 3) - 8;
    lista.forEach(m => {
      const b = el("button", "mural-item"); b.type = "button";
      b.appendChild(miniatura(m, larg));
      b.appendChild(el("span", "mural-item-quem", quemMural(m)));
      if (m.para === eu && !m.visto_em) b.appendChild(el("span", "selo-novo", "novo"));
      b.addEventListener("click", () => verMural(m));
      g.appendChild(b);
    });
  }
  function verMural(m) {
    muralVendo = m;
    $("muralVerTitulo").textContent = quemMural(m);
    $("muralVerLegenda").hidden = !m.legenda; $("muralVerLegenda").textContent = m.legenda || "";
    $("muralVerData").textContent = new Date(m.criada_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    const q = $("muralVerQuadro");
    MURAL_FUNDOS.forEach(f => q.classList.toggle("fundo-" + f, f === (MURAL_FUNDOS.includes(m.fundo) ? m.fundo : "papel")));
    $("dlgMuralVer").showModal();
    const tam = prepararCanvas($("muralVerCanvas"), tracosDe(m), Math.min(560, innerWidth - 40), innerHeight - 190);
    q.style.width = tam.w + "px";
    if (m.para === eu && !m.visto_em) {
      const agora = new Date().toISOString();
      linhaV5("murais", "UPDATE", { ...m, visto_em: agora });
      sb.from("murais").update({ visto_em: agora }).eq("id", m.id).then(() => { }, () => { });
    }
  }
  async function apagarMural() {
    const m = muralVendo;
    if (!m || !await perguntar("Apagar este desenho? Some para os dois.")) return;
    const { error } = await sb.from("murais").delete().eq("id", m.id);
    if (error) return avisar("Não consegui apagar. Confira a internet.");
    linhaV5("murais", "DELETE", { id: m.id });
    $("dlgMuralVer").close();
  }
  // Início: o último desenho recebido (selo se ainda não visto)
  function desenharAlertaInicio() {
    const tem = !!(estado && estado.fixa) && (!!pendenteParaMim() || dados.murais.some(m => m.para === eu && !m.visto_em));
    $("abaCasa").classList.toggle("alerta", tem);
  }
  function desenharMuralInicio() {
    desenharAlertaInicio();
    if (!estado || !estado.fixa) return;
    const outro = nomeDe(1 - eu) || "o outro";
    const recebidos = dados.murais.filter(m => m.para === eu).sort((a, b) => a.criada_em < b.criada_em ? 1 : -1);
    const novo = recebidos.find(m => !m.visto_em), m = novo || recebidos[0];
    $("muralInicioTxt").textContent = novo ? `— ${nomeDe(novo.de)} deixou algo para você` : m ? `— de ${nomeDe(m.de)}` : `— desenhe algo para ${outro}`;
    $("casaMural").classList.toggle("tem-novo", !!novo);
    const v = $("muralInicioVer");
    v.hidden = !m; v.textContent = "";
    if (m) { v.appendChild(miniatura(m, Math.min(180, ($("casaMural").clientWidth || 300) - 40))); v.onclick = () => verMural(m); }
    $("muralInicioLegenda").hidden = !(m && m.legenda); $("muralInicioLegenda").textContent = m && m.legenda ? m.legenda : "";
    const n = dados.murais.filter(x => x.para === eu && !x.visto_em).length;
    $("cardMuralSub").textContent = n ? `${n} ${n === 1 ? "novo" : "novos"} para você` : dados.murais.length ? `${dados.murais.length} ${dados.murais.length === 1 ? "desenho" : "desenhos"}` : "Desenhos de vocês";
  }
  // cartas que pedem um desenho ganham o atalho para o mural
  const RE_DESENHO = /\bdesenhe\b|\bdesenhar\b/i;
  function desenharCartaMural(e) {
    const c = e && e.carta;
    $("cartaMural").hidden = !(e && e.fixa && c && c.texto && RE_DESENHO.test(c.texto));
  }

  // ---------- v7: aba Histórico ----------
  let filtroHist = "tudo", diasHist = 30;
  const DIAS_SEM = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const diaDe = iso => hojeISO(new Date(iso));
  function rotuloDia(dia) {
    const hoje = hojeISO();
    if (dia === hoje) return "Hoje";
    if (dia === somarDias(hoje, -1)) return "Ontem";
    const [a, m, d] = dia.split("-").map(Number), dt = new Date(Date.UTC(a, m - 1, d));
    return `${DIAS_SEM[dt.getUTCDay()]}, ${d} ${MESES_CURTOS[m - 1]}${a !== Number(hoje.slice(0, 4)) ? " " + a : ""}`;
  }
  const horaDe = iso => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Bahia" });
  function duracao(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return "menos de 1 min";
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), r = min % 60;
    return h < 24 ? `${h} h${r ? " " + r + " min" : ""}` : `${Math.round(h / 24)} ${Math.round(h / 24) === 1 ? "dia" : "dias"}`;
  }
  const soSozinho = d => itensDe(d).length > 0 && itensDe(d).every(x => x.chave === "sozinho");
  // tudo que vai para a linha do tempo: { tipo, quando (ISO), dia, el() }
  function eventosHist() {
    const ev = [];
    dados.dengos.forEach(d => { if (d.criada_em) ev.push({ tipo: "dengo", quando: d.criada_em, dia: diaDe(d.criada_em), x: d }); });
    humores.forEach(h => ev.push({ tipo: "humor", quando: h.atualizado_em || h.dia + "T15:00:00Z", dia: h.dia, x: h }));
    dados.murais.forEach(m => { if (m.criada_em) ev.push({ tipo: "mural", quando: m.criada_em, dia: diaDe(m.criada_em), x: m }); });
    partidasSala.forEach(p => { if (p.finalizada_em) ev.push({ tipo: "partida", quando: p.finalizada_em, dia: diaDe(p.finalizada_em), x: p }); });
    (invPartidas || []).forEach(p => {
      if ((p.estado === "concluido" || p.estado === "revelado") && p.concluida_em && p.caso !== "teste-biscoito") {
        ev.push({ tipo: "partida", sub: "investigacao", quando: p.concluida_em, dia: diaDe(p.concluida_em), x: p });
      }
    });
    return ev.sort((a, b) => a.quando < b.quando ? 1 : a.quando > b.quando ? -1 : 0);
  }
  function itemHist(e) {
    const li = el("li", "hist-item hist-" + e.tipo), x = e.x;
    li.appendChild(el("span", "hist-hora", e.tipo === "humor" && !x.atualizado_em ? "" : horaDe(e.quando)));
    const corpo = el("div", "hist-corpo");
    if (e.tipo === "dengo") {
      const quem = nomeDe(x.de), outro = nomeDe(1 - x.de);
      corpo.appendChild(el("p", "hist-t", `${quem} pediu dengo`));
      corpo.appendChild(el("p", "hist-itens", itensDe(x).map(i => `${i.emoji || ""} ${i.titulo || ""}${i.detalhe ? " (" + i.detalhe + ")" : ""}`.trim()).join(" · ")));
      if (x.mensagem) corpo.appendChild(el("p", "hist-sub", `“${x.mensagem}”`));
      const tempo = x.respondido_em ? " em " + duracao(new Date(x.respondido_em) - new Date(x.criada_em)) : "";
      const r = x.status === "indo" ? (soSozinho(x) ? `${outro}: ${x.resposta || "Tô aqui quando precisar"}` : `${outro} respondeu “Tô indo”${tempo}`)
        : x.status === "nao_consigo" ? `${outro} não conseguiu${tempo}` : x.status === "cancelado" ? "Cancelado" : "Esperando resposta";
      corpo.appendChild(el("p", "hist-sub", r + (x.resposta && !soSozinho(x) ? `: “${x.resposta}”` : "")));
    } else if (e.tipo === "humor") {
      const pHist = el("p", "hist-t");
      pHist.append(icone(HUMOR_ICONES[x.valor] || "meh", 16), document.createTextNode(` ${nomeDe(x.jogador)} se sentiu ${HUMOR_ROTULOS[x.valor] ? HUMOR_ROTULOS[x.valor].toLowerCase() : ""}`));
      corpo.appendChild(pHist);
      if (x.nota) corpo.appendChild(el("p", "hist-sub", `“${x.nota}”`));
    } else if (e.tipo === "mural") {
      const b = el("button", "hist-mural"); b.type = "button";
      b.appendChild(miniatura(x, 72));
      b.setAttribute("aria-label", "Ver o desenho");
      b.addEventListener("click", () => verMural(x));
      li.insertBefore(b, null);
      corpo.appendChild(el("p", "hist-t", x.para == null ? "Desenho feito juntos" : `${nomeDe(x.de)} desenhou para ${nomeDe(x.para)}`));
      if (x.legenda) corpo.appendChild(el("p", "hist-sub", x.legenda));
    } else if (e.sub === "investigacao") {
      const c = (invCasos || []).find(k => k.id === x.caso);
      const t = c ? c.titulo : x.caso;
      const est = x.estado === "concluido" ? `${x.estrelas || 0} ${(x.estrelas || 0) === 1 ? "estrela" : "estrelas"}` : "Solução revelada";
      corpo.appendChild(el("p", "hist-t", `Investigação: ${t}`));
      corpo.appendChild(el("p", "hist-sub", est));
    } else {
      const j = x.jogadores || [], pts = (x.placar || []).map(p => p && p.pontos);
      corpo.appendChild(el("p", "hist-t", `Partida: ${j[0] || ""} ${pts[0] ?? ""} × ${pts[1] ?? ""} ${j[1] || ""}`));
      if (j[x.vencedor]) corpo.appendChild(el("p", "hist-sub", `Venceu ${j[x.vencedor]}`));
    }
    li.insertBefore(corpo, li.children[1] || null);
    return li;
  }
  function desenharLinhaTempo() {
    document.querySelectorAll("#histFiltro [data-f]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === filtroHist)));
    const todos = eventosHist().filter(e => filtroHist === "tudo" || e.tipo === filtroHist);
    const corte = somarDias(hojeISO(), -(diasHist - 1));
    const vis = todos.filter(e => e.dia >= corte);
    const box = $("linhaTempo"); box.textContent = "";
    let dia = null, ul = null;
    vis.forEach(e => {
      if (e.dia !== dia) {
        dia = e.dia;
        box.appendChild(el("h3", "hist-dia", rotuloDia(dia)));
        ul = el("ul", "hist-lista"); box.appendChild(ul);
      }
      ul.appendChild(itemHist(e));
    });
    $("linhaVazia").hidden = !!vis.length;
    $("linhaVazia").textContent = todos.length ? `Nada nos últimos ${diasHist} dias.` : "Nada por aqui ainda.";
    $("histMais").hidden = !todos.some(e => e.dia < corte);
  }
  // resumo do mês (sem ranking nem comparação entre os dois)
  function desenharResumoMes() {
    const mes = hojeISO().slice(0, 7), doMes = iso => iso && diaDe(iso).slice(0, 7) === mes;
    const m = Number(mes.slice(5));
    $("histMesTitulo").textContent = `Resumo de ${["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][m - 1]}`;
    const dg = dados.dengos.filter(d => doMes(d.criada_em) && d.status !== "cancelado" && !soSozinho(d));
    const indo = dg.filter(d => d.status === "indo").length;
    $("histMesDengos").textContent = `Dengos pedidos: ${dg.length} · atendidos com “Tô indo”: ${indo}`;
    $("histMesMural").textContent = `Desenhos trocados: ${dados.murais.filter(x => doMes(x.criada_em)).length}`;
    const nPart = partidasSala.filter(p => doMes(p.finalizada_em)).length;
    const nCasos = (invPartidas || []).filter(p => p.estado === "concluido" && p.caso !== "teste-biscoito" && doMes(p.concluida_em)).length;
    $("histMesPartidas").textContent = `Partidas: ${nPart}` + (nCasos ? ` · Casos resolvidos: ${nCasos}` : "");
  }
  // gráfico: últimos 7 dias, uma linha por pessoa na cor do avatar; dia sem registro fica em branco
  function desenharHumorSemana() {
    const svg = $("humorSemana"); svg.textContent = "";
    const hoje = hojeISO(), dias = [...Array(7)].map((_, i) => somarDias(hoje, i - 6));
    const X = i => 30 + i * 46, Y = v => 125 - (v - 1) * 27;
    [1, 2, 3, 4, 5].forEach(v => {
      svg.appendChild(svgEl("line", { x1: 22, x2: 312, y1: Y(v), y2: Y(v), class: "hs-grade" }));
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", `icones.svg#${HUMOR_ICONES[v] || "meh"}`);
      use.setAttribute("x", "2");
      use.setAttribute("y", String(Y(v) - 8));
      use.setAttribute("width", "16");
      use.setAttribute("height", "16");
      use.setAttribute("class", `icone hs-icone humor-${v}`);
      svg.appendChild(use);
    });
    dias.forEach((d, i) => {
      const [a, m, dd] = d.split("-").map(Number);
      svg.appendChild(svgEl("text", { x: X(i), y: 146, class: "hs-dia", "text-anchor": "middle" }, d === hoje ? "Hoje" : DIAS_SEM[new Date(Date.UTC(a, m - 1, dd)).getUTCDay()]));
    });
    const leg = $("humorLegenda"); leg.textContent = "";
    [0, 1].forEach(j => {
      if (!nomeDe(j)) return;
      const cor = avatarDe(j).cor, desloc = j === 0 ? -3 : 3;
      const vals = dias.map(d => { const h = humorDe(j, d); return h ? h.valor : null; });
      vals.forEach((v, i) => {
        if (v === null) return;
        if (i > 0 && vals[i - 1] !== null) svg.appendChild(svgEl("line", { x1: X(i - 1) + desloc, y1: Y(vals[i - 1]), x2: X(i) + desloc, y2: Y(v), stroke: cor, "stroke-width": 3, "stroke-linecap": "round" }));
      });
      vals.forEach((v, i) => { if (v !== null) svg.appendChild(svgEl("circle", { cx: X(i) + desloc, cy: Y(v), r: 5, fill: cor, class: "hs-ponto", "data-j": j, "data-dia": dias[i] })); });
      const s = el("span", "hs-leg"); const bola = el("i"); bola.style.background = cor;
      s.append(bola, document.createTextNode(nomeDe(j)));
      leg.appendChild(s);
    });
  }
  function desenharHistorico() {
    if (vista !== "vHistorico" || !estado || !estado.fixa) return;
    desenharResumoMes();
    desenharHumorSemana();
    desenharLinhaTempo();
  }

  // abre o Manual do outro numa parte (ex.: "O que me acalma")
  function abrirManualOutro(campo) {
    mostrarVista("vPerfil");
    const alvo = $("outro-" + campo) || $("manualOutro");
    if (alvo) { alvo.scrollIntoView({ block: "start" }); alvo.classList.add("destacado"); setTimeout(() => alvo.classList.remove("destacado"), 1600); }
  }

  // avatar: emoji do Manual (v7) ou as iniciais num círculo colorido
  const CORES_AVATAR = ["#5B4BDB", "#E0405F"];
  const PALETA_AVATAR = ["#5B4BDB", "#E0405F", "#FF8A3D", "#1FA37A", "#2E86DE", "#B04BDB", "#C98A00", "#4A4A68"];
  const EMOJIS_AVATAR = [];
  function avatarDe(i) {
    const m = manuais[i] || {};
    return {
      cor: PALETA_AVATAR.includes(m.avatarCor) ? m.avatarCor : CORES_AVATAR[i],
      foto: avatarFotos[i] || null,
      ilustracao: avatarIlustracoes[i] || null
    };
  }
  function iniciais(nome) {
    const p = (nome || "").trim().split(/\s+/).filter(Boolean);
    return ((p[0] || "?")[0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
  }
  function avatarEl(i, classe) {
    const a = avatarDe(i), ini = iniciais(nomeDe(i));
    const x = el("span", "avatar" + (classe ? " " + classe : ""));
    x.style.background = a.cor;
    if (a.foto) {
      const img = document.createElement("img");
      img.className = "avatar-img";
      img.alt = "";
      img.src = a.foto;
      img.addEventListener("error", () => { x.textContent = ini; });
      x.appendChild(img);
    } else if (a.ilustracao && window.LPAvatares) {
      const svg = window.LPAvatares.criarSvg(a.ilustracao, "avatar-svg");
      if (svg) x.appendChild(svg);
      else x.textContent = ini;
    } else {
      x.textContent = ini;
    }
    return x;
  }
  function saudacaoHora() {
    const h = new Date().getHours();
    return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  }
  function desenharCabecalho(e) {
    if ($("inicioData")) {
      const fmt = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
      $("inicioData").textContent = fmt.format(new Date());
    }
    $("ola").textContent = `${saudacaoHora()}, ${e.jogadores[eu] || ""}`;
    const outroNome = e.jogadores[1 - eu] || "";
    if ($("inicioPresenca")) {
      if (outroNome) {
        $("inicioPresenca").hidden = false;
        const online = presentes && presentes.has(1 - eu);
        $("inicioPresenca").classList.toggle("on", !!online);
        $("inicioPresenca").textContent = online ? `${outroNome} está no app agora` : outroNome;
      } else {
        $("inicioPresenca").hidden = true;
      }
    }
    if ($("paraOutroTitulo")) {
      $("paraOutroTitulo").textContent = outroNome ? `Para ${outroNome}` : "Para você";
    }
    if ($("inicioJogoInfo")) {
      const p0 = (e.pontos && e.pontos[0]) || 0, p1 = (e.pontos && e.pontos[1]) || 0;
      $("inicioJogoInfo").textContent = e.jogadores[1] ? `Placar ${p0} × ${p1} · rodada ${e.rodada || 1}` : "Abrir partida";
    }
    if ($("atalhoCampanha") && $("campanhaAbrir")) {
      $("atalhoCampanha").hidden = $("campanhaAbrir").hidden;
      if ($("inicioCampInfo")) $("inicioCampInfo").textContent = $("campanhaCapa") && $("campanhaCapa").textContent ? $("campanhaCapa").textContent : "Em andamento";
    }
    const box = $("avatares");
    box.textContent = "";
    box.append(avatarEl(eu));
    if (e.jogadores[1 - eu]) {
      const coracao = el("span", "coracao");
      coracao.appendChild(icone("heart", 16));
      box.append(coracao, avatarEl(1 - eu));
    }
    atualizarCartaoAgora();
  }
  function atualizarCartaoAgora() {
    const agoraBox = $("casaAgora");
    if (!agoraBox) return;
    if ($("pdForm") && $("pdPergunta") && $("casaPerguntaAgora")) {
      const temPerg = !$("pdForm").hidden && $("pdPergunta").textContent.trim().length > 0;
      $("casaPerguntaAgora").hidden = !temPerg;
      if (temPerg && $("pdPerguntaResumo")) $("pdPerguntaResumo").textContent = $("pdPergunta").textContent;
    }
    const prioridade = ["casaDiaRuim", "dengoRecebido", "casaCuidado", "casaClausulas", "casaEspelho", "casaRecado", "casaPerguntaAgora"];
    let vencedor = null;
    for (const id of prioridade) {
      const elSlot = $(id);
      if (elSlot && !elSlot.hidden) {
        if (!vencedor) vencedor = elSlot;
      }
    }
    for (const id of prioridade) {
      const elSlot = $(id);
      if (elSlot) elSlot.classList.toggle("agora-vencedor", elSlot === vencedor);
    }
    agoraBox.hidden = !vencedor;
  }
  (function iniciarAtalhosInicio() {
    if ($("atalhoPensei")) $("atalhoPensei").addEventListener("click", () => {
      const b = document.querySelector('#carinhoBotoes [data-carinho="pensei"]');
      if (b) b.click();
    });
    if ($("atalhoMaos")) $("atalhoMaos").addEventListener("click", () => {
      if (window.LPPresencaVD && typeof window.LPPresencaVD.abrirMaosJuntasAoVivo === "function") {
        window.LPPresencaVD.abrirMaosJuntasAoVivo();
        return;
      }
      if ($("tudoBox")) $("tudoBox").open = true;
      if ($("casaCarinhos")) $("casaCarinhos").scrollIntoView({ behavior: "smooth", block: "center" });
    });
    if ($("atalhoHumor")) $("atalhoHumor").addEventListener("click", () => {
      if ($("tudoBox")) $("tudoBox").open = true;
      if ($("casaHumor")) $("casaHumor").scrollIntoView({ behavior: "smooth", block: "center" });
    });
    if ($("pdAgoraAbrir")) $("pdAgoraAbrir").addEventListener("click", () => {
      if ($("tudoBox")) $("tudoBox").open = true;
      if ($("casaPergunta")) $("casaPergunta").scrollIntoView({ behavior: "smooth", block: "center" });
      if ($("pdResposta")) $("pdResposta").focus();
    });
    if ($("atalhoJogo")) $("atalhoJogo").addEventListener("click", () => {
      mostrarVista("jogo");
    });
    if ($("atalhoCampanha")) $("atalhoCampanha").addEventListener("click", () => {
      if ($("campanhaAbrir")) $("campanhaAbrir").click();
    });
    const obsAgora = new MutationObserver(() => atualizarCartaoAgora());
    ["casaDiaRuim", "dengoRecebido", "casaCuidado", "casaClausulas", "casaEspelho", "casaRecado", "pdForm"].forEach(id => {
      if ($(id)) obsAgora.observe($(id), { attributes: true, attributeFilter: ["hidden"] });
    });
  })();
  // as fases seguintes acrescentam cartões (envelopes, semana, cápsulas…)
  const extrasDaCasa = [];
  function desenharCasaExtras(e) { extrasDaCasa.forEach(f => f(e)); atualizarCartaoAgora(); }

  // Presence: cada aparelho anuncia { jogador, online_em } no canal da sala
  function sincronizarPresenca(c) {
    if (!canal || c !== codigo) return;
    const st = canal.presenceState() || {};
    const agora = new Set();
    Object.values(st).forEach(lista => (lista || []).forEach(p => { if (p && (p.jogador === 0 || p.jogador === 1)) agora.add(p.jogador); }));
    const outro = 1 - eu;
    const chegou = !presentes.has(outro) && agora.has(outro);
    const juntosAntes = presentes.has(0) && presentes.has(1);
    presentes = agora;
    if (!juntosAntes && agora.has(0) && agora.has(1)) talvezJuntos();   // v6: "Vocês estão juntos agora"
    if (chegou && presencaPronta) vibrar([60, 40, 60]);   // a outra pessoa entrou na sala
    presencaPronta = true;
    desenharPresenca();
    presencaMudou.forEach(f => f());
    if (vista === "vMural") desenharMuralEstado();
    if (!agora.has(outro)) { esconderConvite(); if (muralJuntos && muralOutroNoJuntos) { muralOutroNoJuntos = false; desenharMuralEstado(); } }
  }
  const presencaMudou = [];   // envelopes e desafio surpresa escutam aqui
  const ambosPresentes = () => presentes.has(0) && presentes.has(1);

  function desenharPresenca() {
    const el = $("presenca");
    const nome = estado && estado.jogadores[1 - eu];
    el.hidden = !nome;
    if (!nome) return;
    const on = presentes.has(1 - eu);
    const visto = !on && vistos[1 - eu] ? quandoVisto(vistos[1 - eu]) : null;
    el.textContent = on ? `${nome} está aqui agora` : `${nome} está fora` + (visto ? ` · visto por último ${visto}` : "");
    el.classList.toggle("on", on);
  }

  // ---------- tabelas da v5 (só em sala fixa): carga, Realtime e redesenho ----------
  const TABELAS_V5 = {
    envelopes: "criada_em", capsulas: "criada_em", apostas: "criada_em", observacoes: "confirmada_em", momentos: "criada_em", conquistas: "desbloqueada_em",
    carinhos: "criada_em", marcos: "data", motivos: "criada_em", abra_quando: "criada_em", respostas_dia: "dia",
    dengos: "criada_em", murais: "criada_em"
  };
  const LIMITE_TABELA = { carinhos: 500, respostas_dia: 1000, dengos: 500, murais: 200 };   // tabelas que crescem sem parar: só as linhas mais novas
  const aoCarregar = {};                     // tabela -> fn() depois da primeira carga
  const dados = {};
  Object.keys(TABELAS_V5).forEach(t => { dados[t] = []; });
  const aoMudar = {};                 // tabela -> [fn(evento, linha, antes)]
  const aoDesenhar = {};              // tabela -> [fn()]
  const escutar = (t, f) => (aoMudar[t] = aoMudar[t] || []).push(f);
  const redesenhar = (t, f) => (aoDesenhar[t] = aoDesenhar[t] || []).push(f);
  const redesenharV5 = t => { (aoDesenhar[t] || []).forEach(f => f()); if (estado) desenharCasa(estado); };
  // v7: pedir dengo
  escutar("dengos", (ev, row, antes) => {
    // pedido novo para mim: vibra
    if (ev === "INSERT" && !antes && row.de === 1 - eu && row.status === "pendente") vibrar([100, 50, 100, 50, 200]);
    // a resposta ao meu pedido chegou
    if (ev !== "DELETE" && row.de === eu && antes && antes.status === "pendente" && (row.status === "indo" || row.status === "nao_consigo")) vibrar([60, 40, 60]);
  });
  redesenhar("dengos", desenharDengo);
  manualMudouFns.push(desenharDengo);
  manualMudouFns.push(() => desenharHumor());
  redesenhar("murais", () => { desenharMuralInicio(); desenharGaleria(); desenharHistorico(); });
  redesenhar("dengos", desenharHistorico);
  humorMudouFns.push(desenharHistorico);
  manualMudouFns.push(desenharHistorico);

  // ---------- guia de posições (só texto, sem imagens) ----------
  // posicoes: o guia (só leitura); marcasPos: marcas do casal nesta sala { posicao_id, marca, link }
  let posicoes = [], marcasPos = [];
  let posModo = null;   // null (guia) | "cardapio"
  const POS_DIF = { facil: "Fácil", media: "Média", dificil: "Difícil" };
  const POS_CLIMA = { romantica: "Romântica", intensa: "Intensa", aventura: "Aventura" };
  const POS_MARCAS = [["favorita", "Favorita"], ["testar", "Queremos testar"], ["feita", "Já fizemos"]];
  const MAX_CARDAPIO = 5;
  const RE_POSICAO = /posi[çc](ão|ao|ões|oes)/i;
  const RE_CARDAPIO = /card[áa]pio|posi[çc](ões|oes)/i;

  // só aparece com Picante ou Pesado ativos, e só as posições dos níveis ativos
  const niveisGuia = e => (e && e.niveis || []).filter(n => n === "picante" || n === "pesado");
  const ORDEM_DIF = ["facil", "media", "dificil"];
  const posicoesDoNivel = e => {
    const ns = niveisGuia(e), c = config.posicoes;
    return posicoes.filter(p => ns.includes(p.nivel) && permitido("posicoes", p.nivel) && c.climas.includes(p.clima)
      && ORDEM_DIF.indexOf(p.dificuldade) <= ORDEM_DIF.indexOf(c.dificuldadeMax));
  };
  const guiaDisponivel = e => !!(e && permitido("posicoes") && niveisGuia(e).length && posicoesDoNivel(e).length);
  const marcaPos = (id, m) => marcasPos.find(x => x.posicao_id === id && x.marca === m);
  const linkPos = id => { const x = marcasPos.find(y => y.posicao_id === id && y.link); return x ? x.link : null; };

  async function carregarPosicoes(c) {
    const [g, m] = await Promise.all([
      sb.from("posicoes").select("id, nome, descricao, dificuldade, clima, nivel").eq("ativa", true).order("nome", { ascending: true }),
      sb.from("posicoes_marcadas").select("posicao_id, marca, link, sala").eq("sala", c)
    ]);
    if (c !== codigo) return;
    posicoes = g.error || !g.data ? [] : g.data;
    marcasPos = m.error || !m.data ? [] : m.data;
    desenharPosicoes();
  }

  function comPosicoes(ch, c) {
    const mudou = (ev, row) => {
      if (!row || row.sala !== codigo) return;
      marcasPos = marcasPos.filter(x => !(x.posicao_id === row.posicao_id && x.marca === row.marca));
      if (ev !== "DELETE") marcasPos.push({ posicao_id: row.posicao_id, marca: row.marca, link: row.link || null, sala: row.sala });
      desenharPosicoes();
    };
    return ch
      .on("postgres_changes", { event: "*", schema: "public", table: "posicoes_marcadas", filter: `sala=eq.${c}` }, p => mudou(p.eventType, p.eventType === "DELETE" ? p.old : p.new))
      // DELETE não é filtrável: a linha antiga vem inteira (replica identity full) e traz a sala
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "posicoes_marcadas" }, p => mudou("DELETE", p.old));
  }

  async function marcarPosicao(p, m) {
    const tinha = marcaPos(p.id, m);
    const link = linkPos(p.id);
    const { error } = tinha
      ? await sb.from("posicoes_marcadas").delete().eq("sala", codigo).eq("posicao_id", p.id).eq("marca", m)
      : await sb.from("posicoes_marcadas").insert({ sala: codigo, posicao_id: p.id, marca: m, link });
    if (error && error.code !== "23505") return erro("erroPosicoes", "Não consegui salvar a marca. Confira a internet e tente de novo.");
    erro("erroPosicoes", "");
    marcasPos = marcasPos.filter(x => !(x.posicao_id === p.id && x.marca === m));
    if (!tinha) marcasPos.push({ posicao_id: p.id, marca: m, link, sala: codigo });
    desenharPosicoes();
  }

  // link externo escolhido pelo casal: guardado nas marcas da posição, abre fora do app
  async function referenciaPosicao(p) {
    const atual = linkPos(p.id) || "";
    const r = await perguntar(`Link de referência para "${p.nome}" (começando com https://). Deixe vazio para tirar.`, { campo: atual, ok: "Salvar" });
    if (r === null) return;
    const link = r.trim();
    if (link && (!/^https:\/\/\S+$/.test(link) || link.length > 500)) return erro("erroPosicoes", "O link precisa começar com https://");
    const { error } = await sb.from("posicoes_marcadas").update({ link: link || null }).eq("sala", codigo).eq("posicao_id", p.id);
    if (error) return erro("erroPosicoes", "Não consegui salvar o link. Confira a internet e tente de novo.");
    erro("erroPosicoes", "");
    marcasPos.forEach(x => { if (x.posicao_id === p.id) x.link = link || null; });
    desenharPosicoes();
  }

  function filtradas() {
    const d = $("posFiltroDif").value, c = $("posFiltroClima").value, m = $("posFiltroMarca").value;
    return posicoesDoNivel(estado).filter(p => (!d || p.dificuldade === d) && (!c || p.clima === c) && (!m || marcaPos(p.id, m)));
  }

  // sortear e escolher: vão para estado.posicao e aparecem nos dois aparelhos
  function definirPosicao(p, modo) {
    if (!estado || !p) return;
    gravarFresco(n => {
      n.posicao = { id: p.id, nome: p.nome, descricao: p.descricao, por: eu, modo, chave: n.carta ? n.carta.chave : null };
      n.aviso = novoAviso(`${n.jogadores[eu]} ${modo === "escolheu" ? "escolheu" : "sorteou"}: ${p.nome}`);
    });
  }
  function sortearPosicao() {
    const lista = filtradas();
    if (!lista.length) return erro("erroPosicoes", "Nenhuma posição com esses filtros.");
    erro("erroPosicoes", "");
    definirPosicao(lista[Math.floor(Math.random() * lista.length)], "sorteou");
  }

  // cardápio: até 5 posições para a carta na mesa
  const cardapioAtual = e => e && e.cardapio && e.carta && e.cardapio.chave === e.carta.chave ? e.cardapio : null;
  function alternarCardapio(p) {
    if (!estado || !estado.carta) return;
    gravarFresco(n => {
      if (!n.carta) return;
      const c = n.cardapio && n.cardapio.chave === n.carta.chave ? n.cardapio : { chave: n.carta.chave, itens: [], por: eu, guardado: false };
      if (c.itens.some(x => x.id === p.id)) c.itens = c.itens.filter(x => x.id !== p.id);
      else if (c.itens.length < MAX_CARDAPIO) c.itens.push({ id: p.id, nome: p.nome });
      c.guardado = false;
      n.cardapio = c;
    });
  }
  async function guardarCardapio() {
    const c = cardapioAtual(estado);
    if (!c || !c.itens.length || c.guardado) return;
    $("posGuardar").disabled = true;
    const { data, error } = await sb.from("cofre")
      .insert({ sala: codigo, carta: estado.carta.texto.slice(0, 280), nota: ("Cardápio: " + c.itens.map(x => x.nome).join(" · ")).slice(0, 500), autor: (estado.jogadores[eu] || "").trim().slice(0, 20) })
      .select("*").single();
    $("posGuardar").disabled = false;
    if (error) return erro("erroJogo", /limite/.test(error.message || "") ? "O cofre desta sala chegou a 300 itens." : "Não consegui guardar. Confira a internet e tente de novo.");
    juntarCofre(data);
    gravarFresco(n => { if (n.cardapio && n.cardapio.chave === c.chave) n.cardapio.guardado = true; n.aviso = novoAviso(`${n.jogadores[eu]} guardou o cardápio no cofre`); });
  }

  function abrirGuia(modo) {
    if (!guiaDisponivel(estado)) return;
    posModo = modo === "cardapio" && estado.carta ? "cardapio" : null;
    erro("erroPosicoes", "");
    if (!$("dlgPosicoes").open) $("dlgPosicoes").showModal();
    desenharPosicoes();
  }

  function desenharPosicoes() {
    if (!estado) return;
    const e = estado, disp = guiaDisponivel(e);
    // botões fora do guia
    $("cardPosicoes").hidden = !e.fixa || !disp;
    $("abrirPosicoesSala").hidden = !!e.fixa || !disp;
    desenharPosCarta(e);
    if (!$("dlgPosicoes").open) return;
    if (!disp) { $("dlgPosicoes").close(); return; }
    const cardapio = posModo === "cardapio" ? cardapioAtual(e) : null;
    $("posCardapioBarra").hidden = posModo !== "cardapio";
    $("posCardapioConta").textContent = `Cardápio: ${cardapio ? cardapio.itens.length : 0}/${MAX_CARDAPIO}`;
    const r = e.posicao;
    $("posResultado").hidden = !r;
    $("posResultado").textContent = r ? `${nomeDe(r.por)} ${r.modo === "escolheu" ? "escolheu" : "sorteou"}: ${r.nome}` : "";
    const lista = filtradas();
    $("posVazio").hidden = !!lista.length;
    const ul = $("posLista");
    ul.textContent = "";
    lista.forEach(p => {
      const li = el("li", "pos-card");
      li.appendChild(el("h3", "", p.nome));
      li.appendChild(el("p", "pos-desc", p.descricao));
      const selos = el("div", "pos-selos");
      selos.append(el("span", "selo-pos", POS_DIF[p.dificuldade] || p.dificuldade), el("span", "selo-pos", POS_CLIMA[p.clima] || p.clima), el("span", "selo-pos nivel", LEVEL_NAMES[p.nivel] || p.nivel));
      li.appendChild(selos);
      const marcas = el("div", "pos-marcas");
      POS_MARCAS.forEach(([m, rot]) => {
        const b = el("button", "", rot); b.type = "button";
        b.setAttribute("aria-pressed", String(!!marcaPos(p.id, m)));
        b.addEventListener("click", () => marcarPosicao(p, m));
        marcas.appendChild(b);
      });
      li.appendChild(marcas);
      const acoes = el("div", "pos-acoes");
      const esc = el("button", "secondary", juntos() ? "Fazer agora" : "Escolher esta"); esc.type = "button";
      esc.addEventListener("click", () => definirPosicao(p, "escolheu"));
      acoes.appendChild(esc);
      if (posModo === "cardapio") {
        const no = !!(cardapio && cardapio.itens.some(x => x.id === p.id));
        const b = el("button", "secondary", no ? "No cardápio" : "＋ Cardápio"); b.type = "button";
        b.setAttribute("aria-pressed", String(no));
        b.disabled = !no && !!cardapio && cardapio.itens.length >= MAX_CARDAPIO;
        b.addEventListener("click", () => alternarCardapio(p));
        acoes.appendChild(b);
      }
      if (marcasPos.some(x => x.posicao_id === p.id)) {
        const ref = el("button", "linkbtn", "Referência"); ref.type = "button";
        ref.addEventListener("click", () => referenciaPosicao(p));
        acoes.appendChild(ref);
        const link = linkPos(p.id);
        if (link) {
          const a = el("a", "pos-link", "Abrir referência");
          a.href = link; a.target = "_blank"; a.rel = "noopener noreferrer";
          acoes.appendChild(a);
        }
      }
      li.appendChild(acoes);
      ul.appendChild(li);
    });
  }

  // embaixo da carta: botões do guia, posição sorteada/escolhida e cardápio
  function desenharPosCarta(e) {
    const c = e && e.carta, disp = guiaDisponivel(e);
    const falaPosicao = !!(c && c.texto && disp && RE_POSICAO.test(c.texto));
    const r = e && e.posicao && c && e.posicao.chave === c.chave ? e.posicao : null;
    const cardapio = cardapioAtual(e);
    $("posCarta").hidden = !falaPosicao && !r && !cardapio;
    $("abrirPosicoes").hidden = !falaPosicao;
    $("montarCardapio").hidden = !(falaPosicao && RE_CARDAPIO.test(c.texto));
    $("posEscolhida").hidden = !r;
    $("posEscolhida").textContent = r ? `${nomeDe(r.por)} ${r.modo === "escolheu" ? "escolheu" : "sorteou"}: ${r.nome}` : "";
    $("posCardapio").hidden = !cardapio || !cardapio.itens.length;
    const ul = $("posCardapioLista");
    ul.textContent = "";
    if (cardapio) cardapio.itens.forEach(x => ul.appendChild(el("li", "", x.nome)));
    $("posGuardar").disabled = !!(cardapio && cardapio.guardado);
    $("posGuardar").textContent = cardapio && cardapio.guardado ? "Guardado no cofre" : "Guardar para o reencontro";
  }

  // ---------- guia de poses para fotos e vídeos (só texto; ícones opcionais em icones/poses/) ----------
  // O app não recebe, não guarda e não envia fotos ou vídeos: tudo continua no WhatsApp.
  let poses = [];
  let poseTeto = null;   // aberto por uma carta: nível máximo que ela permite
  const POSE_NIVEIS = ["leve", "picante", "pesado"];
  const POSE_ENQ = { close: "Close", meio: "Meio corpo", inteiro: "Corpo inteiro", espelho: "Espelho", silhueta: "Silhueta" };
  const RE_POSE = /foto|v[íi]deo|nude|selfie/i;
  const tetoDaCarta = n => (n === "pesado" ? "pesado" : n === "picante" ? "picante" : "leve");
  const pedeFotoOuVideo = c => !!(c && c.texto && permitido("poses") && !juntos() && (c.midia === "foto" || c.midia === "video" || RE_POSE.test(c.texto)));
  const formatoDaCarta = c => (config.poses.video && (c.midia === "video" || (c.midia !== "foto" && /v[íi]deo/i.test(c.texto))) ? "video" : "foto");
  // teto das poses na sala (romântico e criativo valem como Leve)
  const tetoPoses = () => tetoDaCarta(efetivo("poses"));

  async function carregarPoses(c) {
    const { data, error } = await sb.from("poses").select("id, nome, como, tipo, nivel, enquadramento, icone").eq("ativa", true).order("nome", { ascending: true });
    if (c !== codigo) return;
    poses = error || !data ? [] : data;
    if (estado) desenharPoses();
  }

  function abrirPoses(daCarta) {
    const c = estado && estado.carta;
    poseTeto = daCarta && c ? tetoDaCarta(c.nivel) : tetoPoses();
    if (POSE_NIVEIS.indexOf(poseTeto) > POSE_NIVEIS.indexOf(tetoPoses())) poseTeto = tetoPoses();
    [...$("poseFiltroTipo").options].forEach(o => { const pode = o.value === "foto" || config.poses.video; o.hidden = !pode; o.disabled = !pode; });
    const sel = $("poseFiltroNivel");
    [...sel.options].forEach(o => { o.disabled = !!poseTeto && POSE_NIVEIS.indexOf(o.value) > POSE_NIVEIS.indexOf(poseTeto); });
    if (daCarta && c) { $("poseFiltroTipo").value = formatoDaCarta(c); sel.value = poseTeto; }
    else if (!sel.value || sel.options[sel.selectedIndex].disabled) sel.value = poseTeto;
    if (!config.poses.video) $("poseFiltroTipo").value = "foto";
    $("poseFiltroEnq").value = "";
    $("poseCuidados").open = false;
    erro("erroPoses", "");
    if (iaPose) iaPose.limpar();
    if (!$("dlgPoses").open) $("dlgPoses").showModal();
    desenharPoses();
  }

  function posesFiltradas() {
    const t = $("poseFiltroTipo").value, e = $("poseFiltroEnq").value;
    const ate = POSE_NIVEIS.indexOf(poseTeto && POSE_NIVEIS.indexOf($("poseFiltroNivel").value) > POSE_NIVEIS.indexOf(poseTeto) ? poseTeto : $("poseFiltroNivel").value);
    return poses.filter(p => (!t || p.tipo === t) && POSE_NIVEIS.indexOf(p.nivel) <= ate && (!e || p.enquadramento === e)
      && permitido("poses", p.nivel) && (config.poses.video || p.tipo !== "video"));
  }

  // sortear e "Usar esta": estado.pose aparece embaixo da carta nos dois aparelhos
  function usarPose(p) {
    if (!estado || !p) return;
    gravarFresco(n => {
      n.pose = { id: p.id || null, nome: String(p.nome).slice(0, 60), como: String(p.como).slice(0, 300), por: eu, chave: n.carta ? n.carta.chave : null };
      n.aviso = novoAviso(`${n.jogadores[eu]} sugeriu a pose: ${n.pose.nome}`);
    });
  }
  function sortearPose() {
    const lista = posesFiltradas();
    if (!lista.length) return erro("erroPoses", "Nenhuma pose com esses filtros.");
    erro("erroPoses", "");
    usarPose(lista[Math.floor(Math.random() * lista.length)]);
  }

  function cartaoPose(p, ia) {
    const li = el("li", "pos-card pose-card");
    const topo = el("div", "pose-topo");
    if (p.icone && /^[a-z0-9-]+\.(svg|png)$/.test(p.icone)) {
      const img = el("img", "pose-icone");
      img.src = "icones/poses/" + p.icone; img.alt = p.nome; img.loading = "lazy"; img.width = 56; img.height = 56;
      topo.appendChild(img);
    }
    topo.appendChild(el("h3", "", p.nome));
    li.appendChild(topo);
    li.appendChild(el("p", "pos-desc", p.como));
    const selos = el("div", "pos-selos");
    if (ia) selos.appendChild(el("span", "selo-pos ia", "IA"));
    selos.appendChild(el("span", "selo-pos", POSE_ENQ[p.enquadramento] || p.enquadramento));
    if (p.tipo) selos.appendChild(el("span", "selo-pos", p.tipo === "video" ? "Vídeo" : "Foto"));
    if (p.nivel) selos.appendChild(el("span", "selo-pos nivel", LEVEL_NAMES[p.nivel] || p.nivel));
    li.appendChild(selos);
    const acoes = el("div", "pos-acoes");
    const b = el("button", "secondary", "Usar esta"); b.type = "button";
    b.addEventListener("click", () => usarPose(p));
    acoes.appendChild(b);
    li.appendChild(acoes);
    return li;
  }

  function desenharPoses() {
    if (!estado) return;
    $("cardPoses").hidden = !estado.fixa || !poses.length || !permitido("poses") || juntos();
    desenharPoseCarta(estado);
    if (!$("dlgPoses").open) return;
    const r = estado.pose;
    $("poseResultado").hidden = !r;
    $("poseResultado").textContent = r ? `${nomeDe(r.por)} sugeriu a pose: ${r.nome}` : "";
    const lista = posesFiltradas();
    $("poseVazio").hidden = !!lista.length;
    const ul = $("poseLista");
    ul.textContent = "";
    lista.forEach(p => ul.appendChild(cartaoPose(p, false)));
  }

  function desenharPoseCarta(e) {
    const c = e && e.carta;
    const pede = pedeFotoOuVideo(c) && poses.length > 0;
    const r = e && e.pose && c && e.pose.chave === c.chave ? e.pose : null;
    $("poseCarta").hidden = !pede && !r;
    $("abrirPoses").hidden = !pede;
    $("poseEscolhida").hidden = !r;
    $("poseEscolhida").textContent = r ? `${nomeDe(r.por)} sugeriu a pose: ${r.nome}` : "";
    $("poseComo").hidden = !r;
    $("poseComo").textContent = r ? r.como : "";
  }
  // Ideias da IA no guia de poses: sugestões só na tela (somem ao fechar), "Usar esta" grava em estado.pose
  let iaPose = null;
  function painelIAPose() {
    let pedido = 0;
    const api = {
      limpar() {
        pedido++;
        $("poseIaBotao").hidden = !(estado && estado.fixa && permitido("ia") && config.ia.poses);
        $("poseIaPainel").hidden = true;
        $("poseIaTema").value = "";
        $("poseIaStatus").textContent = "";
        $("poseIaLista").textContent = "";
        $("poseIaGerar").textContent = "Gerar";
        $("poseIaGerar").disabled = false;
      }
    };
    $("poseIaBotao").addEventListener("click", () => { $("poseIaPainel").hidden = !$("poseIaPainel").hidden; });
    $("poseIaGerar").addEventListener("click", async () => {
      if (!estado || !estado.fixa) return;
      const formato = $("poseFiltroTipo").value || "foto";
      const escolhido = $("poseFiltroNivel").value;
      const nivel = poseTeto && POSE_NIVEIS.indexOf(escolhido) > POSE_NIVEIS.indexOf(poseTeto) ? poseTeto : escolhido;
      const tema = $("poseIaTema").value.replace(/[\r\n]+/g, " ").trim().slice(0, 60);
      const meu = ++pedido;
      $("poseIaGerar").disabled = true;
      $("poseIaStatus").textContent = "Pensando…";
      $("poseIaLista").textContent = "";
      const r = await gerarIdeias("pose", nivel, tema, { formato });
      if (meu !== pedido) return;
      $("poseIaGerar").disabled = false;
      if (typeof r.usadasHoje === "number" && typeof r.limite === "number") $("poseIaUso").textContent = `${r.usadasHoje} de ${r.limite} hoje`;
      const lista = Array.isArray(r.poses) ? r.poses.filter(p => p && typeof p.nome === "string" && typeof p.como === "string" && p.nome.trim()) : [];
      if (r.erro || !lista.length) { $("poseIaStatus").textContent = IA_ERROS[r.erro] || IA_ERROS.falha; return; }
      $("poseIaStatus").textContent = "";
      $("poseIaGerar").textContent = "Gerar outras";
      lista.forEach(p => $("poseIaLista").appendChild(cartaoPose({ nome: p.nome.slice(0, 40), como: p.como.slice(0, 200), enquadramento: POSE_ENQ[p.enquadramento] ? p.enquadramento : "meio", tipo: formato, nivel }, true)));
    });
    return api;
  }

  function comTabelasV5(ch, c) {
    ch = comPosicoes(ch, c);
    ch = comNossas(ch, c);
    Object.keys(TABELAS_V5).forEach(t => {
      ch = ch
        .on("postgres_changes", { event: "*", schema: "public", table: t, filter: `sala=eq.${c}` },
          p => linhaV5(t, p.eventType, p.eventType === "DELETE" ? p.old : p.new))
        // DELETE não é filtrável no Realtime: tira pelo id (linhas de outras salas não estão na lista)
        .on("postgres_changes", { event: "DELETE", schema: "public", table: t }, p => linhaV5(t, "DELETE", p.old));
    });
    return ch;
  }

  async function carregarTabela(t, c) {
    const lim = LIMITE_TABELA[t];
    let q = sb.from(t).select("*").eq("sala", c).order(TABELAS_V5[t], { ascending: !lim });
    if (lim) q = q.limit(lim);
    const { data, error } = await q;
    if (c !== codigo) return;
    dados[t] = error || !data ? [] : (lim ? data.reverse() : data);
    if (aoCarregar[t]) aoCarregar[t]();
    redesenharV5(t);
  }

  function carregarV5(c) { Object.keys(TABELAS_V5).forEach(t => carregarTabela(t, c)); }

  function linhaV5(t, ev, row) {
    if (!row || !row.id) return;
    const i = dados[t].findIndex(x => x.id === row.id);
    const antes = i >= 0 ? { ...dados[t][i] } : null;
    if (ev === "DELETE") {
      if (i < 0) return;
      dados[t].splice(i, 1);
    } else {
      if (row.sala !== codigo) return;
      if (i >= 0) dados[t][i] = { ...dados[t][i], ...row }; else dados[t].push(row);
    }
    (aoMudar[t] || []).forEach(f => f(ev, row, antes));
    redesenharV5(t);
  }

  const nomeDe = i => (estado && estado.jogadores[i]) || "";
  const dataCurta = iso => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  function el(tag, classe, texto) { const x = document.createElement(tag); if (classe) x.className = classe; if (texto !== undefined) x.textContent = texto; return x; }

  // ---------- envelopes ----------
  const envelopesAnimados = new Set();
  const surpresasEmAndamento = new Set();

  function contarEnvelopes() { return dados.envelopes.filter(x => !x.aberto_em).length; }

  function desenharEnvelopes() {
    if (!estado || !estado.fixa) return;
    const outro = 1 - eu, nOutro = nomeDe(outro);
    const fechados = dados.envelopes.filter(x => !x.aberto_em);
    const abertos = dados.envelopes.filter(x => x.aberto_em).sort((a, b) => (a.aberto_em < b.aberto_em ? 1 : -1));
    $("envVazio").hidden = fechados.length > 0;
    const ul = $("listaEnvFechados");
    ul.textContent = "";
    fechados.forEach(x => {
      const li = el("li");
      const info = el("div", "info");
      const meu = x.de === eu;
      const nivel = x.nivel ? ` · ${LEVEL_NAMES[x.nivel]}` : "";
      if (meu) {
        info.append(el("span", "tag", x.tipo === "mensagem" ? `Mensagem para ${nOutro}` : `Desafio surpresa para ${nOutro}${nivel}`),
          el("span", "t", x.texto), el("span", "autor", `escrito em ${dataCurta(x.criada_em)} · só você vê o texto`));
      } else {
        info.append(el("span", "tag", x.tipo === "mensagem" ? `1 envelope de ${nomeDe(x.de)}` : `1 desafio surpresa de ${nomeDe(x.de)}`),
          el("span", "autor", x.tipo === "mensagem" ? `chegou em ${dataCurta(x.criada_em)}`
            : "Vai aparecer como a sua primeira carta na próxima partida com vocês dois aqui."));
      }
      const acoes = el("div", "acoes");
      if (x.tipo === "mensagem") {
        const juntos = ambosPresentes();
        const b = el("button", "secondary abrir-env", juntos ? "Abrir juntos" : `Espere ${nOutro} entrar para abrir`);
        b.type = "button";
        b.disabled = !juntos;
        b.addEventListener("click", () => abrirEnvelope(x));
        acoes.appendChild(b);
      }
      if (meu) {
        const ap = el("button", "linkbtn", "Apagar");
        ap.type = "button";
        ap.addEventListener("click", () => apagarEnvelope(x));
        acoes.appendChild(ap);
      }
      li.append(info, acoes);
      ul.appendChild(li);
    });
    $("envAbertosQtd").textContent = abertos.length ? `(${abertos.length})` : "";
    const ua = $("listaEnvAbertos");
    ua.textContent = "";
    abertos.forEach(x => {
      const li = el("li");
      const info = el("div", "info");
      info.append(el("span", "tag", (x.tipo === "mensagem" ? `De ${nomeDe(x.de)}` : `Desafio surpresa de ${nomeDe(x.de)}`) + ` · aberto em ${dataCurta(x.aberto_em)}`),
        el("span", "t", x.texto));
      li.appendChild(info);
      ua.appendChild(li);
    });
  }

  function abrirNovoEnvelope() {
    if (!estado || !estado.fixa) return;
    $("formEnvelope").reset();
    tipoDoEnvelope();
    iaEnvelope.preparar();
    erro("erroEnvelope", "");
    $("envContador").textContent = "0/500";
    $("dlgEnvelope").showModal();
  }

  // Sugerir: desafio do banco (com o peso do baralho) no campo; na mensagem, só uma ideia acima do campo
  const sugeridas = { desafio: [], ideia_mensagem: [] };
  let iaCarta = null, iaEnvelope = null;   // últimas 5 de cada, para não repetir
  function tipoDoEnvelope() {
    const desafio = document.querySelector('input[name="envTipo"]:checked').value === "desafio";
    $("envNivelRotulo").textContent = desafio ? "Nível do desafio" : "Nível da sugestão";
    limitarSelectNiveis($("envNivel"), v => (desafio ? permitido("envelopes", v) : permitido("nivel", v)));
    $("envIdeia").hidden = true;
    $("envIdeia").textContent = "";
  }
  function sugerirEnvelope() {
    const desafio = document.querySelector('input[name="envTipo"]:checked').value === "desafio";
    const tipo = desafio ? "desafio" : "ideia_mensagem";
    const nivel = !desafio && $("envNivel").value === "romantico" ? "leve" : $("envNivel").value;
    const pool = filtrarBaralho(cartas.filter(c => c.tipo === tipo && c.nivel === nivel && cartaPermitida(c) && foraDoJuntos(c)));
    if (!pool.length) return erro("erroEnvelope", desafio ? "Não há desafios desse nível." : "Ainda não há ideias desse nível.");
    erro("erroEnvelope", "");
    const recentes = sugeridas[tipo];
    const livres = pool.filter(c => !recentes.includes(c.id));
    const c = sorteioComPeso(livres.length ? livres : pool);
    recentes.push(c.id);
    if (recentes.length > 5) recentes.shift();
    if (desafio) {
      $("envTexto").value = c.texto.slice(0, 500);
      $("envContador").textContent = `${$("envTexto").value.length}/500`;
    } else {
      $("envIdeia").textContent = `Ideia: ${c.texto}`;
      $("envIdeia").hidden = false;
    }
  }

  async function salvarEnvelope(ev) {
    ev.preventDefault();
    const tipo = document.querySelector('input[name="envTipo"]:checked').value;
    const texto = $("envTexto").value.trim().slice(0, 500);
    if (texto.length < 3) return erro("erroEnvelope", "Escreva pelo menos 3 letras.");
    if (tipo === "desafio" && !permitido("envelopes", $("envNivel").value)) return erro("erroEnvelope", "Escolha outro nível.");
    const linha = { sala: codigo, tipo, de: eu, texto, nivel: tipo === "desafio" ? $("envNivel").value : null };
    $("salvarEnvelope").disabled = true;
    const { data, error } = await sb.from("envelopes").insert(linha).select("*").single();
    $("salvarEnvelope").disabled = false;
    if (error) return erro("erroEnvelope", "Não consegui guardar o envelope. Confira a internet e tente de novo.");
    linhaV5("envelopes", "INSERT", data);
    dispararPush(
      "envelope",
      tipo === "mensagem" ? `Novo envelope de ${nomeDe(eu)}` : `Desafio surpresa de ${nomeDe(eu)}`,
      tipo === "mensagem" ? "Entrem juntos na sala para romper o lacre." : "Vai aparecer como sua primeira carta na próxima partida."
    );
    $("dlgEnvelope").close();
  }

  async function apagarEnvelope(x) {
    if (x.aberto_em || x.de !== eu || !await perguntar("Apagar este envelope? Ele ainda não foi aberto.")) return;
    const { error } = await sb.from("envelopes").delete().eq("id", x.id);
    if (error) return erro("erroJogo", "Não consegui apagar o envelope. Confira a internet e tente de novo.");
    linhaV5("envelopes", "DELETE", { id: x.id });
  }

  // "Abrir juntos": só com os dois na sala; quem tocar rompe o lacre e abre para os dois
  async function abrirEnvelope(x) {
    if (!ambosPresentes() || x.aberto_em) return;
    if (window.LPLacre && typeof window.LPLacre.pedirAbertura === "function") {
      const ok = await window.LPLacre.pedirAbertura({
        tipo: "envelope",
        cabecalho: "Abrir juntos",
        titulo: `Envelope de ${nomeDe(x.de)}`,
        subtitulo: "Os dois estão aqui. Deslize o selo de lacre para abrir a carta ao mesmo tempo.",
        acaoRotulo: "Deslize o lacre para abrir"
      });
      if (!ok) return;
    }
    const agora = new Date().toISOString();
    const { data, error } = await sb.from("envelopes").update({ aberto_em: agora }).eq("id", x.id).select("*").single();
    if (error) return erro("erroJogo", "Não consegui abrir o envelope. Confira a internet e tente de novo.");
    linhaV5("envelopes", "UPDATE", data || { ...x, aberto_em: agora });
    depoisDeAcao();
  }

  // envelope de mensagem que acabou de abrir: animação nos dois aparelhos
  escutar("envelopes", (ev, row, antes) => {
    if (ev !== "UPDATE" || row.tipo !== "mensagem" || !row.aberto_em || (antes && antes.aberto_em) || envelopesAnimados.has(row.id)) return;
    envelopesAnimados.add(row.id);
    $("envAbrindoDe").textContent = `De ${nomeDe(row.de)} para ${nomeDe(1 - row.de)}`;
    $("envAbrindoTexto").textContent = row.texto;
    const ov = $("envAbrindo");
    ov.hidden = false;
    ov.classList.remove("anima"); void ov.offsetWidth; ov.classList.add("anima");
    if (window.LPSensorial) window.LPSensorial.som("lacre");
    vibrar([80, 40, 80]);
  });

  // Desafio surpresa: vira a primeira carta da próxima vez de quem recebe (quando a vez chega), com os dois presentes
  async function talvezSurpresa() {
    const e = estado;
    if (!e || !e.fixa || !e.jogadores[1] || e.vez !== eu || e.carta || e.vencedor !== null || girando || !ambosPresentes() || !permitido("envelopes")) return;
    // desafio surpresa acima do nível permitido fica guardado até o dono liberar
    const env = dados.envelopes.filter(x => x.tipo === "desafio" && !x.aberto_em && x.de === 1 - eu && !surpresasEmAndamento.has(x.id) && permitido("envelopes", x.nivel || "leve"))
      .sort((a, b) => (a.criada_em < b.criada_em ? -1 : 1))[0];
    if (!env) return;
    surpresasEmAndamento.add(env.id);
    const agora = new Date().toISOString();
    const { error } = await sb.from("envelopes").update({ aberto_em: agora }).eq("id", env.id);
    if (error) { surpresasEmAndamento.delete(env.id); return; }
    linhaV5("envelopes", "UPDATE", { ...env, aberto_em: agora });
    gravar(n => {
      if (n.carta || n.vez !== eu || n.vencedor != null) return;
      if (!n.secretas.length) n.secretas = sortearSecretas(n);
      n.carta = { tipo: "desafio", nivel: env.nivel || "leve", texto: env.texto, chave: "env-" + env.id, surpresa: true, surpresaDe: env.de };
      n.musica = sortearMusica(n.carta.nivel);
    });
    depoisDeAcao();
  }
  presencaMudou.push(desenharEnvelopes);
  redesenhar("envelopes", desenharEnvelopes);
  extrasDaCasa.push(() => {
    const n = contarEnvelopes();
    $("cardEnvSub").textContent = n ? `${n} esperando` : "Nenhum esperando";
    $("cardEnv").classList.toggle("destaque", dados.envelopes.some(x => !x.aberto_em && x.de !== eu && x.tipo === "mensagem"));
    $("cardEnv").hidden = !permitido("envelopes");
  });

  // ---------- cápsula do tempo ----------
  // Pergunta respondida agora (escondida até dos dois) e de novo na data; aí os 4 quadros aparecem juntos.
  const somarDias = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };
  const somarMeses = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, d)).toISOString().slice(0, 10); };
  const cheio = arr => Array.isArray(arr) && arr[0] != null && arr[1] != null;
  const faseCapsula = x => !cheio(x.respostas) ? "respondendo" : diasAte(x.abre_em) > 0 ? "selada" : !cheio(x.respostas_depois) ? "pronta" : "aberta";
  let perguntaAtual = -1;

  // ---------- v9: cápsula de espelho (1 ano; a resposta antiga só aparece depois da nova) ----------
  const PERGUNTAS_ESPELHO = new Set([
    "Qual é o seu maior medo sobre nós dois hoje?", "O que você mais admira na minha rotina?",
    "O que te faz ter certeza de que vale a pena a distância?", "Como você descreveria o nosso namoro para alguém que não nos conhece?",
    "O que você gostaria que fosse diferente entre nós daqui a um ano?", "Qual é a coisa mais difícil de namorar a distância para você hoje?",
    "Que promessa você me faz hoje para cobrar daqui a um ano?", "Em que você mudou desde que começou a namorar comigo?",
    "Qual é o seu lugar preferido para pensar em mim?", "O que você ainda não teve coragem de me pedir?",
    "Qual foi o momento deste ano em que você mais precisou de mim?", "Onde você quer que a gente more um dia?"]);
  const ESPELHO = "[Espelho] ";
  const ehEspelho = x => typeof x.pergunta === "string" && x.pergunta.startsWith(ESPELHO);
  let capEspelho = false;
  function abrirNovaEspelho() {
    if (!estado || !estado.fixa) return;
    capEspelho = true;
    abrirNovaCapsula(true);
  }

  function outraPergunta() {
    const todas = cartas.filter(c => c.tipo === "capsula"), esp = todas.filter(c => PERGUNTAS_ESPELHO.has(c.texto));
    const pool = capEspelho && esp.length ? esp : todas;
    if (!pool.length) return;
    let i = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && i === perguntaAtual) i = (i + 1) % pool.length;
    perguntaAtual = i;
    $("capPergunta").value = pool[i].texto;
  }

  function abrirNovaCapsula(espelho) {
    if (!estado || !estado.fixa) return;
    if (espelho !== true) capEspelho = false;
    erro("erroCapsula", "");
    perguntaAtual = -1;
    outraPergunta();
    const hoje = hojeISO();
    $("dlgCapTitulo").textContent = capEspelho ? "Nova cápsula de espelho" : "Nova cápsula do tempo";
    $("capData").min = somarDias(hoje, 7);
    $("capData").max = somarDias(hoje, 730);
    $("capData").value = somarMeses(hoje, capEspelho ? 12 : 1);
    $("dlgCapsula").showModal();
  }

  async function salvarCapsula(ev) {
    ev.preventDefault();
    let pergunta = $("capPergunta").value.replace(/\s+/g, " ").trim().slice(0, 270);
    if (capEspelho && pergunta.length >= 3 && !pergunta.startsWith(ESPELHO)) pergunta = ESPELHO + pergunta;   // a marca do espelho fica na pergunta
    const data = $("capData").value, hoje = hojeISO();
    if (pergunta.length < 3) return erro("erroCapsula", "Escreva a pergunta (pelo menos 3 letras).");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data < somarDias(hoje, 7) || data > somarDias(hoje, 730))
      return erro("erroCapsula", "Escolha uma data entre 7 dias e 2 anos a partir de hoje.");
    $("salvarCapsula").disabled = true;
    const { data: linha, error } = await sb.from("capsulas")
      .insert({ sala: codigo, pergunta, abre_em: data, respostas: [null, null], respostas_depois: [null, null] }).select("*").single();
    $("salvarCapsula").disabled = false;
    if (error) return erro("erroCapsula", "Não consegui criar a cápsula. Confira a internet e tente de novo.");
    linhaV5("capsulas", "INSERT", linha);
    $("dlgCapsula").close();
  }

  // grava a minha resposta no array (lê a linha antes e confere depois, para não apagar a do outro)
  async function responderCapsula(x, campo, txt) {
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const { data: atual } = await sb.from("capsulas").select("*").eq("id", x.id).maybeSingle();
      if (!atual) return;
      const arr = Array.isArray(atual[campo]) ? atual[campo].slice() : [null, null];
      if (arr[eu] != null) { linhaV5("capsulas", "UPDATE", atual); break; }
      arr[eu] = txt;
      const { error } = await sb.from("capsulas").update({ [campo]: arr }).eq("id", x.id);
      if (error) return erro("erroJogo", "Não consegui guardar a resposta. Confira a internet e tente de novo.");
      await new Promise(r => setTimeout(r, 250 + Math.random() * 300));
      const { data: depois } = await sb.from("capsulas").select("*").eq("id", x.id).maybeSingle();
      if (depois && Array.isArray(depois[campo]) && depois[campo][eu] === txt) { linhaV5("capsulas", "UPDATE", depois); break; }
    }
    depoisDeAcao();
  }

  const rascunhos = {};   // o que está sendo digitado sobrevive quando a lista é redesenhada
  function campoResposta(x, campo, rotulo) {
    const box = el("div", "cap-responder");
    const ta = el("textarea");
    const chave = x.id + ":" + campo;
    ta.maxLength = 280; ta.rows = 2; ta.setAttribute("aria-label", rotulo); ta.placeholder = rotulo;
    ta.value = rascunhos[chave] || "";
    ta.addEventListener("input", () => { rascunhos[chave] = ta.value; });
    const b = el("button", "secondary", "Guardar resposta");
    b.type = "button";
    b.addEventListener("click", () => {
      const t = ta.value.replace(/\s+/g, " ").trim().slice(0, 280);
      if (!t) return;
      b.disabled = true;
      delete rascunhos[chave];
      responderCapsula(x, campo, t);
    });
    box.append(ta, b);
    return box;
  }

  const capsulasReveladas = new Set();

  function desenharCapsulas() {
    if (!estado || !estado.fixa) return;
    const outro = 1 - eu, nOutro = nomeDe(outro);
    const grupos = { pronta: $("capProntas"), respondendo: $("capRespondendo"), selada: $("capSeladas"), aberta: $("capAbertas") };
    Object.values(grupos).forEach(u => { u.textContent = ""; });
    const contagem = { pronta: 0, respondendo: 0, selada: 0, aberta: 0 };
    dados.capsulas.slice().sort((a, b) => (a.abre_em < b.abre_em ? -1 : 1)).forEach(x => {
      const fase = faseCapsula(x);
      contagem[fase]++;
      const li = el("li", "cap-item");
      const info = el("div", "info");
      info.appendChild(el("span", "t", `“${x.pergunta}”`));
      const dias = diasAte(x.abre_em);
      if (fase === "respondendo") {
        info.appendChild(el("span", "autor", `abre em ${dataBR(x.abre_em)} · as respostas ficam escondidas até lá`));
        const r = x.respostas || [null, null];
        if (r[eu] == null) info.appendChild(campoResposta(x, "respostas", "Sua resposta de hoje"));
        else info.appendChild(el("span", "cap-status", "Você respondeu"));
        info.appendChild(el("span", "cap-status", r[outro] == null ? `Esperando ${nOutro} responder` : `${nOutro} respondeu`));
      } else if (fase === "selada") {
        info.appendChild(el("span", "cap-status", `Selada · abre em ${dias} ${dias === 1 ? "dia" : "dias"} (${dataBR(x.abre_em)})`));
      } else if ((fase === "pronta" || fase === "aberta") && ehEspelho(x)) {
        desenharEspelho(x, info);
      } else if (fase === "pronta") {
        info.appendChild(el("span", "cap-status", "Cápsula pronta para abrir: respondam de novo, sem ver a antiga."));
        const d = x.respostas_depois || [null, null];
        if (d[eu] == null) info.appendChild(campoResposta(x, "respostas_depois", "Sua resposta de agora"));
        else info.appendChild(el("span", "cap-status", "Você respondeu de novo"));
        info.appendChild(el("span", "cap-status", d[outro] == null ? `Esperando ${nOutro} responder de novo` : `${nOutro} respondeu de novo`));
      } else {
        info.appendChild(el("span", "autor", `guardada em ${dataCurta(x.criada_em)} · aberta em ${dataBR(x.abre_em)}`));
        if (!capsulasReveladas.has(x.id) && window.LPLacre && typeof window.LPLacre.pedirAbertura === "function") {
          const lac = el("div", "cap-lacrada");
          lac.appendChild(el("span", "cap-status", "Lacre pronto para romper e comparar antes × agora."));
          const bRomper = el("button", "primary cap-lacrada-btn");
          bRomper.type = "button";
          const ic = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          ic.setAttribute("class", "icone icone-16");
          ic.setAttribute("aria-hidden", "true");
          const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
          u.setAttribute("href", "icones.svg#lock");
          ic.appendChild(u);
          bRomper.append(ic, document.createTextNode("Romper lacre da cápsula"));
          bRomper.addEventListener("click", async () => {
            const ok = await window.LPLacre.pedirAbertura({
              tipo: "capsula",
              cabecalho: "Abrir cápsula do tempo",
              titulo: `“${x.pergunta}”`,
              subtitulo: `Guardada em ${dataCurta(x.criada_em)}. Deslize o lacre para revelar as respostas de antes e agora.`,
              acaoRotulo: "Deslize o lacre para revelar"
            });
            if (!ok) return;
            capsulasReveladas.add(x.id);
            desenharCapsulas();
          });
          lac.appendChild(bRomper);
          info.appendChild(lac);
        } else {
          const q = el("div", "cap-quadros");
          [[eu, "Você"], [outro, nOutro]].forEach(([i, quem]) => {
            [["antes", x.respostas[i]], ["agora", x.respostas_depois[i]]].forEach(([quando, txt]) => {
              const c = el("div", "cap-quadro");
              c.append(el("span", "quem", `${quem} ${quando}`), el("p", "", txt));
              q.appendChild(c);
            });
          });
          info.appendChild(q);
        }
      }
      li.appendChild(info);
      grupos[fase].appendChild(li);
    });
    Object.entries(contagem).forEach(([f, n]) => { $("capGrupo-" + f).hidden = !n; });
    $("capVazio").hidden = dados.capsulas.length > 0;
  }
  redesenhar("capsulas", desenharCapsulas);
  // espelho: cada um vê o "Há um ano" × "Hoje" só depois de responder de novo
  function desenharEspelho(x, info) {
    const outro = 1 - eu, nOutro = nomeDe(outro), d = x.respostas_depois || [null, null];
    if (d[eu] == null) {
      info.appendChild(el("span", "cap-status", "Responda como você se sente hoje, antes de ver o que disse há um ano."));
      info.appendChild(campoResposta(x, "respostas_depois", "Sua resposta de hoje"));
      info.appendChild(el("span", "cap-status", d[outro] == null ? `${nOutro} ainda não respondeu de novo` : `${nOutro} já respondeu de novo`));
      return;
    }
    const antes = dataCurta(x.criada_em), agora = dataBR(x.abre_em);
    [[eu, "Você"], [outro, nOutro]].forEach(([i, quem]) => {
      if (d[i] == null) { info.appendChild(el("span", "cap-status", `Esperando ${quem} responder de novo`)); return; }
      const q = el("div", "cap-quadros espelho");
      [[`${quem} · Há um ano (${antes})`, x.respostas[i]], [`${quem} · Hoje (${agora})`, d[i]]].forEach(([rot, txt]) => {
        const c = el("div", "cap-quadro");
        c.append(el("span", "quem", rot), el("p", "", txt));
        q.appendChild(c);
      });
      info.appendChild(q);
    });
  }
  extrasDaCasa.push(() => {
    const prontas = dados.capsulas.filter(x => faseCapsula(x) === "pronta").length;
    const seladas = dados.capsulas.filter(x => faseCapsula(x) === "selada").length;
    const resp = dados.capsulas.filter(x => faseCapsula(x) === "respondendo" && (x.respostas || [])[eu] == null).length;
    $("cardCapSub").textContent = prontas ? `${prontas} pronta${prontas > 1 ? "s" : ""} para abrir`
      : resp ? `${resp} esperando sua resposta` : seladas ? `${seladas} selada${seladas > 1 ? "s" : ""}` : "Perguntas para o futuro";
    $("cardCap").classList.toggle("destaque", prontas > 0 || resp > 0);
    const hoje = hojeISO();
    $("casaEspelho").hidden = !dados.capsulas.some(x => ehEspelho(x) && x.abre_em === hoje && cheio(x.respostas) && (x.respostas_depois || [])[eu] == null);
    desenharAvisoNossoAno();
  });

  // ---------- a semana: apostas e missão de observação ----------
  // Semana de segunda a domingo (America/Bahia); `semana` = data da segunda. Apostar até quarta; conferir de sábado em diante.
  function semanaAgora() {
    const hoje = hojeISO();
    const dow = (new Date(hoje + "T12:00:00Z").getUTCDay() + 6) % 7;   // 0 = segunda … 6 = domingo
    return { semana: somarDias(hoje, -dow), dia: dow, podeApostar: dow <= 2, podeConferir: dow >= 5 };
  }
  const RESULTADOS = { acertou: "Acertou", quase: "Quase", errou: "Errou" };
  const trocaNome = (t, nome) => t.split("{nome}").join(nome);

  // sorteio determinístico (como o desafio do dia): mesma sala + semana + jogador = mesmas cartas nos dois aparelhos
  function poolSemana(tipo) {
    const nivel = limitarNivel("semana", estado.nivelSemana) || "leve";
    let pool = cartas.filter(c => !c.sala && c.tipo === tipo && c.nivel === nivel);
    if (!pool.length) pool = cartas.filter(c => !c.sala && c.tipo === tipo && c.nivel === "leve");
    return pool.sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  function perguntasDaSemana(jogador, semana) {
    const pool = poolSemana("aposta");
    if (!pool.length) return [];
    const i = fnv1a(`${codigo}|${semana}|${jogador}|aposta`) % pool.length;
    if (pool.length === 1) return [trocaNome(pool[i].texto, nomeDe(1 - jogador))];
    let j = fnv1a(`${codigo}|${semana}|${jogador}|aposta2`) % (pool.length - 1);
    if (j >= i) j++;
    return [pool[i], pool[j]].map(c => trocaNome(c.texto, nomeDe(1 - jogador)));
  }
  function missaoDaSemana(jogador, semana) {
    const pool = poolSemana("observacao");
    return pool.length ? pool[fnv1a(`${codigo}|${semana}|${jogador}|observacao`) % pool.length].texto : null;
  }
  // as minhas perguntas da semana: as que já têm palpite ficam, mesmo se o nível mudou
  function minhasPerguntas(semana) {
    const feitas = dados.apostas.filter(a => a.semana === semana && a.autor === eu).map(a => a.pergunta);
    const lista = feitas.slice();
    perguntasDaSemana(eu, semana).forEach(p => { if (lista.length < 2 && !lista.includes(p)) lista.push(p); });
    return lista;
  }

  function campoTexto(chave, rotulo, max, botao, aoSalvar) {
    const box = el("div", "cap-responder");
    const ta = el("textarea");
    ta.maxLength = max; ta.rows = 2; ta.placeholder = rotulo; ta.setAttribute("aria-label", rotulo);
    ta.value = rascunhos[chave] || "";
    ta.addEventListener("input", () => { rascunhos[chave] = ta.value; });
    const b = el("button", "secondary", botao);
    b.type = "button";
    b.addEventListener("click", async () => {
      const t = ta.value.replace(/\s+/g, " ").trim().slice(0, max);
      if (!t) return;
      b.disabled = true;
      if (await aoSalvar(t) !== false) delete rascunhos[chave];
      b.disabled = false;
    });
    box.append(ta, b);
    return box;
  }

  async function apostar(semana, pergunta, palpite) {
    const { data, error } = await sb.from("apostas").insert({ sala: codigo, semana, autor: eu, pergunta, palpite }).select("*").single();
    if (error) { erro("erroJogo", "Não consegui guardar a aposta. Confira a internet e tente de novo."); return false; }
    linhaV5("apostas", "INSERT", data);
  }

  async function mudarAposta(a, campos) {
    const { error } = await sb.from("apostas").update(campos).eq("id", a.id);
    if (error) { erro("erroJogo", "Não consegui salvar. Confira a internet e tente de novo."); return false; }
    linhaV5("apostas", "UPDATE", { ...a, ...campos });
    depoisDeAcao();
  }

  function pedirObservacao(semana, missao) {
    gravar(n => { n.obsPedida[eu] = { semana, missao }; });
  }

  async function julgarObservacao(confirma) {
    const dono = 1 - eu, p = estado.obsPedida[dono];
    if (!p) return;
    if (confirma) {
      const { data, error } = await sb.from("observacoes").insert({ sala: codigo, semana: p.semana, jogador: dono, missao: p.missao }).select("*").single();
      if (error && error.code !== "23505") return erro("erroJogo", "Não consegui confirmar. Confira a internet e tente de novo.");
      if (data) linhaV5("observacoes", "INSERT", data);
    }
    gravar(n => {
      n.obsPedida[dono] = null;
      n.aviso = novoAviso(confirma ? `${n.jogadores[eu]} confirmou: ${n.jogadores[dono]} cumpriu a missão da semana`
        : `${n.jogadores[eu]} disse que a missão de ${n.jogadores[dono]} ainda não foi mostrada.`);
    });
    if (confirma) depoisDeAcao();
  }

  function itemAposta(pergunta) {
    const li = el("li");
    const info = el("div", "info");
    info.appendChild(el("span", "t", pergunta));
    li.appendChild(info);
    return [li, info];
  }

  function desenharSemana() {
    if (!estado || !estado.fixa || !$("vSemana")) return;
    const { semana, podeApostar, podeConferir } = semanaAgora();
    const outro = 1 - eu, nOutro = nomeDe(outro);
    $("semanaInfo").textContent = `Semana de ${dataBR(semana)} a ${dataBR(somarDias(semana, 6))} · apostas até quarta, conferir a partir de sábado`;
    $("nivelSemana").value = estado.nivelSemana;
    limitarSelectNiveis($("nivelSemana"), v => permitido("semana", v));
    $("nivelSemana").closest("label").hidden = !souDono;   // configuração: só o dono vê
    $("titMinhasApostas").textContent = `Suas apostas sobre ${nOutro}`;
    // minhas apostas
    const ul = $("minhasApostas");
    ul.textContent = "";
    if (!cartasOk) ul.appendChild(el("li", "", "Carregando…"));
    minhasPerguntas(semana).forEach(pergunta => {
      const [li, info] = itemAposta(pergunta);
      const a = dados.apostas.find(x => x.semana === semana && x.autor === eu && x.pergunta === pergunta);
      if (!a) {
        if (podeApostar) info.appendChild(campoTexto(`ap:${semana}:${pergunta}`, "Seu palpite", 200, "Apostar", t => apostar(semana, pergunta, t)));
        else info.appendChild(el("span", "cap-status", "Prazo encerrado: as apostas vão até quarta."));
      } else {
        info.appendChild(el("span", "cap-status", `Seu palpite: ${a.palpite}`));
        if (a.resultado) info.appendChild(el("span", "cap-status", `${nOutro} respondeu: ${a.resposta || "—"} · ${RESULTADOS[a.resultado]}`));
        else info.appendChild(el("span", "autor", podeConferir ? `Esperando ${nOutro} conferir.` : `Aposta feita · ${nOutro} confere a partir de sábado.`));
      }
      ul.appendChild(li);
    });
    // apostas sobre mim
    const sobre = dados.apostas.filter(x => x.semana === semana && x.autor === outro);
    const us = $("apostasSobreMim");
    us.textContent = "";
    if (!sobre.length) us.appendChild(el("li", "extras-sub", `${nOutro} ainda não apostou nada sobre você esta semana.`));
    else if (!podeConferir) us.appendChild(el("li", "extras-sub", `${nOutro} fez ${sobre.length} ${sobre.length === 1 ? "aposta" : "apostas"} sobre você. Dá para conferir a partir de sábado.`));
    else sobre.forEach(a => {
      const [li, info] = itemAposta(a.pergunta);
      if (a.resposta == null) {
        info.appendChild(campoTexto(`resp:${a.id}`, "Sua resposta verdadeira", 200, "Guardar resposta", t => mudarAposta(a, { resposta: t })));
      } else {
        info.appendChild(el("span", "cap-status", `Você respondeu: ${a.resposta}`));
        info.appendChild(el("span", "cap-status", `Palpite de ${nOutro}: ${a.palpite}`));
        if (!a.resultado) {
          const v = el("div", "votos");
          Object.entries({ acertou: "Acertou", quase: "Quase", errou: "Errou" }).forEach(([k, r]) => {
            const b = el("button", "", r); b.type = "button";
            b.addEventListener("click", () => mudarAposta(a, { resultado: k }));
            v.appendChild(b);
          });
          info.appendChild(v);
        } else info.appendChild(el("span", "cap-status", RESULTADOS[a.resultado]));
      }
      us.appendChild(li);
    });
    // placar das apostas
    const certeiras = (i, s) => dados.apostas.filter(x => x.autor === i && x.resultado === "acertou" && (!s || x.semana === s)).length;
    $("placarApostas").textContent = `Apostas certeiras · esta semana: ${nomeDe(0)} ${certeiras(0, semana)} × ${certeiras(1, semana)} ${nomeDe(1)} · no total: ${nomeDe(0)} ${certeiras(0)} × ${certeiras(1)} ${nomeDe(1)}`;
    // missão de observação
    const box = $("obsBox");
    box.textContent = "";
    const minha = missaoDaSemana(eu, semana);
    const feita = i => dados.observacoes.find(x => x.semana === semana && x.jogador === i);
    const pedida = i => { const p = estado.obsPedida[i]; return p && p.semana === semana ? p : null; };
    const meu = el("div", "obs-minha");
    meu.appendChild(el("p", "obs-titulo", "Sua missão da semana"));
    meu.appendChild(el("p", "t", minha || "Carregando…"));
    if (feita(eu)) meu.appendChild(el("p", "cap-status", `Mostrada · ${nOutro} confirmou`));
    else if (pedida(eu)) meu.appendChild(el("p", "cap-status", `Esperando ${nOutro} confirmar`));
    else if (minha) {
      const b = el("button", "secondary", "Mostrei!"); b.type = "button";
      b.addEventListener("click", () => pedirObservacao(semana, minha));
      meu.appendChild(b);
    }
    box.appendChild(meu);
    const dele = feita(outro), pd = pedida(outro);
    if (dele) box.appendChild(el("p", "missao-outro", `${nOutro} mostrou: “${dele.missao}”`));
    else if (pd) {
      const c = el("div", "confirmar-missao");
      c.appendChild(el("p", "", `${nOutro} mostrou: “${pd.missao}”. Confirmar?`));
      const row = el("div", "row");
      const sim = el("button", "done", "Confirmar"); sim.type = "button"; sim.addEventListener("click", () => julgarObservacao(true));
      const nao = el("button", "secondary", "Ainda não"); nao.type = "button"; nao.addEventListener("click", () => julgarObservacao(false));
      row.append(sim, nao); c.appendChild(row); box.appendChild(c);
    } else box.appendChild(el("p", "missao-outro", `${nOutro} tem uma missão da semana`));
    // semanas passadas
    const passadas = [...new Set([...dados.apostas.map(a => a.semana), ...dados.observacoes.map(o => o.semana)])].filter(s => s < semana).sort().reverse();
    const sp = $("semanasPassadas");
    sp.textContent = "";
    $("passadasQtd").textContent = passadas.length ? `(${passadas.length})` : "";
    passadas.forEach(s => {
      const bloco = el("div", "semana-passada");
      bloco.appendChild(el("p", "obs-titulo", `Semana de ${dataBR(s)}`));
      const lu = el("ul", "lista-extras");
      dados.apostas.filter(a => a.semana === s).forEach(a => {
        const li = el("li"); const info = el("div", "info");
        info.append(el("span", "tag", `${nomeDe(a.autor)} apostou`), el("span", "t", a.pergunta),
          el("span", "cap-status", `Palpite: ${a.palpite} · Resposta: ${a.resposta || "—"} · ${a.resultado ? RESULTADOS[a.resultado] : "não conferida"}`));
        li.appendChild(info); lu.appendChild(li);
      });
      dados.observacoes.filter(o => o.semana === s).forEach(o => {
        const li = el("li"); const info = el("div", "info");
        info.append(el("span", "tag", `${nomeDe(o.jogador)} mostrou`), el("span", "t", o.missao));
        li.appendChild(info); lu.appendChild(li);
      });
      bloco.appendChild(lu); sp.appendChild(bloco);
    });
  }
  ["apostas", "observacoes"].forEach(t => redesenhar(t, desenharSemana));
  extrasDaCasa.push(e => {
    const { semana, podeApostar, podeConferir } = semanaAgora();
    const outro = 1 - eu;
    const faltaApostar = podeApostar && dados.apostas.filter(a => a.semana === semana && a.autor === eu).length < 2;
    const conferir = podeConferir && dados.apostas.some(a => a.semana === semana && a.autor === outro && !a.resultado);
    const p = e.obsPedida[outro], confirmar = !!(p && p.semana === semana);
    $("cardSemanaSub").textContent = confirmar ? `${nomeDe(outro)} mostrou a missão: confirmar`
      : conferir ? "Confira as apostas sobre você" : faltaApostar ? "Faça suas apostas (até quarta)" : "Apostas e missão da semana";
    $("cardSemana").classList.toggle("destaque", confirmar || conferir || faltaApostar);
    $("cardSemana").hidden = !permitido("semana");
    if (vista === "vSemana") desenharSemana();
  });

  // ---------- álbum de momentos ----------
  // estado.historico: as últimas 50 cartas resolvidas da partida (zera em "Nova partida"); só em sala fixa
  const CONTAM = ["verdades", "desafios", "prendas", "duelos", "sintonias", "duplas", "estrelas", "sequencias"];
  function guardarNoHistorico(n, antes) {
    const c = antes.carta;
    if (!c || !c.texto) return;
    const soma = (p, k) => (p[0][k] || 0) + (p[1][k] || 0);
    const pa = antes.placar, pn = n.placar;
    let r = "passou";
    if (n.carta && n.carta.reversa) r = "revertida";
    else if (soma(pn, "liberadas") > soma(pa, "liberadas")) r = "liberado";
    else if (CONTAM.some(k => soma(pn, k) > soma(pa, k))) r = "cumpriu";
    else if (pn.some((p, i) => p.livresV < pa[i].livresV || p.livresD < pa[i].livresD || p.pontos < pa[i].pontos)) r = "pulou";
    else if (c.tipo === "efeito" && n.efeitos.length > antes.efeitos.length) r = "em jogo";
    const jogador = PARA_OS_DOIS.includes(c.tipo) || c.tipo === "sintonia" ? null : antes.vez;
    n.historico = [...(n.historico || []), { texto: c.texto, tipo: c.tipo, nivel: c.nivel, jogador, resultado: r }].slice(-50);
  }
  const RESULTADO_HIST = { cumpriu: "cumpriu", pulou: "pulou", liberado: "liberado", revertida: "revertida", "em jogo": "efeito em jogo", passou: "" };

  function desenharRodadas(e) {
    const lista = e && e.fixa ? (e.historico || []).slice().reverse() : [];
    $("rodadas").hidden = !lista.length;
    $("rodadasQtd").textContent = lista.length ? `(${lista.length})` : "";
    [$("fimRodadas"), $("listaRodadas")].forEach(ul => {
      ul.textContent = "";
      lista.forEach(h => {
        const li = el("li");
        const info = el("div", "info");
        const quem = h.jogador === null ? "os dois" : nomeDe(h.jogador);
        info.append(el("span", "tag", [TIPO_NOMES[h.tipo] || h.tipo, LEVEL_NAMES[h.nivel] || h.nivel, quem, RESULTADO_HIST[h.resultado]].filter(Boolean).join(" · ")),
          el("span", "t", h.texto));
        const guardado = (dados.momentos || []).some(m => m.carta_texto === h.texto);
        const b = el("button", "linkbtn", guardado ? "No álbum" : "Guardar no álbum");
        b.type = "button";
        b.disabled = guardado;
        b.addEventListener("click", () => abrirMomento(h));
        li.append(info, b);
        ul.appendChild(li);
      });
    });
    $("fimRodadasBox").hidden = !lista.length;
  }

  let momentoAtual = null;
  function abrirMomento(h) {
    momentoAtual = h;
    erro("erroMomento", "");
    $("momentoCarta").textContent = h.texto;
    $("momentoFrase").value = "";
    $("dlgMomento").showModal();
  }

  async function salvarMomento(ev) {
    ev.preventDefault();
    const h = momentoAtual;
    if (!h || !estado || !estado.fixa) return;
    const frase = $("momentoFrase").value.replace(/\s+/g, " ").trim().slice(0, 200);
    $("salvarMomento").disabled = true;
    const { data, error } = await sb.from("momentos")
      .insert({ sala: codigo, carta_texto: h.texto.slice(0, 500), carta_tipo: h.tipo, frase: frase || null, autor: nomeDe(eu) }).select("*").single();
    $("salvarMomento").disabled = false;
    if (error) return erro("erroMomento", "Não consegui guardar. Confira a internet e tente de novo.");
    linhaV5("momentos", "INSERT", data);
    $("dlgMomento").close();
    depoisDeAcao();
  }

  let filtroAlbum = "todos";
  function desenharAlbum() {
    if (!$("listaAlbum")) return;
    document.querySelectorAll("#albumFiltro [data-filtro]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.filtro === filtroAlbum)));
    const todos = dados.momentos.slice().sort((a, b) => (a.criada_em < b.criada_em ? 1 : -1));
    const lista = filtroAlbum === "favoritos" ? todos.filter(m => m.favorito) : todos;
    $("albumVazio").textContent = todos.length ? (lista.length ? "" : "Nenhum favorito ainda. Toque na estrela de um momento.")
      : "O álbum está vazio. No fim de uma partida, toque em \"Guardar no álbum\" numa carta que marcou.";
    $("albumVazio").hidden = !!lista.length;
    const ul = $("listaAlbum");
    ul.textContent = "";
    lista.forEach(m => {
      const li = el("li", "momento");
      const info = el("div", "info");
      info.append(el("span", "tag", [TIPO_NOMES[m.carta_tipo] || "", `guardado por ${m.autor}`, dataCurta(m.criada_em)].filter(Boolean).join(" · ")),
        el("span", "t", m.carta_texto));
      if (m.frase) info.appendChild(el("span", "frase", `“${m.frase}”`));
      const acoes = el("div", "acoes");
      const fav = el("button", "estrela" + (m.favorito ? " on" : "")); fav.appendChild(icone("star", 18, m.favorito ? "icone-estrela-cheia" : ""));
      fav.type = "button";
      fav.setAttribute("aria-label", m.favorito ? "Tirar dos favoritos" : "Favoritar");
      fav.setAttribute("aria-pressed", String(!!m.favorito));
      fav.addEventListener("click", () => favoritarMomento(m));
      const ap = el("button", "linkbtn", "Apagar");
      ap.type = "button";
      ap.addEventListener("click", () => apagarMomento(m));
      acoes.append(fav, ap);
      li.append(info, acoes);
      ul.appendChild(li);
    });
  }

  async function favoritarMomento(m) {
    const favorito = !m.favorito;
    const { error } = await sb.from("momentos").update({ favorito }).eq("id", m.id);
    if (error) return erro("erroJogo", "Não consegui salvar. Confira a internet e tente de novo.");
    linhaV5("momentos", "UPDATE", { ...m, favorito });
  }

  async function apagarMomento(m) {
    if (!await perguntar("Apagar este momento do álbum?")) return;
    const { error } = await sb.from("momentos").delete().eq("id", m.id);
    if (error) return erro("erroJogo", "Não consegui apagar. Confira a internet e tente de novo.");
    linhaV5("momentos", "DELETE", m);
  }

  redesenhar("momentos", () => { desenharAlbum(); if (estado) desenharRodadas(estado); });
  extrasDaCasa.push(() => {
    const n = dados.momentos.length, f = dados.momentos.filter(m => m.favorito).length;
    $("cardAlbumSub").textContent = n ? `${n} ${n === 1 ? "momento" : "momentos"}${f ? ` · ${f} favoritas` : ""}` : "Guarde as cartas que marcaram";
  });

  // ---------- baralho com memória (só sala fixa) ----------
  // marcas: carta_id -> Set("favorita" | "repetir" | "aposentada"); vistas: carta_id -> vezes
  let marcas = new Map(), vistas = new Map();
  const temMarca = (id, m) => !!(marcas.get(id) && marcas.get(id).has(m));
  const baralhoAtivo = () => !!(estado && estado.fixa);

  async function carregarBaralho(c) {
    const [m, v] = await Promise.all([
      sb.from("cartas_marcadas").select("carta_id,marca").eq("sala", c),
      sb.from("cartas_vistas").select("carta_id,vezes").eq("sala", c)
    ]);
    if (c !== codigo) return;
    if (!m.error) {
      marcas = new Map();
      (m.data || []).forEach(r => { if (!marcas.has(r.carta_id)) marcas.set(r.carta_id, new Set()); marcas.get(r.carta_id).add(r.marca); });
    }
    if (!v.error) vistas = new Map((v.data || []).map(r => [r.carta_id, r.vezes]));
    desenharMarcas(estado && estado.carta);
    desenharBaralho();
  }

  // quem sorteou grava vezes + 1; o outro aparelho só soma na memória
  function contarVista(id, gravarNoBanco) {
    const vezes = (vistas.get(id) || 0) + 1;
    vistas.set(id, vezes);
    if (gravarNoBanco) sb.from("cartas_vistas").upsert({ sala: codigo, carta_id: id, vezes, ultima_vez: new Date().toISOString() }, { onConflict: "sala,carta_id" }).then(() => { }, () => { });
  }

  // peso = max(0,2; 1/(1+vezes)), favorita × 3; aposentada fica fora; "jogar de novo" sai primeiro
  function filtrarBaralho(pool) {
    if (!baralhoAtivo()) return pool;
    return pool.filter(p => !temMarca(p.id, "aposentada"));
  }
  function escolherComPeso(pool, livres) {
    if (!baralhoAtivo()) return { p: livres[Math.floor(Math.random() * livres.length)] };
    const rep = pool.find(p => temMarca(p.id, "repetir"));
    if (rep) return { p: rep, repetir: true };
    return { p: sorteioComPeso(livres) };
  }
  const pesoCarta = p => Math.max(0.2, 1 / (1 + (vistas.get(p.id) || 0))) * (temMarca(p.id, "favorita") ? 3 : 1);
  function sorteioComPeso(lista) {
    const total = lista.reduce((s, p) => s + pesoCarta(p), 0);
    let r = Math.random() * total;
    for (const p of lista) { if ((r -= pesoCarta(p)) < 0) return p; }
    return lista[lista.length - 1];
  }

  async function marcarCarta(id, marca) {
    if (!baralhoAtivo() || !id) return;
    const tinha = temMarca(id, marca);
    if (marca === "aposentada" && !tinha && !await perguntar("Essa carta não vai mais aparecer nesta sala.", { ok: "Aposentar" })) return;
    const q = tinha
      ? sb.from("cartas_marcadas").delete().eq("sala", codigo).eq("carta_id", id).eq("marca", marca)
      : sb.from("cartas_marcadas").insert({ sala: codigo, carta_id: id, marca });
    const { error } = await q;
    if (error && error.code !== "23505") return erro("erroJogo", "Não consegui salvar a marca. Confira a internet e tente de novo.");
    if (!marcas.has(id)) marcas.set(id, new Set());
    if (tinha) marcas.get(id).delete(marca); else marcas.get(id).add(marca);
    desenharMarcas(estado && estado.carta);
    desenharBaralho();
    // o outro aparelho relê as marcas quando este número muda
    gravarFresco(n => { n.baralhoVer = (n.baralhoVer || 0) + 1; });
  }

  function desenharMarcas(c) {
    const box = $("marcas");
    const id = c && c.id && cartas.some(x => x.id === c.id) ? c.id : null;
    box.hidden = !baralhoAtivo() || !id;
    if (box.hidden) return;
    box.querySelectorAll("[data-marca]").forEach(b => b.setAttribute("aria-pressed", String(temMarca(id, b.dataset.marca))));
  }

  function desenharBaralho() {
    if (!$("vBaralho") || !baralhoAtivo()) return;
    const porId = new Map(cartas.map(c => [c.id, c]));
    const comMarca = m => [...marcas].filter(([id, s]) => s.has(m) && porId.has(id)).map(([id]) => porId.get(id));
    const lista = (ul, itens, vazio, acao) => {
      ul.textContent = "";
      if (!itens.length) { ul.appendChild(el("li", "extras-sub", vazio)); return; }
      itens.forEach(({ c, extra }) => {
        const li = el("li");
        const info = el("div", "info");
        info.append(el("span", "tag", [TIPO_NOMES[c.tipo] || c.tipo, LEVEL_NAMES[c.nivel] || c.nivel, extra].filter(Boolean).join(" · ")), el("span", "t", c.texto));
        li.appendChild(info);
        if (acao) li.appendChild(acao(c));
        ul.appendChild(li);
      });
    };
    const botao = (rotulo, f) => c => { const b = el("button", "linkbtn", rotulo); b.type = "button"; b.addEventListener("click", () => f(c)); return b; };
    const fav = comMarca("favorita"), apos = comMarca("aposentada");
    $("baralhoFavQtd").textContent = fav.length ? `(${fav.length})` : "";
    $("baralhoAposQtd").textContent = apos.length ? `(${apos.length})` : "";
    lista($("baralhoFavoritas"), fav.map(c => ({ c })), "Nenhuma favorita. Marque uma carta como favorita durante o jogo.", botao("Desmarcar favorita", c => marcarCarta(c.id, "favorita")));
    lista($("baralhoAposentadas"), apos.map(c => ({ c })), "Nenhuma carta aposentada.", botao("Restaurar", c => marcarCarta(c.id, "aposentada")));
    const top = [...vistas].filter(([id, n]) => n > 0 && porId.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 20);
    lista($("baralhoVistas"), top.map(([id, n]) => ({ c: porId.get(id), extra: `${n}×` })), "Nenhuma carta sorteada ainda nesta sala.");
  }
  extrasDaCasa.push(() => {
    const n = [...marcas.values()].filter(s => s.has("favorita")).length;
    $("cardBaralhoSub").textContent = n ? `${n} ${n === 1 ? "favorita" : "favoritas"}` : "Favoritas e aposentadas";
  });

  // ---------- conquistas (definições em conquistas.js) ----------
  let partidasSala = [];   // partidas terminadas desta sala (carregadas com o histórico)
  const CONQ = () => window.CONQUISTAS || [];
  const defConquista = c => CONQ().find(x => x.codigo === c);
  const linhaConquista = (c, j) => dados.conquistas.find(r => r.codigo === c && (r.jogador ?? null) === j);

  // partidas na ordem dos jogadores de agora (pelo nome, como o histórico)
  function partidasDoCasal() {
    const nomes = estado.jogadores;
    return partidasSala.map(p => {
      const js = p.jogadores || [];
      const ordem = [0, 1].map(i => { const k = js.findIndex(n => mesmoNome(n, nomes[i])); return k >= 0 ? k : i; });
      if (ordem[0] === ordem[1]) ordem[1] = 1 - ordem[0];
      return { placar: ordem.map(k => (Array.isArray(p.placar) && p.placar[k]) || {}), vencedor: ordem.indexOf(p.vencedor) };
    });
  }
  function dadosConquistas() {
    return {
      partidas: partidasDoCasal(), autorais: cartas.filter(c => c.sala).length,
      envelopes: dados.envelopes, capsulas: dados.capsulas, apostas: dados.apostas, observacoes: dados.observacoes, momentos: dados.momentos,
      cofre, seq: [sequencia(0), sequencia(1)], chamadas: resumoCh || {}, campanhas: (estado && estado.campanhasFeitas) || 0,
      investigacoes: (invPartidas || []).filter(p => invModoTeste || p.caso !== "teste-biscoito")
    };
  }
  function progresso(c, d, j) { try { return Number(c.contar(d, j)) || 0; } catch (err) { return 0; } }

  // só o aparelho que fez a ação chama isto; conquista repetida (23505) é ignorada
  let verificando = false, verificarDeNovo = false;
  async function verificarConquistas(so) {
    if (!estado || !estado.fixa || !codigo) return;
    if (verificando) { if (!so) verificarDeNovo = true; return; }
    verificando = true;
    try {
      const d = dadosConquistas(), sala = codigo;
      for (const c of CONQ().filter(x => !so || so(x))) {
        for (const j of c.escopo === "casal" ? [null] : [0, 1]) {
          if (linhaConquista(c.codigo, j) || progresso(c, d, j) < c.meta) continue;
          const { data, error } = await sb.from("conquistas").insert({ sala, codigo: c.codigo, jogador: j }).select("*").single();
          if (!error && data && sala === codigo) linhaV5("conquistas", "INSERT", data);
        }
      }
    } finally {
      verificando = false;
      if (verificarDeNovo) { verificarDeNovo = false; verificarConquistas(); }
    }
  }

  // aviso nos dois aparelhos (quem gravou e quem recebeu pelo Realtime)
  let filaConquistas = [], timerConquistas = null;
  escutar("conquistas", (ev, row, antes) => {
    if (ev !== "INSERT" || antes) return;
    const c = defConquista(row.codigo);
    if (!c || (c.categoria === "ousadia" && !permitido("conquistasOusadia"))) return;
    // várias de uma vez (fim de partida): um aviso só
    filaConquistas.push(c.aviso || c.titulo + (row.jogador === 0 || row.jogador === 1 ? ` (${nomeDe(row.jogador)})` : ""));
    if (c.aviso) { vibrar(80); setTimeout(desenharResumoChamadas, 0); }
    clearTimeout(timerConquistas);
    timerConquistas = setTimeout(() => { mostrarAviso(novoAviso(filaConquistas.join(" · ")), false); filaConquistas = []; }, 300);
  });

  function itemConquista(c, d) {
    const quem = c.escopo === "casal" ? [null] : [0, 1];
    const feitas = quem.map(j => linhaConquista(c.codigo, j));
    const box = el("div", "conq" + (feitas.every(Boolean) ? " ok" : feitas.some(Boolean) ? " meio" : ""));
    const tituloB = el("b", "");
    const icNome = feitas.some(Boolean) ? (c.selo || "trophy") : "lock";
    tituloB.appendChild(icone(icNome, 18));
    tituloB.append(" " + c.titulo);
    box.append(tituloB, el("span", "desc", c.descricao));
    quem.forEach((j, k) => {
      const linha = el("div", "conq-linha");
      if (j !== null) linha.appendChild(el("span", "quem", nomeDe(j)));
      if (feitas[k]) linha.appendChild(el("span", "feita", `Desbloqueada em ${dataCurta(feitas[k].desbloqueada_em)}`));
      else {
        const v = Math.min(progresso(c, d, j), c.meta);
        const barra = el("div", "barra");
        const i = el("i");
        i.style.width = Math.round(v / c.meta * 100) + "%";
        barra.appendChild(i);
        barra.setAttribute("role", "progressbar");
        barra.setAttribute("aria-valuemin", "0");
        barra.setAttribute("aria-valuemax", String(c.meta));
        barra.setAttribute("aria-valuenow", String(v));
        linha.append(barra, el("span", "num", `${v}/${c.meta}`));
      }
      box.appendChild(linha);
    });
    return box;
  }

  function desenharConquistas() {
    if (!$("vConquistas") || !estado || !estado.fixa) return;
    const d = dadosConquistas();
    const mostrar = permitido("conquistasOusadia");
    ["jornada", "ousadia"].forEach(cat => {
      const grade = $(cat === "jornada" ? "conqJornada" : "conqOusadia");
      grade.textContent = "";
      CONQ().filter(c => c.categoria === cat).forEach(c => grade.appendChild(itemConquista(c, d)));
    });
    $("tituloOusadia").hidden = !mostrar;
    $("conqOusadia").hidden = !mostrar;
    const visiveis = CONQ().filter(c => mostrar || c.categoria !== "ousadia");
    const total = visiveis.reduce((s, c) => s + (c.escopo === "casal" ? 1 : 2), 0);
    const feitas = visiveis.reduce((s, c) => s + (c.escopo === "casal" ? [null] : [0, 1]).filter(j => linhaConquista(c.codigo, j)).length, 0);
    $("conqResumo").textContent = `${feitas} de ${total} desbloqueadas`;
    // título: entre as conquistas de jogador que eu já tenho
    const sel = $("meuTitulo");
    sel.textContent = "";
    const nenhum = el("option", "", "Sem título"); nenhum.value = ""; sel.appendChild(nenhum);
    CONQ().filter(c => c.escopo === "jogador" && linhaConquista(c.codigo, eu) && (mostrar || c.categoria !== "ousadia")).forEach(c => {
      const o = el("option", "", c.titulo); o.value = c.codigo; sel.appendChild(o);
    });
    sel.value = estado.titulos[eu] && [...sel.options].some(o => o.value === estado.titulos[eu]) ? estado.titulos[eu] : "";
  }
  const tituloDe = (e, i) => {
    const c = e.fixa && e.titulos[i] ? defConquista(e.titulos[i]) : null;
    return c && linhaConquista(c.codigo, i) && (permitido("conquistasOusadia") || c.categoria !== "ousadia") ? c.titulo : "";
  };
  redesenhar("conquistas", () => { desenharConquistas(); if (estado) desenharPlacar(estado, [estado.jogadores[0] || "Pessoa 1", estado.jogadores[1] || "…"]); });
  extrasDaCasa.push(e => {
    const n = dados.conquistas.filter(r => { const c = defConquista(r.codigo); return c && (permitido("conquistasOusadia") || c.categoria !== "ousadia"); }).length;
    $("cardConqSub").textContent = n ? `${n} ${n === 1 ? "desbloqueada" : "desbloqueadas"}` : "Jornada do casal";
    if (vista === "vConquistas") desenharConquistas();
  });

  // ---------- v6: "Vocês estão juntos agora", "Pensei em você" e Mãos juntas (só sala fixa) ----------
  // juntos agora: quando a presença passa a ter os dois; no máximo uma vez a cada 10 minutos por aparelho
  let timerJuntos = null;
  function talvezJuntos() {
    if (!estado || !estado.fixa || !codigo) return;
    const k = "lp-juntos-" + codigo;
    if (Date.now() - (Number(lerLocal(k)) || 0) < 10 * 60 * 1000) return;
    salvarLocal(k, Date.now());
    const a = $("juntosAnim");
    a.classList.remove("anima"); a.hidden = false; void a.offsetWidth; a.classList.add("anima");
    vibrar([80, 60, 80]);
    [659, 784, 988].forEach((f, i) => tom(f, 0.3, i * 0.12, "sine", 0.12));
    clearTimeout(timerJuntos);
    timerJuntos = setTimeout(() => { a.hidden = true; a.classList.remove("anima"); }, 1800);
  }

  // carinhos: tocar grava em `carinhos`; quem recebe com o app aberto vê o emoji flutuando
  const CARINHOS = {
    pensei: ["message-circle-heart", "pensou em você"],
    beijo: ["heart", "mandou um beijo"],
    abraco: ["heart-handshake", "mandou um abraço"],
    saudade: ["cloud-moon", "está com saudade"]
  };
  const CARINHOS_ROTULOS = {
    pensei: "Pensei em você",
    beijo: "Beijo",
    abraco: "Abraço",
    saudade: "Saudade"
  };
  let ultimoCarinho = 0, timerCarinho = null, resumoCarinhos = "";
  const vistoCarinhos = () => "lp-carinho-visto-" + codigo;
  function marcarCarinhoVisto(iso) {
    const atual = lerLocal(vistoCarinhos());
    if (!atual || iso > atual) salvarLocal(vistoCarinhos(), iso);
  }
  async function mandarCarinho(tipo) {
    if (!estado || !estado.fixa || !CARINHOS[tipo]) return;
    if (Date.now() - ultimoCarinho < 2000) return;   // evita toques repetidos sem querer
    ultimoCarinho = Date.now();
    document.querySelectorAll("#carinhoBotoes button").forEach(b => { b.disabled = true; });
    setTimeout(() => document.querySelectorAll("#carinhoBotoes button").forEach(b => { b.disabled = false; }), 2000);
    const { data, error } = await sb.from("carinhos").insert({ sala: codigo, de: eu, tipo }).select("*").single();
    if (error) return erro("erroJogo", "Não consegui mandar o carinho. Confira a internet e tente de novo.");
    linhaV5("carinhos", "INSERT", data);
    dispararPush("carinho", `${nomeDe(eu)} mandou carinho`, `${nomeDe(eu)} ${CARINHOS[tipo][1]}`);
    $("carinhoEnviado").textContent = `${CARINHOS[tipo][0]} enviado`;
    setTimeout(() => { $("carinhoEnviado").textContent = ""; }, 2000);
  }
  function mostrarCarinho(row) {
    const c = CARINHOS[row.tipo];
    if (!c) return;
    $("carinhoEmoji").textContent = "";
    $("carinhoEmoji").appendChild(icone(c[0], 48));
    $("carinhoTexto").textContent = `${nomeDe(row.de)} ${c[1]}`;
    const a = $("carinhoAnim");
    a.classList.remove("anima"); a.hidden = false; void a.offsetWidth; a.classList.add("anima");
    vibrar([100, 50, 100]);
    clearTimeout(timerCarinho);
    timerCarinho = setTimeout(() => { a.hidden = true; a.classList.remove("anima"); }, 2200);
  }
  escutar("carinhos", (ev, row, antes) => {
    if (ev !== "INSERT" || antes || row.de === eu) return;
    mostrarCarinho(row);
    marcarCarinhoVisto(row.criada_em);
  });
  // ao abrir: resumo do que chegou enquanto estava fora (o "visto" fica neste aparelho)
  aoCarregar.carinhos = () => {
    const visto = lerLocal(vistoCarinhos());
    const novos = dados.carinhos.filter(x => x.de !== eu && (!visto || x.criada_em > visto));
    const conta = {};
    novos.forEach(x => { conta[x.tipo] = (conta[x.tipo] || 0) + 1; });
    resumoCarinhos = Object.keys(CARINHOS).filter(t => conta[t]).map(t => `${CARINHOS_ROTULOS[t]} × ${conta[t]}`).join(", ");
    if (novos.length) marcarCarinhoVisto(novos[novos.length - 1].criada_em);
    desenharCarinhos();
  };
  function desenharCarinhos() {
    if (!estado || !estado.fixa || !$("carinhoHoje")) return;
    $("carinhoResumo").hidden = !resumoCarinhos;
    $("carinhoResumoTexto").textContent = resumoCarinhos ? `Enquanto você estava fora: ${resumoCarinhos}` : "";
    const hoje = hojeISO();
    const deHoje = dados.carinhos.filter(x => hojeISO(new Date(x.criada_em)) === hoje);
    const linha = i => {
      const conta = {};
      deHoje.filter(x => x.de === i).forEach(x => { conta[x.tipo] = (conta[x.tipo] || 0) + 1; });
      const partes = Object.keys(CARINHOS).filter(t => conta[t]).map(t => `${CARINHOS[t][0]} ${conta[t]}`);
      return `${nomeDe(i)}: ${partes.length ? partes.join(" · ") : "—"}`;
    };
    $("carinhoHoje").textContent = deHoje.length ? `Hoje · ${linha(eu)} · ${linha(1 - eu)}` : "Hoje ainda sem carinhos.";
  }
  redesenhar("carinhos", desenharCarinhos);

  // mãos juntas: sem banco, por broadcast do Realtime no canal da sala
  const maos = [false, false];
  let juntosDesde = null, timerMaos = null, batidaMaos = null, maosNoite = 0, timerMsgMaos = null;
  const fmtMinSeg = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const fmtTotal = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${m} min` : m ? `${m} min` : `${s} s`; };
  function mudarMaos(quem, segurando, souEu) {
    const antes = maos[0] && maos[1];
    maos[quem] = segurando;
    const agora = maos[0] && maos[1];
    if (!antes && agora) {
      juntosDesde = Date.now();
      clearInterval(batidaMaos);
      // batimento suave (tum-tum e pausa) nos dois ao mesmo tempo: o aparelho da pessoa 1 marca o ritmo
      // e manda um sinal a cada batida; o outro vibra quando o sinal chega
      if (eu === 0) batidaMaos = setInterval(() => {
        vibrar(BATIMENTO);
        try { canal && canal.send({ type: "broadcast", event: "mao", payload: { evento: "batida", jogador: eu } }); } catch (err) { }
      }, 1040);
      clearInterval(timerMaos);
      timerMaos = setInterval(desenharMaos, 250);
    }
    if (antes && !agora) {
      const seg = Math.max(0, Math.round((Date.now() - juntosDesde) / 1000));
      juntosDesde = null;
      clearInterval(batidaMaos); clearInterval(timerMaos);
      maosNoite += seg;
      $("maosMsg").textContent = `Vocês ficaram ${fmtMinSeg(seg)} de mãos dadas`;
      clearTimeout(timerMsgMaos);
      timerMsgMaos = setTimeout(() => { $("maosMsg").textContent = ""; }, 6000);
      // só quem soltou primeiro grava, para não somar duas vezes
      if (souEu && seg > 0) gravarFresco(n => { n.maosTotal = (Number(n.maosTotal) || 0) + seg; });
    }
    desenharMaos();
  }
  function segurar(v) {
    if (!estado || !estado.fixa || maos[eu] === v) return;
    mudarMaos(eu, v, true);
    try { canal && canal.send({ type: "broadcast", event: "mao", payload: { evento: "mao", jogador: eu, segurando: v } }); } catch (err) { }
  }
  // [0, 120, 100, 120, 700] em loop (espera, vibra, pausa, vibra, pausa): no navegador, vibra 120, pausa 100, vibra 120, a cada 1,04 s
  const BATIMENTO = [120, 100, 120];
  function receberMao(p) {
    if (!p || (p.jogador !== 0 && p.jogador !== 1) || p.jogador === eu) return;
    if (p.evento === "companhia" || p.evento === "toqueComp") return receberCompanhia(p);
    if (p.evento === "batida") { if (maos[0] && maos[1]) vibrar(BATIMENTO); return; }
    mudarMaos(p.jogador, !!p.segurando, false);
  }
  // o outro saiu da sala segurando: solta por ele (e este aparelho grava o tempo)
  presencaMudou.push(() => { const o = 1 - eu; if (maos[o] && !presentes.has(o)) mudarMaos(o, false, true); });
  function desenharMaos() {
    if (!estado || !$("maosCoracao")) return;
    const o = 1 - eu, nOutro = nomeDe(o);
    const c = $("maosCoracao");
    c.classList.toggle("juntos", maos[0] && maos[1]);
    c.classList.toggle("sozinho", maos[eu] && !maos[o]);
    c.classList.toggle("chamando", !maos[eu] && maos[o]);
    $("maosStatus").textContent = maos[0] && maos[1] ? `juntos há ${fmtMinSeg(Math.floor((Date.now() - juntosDesde) / 1000))}`
      : maos[eu] ? `Esperando ${nOutro}…` : maos[o] ? `${nOutro} está segurando. Segure junto!` : "Segure junto";
    const t = Number(estado.maosTotal) || 0;
    $("maosTotal").textContent = t ? `Tempo total de mãos dadas: ${fmtTotal(t)}` : "";
  }
  extrasDaCasa.push(() => { desenharCarinhos(); desenharMaos(); });

  // ---------- v6: mapa da saudade (sem mapa de verdade: um desenho em SVG) ----------
  const cidadeValida = x => !!(x && typeof x.nome === "string" && x.nome.trim());
  const temCoord = x => cidadeValida(x) && Number.isFinite(x.lat) && Number.isFinite(x.lng);
  function haversineKm(a, b) {
    const R = 6371, rad = g => g * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(h)));
  }
  function distanciaKm(e) {
    const [a, b] = e.cidades;
    if (temCoord(a) && temCoord(b)) return haversineKm(a, b);
    return Number.isFinite(e.distanciaManual) ? e.distanciaManual : null;
  }
  const resultadosCidade = [[], []];
  async function buscarCidade(i) {
    const q = $("cidadeBusca" + i).value.replace(/\s+/g, " ").trim().slice(0, 80);
    if (q.length < 2) return;
    erro("erroMapa", "");
    $("cidadeBuscar" + i).disabled = true;
    try {
      const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 10000);
      const r = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=pt-BR&q=" + encodeURIComponent(q), { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error("http");
      const lista = await r.json();
      resultadosCidade[i] = (Array.isArray(lista) ? lista : []).map(x => ({
        nome: String(x.display_name || "").split(",").slice(0, 2).join(",").trim().slice(0, 60),
        completo: String(x.display_name || "").slice(0, 160),
        lat: Number(x.lat), lng: Number(x.lon)
      })).filter(x => x.nome && Number.isFinite(x.lat) && Number.isFinite(x.lng));
      if (!resultadosCidade[i].length) erro("erroMapa", "Nenhuma cidade encontrada. Confira o nome ou use só o nome.");
    } catch (err) {
      resultadosCidade[i] = [];
      erro("erroMapa", "Não consegui buscar agora. Use só o nome e, se quiser, a distância em km.");
    }
    $("cidadeBuscar" + i).disabled = false;
    desenharMapa();
  }
  function escolherCidade(i, c) {
    resultadosCidade[i] = [];
    gravar(n => { n.cidades[i] = c; });
  }
  function soNomeCidade(i) {
    const nome = $("cidadeBusca" + i).value.replace(/\s+/g, " ").trim().slice(0, 60);
    if (nome.length < 2) return erro("erroMapa", "Digite o nome da cidade.");
    erro("erroMapa", "");
    escolherCidade(i, { nome, lat: null, lng: null });
  }
  function salvarDistanciaManual() {
    const v = $("distManual").value.trim();
    const km = v === "" ? null : Math.round(Number(v));
    if (km !== null && !(km >= 0 && km <= 40000)) return erro("erroMapa", "Distância entre 0 e 40.000 km.");
    erro("erroMapa", "");
    gravar(n => { n.distanciaManual = km; });
  }
  const SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs, texto) {
    const x = document.createElementNS(SVGNS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => x.setAttribute(k, v));
    if (texto !== undefined) x.textContent = texto;
    return x;
  }
  function desenharMapa() {
    if (!estado || !estado.fixa || !$("mapaSvg")) return;
    const e = estado, km = distanciaKm(e);
    const hoje0 = e.reencontro && diasAte(e.reencontro) === 0;
    const nomes = [0, 1].map(i => (cidadeValida(e.cidades[i]) ? e.cidades[i].nome : nomeDe(i)).split(",")[0].slice(0, 22));
    const svg = $("mapaSvg");
    svg.textContent = "";
    svg.classList.toggle("juntos", !!hoje0);
    svg.appendChild(svgEl("line", { x1: 50, y1: 60, x2: 270, y2: 60, class: "mapa-linha" }));
    const g0 = svgEl("g", { class: "mapa-ponto p0" }), g1 = svgEl("g", { class: "mapa-ponto p1" });
    g0.append(svgEl("circle", { cx: 50, cy: 60, r: 9 }), svgEl("text", { x: 50, y: 95, "text-anchor": "middle" }, nomes[0]));
    g1.append(svgEl("circle", { cx: 270, cy: 60, r: 9 }), svgEl("text", { x: 270, y: 95, "text-anchor": "middle" }, nomes[1]));
    const mc = document.createElementNS("http://www.w3.org/2000/svg", "use"); mc.setAttribute("href", "icones.svg#marca"); mc.setAttribute("x", "148"); mc.setAttribute("y", "56"); mc.setAttribute("width", "24"); mc.setAttribute("height", "24"); svg.append(g0, g1, mc);
    $("mapaKm").textContent = hoje0 ? "Hoje é 0 km" : km !== null ? `${km.toLocaleString("pt-BR")} km de saudade` : "Digam as cidades de vocês para ver a distância";
    tickContador();   // "Faltam 8 dias, 14 h…" ao vivo
    // configuração "Nossas cidades"
    [0, 1].forEach(i => {
      $("cidadeRotulo" + i).textContent = `Cidade de ${nomeDe(i)}`;
      $("cidadeAtual" + i).textContent = cidadeValida(e.cidades[i]) ? `${e.cidades[i].nome}${temCoord(e.cidades[i]) ? "" : " (só o nome)"}` : "";
      const ul = $("cidadeOpcoes" + i);
      ul.textContent = "";
      resultadosCidade[i].forEach(c => {
        const li = el("li"), b = el("button", "linkbtn", c.completo);
        b.type = "button";
        b.addEventListener("click", () => escolherCidade(i, { nome: c.nome, lat: c.lat, lng: c.lng }));
        li.appendChild(b); ul.appendChild(li);
      });
    });
    const semCoord = !(temCoord(e.cidades[0]) && temCoord(e.cidades[1]));
    $("distManualBox").hidden = !semCoord;
    if (document.activeElement !== $("distManual")) $("distManual").value = Number.isFinite(e.distanciaManual) ? String(e.distanciaManual) : "";
  }

  // ---------- v6: linha do tempo do casal ----------
  const SUGESTOES_MARCO = [["heart", "Primeiro encontro"], ["heart", "Primeiro beijo"], ["gem", "Pedido"], ["plane", "Viagem"], ["cake", "Aniversário"], ["house", "Visita"]];
  const mesesEntre = (de, ate) => {
    const [a1, m1, d1] = de.split("-").map(Number), [a2, m2, d2] = ate.split("-").map(Number);
    return (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  };
  const principal = () => dados.marcos.find(m => m.principal) || null;
  let marcoEditando = null;
  function abrirMarco(m) {
    marcoEditando = m || null;
    erro("erroMarco", "");
    $("dlgMarcoTitulo").textContent = m ? "Editar marco" : "Novo marco";
    $("marcoTitulo").value = m ? m.titulo : "";
    $("marcoData").value = m ? m.data : "";
    $("marcoData").max = hojeISO();
    $("marcoDescricao").value = m && m.descricao ? m.descricao : "";
    const icSel = m && m.icone ? m.icone : (m && m.emoji ? iconeDeEmoji(m.emoji, "calendar-heart") : "calendar-heart");
    $("marcoIcone").value = icSel;
    document.querySelectorAll("#marcoIcones .btn-icone-opcao").forEach(b => {
      b.classList.toggle("selecionado", b.dataset.icone === icSel);
    });
    $("marcoPrincipal").checked = !!(m && m.principal);
    $("dlgMarco").showModal();
  }
  async function salvarMarco(ev) {
    ev.preventDefault();
    const titulo = $("marcoTitulo").value.replace(/\s+/g, " ").trim().slice(0, 80);
    const data = $("marcoData").value;
    const descricao = $("marcoDescricao").value.trim().slice(0, 300) || null;
    const iconeNome = $("marcoIcone").value || "calendar-heart";
    const emoji = EMOJI_DE_ICONE[iconeNome] || "✨";
    const ehPrincipal = $("marcoPrincipal").checked;
    if (!titulo) return erro("erroMarco", "Dê um título ao marco.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("erroMarco", "Escolha a data.");
    $("salvarMarco").disabled = true;
    // só um principal por sala: desmarca o anterior antes
    const antigo = principal();
    if (ehPrincipal && antigo && (!marcoEditando || antigo.id !== marcoEditando.id)) {
      const r = await sb.from("marcos").update({ principal: false }).eq("id", antigo.id);
      if (!r.error) linhaV5("marcos", "UPDATE", { ...antigo, principal: false });
    }
    const campos = { titulo, data, descricao, icone: iconeNome, emoji, principal: ehPrincipal };
    const { data: linha, error } = marcoEditando
      ? await sb.from("marcos").update(campos).eq("id", marcoEditando.id).select("*").single()
      : await sb.from("marcos").insert({ sala: codigo, autor: nomeDe(eu), ...campos }).select("*").single();
    $("salvarMarco").disabled = false;
    if (error || !linha) return erro("erroMarco", "Não consegui salvar. Confira a internet e tente de novo.");
    linhaV5("marcos", marcoEditando ? "UPDATE" : "INSERT", linha);
    $("dlgMarco").close();
  }
  async function apagarMarco(m) {
    if (!await perguntar(`Apagar o marco "${m.titulo}"?`)) return;
    const { error } = await sb.from("marcos").delete().eq("id", m.id);
    if (error) return erro("erroJogo", "Não consegui apagar. Confira a internet e tente de novo.");
    linhaV5("marcos", "DELETE", { id: m.id });
  }
  function desenharHistoria() {
    if (!$("listaMarcos")) return;
    const ul = $("listaMarcos");
    ul.textContent = "";
    const lista = dados.marcos.slice().sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    $("marcosVazio").hidden = !!lista.length;
    lista.forEach(m => {
      const li = el("li", "marco" + (m.principal ? " principal" : ""));
      const icSpan = el("span", "marco-emoji");
      icSpan.appendChild(icone(m.icone || iconeDeEmoji(m.emoji, "calendar-heart"), 20));
      li.appendChild(icSpan);
      const info = el("div", "info");
      info.append(el("span", "tag", dataBR(m.data) + (m.principal ? " · início do namoro" : "")), el("span", "t", m.titulo));
      if (m.descricao) info.appendChild(el("span", "marco-desc", m.descricao));
      const acoes = el("div", "acoes");
      const ed = el("button", "linkbtn", "Editar"); ed.type = "button"; ed.addEventListener("click", () => abrirMarco(m));
      const ap = el("button", "linkbtn", "Apagar"); ap.type = "button"; ap.addEventListener("click", () => apagarMarco(m));
      acoes.append(ed, ap);
      info.appendChild(acoes);
      li.appendChild(info);
      ul.appendChild(li);
    });
  }
  // topo da Casa: "Juntos há X dias" e os cartões das datas especiais (só no próprio dia)
  function desenharJuntosHa() {
    if (!$("juntosHa")) return;
    const p = principal(), hoje = hojeISO();
    let txt = "";
    if (p && p.data <= hoje) {
      const dias = -diasAte(p.data), meses = mesesEntre(p.data, hoje);
      txt = `Juntos há ${dias.toLocaleString("pt-BR")} ${dias === 1 ? "dia" : "dias"}`;
      if (meses >= 12) {
        const a = Math.floor(meses / 12), m = meses % 12;
        txt += ` · ${a} ${a === 1 ? "ano" : "anos"}${m ? ` e ${m} ${m === 1 ? "mês" : "meses"}` : ""}`;
      }
    }
    $("juntosHa").textContent = txt;
    $("juntosHa").hidden = !txt;
    const cartoes = [];
    const [ha, hm, hd] = hoje.split("-").map(Number);
    dados.marcos.forEach(m => {
      const [a, mm, d] = m.data.split("-").map(Number);
      if (m.data >= hoje) return;
      if (mm === hm && d === hd) {
        const anos = ha - a;
        cartoes.push(m.principal ? `Feliz ${anos} ${anos === 1 ? "ano" : "anos"} de namoro!` : `Há ${anos} ${anos === 1 ? "ano" : "anos"}: ${m.titulo}`);
      } else if (m.principal && d === hd) {
        const meses = mesesEntre(m.data, hoje);
        cartoes.push(`Feliz mesversário! ${meses} ${meses === 1 ? "mês" : "meses"} juntos`);
      }
    });
    const box = $("datasEspeciais");
    box.textContent = "";
    cartoes.forEach(t => box.appendChild(el("p", "data-especial", t)));
    box.hidden = !cartoes.length;
  }
  redesenhar("marcos", () => { desenharHistoria(); desenharJuntosHa(); });
  extrasDaCasa.push(e => {
    desenharJuntosHa();
    const km = distanciaKm(e);
    $("cardMapaSub").textContent = e.reencontro && diasAte(e.reencontro) === 0 ? "Hoje é 0 km" : km !== null ? `${km.toLocaleString("pt-BR")} km de saudade` : "Nossas cidades";
    $("distMapaTxt").textContent = "Mapa da saudade" + (km !== null ? ` · ${km.toLocaleString("pt-BR")} km` : "");
    $("cardHistoriaSub").textContent = dados.marcos.length ? `${dados.marcos.length} ${dados.marcos.length === 1 ? "marco" : "marcos"}` : "Nossa linha do tempo";
    if (vista === "vMapa") desenharMapa();
  });

  // ---------- v6: pote de motivos ----------
  const dataHora = iso => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  async function guardarMotivo() {
    const texto = $("motivoTexto").value.replace(/\s+/g, " ").trim().slice(0, 280);
    if (texto.length < 3) return erro("erroPote", "Escreva pelo menos 3 letras.");
    erro("erroPote", "");
    $("motivoGuardar").disabled = true;
    const { data, error } = await sb.from("motivos").insert({ sala: codigo, de: eu, texto }).select("*").single();
    $("motivoGuardar").disabled = false;
    if (error) return erro("erroPote", "Não consegui guardar. Confira a internet e tente de novo.");
    $("motivoTexto").value = "";
    linhaV5("motivos", "INSERT", data);
  }
  async function apagarMotivo(m) {
    if (m.de !== eu || !await perguntar("Tirar este motivo do pote?")) return;
    const { error } = await sb.from("motivos").delete().eq("id", m.id);
    if (error) return erro("erroPote", "Não consegui apagar. Confira a internet e tente de novo.");
    linhaV5("motivos", "DELETE", { id: m.id });
  }
  // sorteia um motivo escrito pelo outro: primeiro os nunca lidos, depois os menos lidos
  async function tirarMotivo() {
    const pool = dados.motivos.filter(m => m.de !== eu);
    if (!pool.length) return erro("erroPote", `${nomeDe(1 - eu)} ainda não colocou motivos no pote.`);
    erro("erroPote", "");
    const menor = Math.min(...pool.map(m => m.vezes || 0));
    const opcoes = pool.filter(m => (m.vezes || 0) === menor);
    const m = opcoes[Math.floor(Math.random() * opcoes.length)];
    const campos = { vezes: (m.vezes || 0) + 1, sorteado_em: new Date().toISOString() };
    $("motivoTirar").disabled = true;
    const { error } = await sb.from("motivos").update(campos).eq("id", m.id);
    $("motivoTirar").disabled = false;
    if (error) return erro("erroPote", "Não consegui tirar agora. Confira a internet e tente de novo.");
    linhaV5("motivos", "UPDATE", { ...m, ...campos });
    $("motivoPapelTexto").textContent = m.texto;
    $("motivoPapelDe").textContent = `— ${nomeDe(m.de)}`;
    const papel = $("motivoPapel");
    papel.classList.remove("anima"); papel.hidden = false; void papel.offsetWidth; papel.classList.add("anima");
  }
  // o autor fica sabendo (sem saber qual)
  escutar("motivos", (ev, row, antes) => {
    if (ev === "UPDATE" && antes && row.de === eu && (row.vezes || 0) > (antes.vezes || 0))
      mostrarAviso(novoAviso(`${nomeDe(1 - eu)} tirou um motivo seu do pote`), false);
  });
  function desenharPote() {
    if (!estado || !estado.fixa || !$("poteSvg")) return;
    const outro = 1 - eu;
    const paraMim = dados.motivos.filter(m => m.de === outro);
    const naoLidos = paraMim.filter(m => !(m.vezes > 0)).length;
    $("poteConta").textContent = `No pote: ${paraMim.length} ${paraMim.length === 1 ? "motivo" : "motivos"} · ${naoLidos} ainda não ${naoLidos === 1 ? "lido" : "lidos"}`;
    // o pote enche até 40 motivos
    const nivel = Math.min(1, paraMim.length / 40), alto = 120 * nivel;
    const svg = $("poteSvg");
    svg.textContent = "";
    const defs = svgEl("defs"), clip = svgEl("clipPath", { id: "poteClip" });
    const forma = "M40 30 h80 v10 q14 8 14 26 v70 q0 18 -18 18 h-72 q-18 0 -18 -18 v-70 q0 -18 14 -26 z";
    clip.appendChild(svgEl("path", { d: forma }));
    defs.appendChild(clip);
    svg.append(defs, svgEl("rect", { x: 20, y: 164 - alto, width: 120, height: alto, class: "pote-cheio", "clip-path": "url(#poteClip)" }),
      svgEl("path", { d: forma, class: "pote-vidro" }), svgEl("rect", { x: 36, y: 20, width: 88, height: 12, rx: 4, class: "pote-tampa" }));
    for (let i = 0; i < Math.min(paraMim.length, 14); i++) {
      const pc = document.createElementNS("http://www.w3.org/2000/svg", "use");
      pc.setAttribute("href", "icones.svg#heart");
      pc.setAttribute("x", String(44 + (i * 23) % 76));
      pc.setAttribute("y", String(146 - Math.floor(i / 4) * 16));
      pc.setAttribute("width", "14");
      pc.setAttribute("height", "14");
      svg.appendChild(pc);
    }
    $("motivoTirar").disabled = !paraMim.length;
    $("motivoRotulo").textContent = `Um motivo pelo qual eu te amo, ${nomeDe(outro)}`;
    const meus = dados.motivos.filter(m => m.de === eu).slice().reverse();
    $("meusMotivosQtd").textContent = meus.length ? `(${meus.length})` : "";
    const ul = $("meusMotivos");
    ul.textContent = "";
    meus.forEach(m => {
      const li = el("li"), info = el("div", "info");
      info.append(el("span", "t", m.texto), el("span", "tag", m.vezes > 0 ? `lido ${m.vezes}×` : "ainda não lido"));
      const ap = el("button", "linkbtn", "Apagar"); ap.type = "button"; ap.addEventListener("click", () => apagarMotivo(m));
      li.append(info, ap); ul.appendChild(li);
    });
  }
  redesenhar("motivos", desenharPote);

  // ---------- v6: cartas "Abra quando…" (abre sozinho, sem precisar dos dois) ----------
  const OCASIOES = ["você estiver triste", "sentir saudade", "não conseguir dormir", "o dia for difícil", "estiver feliz", "precisar rir", "brigarmos", "faltar uma semana para o reencontro"];
  let abraEditando = null;
  function abrirNovaAbra(x) {
    abraEditando = x || null;
    erro("erroAbra", "");
    $("dlgAbraTitulo").textContent = x ? "Editar carta Abra quando…" : "Nova carta Abra quando…";
    const conhecida = x && OCASIOES.includes(x.ocasiao);
    $("abraOcasiao").value = !x ? OCASIOES[0] : conhecida ? x.ocasiao : "outra";
    $("abraOutra").value = x && !conhecida ? x.ocasiao : "";
    $("abraOutraLinha").hidden = $("abraOcasiao").value !== "outra";
    $("abraTexto").value = x ? x.texto : "";
    $("abraContador").textContent = `${$("abraTexto").value.length}/1000`;
    $("dlgAbra").showModal();
  }
  async function salvarAbra(ev) {
    ev.preventDefault();
    const ocasiao = ($("abraOcasiao").value === "outra" ? $("abraOutra").value : $("abraOcasiao").value).replace(/\s+/g, " ").trim().slice(0, 60);
    const texto = $("abraTexto").value.trim().slice(0, 1000);
    if (ocasiao.length < 2) return erro("erroAbra", "Escreva a ocasião.");
    if (texto.length < 3) return erro("erroAbra", "Escreva a carta (pelo menos 3 letras).");
    $("salvarAbra").disabled = true;
    // editar só enquanto estiver fechada
    const { data, error } = abraEditando
      ? await sb.from("abra_quando").update({ ocasiao, texto }).eq("id", abraEditando.id).is("aberto_em", null).select("*").maybeSingle()
      : await sb.from("abra_quando").insert({ sala: codigo, de: eu, ocasiao, texto }).select("*").single();
    $("salvarAbra").disabled = false;
    if (error) return erro("erroAbra", "Não consegui salvar. Confira a internet e tente de novo.");
    if (!data) return erro("erroAbra", "Essa carta já foi aberta e não pode mais ser editada.");
    linhaV5("abra_quando", abraEditando ? "UPDATE" : "INSERT", data);
    $("dlgAbra").close();
  }
  async function apagarAbra(x) {
    if (x.de !== eu || x.aberto_em || !await perguntar("Apagar esta carta? Ela ainda não foi aberta.")) return;
    const { error } = await sb.from("abra_quando").delete().eq("id", x.id).is("aberto_em", null);
    if (error) return erro("erroJogo", "Não consegui apagar. Confira a internet e tente de novo.");
    linhaV5("abra_quando", "DELETE", { id: x.id });
  }
  async function abrirAbra(x) {
    if (x.de === eu || x.aberto_em) return;
    if (window.LPLacre && typeof window.LPLacre.pedirAbertura === "function") {
      const ok = await window.LPLacre.pedirAbertura({
        tipo: "abra",
        cabecalho: "É mesmo a hora?",
        titulo: `Abra quando… ${x.ocasiao}`,
        subtitulo: `Carta lacrada de ${nomeDe(x.de)}. Deslize o selo até o fim para romper e ler agora.`,
        acaoRotulo: "Deslize o lacre para abrir"
      });
      if (!ok) return;
    } else if (!await perguntar("É mesmo a hora?", { ok: "Abrir agora" })) {
      return;
    }
    const agora = new Date().toISOString();
    const { data, error } = await sb.from("abra_quando").update({ aberto_em: agora }).eq("id", x.id).is("aberto_em", null).select("*").maybeSingle();
    if (error) return erro("erroJogo", "Não consegui abrir agora. Confira a internet e tente de novo.");
    const linha = data || { ...x, aberto_em: agora };
    linhaV5("abra_quando", "UPDATE", linha);
    lerAbra(linha);
  }
  function lerAbra(x) {
    $("abraLerOcasiao").textContent = `Abra quando… ${x.ocasiao}`;
    $("abraLerTexto").textContent = x.texto;
    $("abraLerDe").textContent = `— ${nomeDe(x.de)}`;
    $("dlgAbraLer").showModal();
  }
  escutar("abra_quando", (ev, row, antes) => {
    if (ev === "UPDATE" && antes && !antes.aberto_em && row.aberto_em && row.de === eu)
      mostrarAviso(novoAviso(`${nomeDe(1 - eu)} abriu a carta "Abra quando… ${row.ocasiao}"`), false);
  });
  function desenharAbra() {
    if (!estado || !estado.fixa || !$("abraFechadas")) return;
    const outro = 1 - eu;
    const paraMim = dados.abra_quando.filter(x => x.de === outro && !x.aberto_em);
    const minhas = dados.abra_quando.filter(x => x.de === eu).slice().reverse();
    const abertas = dados.abra_quando.filter(x => x.aberto_em).sort((a, b) => (a.aberto_em < b.aberto_em ? 1 : -1));
    $("abraParaMimTitulo").textContent = `De ${nomeDe(outro)} para você`;
    $("abraVazio").hidden = !!paraMim.length;
    const uf = $("abraFechadas");
    uf.textContent = "";
    paraMim.forEach(x => {
      const li = el("li"), b = el("button", "abra-envelope", `Abra quando… ${x.ocasiao}`);
      b.type = "button"; b.addEventListener("click", () => abrirAbra(x));
      li.appendChild(b); uf.appendChild(li);
    });
    const um = $("abraMinhas");
    um.textContent = "";
    minhas.forEach(x => {
      const li = el("li"), info = el("div", "info");
      info.append(el("span", "t", `Abra quando… ${x.ocasiao}`), el("span", "tag", x.aberto_em ? `aberta em ${dataHora(x.aberto_em)}` : "fechada"));
      li.appendChild(info);
      if (!x.aberto_em) {
        const acoes = el("div", "acoes");
        const ed = el("button", "linkbtn", "Editar"); ed.type = "button"; ed.addEventListener("click", () => abrirNovaAbra(x));
        const ap = el("button", "linkbtn", "Apagar"); ap.type = "button"; ap.addEventListener("click", () => apagarAbra(x));
        acoes.append(ed, ap); li.appendChild(acoes);
      }
      um.appendChild(li);
    });
    $("abraAbertasQtd").textContent = abertas.length ? `(${abertas.length})` : "";
    const ua = $("abraAbertas");
    ua.textContent = "";
    abertas.forEach(x => {
      const li = el("li"), info = el("div", "info");
      info.append(el("span", "tag", `De ${nomeDe(x.de)} · aberta em ${dataHora(x.aberto_em)}`), el("span", "t", `Abra quando… ${x.ocasiao}`), el("span", "abra-texto", x.texto));
      li.appendChild(info); ua.appendChild(li);
    });
  }
  redesenhar("abra_quando", desenharAbra);
  extrasDaCasa.push(() => {
    const outro = 1 - eu;
    const naoLidos = dados.motivos.filter(m => m.de === outro && !(m.vezes > 0)).length;
    $("cardPoteSub").textContent = naoLidos ? `${naoLidos} ${naoLidos === 1 ? "motivo novo" : "motivos novos"}` : "Motivos de um para o outro";
    $("cardPote").classList.toggle("destaque", naoLidos > 0);
    const fechadas = dados.abra_quando.filter(x => x.de === outro && !x.aberto_em).length;
    $("cardAbraSub").textContent = fechadas ? `${fechadas} ${fechadas === 1 ? "carta fechada" : "cartas fechadas"} para você` : "Cartas para a hora certa";
  });

  // ---------- v6: pergunta do dia a dois (sem sequência e sem pontos) ----------
  // Mesma pergunta nos dois: hash de codigo + dia (como o desafio do dia), evitando as dos 30 dias anteriores.
  // Se alguém já respondeu hoje, vale a pergunta gravada na resposta.
  function perguntaDeHoje() {
    const hoje = hojeISO();
    const gravada = dados.respostas_dia.find(r => r.dia === hoje);
    if (gravada) return gravada.pergunta;
    const pool = cartas.filter(c => c.tipo === "pergunta_dia" && !c.sala).sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!pool.length) return null;
    const limite = somarDias(hoje, -30);
    const recentes = new Set(dados.respostas_dia.filter(r => r.dia < hoje && r.dia >= limite).map(r => r.pergunta));
    const livres = pool.filter(c => !recentes.has(c.texto));
    const lista = livres.length ? livres : pool;
    return lista[fnv1a(`${codigo}|${hoje}|pergunta`) % lista.length].texto;
  }
  let editandoResposta = false, paginasDiario = 1;
  async function responderPergunta() {
    const pergunta = perguntaDeHoje();
    const resposta = $("pdResposta").value.trim().slice(0, 500);
    if (!pergunta) return;
    if (!resposta) return erro("erroPergunta", "Escreva a sua resposta.");
    erro("erroPergunta", "");
    const hoje = hojeISO(), minha = dados.respostas_dia.find(r => r.dia === hoje && r.jogador === eu);
    $("pdResponder").disabled = true;
    const { data, error } = minha
      ? await sb.from("respostas_dia").update({ resposta }).eq("id", minha.id).select("*").single()
      : await sb.from("respostas_dia").insert({ sala: codigo, dia: hoje, jogador: eu, pergunta, resposta }).select("*").single();
    $("pdResponder").disabled = false;
    if (error) {
      if (error.code === "23505") { carregarTabela("respostas_dia", codigo); return erro("erroPergunta", "Sua resposta já estava guardada. Confira abaixo."); }
      return erro("erroPergunta", "Não consegui guardar. Confira a internet e tente de novo.");
    }
    editandoResposta = false;
    linhaV5("respostas_dia", minha ? "UPDATE" : "INSERT", data);
  }
  escutar("respostas_dia", (ev, row, antes) => {
    if (ev !== "INSERT" || antes || row.dia !== hojeISO()) return;
    const hoje = hojeISO();
    if ([0, 1].every(i => dados.respostas_dia.some(r => r.dia === hoje && r.jogador === i)))
      mostrarAviso(novoAviso("As respostas de hoje estão abertas"), false);
  });
  function desenharPergunta() {
    if (!estado || !estado.fixa || !$("pdPergunta")) return;
    const hoje = hojeISO(), outro = 1 - eu;
    const p = perguntaDeHoje();
    $("pdPergunta").textContent = p || "Carregando…";
    const minha = dados.respostas_dia.find(r => r.dia === hoje && r.jogador === eu);
    const dele = dados.respostas_dia.find(r => r.dia === hoje && r.jogador === outro);
    const escrevendo = !minha || editandoResposta;
    $("pdForm").hidden = !escrevendo || !p;
    if (escrevendo && minha && document.activeElement !== $("pdResposta") && !$("pdResposta").value) $("pdResposta").value = minha.resposta;
    $("pdResponder").textContent = minha ? "Salvar" : "Responder";
    // a resposta do outro fica escondida até você responder
    $("pdAviso").textContent = !minha && dele ? `${nomeDe(outro)} já respondeu! Responda para ver.` : minha && !dele ? `Esperando ${nomeDe(outro)} responder…` : "";
    const lado = $("pdLado");
    lado.textContent = "";
    lado.hidden = !(minha && dele) || editandoResposta;
    if (minha && dele && !editandoResposta) {
      [[eu, minha], [outro, dele]].forEach(([i, r]) => {
        const b = el("div", "pd-resposta");
        b.append(el("span", "quem", i === eu ? "Você" : nomeDe(i)), el("p", "", r.resposta));
        lado.appendChild(b);
      });
    }
    $("pdMinha").hidden = !(minha && !dele) || editandoResposta;
    $("pdMinha").textContent = minha ? `Sua resposta: ${minha.resposta}` : "";
    $("pdEditar").hidden = !minha || editandoResposta;   // editável até o fim do dia
  }
  function desenharDiarioCasal() {
    if (!$("listaDiario")) return;
    const hoje = hojeISO();
    const dias = [...new Set(dados.respostas_dia.filter(r => r.dia < hoje).map(r => r.dia))].sort().reverse();
    $("diarioVazio").hidden = !!dias.length;
    const ul = $("listaDiario");
    ul.textContent = "";
    dias.slice(0, paginasDiario * 30).forEach(d => {
      const rs = dados.respostas_dia.filter(r => r.dia === d);
      const li = el("li", "diario-dia");
      li.append(el("span", "tag", dataBR(d)), el("p", "pd-pergunta", rs[0].pergunta));
      [0, 1].forEach(i => {
        const r = rs.find(x => x.jogador === i);
        const b = el("div", "pd-resposta" + (r ? "" : " vazia"));
        b.append(el("span", "quem", nomeDe(i)), el("p", "", r ? r.resposta : "sem resposta"));
        li.appendChild(b);
      });
      ul.appendChild(li);
    });
    $("diarioMais").hidden = dias.length <= paginasDiario * 30;
  }
  redesenhar("respostas_dia", () => { desenharPergunta(); desenharDiarioCasal(); });
  extrasDaCasa.push(() => {
    desenharPergunta();
    const n = new Set(dados.respostas_dia.filter(r => r.dia < hojeISO()).map(r => r.dia)).size;
    $("cardDiarioCasalSub").textContent = n ? `${n} ${n === 1 ? "dia" : "dias"} de conversa` : "As perguntas dos outros dias";
  });

  // ---------- v6: encerramento da noite e Boa noite (qualquer sala; o álbum só na fixa) ----------
  // estado.encerrando = { id, por, frases: [null | texto | false (pulou)], frase (boa noite, a mesma nos dois) }
  async function encerrarNoite() {
    if (!estado || !estado.jogadores[1] || estado.encerrando) return;
    if (!await perguntar("Encerrar a noite? A tela abre para os dois.")) return;
    gravar(n => comecarEncerrando(n));
  }
  function comecarEncerrando(n) {
    if (n.encerrando) return;
    const pool = cartas.filter(c => c.tipo === "boa_noite");
    const f = pool.length ? pool[Math.floor(Math.random() * pool.length)].texto : "Boa noite, meu amor.";
    n.encerrando = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), por: eu, frases: [null, null], frase: f };
    n.aviso = novoAviso(`${n.jogadores[eu]} quer encerrar a noite`);
  }
  function enviarFraseNoite(pular) {
    const e = estado && estado.encerrando;
    if (!e || e.frases[eu] !== null) return;
    const txt = pular ? false : $("noiteFrase").value.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!pular && !txt) return erro("erroNoite", "Escreva uma frase ou toque em Pular.");
    erro("erroNoite", "");
    const id = e.id;
    // os dois podem enviar ao mesmo tempo: guarda como pendente e reenvia se sumir
    pendente("noite", x => !x.encerrando || x.encerrando.id !== id, x => x.encerrando.frases[eu] !== null, () => gravarFraseNoite(txt, id));
    gravarFraseNoite(txt, id);
    // na sala fixa, a frase vira um momento do álbum
    if (txt && estado.fixa) {
      sb.from("momentos").insert({ sala: codigo, carta_texto: `Nossa noite em ${dataBR(hojeISO())}`, carta_tipo: "encerramento", frase: txt, autor: nomeDe(eu) })
        .select("*").single().then(({ data }) => { if (data) linhaV5("momentos", "INSERT", data); }, () => { });
    }
  }
  function gravarFraseNoite(txt, id) {
    gravarFresco(n => { if (n.encerrando && n.encerrando.id === id && n.encerrando.frases[eu] === null) n.encerrando.frases[eu] = txt; });
  }
  // tocou sem querer: qualquer um dos dois cancela antes das frases ficarem prontas (o placar não muda)
  function cancelarNoite() {
    const enc = estado && estado.encerrando;
    if (!enc) return;
    const id = enc.id;
    gravar(n => {
      if (!n.encerrando || n.encerrando.id !== id) return;
      n.encerrando = null;
      n.aviso = novoAviso(`${n.jogadores[eu]} cancelou o encerramento da noite.`);
    });
  }
  function boaNoite() {
    if (!estado || !estado.encerrando) return;
    gravar(n => { n.encerrando = null; });
  }
  let noiteAtual = null;
  function desenharNoite(e) {
    const box = $("noite");
    const enc = e && e.encerrando;
    box.hidden = !enc;
    if (!enc) { noiteAtual = null; return; }
    if (noiteAtual !== enc.id) { noiteAtual = enc.id; $("noiteFrase").value = ""; erro("erroNoite", ""); }
    const outro = 1 - eu, prontos = enc.frases.every(f => f !== null);
    $("noiteCancelar").hidden = prontos;
    $("noiteEscrever").hidden = enc.frases[eu] !== null;
    $("noiteEsperando").hidden = enc.frases[eu] === null || prontos;
    $("noiteEsperando").textContent = `Esperando ${nomeDe(outro)}…`;
    // a frase do outro só aparece depois dos dois enviarem ou pularem
    $("noiteFrases").hidden = !prontos;
    $("noiteBoa").hidden = !prontos;
    if (!prontos) return;
    const ul = $("noiteFrases");
    ul.textContent = "";
    [eu, outro].forEach(i => {
      const li = el("li", enc.frases[i] ? "" : "pulou");
      li.append(el("span", "quem", i === eu ? "Você" : nomeDe(i)), el("p", "", enc.frases[i] || "pulou"));
      ul.appendChild(li);
    });
    $("noiteBoaFrase").textContent = enc.frase || "";
    tickContador();
    $("noiteMaos").textContent = maosNoite > 0 ? `Hoje vocês ficaram ${fmtMinSeg(maosNoite)} de mãos dadas` : "";
  }

  // ---------- v6: nossa playlist (só sala fixa) ----------
  let nossas = [];   // { musica_id, marcado_por, criada_em }
  const idMusicaAtual = m => (m && (m.id || (musicas.find(x => x.url === m.url) || {}).id)) || null;
  const ehNossa = id => nossas.some(x => x.musica_id === id);
  async function carregarNossas(c) {
    const { data, error } = await sb.from("musicas_nossas").select("musica_id, marcado_por, criada_em, sala").eq("sala", c);
    if (c !== codigo) return;
    nossas = error || !data ? [] : data;
    desenharNossas();
  }
  function comNossas(ch, c) {
    const mudou = (ev, row) => {
      if (!row || row.sala !== codigo) return;
      nossas = nossas.filter(x => x.musica_id !== row.musica_id);
      if (ev !== "DELETE") nossas.push({ musica_id: row.musica_id, marcado_por: row.marcado_por, criada_em: row.criada_em, sala: row.sala });
      desenharNossas();
    };
    return ch
      .on("postgres_changes", { event: "*", schema: "public", table: "musicas_nossas", filter: `sala=eq.${c}` }, p => mudou(p.eventType, p.eventType === "DELETE" ? p.old : p.new))
      // DELETE não é filtrável: a linha antiga vem inteira (replica identity full) e traz a sala
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "musicas_nossas" }, p => mudou("DELETE", p.old));
  }
  async function alternarNossa(id) {
    if (!estado || !estado.fixa || !id) return;
    const tinha = ehNossa(id);
    $("trilhaNossa").disabled = true;
    const { error } = tinha
      ? await sb.from("musicas_nossas").delete().eq("sala", codigo).eq("musica_id", id)
      : await sb.from("musicas_nossas").insert({ sala: codigo, musica_id: id, marcado_por: nomeDe(eu) });
    $("trilhaNossa").disabled = false;
    if (error && error.code !== "23505") return erro("erroJogo", "Não consegui marcar a música. Confira a internet e tente de novo.");
    nossas = nossas.filter(x => x.musica_id !== id);
    if (!tinha) nossas.push({ musica_id: id, marcado_por: nomeDe(eu), criada_em: new Date().toISOString(), sala: codigo });
    desenharNossas();
  }
  // "Trilha: só as nossas" vale com pelo menos 5 marcadas
  const soNossasAtivo = () => !!(estado && estado.fixa && estado.playlistSoNossas && nossas.length >= 5);
  let tocandoNossa = null;
  function desenharNossas() {
    if (!estado) return;
    const m = estado.musica, id = idMusicaAtual(m);
    const b = $("trilhaNossa");
    b.hidden = !estado.fixa || !id;
    const marcada = !!id && ehNossa(id);
    b.textContent = "";
    b.append(icone("heart", 16, marcada ? "icone-cheio" : ""), document.createTextNode(" Nossa"));
    b.setAttribute("aria-pressed", String(marcada));
    $("soNossasLinha").hidden = !estado.fixa || !permitido("trilha");
    $("cardPlaylist").hidden = !permitido("trilha");
    $("soNossas").checked = !!estado.playlistSoNossas;
    $("soNossasAviso").hidden = !(estado.fixa && estado.playlistSoNossas && nossas.length < 5);
    $("cardPlaylistSub").textContent = nossas.length ? `${nossas.length} ${nossas.length === 1 ? "música" : "músicas"}` : "Marque suas favoritas na trilha";
    if (!$("listaNossas")) return;
    const porId = new Map(musicas.map(x => [x.id, x]));
    const lista = nossas.filter(x => porId.has(x.musica_id)).sort((a, b) => (a.criada_em < b.criada_em ? 1 : -1));
    $("nossasVazio").hidden = !!lista.length;
    const ul = $("listaNossas");
    ul.textContent = "";
    lista.forEach(x => {
      const mu = porId.get(x.musica_id);
      const li = el("li", "nossa-musica"), info = el("div", "info");
      info.append(el("span", "t", mu.titulo), el("span", "tag", `${mu.artista} · marcada por ${x.marcado_por}`));
      const acoes = el("div", "acoes");
      const a = el("a", "spotify", "Abrir no Spotify"); a.href = mu.url; a.target = "_blank"; a.rel = "noopener";
      const t = el("button", "linkbtn", "Tocar aqui"); t.type = "button";
      const player = el("div", "trilha-player");
      t.addEventListener("click", () => {
        const fid = idFaixa(mu.url);
        if (!fid) return;
        document.querySelectorAll("#listaNossas .trilha-player").forEach(p => { p.textContent = ""; });
        const f = document.createElement("iframe");
        f.src = "https://open.spotify.com/embed/track/" + encodeURIComponent(fid);
        f.width = "100%"; f.height = "80"; f.loading = "lazy";
        f.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
        f.title = "Player do Spotify";
        player.appendChild(f);
        tocandoNossa = x.musica_id;
      });
      acoes.append(a, t);
      info.appendChild(acoes);
      li.append(info);
      li.appendChild(player);
      ul.appendChild(li);
    });
  }

  // ---------- configurações da sala (controladas pelo dono) ----------
  // A config fica em `salas_config` (fora do `estado`): todo mundo lê, só o dono muda (função sala_config_salvar,
  // que confere o token). O token do dono fica só no localStorage deste aparelho; o banco guarda o hash.
  const ORDEM_CFG = ["romantico", "leve", "criativo", "picante", "pesado"];
  const ordCfg = n => ORDEM_CFG.indexOf(n);
  const CONFIG_PADRAO = {
    versao: 1,
    niveis: { romantico: true, leve: true, criativo: true, picante: false, pesado: false },
    chipsQuemMuda: "todos",
    midia: { ativo: false },
    posicoes: { ativo: false, nivelMax: "picante", climas: ["romantica"], dificuldadeMax: "facil" },
    poses: { ativo: false, nivelMax: "leve", video: false },
    ia: { ativo: false, nivelMax: "leve", poses: false },
    eventos: { ativo: false, nivelMax: "leve", tipos: { efeito: true, duelo: true, sintonia: true, missao_dupla: true, sequencia: true } },
    missaoSecreta: { ativo: false, nivelMax: "leve" },
    reverso: { ativo: true },
    trilha: { ativo: true, nivelMax: "leve" },
    desafioDoDia: { ativo: true, nivelMax: "leve" },
    semana: { ativo: true, nivelMax: "leve" },
    envelopes: { ativo: true, desafioNivelMax: "leve" },
    cartasDeVoces: { ativo: true, nivelMax: "leve" },
    conquistasOusadia: { ativo: false },
    presencial: { ativo: true },
    chamadas: { presenca: true },
    fatura: { vales: true },
    cardapio: { ativo: true },
    clausulas: { ativo: true },
    silencio: { ativo: true },
    investigacao: { ativo: true },
    jogos: { ativo: true }
  };
  // merge profundo: o padrão preenche o que faltar (e o que vier com tipo errado)
  function mesclar(pad, x) {
    if (Array.isArray(pad)) return Array.isArray(x) ? x.filter(v => typeof v === "string") : pad.slice();
    if (pad && typeof pad === "object") {
      const out = {}, obj = x && typeof x === "object" && !Array.isArray(x) ? x : {};
      Object.keys(pad).forEach(k => { out[k] = mesclar(pad[k], obj[k]); });
      return out;
    }
    return typeof x === typeof pad ? x : pad;
  }
  function mesclarConfig(x) {
    const c = mesclar(CONFIG_PADRAO, x);
    if (!ORDEM_CFG.some(n => c.niveis[n])) c.niveis = { ...CONFIG_PADRAO.niveis };   // pelo menos um nível
    if (!["todos", "dono"].includes(c.chipsQuemMuda)) c.chipsQuemMuda = "todos";
    Object.keys(c).forEach(k => {
      const m = c[k];
      if (m && typeof m === "object") ["nivelMax", "desafioNivelMax"].forEach(ch => { if (ch in m && ordCfg(m[ch]) < 0) m[ch] = CONFIG_PADRAO[k][ch]; });
    });
    if (!["facil", "media", "dificil"].includes(c.posicoes.dificuldadeMax)) c.posicoes.dificuldadeMax = "facil";
    return c;
  }
  let config = mesclarConfig({});
  let temDono = false, donoIndice = null, souDono = false, configPronta = false;

  // nível máximo da sala e nível efetivo de cada modo (o menor entre o nivelMax do modo e o da sala)
  const nivelMaxSala = () => ORDEM_CFG.filter(n => config.niveis[n]).pop() || "leve";
  function efetivo(recurso) {
    const m = config[recurso] || {};
    const n = m.desafioNivelMax || m.nivelMax || "pesado";
    return ordCfg(n) <= ordCfg(nivelMaxSala()) ? n : nivelMaxSala();
  }
  // modos cujo conteúdo são cartas: o nível também precisa existir na sala
  const MODO_DE_CARTAS = new Set(["eventos", "missaoSecreta", "desafioDoDia", "semana", "envelopes", "cartasDeVoces", "ia"]);
  // A regra central: tudo que aparece ou é sorteado passa por aqui.
  function permitido(recurso, nivel) {
    if (recurso === "nivel") return !!config.niveis[nivel];
    const m = config[recurso];
    if (!m || !m.ativo) return false;
    if (nivel === undefined || nivel === null) return true;
    if (ordCfg(nivel) < 0 || ordCfg(nivel) > ordCfg(efetivo(recurso))) return false;
    return MODO_DE_CARTAS.has(recurso) ? !!config.niveis[nivel] : true;
  }
  // uma carta do baralho pode sair nesta sala?
  function cartaPermitida(c) {
    if (!c || !permitido("nivel", c.nivel)) return false;
    if (c.midia && !permitido("midia")) return false;
    if (c.sala && !permitido("cartasDeVoces", c.nivel)) return false;
    if (c.tipo === "sequencia") {
      const et = etapasDe(c);
      if (!et) return false;
      if (et.some(x => RE_ENVIO.test(x.texto)) && !permitido("midia")) return false;
    }
    return true;
  }
  // o nível permitido mais alto até `nivel` (ou o mais leve permitido, se nenhum abaixo)
  function limitarNivel(recurso, nivel) {
    const ok = ORDEM_CFG.filter(n => (recurso === "nivel" ? permitido("nivel", n) : permitido(recurso, n)));
    if (!ok.length) return null;
    const abaixo = ok.filter(n => ordCfg(n) <= ordCfg(nivel));
    return abaixo.length ? abaixo[abaixo.length - 1] : ok[0];
  }
  // seletores de nível: esconde o que não pode e ajusta o valor para o permitido mais alto abaixo
  function limitarSelectNiveis(sel, pode) {
    if (!sel) return;
    [...sel.options].forEach(o => { const ok = pode(o.value); o.hidden = !ok; o.disabled = !ok; });
    if (!pode(sel.value)) {
      const oks = [...sel.options].filter(o => !o.disabled);
      const abaixo = oks.filter(o => ordCfg(o.value) <= ordCfg(sel.value));
      if (oks.length) sel.value = (abaixo.length ? abaixo[abaixo.length - 1] : oks[0]).value;
    }
  }
  const maisLeve = () => (config.niveis.leve ? "leve" : ORDEM_CFG.find(n => config.niveis[n]) || "leve");
  const niveisDaPartida = lista => { const l = (lista || []).filter(n => config.niveis[n]); return l.length ? l : [maisLeve()]; };

  // token do dono: 24 caracteres sem letras ambíguas, mostrado em blocos de 4
  const ALFABETO_TOKEN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function novoToken() {
    const b = new Uint8Array(24);
    crypto.getRandomValues(b);
    return Array.from(b, x => ALFABETO_TOKEN[x % ALFABETO_TOKEN.length]).join("");
  }
  const chaveToken = c => "lp-dono-" + c;
  const lerToken = c => { try { return localStorage.getItem(chaveToken(c)) || null; } catch (err) { return null; } };
  const salvarToken = (c, t) => { try { localStorage.setItem(chaveToken(c), t); } catch (err) { } };
  const formatarCodigo = t => (t.match(/.{1,4}/g) || []).join("-");
  const normalizarCodigo = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

  async function carregarConfig(c) {
    const { data, error } = await sb.from("salas_config").select("config, dono").eq("sala", c).maybeSingle();
    if (c !== codigo) return;
    aplicarLinhaConfig(error ? null : data);
    conferirDono(c);
  }
  function aplicarLinhaConfig(row) {
    if (!(timerSalvarCfg || salvandoCfg)) config = mesclarConfig(row && row.config);
    temDono = !!row && (row.dono === 0 || row.dono === 1);
    donoIndice = temDono ? row.dono : null;
    configPronta = true;
    redesenharConfig();
  }
  async function conferirDono(c) {
    const t = lerToken(c);
    let sou = false;
    if (t) {
      const { data, error } = await sb.rpc("sala_sou_dono", { p_sala: c, p_token: t });
      sou = !error && data === true;
    }
    if (c !== codigo || lerToken(c) !== t) return;   // mudou no meio do caminho
    if (sou !== souDono) { souDono = sou; redesenharConfig(); }
  }
  // assumir a sala (criar ou sala antiga sem dono): gera o token, reivindica e mostra o código uma vez
  async function assumirDono(jogador) {
    const c = codigo;
    if (!c) return false;
    const t = novoToken();
    const { data, error } = await sb.rpc("sala_reivindicar", { p_sala: c, p_token: t, p_jogador: jogador, p_config: mesclarConfig({}) });
    if (c !== codigo) return false;
    if (error) { erro("erroDono", "Não consegui assumir agora. Confira a internet e tente de novo."); return false; }
    if (data !== true) { erro("erroDono", "Esta sala já tem dono."); carregarConfig(c); return false; }
    salvarToken(c, t);
    souDono = true; temDono = true; donoIndice = jogador;
    erro("erroDono", "");
    mostrarCodigoDono(t);
    carregarConfig(c);
    return true;
  }
  function mostrarCodigoDono(t) {
    $("codigoDono").textContent = formatarCodigo(t);
    $("codigoDonoCopiado").textContent = "";
    $("dlgCodigoDono").showModal();
  }
  async function copiarCodigoDono() {
    try { await navigator.clipboard.writeText($("codigoDono").textContent); $("codigoDonoCopiado").textContent = "Copiado"; }
    catch (err) { $("codigoDonoCopiado").textContent = "Não consegui copiar. Anote o código."; }
  }
  // Entrar como dono: só o campo do código; com o código certo, este aparelho vira dono
  function abrirEntrarDono() {
    $("entrarDonoCodigo").value = "";
    erro("erroEntrarDono", "");
    $("dlgEntrarDono").showModal();
  }
  async function entrarComoDono(ev) {
    ev.preventDefault();
    const c = codigo, t = normalizarCodigo($("entrarDonoCodigo").value);
    if (!c || t.length < 20) return erro("erroEntrarDono", "Código inválido");
    $("entrarDonoOk").disabled = true;
    const { data, error } = await sb.rpc("sala_sou_dono", { p_sala: c, p_token: t });
    $("entrarDonoOk").disabled = false;
    if (error) return erro("erroEntrarDono", "Não consegui conferir agora. Confira a internet e tente de novo.");
    if (data !== true) return erro("erroEntrarDono", "Código inválido");
    salvarToken(c, t);
    souDono = true;
    $("dlgEntrarDono").close();
    redesenharConfig();
  }
  // redesenha tudo que depende da config (quem chama: carga, Realtime, mudanças do dono)
  function redesenharConfig() {
    if (!estado) return;
    $("semDono").hidden = !configPronta || temDono;
    $("entrarDono").hidden = !configPronta || !temDono || souDono;
    if (typeof desenharEntradaConfig === "function") desenharEntradaConfig();
    aplicar(estado, true, true);
    desenharCasa(estado);
    desenharDiario();
    desenharExtras();
    desenharConquistas();
    desenharNossas();
  }

  // ---------- tela de Configurações (só existe no DOM do aparelho do dono) ----------
  let timerSalvarCfg = null, salvandoCfg = 0, statusCfg = "", avisoNiveisCfg = "";
  // entradas: Configurações no menu da sala e um card na Casa, criados só para o dono
  function desenharEntradaConfig() {
    const menu = document.querySelector(".ajustes");
    let bm = $("abrirConfigMenu"), bc = $("cardConfig");
    if (souDono) {
      if (!bm && menu) {
        bm = el("button", "linkbtn", "Configurações"); bm.prepend(icone("settings", 16)); bm.id = "abrirConfigMenu"; bm.type = "button";
        bm.addEventListener("click", abrirConfig);
        menu.insertBefore(bm, $("som").nextSibling);
      }
      if (!bc) {
        bc = el("button", "casa-card"); bc.id = "cardConfig"; bc.type = "button";
        const icCfg = el("span", "ic"); icCfg.appendChild(icone("settings", 20)); bc.append(icCfg, el("b", "", "Configurações"), el("span", "sub", "Só você vê"));
        bc.addEventListener("click", abrirConfig);
        $("perfilConfig").appendChild(bc);
      }
    } else {
      if (bm) bm.remove();
      if (bc) bc.remove();
      const d = $("dlgConfig");
      if (d) { d.close(); d.remove(); }
    }
  }
  function abrirConfig() {
    if (!souDono) return;
    let d = $("dlgConfig");
    if (!d) {
      d = el("dialog", "dlg-posicoes dlg-config"); d.id = "dlgConfig";
      d.setAttribute("aria-label", "Configurações da sala");
      d.addEventListener("close", () => d.remove());
      document.body.appendChild(d);
    }
    statusCfg = "";
    desenharTelaConfig();
    if (!d.open) d.showModal();
  }
  // cada mudança: aplica as regras, redesenha e salva a config inteira (juntando toques em 500 ms)
  const NIVEL_INICIAL_MODO = { posicoes: "picante" };
  function mudarConfig(fn) {
    if (!souDono) return;
    const novo = structuredClone(config);
    fn(novo);
    config = mesclarConfig(novo);
    statusCfg = "Salvando…";
    avisoNiveisCfg = "";
    clearTimeout(timerSalvarCfg);
    timerSalvarCfg = setTimeout(salvarConfig, 500);
    redesenharConfig();
    desenharTelaConfig();
  }
  function ligarModo(cfg, recurso, ligar) {
    const m = cfg[recurso];
    if (ligar && !m.ativo) {
      // ao ligar, começa no nível mais baixo que o modo aceita
      if ("nivelMax" in m) m.nivelMax = NIVEL_INICIAL_MODO[recurso] || "leve";
      if ("desafioNivelMax" in m) m.desafioNivelMax = "leve";
      if (recurso === "posicoes") { m.dificuldadeMax = "facil"; if (!m.climas.length) m.climas = ["romantica"]; }
    }
    m.ativo = !!ligar;
  }
  async function salvarConfig() {
    timerSalvarCfg = null;
    const c = codigo, t = lerToken(c);
    salvandoCfg++;
    const { error } = await sb.rpc("sala_config_salvar", { p_sala: c, p_token: t, p_config: config });
    salvandoCfg--;
    if (c !== codigo) return;
    statusCfg = error ? "Não consegui salvar. Confira a internet e tente de novo." : "Salvo";
    if (error && /dono/.test(error.message || "")) { statusCfg = "Este aparelho não é mais o dono."; conferirDono(c); }
    const s = $("cfgStatus");
    if (s) s.textContent = statusCfg;
  }
  async function gerarNovoCodigo() {
    if (!await perguntar("Gerar um novo código? O código antigo para de funcionar em todos os aparelhos.")) return;
    const c = codigo, t = lerToken(c), novo = novoToken();
    const { error } = await sb.rpc("sala_dono_trocar", { p_sala: c, p_token_atual: t, p_token_novo: novo });
    if (error) { statusCfg = "Não consegui gerar o código. Confira a internet e tente de novo."; return desenharTelaConfig(); }
    salvarToken(c, novo);
    mostrarCodigoDono(novo);
    // regrava a config para os outros aparelhos conferirem se ainda são donos
    sb.rpc("sala_config_salvar", { p_sala: c, p_token: novo, p_config: config }).then(() => { }, () => { });
  }
  async function passarCoroa() {
    const outro = 1 - (donoIndice === null ? eu : donoIndice);
    if (!estado.jogadores[outro]) return;
    const { error } = await sb.rpc("sala_dono_indice", { p_sala: codigo, p_token: lerToken(codigo), p_jogador: outro });
    statusCfg = error ? "Não consegui passar o controle." : `O controle agora aparece para ${nomeDe(outro)}.`;
    if (!error) donoIndice = outro;
    desenharTelaConfig();
  }

  // peças da tela
  function cfgInterruptor(rotulo, ligado, aoMudar, chave) {
    const l = el("label", "cfg-item");
    const i = el("input"); i.type = "checkbox"; i.checked = !!ligado;
    if (chave) i.dataset.cfg = chave;
    i.addEventListener("change", () => aoMudar(i.checked));
    l.append(i, el("span", "", rotulo));
    return l;
  }
  function cfgSeletor(rotulo, opcoes, valor, aoMudar, chave) {
    const l = el("label", "cfg-sel");
    l.appendChild(el("span", "", rotulo));
    const s = el("select");
    if (chave) s.dataset.cfg = chave;
    opcoes.forEach(([v, t]) => { const o = el("option", "", t); o.value = v; s.appendChild(o); });
    s.value = opcoes.some(([v]) => v === valor) ? valor : (opcoes[0] || [""])[0];
    s.addEventListener("change", () => aoMudar(s.value));
    l.appendChild(s);
    return l;
  }
  // níveis oferecidos num seletor: só os que existem na sala (e os que o modo aceita)
  const NIVEIS_DO_MODO = { posicoes: ["picante", "pesado"], poses: ["leve", "picante", "pesado"] };
  function cfgNivelModo(recurso, rotulo) {
    const chave = recurso === "envelopes" ? "desafioNivelMax" : "nivelMax";
    const aceitos = NIVEIS_DO_MODO[recurso] || ORDEM_CFG;
    const opcoes = aceitos.filter(n => (NIVEIS_DO_MODO[recurso] ? ordCfg(n) <= ordCfg(nivelMaxSala()) : config.niveis[n])).map(n => [n, LEVEL_NAMES[n]]);
    if (!opcoes.length) return el("p", "extras-sub", recurso === "posicoes" ? "Ligue o nível Picante ou Pesado da sala para o guia aparecer." : "Nenhum nível disponível para isto com os níveis da sala.");
    return cfgSeletor(rotulo || "Nível máximo", opcoes, efetivo(recurso), v => mudarConfig(c => { c[recurso][chave] = v; }), recurso + "." + chave);
  }
  function cfgModo(recurso, rotulo, extras) {
    const box = el("div", "cfg-modo");
    box.appendChild(cfgInterruptor(rotulo, config[recurso].ativo, v => mudarConfig(c => ligarModo(c, recurso, v)), recurso + ".ativo"));
    if (config[recurso].ativo && extras) {
      const dentro = el("div", "cfg-dentro");
      extras(dentro);
      box.appendChild(dentro);
    }
    return box;
  }
  function cfgSecao(titulo) { const s = el("section", "cfg-secao"); s.appendChild(el("h3", "casa-h3", titulo)); return s; }

  function desenharTelaConfig() {
    const d = $("dlgConfig");
    if (!d || !souDono) return;
    const rolagem = d.scrollTop;
    d.textContent = "";
    const topo = el("div", "pos-topo");
    topo.appendChild(el("h2", "", "Configurações"));
    const fechar = el("button", "linkbtn", "Fechar"); fechar.type = "button"; fechar.addEventListener("click", () => d.close());
    topo.appendChild(fechar);
    d.appendChild(topo);
    const dono = el("div", "cfg-dono");
    dono.appendChild(el("p", "cfg-dono-titulo", "Você é o dono desta sala"));
    if (donoIndice !== null && estado.jogadores[donoIndice]) dono.appendChild(el("p", "extras-sub", `O controle aparece para ${nomeDe(donoIndice)}.`));
    const botoes = el("div", "cfg-botoes");
    const mostrar = el("button", "secondary", "Mostrar código de dono"); mostrar.type = "button";
    mostrar.addEventListener("click", async () => { if (await perguntar("Mostrar o código de dono na tela?")) mostrarCodigoDono(lerToken(codigo)); });
    const gerar = el("button", "secondary", "Gerar novo código"); gerar.type = "button"; gerar.addEventListener("click", gerarNovoCodigo);
    botoes.append(mostrar, gerar);
    const outro = 1 - (donoIndice === null ? eu : donoIndice);
    if (estado.jogadores[outro]) {
      const passar = el("button", "secondary", `Passar o controle para ${nomeDe(outro)}`); passar.type = "button"; passar.addEventListener("click", passarCoroa);
      botoes.appendChild(passar);
    }
    dono.appendChild(botoes);
    const st = el("p", "cfg-status", statusCfg); st.id = "cfgStatus"; st.setAttribute("aria-live", "polite");
    dono.appendChild(st);
    d.appendChild(dono);

    // níveis da sala
    const sn = cfgSecao("Níveis da sala");
    if (!config.niveis.picante || !config.niveis.pesado) sn.appendChild(el("p", "cfg-aviso", "Níveis mais ousados estão desligados nesta sala"));
    if (avisoNiveisCfg) sn.appendChild(el("p", "erro", avisoNiveisCfg));
    ORDEM_CFG.forEach(n => sn.appendChild(cfgInterruptor(LEVEL_NAMES[n], config.niveis[n], v => {
      if (!v && ORDEM_CFG.filter(x => config.niveis[x]).length <= 1) { avisoNiveisCfg = "Pelo menos um nível precisa ficar ligado."; return desenharTelaConfig(); }
      mudarConfig(c => { c.niveis[n] = v; });
    }, "niveis." + n)));
    sn.appendChild(cfgSeletor("Quem muda os níveis na partida", [["todos", "Os dois"], ["dono", "Só o dono"]], config.chipsQuemMuda, v => mudarConfig(c => { c.chipsQuemMuda = v; }), "chipsQuemMuda"));
    d.appendChild(sn);

    const sc = cfgSecao("Conteúdo");
    sc.appendChild(cfgModo("midia", "Cartas com foto, vídeo e áudio"));
    sc.appendChild(cfgModo("conquistasOusadia", "Conquistas de ousadia"));
    d.appendChild(sc);

    const sm = cfgSecao("Modos de jogo");
    sm.appendChild(cfgModo("eventos", "Eventos especiais", box => {
      box.appendChild(cfgNivelModo("eventos"));
      Object.keys(config.eventos.tipos).forEach(t => box.appendChild(cfgInterruptor(TIPO_NOMES[t] || t, config.eventos.tipos[t], v => mudarConfig(c => { c.eventos.tipos[t] = v; }), "eventos.tipos." + t)));
    }));
    sm.appendChild(cfgModo("missaoSecreta", "Missão secreta", box => box.appendChild(cfgNivelModo("missaoSecreta"))));
    sm.appendChild(cfgModo("reverso", "Reverso"));
    sm.appendChild(cfgModo("presencial", "Modo Juntos (presencial)"));
    sm.appendChild(cfgModo("silencio", "Desafio do silêncio (microfone, no modo Juntos)"));
    sm.appendChild(cfgModo("investigacao", "Investigação (mistério cooperativo)"));
    sm.appendChild(cfgModo("jogos", "Jogos (prateleira de jogos rápidos e de noite inteira)"));
    sm.appendChild(cfgInterruptor("Contar chamada pela presença (os dois com a sala aberta)", config.chamadas.presenca, v => mudarConfig(c => { c.chamadas.presenca = v; }), "chamadas.presenca"));
    d.appendChild(sm);

    const sr = cfgSecao("Reencontro");
    sr.appendChild(cfgInterruptor("Vale para quem vence a partida", config.fatura.vales, v => mudarConfig(c => { c.fatura.vales = v; }), "fatura.vales"));
    sr.appendChild(cfgModo("cardapio", "Cardápio secreto de desejos"));
    sr.appendChild(cfgModo("clausulas", "Cláusulas para amanhã (quem perde a partida)"));
    d.appendChild(sr);

    const sg = cfgSecao("Guias");
    sg.appendChild(cfgModo("posicoes", "Guia de posições", box => {
      box.appendChild(cfgNivelModo("posicoes"));
      const climas = el("div", "cfg-climas");
      climas.appendChild(el("span", "", "Climas"));
      Object.entries(POS_CLIMA).forEach(([k, t]) => climas.appendChild(cfgInterruptor(t, config.posicoes.climas.includes(k), v => mudarConfig(c => {
        c.posicoes.climas = v ? [...new Set([...c.posicoes.climas, k])] : c.posicoes.climas.filter(x => x !== k);
      }), "posicoes.climas." + k)));
      box.appendChild(climas);
      box.appendChild(cfgSeletor("Dificuldade máxima", Object.entries(POS_DIF), config.posicoes.dificuldadeMax, v => mudarConfig(c => { c.posicoes.dificuldadeMax = v; }), "posicoes.dificuldadeMax"));
    }));
    sg.appendChild(cfgModo("poses", "Guia de poses", box => {
      box.appendChild(cfgNivelModo("poses"));
      box.appendChild(cfgInterruptor("Incluir vídeos", config.poses.video, v => mudarConfig(c => { c.poses.video = v; }), "poses.video"));
    }));
    d.appendChild(sg);

    const si = cfgSecao("IA");
    si.appendChild(cfgModo("ia", "Ideias da IA", box => {
      box.appendChild(cfgNivelModo("ia"));
      box.appendChild(cfgInterruptor("Ideias de pose pela IA", config.ia.poses, v => mudarConfig(c => { c.ia.poses = v; }), "ia.poses"));
    }));
    d.appendChild(si);

    const se = cfgSecao("Entre chamadas");
    se.appendChild(cfgModo("trilha", "Trilha da rodada", box => box.appendChild(cfgNivelModo("trilha"))));
    se.appendChild(cfgModo("desafioDoDia", "Desafio do dia", box => box.appendChild(cfgNivelModo("desafioDoDia"))));
    se.appendChild(cfgModo("semana", "Semana (apostas e missão de observação)", box => box.appendChild(cfgNivelModo("semana"))));
    se.appendChild(cfgModo("envelopes", "Envelopes", box => box.appendChild(cfgNivelModo("envelopes", "Desafio surpresa até"))));
    se.appendChild(cfgModo("cartasDeVoces", "Cartas de vocês", box => box.appendChild(cfgNivelModo("cartasDeVoces"))));
    d.appendChild(se);
    d.scrollTop = rolagem;
  }

  // ---------- "visto por último" (tabela `vistos`: uma linha por jogador na sala) ----------
  // Este aparelho grava a hora em que está com o app aberto: ao entrar, a cada minuto e ao sair.
  let vistos = [null, null], ultimoVistoGravado = 0;
  async function carregarVistos(c) {
    const { data, error } = await sb.from("vistos").select("jogador, visto_em").eq("sala", c);
    if (c !== codigo || error || !data) return;
    vistos = [null, null];
    data.forEach(r => { if (r.jogador === 0 || r.jogador === 1) vistos[r.jogador] = r.visto_em; });
    desenharPresenca();
  }
  function marcarVisto(forcar) {
    if (!codigo || (euReal !== 0 && euReal !== 1) || document.hidden && !forcar) return;
    if (!forcar && Date.now() - ultimoVistoGravado < 55000) return;
    ultimoVistoGravado = Date.now();
    const agora = new Date().toISOString();
    vistos[euReal] = agora;
    sb.from("vistos").upsert({ sala: codigo, jogador: euReal, visto_em: agora }, { onConflict: "sala,jogador" }).then(() => { }, () => { });
  }
  // "há 5 min", "hoje às 21:43", "ontem às 23:10", "12/10 às 08:00"
  function quandoVisto(iso) {
    const d = new Date(iso), seg = (Date.now() - d.getTime()) / 1000;
    if (!(seg >= -60)) return null;
    if (seg < 90) return "agora há pouco";
    if (seg < 3600) return `há ${Math.round(seg / 60)} min`;
    const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const dia = x => x.toLocaleDateString("pt-BR");
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    if (dia(d) === dia(new Date())) return `hoje às ${hora}`;
    if (dia(d) === dia(ontem)) return `ontem às ${hora}`;
    return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${hora}`;
  }
  setInterval(() => { marcarVisto(false); if (estado) desenharPresenca(); }, 60000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) marcarVisto(true); else { marcarVisto(true); desenharPresenca(); } });
  addEventListener("pagehide", () => marcarVisto(true));

  // depois de uma ação das fases 2 a 5 (as conquistas se ligam aqui na fase 7)
  const aposAcao = [];
  function depoisDeAcao() { aposAcao.forEach(f => { try { f(); } catch (err) { } }); }
  aposAcao.push(verificarConquistas);

  // ---------- salas recentes (só neste aparelho) ----------
  const recentes = () => { const r = lerLocal("lp-salas"); return Array.isArray(r) ? r : []; };

  function lembrarSala(c, nome, fixa) {
    const lista = recentes().filter(r => r.codigo !== c);
    lista.unshift({ codigo: c, nome, fixa, quando: Date.now() });
    salvarLocal("lp-salas", lista.slice(0, 8));
  }

  function desenharRecentes() {
    const lista = recentes();
    $("recentes").hidden = !lista.length;
    const ul = $("listaRecentes");
    ul.textContent = "";
    lista.forEach(r => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      const cod = document.createElement("span");
      cod.className = "cod";
      cod.textContent = r.codigo;
      const quem = document.createElement("span");
      quem.className = "quem";
      quem.textContent = "como " + r.nome;
      b.append(cod, quem);
      b.addEventListener("click", () => { $("nome").value = r.nome || $("nome").value; entrarSala(r.codigo); });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  // ---------- histórico de partidas ----------
  function registrarPartida(sala, e) {
    sb.from("partidas")
      .insert({ sala, jogadores: e.jogadores, placar: e.placar, vencedor: e.vencedor, meta: e.meta })
      .then(({ error }) => { if (!error && sala === codigo) carregarHistorico(sala).then(verificarConquistas); });
  }

  async function carregarHistorico(c) {
    const { data, error } = await sb.from("partidas")
      .select("jogadores, placar, vencedor, meta, finalizada_em")
      .eq("sala", c)
      .order("finalizada_em", { ascending: false })
      .limit(1000);
    if (c !== codigo || error || !data) return;
    partidasSala = data;
    const nomes = estado ? estado.jogadores : [];
    const vitorias = [0, 1].map(i => data.filter(p => mesmoNome((p.jogadores || [])[p.vencedor], nomes[i])).length);
    $("histQtd").textContent = data.length ? `(${data.length})` : "";
    $("histResumo").textContent = data.length
      ? `${nomes[0] || "Pessoa 1"}: ${vitorias[0]} ${vitorias[0] === 1 ? "vitória" : "vitórias"} · ${nomes[1] || "Pessoa 2"}: ${vitorias[1]} ${vitorias[1] === 1 ? "vitória" : "vitórias"} · ${data.length} ${data.length === 1 ? "partida" : "partidas"}`
      : "Nenhuma partida terminada ainda.";
    const ul = $("listaHist");
    ul.textContent = "";
    data.slice(0, 10).forEach(p => {
      const li = document.createElement("li");
      const d = new Date(p.finalizada_em);
      const data_ = document.createElement("span");
      data_.className = "data";
      data_.textContent = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + ` · meta ${p.meta}`;
      const pts = (p.placar || []).map(x => x && x.pontos);
      const res = document.createElement("span");
      res.textContent = `${p.jogadores[0]} ${pts[0]} × ${pts[1]} ${p.jogadores[1]} — venceu ${p.jogadores[p.vencedor]}`;
      li.append(data_, res);
      ul.appendChild(li);
    });
    desenharHistorico();
  }

  function sair() {
    clearInterval(timerSinalPres); timerSinalPres = null; clearInterval(timerRelogioCh); timerRelogioCh = null; esconderComoFoi();
    marcarVisto(true);
    if (canal) { sb.removeChannel(canal); canal = null; }
    codigo = null; estado = null; eu = null; ultimoVencedor = null; ultimaRevelada = null;
    presentes = new Set(); presencaPronta = false;
    mostrarVista("jogo");
    missaoAberta = false;
    cartas = []; cartasOk = false; cofre = []; musicas = []; tocandoUrl = null;
    clearInterval(timerDc); timerDc = null; clearInterval(timerResgate); timerResgate = null; $("descongelar").hidden = true;
    pararMic();
    sairCompanhia(); compOutro = { ativo: false, visto: 0, saiu: false };
    pendentes.forEach(p => clearTimeout(p.t)); pendentes.clear();
    desenharExtras();
    clearTimeout(timerCarta);
    history.replaceState(null, "", location.pathname);
    $("jogo").hidden = true;
    $("lobby").hidden = false;
    desenharRecentes();
    $("codigo").value = "";
  }

  // ---------- placar ----------
  const placarVazio = (pontos, pulosMax) =>
  ({
    pontos: pontos || 0, verdades: 0, desafios: 0, prendas: 0, liberadas: 0, estrelas: 0, duelos: 0, sintonias: 0, duplas: 0, reverso: true, livresV: pulosMax, livresD: pulosMax,
    // v5 (conquistas): por nível, eventos que saíram, pulos usados, efeitos Pesados até o fim, missões secretas Pesadas
    porNivel: { leve: { v: 0, d: 0 }, criativo: { v: 0, d: 0 }, picante: { v: 0, d: 0 }, pesado: { v: 0, d: 0 } },
    eventos: {}, pulosUsados: 0, efeitosPesados: 0, secretasPesadas: 0
  });

  const novoAviso = texto => ({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), texto });

  // salas antigas: cria o placar a partir de `pontos` e completa o que faltar.
  // pulosV/pulosD (versão intermediária, pulos usados) viram livres = max(0, pulosMax - pulos).
  function normalizar(e) {
    if (!PULOS_OPCOES.includes(e.pulosMax)) e.pulosMax = 3;
    if (!METAS.includes(e.meta)) e.meta = 20;
    if (!Array.isArray(e.placar)) e.placar = [0, 1].map(i => placarVazio((e.pontos || [])[i], e.pulosMax));
    e.placar = e.placar.map(p => {
      const q = Object.assign(placarVazio(0, e.pulosMax), p);
      if (p.livresV === undefined && typeof p.pulosV === "number") q.livresV = Math.max(0, e.pulosMax - p.pulosV);
      if (p.livresD === undefined && typeof p.pulosD === "number") q.livresD = Math.max(0, e.pulosMax - p.pulosD);
      delete q.pulosV; delete q.pulosD;
      // partida em andamento de antes da v5: se já gastou pulo, não conta como "sem pulo"
      if (typeof p.pulosUsados !== "number") q.pulosUsados = q.livresV < e.pulosMax || q.livresD < e.pulosMax ? 1 : 0;
      return q;
    });
    if (e.vencedor !== 0 && e.vencedor !== 1) e.vencedor = null;
    if (e.aviso === undefined) e.aviso = null;
    if (e.timer === undefined) e.timer = null;
    if (!e.musica || !idFaixa(e.musica.url)) e.musica = null;
    if (!RE_REENCONTRO.test(e.reencontro || "")) e.reencontro = null;
    if (!(Number.isInteger(e.viagemMin) && e.viagemMin >= 1 && e.viagemMin <= 10080)) e.viagemMin = null;
    if (!LEVEL_NAMES[e.nivelDiario]) e.nivelDiario = "leve";
    if (!e.diario || typeof e.diario !== "object" || Array.isArray(e.diario)) e.diario = {};
    if (typeof e.notaAdversario !== "boolean") e.notaAdversario = true;
    if (typeof e.prendasFofas !== "boolean") e.prendasFofas = false;
    if (!(e.eventos in CHANCE_EVENTO)) e.eventos = "normal";
    if (!Array.isArray(e.efeitos)) e.efeitos = [];
    if (!e.prendaPendente || ![0, 1].includes(e.prendaPendente.dono)) e.prendaPendente = null;
    if (!e.duelo || !e.carta || e.duelo.chave !== e.carta.chave) e.duelo = null;
    if (!e.sintonia || !e.carta || e.sintonia.chave !== e.carta.chave) e.sintonia = null;
    if (!e.dupla || !e.carta || e.dupla.chave !== e.carta.chave) e.dupla = null;
    // v8: carta em etapas na mesa -> progresso; sem ela, nada
    if (e.carta && e.carta.tipo === "sequencia" && Array.isArray(e.carta.etapas)) {
      const s = e.sequencia;
      if (!s || s.chave !== e.carta.chave || !(s.etapa >= 0) || s.etapa >= e.carta.etapas.length)
        e.sequencia = { chave: e.carta.chave, cartaId: e.carta.id || e.carta.chave, etapa: 0, feitos: [false, false], pontos: [0, 0] };
      if (!Array.isArray(e.sequencia.feitos) || e.sequencia.feitos.length !== 2) e.sequencia.feitos = [false, false];
      if (!Array.isArray(e.sequencia.pontos) || e.sequencia.pontos.length !== 2) e.sequencia.pontos = [0, 0];
    } else e.sequencia = null;
    if (!Array.isArray(e.secretas)) e.secretas = [];
    if (!LEVEL_NAMES[e.nivelSemana]) e.nivelSemana = "leve";
    if (!Array.isArray(e.obsPedida) || e.obsPedida.length !== 2) e.obsPedida = [null, null];
    if (!Array.isArray(e.historico)) e.historico = [];
    if (typeof e.escolhaCegas !== "boolean") e.escolhaCegas = false;
    if (e.modo !== "presencial") e.modo = "distancia";
    if (typeof e.umCelular !== "boolean" || e.modo !== "presencial") e.umCelular = false;
    if (!e.dado || typeof e.dado !== "object" || !e.dado.faces) e.dado = null;
    if (!e.massagem || typeof e.massagem !== "object" || !([0, 1].includes(e.massagem.quem) || [0, 1].includes(e.massagem.proximo))) e.massagem = null;
    if (!e.vendado || ![0, 1].includes(e.vendado.jogador)) e.vendado = null;
    if (!e.noite || typeof e.noite !== "object" || !Array.isArray(e.noite.vitorias)) e.noite = null;
    if (e.umCelularDe !== 0 && e.umCelularDe !== 1) e.umCelularDe = null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.juntosDesde || "")) e.juntosDesde = null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.descongelado || "")) e.descongelado = null;
    const dc = e.descongelar;
    if (!dc || typeof dc !== "object" || !Number.isInteger(dc.passo) || dc.passo < -1 || dc.passo > PASSOS_DC.length) e.descongelar = null;
    else if (typeof dc.inicio !== "number") dc.inicio = Date.now();
    const rg = e.resgate;
    if (!rg || typeof rg !== "object" || typeof rg.id !== "string" || (rg.por !== 0 && rg.por !== 1)) e.resgate = null;
    else if (typeof rg.ate !== "number") rg.ate = null;
    if (!Array.isArray(e.cardapioNoCofre)) e.cardapioNoCofre = [];
    const cp = e.campanha;
    if (!cp || typeof cp !== "object" || !Array.isArray(cp.noites) || cp.noites.length < 2 || !Number.isInteger(cp.noite)) e.campanha = null;
    else {
      if (!Array.isArray(cp.bonus) || cp.bonus.length !== 2) cp.bonus = [0, 0];
      cp.bonus = cp.bonus.map(x => Math.max(0, Number(x) || 0));
      if (!Array.isArray(cp.quebrou) || cp.quebrou.length !== 2) cp.quebrou = [false, false];
      if (!Array.isArray(cp.placares)) cp.placares = [];
      cp.noite = Math.min(Math.max(0, cp.noite), cp.noites.length - 1);
      cp.jogando = !!cp.jogando; cp.concluida = !!cp.concluida;
      if (!LEVEL_NAMES[cp.nivelProx]) cp.nivelProx = null;
    }
    if (!Number.isInteger(e.campanhasFeitas)) e.campanhasFeitas = 0;
    if (e.secretaProx !== 0 && e.secretaProx !== 1) e.secretaProx = null;
    const bt = e.bateria && typeof e.bateria === "object" && !Array.isArray(e.bateria) ? e.bateria : {};
    e.bateria = {};
    [0, 1].forEach(j => { if (typeof bt[j] === "string" && Date.parse(bt[j]) > Date.now()) e.bateria[j] = bt[j]; });
    if (!Number.isFinite(e.companhiaTotal)) e.companhiaTotal = 0;
    const si = e.silencio;
    if (!si || typeof si !== "object" || !e.carta || si.chave !== e.carta.chave || !["preparando", "calibrando", "valendo", "falhou", "passou"].includes(si.fase)) e.silencio = null;
    const en = e.enredo;
    if (!en || typeof en !== "object" || !nosOk(en.nos) || !Array.isArray(en.papeis) || en.papeis.length !== 2 || !en.nos.some(x => x.id === en.no)) e.enredo = null;
    else {
      if (!Array.isArray(en.caminho)) en.caminho = [en.no];
      if (!Array.isArray(en.escolhas)) en.escolhas = [];
      if (!Array.isArray(en.papeisNomes) || en.papeisNomes.length !== 2) en.papeisNomes = ["Papel 1", "Papel 2"];
      en.nos.forEach(x => { if (!Array.isArray(x.opcoes)) x.opcoes = []; if (!x.quem) x.quem = "ambos"; });
      en.cumpriu = !!en.cumpriu;
    }
    if (!e.vetos || typeof e.vetos !== "object" || Array.isArray(e.vetos)) e.vetos = {};
    if (!Array.isArray(e.clausulasPrenda)) e.clausulasPrenda = [];
    if (!e.cardapioPing || typeof e.cardapioPing !== "object") e.cardapioPing = null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.juntosAte || "")) e.juntosAte = null;
    if (e.perguntarAte !== 0 && e.perguntarAte !== 1) e.perguntarAte = null;
    if (!e.lista || typeof e.lista !== "object" || Array.isArray(e.lista)) e.lista = {};
    if (!Array.isArray(e.cumpridas)) e.cumpridas = [];
    if (!e.sorteioCofre || typeof e.sorteioCofre.id !== "string") e.sorteioCofre = null;
    if (!e.resumoJuntos || typeof e.resumoJuntos !== "object" || !e.resumoJuntos.id) e.resumoJuntos = null;
    if (typeof e.morteSubita !== "boolean") e.morteSubita = false;
    if (typeof e.emMorteSubita !== "boolean" || e.vencedor !== null) e.emMorteSubita = false;
    if (!e.emMorteSubita || !e.ms || !Array.isArray(e.ms.res) || e.ms.res.length !== 2) e.ms = e.emMorteSubita ? { res: [null, null] } : null;
    if (!e.roteiro || typeof e.roteiro !== "object" || !etapasRoteiroOk(e.roteiro.etapas) || !(e.roteiro.etapa >= 0)) e.roteiro = null;
    if (e.roteiroEscolhendo !== 0 && e.roteiroEscolhendo !== 1) e.roteiroEscolhendo = null;
    if (!Array.isArray(e.cegas) || e.cegas.length !== 2 || e.carta || e.vencedor !== null) e.cegas = null;
    if (!e.posicao || typeof e.posicao !== "object" || !e.posicao.nome) e.posicao = null;
    if (!e.cardapio || typeof e.cardapio !== "object" || !Array.isArray(e.cardapio.itens)) e.cardapio = null;
    if (!e.pose || typeof e.pose !== "object" || !e.pose.nome) e.pose = null;
    if (!(Number(e.maosTotal) >= 0)) e.maosTotal = 0;
    if (!Array.isArray(e.cidades) || e.cidades.length !== 2) e.cidades = [null, null];
    e.cidades = e.cidades.map(x => (x && typeof x.nome === "string" && x.nome.trim() ? { nome: x.nome.slice(0, 60), lat: Number.isFinite(x.lat) ? x.lat : null, lng: Number.isFinite(x.lng) ? x.lng : null } : null));
    if (!Number.isFinite(e.distanciaManual)) e.distanciaManual = null;
    if (typeof e.playlistSoNossas !== "boolean") e.playlistSoNossas = false;
    if (!e.encerrando || typeof e.encerrando !== "object" || !Array.isArray(e.encerrando.frases) || e.encerrando.frases.length !== 2) e.encerrando = null;
    if (!Array.isArray(e.titulos) || e.titulos.length !== 2) e.titulos = [null, null];
    if (!e.avaliacao || !e.carta || e.avaliacao.chave !== e.carta.chave) e.avaliacao = null;
    return e;
  }

  // "zerado" = antes da primeira jogada ou logo depois de "Nova partida"
  const placarZerado = e => e.placar.every(p =>
    p.pontos === 0 && p.verdades === 0 && p.desafios === 0 && p.prendas === 0 && p.liberadas === 0 && p.estrelas === 0 &&
    !p.duelos && !p.sintonias && !p.duplas && p.reverso !== false &&
    p.livresV === e.pulosMax && p.livresD === e.pulosMax);

  function nivelMaisAlto(niveis) {
    const ativos = ORDEM_NIVEIS.filter(n => niveis.includes(n));
    return ativos.length ? ativos[ativos.length - 1] : "leve";
  }

  // Nível da prenda. Final: o mais alto ativo. Por pulo: desafio sobe um nível, verdade fica no mesmo.
  // Nunca acima do mais alto ativo (a descida quando falta prenda fica no sortearPrenda).
  function nivelDaPrenda(n, motivo, pulada) {
    if (pulada && pulada.nivel === "romantico") return "romantico";   // romântica não sobe de nível
    const niv = niveisDaPartida(n.niveis);                           // só os níveis que a sala tem
    // só o Romântico ligado: a prenda final também é romântica
    if (!ORDEM_NIVEIS.some(x => niv.includes(x)) && niv.includes("romantico")) return "romantico";
    const teto = ORDEM_NIVEIS.indexOf(nivelMaisAlto(niv));
    if (motivo === "final" || !pulada) return ORDEM_NIVEIS[teto];
    const base = Math.max(0, ORDEM_NIVEIS.indexOf(pulada.nivel));
    return ORDEM_NIVEIS[Math.min(base + (pulada.tipo === "desafio" ? 1 : 0), ORDEM_NIVEIS.length - 1, teto)];
  }

  // sorteia a prenda, marca como usada e devolve
  function prendaPara(n, motivo, pulada) {
    const carta = sortearPrenda(nivelDaPrenda(n, motivo, pulada), n.usados || [], n);
    if (!carta) return null;
    registrarUso(n, carta);
    carta.motivo = motivo;
    if (motivo === "pulo") carta.origem = pulada.tipo;
    return carta;
  }

  // a vez normalmente vai para o outro; algumas cartas dizem com quem ela fica depois (proxVez)
  function passarVez(n, c) {
    n.vez = c && (c.proxVez === 0 || c.proxVez === 1) ? c.proxVez : 1 - n.vez;
  }

  // Confere a meta depois de qualquer ponto. Empate na meta não encerra: o próximo ponto decide.
  function conferirMeta(n) {
    if (n.vencedor != null) return true;
    if (n.emMorteSubita) return false;                 // na morte súbita, a rodada decide
    const [a, b] = n.placar.map(p => p.pontos);
    if (a < n.meta && b < n.meta) return false;
    if (a === b) { n.aviso = novoAviso("Empate na meta! Próximo ponto decide."); return false; }
    declararVencedor(n, a > b ? 0 : 1);
    return true;
  }
  function declararVencedor(n, w) {
    n.emMorteSubita = false;
    n.ms = null;
    n.vencedor = w;
    n.vez = 1 - n.vencedor;                             // quem perdeu cumpre a prenda final
    n.avaliacao = null;
    n.efeitos = [];                                     // efeitos ativos são descartados, sem pontos
    n.prendaPendente = null;
    n.carta = prendaPara(n, "final");
    // vitória no meio de uma noite da campanha: a noite termina aqui
    if (n.roteiro && n.roteiro.campanha && !n.roteiro.concluido) { n.roteiro.concluido = true; concluirNoite(n); }
  }

  // Início de uma vez: desconta 1 rodada dos efeitos do dono; quem aguentou até o fim ganha pontos.
  // Depois, se houver prenda pendente ("Quebrou!") para quem começa a vez, ela vem antes do giro.
  function inicioDaVez(n) {
    const dono = n.vez;
    const acabaram = [];
    n.efeitos.forEach(ef => { if (ef.dono === dono) { ef.restantes--; if (ef.restantes <= 0) acabaram.push(ef); } });
    if (acabaram.length) {
      n.efeitos = n.efeitos.filter(ef => !acabaram.includes(ef));
      const pts = acabaram.reduce((s, ef) => s + (PONTOS_EFEITO[ef.nivel] || 1), 0);
      n.placar[dono].pontos += pts;
      n.placar[dono].efeitosPesados = (n.placar[dono].efeitosPesados || 0) + acabaram.filter(ef => ef.nivel === "pesado").length;
      n.pontos = n.placar.map(x => x.pontos);
      n.aviso = novoAviso(`${n.jogadores[dono]} aguentou o efeito até o fim! +${pts}`);
      if (conferirMeta(n)) return;
    }
    const pend = n.prendaPendente;
    if (pend && pend.dono === dono && !n.carta) {
      const carta = sortearPrenda(pend.nivel, n.usados || [], n);
      if (carta) {
        registrarUso(n, carta);
        carta.motivo = "quebra";
        carta.proxVez = dono;                           // resolvida a prenda, a vez continua com o dono
        n.carta = carta;
      }
      n.prendaPendente = null;
    }
  }

  const ehPulo = c => c && c.tipo === "prenda" && /^pulo/.test(c.motivo || "");
  const origemDe = c => c.origem || (c.motivo === "pulo-d" ? "desafio" : "verdade");

  function desenharPlacar(e, nomes) {
    const t = $("score");
    t.textContent = "";
    const thead = t.createTHead().insertRow();
    thead.appendChild(document.createElement("th"));
    nomes.forEach((n, i) => {
      const th = document.createElement("th");
      th.textContent = n;
      if (e.fixa) th.prepend(avatarEl(i, "mini"));
      const titulo = tituloDe(e, i);
      if (titulo) th.appendChild(el("small", "titulo-placar", titulo));
      th.className = (i === eu ? "me " : "") + (i === e.vez && e.jogadores[1] ? "vez" : "");
      thead.appendChild(th);
    });
    const tb = t.createTBody();
    const linhas = [
      ["Pontos", p => p.pontos, "pontos"],
      ["Verdades", p => p.verdades],
      ["Desafios", p => p.desafios],
      ["Prendas", p => p.prendas],
      ["Liberadas", p => p.liberadas],
      ["Estrelas", p => p.estrelas],
      ["Duelos vencidos", p => p.duelos],
      ["Sintonias certeiras", p => p.sintonias],
      ["Missões em dupla", p => p.duplas],
      ...(permitido("reverso") ? [["Reverso", p => p.reverso === false ? "Usado" : "Disponível"]] : []),
      ["Pulos grátis de verdade", p => `${p.livresV}/${e.pulosMax}`],
      ["Pulos grátis de desafio", p => `${p.livresD}/${e.pulosMax}`]
    ];
    linhas.forEach(([rotulo, valor, cls]) => {
      const tr = tb.insertRow();
      if (cls) tr.className = cls;
      tr.insertCell().textContent = rotulo;
      e.placar.forEach((p, i) => {
        const td = tr.insertCell();
        if (i === e.vez && e.jogadores[1]) td.className = "vez";
        td.textContent = valor(p);
        if (cls === "pontos") {
          const barra = document.createElement("div");
          barra.className = "barra";
          const i = document.createElement("i");
          i.style.width = Math.min(100, Math.round(p.pontos / e.meta * 100)) + "%";
          barra.appendChild(i);
          td.appendChild(barra);
        }
      });
    });
    $("metaTexto").textContent = `Meta: ${e.meta} pontos`;
    $("meta").value = String(e.meta);
    $("pulosMax").value = String(e.pulosMax);
    const zerado = placarZerado(e);
    $("notaAdv").checked = e.notaAdversario;
    $("escolhaCegas").checked = e.escolhaCegas;
    $("morteSubita").checked = e.morteSubita;
    $("morteSubita").disabled = !zerado;
    $("morteSubitaLinha").hidden = config.chipsQuemMuda === "dono" && !souDono;
    $("escolhaCegas").disabled = !zerado;
    $("escolhaCegasLinha").hidden = config.chipsQuemMuda === "dono" && !souDono;   // quem pode mudar a partida
    $("prendasFofas").checked = e.prendasFofas;
    $("eventos").value = e.eventos;
    $("eventos").closest("label").hidden = !(souDono && permitido("eventos"));
    $("meta").disabled = $("pulosMax").disabled = $("notaAdv").disabled = $("eventos").disabled = $("prendasFofas").disabled = !zerado;
    $("configDica").textContent = zerado ? "" : "Meta, pulos, eventos, nota e prendas fofas só mudam com o placar zerado (em Nova partida).";

    const fim = $("fim");
    fim.hidden = e.vencedor === null;
    if (e.vencedor !== null) $("venceu").textContent = `${nomes[e.vencedor]} venceu!`;
    desenharRodadas(e);
  }

  // ---------- render ----------
  function aplicar(e, inicial, local) {
    if (!e) return;
    const campAntes = estado && estado.campanha ? { id: estado.campanha.id, n: estado.campanha.placares.length, ok: estado.campanha.concluida } : null;
    const vezAntes = estado ? estado.vez : null;
    const chaveAntes = estado && estado.carta ? estado.carta.chave : null, baralhoAntes = estado ? estado.baralhoVer : undefined;
    estado = normalizar(e);
    conferirCelular(estado);
    mostrarAviso(e.aviso, inicial);
    avisarMinhaVez(e, inicial || local);
    if (!inicial && e.vencedor !== null && ultimoVencedor === null) {
      setTimeout(() => ganharVale(estado), 0);
      talvezClausula(estado, 1 - e.vencedor);
      setTimeout(() => carregarHistorico(codigo), 1500);
      somVitoria();
      vibrar([300, 100, 300, 100, 500]);
    }
    ultimoVencedor = e.vencedor;
    const nomes = [e.jogadores[0] || "Pessoa 1", e.jogadores[1] || "…"];
    const completa = !!e.jogadores[1];
    const minhaVez = completa && e.vez === eu;

    $("convite").hidden = completa;

    // chips: só os níveis que a sala tem; com "só o dono", só ele muda
    const niv = niveisDaPartida(e.niveis);
    document.querySelectorAll("#niveis input").forEach(i => {
      i.closest("label").hidden = !permitido("nivel", i.value);
      i.checked = niv.includes(i.value);
      i.disabled = (config.chipsQuemMuda === "dono" && !souDono) || !!etapaDoRoteiro(e);   // no roteiro, a etapa manda
    });

    const vez = $("vez");
    vez.innerHTML = "";
    vez.classList.remove("girando");
    if (!completa) vez.textContent = "Esperando a outra pessoa entrar";
    else if (e.vencedor !== null && !e.carta) vez.textContent = "Partida encerrada";
    else if (minhaVez) vez.innerHTML = "Sua vez, <strong></strong>";
    else vez.innerHTML = "Vez de <strong></strong>";
    const s = vez.querySelector("strong");
    if (s) s.textContent = nomes[e.vez];
    // quem espera vê a roda "respirando": a sala está viva do outro lado
    $("stage").classList.toggle("espera", completa && !minhaVez && !e.carta && e.vencedor === null);

    desenharPlacar(e, nomes);
    desenharNoite(e);
    desenharPosicoes();
    desenharPoses();
    desenharPresenca();
    if (vista !== "jogo") desenharCasa(e);
    desenharEfeitos(e);
    desenharSecretas(e);
    desenharReencontro(e);
    desenharDiario();
    desenharNav();
    if (inicial && e.resumoJuntos) resumosVistos.add(e.resumoJuntos.id);
    desenharModo(e);
    desenharChamadaTopo();
    conferirPresencaChamada();
    if (vista === "vChamadas") { desenharViagem(); desenharResumoChamadas(); }
    desenharModosHoje(e);
    desenharDescongelar(estado);
    desenharCampanha(estado);
    desenharEnredo(estado);
    desenharSecreta(estado);
    desenharBateria(estado);
    desenharRecados();
    desenharHistCompanhia();
    desenharSilencio(estado);
    desenharClausulas();
    const cpo = estado.campanha;
    if (!inicial && cpo && campAntes && campAntes.id === cpo.id && cpo.placares.length > campAntes.n) {
      const p = cpo.placares[cpo.placares.length - 1];
      if (p && p[0] !== p[1]) talvezClausula(estado, p[0] < p[1] ? 0 : 1);   // empate: sem cláusula
      if (local && cpo.concluida && !campAntes.ok) setTimeout(verificarConquistas, 0);
    }
    desenharCardCardapio(estado);
    const ping = estado.cardapioPing;
    if (ping && ping.id !== cardapioPingVisto) { cardapioPingVisto = ping.id; if (!inicial) statusCardapio(); }
    desenharRoteiro(e);
    talvezCofreRoteiro(e, inicial);
    desenharMorteSubita(e, inicial);
    desenharFaixaHumor();
    desenharCartaMural(e);

    // giro novo? anima nos dois celulares
    const g = e.giro;
    if (g && g.id !== ultimoGiro) {
      ultimoGiro = g.id;
      clearTimeout(timerCarta);
      if (inicial) {
        posicionarRoleta(g.alvo, false);
        girando = false;
        mostrarCarta(e);
      } else {
        girando = true;
        $("card").hidden = true;
        const vez = $("vez"), vezHtml = vez.innerHTML;
        if (e.vez !== eu) {   // do outro lado: "Carol está girando…"
          vez.innerHTML = "<strong></strong> está girando…";
          vez.querySelector("strong").textContent = nomes[e.vez];
          vez.classList.add("girando");
        }
        $("stage").classList.remove("espera");
        requestAnimationFrame(() => { posicionarRoleta(g.alvo, true); tiquesDaRoleta(); });
        timerCarta = setTimeout(() => { girando = false; marcarVencedora(); if (vez.classList.contains("girando")) { vez.innerHTML = vezHtml; vez.classList.remove("girando"); } mostrarCarta(estado); atualizarBotoes(); desenharCegas(estado); desenharTimer(estado, false); desenharTrilha(estado); revelarCarta(estado, false); }, GIRO_MS());
      }
    } else if (!girando) {
      mostrarCarta(e);
    }
    atualizarBotoes();
    desenharTimer(e, inicial);
    desenharTrilha(e);
    revelarCarta(e, inicial);
    if (!local) conferirPendentes(e);
    // começou a minha vez: se houver desafio surpresa para mim (e os dois aqui), ele entra no lugar do giro
    if (!inicial && vezAntes !== null && vezAntes !== e.vez && e.vez === eu) setTimeout(talvezSurpresa, 0);
    // baralho: a carta que o outro sorteou conta aqui também; marcas mudadas no outro aparelho são relidas
    if (!inicial && !local && e.fixa) {
      if (e.carta && e.carta.id && e.carta.chave !== chaveAntes && cartas.some(x => x.id === e.carta.id)) contarVista(e.carta.id, false);
      if (e.baralhoVer !== baralhoAntes) carregarBaralho(codigo);
    }
  }

  function desenharExtras() {
    $("abrirCarta").hidden = !permitido("cartasDeVoces");
    $("extras").hidden = !permitido("cartasDeVoces");
    const extras = cartas.filter(c => c.sala);
    $("extrasQtd").textContent = extras.length ? `(${extras.length})` : "";
    $("extrasVazio").hidden = extras.length > 0;
    const ul = $("listaExtras");
    ul.textContent = "";
    extras.slice().reverse().forEach(x => {
      const li = document.createElement("li");
      const info = document.createElement("div");
      info.className = "info";
      const tag = document.createElement("span");
      tag.className = "tag " + x.tipo;
      tag.textContent = (TIPO_NOMES[x.tipo] || x.tipo) + " · " + (LEVEL_NAMES[x.nivel] || x.nivel) + (x.midia ? " · pede " + MIDIA_NOMES[x.midia] : "")
        + (modoDe(x) === "presencial" ? " · juntos" : modoDe(x) === "ambos" ? " · os dois modos" : "");
      const t = document.createElement("span");
      t.textContent = x.texto;
      const autor = document.createElement("span");
      autor.className = "autor";
      autor.textContent = "por " + x.autor;
      info.append(tag, t, autor);
      const apagar = document.createElement("button");
      apagar.type = "button";
      apagar.textContent = "Apagar";
      apagar.addEventListener("click", () => apagarCarta(x));
      li.append(info, apagar);
      ul.appendChild(li);
    });
  }

  // vibra quando a vez muda para mim por jogada do outro aparelho (não funciona no iPhone, e tudo bem)
  function avisarMinhaVez(e, semVibrar) {
    const minha = !!e.jogadores[1] && e.vez === eu && e.vencedor === null;
    if (!semVibrar && minha && ultimaVez !== eu) vibrar(200);
    ultimaVez = e.jogadores[1] ? e.vez : null;
  }

  // som e vibração: guardado neste aparelho
  let somLigado = lerLocal("lp-som") !== false;
  const vibrar = padrao => { if (!somLigado) return; try { navigator.vibrate?.(padrao); } catch (err) { } };

  // aviso curto nos dois aparelhos (ex.: "Ana liberou Bia da prenda.")
  function mostrarAviso(a, inicial) {
    if (!a || a.id === ultimoAviso) return;
    ultimoAviso = a.id;
    if (inicial) return;                                // ao abrir a sala não repete aviso velho
    const el = $("aviso");
    el.textContent = a.texto;
    el.hidden = false;
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => { el.hidden = true; }, 4000);
  }

  function atualizarBotoes() {
    if (!estado) return;
    const completa = !!estado.jogadores[1];
    const minhaVez = completa && estado.vez === eu;
    const c = estado.carta;
    const acabou = estado.vencedor !== null;
    const travado = !minhaVez || girando || !!c || !cartasOk || acabou || !!estado.cegas;
    // barra de baixo: sem carta, Girar/Escolher; com carta (depois do giro), as ações da carta
    $("acoesGiro").hidden = !!c;
    $("acoesCarta").hidden = !c || girando;
    $("spin").disabled = travado;
    $("pickV").disabled = $("pickD").disabled = travado;
    const etr = etapaDoRoteiro(estado);                  // no roteiro, "escolher" só o que a etapa tem
    if (etr) { $("pickV").disabled = travado || !etr.tipos.includes("verdade"); $("pickD").disabled = travado || !etr.tipos.includes("desafio"); }

    // Pular: só em verdade/desafio; mostra quantos pulos grátis restam daquele tipo
    const p = estado.placar[estado.vez];
    const avaliando = !!estado.avaliacao;
    const evento = !!(c && c.evento);
    $("done").hidden = !minhaVez || avaliando || evento;
    $("skip").hidden = !minhaVez || !c || c.tipo === "prenda" || avaliando || evento || estado.emMorteSubita;
    $("msDesistir").hidden = !estado.emMorteSubita || !minhaVez || !c || c.tipo === "prenda" || avaliando || evento;
    $("eventoFim").hidden = !evento || !minhaVez || EVENTOS_TRATADOS.has(c.tipo);
    $("reverso").hidden = !podeReverter(estado);
    $("efeitoAcoes").hidden = !(evento && c.tipo === "efeito" && minhaVez);
    desenharDuelo(estado);
    desenharSintonia(estado);
    desenharDupla(estado);
    desenharSequencia(estado);
    desenharCegas(estado);
    // Nota do adversário: quem não cumpriu dá as estrelas
    $("avaliar").hidden = !completa || minhaVez || !avaliando;
    if (c && !evento && c.tipo !== "prenda") {
      const restam = c.tipo === "verdade" ? p.livresV : p.livresD;
      $("skip").textContent = restam > 0 ? `Pular (${restam} grátis)` : "Pular (paga prenda)";
    }
    // Liberar da prenda: só o adversário de quem está pagando
    $("liberar").hidden = !completa || minhaVez || !c || c.tipo !== "prenda";
    $("deixarReencontro").hidden = !completa || !c || c.tipo !== "prenda" || juntos(estado);

    const ag = $("aguardando");
    ag.hidden = (avaliando ? !minhaVez : minhaVez) || (evento && OS_DOIS_JOGAM.includes(c.tipo));
    if (avaliando) {
      ag.textContent = `Aguardando a nota de ${estado.jogadores[1 - estado.vez]}.`;
    } else if (!minhaVez && completa) {
      const quem = estado.jogadores[estado.vez];
      ag.textContent = c && c.tipo === "prenda" ? `Aguardando ${quem} cumprir a prenda.`
        : evento && c.tipo === "efeito" ? `Aguardando ${quem} aceitar ou recusar o efeito.`
          : evento ? `Aguardando ${quem} concluir o evento.`
            : `Aguardando ${quem} cumprir ou pular.`;
    }
  }

  function mostrarCarta(e) {
    const c = e && e.carta;
    const card = $("card");
    if (!c) { card.hidden = true; return; }
    const nome = PARA_OS_DOIS.includes(c.tipo) ? "os dois" : e.jogadores[e.vez] || "";
    card.className = "card " + c.tipo + (c.evento ? " evento" : "") + (c.reversa ? " reversa" : "") + (c.cega ? " cega-virada" : "");
    card.hidden = false;
    desenharMarcas(c);
    desenharPosCarta(e);
    desenharPoseCarta(e);
    const ehEspecialRom = !!(c.especial && c.nivel === "romantico");
    $("selo").hidden = !c.evento && !ehEspecialRom;
    $("selo").textContent = c.evento
      ? (c.tipo === "missao_dupla" ? "Evento especial · Missão em dupla" : c.tipo === "sequencia" ? "Evento especial · Em etapas" : "Evento especial")
      : (ehEspecialRom ? "Especial" : "");
    if ($("card")) $("card").classList.toggle("carta-especial", ehEspecialRom);
    $("kind").textContent = c.recusa ? "Prenda por recusar o efeito"
      : c.motivo === "duelo" ? "Prenda por perder o duelo"
        : c.motivo === "quebra" ? "Prenda por quebrar o efeito"
          : ehPulo(c) ? (origemDe(c) === "desafio" ? "Prenda por pular o desafio" : "Prenda por pular a verdade")
            : c.motivo === "final" ? "Prenda final"
              : c.motivo === "sequencia" ? "Prenda por parar a carta em etapas"
                : c.surpresa ? `Desafio surpresa de ${e.jogadores[c.surpresaDe] || ""}`
                  : c.reversa ? `Reverso de ${e.jogadores[c.revertidaPor] || ""} · ${TIPO_NOMES[c.tipo] || c.tipo}`
                    : c.cega ? `Escolhida às cegas · ${TIPO_NOMES[c.tipo] || c.tipo}`
                      : TIPO_NOMES[c.tipo] || c.tipo;
    $("level").textContent = "Nível " + (LEVEL_NAMES[c.nivel] || c.nivel)
      + (c.autor ? ", carta de " + c.autor : "") + ", para " + nome
      + (c.tipo === "efeito" && c.rodadas ? ` · dura ${c.rodadas} ${c.rodadas === 1 ? "rodada" : "rodadas"}` : "")
      + (e.emMorteSubita && (c.tipo === "verdade" || c.tipo === "desafio") ? " · vale o dobro" : "");
    $("text").textContent = c.texto;
    desenharVendada(e);
    desenharEtapas(e);
    $("midia").hidden = !c.midia || juntos(e);
    $("wa").href = "https://wa.me/?text=" + encodeURIComponent(`${$("kind").textContent} para ${nome}: ${c.texto}`);
  }

  // ---------- cronômetro ----------
  // Tempo escrito na carta: o primeiro "N segundos" ou "N minutos" do texto.
  function tempoDaCarta(texto) {
    const m = /(\d+)\s*(segundo|minuto)s?/i.exec(texto || "");
    if (!m) return 0;
    return Number(m[1]) * (/^minuto/i.test(m[2]) ? 60 : 1);
  }

  const rotuloTempo = s => s >= 60 && s % 60 === 0 ? `${s / 60}min` : `${s}s`;
  const relogio = s => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : String(s);

  // segundos que faltam, medidos pelo relógio deste aparelho a partir de quando recebeu o timer
  function restante(t) {
    if (!t) return 0;
    if (t.pausado) return t.segundos;
    const passou = (performance.now() - timerLocal.t0) / 1000;
    return Math.max(0, t.segundos - passou);
  }

  function desenharTimer(e, inicial) {
    const t = e.timer;
    const c = e.carta;
    const temCarta = !!c && !$("card").hidden;
    if (t && (!timerLocal || timerLocal.id !== t.id)) {
      // timer novo: conta a partir de agora; quem abre a sala no meio usa `inicio` como estimativa
      const atraso = inicial && !t.pausado ? Math.max(0, (Date.now() - t.inicio) / 1000) : 0;
      timerLocal = { id: t.id, t0: performance.now() - atraso * 1000 };
    }
    if (!t) timerLocal = null;
    $("timerVivo").hidden = !t;
    $("timerParado").hidden = !!t;
    if (!t && temCarta) {
      const s = c.segundos || tempoDaCarta(c.tipo === "sequencia" && e.sequencia ? (c.etapas[e.sequencia.etapa] || {}).texto : c.texto);
      $("timerIniciar").hidden = !s;
      $("timerAbrir").hidden = !!s;
      if (s) { $("timerIniciar").textContent = `Iniciar ${rotuloTempo(s)}`; $("timerIniciar").dataset.seg = s; }
      else $("timerOpcoes").hidden = true;
    }
    clearInterval(timerTick);
    if (t) {
      $("timerPausar").hidden = false;
      $("timerPausar").textContent = t.pausado ? "Continuar" : "Pausar";
      atualizarTimer();
      if (!t.pausado) timerTick = setInterval(atualizarTimer, 200);
    }
  }

  const VIB_321 = { 3: 100, 2: 200, 1: 400 };
  function atualizarTimer() {
    const t = estado && estado.timer;
    if (!t || !timerLocal) { clearInterval(timerTick); return; }
    const r = restante(t);
    const num = $("timerNum");
    const s = Math.ceil(r);
    $("timerBarra").style.width = (t.total ? Math.max(0, r / t.total * 100) : 0) + "%";
    if (t.preparo) {
      // contagem de largada sincronizada: 3, 2, 1, VALENDO! (depois, o tempo da carta, se houver)
      const passou = t.total - r;
      num.classList.remove("fim", "tempo");
      if (passou < t.preparo) {
        const d = Math.ceil(t.preparo - passou);
        num.textContent = String(d);
        // vibração crescente nos dois aparelhos: 3, 2, 1
        if (timerLocal.ultimoPrep !== d && !t.pausado) { timerLocal.ultimoPrep = d; if (VIB_321[d]) vibrar(VIB_321[d]); }
        return;
      }
      if (t.total <= t.preparo || passou < t.preparo + 0.9) {
        num.textContent = "VALENDO!";
        if (t.total <= t.preparo) { $("timerPausar").hidden = true; clearInterval(timerTick); }
        return;
      }
    }
    num.classList.toggle("fim", r > 0 && s <= 5);
    num.classList.toggle("tempo", r <= 0);
    if (r > 0) {
      num.textContent = relogio(s);
      if (s <= 5 && timerLocal.ultimoS !== s && !t.pausado) { timerLocal.ultimoS = s; somTicTac(s % 2 === 1); vibrar(50); }
      return;
    }
    num.textContent = "Tempo!";
    $("timerPausar").hidden = true;
    clearInterval(timerTick);
    if (timerAcabou !== t.id) {
      timerAcabou = t.id;
      vibrar([200, 100, 200]);
      bipe();
    }
  }

  // bipe curto; o navegador só deixa tocar som depois de um toque na página
  // sons gerados na hora (Web Audio, sem arquivos); o navegador só libera depois de um toque na página
  let audio = null;
  addEventListener("pointerdown", () => {
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
    } catch (err) { }
  });
  function tom(freq, dur, depois = 0, tipo = "sine", vol = 0.15) {
    if (!audio || !somLigado) return;
    try {
      const t0 = audio.currentTime + depois;
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = tipo;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g).connect(audio.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (err) { }
  }
  const bipe = () => tom(880, 0.35, 0, "sine", 0.2);
  const somTique = () => tom(1400, 0.03, 0, "square", 0.05);
  const somTicTac = alto => tom(alto ? 1000 : 750, 0.06, 0, "square", 0.08);
  const somEvento = () => [523, 659, 784].forEach(f => tom(f, 0.45, 0, "triangle", 0.12));
  const somVitoria = () => [[523, 0], [659, 0.16], [1047, 0.32]].forEach(([f, d]) => tom(f, d === 0.32 ? 0.6 : 0.18, d, "triangle", 0.16));

  // tiques da roleta: um a cada fatia que passa pelo ponteiro (espaçam sozinhos quando ela desacelera)
  function tiquesDaRoleta() {
    const w = $("wheel"), p = $("ponteira"), passo = 360 / SEGMENTOS;
    const fimEm = performance.now() + GIRO_MS();
    let ultimo = null;
    (function quadro() {
      if (!girando) return;
      const m = getComputedStyle(w).transform;
      if (m && m.startsWith("matrix(")) {
        const [a, b] = m.slice(7, -1).split(",").map(Number);
        const ang = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
        const fatia = Math.floor(ang / passo);
        if (ultimo !== null && fatia !== ultimo) {
          somTique();
          if (window.LPPresencaVD) window.LPPresencaVD.notificarPinoRoleta();
          p.classList.remove("tique"); void p.getBoundingClientRect(); p.classList.add("tique");   // a ponteira bate no pino
          if (fimEm - performance.now() < 1000) vibrar(8);   // vibração só no último segundo da desaceleração
        }
        ultimo = fatia;
      }
      requestAnimationFrame(quadro);
    })();
  }

  function trocarSom() {
    somLigado = !somLigado;
    salvarLocal("lp-som", somLigado);
    desenharAjustes();
  }

  // ---------- câmera do WhatsApp (PiP) ----------
  const CAMERAS = ["direita", "esquerda", "nenhuma"];
  let camera = CAMERAS.includes(lerLocal("lp-camera")) ? lerLocal("lp-camera") : "nenhuma";
  function desenharAjustes() {
    const emChamadaAtiva = !!(estado && estado.chamada);
    document.body.classList.toggle("cam-direita", camera === "direita" && !juntos() && emChamadaAtiva);
    document.body.classList.toggle("cam-esquerda", camera === "esquerda" && !juntos() && emChamadaAtiva);
    $("camera").closest("label").hidden = juntos();
    $("camera").value = camera;
    $("som").innerHTML = `<svg class="icone icone-20" aria-hidden="true"><use href="icones.svg#${somLigado ? "volume-2" : "volume-x"}"/></svg><span>${somLigado ? "Som e vibração ligados" : "Som e vibração desligados"}</span>`;
    $("som").setAttribute("aria-pressed", String(somLigado));
    $("som").setAttribute("aria-label", somLigado ? "Som e vibração ligados" : "Som e vibração desligados");
  }
  function mudarCamera() {
    camera = CAMERAS.includes($("camera").value) ? $("camera").value : "direita";
    salvarLocal("lp-camera", camera);
    desenharAjustes();
  }

  // carta nova na mesa: centraliza na tela e dá o retorno de som/vibração
  let ultimaRevelada = null;
  function revelarCarta(e, inicial) {
    const c = e.carta;
    if (!c || $("card").hidden || c.chave === ultimaRevelada) return;
    ultimaRevelada = c.chave;
    if (inicial) return;
    const card = $("card");
    card.classList.remove("chegando"); void card.getBoundingClientRect(); card.classList.add("chegando");   // a carta chega virando
    if (window.LPPresencaVD) window.LPPresencaVD.animarViradaCarta3D(card, c.chave, true);
    const suave = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    try { card.scrollIntoView({ block: "start", behavior: suave ? "smooth" : "auto" }); } catch (err) { }
    if (c.evento) { somEvento(); vibrar([100, 50, 100]); }
    else if (c.nivel === "pesado") vibrar([80, 60, 80, 60, 200]);
  }

  const idTimer = () => Date.now() + "-" + Math.random().toString(36).slice(2, 7);

  function iniciarTimer(seg) {
    if (!estado || !estado.carta || !seg) return;
    gravar(n => { n.timer = { id: idTimer(), total: seg, segundos: seg, inicio: Date.now(), pausado: false }; });
  }

  function pausarTimer() {
    const t = estado && estado.timer;
    if (!t || restante(t) <= 0) return;
    const r = Math.round(restante(t) * 10) / 10;
    gravar(n => {
      if (!n.timer) return;
      n.timer = t.pausado
        ? { ...t, id: idTimer(), inicio: Date.now(), pausado: false }       // continuar do ponto em que parou
        : { ...t, id: idTimer(), segundos: r, inicio: Date.now(), pausado: true };
    });
  }

  function cancelarTimer() {
    if (!estado || !estado.timer) return;
    gravar(n => { n.timer = null; });
  }

  // ---------- ações ----------
  function girar() {
    if (!estado || girando || estado.vez !== eu || estado.carta || estado.vencedor !== null || estado.enredo || bateriaAlguem(estado)) return;
    let k = Math.floor(Math.random() * SEGMENTOS);
    const passo = 360 / SEGMENTOS;
    // roteiro: a etapa define os tipos (verdade/desafio pela roleta; os outros saem direto, como evento)
    const et = etapaDoRoteiro(estado);
    let tipoEvento = null;
    if (et) {
      const vd = et.tipos.filter(t => t === "verdade" || t === "desafio"), evs = et.tipos.filter(t => EVENTOS_ROTEIRO.includes(t));
      const pick = evs.length ? et.tipos[Math.floor(Math.random() * et.tipos.length)] : null;
      if (pick && EVENTOS_ROTEIRO.includes(pick)) tipoEvento = pick;
      const quer = pick && !tipoEvento ? pick : vd.length === 1 ? vd[0] : null;
      if (quer && (k % 2 === 0 ? "verdade" : "desafio") !== quer) k = (k + 1) % SEGMENTOS;   // a roleta para no tipo da etapa
    }
    const alvoSeg = k * passo + passo / 2;
    const atual = ((rotacao % 360) + 360) % 360;
    let delta = (360 - alvoSeg) - atual;
    if (delta <= 0) delta += 360;
    const alvo = rotacao + 360 * 5 + delta;
    const tipo = k % 2 === 0 ? "verdade" : "desafio";
    if (!sortear(tipo, estado.niveis, [])) return erro("erroJogo", "Não consegui carregar as cartas. Recarregue a página.");
    gravar(n => {
      if (!n.secretas.length) n.secretas = sortearSecretas(n);   // começo da partida: missões secretas
      let carta = sortear(tipo, niveisDoSorteio(n), n.usados || []);
      // com a chance configurada, o giro vira um evento especial (a roleta continua mostrando Verdade/Desafio)
      if (tipoEvento) carta = sortearEvento(n, tipoEvento) || carta;                 // roteiro: evento da etapa
      else if (!et && !n.emMorteSubita && Math.random() < CHANCE_EVENTO[n.eventos]) carta = sortearEvento(n) || carta;
      if (n.vendado && n.vendado.jogador === n.vez && !carta.evento) { carta.vendada = true; n.vendado = null; }
      marcarSecreta(n, carta);
      const cegas = !carta.evento && n.escolhaCegas && !n.emMorteSubita && !carta.vendada ? duasCegas(n, tipo, carta) : null;
      if (cegas) { n.cegas = cegas; n.carta = null; n.musica = null; }
      else {
        registrarUso(n, carta);
        n.carta = carta;
        n.musica = sortearMusica(carta.nivel);
      }
      n.giro = { id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), alvo };
    });
    if (window.LPPresencaVD) window.LPPresencaVD.anunciarGiroBroadcast(alvo, 16);
  }

  function escolher(tipo) {
    if (!estado || girando || estado.vez !== eu || estado.carta || estado.vencedor !== null || estado.enredo || bateriaAlguem(estado)) return;
    if (!sortear(tipo, estado.niveis, [])) return erro("erroJogo", "Não consegui carregar as cartas. Recarregue a página.");
    gravar(n => {
      if (!n.secretas.length) n.secretas = sortearSecretas(n);   // começo da partida: missões secretas
      const carta = sortear(tipo, niveisDoSorteio(n), n.usados || []);
      if (n.vendado && n.vendado.jogador === n.vez) { carta.vendada = true; n.vendado = null; }
      marcarSecreta(n, carta);
      registrarUso(n, carta);
      n.carta = carta;
      n.musica = sortearMusica(carta.nivel);
    });
  }

  // ---------- eventos especiais ----------
  // Tipo pelos pesos; nível entre os ativos que têm carta daquele tipo; sem carta, tenta outro tipo.
  function sortearEvento(n, soTipo) {
    if (!permitido("eventos")) return null;
    let tipos = PESOS_EVENTO.filter(([t]) => (!soTipo || t === soTipo) && config.eventos.tipos[t] && (t !== "efeito" || (n.efeitos || []).filter(x => x.dono === n.vez).length < 2));
    while (tipos.length) {
      const total = tipos.reduce((s, [, w]) => s + w, 0);
      let r = Math.random() * total, tipo = tipos[tipos.length - 1][0];
      for (const [t, w] of tipos) { if ((r -= w) < 0) { tipo = t; break; } }
      const niveis = niveisDaPartida(n.niveis).filter(nv => (nv !== "romantico" || tipo === "sequencia") && permitido("eventos", nv) && cartas.some(c => c.tipo === tipo && c.nivel === nv && cartaPermitida(c) && noModo(c)));
      if (niveis.length) {
        const carta = sortear(tipo, [niveis[Math.floor(Math.random() * niveis.length)]], n.usados || []);
        if (carta) {
          carta.evento = true; carta.de = n.vez;
          const ev = n.placar[n.vez].eventos || (n.placar[n.vez].eventos = {});
          ev[tipo] = (ev[tipo] || 0) + 1;
          return carta;
        }
      }
      tipos = tipos.filter(([t]) => t !== tipo);
    }
    return null;
  }

  // ---------- efeito contínuo ----------
  EVENTOS_TRATADOS.add("efeito");

  function aceitarEfeito() {
    if (!estado || estado.vez !== eu || !estado.carta || estado.carta.tipo !== "efeito") return;
    gravar(n => {
      const c = n.carta;
      if (!c || c.tipo !== "efeito") return;
      const rodadas = c.rodadas || 2;
      n.efeitos.push({ id: (c.id || c.chave) + "-" + Date.now().toString(36), dono: n.vez, texto: c.texto, nivel: c.nivel, restantes: rodadas });
      n.aviso = novoAviso(`${n.jogadores[n.vez]} aceitou o efeito por ${rodadas} ${rodadas === 1 ? "rodada" : "rodadas"}.`);
      n.carta = null;
      passarVez(n, c);
    });
  }

  // Recusar = prenda do mesmo nível, como um pulo sem pulos livres (devolve pulos de desafio ao ser cumprida)
  function recusarEfeito() {
    if (!estado || estado.vez !== eu || !estado.carta || estado.carta.tipo !== "efeito") return;
    gravar(n => {
      const c = n.carta;
      if (!c || c.tipo !== "efeito") return;
      const prenda = sortearPrenda(c.nivel, n.usados || [], n);
      if (!prenda) { n.carta = null; passarVez(n, c); return; }
      registrarUso(n, prenda);
      prenda.motivo = "pulo";
      prenda.origem = "desafio";
      prenda.recusa = true;
      n.carta = prenda;
    });
  }

  // O adversário diz que o dono quebrou o efeito: acaba sem pontos e fica uma prenda para a próxima vez do dono
  function quebrouEfeito(id) {
    const ef = estado && estado.efeitos.find(x => x.id === id);
    if (!ef || ef.dono === eu) return;
    gravar(n => {
      const e2 = n.efeitos.find(x => x.id === id);
      if (!e2) return;
      n.efeitos = n.efeitos.filter(x => x.id !== id);
      const antes = n.prendaPendente && n.prendaPendente.dono === e2.dono ? n.prendaPendente.nivel : null;
      const nivel = antes && ORDEM_NIVEIS.indexOf(antes) > ORDEM_NIVEIS.indexOf(e2.nivel) ? antes : e2.nivel;
      n.prendaPendente = { dono: e2.dono, nivel };
      n.aviso = novoAviso(`${n.jogadores[1 - e2.dono]} disse que ${n.jogadores[e2.dono]} quebrou o efeito.`);
    });
  }

  const resumo = (t, max) => t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;

  function desenharEfeitos(e) {
    const barra = $("efeitosBarra");
    barra.textContent = "";
    barra.hidden = !e.efeitos.length;
    e.efeitos.forEach(ef => {
      const item = document.createElement("div");
      item.className = "efeito-item";
      const txt = document.createElement("button");
      txt.type = "button";
      txt.className = "ef-texto";
      const aberto = efeitosAbertos.has(ef.id);
      const quem = document.createElement("b");
      quem.textContent = `${e.jogadores[ef.dono]}: `;
      const corpo = document.createTextNode(aberto ? ef.texto : resumo(ef.texto, 48));
      const rest = document.createElement("span");
      rest.className = "ef-rest";
      rest.textContent = ` · ${ef.restantes} ${ef.restantes === 1 ? "rodada" : "rodadas"}`;
      txt.append(quem, corpo, rest);
      txt.setAttribute("aria-expanded", String(aberto));
      txt.addEventListener("click", () => { aberto ? efeitosAbertos.delete(ef.id) : efeitosAbertos.add(ef.id); desenharEfeitos(estado); });
      item.appendChild(txt);
      if (ef.dono !== eu) {
        const q = document.createElement("button");
        q.type = "button";
        q.className = "quebrou";
        q.textContent = "Quebrou!";
        q.addEventListener("click", () => quebrouEfeito(ef.id));
        item.appendChild(q);
      }
      barra.appendChild(item);
    });
  }

  // ---------- duelo na câmera ----------
  EVENTOS_TRATADOS.add("duelo");

  function comecarDuelo() {
    if (!estado || !estado.carta || estado.carta.tipo !== "duelo") return;
    gravarFresco(n => {
      const c = n.carta;
      if (!c || c.tipo !== "duelo" || (n.duelo && n.duelo.iniciado)) return;
      const total = 3 + (c.segundos || 0);
      n.duelo = { chave: c.chave, cartaId: c.id || c.chave, iniciado: true, votos: [null, null], rodada: 1 };
      n.timer = { id: idTimer(), total, segundos: total, inicio: Date.now(), pausado: false, preparo: 3 };
    });
  }

  // voto: "eu" (eu ganhei), "outro" ou "empate" -> gravado como índice do vencedor ou "empate"
  function votarDuelo(v) {
    if (!estado || !estado.duelo) return;
    const voto = v === "eu" ? eu : v === "outro" ? 1 - eu : "empate";
    const { chave, rodada } = estado.duelo;
    pendente("duelo", e => !e.duelo || e.duelo.chave !== chave || e.duelo.rodada !== rodada,
      e => e.duelo.votos[eu] === voto, () => gravarVotoDuelo(voto, chave, rodada));
    gravarVotoDuelo(voto, chave, rodada);
  }

  function gravarVotoDuelo(voto, chave, rodada) {
    gravarFresco(n => {
      const d = n.duelo, c = n.carta;
      if (!d || !c || c.tipo !== "duelo" || d.chave !== chave || d.rodada !== rodada) return;   // voto de outra rodada
      d.votos[eu] = voto;
      if (d.votos[0] === null || d.votos[1] === null) return;
      if (d.votos[0] !== d.votos[1]) {
        d.votos = [null, null];
        d.rodada = (d.rodada || 1) + 1;
        n.aviso = novoAviso("Vocês discordaram, escolham de novo.");
        return;
      }
      const girou = c.de === 0 || c.de === 1 ? c.de : n.vez;
      const res = d.votos[0];
      n.duelo = null;
      n.carta = null;
      if (res === "empate") {
        n.aviso = novoAviso("Empate no duelo!");
        n.vez = 1 - girou;
        return;
      }
      const venc = res, perd = 1 - res;
      n.placar[venc].pontos += 2;
      n.placar[venc].duelos = (n.placar[venc].duelos || 0) + 1;
      n.pontos = n.placar.map(x => x.pontos);
      n.aviso = novoAviso(`${n.jogadores[venc]} venceu o duelo! +2`);
      if (conferirMeta(n)) return;
      // o perdedor paga uma prenda na hora; depois a vez segue a partir de quem girou
      const prenda = sortearPrenda(c.nivel, n.usados || [], n);
      if (prenda) {
        registrarUso(n, prenda);
        prenda.motivo = "duelo";
        prenda.proxVez = 1 - girou;
        prenda.novaVez = true;
        n.carta = prenda;
        n.vez = perd;
      } else {
        n.vez = 1 - girou;
      }
    });
  }

  function desenharDuelo(e) {
    const c = e.carta, d = e.duelo;
    const ativo = !!(c && c.tipo === "duelo" && e.jogadores[1]);
    $("dueloAcoes").hidden = !ativo;
    if (!ativo) return;
    const iniciado = !!(d && d.iniciado);
    $("dueloComecar").hidden = iniciado;
    $("dueloVotos").hidden = !iniciado;
    $("dueloOutro").textContent = `${e.jogadores[1 - eu]} ganhou`;
    const meu = d ? d.votos[eu] : null, dele = d ? d.votos[1 - eu] : null;
    const rotulo = v => v === "empate" ? "Empate" : v === eu ? "Eu ganhei" : `${e.jogadores[1 - eu]} ganhou`;
    document.querySelectorAll("#dueloVotos button").forEach(b => {
      const v = b.dataset.v === "eu" ? eu : b.dataset.v === "outro" ? 1 - eu : "empate";
      b.classList.toggle("meu", meu !== null && meu === v);
    });
    $("dueloStatus").textContent = !iniciado ? "Qualquer um dos dois pode começar."
      : meu === null ? (dele === null ? "Quem ganhou? Os dois escolhem." : `${e.jogadores[1 - eu]} já escolheu. Sua vez de escolher.`)
        : dele === null ? `Você escolheu "${rotulo(meu)}". Esperando ${e.jogadores[1 - eu]}…` : "";
  }

  // ---------- modo sintonia ----------
  // O alvo (quem girou) responde sobre si; o outro tenta adivinhar. Nada aparece antes das duas respostas.
  EVENTOS_TRATADOS.add("sintonia");
  const PONTOS_SINTONIA = { acertou: 2, quase: 1, errou: 0 };
  let sintoniaCarta = null;   // para limpar o rascunho quando muda a carta

  const alvoDe = (e, c) => (c.de === 0 || c.de === 1 ? c.de : e.vez);

  function enviarSintonia() {
    const txt = $("sintoniaTexto").value.replace(/\s+/g, " ").trim().slice(0, 140);
    if (!estado || !estado.carta || estado.carta.tipo !== "sintonia") return;
    if (!txt) return erro("erroJogo", "Escreva a sua resposta antes de enviar.");
    erro("erroJogo", "");
    const chave = estado.carta.chave;
    pendente("sintonia", e => !e.carta || e.carta.chave !== chave || !!(e.sintonia && e.sintonia.revelado),
      e => !!(e.sintonia && e.sintonia.respostas[eu] !== null), () => gravarSintonia(txt, chave));
    gravarSintonia(txt, chave);
  }

  function gravarSintonia(txt, chave) {
    gravarFresco(n => {
      const c = n.carta;
      if (!c || c.tipo !== "sintonia" || c.chave !== chave) return;   // resposta de outra carta
      const s = n.sintonia || { chave: c.chave, cartaId: c.id || c.chave, alvo: alvoDe(n, c), respostas: [null, null], revelado: false };
      if (s.revelado) return;
      s.respostas[eu] = txt;
      s.revelado = s.respostas[0] !== null && s.respostas[1] !== null;
      n.sintonia = s;
    });
  }

  function julgarSintonia(j) {
    const s = estado && estado.sintonia;
    if (!s || !s.revelado || s.alvo !== eu || !(j in PONTOS_SINTONIA)) return;
    gravar(n => {
      const s2 = n.sintonia;
      if (!s2 || !s2.revelado) return;
      const alvo = s2.alvo, palpite = 1 - alvo;
      n.placar[palpite].pontos += PONTOS_SINTONIA[j];
      n.placar[alvo].pontos += 1;
      if (j === "acertou") n.placar.forEach(p => { p.sintonias = (p.sintonias || 0) + 1; });
      n.pontos = n.placar.map(x => x.pontos);
      const frase = { acertou: "acertou", quase: "quase acertou", errou: "errou" }[j];
      n.aviso = novoAviso(`${n.jogadores[palpite]} ${frase} a resposta de ${n.jogadores[alvo]}! +${PONTOS_SINTONIA[j]} e +1`);
      n.sintonia = null;
      n.carta = null;
      n.vez = 1 - alvo;
      conferirMeta(n);
    });
  }

  function desenharSintonia(e) {
    const c = e.carta;
    const ativo = !!(c && c.tipo === "sintonia" && e.jogadores[1]);
    $("sintoniaBox").hidden = !ativo;
    if (!ativo) { sintoniaCarta = null; return; }
    if (sintoniaCarta !== c.chave) { sintoniaCarta = c.chave; $("sintoniaTexto").value = ""; }
    const s = e.sintonia;
    const alvo = s ? s.alvo : alvoDe(e, c), outro = 1 - alvo;
    const minha = s ? s.respostas[eu] : null, dele = s ? s.respostas[1 - eu] : null;
    const revelado = !!(s && s.revelado);
    $("sintoniaResponder").hidden = revelado || minha !== null;
    $("sintoniaPapel").textContent = eu === alvo ? "Responda sobre você" : `O que ${e.jogadores[alvo]} vai responder?`;
    $("sintoniaReveal").hidden = !revelado;
    $("sintoniaJulgar").hidden = !revelado || eu !== alvo;
    if (revelado) {
      $("sintoniaQuemA").textContent = `${e.jogadores[alvo]} respondeu`;
      $("sintoniaRespA").textContent = s.respostas[alvo];
      $("sintoniaQuemB").textContent = `${e.jogadores[outro]} achou`;
      $("sintoniaRespB").textContent = s.respostas[outro];
      $("sintoniaStatus").textContent = eu === alvo ? "Julgue o palpite:" : `Aguardando ${e.jogadores[alvo]} julgar.`;
    } else {
      $("sintoniaStatus").textContent = minha !== null ? `Resposta enviada. Esperando ${e.jogadores[1 - eu]}…`
        : dele !== null ? `${e.jogadores[1 - eu]} já respondeu` : "";
    }
  }

  // ---------- missão em dupla (cooperativa) ----------
  EVENTOS_TRATADOS.add("missao_dupla");

  function votarDupla(v) {
    const c = estado && estado.carta;
    if (!c || c.tipo !== "missao_dupla" || !["sim", "nao"].includes(v)) return;
    const chave = c.chave, rodada = estado.dupla ? estado.dupla.rodada : 1;
    pendente("dupla", e => !e.carta || e.carta.chave !== chave || (e.dupla ? e.dupla.rodada : 1) !== rodada,
      e => !!(e.dupla && e.dupla.votos[eu] === v), () => gravarVotoDupla(v, chave, rodada));
    gravarVotoDupla(v, chave, rodada);
  }

  function gravarVotoDupla(v, chave, rodada) {
    gravarFresco(n => {
      const c = n.carta;
      if (!c || c.tipo !== "missao_dupla" || c.chave !== chave) return;
      const d = n.dupla || { chave, cartaId: c.id || chave, votos: [null, null], rodada: 1 };
      if (d.rodada !== rodada) return;                  // voto de outra rodada
      d.votos[eu] = v;
      n.dupla = d;
      if (d.votos[0] === null || d.votos[1] === null) return;
      if (d.votos[0] !== d.votos[1]) {
        d.votos = [null, null];
        d.rodada++;
        n.aviso = novoAviso("Vocês discordaram, votem de novo.");
        return;
      }
      const girou = c.de === 0 || c.de === 1 ? c.de : n.vez;
      n.dupla = null;
      n.carta = null;
      n.vez = 1 - girou;
      if (d.votos[0] === "sim") {
        n.placar.forEach(p => { p.pontos += 2; p.duplas = (p.duplas || 0) + 1; });
        n.pontos = n.placar.map(x => x.pontos);
        n.aviso = novoAviso("Missão em dupla cumprida! +2 para cada um");
        conferirMeta(n);                                // empate na meta não encerra: o próximo ponto decide
      } else {
        n.aviso = novoAviso("Não deu desta vez. Ninguém pontua.");
      }
    });
  }

  function desenharDupla(e) {
    const c = e.carta;
    const ativo = !!(c && c.tipo === "missao_dupla" && e.jogadores[1]);
    $("duplaAcoes").hidden = !ativo;
    if (!ativo) return;
    const d = e.dupla;
    const meu = d ? d.votos[eu] : null, dele = d ? d.votos[1 - eu] : null;
    document.querySelectorAll("#duplaVotos button").forEach(b => b.classList.toggle("meu", meu === b.dataset.v));
    const outro = e.jogadores[1 - eu];
    $("duplaStatus").textContent = meu === null ? (dele === null ? "Quando acabarem, os dois votam." : `${outro} já votou. Falta você.`)
      : dele === null ? `Você votou "${meu === "sim" ? "Conseguimos" : "Não deu"}". Esperando ${outro}…` : "";
  }

  // ---------- v8: cartas com continuação (2 ou 3 etapas) ----------
  EVENTOS_TRATADOS.add("sequencia");
  const RE_ENVIO = /\b(mande|envie|grave)\b/i;            // etapa que pede foto, vídeo ou áudio
  const QUEM_ETAPA = ["vez", "outro", "dois"];
  function etapasDe(c) {
    const et = c && c.etapas;
    if (!Array.isArray(et) || et.length < 2 || et.length > 3) return null;
    const ok = et.every(x => x && QUEM_ETAPA.includes(x.quem) && typeof x.texto === "string" && x.texto.trim());
    return ok ? et.map(x => ({ quem: x.quem, texto: x.texto })) : null;
  }
  const girouDe = (n, c) => (c.de === 0 || c.de === 1 ? c.de : n.vez);
  // quem faz a etapa: 0, 1 ou "dois"
  const quemFaz = (girou, et) => (et.quem === "dois" ? "dois" : et.quem === "vez" ? girou : 1 - girou);
  function rotuloQuem(e, q) {
    return q === "dois" ? "Os dois juntos" : q === eu ? "Sua vez" : `Vez de ${e.jogadores[q] || ""}`;
  }
  function desenharEtapas(e) {
    const c = e.carta, ol = $("seqEtapas");
    const seq = c && c.tipo === "sequencia" && e.sequencia && Array.isArray(c.etapas);
    ol.hidden = !seq;
    if (!seq) return;
    ol.textContent = "";
    const s = e.sequencia, girou = girouDe(e, c);
    c.etapas.forEach((et, i) => {
      const li = el("li", "seq-etapa" + (i < s.etapa ? " feita" : i === s.etapa ? " atual" : " oculta"));
      const q = quemFaz(girou, et);
      if (i > s.etapa) { li.appendChild(el("span", "seq-quem", `Etapa ${i + 1} · ???`)); ol.appendChild(li); return; }
      li.appendChild(el("span", "seq-quem", `Etapa ${i + 1} · ${rotuloQuem(e, q)}`));
      li.appendChild(el("span", "seq-texto", et.texto));
      ol.appendChild(li);
    });
  }
  function desenharSequencia(e) {
    const c = e.carta;
    const ativo = !!(c && c.tipo === "sequencia" && e.sequencia && e.jogadores[1] && Array.isArray(c.etapas));
    $("seqAcoes").hidden = !ativo;
    if (!ativo) return;
    const s = e.sequencia, et = c.etapas[s.etapa], q = quemFaz(girouDe(e, c), et);
    const minha = q === "dois" ? !s.feitos[eu] : q === eu;
    $("seqFeito").hidden = !minha;
    const outro = e.jogadores[1 - eu];
    $("seqStatus").textContent = q === "dois"
      ? (s.feitos[eu] ? `Você já fez. Esperando ${outro}…` : s.feitos[1 - eu] ? `${outro} já fez. Falta você.` : "Os dois fazem esta etapa e tocam em “Feito”.")
      : q === eu ? "" : `Esperando ${e.jogadores[q]} fazer a etapa ${s.etapa + 1}.`;
  }
  function feitoEtapa() {
    const c = estado && estado.carta, s = estado && estado.sequencia;
    if (!c || c.tipo !== "sequencia" || !s) return;
    const chave = c.chave, etapa = s.etapa, q = quemFaz(girouDe(estado, c), c.etapas[etapa]);
    if (q === "dois") {
      // os dois tocam ao mesmo tempo: a jogada fica pendente até aparecer no estado
      pendente("seq", e => !e.carta || e.carta.chave !== chave || !e.sequencia || e.sequencia.etapa !== etapa,
        e => !!(e.sequencia && e.sequencia.feitos[eu]), () => gravarEtapa(chave, etapa));
    }
    gravarEtapa(chave, etapa);
  }
  function gravarEtapa(chave, etapa) {
    gravarFresco(n => {
      const c = n.carta, s = n.sequencia;
      if (!c || c.tipo !== "sequencia" || c.chave !== chave || !s || s.etapa !== etapa) return;
      const girou = girouDe(n, c), q = quemFaz(girou, c.etapas[etapa]);
      if (q === "dois") {
        if (s.feitos[eu]) return;
        s.feitos[eu] = true;
        if (!s.feitos[1 - eu]) return;
        s.pontos[0]++; s.pontos[1]++;
      } else {
        if (q !== eu) return;
        s.pontos[q]++;
      }
      s.etapa++;
      s.feitos = [false, false];
      if (s.etapa < c.etapas.length) return;
      // terminou: +1 por etapa feita e +1 de bônus para os dois
      n.placar.forEach((p, i) => { p.pontos += s.pontos[i] + 1; p.sequencias = (p.sequencias || 0) + 1; });
      n.pontos = n.placar.map(x => x.pontos);
      n.aviso = novoAviso(`Carta em etapas completa! ${n.jogadores[0]} +${s.pontos[0] + 1}, ${n.jogadores[1]} +${s.pontos[1] + 1}`);
      n.carta = null;
      n.sequencia = null;
      n.vez = 1 - girou;
      conferirMeta(n);
    });
  }
  // "Parar aqui": ficam os pontos das etapas feitas; quem parou paga uma prenda do nível da carta
  async function pararSequencia() {
    const c = estado && estado.carta;
    if (!c || c.tipo !== "sequencia" || !estado.sequencia) return;
    if (!await perguntar("Parar a carta aqui? Você paga uma prenda.")) return;
    const chave = c.chave;
    gravarFresco(n => {
      const c2 = n.carta, s = n.sequencia;
      if (!c2 || c2.chave !== chave || !s) return;
      const girou = girouDe(n, c2);
      n.placar.forEach((p, i) => { p.pontos += s.pontos[i]; });
      n.pontos = n.placar.map(x => x.pontos);
      n.sequencia = null;
      n.carta = null;
      n.vez = 1 - girou;
      if (conferirMeta(n)) return;
      const prenda = sortearPrenda(c2.nivel, n.usados || [], n);
      n.aviso = novoAviso(`${n.jogadores[eu]} parou a carta em etapas.`);
      if (!prenda) return;
      registrarUso(n, prenda);
      prenda.motivo = "sequencia";                     // sem devolver pulos
      prenda.proxVez = 1 - girou;                      // resolvida a prenda, a vez segue a partir de quem girou
      prenda.novaVez = true;
      n.vez = eu;
      n.carta = prenda;
    });
  }

  // ---------- v8: escolha às cegas ----------
  const TEMAS = { camera: "Câmera", provocacao: "Provocação", criatividade: "Criatividade", carinho: "Carinho", conversa: "Conversa", diversao: "Diversão" };
  function temaDe(c) {
    const t = c.texto || "";
    if (c.midia || /c[âa]mera|mostre|foto|v[íi]deo/i.test(t)) return "camera";
    if (c.nivel === "picante" || c.nivel === "pesado") return "provocacao";
    if (c.nivel === "criativo" || /desenhe|invente|imite|crie\b/i.test(t)) return "criatividade";
    if (c.nivel === "romantico") return "carinho";
    if (c.tipo === "verdade") return "conversa";
    return "diversao";
  }
  const formatoDe = c => (c.midia ? "enviar pelo WhatsApp" : c.tipo === "verdade" ? "falando" : "ao vivo");
  const opcaoCega = c => ({ id: c.id || c.chave, tipo: c.tipo, nivel: c.nivel, tema: temaDe(c), formato: formatoDe(c), pontos: (PONTOS[c.tipo] || {})[c.nivel] || 0 });
  // duas cartas diferentes no nível ou no tema; sem isso em 5 tentativas, fica a carta única
  function duasCegas(n, tipo, primeira) {
    if (!primeira || !primeira.id) return null;
    const usados = [...(n.usados || []), primeira.chave];
    for (let i = 0; i < 5; i++) {
      const outra = sortear(tipo, n.niveis, usados);
      if (!outra || !outra.id || outra.chave === primeira.chave) continue;
      if (outra.nivel !== primeira.nivel || temaDe(outra) !== temaDe(primeira)) return Math.random() < 0.5 ? [opcaoCega(primeira), opcaoCega(outra)] : [opcaoCega(outra), opcaoCega(primeira)];
    }
    return null;
  }
  function escolherCega(i) {
    if (!estado || !estado.cegas || estado.vez !== eu || girando) return;
    gravar(n => {
      const op = n.cegas && n.cegas[i];
      if (!op || n.carta) return;
      const p = cartas.find(x => x.id === op.id);
      // a carta sumiu ou a sala deixou de permitir: sorteia outra do mesmo tipo
      const carta = p && cartaPermitida(p) && noModo(p) ? montarCarta({ ...p, chave: p.id }, op.tipo) : sortear(op.tipo, n.niveis, n.usados || []);
      n.cegas = null;
      if (!carta) return;
      carta.cega = true;
      registrarUso(n, carta);                           // só a escolhida entra em usados
      n.carta = carta;
      n.musica = sortearMusica(carta.nivel);
    });
  }
  function desenharCegas(e) {
    const box = $("cegasBox"), ops = e && e.cegas;
    box.hidden = !ops || girando;
    if (box.hidden) return;
    const minha = e.vez === eu;
    $("cegasTitulo").textContent = minha ? "Escolha uma carta às cegas" : `${e.jogadores[e.vez] || ""} está escolhendo uma carta…`;
    const g = $("cegasOpcoes"); g.textContent = "";
    ops.forEach((o, i) => {
      const b = el("button", "cega"); b.type = "button"; b.disabled = !minha;
      b.append(el("span", "cega-letra", i ? "B" : "A"), el("span", "cega-tema", TEMAS[o.tema] || ""), el("span", "cega-nivel", LEVEL_NAMES[o.nivel] || ""), el("span", "cega-formato", o.formato),
        el("span", "cega-pontos", `${o.pontos} ${o.pontos === 1 ? "ponto" : "pontos"}`));
      b.setAttribute("aria-label", `Opção ${i ? "B" : "A"}: ${TEMAS[o.tema] || ""}, nível ${LEVEL_NAMES[o.nivel] || ""}, ${o.formato}, ${o.pontos} pontos`);
      b.addEventListener("click", () => escolherCega(i));
      g.appendChild(b);
    });
  }
  function mudarCegas() {
    const v = $("escolhaCegas").checked;
    if (!estado || !placarZerado(estado) || (config.chipsQuemMuda === "dono" && !souDono)) return;
    gravar(n => { if (placarZerado(n)) n.escolhaCegas = v; });
  }

  // ---------- v8: sessão com roteiro ----------
  const EVENTOS_ROTEIRO = ["duelo", "sintonia", "missao_dupla", "efeito", "sequencia"];
  const FECHAMENTOS = ["encerrar", "cofre"];
  const TIPOS_ROTEIRO = ["verdade", "desafio", ...EVENTOS_ROTEIRO, ...FECHAMENTOS];
  let roteiros = [];
  const cofreDoRoteiro = new Set();   // roteiros cujo "Guardar para o reencontro" já abriu aqui
  function etapasRoteiroOk(et) {
    return Array.isArray(et) && et.length >= 1 && et.every(x => x && typeof x.nome === "string" && Number.isInteger(x.rodadas) && x.rodadas >= 0 && x.rodadas <= 20
      && Array.isArray(x.niveis) && x.niveis.length && x.niveis.every(nv => LEVEL_NAMES[nv])
      && Array.isArray(x.tipos) && x.tipos.length && x.tipos.every(t => TIPOS_ROTEIRO.includes(t)));
  }
  async function carregarRoteiros(c) {
    const { data, error } = await sb.from("roteiros").select("*").eq("ativo", true).order("ordem", { ascending: true });
    if (c !== codigo || error || !data) return;
    roteiros = data.filter(r => r && r.id && LEVEL_NAMES[r.nivel_max] && etapasRoteiroOk(r.etapas));
    if (estado) desenharRoteiro(estado);
  }
  const tipoRoteiroPermitido = t => t === "verdade" || t === "desafio" || FECHAMENTOS.includes(t) || (permitido("eventos") && !!config.eventos.tipos[t]);
  // o nível máximo cabe na sala e todos os tipos estão permitidos
  const roteiroPermitido = r => ordCfg(r.nivel_max) <= ordCfg(nivelMaxSala()) && r.etapas.every(et => et.tipos.every(tipoRoteiroPermitido));
  const podeChipsAqui = () => config.chipsQuemMuda !== "dono" || souDono;
  // etapa em andamento (null: sem roteiro, roteiro concluído ou pausado pela morte súbita)
  function etapaDoRoteiro(e) {
    const r = e && e.roteiro;
    if (!r || r.concluido || e.emMorteSubita) return null;
    const et = r.etapas[r.etapa];
    return et && et.rodadas > 0 ? et : null;
  }
  // nível pedido pela etapa; desligado na sala, vale o permitido mais alto abaixo
  function niveisEtapa(et) {
    const l = [...new Set(et.niveis.map(nv => limitarNivel("nivel", nv)).filter(Boolean))];
    return l.length ? l : [maisLeve()];
  }
  function escolherRoteiro(r) {
    if (!estado || !podeChipsAqui() || !roteiroPermitido(r)) return;
    $("dlgRoteiros").close();
    gravar(n => {
      if (!placarZerado(n) || n.roteiro || n.carta || n.vencedor !== null) return;
      const et = r.etapas[0];
      n.roteiro = { id: r.id, nome: r.nome, icone: r.icone || iconeDeEmoji(r.emoji, "clapperboard"), emoji: r.emoji, etapas: r.etapas, etapa: 0, rodadaNaEtapa: 0, vezes: 0, inicio: Date.now().toString(36) };
      n.roteiroEscolhendo = null;
      n.niveis = niveisEtapa(et);
      n.aviso = novoAviso(`${r.nome} · Etapa 1: ${et.nome}`);
      if (!et.rodadas) proximaEtapa(n, true);
    });
  }
  // uma rodada = uma vez de cada jogador
  function contarVezRoteiro(n) {
    const r = n.roteiro;
    if (!etapaDoRoteiro(n)) return;
    r.vezes = (r.vezes || 0) + 1;
    if (r.vezes < 2) return;
    r.vezes = 0;
    r.rodadaNaEtapa++;
    if (r.rodadaNaEtapa >= r.etapas[r.etapa].rodadas) proximaEtapa(n);
  }
  function proximaEtapa(n, mesma) {
    const r = n.roteiro;
    if (!mesma) r.etapa++;
    r.rodadaNaEtapa = 0; r.vezes = 0;
    const et = r.etapas[r.etapa];
    if (!et || !et.rodadas) {
      // fim, ou etapa de fechamento (rodadas: 0)
      r.concluido = true;
      r.fechamento = et ? et.tipos.find(t => FECHAMENTOS.includes(t)) || null : null;
      n.aviso = novoAviso(`${r.nome}: roteiro concluído`);
      if (r.fechamento === "encerrar" && n.jogadores[1] && n.vencedor === null) comecarEncerrando(n);
      if (r.campanha) concluirNoite(n);
      return;
    }
    n.niveis = niveisEtapa(et);
    n.aviso = novoAviso(`Etapa ${r.etapa + 1}: ${et.nome}`);
  }
  async function sairRoteiro() {
    if (!estado || !estado.roteiro || !podeChipsAqui()) return;
    if (!estado.roteiro.concluido && !await perguntar(estado.roteiro.campanha ? "Sair do roteiro? A noite da campanha não conta." : "Sair do roteiro? O placar continua.")) return;
    gravar(n => { if (n.roteiro && n.roteiro.campanha && !n.roteiro.concluido && n.campanha) n.campanha.jogando = false; n.roteiro = null; });
  }
  function abrirRoteiros() {
    if (!estado || !podeChipsAqui()) return;
    const ul = $("roteirosLista"); ul.textContent = "";
    roteiros.filter(roteiroPermitido).forEach(r => {
      const li = el("li"), b = el("button", "roteiro-op"); b.type = "button";
      const spanNome = el("span", "ro-nome");
      spanNome.append(icone(r.icone || iconeDeEmoji(r.emoji, "clapperboard"), 18), document.createTextNode(" " + r.nome));
      b.append(spanNome, el("span", "ro-desc", r.descricao || ""),
        el("span", "ro-etapas", r.etapas.map(et => et.nome).join(" · ")));
      b.addEventListener("click", () => escolherRoteiro(r));
      li.appendChild(b); ul.appendChild(li);
    });
    if (!ul.childElementCount) ul.appendChild(el("li", "extras-sub", "Nenhum roteiro combina com as configurações desta sala."));
    $("dlgRoteiros").showModal();
    if (estado.roteiroEscolhendo !== eu) gravar(n => { n.roteiroEscolhendo = eu; });
  }
  function fecharRoteiros() {
    if (estado && estado.roteiroEscolhendo === eu) gravar(n => { if (n.roteiroEscolhendo === eu) n.roteiroEscolhendo = null; });
  }
  function desenharRoteiro(e) {
    const r = e.roteiro, completa = !!e.jogadores[1];
    const pode = !r && completa && placarZerado(e) && !e.carta && !e.cegas && e.vencedor === null && roteiros.some(roteiroPermitido);
    $("roteiroAbrir").hidden = !(pode && podeChipsAqui() && !e.enredo);
    $("campanhaAbrir").hidden = !(!r && !e.campanha && !e.enredo && completa && placarZerado(e) && !e.carta && !e.cegas && e.vencedor === null && podeChipsAqui() && campanhas.some(campanhaPermitida));
    const outroEscolhe = !r && e.roteiroEscolhendo === 1 - eu && pode;
    $("roteiroEscolhendo").hidden = !outroEscolhe;
    $("roteiroEscolhendo").textContent = outroEscolhe ? `${e.jogadores[1 - eu]} está escolhendo o roteiro` : "";
    const f = $("faixaRoteiro");
    f.hidden = !r;
    if (!r) return;
    const et = r.etapas[r.etapa];
    let txt;
    if (r.concluido) {
      const pts = e.placar.map(p => p.pontos);
      txt = `Roteiro concluído · ${r.nome} · ${e.jogadores[0]} ${pts[0]} × ${pts[1]} ${e.jogadores[1] || ""}`;
    } else if (e.emMorteSubita) txt = `${r.nome} · pausado pela morte súbita`;
    else txt = `${r.nome} · Etapa ${r.etapa + 1} de ${r.etapas.length}: ${et.nome} · rodada ${Math.min(r.rodadaNaEtapa + 1, et.rodadas)} de ${et.rodadas}`;
    $("faixaRoteiroTexto").textContent = "";
    $("faixaRoteiroTexto").append(icone(r.icone || iconeDeEmoji(r.emoji, "clapperboard"), 16), document.createTextNode(" " + txt));
    f.classList.toggle("concluido", !!r.concluido);
    $("roteiroContinuar").hidden = !r.concluido;
    $("roteiroCofre").hidden = !(r.concluido && r.fechamento === "cofre" && r.ultima);
    $("roteiroSair").hidden = !!r.concluido || !podeChipsAqui();
  }
  // fechamento "cofre": abre o "Guardar para o reencontro" com a última carta, uma vez em cada aparelho
  function talvezCofreRoteiro(e, inicial) {
    const r = e.roteiro;
    if (!r || !r.concluido || r.fechamento !== "cofre" || !r.ultima || cofreDoRoteiro.has(r.inicio)) return;
    cofreDoRoteiro.add(r.inicio);
    if (!inicial && !$("dlgCofre").open) abrirGuardar(r.ultima);
  }

  // ---------- v9: campanha de 3 noites (cada noite é um roteiro da v8) ----------
  let campanhas = [], roteirosCampanha = {};
  async function carregarCampanhas(c) {
    const { data, error } = await sb.from("campanhas").select("*").eq("ativo", true).order("ordem", { ascending: true });
    if (c !== codigo || error || !Array.isArray(data)) return;
    campanhas = data.filter(x => x && x.id && LEVEL_NAMES[x.nivel_max] && Array.isArray(x.noites) && x.noites.length >= 2
      && x.noites.every(nt => nt && typeof nt.titulo === "string" && typeof nt.roteiro === "string"));
    const nomes = [...new Set(campanhas.flatMap(x => x.noites.map(nt => nt.roteiro)))];
    if (!nomes.length) return;
    // os roteiros da campanha podem estar inativos (só aparecem dentro dela)
    const { data: rs, error: er } = await sb.from("roteiros").select("*").in("nome", nomes);
    if (c !== codigo || er || !Array.isArray(rs)) return;
    roteirosCampanha = {};
    rs.filter(r => r && r.id && LEVEL_NAMES[r.nivel_max] && etapasRoteiroOk(r.etapas)).forEach(r => { roteirosCampanha[r.nome] = r; });
    if (estado) { desenharRoteiro(estado); desenharCampanha(estado); }
  }
  const campanhaPermitida = x => ordCfg(x.nivel_max) <= ordCfg(nivelMaxSala()) && x.noites.every(nt => roteirosCampanha[nt.roteiro] && roteiroPermitido(roteirosCampanha[nt.roteiro]));
  // ficha "nível da próxima carta" (noite 3): vale para uma carta só
  function niveisDoSorteio(n) {
    if (n.emMorteSubita) return [nivelMorteSubita(n)];
    const c = n.campanha;
    if (c && c.nivelProx && LEVEL_NAMES[c.nivelProx]) { const nv = c.nivelProx; c.nivelProx = null; return [nv]; }
    return n.niveis;
  }
  function abrirCampanhas() {
    if (!estado || !podeChipsAqui()) return;
    const ul = $("campanhasLista"); ul.textContent = "";
    campanhas.filter(campanhaPermitida).forEach(x => {
      const li = el("li"), b = el("button", "roteiro-op"); b.type = "button";
      const spanNome = el("span", "ro-nome");
      spanNome.append(icone(x.icone || iconeDeEmoji(x.emoji, "film"), 18), document.createTextNode(" " + x.nome));
      b.append(spanNome, el("span", "ro-desc", x.descricao || ""),
        el("span", "ro-etapas", x.noites.map((nt, i) => `Noite ${i + 1}: ${nt.titulo}`).join(" · ")));
      b.addEventListener("click", () => comecarCampanha(x));
      li.appendChild(b); ul.appendChild(li);
    });
    if (!ul.childElementCount) ul.appendChild(el("li", "extras-sub", "Nenhuma campanha combina com as configurações desta sala."));
    $("dlgCampanhas").showModal();
  }
  function comecarCampanha(x) {
    if (!estado || !campanhaPermitida(x)) return;
    $("dlgCampanhas").close();
    gravar(n => {
      if (n.campanha || n.roteiro || !placarZerado(n) || n.carta || n.vencedor !== null) return;
      n.campanha = {
        id: x.id, nome: x.nome, icone: x.icone || iconeDeEmoji(x.emoji, "film"), emoji: x.emoji, noites: x.noites.map(nt => ({ titulo: nt.titulo, roteiro: nt.roteiro, regra: nt.regra || "" })),
        noite: 0, comecou: hojeISO(), bonus: [0, 0], quebrou: [false, false], jogando: false, ultima: null, placares: [], concluida: false, nivelProx: null
      };
      iniciarNoite(n);
    });
  }
  function iniciarNoite(n) {
    const c = n.campanha, nt = c && c.noites[c.noite], r = nt && roteirosCampanha[nt.roteiro];
    if (!r || n.roteiro || !placarZerado(n) || n.carta || n.vencedor !== null) return;
    const et = r.etapas[0];
    n.roteiro = { id: r.id, nome: r.nome, icone: r.icone || iconeDeEmoji(r.emoji, "clapperboard"), emoji: r.emoji, etapas: r.etapas, etapa: 0, rodadaNaEtapa: 0, vezes: 0, inicio: Date.now().toString(36), campanha: true };
    n.roteiroEscolhendo = null;
    n.niveis = niveisEtapa(et);
    c.jogando = true;
    c.nivelProx = null;
    if (c.noite === 0) c.comecou = hojeISO();
    n.aviso = novoAviso(`Noite ${c.noite + 1} de ${c.noites.length} · ${nt.titulo}`);
    if (!et.rodadas) proximaEtapa(n, true);
  }
  // fim do roteiro da noite: placar da noite, fichas (cada 3 pontos nas noites antes da última) e próxima noite amanhã
  function concluirNoite(n) {
    const c = n.campanha;
    if (!c || !c.jogando) return;
    const k = c.noite, pts = n.placar.map(p => p.pontos), ultima = k === c.noites.length - 1;
    c.placares = [...c.placares.slice(0, k), pts];
    if (!ultima) [0, 1].forEach(j => { if (!(k === 1 && c.quebrou[j])) c.bonus[j] += Math.floor(pts[j] / 3); });
    c.jogando = false;
    c.nivelProx = null;
    c.ultima = hojeISO();
    if (ultima) { c.concluida = true; n.campanhasFeitas = (n.campanhasFeitas || 0) + 1; n.aviso = novoAviso(`${c.nome}: campanha concluída`); }
    else { c.noite = k + 1; n.aviso = novoAviso(`Noite ${k + 1} concluída · fichas: ${n.jogadores[0]} ${c.bonus[0]} · ${n.jogadores[1]} ${c.bonus[1]}`); }
  }
  async function jogarNoite() {
    const e = estado;
    if (!e || !e.campanha) return;
    const zerar = !placarZerado(e) || e.carta || e.vencedor !== null || e.roteiro;
    if (zerar && !await perguntar(`Começar a noite ${e.campanha.noite + 1}? O placar de agora zera.`)) return;
    gravar(n => {
      const c = n.campanha;
      if (!c || c.jogando || c.concluida || (c.ultima || "") >= hojeISO()) return;
      if (!placarZerado(n) || n.carta || n.vencedor !== null || n.roteiro) zerarPartida(n, n.vez);
      iniciarNoite(n);
    });
  }
  async function recomecarCampanha() {
    if (!estado || !estado.campanha || !await perguntar("Recomeçar a campanha da noite 1? As fichas zeram.")) return;
    gravar(n => {
      const c = n.campanha;
      if (!c) return;
      Object.assign(c, { noite: 0, bonus: [0, 0], quebrou: [false, false], jogando: false, ultima: null, placares: [], concluida: false, nivelProx: null });
      if (n.roteiro && n.roteiro.campanha) n.roteiro = null;
    });
  }
  async function sairCampanha() {
    if (!estado || !estado.campanha) return;
    if (!estado.campanha.concluida && !await perguntar("Sair da campanha? O que foi jogado nas noites se perde.")) return;
    gravar(n => { if (n.roteiro && n.roteiro.campanha) n.roteiro = null; n.campanha = null; });
  }
  async function quebreiRegra() {
    const c = estado && estado.campanha;
    if (!c || c.noite !== 1 || !c.jogando || c.quebrou[eu]) return;
    if (!await perguntar("Quebrou a regra da noite? Palavra de honra: suas fichas zeram.", { ok: "Quebrei", perigo: true })) return;
    gravar(n => { const x = n.campanha; if (!x) return; x.quebrou[eu] = true; x.bonus[eu] = 0; n.aviso = novoAviso(`${n.jogadores[eu]} quebrou a regra e perdeu as fichas`); });
  }
  const naNoiteFinal = e => { const c = e && e.campanha; return !!(c && c.jogando && c.noite === c.noites.length - 1 && e.roteiro && e.roteiro.campanha && !e.roteiro.concluido); };
  function usarFicha(tipo) {
    const e = estado;
    if (!naNoiteFinal(e) || e.campanha.bonus[eu] < 1 || e.vencedor !== null) return;
    const nivel = $("fichaNivel").value;
    gravar(n => {
      const c = n.campanha;
      if (!naNoiteFinal(n) || c.bonus[eu] < 1) return;
      const quem = n.jogadores[eu];
      if (tipo === "nivel") {
        if (n.carta || !permitido("nivel", nivel)) return;
        c.nivelProx = nivel;
        n.aviso = novoAviso(`${quem} gastou uma ficha: a próxima carta é ${LEVEL_NAMES[nivel]}`);
      } else if (tipo === "quem") {
        if (!n.carta || !["verdade", "desafio"].includes(n.carta.tipo)) return;
        n.vez = 1 - n.vez;
        n.aviso = novoAviso(`${quem} gastou uma ficha: quem cumpre esta carta é ${n.jogadores[n.vez]}`);
      } else if (tipo === "pular") {
        if (!n.carta || n.vez !== eu || !["verdade", "desafio"].includes(n.carta.tipo)) return;
        const cc = n.carta;
        n.carta = null;
        passarVez(n, cc);
        n.aviso = novoAviso(`${quem} gastou uma ficha e pulou sem prenda`);
      } else return;
      c.bonus[eu]--;
    });
  }
  function desenharCampanha(e) {
    const c = e.campanha, f = $("faixaCampanha");
    f.hidden = !c;
    if (!c) return;
    const k = Math.min(c.noite, c.noites.length - 1), nt = c.noites[k], N = c.noites.length;
    const fichas = `Fichas: ${e.jogadores[0]} ${c.bonus[0]} · ${e.jogadores[1] || "…"} ${c.bonus[1]}`;
    $("campanhaRegra").hidden = !!c.concluida || !nt.regra;
    $("campanhaRegra").textContent = nt.regra ? `Regra da noite: ${nt.regra}` : "";
    const hoje = hojeISO(), liberada = (c.ultima || "") < hoje;
    const parado = c.ultima ? -diasAte(c.ultima) : 0;
    let info = "";
    if (c.concluida) {
      $("campanhaCapa").textContent = `${c.nome} · Campanha concluída`;
      info = c.placares.map((p, i) => `Noite ${i + 1}: ${e.jogadores[0]} ${p[0]} × ${p[1]} ${e.jogadores[1] || ""}`).join(" · ");
    } else {
      $("campanhaCapa").textContent = `${c.emoji} Noite ${k + 1} de ${N} · ${nt.titulo}`;
      if (c.jogando) info = k === N - 1 ? fichas + " (valem agora)" : fichas;
      else if (!liberada) info = `A noite ${k + 1} fica liberada amanhã · ${fichas}`;
      else info = fichas;
    }
    $("campanhaInfo").textContent = info;
    const podeJogar = !c.concluida && !c.jogando && liberada && !!e.jogadores[1] && !e.cegas && !e.encerrando;
    $("campanhaJogar").hidden = !podeJogar;
    $("campanhaJogar").textContent = c.noite === 0 && !c.placares.length ? "Começar a noite 1" : `Começar a noite ${k + 1}`;
    $("campanhaRecomecar").hidden = !!c.concluida || c.jogando || parado <= 7;
    $("campanhaQuebrei").hidden = !(c.jogando && c.noite === 1 && !c.quebrou[eu]);
    $("campanhaSair").textContent = c.concluida ? "Fechar" : "Sair da campanha";
    // fichas na noite final
    const final = naNoiteFinal(e) && c.bonus[eu] > 0 && e.vencedor === null;
    $("fichasAcoes").hidden = !final;
    if (!final) return;
    const sel = $("fichaNivel"), atual = sel.value; sel.textContent = "";
    ORDEM_CFG.filter(nv => permitido("nivel", nv)).forEach(nv => { const o = el("option", "", LEVEL_NAMES[nv]); o.value = nv; sel.appendChild(o); });
    if ([...sel.options].some(o => o.value === atual)) sel.value = atual;
    const semCarta = !e.carta;
    sel.disabled = !semCarta || !!c.nivelProx;
    $("fichaNivelUsar").disabled = !semCarta || !!c.nivelProx;
    const vd = e.carta && ["verdade", "desafio"].includes(e.carta.tipo);
    $("fichaQuem").hidden = !vd;
    $("fichaQuem").textContent = vd ? `${e.jogadores[1 - e.vez]} cumpre esta` : "";
    $("fichaPular").hidden = !(vd && e.vez === eu);
  }

  // ---------- v9: enredos com escolhas (roleplay em árvore) ----------
  let enredos = [], enredoEscolhido = null;
  const TIPOS_NO = ["narracao", "verdade", "desafio"];
  function nosOk(nos) {
    return Array.isArray(nos) && nos.length >= 1 && nos.every(x => x && typeof x.id === "string" && typeof x.texto === "string" && TIPOS_NO.includes(x.tipo)
      && ["vez", "outro", "ambos"].includes(x.quem || "ambos")
      && (!x.opcoes || (Array.isArray(x.opcoes) && x.opcoes.every(o => o && typeof o.rotulo === "string" && nos.some(y => y.id === o.vai)))));
  }
  async function carregarEnredos(c) {
    const { data, error } = await sb.from("enredos").select("*").eq("ativo", true).order("ordem", { ascending: true });
    if (c !== codigo || error || !Array.isArray(data)) return;
    enredos = data.filter(x => x && x.id && LEVEL_NAMES[x.nivel_max] && Array.isArray(x.papeis) && x.papeis.length === 2 && nosOk(x.nos));
    if (estado) desenharEnredo(estado);
  }
  const modoEnredoOk = (x, e) => !x.modo || x.modo === "ambos" || x.modo === (juntos(e) ? "presencial" : "distancia");
  const enredoPermitido = (x, e) => ordCfg(x.nivel_max) <= ordCfg(nivelMaxSala()) && modoEnredoOk(x, e || estado);
  const noDoEnredo = en => en && en.nos.find(x => x.id === en.no);
  // quem faz o trecho: "vez" = papel 1, "outro" = papel 2, "ambos" = os dois
  const fazDoNo = (en, no) => no.quem === "vez" ? [en.papeis[0]] : no.quem === "outro" ? [en.papeis[1]] : [0, 1];
  const aquiFaz = (e, js) => umCelularAqui(e) || js.includes(eu);
  function abrirEnredos() {
    if (!estado) return;
    $("enredosEscolher").hidden = false; $("enredosPapeis").hidden = true;
    const ul = $("enredosLista"); ul.textContent = "";
    enredos.filter(x => enredoPermitido(x)).forEach(x => {
      const li = el("li"), b = el("button", "roteiro-op"); b.type = "button";
      const spanNome = el("span", "ro-nome");
      spanNome.append(icone(x.icone || iconeDeEmoji(x.emoji, "drama"), 18), document.createTextNode(" " + x.nome));
      b.append(spanNome, el("span", "ro-desc", x.descricao || ""), el("span", "ro-etapas", `${x.papeis[0]} × ${x.papeis[1]}`));
      b.addEventListener("click", () => escolherPapeis(x));
      li.appendChild(b); ul.appendChild(li);
    });
    if (!ul.childElementCount) ul.appendChild(el("li", "extras-sub", "Nenhum enredo combina com as configurações e o modo desta sala."));
    $("dlgEnredos").showModal();
  }
  function escolherPapeis(x) {
    enredoEscolhido = x;
    $("enredosEscolher").hidden = true; $("enredosPapeis").hidden = false;
    $("enredoPapeisNome").textContent = "";
    $("enredoPapeisNome").append(icone(x.icone || iconeDeEmoji(x.emoji, "drama"), 18), document.createTextNode(" " + x.nome));
    $("enredoPapeisDesc").textContent = x.descricao || "";
    $("enredoPapel0").textContent = `Quem fica com "${x.papeis[0]}"?`;
    $("enredoPapelJ0").textContent = nomeDe(0); $("enredoPapelJ1").textContent = nomeDe(1);
    const atual = () => Number((document.querySelector('input[name="papel0"]:checked') || {}).value || 0);
    const outro = () => { $("enredoPapelOutro").textContent = `${nomeDe(1 - atual())} fica com "${x.papeis[1]}".`; };
    document.querySelectorAll('input[name="papel0"]').forEach(r => { r.onchange = outro; });
    outro();
  }
  function comecarEnredo() {
    const x = enredoEscolhido;
    if (!x || !estado) return;
    const p0 = Number((document.querySelector('input[name="papel0"]:checked') || {}).value || 0);
    $("dlgEnredos").close();
    gravar(n => {
      if (n.enredo || n.carta || n.roteiro || n.vencedor !== null || !n.jogadores[1]) return;
      const nos = x.nos.map(no => ({ id: no.id, quem: no.quem || "ambos", tipo: no.tipo, texto: no.texto.slice(0, 600), opcoes: (no.opcoes || []).map(o => ({ rotulo: String(o.rotulo).slice(0, 80), vai: o.vai })), fim: !!no.fim }));
      n.enredo = { id: x.id, nome: x.nome, icone: x.icone || iconeDeEmoji(x.emoji, "drama"), emoji: x.emoji, nivel: x.nivel_max, papeisNomes: x.papeis.slice(0, 2), papeis: [p0, 1 - p0], nos, no: nos[0].id, caminho: [nos[0].id], escolhas: [], cumpriu: false, ultima: null };
      n.aviso = novoAviso(`${x.nome}: ${n.jogadores[p0]} é "${x.papeis[0]}", ${n.jogadores[1 - p0]} é "${x.papeis[1]}"`);
    });
  }
  function cumpriTrecho() {
    const e = estado, en = e && e.enredo, no = noDoEnredo(en);
    if (!no || no.tipo === "narracao" || en.cumpriu || !aquiFaz(e, fazDoNo(en, no))) return;
    gravar(n => {
      const x = n.enredo, nn = noDoEnredo(x);
      if (!nn || nn.id !== no.id || x.cumpriu) return;
      x.cumpriu = true;
      const fez = fazDoNo(x, nn);
      fez.forEach(j => { n.placar[j].pontos += 1; });   // +1 por trecho cumprido, para quem fez
      n.pontos = n.placar.map(p => p.pontos);
      x.quemCumpriu = fez.length === 1 ? fez[0] : null;
      conferirMeta(n);
    });
  }
  function escolherOpcao(i) {
    const e = estado, en = e && e.enredo, no = noDoEnredo(en);
    if (!no || !no.opcoes[i]) return;
    gravar(n => {
      const x = n.enredo, nn = noDoEnredo(x);
      if (!nn || nn.id !== no.id) return;
      const o = nn.opcoes[i];
      x.escolhas = [...x.escolhas, { no: nn.id, rotulo: o.rotulo, quem: eu }];
      x.ultima = { quem: eu, rotulo: o.rotulo };
      x.no = o.vai; x.caminho = [...x.caminho, o.vai].slice(-40); x.cumpriu = false; x.quemCumpriu = null;
      n.aviso = novoAviso(`${n.jogadores[eu]} escolheu: ${o.rotulo}`);
    });
  }
  async function sairEnredo(continuar) {
    const en = estado && estado.enredo;
    if (!en) return;
    if (!continuar && !await perguntar("Sair do enredo? Os pontos ficam.")) return;
    gravar(n => {
      const x = n.enredo;
      if (!x) return;
      // "Continuar com cartas": a roleta abre no nível mais alto do enredo (o que a sala permitir)
      if (continuar) { const nv = limitarNivel("nivel", x.nivel) || maisLeve(); n.niveis = [nv]; }
      n.enredo = null;
    });
  }
  // fim: nó com fim e (narração ou trecho cumprido); sem opções também encerra
  const enredoAcabou = (en, no) => !!no && (no.fim || !no.opcoes.length) && (no.tipo === "narracao" || en.cumpriu);
  function desenharEnredo(e) {
    const en = e.enredo, completa = !!e.jogadores[1];
    $("enredoAbrir").hidden = !(!en && completa && !e.carta && !e.roteiro && !e.cegas && e.vencedor === null && enredos.some(x => enredoPermitido(x, e)));
    $("enredoBox").hidden = !en;
    document.body.dataset.enredo = en ? "1" : "";
    if (!en) return;
    const no = noDoEnredo(en);
    if (!no) return;
    $("enredoTopo").textContent = "";
    $("enredoTopo").append(icone(en.icone || iconeDeEmoji(en.emoji, "drama"), 16), document.createTextNode(` ${en.nome} · ${e.jogadores[en.papeis[0]]} é "${en.papeisNomes[0]}", ${e.jogadores[en.papeis[1]]} é "${en.papeisNomes[1]}"`));
    $("enredoEscolha").hidden = !en.ultima;
    $("enredoEscolha").textContent = en.ultima ? `${e.jogadores[en.ultima.quem]} escolheu: ${en.ultima.rotulo}` : "";
    const acabou = enredoAcabou(en, no);
    $("enredoFim").hidden = !acabou;
    $("enredoSair").hidden = acabou;
    const fez = fazDoNo(en, no);
    $("enredoQuem").textContent = "";
    if (no.tipo === "narracao") {
      $("enredoQuem").append(icone("book-open", 16), document.createTextNode(" Narração (alguém lê em voz alta)"));
    } else {
      $("enredoQuem").textContent = `${no.tipo === "verdade" ? "Verdade" : "Desafio"} para ${fez.length === 2 ? "os dois" : e.jogadores[fez[0]]}`;
    }
    $("enredoTexto").textContent = no.texto;
    $("enredoTexto").classList.toggle("narracao", no.tipo === "narracao");
    const pendente = no.tipo !== "narracao" && !en.cumpriu;
    $("enredoCumpri").hidden = !pendente || !aquiFaz(e, fez);
    $("enredoCumpri").textContent = fez.length === 2 ? "Cumprimos" : "Cumpri";
    $("enredoEspera").hidden = !pendente || aquiFaz(e, fez);
    $("enredoEspera").textContent = pendente ? `Aguardando ${e.jogadores[fez[0]]} cumprir.` : "";
    // escolhe quem acabou de cumprir; em "ambos" ou narração, qualquer um
    const box = $("enredoOpcoes"); box.textContent = "";
    if (!pendente && !acabou) {
      const quem = no.tipo === "narracao" || fez.length === 2 ? null : en.quemCumpriu ?? fez[0];
      const pode = quem === null || quem === eu || umCelularAqui(e);
      if (pode) no.opcoes.forEach((o, i) => { const b = el("button", "secondary", o.rotulo); b.type = "button"; b.addEventListener("click", () => escolherOpcao(i)); box.appendChild(b); });
      else box.appendChild(el("p", "config-dica", `${e.jogadores[quem]} escolhe o que acontece agora.`));
    }
    if (acabou) {
      const ol = $("enredoCaminho"); ol.textContent = "";
      en.caminho.forEach((id, i) => {
        const x = en.nos.find(y => y.id === id);
        if (!x) return;
        const esc = en.escolhas.find(y => y.no === id);
        ol.appendChild(el("li", "", x.texto.length > 90 ? x.texto.slice(0, 88) + "…" : x.texto));
        if (esc) ol.appendChild(el("li", "enredo-esc", `↳ ${e.jogadores[esc.quem]} escolheu: ${esc.rotulo}`));
      });
    }
  }

  // ---------- v9: "Nosso ano" (retrospectiva em telas, calculada no aparelho) ----------
  let telasAno = [], telaAno = 0;
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const diaBahia = iso => hojeISO(new Date(iso));
  // aniversário de namoro: estado.namoroDesde ou "namoro … dd/mm" no campo datas do Manual
  function diaNamoro() {
    if (estado && /^\d{4}-\d{2}-\d{2}$/.test(estado.namoroDesde || "")) return estado.namoroDesde.slice(5);
    for (const j of [0, 1]) {
      const m = /namor\w*[^\d\n]{0,30}(\d{1,2})\/(\d{1,2})/i.exec(textoManual(j, "datas"));
      if (m) return `${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }
    return null;
  }
  function desenharAvisoNossoAno() {
    if (!estado || !estado.fixa) { $("casaNossoAno").hidden = true; return; }
    const hoje = hojeISO(), dez = hoje.slice(5, 7) === "12", aniv = diaNamoro() === hoje.slice(5);
    $("casaNossoAno").hidden = !(dez || aniv);
    $("casaNossoAnoTitulo").textContent = aniv ? "Hoje é aniversário de namoro: vejam o Nosso ano" : "Nosso ano: a retrospectiva de vocês";
  }
  // partidas na ordem dos jogadores de agora, só do período
  function partidasDoPeriodo(ini) {
    const nomes = estado.jogadores;
    return partidasSala.filter(p => !ini || (p.finalizada_em && diaBahia(p.finalizada_em) >= ini)).map(p => {
      const js = p.jogadores || [];
      const ordem = [0, 1].map(i => { const k = js.findIndex(n => mesmoNome(n, nomes[i])); return k >= 0 ? k : i; });
      if (ordem[0] === ordem[1]) ordem[1] = 1 - ordem[0];
      return { quando: p.finalizada_em, placar: ordem.map(k => (Array.isArray(p.placar) && p.placar[k]) || {}), vencedor: ordem.indexOf(p.vencedor) };
    });
  }
  async function montarNossoAno(periodo) {
    const e = estado, c = codigo, ano = hojeISO().slice(0, 4), ini = periodo === "ano" ? `${ano}-01-01` : null;
    const noPeriodo = iso => !!iso && (!ini || diaBahia(iso) >= ini);
    const n0 = nomeDe(0), n1 = nomeDe(1), telas = [];
    telas.push({ icone: "sparkles", titulo: periodo === "ano" ? `Nosso ${ano}` : "Nossa história até aqui", linhas: [`${n0} & ${n1}`, "Toque para avançar"] });
    // 1. chamadas (se a tabela existir)
    try {
      const { data, error } = await sb.from("chamadas").select("inicio, fim, duracao_minutos").eq("sala", c).limit(5000);
      if (!error && Array.isArray(data)) {
        const l = data.filter(r => r.fim && noPeriodo(r.inicio));
        const tot = l.reduce((s, r) => s + (r.duracao_minutos || 0), 0);
        if (tot > 0) {
          const rec = l.slice().sort((a, b) => (b.duracao_minutos || 0) - (a.duracao_minutos || 0))[0];
          const h = Math.floor(tot / 60);
          telas.push({
            icone: "phone", titulo: h ? `${h} ${h === 1 ? "hora" : "horas"} em chamada` : `${tot} minutos em chamada`,
            linhas: [`${l.length} ${l.length === 1 ? "chamada" : "chamadas"}`, `Recorde: ${fmtDuracao(rec.duracao_minutos || 0)} em ${dataBR(diaBahia(rec.inicio))}`]
          });
        }
      }
    } catch (err) { }
    if (c !== codigo) return null;
    // 2 e 3. partidas, placar geral e nível mais jogado por mês
    const ps = partidasDoPeriodo(ini);
    if (ps.length) {
      const v = [0, 1].map(j => ps.filter(p => p.vencedor === j).length);
      telas.push({ icone: "dices", titulo: `${ps.length} ${ps.length === 1 ? "partida" : "partidas"}`, linhas: [`${n0} ${v[0]} × ${v[1]} ${n1}`, v[0] === v[1] ? "Empate técnico" : `${v[0] > v[1] ? n0 : n1} venceu mais`] });
      const porMes = {};
      ps.forEach(p => {
        if (!p.quando) return;
        const m = diaBahia(p.quando).slice(0, 7);
        p.placar.forEach(q => Object.entries(q.porNivel || {}).forEach(([nv, x]) => {
          if (!LEVEL_NAMES[nv]) return;
          porMes[m] = porMes[m] || {};
          porMes[m][nv] = (porMes[m][nv] || 0) + (Number(x && x.v) || 0) + (Number(x && x.d) || 0);
        }));
      });
      const linhas = Object.keys(porMes).sort().map(m => {
        const top = Object.entries(porMes[m]).sort((a, b) => b[1] - a[1])[0];
        return top && top[1] > 0 ? `${MESES[Number(m.slice(5)) - 1]}/${m.slice(2, 4)} · ${LEVEL_NAMES[top[0]]}` : null;
      }).filter(Boolean).slice(-12);
      if (linhas.length) telas.push({ icone: "thermometer", titulo: "O nível mais jogado, mês a mês", linhas });
    }
    // 4. dengos
    const invRes = (invPartidas || []).filter(p => p.estado === "concluido" && p.caso !== "teste-biscoito" && noPeriodo(p.concluida_em));
    if (invRes.length) {
      const estTot = invRes.reduce((s, p) => s + (p.estrelas || 0), 0);
      telas.push({ icone: "search", titulo: `${invRes.length} ${invRes.length === 1 ? "caso resolvido" : "casos resolvidos"}`, linhas: [`${estTot} ${estTot === 1 ? "estrela conquistada" : "estrelas conquistadas"} na Investigação`] });
    }
    const dg = (dados.dengos || []).filter(d => noPeriodo(d.criada_em));
    if (dg.length) {
      const indo = dg.filter(d => d.status === "indo").length;
      telas.push({ icone: "hand-heart", titulo: `${dg.length} ${dg.length === 1 ? "dengo pedido" : "dengos pedidos"}`, linhas: [`${indo} com "Tô indo"`] });
    }
    // 5. a verdade favorita (favoritada; desempate: a mais vista)
    const favs = [...marcas.entries()].filter(([, s]) => s.has("favorita")).map(([id]) => cartas.find(x => x.id === id)).filter(x => x && x.tipo === "verdade");
    if (favs.length) {
      const f = favs.sort((a, b) => (vistas.get(b.id) || 0) - (vistas.get(a.id) || 0))[0];
      telas.push({ icone: "star", titulo: "A verdade favorita", linhas: [`“${f.texto}”`] });
    }
    // 6. o dia de mais saudade: o dia com mais carinhos ("Pensei em você", saudade…)
    const porDia = {};
    (dados.carinhos || []).filter(x => noPeriodo(x.criada_em)).forEach(x => { const d = diaBahia(x.criada_em); porDia[d] = (porDia[d] || 0) + 1; });
    const pico = Object.entries(porDia).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0];
    if (pico) {
      const hum = humores.filter(h => h.dia === pico[0]).map(h => h.valor);
      telas.push({ icone: "cloud-moon", titulo: "O dia de mais saudade", linhas: [`${dataBR(pico[0])}: ${pico[1]} ${pico[1] === 1 ? "carinho" : "carinhos"} pela tela`].concat(hum.length ? [`Humor mais baixo do dia: ${Math.min(...hum)} de 5`] : []) });
    }
    // 7. cofre quitado e reencontros
    const fe = cofre.filter(x => x.feito && noPeriodo(x.quitado_em || x.criada_em));
    const linhas7 = [];
    if (fe.length) {
      const t = k => fe.filter(x => (x.tipo || "promessa") === k).length;
      linhas7.push(`${t("promessa")} ${t("promessa") === 1 ? "promessa cumprida" : "promessas cumpridas"}`, `${t("vale")} ${t("vale") === 1 ? "vale" : "vales"} e ${t("prenda")} ${t("prenda") === 1 ? "prenda quitada" : "prendas quitadas"}`);
    }
    const reenc = (dados.momentos || []).filter(m => noPeriodo(m.criada_em) && /^Cumprido no reencontro/.test(m.frase || "")).map(m => diaBahia(m.criada_em));
    if (reenc.length) linhas7.push(`${new Set(reenc).size} ${new Set(reenc).size === 1 ? "dia juntos" : "dias juntos"} com promessa cumprida`);
    if (linhas7.length) telas.push({ icone: "receipt", titulo: "O que foi cumprido ao vivo", linhas: linhas7 });
    // 8. conquistas
    const cq = (dados.conquistas || []).filter(x => noPeriodo(x.desbloqueada_em)).map(x => defConquista(x.codigo)).filter(Boolean);
    if (cq.length) telas.push({ icone: "trophy", titulo: `${cq.length} ${cq.length === 1 ? "conquista" : "conquistas"}`, linhas: [...new Set(cq.map(x => x.titulo))].slice(0, 6) });
    // 9. fechamento
    const st = situacaoReencontro(e), fim = ["Obrigado por mais um ano de nós dois."];
    if (st.fase === "contando") { const d = Math.max(0, diasAte(st.r)); fim.push(d ? `Próximo reencontro em ${d} ${d === 1 ? "dia" : "dias"}` : "O próximo reencontro é hoje"); }
    telas.push({ icone: "marca", titulo: "Ano que vem tem mais", linhas: fim });
    return telas;
  }
  const fmtDuracao = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h}h${m ? ` ${String(m).padStart(2, "0")}min` : ""}` : `${m}min`; };
  async function abrirNossoAno() {
    if (!estado || !estado.fixa) return;
    const periodo = (document.querySelector('input[name="naPeriodo"]:checked') || {}).value || "ano";
    $("nossoAno").hidden = false;
    $("naTitulo").textContent = "Calculando…"; $("naLinhas").textContent = ""; $("naEmoji").textContent = ""; $("naEmoji").appendChild(icone("sparkles", 32));
    const t = await montarNossoAno(periodo);
    if (!t) return;
    telasAno = t; telaAno = 0;
    desenharTelaAno();
  }
  function desenharTelaAno() {
    const t = telasAno[telaAno];
    if (!t) return;
    $("naEmoji").textContent = ""; $("naEmoji").appendChild(icone(t.icone || "sparkles", 32));
    $("naTitulo").textContent = t.titulo;
    const box = $("naLinhas"); box.textContent = "";
    t.linhas.forEach(l => box.appendChild(el("p", "", l)));
    const barra = $("naBarra"); barra.textContent = "";
    telasAno.forEach((_, i) => barra.appendChild(el("i", i <= telaAno ? "ok" : "")));
    $("naAntes").disabled = telaAno === 0;
    $("naDepois").textContent = telaAno === telasAno.length - 1 ? "Fechar" : "Avançar ›";
  }
  function passarTelaAno(d) {
    if (telaAno + d >= telasAno.length) { $("nossoAno").hidden = true; return; }
    telaAno = Math.max(0, telaAno + d);
    desenharTelaAno();
  }

  // ---------- v9: dias ruins — bateria social baixa ----------
  const bateriaDe = (j, e = estado) => { const v = e && e.bateria && e.bateria[j]; return !!v && Date.parse(v) > Date.now(); };
  const bateriaAlguem = e => !!(e && e.fixa) && (bateriaDe(0, e) || bateriaDe(1, e));
  function ligarBateria(op) {
    const ate = op === "2h" ? new Date(Date.now() + 2 * 3600000).toISOString()
      : op === "amanha" ? new Date(`${somarDias(hojeISO(), 1)}T06:00:00-03:00`).toISOString()
        : new Date(Date.now() + 30 * 86400000).toISOString();
    $("bateriaOpcoes").hidden = true;
    gravar(n => { n.bateria = { ...(n.bateria || {}), [eu]: ate }; n.aviso = novoAviso(`${n.jogadores[eu]} está sem bateria social`); });
  }
  function desligarBateria() {
    gravar(n => { const b = { ...(n.bateria || {}) }; delete b[eu]; n.bateria = b; });
  }
  let timerBateria = null;
  function desenharBateria(e) {
    const fixa = !!e.fixa, minha = fixa && bateriaDe(eu, e), o = 1 - eu, dele = fixa && !!e.jogadores[o] && bateriaDe(o, e);
    document.body.dataset.bateriaEu = minha ? "1" : "";
    document.body.dataset.bateriaOutro = dele ? "1" : "";
    $("bateriaDesligada").hidden = minha;
    $("bateriaLigada").hidden = !minha;
    if (minha) {
      const ate = new Date(e.bateria[eu]), dias = (ate - Date.now()) / 86400000;
      $("bateriaTexto").textContent = dias > 2 ? "Você está sem bateria social até desligar. Tudo calmo por aqui."
        : `Você está sem bateria social até ${hojeISO(ate) === hojeISO() ? "" : "amanhã, "}${ate.toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit" })}. Tudo calmo por aqui.`;
    }
    // sem jogo para os dois enquanto alguém está sem bateria
    if ((minha || dele) && (vista === "jogo" || vista === "vInvestigacao" || vista === "vJogos")) setTimeout(() => mostrarVista("casa"), 0);
    invAplicarVisibilidade();
    jogosAplicarVisibilidade();
    desenharCuidado(e, dele);
    // expira sozinho
    clearTimeout(timerBateria);
    const prox = [0, 1].map(j => (e.bateria && Date.parse(e.bateria[j])) || 0).filter(t => t > Date.now());
    if (prox.length) timerBateria = setTimeout(() => estado && desenharBateria(estado), Math.min(Math.min(...prox) - Date.now() + 500, 2147483000));
  }
  // protocolo de cuidado, montado pelo Manual de quem está sem bateria
  function desenharCuidado(e, ativo) {
    $("casaCuidado").hidden = !ativo;
    if (!ativo) return;
    const o = 1 - eu, nome = nomeDe(o), ul = $("cuidadoItens"); ul.textContent = "";
    $("cuidadoTitulo").textContent = `${nome} está sem bateria social. Protocolo de cuidado:`;
    const item = (t, cls) => ul.appendChild(el("li", cls || "", t));
    const naoFazer = textoManual(o, "naoFazer"), naoPerg = textoManual(o, "naoPerguntar"), acalma = textoManual(o, "acalma");
    const delivery = textoManual(o, "delivery"), musica = textoManual(o, "musicaConforto");
    if (naoFazer) item(`Hoje, não: ${naoFazer}`);
    if (naoPerg) item(`Não pergunte: ${naoPerg}`);
    if (acalma) item(`O que acalma: ${acalma}`);
    if (!naoFazer && !naoPerg && !acalma) sugestoes.filter(s => s.humor_min <= 1 && 1 <= s.humor_max).sort((a, b) => a.ordem - b.ordem).slice(0, 4).forEach(s => item(s.texto));
    item(delivery ? `Ação silenciosa: peça ${delivery} sem avisar` : musica ? `Ação silenciosa: mande "${musica}"` : "Ação silenciosa: mande só um boa noite, sem esperar resposta", "acao");
  }

  // ---------- v9: recados sem resposta ----------
  let recados = [], marcandoLido = new Set();
  const chaveFechados = () => `lp-recados-fechados:${codigo}`;
  const lerFechados = () => { const v = lerLocal(chaveFechados()); return Array.isArray(v) ? v : []; };
  async function carregarRecados(c) {
    const { data, error } = await sb.from("recados").select("*").eq("sala", c).order("criado_em", { ascending: false }).limit(100);
    if (c !== codigo || error || !Array.isArray(data)) return;
    recados = data;
    desenharRecados();
  }
  function linhaRecado(ev, row) {
    if (!row || !row.id) return;
    const i = recados.findIndex(x => x.id === row.id);
    if (ev === "DELETE") { if (i >= 0) recados.splice(i, 1); }
    else if (row.sala === codigo) { if (i >= 0) recados[i] = { ...recados[i], ...row }; else recados.unshift(row); }
    recados.sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
    desenharRecados();
  }
  function abrirRecado() {
    if (!estado || !estado.fixa) return;
    $("recadoNovo").value = "";
    erro("erroRecado", "");
    $("dlgRecado").showModal();
  }
  async function enviarRecado(ev) {
    ev.preventDefault();
    const texto = $("recadoNovo").value.trim().slice(0, 500);
    if (!texto) return erro("erroRecado", "Escreva o recado.");
    $("recadoEnviar").disabled = true;
    const { data, error } = await sb.from("recados").insert({ sala: codigo, de: eu, texto }).select("*").single();
    $("recadoEnviar").disabled = false;
    if (error || !data) return erro("erroRecado", "Não consegui deixar o recado. Confira a internet.");
    linhaRecado("INSERT", data);
    dispararPush("recado", `Recado de ${nomeDe(eu)}`, texto.slice(0, 120));
    $("dlgRecado").close();
  }
  async function marcarLido(r) {
    if (r.lido_em || marcandoLido.has(r.id)) return;
    marcandoLido.add(r.id);
    const lido_em = new Date().toISOString();
    const { error } = await sb.from("recados").update({ lido_em }).eq("id", r.id);
    if (!error) linhaRecado("UPDATE", { ...r, lido_em });
  }
  function fecharRecado() {
    const r = recados.find(x => x.de !== eu && !lerFechados().includes(x.id));
    if (r) salvarLocal(chaveFechados(), [r.id, ...lerFechados()].slice(0, 200));
    desenharRecados();
  }
  function desenharRecados() {
    if (!estado || !estado.fixa) return;
    const o = 1 - eu, fechados = lerFechados();
    // quem recebe: um cartão suave, sem responder; abrir grava lido_em
    const r = recados.find(x => x.de === o && !fechados.includes(x.id));
    $("casaRecado").hidden = !r;
    if (r) {
      $("recadoTitulo").textContent = "";
      $("recadoTitulo").append(avatarEl(o, "mini"), document.createTextNode(` Recado de ${nomeDe(o)}`));
      $("recadoTexto").textContent = r.texto;
      if (!r.lido_em && !document.hidden && vista !== "jogo") marcarLido(r);
    }
    // quem mandou: viu que leu (o último dos últimos 3 dias)
    const meu = recados.find(x => x.de === eu);
    const recente = meu && Date.now() - Date.parse(meu.criado_em) < 3 * 86400000;
    $("casaRecadoLido").hidden = !recente;
    if (recente) $("casaRecadoLido").textContent = meu.lido_em ? `${nomeDe(o)} leu e está só absorvendo o carinho, sem pressão para conversar`
      : `Recado deixado. ${nomeDe(o)} ainda não viu.`;
    const recebidos = recados.filter(x => x.de === o);
    $("cardRecadosSub").textContent = recebidos.length ? `${recebidos.length} ${recebidos.length === 1 ? "recebido" : "recebidos"}` : "Sem resposta, só carinho";
    agendarWidgetNativo();
    if ($("vRecados").hidden) return;
    $("recadosVazio").hidden = !!recebidos.length;
    const ul = $("recadosLista"); ul.textContent = "";
    recebidos.forEach(x => {
      const li = el("li");
      const spAutor = el("span", "autor");
      spAutor.append(avatarEl(o, "mini"), document.createTextNode(` ${nomeDe(o)} · ${dataCurta(x.criado_em)}`));
      li.append(el("span", "t", x.texto), spAutor);
      ul.appendChild(li);
    });
  }
  manualMudouFns.push(desenharRecados);
  addEventListener("visibilitychange", () => { if (!document.hidden) desenharRecados(); });

  // ---------- v2.1: Modo Dias Ruins na Casa do Casal ----------
  const SINAIS_DIA_RUIM = {
    silencio: "Quero só companhia silenciosa",
    distrair: "Me distrai com algo leve",
    desabafar: "Preciso desabafar agora",
    audio: "Me manda um áudio longo"
  };
  let diasRuins = [];
  let diaRuimSinalSel = "silencio";

  async function carregarDiasRuins(c) {
    if (!c) return;
    const { data, error } = await sb.from("dias_ruins")
      .select("*")
      .eq("sala", c)
      .eq("ativo", true)
      .order("atualizado_em", { ascending: false })
      .limit(4);
    if (c !== codigo || error) return;
    diasRuins = Array.isArray(data) ? data : [];
    desenharDiaRuim();
  }

  function linhaDiaRuim(ev, row) {
    if (!row || !row.id) return;
    if (ev === "DELETE" || row.ativo === false) {
      diasRuins = diasRuins.filter(x => x.id !== row.id);
    } else {
      diasRuins = [row, ...diasRuins.filter(x => x.id !== row.id)];
    }
    desenharDiaRuim();
  }

  function desenharDiaRuim() {
    const box = $("casaDiaRuim");
    if (!box) return;
    const ativos = diasRuins.filter(x => x.ativo);
    const meuAtivo = ativos.find(x => x.jogador === eu) || null;
    const outroAtivo = ativos.find(x => x.jogador !== eu) || null;

    if ($("abrirDiaRuimTxt")) {
      $("abrirDiaRuimTxt").textContent = meuAtivo ? "Dia difícil (ativo)" : "Dia difícil";
    }
    if ($("abrirDiaRuim")) {
      $("abrirDiaRuim").classList.toggle("ativo", !!meuAtivo);
    }

    const alvo = outroAtivo || meuAtivo;
    if (!estado || !estado.fixa || !alvo) {
      box.hidden = true;
      box.textContent = "";
      atualizarCartaoAgora();
      return;
    }

    box.hidden = false;
    box.textContent = "";
    const ehOutro = alvo.jogador !== eu;
    const nomeAlvo = nomeDe(alvo.jogador) || "Parceiro";

    const topo = el("div", "dia-ruim-topo");
    topo.append(
      avatarEl(alvo.jogador, "mini"),
      el("span", "dia-ruim-rotulo", ehOutro ? `${nomeAlvo} sinalizou um dia difícil` : "Seu sinal de dia difícil está ativo")
    );
    box.appendChild(topo);

    box.appendChild(el("p", "dia-ruim-sinal", SINAIS_DIA_RUIM[alvo.sinal] || "Precisando de cuidado hoje"));
    if (alvo.nota) {
      box.appendChild(el("p", "dia-ruim-nota", `“${alvo.nota}”`));
    }
    if (alvo.resposta) {
      const quemResp = ehOutro ? "Você respondeu" : `${nomeDe(1 - eu) || "Parceiro"} respondeu`;
      box.appendChild(el("p", "dia-ruim-resp", `${quemResp}: ${alvo.resposta}`));
    }

    const acoes = el("div", "dia-ruim-acoes");
    if (ehOutro) {
      ["Estou aqui com você", "Te ligando agora"].forEach(txt => {
        const b = el("button", alvo.resposta === txt ? "primary" : "secondary", txt);
        b.type = "button";
        b.addEventListener("click", () => responderDiaRuim(alvo, txt));
        acoes.appendChild(b);
      });
    } else {
      const bEnc = el("button", "secondary", "Estou melhor");
      bEnc.type = "button";
      bEnc.addEventListener("click", () => encerrarDiaRuim(alvo));
      acoes.appendChild(bEnc);
    }
    box.appendChild(acoes);
    atualizarCartaoAgora();
  }

  function abrirModalDiaRuim() {
    if (!estado || !estado.fixa || !$("dlgDiaRuim")) return;
    diaRuimSinalSel = "silencio";
    if ($("diaRuimNota")) $("diaRuimNota").value = "";
    erro("erroDiaRuim", "");
    document.querySelectorAll("#diaRuimOpcoes .dia-ruim-op").forEach(b => {
      b.setAttribute("aria-pressed", String(b.dataset.sinal === diaRuimSinalSel));
    });
    $("dlgDiaRuim").showModal();
  }

  async function ativarDiaRuim(ev) {
    ev.preventDefault();
    if (!codigo || !estado || !estado.fixa) return;
    const nota = ($("diaRuimNota") ? $("diaRuimNota").value : "").trim().slice(0, 140) || null;
    if ($("enviarDiaRuim")) $("enviarDiaRuim").disabled = true;
    await sb.from("dias_ruins").update({ ativo: false, atualizado_em: new Date().toISOString() }).eq("sala", codigo).eq("jogador", eu).eq("ativo", true);
    const { data, error } = await sb.from("dias_ruins")
      .insert({ sala: codigo, jogador: eu, sinal: diaRuimSinalSel, nota, ativo: true })
      .select("*")
      .single();
    if ($("enviarDiaRuim")) $("enviarDiaRuim").disabled = false;
    if (error || !data) return erro("erroDiaRuim", "Não consegui avisar agora. Confira a internet.");
    if (window.LPSensorial) window.LPSensorial.vibrar("toque");
    linhaDiaRuim("INSERT", data);
    dispararPush("carinho", `${nomeDe(eu)} sinalizou um dia difícil`, SINAIS_DIA_RUIM[diaRuimSinalSel] + (nota ? ` · ${nota}` : ""));
    if ($("dlgDiaRuim") && $("dlgDiaRuim").open) $("dlgDiaRuim").close();
  }

  async function responderDiaRuim(row, texto) {
    if (!row || !row.id) return;
    const atualizado_em = new Date().toISOString();
    const { data, error } = await sb.from("dias_ruins")
      .update({ resposta: texto, atualizado_em })
      .eq("id", row.id)
      .select("*")
      .single();
    if (error) return erro("erroJogo", "Não consegui enviar a resposta.");
    if (window.LPSensorial) window.LPSensorial.vibrar("sucesso");
    linhaDiaRuim("UPDATE", data || { ...row, resposta: texto, atualizado_em });
    dispararPush("carinho", `${nomeDe(eu)} respondeu ao seu sinal`, texto);
  }

  async function encerrarDiaRuim(row) {
    if (!row || !row.id) return;
    const atualizado_em = new Date().toISOString();
    const { error } = await sb.from("dias_ruins")
      .update({ ativo: false, atualizado_em })
      .eq("id", row.id);
    if (error) return erro("erroJogo", "Não consegui atualizar agora.");
    linhaDiaRuim("UPDATE", { ...row, ativo: false, atualizado_em });
  }

  manualMudouFns.push(desenharDiaRuim);
  if ($("abrirDiaRuim")) $("abrirDiaRuim").addEventListener("click", abrirModalDiaRuim);
  if ($("fecharDiaRuim")) $("fecharDiaRuim").addEventListener("click", () => $("dlgDiaRuim").close());
  if ($("cancelarDiaRuim")) $("cancelarDiaRuim").addEventListener("click", () => $("dlgDiaRuim").close());
  if ($("formDiaRuim")) $("formDiaRuim").addEventListener("submit", ativarDiaRuim);
  document.querySelectorAll("#diaRuimOpcoes .dia-ruim-op").forEach(b => {
    b.addEventListener("click", () => {
      diaRuimSinalSel = b.dataset.sinal || "silencio";
      document.querySelectorAll("#diaRuimOpcoes .dia-ruim-op").forEach(x => {
        x.setAttribute("aria-pressed", String(x === b));
      });
      if (window.LPSensorial) window.LPSensorial.vibrar("toque");
    });
  });

  // ---------- v9: companhia silenciosa (pelo broadcast da sala; não grava nada além do tempo) ----------
  let emCompanhia = false, compOutro = { ativo: false, visto: 0, saiu: false }, compJuntoDesde = null, compUltimoToque = 0;
  let compBatida = null, compWake = null, compVigia = null;
  const compOutroAqui = () => compOutro.ativo && Date.now() - compOutro.visto < 45000 && presentes.has(1 - eu);
  function avisarCompanhia(ativo) {
    try { canal && canal.send({ type: "broadcast", event: "mao", payload: { evento: "companhia", jogador: eu, ativo } }); } catch (err) { }
  }
  async function entrarCompanhia() {
    if (!estado || !estado.fixa) return;
    emCompanhia = true;
    document.body.dataset.companhia = "1";   // o tempo aqui não conta como chamada
    conferirPresencaChamada();
    $("companhia").hidden = false;
    $("compInicial").textContent = (nomeDe(1 - eu) || "?").trim().charAt(0).toUpperCase();
    avisarCompanhia(true);
    clearInterval(compBatida); compBatida = setInterval(() => avisarCompanhia(true), 15000);
    clearInterval(compVigia); compVigia = setInterval(desenharCompanhia, 5000);
    // música calma (romântico ou leve); o Spotify embutido não sincroniza entre aparelhos
    const pool = musicas.filter(m => m.nivel === "romantico" || m.nivel === "leve");
    const m = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    $("compMusica").hidden = !m;
    $("compPlayer").textContent = "";
    if (m) { $("compMusicaTxt").textContent = `Sugestão: ${m.titulo}${m.artista ? " · " + m.artista : ""}`; $("compTocar").dataset.url = m.url; }
    try { if (navigator.wakeLock) compWake = await navigator.wakeLock.request("screen"); } catch (err) { compWake = null; }
    desenharCompanhia();
  }
  function sairCompanhia() {
    if (!emCompanhia) return;
    if (compJuntoDesde) somarCompanhia(true);
    emCompanhia = false;
    document.body.dataset.companhia = "";
    conferirPresencaChamada();
    $("companhia").hidden = true;
    $("compPlayer").textContent = "";
    avisarCompanhia(false);
    clearInterval(compBatida); clearInterval(compVigia); compBatida = compVigia = null;
    try { compWake && compWake.release(); } catch (err) { }
    compWake = null;
  }
  // tempo com os dois na tela: grava quem saiu primeiro (para não somar duas vezes)
  function somarCompanhia(grava) {
    const seg = Math.max(0, Math.round((Date.now() - compJuntoDesde) / 1000));
    compJuntoDesde = null;
    if (grava && seg > 0) gravarFresco(n => { n.companhiaTotal = (Number(n.companhiaTotal) || 0) + seg; });
  }
  function receberCompanhia(p) {
    if (p.evento === "toqueComp") {
      if (!emCompanhia) return;
      const l = $("compLuz"); l.classList.remove("brilho"); void l.offsetWidth; l.classList.add("brilho");
      setTimeout(() => l.classList.remove("brilho"), 2000);
      vibrar(40);
      return;
    }
    const antes = compOutro.ativo;
    compOutro = { ativo: !!p.ativo, visto: Date.now(), saiu: antes && !p.ativo };
    if (p.ativo && !antes && emCompanhia) avisarCompanhia(true);   // responde para o outro saber que já estou aqui
    if (!p.ativo && compJuntoDesde) somarCompanhia(false);
    desenharCompanhia();
  }
  function tocarLuz() {
    if (!emCompanhia || !compOutroAqui() || Date.now() - compUltimoToque < 30000) return;
    compUltimoToque = Date.now();
    try { canal && canal.send({ type: "broadcast", event: "mao", payload: { evento: "toqueComp", jogador: eu } }); } catch (err) { }
    $("compDica").textContent = "Toque enviado";
    setTimeout(() => { if (emCompanhia) desenharCompanhia(); }, 2000);
  }
  function desenharCompanhia() {
    if (!emCompanhia) return;
    const nome = nomeDe(1 - eu), junto = compOutroAqui();
    if (junto && !compJuntoDesde) compJuntoDesde = Date.now();
    if (!junto && compJuntoDesde) somarCompanhia(false);
    $("compLuz").classList.toggle("junto", junto);
    $("compStatus").textContent = junto ? `${nome} está aqui com você` : compOutro.saiu ? `${nome} saiu, mas volta logo` : `Esperando ${nome} abrir a companhia…`;
    const falta = Math.ceil((30000 - (Date.now() - compUltimoToque)) / 1000);
    $("compDica").textContent = junto ? (falta > 0 && compUltimoToque ? `Dá para tocar de novo em ${falta} s` : "Toque na luz para fazer brilhar do outro lado") : "";
  }
  presencaMudou.push(() => { if (emCompanhia) desenharCompanhia(); });
  function tocarCompanhia() {
    const url = $("compTocar").dataset.url, id = url && idFaixa(url);
    if (!id) return;
    const f = document.createElement("iframe");
    f.src = "https://open.spotify.com/embed/track/" + encodeURIComponent(id);
    f.width = "100%"; f.height = "80"; f.loading = "lazy"; f.title = "Player do Spotify";
    f.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    $("compPlayer").textContent = ""; $("compPlayer").appendChild(f);
  }
  function desenharHistCompanhia() {
    const t = Number(estado && estado.companhiaTotal) || 0;
    $("histCompanhia").hidden = !t;
    if (t) { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60); $("histCompanhia").textContent = `Horas de companhia (sem contar como chamada): ${h ? `${h} h ` : ""}${m} min`; }
  }

  // ---------- v9: carta secreta (segure para ler; virou o celular, escondeu) ----------
  let segurandoCarta = false, celularVirado = false;
  function alternarSecreta() {
    if (!estado || estado.vez !== eu || estado.carta) return;
    gravar(n => { n.secretaProx = n.secretaProx === eu ? null : eu; });
  }
  function marcarSecreta(n, carta) {
    if (n.secretaProx === n.vez && carta && (carta.tipo === "verdade" || carta.tipo === "desafio")) carta.secreta = true;
    n.secretaProx = null;
  }
  function desenharSecreta(e) {
    const c = e.carta, sec = !!(c && c.secreta);
    // atributos (o desenho da carta troca a classe do #card)
    $("card").dataset.secreta = sec ? (segurandoCarta && !celularVirado ? "vendo" : "1") : "";
    $("secretaDica").hidden = !sec;
    const pode = !c && e.vez === eu && e.vencedor === null && !!e.jogadores[1] && !e.enredo;
    $("secretaBtn").hidden = !pode;
    $("secretaBtn").setAttribute("aria-pressed", String(e.secretaProx === eu));
    $("secretaBtn").innerHTML = e.secretaProx === eu ? iconeHtml("lock", 16) + " <span>Carta secreta: ligada</span>" : iconeHtml("lock", 16) + " <span>Carta secreta</span>";
  }
  function segurarCarta(v) {
    segurandoCarta = v;
    if (estado) desenharSecreta(estado);
  }
  addEventListener("deviceorientation", ev => {
    const virado = typeof ev.beta === "number" && Math.abs(ev.beta) > 150;   // tela para baixo
    if (virado === celularVirado) return;
    celularVirado = virado;
    if (virado) segurandoCarta = false;
    if (estado) desenharSecreta(estado);
  });

  // ---------- v9: desafio do silêncio (o microfone como juiz; só no Juntos) ----------
  // Só mede o volume (RMS) neste aparelho: nada é gravado nem enviado. O resultado vai pelo estado.
  const SENS_SIL = { facil: [4, 0.05], normal: [3, 0.03], dificil: [2, 0.015] };
  const micDisponivel = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  let mic = null, falhouVisto = null, passouVisto = null;
  function pararMic() {
    if (!mic) return;
    clearInterval(mic.timer);
    try { mic.stream.getTracks().forEach(t => t.stop()); } catch (err) { }
    try { mic.ctx.close(); } catch (err) { }
    mic = null;
  }
  function volumeAgora() {
    const buf = mic.buf;
    mic.analyser.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return Math.sqrt(s / buf.length);
  }
  const silencioPode = e => !!(e && e.carta && juntos(e) && config.silencio.ativo && micDisponivel()
    && (e.carta.tipo === "desafio" || e.carta.tipo === "prenda") && (e.carta.nivel === "picante" || e.carta.nivel === "pesado"));
  function ligarSilencio() {
    const e = estado;
    if (!silencioPode(e) || e.silencio) return;
    const chave = e.carta.chave;
    gravarFresco(n => { if (n.carta && n.carta.chave === chave && !n.silencio) n.silencio = { chave, ouvinte: euReal, fase: "preparando" }; });
  }
  async function comecarSilencio() {
    const e = estado, s = e && e.silencio;
    if (!s || s.ouvinte !== euReal || s.fase !== "preparando") return;
    const sens = (document.querySelector('input[name="silSens"]:checked') || {}).value || "normal";
    pararMic();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      mic = { stream, ctx, analyser, buf: new Float32Array(analyser.fftSize), timer: null, amostras: [], limite: null, acima: 0, chave: s.chave };
    } catch (err) {
      erro("erroJogo", "Sem acesso ao microfone. O silêncio fica para outra vez.");
      gravarFresco(n => { n.silencio = null; });
      return;
    }
    gravarFresco(n => { if (n.silencio && n.silencio.chave === s.chave) Object.assign(n.silencio, { fase: "calibrando", sens }); });
    const inicio = Date.now();
    mic.timer = setInterval(() => {
      if (!mic) return;
      const v = volumeAgora();
      mostrarMedidor(v);
      const st = estado && estado.silencio;
      if (!st || st.chave !== mic.chave || !estado.carta || estado.carta.chave !== mic.chave) return pararMic();
      if (mic.limite === null) {
        mic.amostras.push(v);
        if (Date.now() - inicio < 3000) return;
        // limite = barulho do ambiente × fator + margem (pela sensibilidade)
        const base = mic.amostras.reduce((a, b) => a + b, 0) / mic.amostras.length, [f, m] = SENS_SIL[sens];
        mic.limite = base * f + m;
        const seg = tempoDaCarta(estado.carta.texto) || 60;
        gravarFresco(n => { if (n.silencio && n.silencio.chave === mic.chave) Object.assign(n.silencio, { fase: "valendo", ate: Date.now() + seg * 1000, seg }); });
        return;
      }
      if (st.fase !== "valendo") return;
      mic.acima = v > mic.limite ? mic.acima + 1 : 0;
      if (mic.acima >= 2) {   // passou do limite por uns 200 ms: falhou
        const ch = mic.chave; pararMic();
        gravarFresco(n => { if (n.silencio && n.silencio.chave === ch && n.silencio.fase === "valendo") n.silencio.fase = "falhou"; });
      } else if (st.ate && Date.now() >= st.ate) {
        const ch = mic.chave; pararMic();
        gravarFresco(n => {
          if (!n.silencio || n.silencio.chave !== ch || n.silencio.fase !== "valendo") return;
          n.silencio.fase = "passou";
          n.placar[n.vez].pontos += 2;
          n.pontos = n.placar.map(p => p.pontos);
          n.aviso = novoAviso(`${n.jogadores[n.vez]} aguentou em silêncio! +2`);
          conferirMeta(n);
        });
      }
    }, 100);
  }
  function mostrarMedidor(v) {
    const pct = x => Math.min(100, Math.round(Math.sqrt(Math.min(1, x / 0.3)) * 100));
    $("silencioMedidor").hidden = false;
    $("silencioNivel").style.width = pct(v) + "%";
    $("silencioLimite").hidden = !mic || mic.limite === null;
    if (mic && mic.limite !== null) $("silencioLimite").style.left = pct(mic.limite) + "%";
  }
  function cancelarSilencio() {
    pararMic();
    gravarFresco(n => { n.silencio = null; });
  }
  // falhou: o outro escolhe uma prenda imediata, entre três
  let prendasSilencio = null;
  function opcoesPrendaSilencio(e) {
    const ch = e.silencio.chave;
    if (prendasSilencio && prendasSilencio.chave === ch) return prendasSilencio.l;
    const usados = [...(e.usados || [])], l = [];
    const nivel = nivelDaPrenda(e, "pulo", e.carta);
    for (let i = 0; i < 3; i++) { const p = sortearPrenda(nivel, usados, e); if (!p || l.some(x => x.chave === p.chave)) continue; l.push(p); usados.push(p.chave); }
    prendasSilencio = { chave: ch, l };
    return l;
  }
  function escolherPrendaSilencio(p) {
    const ch = estado && estado.silencio && estado.silencio.chave;
    gravar(n => {
      if (!n.silencio || n.silencio.chave !== ch || n.silencio.fase !== "falhou" || !n.carta) return;
      const c = n.carta, carta = structuredClone(p);
      registrarUso(n, carta);
      carta.motivo = "pulo"; carta.origem = c.tipo === "prenda" ? "desafio" : c.tipo;
      n.carta = carta;
      n.silencio = null;
      n.aviso = novoAviso(`Falhou! ${n.jogadores[1 - n.vez]} escolheu a prenda`);
    });
  }
  function desenharSilencio(e) {
    const s = e.silencio, c = e.carta;
    $("silencioBtn").hidden = !silencioPode(e) || !!s || !e.jogadores[1];
    $("silencioBox").hidden = !s;
    if (!s) { if (mic) pararMic(); return; }
    const ouvinte = s.ouvinte === euReal, quem = e.jogadores[e.vez];
    $("silencioPreparo").hidden = !(ouvinte && s.fase === "preparando");
    $("silencioCancelar").hidden = !(s.fase === "preparando" || s.fase === "calibrando" || s.fase === "valendo" || (s.fase === "falhou" && !opcoesPrendaSilencio(e).length));
    if (!ouvinte || !mic) $("silencioMedidor").hidden = true;
    $("silencioTempo").hidden = s.fase !== "valendo";
    $("silencioStatus").textContent = s.fase === "preparando" ? (ouvinte ? "" : `O celular de ${e.jogadores[s.ouvinte] || "vocês"} vai ouvir.`)
      : s.fase === "calibrando" ? "Calibrando: 3 segundos em silêncio…"
        : s.fase === "valendo" ? `${quem} não pode fazer nenhum som.`
          : s.fase === "falhou" ? "Falhou!" : `${quem} aguentou em silêncio! +2`;
    $("silencioBox").classList.toggle("falhou", s.fase === "falhou");
    // falhou: tela vermelha piscando e vibração, uma vez em cada aparelho
    if (s.fase === "falhou" && falhouVisto !== s.chave) {
      falhouVisto = s.chave;
      document.body.classList.add("flash-falhou");
      setTimeout(() => document.body.classList.remove("flash-falhou"), 900);
      vibrar([300, 100, 300]);
    }
    const box = $("silencioPrendas"); box.textContent = "";
    const ops = s.fase === "falhou" ? opcoesPrendaSilencio(e) : [];
    const escolhe = s.fase === "falhou" && (eu === 1 - e.vez || umCelularAqui(e));
    box.hidden = s.fase !== "falhou";
    if (s.fase === "falhou") {
      if (escolhe) {
        box.appendChild(el("p", "config-dica", "Escolha a prenda imediata:"));
        if (!ops.length) box.appendChild(el("p", "config-dica", "Nenhuma prenda disponível nos níveis da sala."));
        ops.forEach(p => { const b = el("button", "secondary", p.texto); b.type = "button"; b.addEventListener("click", () => escolherPrendaSilencio(p)); box.appendChild(b); });
      } else box.appendChild(el("p", "config-dica", `${e.jogadores[1 - e.vez]} vai escolher a prenda.`));
    }
    clearInterval(desenharSilencio.t);
    if (s.fase === "valendo" && s.ate) {
      const tick = () => { const r = Math.max(0, Math.ceil((s.ate - Date.now()) / 1000)); $("silencioTempo").textContent = relogio(r); };
      tick(); desenharSilencio.t = setInterval(tick, 250);
    }
  }

  // ---------- v9: cláusulas para amanhã (efeito borboleta) ----------
  let clausulasCat = [], clausulasSala = [];
  async function carregarClausulas(c) {
    const [cat, sala] = await Promise.all([
      sb.from("clausulas").select("*").eq("ativa", true),
      sb.from("clausulas_sala").select("*").eq("sala", c).order("vale_para", { ascending: false }).limit(60)
    ]);
    if (c !== codigo) return;
    if (!cat.error && Array.isArray(cat.data)) clausulasCat = cat.data.filter(x => x && LEVEL_NAMES[x.nivel] && typeof x.texto === "string");
    if (!sala.error && Array.isArray(sala.data)) clausulasSala = sala.data;
    desenharClausulas();
    setTimeout(vencerClausulas, 0);
  }
  function linhaClausula(ev, row) {
    if (!row || !row.id) return;
    const i = clausulasSala.findIndex(x => x.id === row.id);
    if (ev === "DELETE") { if (i >= 0) clausulasSala.splice(i, 1); }
    else if (row.sala === codigo) {
      if (i < 0 && ev === "INSERT") mostrarAviso(novoAviso(`Cláusula para amanhã (${nomeDe(row.para)}): ${row.texto}`), false);
      if (i >= 0) clausulasSala[i] = { ...clausulasSala[i], ...row }; else clausulasSala.unshift(row);
    }
    desenharClausulas();
  }
  // quem perdeu recebe uma cláusula do nível mais alto ligado ou um abaixo (uma por pessoa por dia)
  async function sortearClausula(para) {
    if (!config.clausulas.ativo || !codigo || (para !== 0 && para !== 1)) return;
    const amanha = somarDias(hojeISO(), 1);
    if (clausulasSala.some(x => x.para === para && x.vale_para === amanha)) return;
    const ligados = ORDEM_CFG.filter(nv => config.niveis[nv]), topo = ligados[ligados.length - 1];
    const niveis = [topo, ligados[ligados.length - 2]].filter(Boolean);
    const pool = clausulasCat.filter(x => niveis.includes(x.nivel));
    if (!pool.length) return;
    const x = pool[Math.floor(Math.random() * pool.length)];
    const { data, error } = await sb.from("clausulas_sala").insert({ sala: codigo, para, texto: x.texto, nivel: x.nivel, vale_para: amanha }).select("*").single();
    if (!error && data) linhaClausula("INSERT", data);
  }
  // o aparelho de quem ganhou sorteia (num celular só, o próprio)
  function talvezClausula(e, perdeu) {
    const ganhou = 1 - perdeu;
    if (eu === ganhou || umCelularAqui(e)) setTimeout(() => sortearClausula(perdeu), 0);
  }
  const podeVetar = j => { const v = estado && estado.vetos && estado.vetos[j]; return !v || -diasAte(v) >= 7; };
  async function cumpriuClausula(x) {
    const { error } = await sb.from("clausulas_sala").update({ cumprida_em: new Date().toISOString() }).eq("id", x.id);
    if (error) return erro("erroClausula", "Não consegui marcar. Confira a internet.");
    linhaClausula("UPDATE", { ...x, cumprida_em: new Date().toISOString() });
  }
  async function vetarClausula(x) {
    if (!podeVetar(x.para)) return;
    const outras = clausulasCat.filter(c => c.nivel === x.nivel && c.texto !== x.texto);
    if (!outras.length) return erro("erroClausula", "Não há outra cláusula desse nível para trocar.");
    if (!await perguntar("Usar o veto da semana e trocar esta cláusula?")) return;
    const nova = outras[Math.floor(Math.random() * outras.length)];
    const { error } = await sb.from("clausulas_sala").update({ texto: nova.texto }).eq("id", x.id);
    if (error) return erro("erroClausula", "Não consegui trocar. Confira a internet.");
    linhaClausula("UPDATE", { ...x, texto: nova.texto });
    gravar(n => { n.vetos = { ...(n.vetos || {}), [x.para]: hojeISO() }; n.aviso = novoAviso(`${n.jogadores[x.para]} usou o veto da semana`); });
  }
  // não cumpriu até o fim do dia: vira prenda na fatura (o aparelho de quem cobra grava)
  let vencendoClausulas = false;
  async function vencerClausulas() {
    if (!estado || vencendoClausulas) return;
    const hoje = hojeISO(), feitas = estado.clausulasPrenda || [];
    const l = clausulasSala.filter(x => x.vale_para < hoje && !x.cumprida_em && !feitas.includes(x.id) && (eu === 1 - x.para || umCelularAqui(estado)) && -diasAte(x.vale_para) <= 30);
    if (!l.length) return;
    vencendoClausulas = true;
    gravarFresco(n => { n.clausulasPrenda = [...(n.clausulasPrenda || []), ...l.map(x => x.id)].slice(-60); });
    for (const x of l) {
      const { data, error } = await sb.from("cofre").insert({ sala: codigo, carta: x.texto.slice(0, 280), nota: `Cláusula não cumprida em ${dataBR(x.vale_para)}`, autor: nomeDe(x.para).slice(0, 20), tipo: "prenda", credor: 1 - x.para }).select("*").single();
      if (!error && data) juntarCofre(data);
    }
    vencendoClausulas = false;
  }
  function desenharClausulas() {
    if (!estado) return;
    const hoje = hojeISO(), l = clausulasSala.filter(x => x.vale_para === hoje);
    $("casaClausulas").hidden = !estado.fixa || !l.length;
    const ul = $("clausulasLista"); ul.textContent = "";
    l.forEach(x => {
      const li = el("li", x.cumprida_em ? "feito" : "");
      li.append(el("p", "cumprir-titulo", `Cláusula de hoje para ${nomeDe(x.para)}`), el("p", "clausula-texto", x.texto));
      if (x.cumprida_em) li.appendChild(el("p", "extras-sub", "Cumpriu"));
      else {
        const ac = el("div", "row");
        if (eu === 1 - x.para || umCelularAqui(estado)) { const b = el("button", "done", "Cumpriu"); b.type = "button"; b.addEventListener("click", () => cumpriuClausula(x)); ac.appendChild(b); }
        if ((eu === x.para || umCelularAqui(estado)) && podeVetar(x.para)) { const v = el("button", "linkbtn", "Vetar (1 por semana)"); v.type = "button"; v.addEventListener("click", () => vetarClausula(x)); ac.appendChild(v); }
        if (eu === x.para && !umCelularAqui(estado)) ac.appendChild(el("span", "extras-sub", `Quem marca é ${nomeDe(1 - x.para)}.`));
        li.appendChild(ac);
      }
      ul.appendChild(li);
    });
  }

  // ---------- v8: morte súbita ----------
  // depois de uma jogada: empatados e os dois a 3 pontos ou menos da meta
  function talvezMorteSubita(n) {
    if (!n.morteSubita || n.emMorteSubita || n.vencedor != null || n.carta || !n.jogadores[1]) return;
    const [a, b] = n.placar.map(p => p.pontos);
    if (a !== b || n.meta - a > 3) return;
    n.emMorteSubita = true;
    n.ms = { res: [null, null] };
    n.aviso = novoAviso("Morte súbita! Próxima carta decide");
  }
  // um degrau acima do nível mais alto dos chips, sem passar do máximo da sala
  function nivelMorteSubita(n) {
    const topo = Math.max(...niveisDaPartida(n.niveis).map(ordCfg));
    return limitarNivel("nivel", ORDEM_CFG[Math.min(topo + 1, ORDEM_CFG.length - 1)]) || maisLeve();
  }
  // cada um joga uma carta: quem cumpriu com mais pontos vence; empate, mais uma para cada um
  function decidirMorteSubita(n) {
    const r = n.ms.res;
    if (r[0] === null || r[1] === null) return;
    if (r[0] === r[1]) {
      n.ms.res = [null, null];
      n.aviso = novoAviso("Empate de novo! Mais uma carta para cada um");
      return;
    }
    const w = r[0] > r[1] ? 0 : 1;
    n.aviso = novoAviso(`${n.jogadores[w]} venceu a morte súbita!`);
    declararVencedor(n, w);
  }
  async function desistirMorteSubita() {
    if (!estado || !estado.emMorteSubita || estado.vez !== eu || !estado.carta) return;
    if (!await perguntar("Desistir? Na morte súbita, desistir dá a vitória ao outro.")) return;
    gravar(n => {
      if (!n.emMorteSubita || n.vez !== eu) return;
      n.aviso = novoAviso(`${n.jogadores[eu]} desistiu. ${n.jogadores[1 - eu]} venceu!`);
      n.carta = null;
      declararVencedor(n, 1 - eu);
    });
  }
  let emMSAntes = false;
  function desenharMorteSubita(e, inicial) {
    const f = $("faixaMS");
    f.hidden = !e.emMorteSubita;
    if (e.emMorteSubita && !emMSAntes && !inicial) vibrar([200, 100, 200, 100, 400]);
    emMSAntes = e.emMorteSubita;
    if (!e.emMorteSubita) return;
    const r = e.ms.res;
    $("msSub").textContent = [0, 1].map(i => `${e.jogadores[i]}: ${r[i] === null ? "falta jogar" : `cumpriu (+${r[i]})`}`).join(" · ")
      + ` · cartas de nível ${LEVEL_NAMES[nivelMorteSubita(e)]}, valendo o dobro`;
  }
  function mudarMorteSubita() {
    const v = $("morteSubita").checked;
    if (!estado || !placarZerado(estado) || (config.chipsQuemMuda === "dono" && !souDono)) return;
    gravar(n => { if (placarZerado(n)) n.morteSubita = v; });
  }

  // ---------- missão secreta da partida ----------
  // Duas missões diferentes, dos níveis ativos (se faltar, de qualquer nível). Cada um vê só a sua.
  function sortearSecretas(n) {
    if (!permitido("missaoSecreta") || n.umCelular) return [];
    const nv = niveisDaPartida(n.niveis).map(x => (x === "romantico" ? "leve" : x));
    const podem = cartas.filter(c => c.tipo === "missao_secreta" && permitido("missaoSecreta", c.nivel) && cartaPermitida(c) && noModo(c));
    let pool = podem.filter(c => nv.includes(c.nivel));
    if (pool.length < 2) pool = podem;
    if (pool.length < 2) return [];
    const i = Math.floor(Math.random() * pool.length);
    let j = Math.floor(Math.random() * (pool.length - 1));
    if (j >= i) j++;
    return [pool[i], pool[j]].map(c => ({ id: c.id, texto: c.texto, nivel: c.nivel, status: "ativa" }));
  }

  function pedirMissao() {
    const s = estado && estado.secretas[eu];
    if (!s || s.status !== "ativa" || estado.vencedor !== null) return;
    gravarFresco(n => { const m = n.secretas[eu]; if (m && m.status === "ativa" && n.vencedor == null) m.status = "pedida"; });
  }

  function julgarMissao(confirma) {
    const dono = 1 - eu;
    const s = estado && estado.secretas[dono];
    if (!s || s.status !== "pedida") return;
    gravarFresco(n => {
      const m = n.secretas[dono];
      if (!m || m.status !== "pedida") return;
      if (!confirma) {
        m.status = "ativa";
        n.aviso = novoAviso(`${n.jogadores[eu]} disse que a missão de ${n.jogadores[dono]} ainda não foi cumprida.`);
        return;
      }
      m.status = "cumprida";
      const pts = PONTOS_MISSAO[m.nivel] || 2;
      n.placar[dono].pontos += pts;
      if (m.nivel === "pesado") n.placar[dono].secretasPesadas = (n.placar[dono].secretasPesadas || 0) + 1;
      n.pontos = n.placar.map(x => x.pontos);
      n.aviso = novoAviso(`${n.jogadores[dono]} cumpriu a missão secreta: ${m.texto} (+${pts})`);
      conferirMeta(n);
    });
  }

  function desenharSecretas(e) {
    const box = $("secretasBox");
    const ms = e.secretas;
    box.hidden = !e.jogadores[1] || ms.length < 2 || !permitido("missaoSecreta") || e.umCelular;
    const lista = $("missoesReveladas");
    lista.textContent = "";
    if (box.hidden) return;
    const minha = ms[eu], dele = ms[1 - eu], outro = e.jogadores[1 - eu];
    const acabou = e.vencedor !== null;
    $("minhaMissaoBtn").setAttribute("aria-expanded", String(missaoAberta));
    $("minhaMissao").hidden = !missaoAberta;
    $("mmTexto").textContent = minha.texto;
    $("mmInfo").textContent = `Nível ${LEVEL_NAMES[minha.nivel] || minha.nivel} · vale ${PONTOS_MISSAO[minha.nivel] || 2} pontos · `
      + (minha.status === "cumprida" ? "cumprida" : minha.status === "pedida" ? `esperando ${outro} confirmar` : "ninguém mais vê");
    $("mmCumpri").hidden = minha.status !== "ativa" || acabou;
    $("missaoOutro").textContent = dele.status === "cumprida" ? `${outro} cumpriu a missão: ${dele.texto}` : `${outro} tem uma missão secreta`;
    const pedindo = dele.status === "pedida" && !acabou;
    $("confirmarMissao").hidden = !pedindo;
    if (pedindo) $("cmTexto").textContent = `${outro} diz que cumpriu a missão secreta: “${dele.texto}”`;
    // no fim da partida, as missões não cumpridas são reveladas
    if (acabou) ms.forEach((m, i) => {
      if (m.status === "cumprida") return;
      const li = document.createElement("li");
      li.textContent = `A missão de ${e.jogadores[i]} era: ${m.texto}`;
      lista.appendChild(li);
    });
  }

  // "Concluir evento": saída genérica para tipos de evento sem tratamento próprio
  function concluirEvento() {
    if (!estado || !estado.carta || !estado.carta.evento || estado.vez !== eu) return;
    gravar(n => { if (n.carta && n.carta.evento) { n.carta = null; n.vez = 1 - n.vez; } });
  }

  function mudarEventos() {
    const v = $("eventos").value;
    if (!estado || !(v in CHANCE_EVENTO) || !placarZerado(estado)) return;
    gravar(n => { if (placarZerado(n)) n.eventos = v; });
  }

  // Cumpri: soma pontos/contadores; prenda vale 0. Bater a meta encerra a partida com prenda final.
  function cumprir() {
    if (!estado || estado.vez !== eu || !estado.carta || estado.carta.evento || estado.avaliacao) return;
    gravar(n => {
      const c = n.carta, p = n.placar[n.vez];
      // desafio com "Nota do adversário": a carta fica na tela esperando as estrelas
      if (c.tipo === "desafio" && n.notaAdversario && n.jogadores[1]) {
        n.avaliacao = { chave: c.chave, cartaId: c.id || c.chave, de: n.vez };
        return;
      }
      n.carta = null;
      if (c.tipo === "prenda") {
        p.prendas++;
        if (ehPulo(c)) {
          // devolve pulos ao contador do tipo pulado, sem passar de pulosMax
          const campo = origemDe(c) === "desafio" ? "livresD" : "livresV";
          const antes = p[campo];
          p[campo] = Math.min(n.pulosMax, antes + (DEVOLVE[c.nivelOriginal || c.nivel] || 0));
          const volta = p[campo] - antes;
          if (volta > 0) n.aviso = novoAviso(`${n.jogadores[n.vez]} recuperou ${volta} ${volta === 1 ? "pulo" : "pulos"} de ${origemDe(c)}.`);
        }
        if (c.motivo !== "final") passarVez(n, c);     // depois da prenda final a partida já acabou
      } else {
        pontuar(n, c, 0);
      }
      n.pontos = n.placar.map(x => x.pontos);
    });
  }

  // soma pontos da tabela (+ estrelas), conta o tipo e só então confere a meta
  function pontuar(n, c, estrelas) {
    const p = n.placar[n.vez];
    const base = ((PONTOS[c.tipo] || {})[c.nivel] || 0) * (n.emMorteSubita ? 2 : 1) + (c.vendada ? 1 : 0);   // morte súbita: dobro; vendado: +1
    p.pontos += base + estrelas;
    if (n.emMorteSubita) n.ms.res[n.vez] = base + estrelas;
    p.estrelas += estrelas;
    if (c.tipo === "verdade") p.verdades++; else p.desafios++;
    const pn = p.porNivel && p.porNivel[c.nivel];
    if (pn) pn[c.tipo === "verdade" ? "v" : "d"]++;
    passarVez(n, c);
    if (n.emMorteSubita) return decidirMorteSubita(n);
    conferirMeta(n);
  }

  // Nota do adversário: cada estrela vale +1 ponto
  function avaliar(estrelas) {
    if (!estado || !estado.avaliacao || estado.vez === eu || ![1, 2, 3].includes(estrelas)) return;
    gravar(n => {
      if (!n.avaliacao || !n.carta) return;
      const c = n.carta, quem = n.vez;
      n.carta = null;
      n.avaliacao = null;
      n.aviso = novoAviso(`${n.jogadores[quem]} ganhou ${estrelas} ${estrelas === 1 ? "estrela" : "estrelas"} de ${n.jogadores[1 - quem]}`);
      pontuar(n, c, estrelas);
      n.pontos = n.placar.map(x => x.pontos);
    });
  }

  function mudarPrendasFofas() {
    const v = $("prendasFofas").checked;
    if (!estado || !placarZerado(estado)) return;
    gravar(n => { if (placarZerado(n)) n.prendasFofas = v; });
  }

  function mudarNota() {
    const v = $("notaAdv").checked;
    if (!estado || !placarZerado(estado)) return;
    gravar(n => { if (placarZerado(n)) n.notaAdversario = v; });
  }

  // Pular: com pulos livres do tipo, gasta um, descarta e passa a vez;
  // com o contador em 0, a carta vira prenda para a mesma pessoa, na mesma vez.
  function pular() {
    if (!estado || estado.vez !== eu || !estado.carta || estado.carta.tipo === "prenda" || estado.carta.evento || estado.avaliacao || estado.emMorteSubita) return;
    gravar(n => {
      const c = n.carta;
      const q = n.placar[n.vez];
      const campo = c.tipo === "verdade" ? "livresV" : "livresD";
      q.pulosUsados = (q.pulosUsados || 0) + 1;
      if (q[campo] > 0) {
        q[campo]--;
        n.carta = null;
      } else {
        n.carta = prendaPara(n, "pulo", c);
        // prenda de uma carta reversa: resolvida, a vez continua com quem recebeu o reverso
        if (n.carta && c.reversa) { n.carta.proxVez = c.proxVez; n.carta.novaVez = true; }
      }
      if (!n.carta) passarVez(n, c);                    // pulo grátis (ou sem prendas carregadas): passa a vez
    });
  }

  // Reverso: uma vez por partida, quem está na vez passa a verdade/desafio para o outro.
  // O outro resolve com as próprias regras e pontos, e depois a vez continua com ele (joga duas seguidas).
  function podeReverter(e) {
    const c = e && e.carta;
    return !!(c && permitido("reverso") && e.jogadores[1] && e.vez === eu && !c.evento && !c.reversa && !e.avaliacao && e.vencedor === null && !e.emMorteSubita
      && (c.tipo === "verdade" || c.tipo === "desafio") && e.placar[e.vez].reverso !== false);
  }

  function usarReverso() {
    if (!podeReverter(estado)) return;
    gravar(n => {
      const c = n.carta;
      if (!c || c.reversa || n.placar[n.vez].reverso === false) return;
      const de = n.vez, para = 1 - de;
      n.placar[de].reverso = false;
      c.reversa = true;
      c.revertidaPor = de;
      c.proxVez = para;
      c.novaVez = true;
      n.vez = para;
      n.aviso = novoAviso(`${n.jogadores[de]} usou o Reverso! A carta foi para ${n.jogadores[para]}.`);
    });
  }

  // Liberar da prenda: o adversário perdoa; sem ponto, passa a vez, soma `liberadas`.
  function liberar() {
    if (!estado || estado.vez === eu || !estado.carta || estado.carta.tipo !== "prenda") return;
    gravar(n => {
      if (!n.carta || n.carta.tipo !== "prenda") return;
      const final = n.carta.motivo === "final";
      n.placar[n.vez].liberadas++;
      n.aviso = novoAviso(`${n.jogadores[eu]} liberou ${n.jogadores[n.vez]} da prenda.`);
      const c = n.carta;
      n.carta = null;
      if (!final) passarVez(n, c);                      // na prenda final a partida já acabou: fica o "Nova partida"
    });
  }

  function novaPartida() {
    if (!estado || estado.vencedor === null) return;
    gravar(n => zerarPartida(n, 1 - n.vencedor));        // quem perdeu começa
    missaoAberta = false;
  }
  function zerarPartida(n, comeca) {
    n.vez = comeca;
    n.niveis = [maisLeve()];                          // começa só com o chip mais leve disponível
    n.placar = [placarVazio(0, n.pulosMax), placarVazio(0, n.pulosMax)];
    n.pontos = [0, 0];
    n.vencedor = null;
    n.usados = [];
    n.carta = null;
    n.efeitos = [];
    n.prendaPendente = null;
    n.duelo = null;
    n.sintonia = null;
    n.dupla = null;
    n.secretas = sortearSecretas(n);
    n.historico = [];
    n.encerrando = null;
    n.cegas = null;                                   // a opção escolhaCegas continua como estava
    n.roteiro = null;
    n.roteiroEscolhendo = null;
    n.emMorteSubita = false;                          // a opção morteSubita continua como estava
    n.ms = null;
  }

  function mudarMeta() {
    const m = Number($("meta").value);
    if (!estado || !METAS.includes(m) || !placarZerado(estado)) return;
    gravar(n => { if (placarZerado(n)) n.meta = m; });
  }

  function mudarPulosMax() {
    const m = Number($("pulosMax").value);
    if (!estado || !PULOS_OPCOES.includes(m) || !placarZerado(estado)) return;
    gravar(n => {
      if (!placarZerado(n)) return;
      n.pulosMax = m;
      n.placar.forEach(p => { p.livresV = m; p.livresD = m; });
    });
  }

  // ---------- cartas de vocês ----------
  const MIDIA_NOMES = { foto: "foto", video: "vídeo", audio: "áudio" };

  function juntarCarta(c) {
    if (!c || !c.id || c.sala !== codigo || c.ativa === false) return;
    if (cartas.some(x => x.id === c.id)) return;
    cartas.push({ id: c.id, sala: c.sala, tipo: c.tipo, nivel: c.nivel, texto: c.texto, midia: c.midia, autor: c.autor, modo: c.modo });
    desenharExtras();
  }

  function tirarCarta(id) {
    if (!id || !cartas.some(x => x.id === id)) return;
    cartas = cartas.filter(x => x.id !== id);
    desenharExtras();
  }

  // ---------- ideias da IA (Edge Function "gerar-cartas"; a chave da Mistral fica no servidor) ----------
  const IA_ERROS = {
    limite: "A IA já trabalhou bastante hoje. Volte amanhã.",
    recusado: "A IA não conseguiu criar essa. Tente outro tema ou escreva a sua.",
    falha: "Não deu para gerar agora. Tente de novo."
  };
  async function gerarIdeias(tipo, nivel, tema, extra) {
    // nunca pede à IA acima do nível permitido para ela
    let permitidoIA = limitarNivel("ia", nivel) || "leve";
    if (tipo === "pose" && ordCfg(permitidoIA) > ordCfg(nivel)) permitidoIA = nivel;
    const corpo = { sala: codigo, tipo, nivel: permitidoIA === "romantico" ? "leve" : permitidoIA, tema, quantidade: 3, ...(extra || {}) };
    const tempo = new Promise(res => setTimeout(() => res({ data: { erro: "falha" } }), 20000));
    try {
      const { data, error } = await Promise.race([sb.functions.invoke("gerar-cartas", { body: corpo }), tempo]);
      if (error || !data) return { erro: "falha" };
      return data;
    } catch (err) { return { erro: "falha" }; }
  }
  // p: prefixo dos elementos; contexto(): { tipo, nivel }; escolher(carta): põe o texto no dialog
  function painelIA(p, contexto, escolher) {
    const q = s => $(p + s);
    let pedido = 0;   // reabrir o dialog descarta a resposta de um pedido antigo
    const api = {
      preparar() {
        pedido++;
        q("IaBotao").hidden = !(estado && estado.fixa && permitido("ia"));
        q("IaPainel").hidden = true;
        q("IaTema").value = "";
        q("IaStatus").textContent = "";
        q("IaLista").textContent = "";
        q("IaGerar").textContent = "Gerar";
        q("IaGerar").disabled = false;
      }
    };
    q("IaBotao").addEventListener("click", () => { q("IaPainel").hidden = !q("IaPainel").hidden; if (!q("IaPainel").hidden) q("IaTema").focus(); });
    q("IaGerar").addEventListener("click", async () => {
      if (!estado || !estado.fixa) return;
      const { tipo, nivel } = contexto();
      const tema = q("IaTema").value.replace(/[\r\n]+/g, " ").trim().slice(0, 60);
      const meu = ++pedido;
      q("IaGerar").disabled = true;
      q("IaStatus").textContent = "Pensando…";
      q("IaLista").textContent = "";
      for (let i = 0; i < 3; i++) { const s = el("li", "esqueleto"); s.setAttribute("aria-hidden", "true"); q("IaLista").appendChild(s); }   // o formato das ideias que vão chegar
      q("IaLista").setAttribute("aria-busy", "true");
      const quase = setTimeout(() => { if (meu === pedido) q("IaStatus").textContent = "Quase lá…"; }, 8000);
      const r = await gerarIdeias(tipo, nivel, tema);
      clearTimeout(quase);
      if (meu !== pedido) return;
      q("IaLista").textContent = "";
      q("IaLista").removeAttribute("aria-busy");
      q("IaGerar").disabled = false;
      if (typeof r.usadasHoje === "number" && typeof r.limite === "number") q("IaUso").textContent = `${r.usadasHoje} de ${r.limite} hoje`;
      const cartasIA = Array.isArray(r.cartas) ? r.cartas.filter(c => c && typeof c.texto === "string" && c.texto.trim()) : [];
      if (r.erro || !cartasIA.length) { q("IaStatus").textContent = IA_ERROS[r.erro] || IA_ERROS.falha; if (r.erro !== "limite") q("IaGerar").textContent = "Tentar de novo"; return; }
      q("IaStatus").textContent = "Toque numa para usar. Dá para editar antes de salvar.";
      q("IaGerar").textContent = "Gerar outras";
      cartasIA.forEach(c => {
        const li = el("li");
        const b = el("button", "", c.texto);
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => {
          q("IaLista").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
          escolher(c);
        });
        li.appendChild(b);
        q("IaLista").appendChild(li);
      });
    });
    return api;
  }

  function contarTexto() {
    $("contadorCarta").textContent = $("textoCarta").value.length + "/280";
  }

  function abrirDialogo() {
    if (!estado) return;
    $("formCarta").reset();
    $("midiaCarta").hidden = true;
    $("temMidia").closest("label").hidden = !permitido("midia");
    $("modoCartaLinha").hidden = !permitido("presencial");
    $("modoCarta").value = juntos() ? "presencial" : "distancia";
    limitarSelectNiveis($("nivelCarta"), v => permitido("cartasDeVoces", v));
    erro("erroCarta", "");
    contarTexto();
    iaCarta.preparar();
    $("dlgCarta").showModal();
    $("textoCarta").focus();
  }

  async function salvarCarta(ev) {
    ev.preventDefault();
    if (!estado || !codigo) return;
    const texto = $("textoCarta").value.replace(/\s+/g, " ").trim();
    if (texto.length < 3) return erro("erroCarta", "Escreva pelo menos 3 letras.");
    const nova = {
      sala: codigo,
      tipo: document.querySelector('input[name="tipoCarta"]:checked').value,
      nivel: $("nivelCarta").value,
      texto: texto.slice(0, 280),
      midia: $("temMidia").checked && permitido("midia") ? $("midiaCarta").value : null,
      autor: (estado.jogadores[eu] || "").trim().slice(0, 20),
      modo: permitido("presencial") && ["distancia", "presencial", "ambos"].includes($("modoCarta").value) ? $("modoCarta").value : "distancia"
    };
    const btn = $("salvarCarta");
    btn.disabled = true;
    const { data, error } = await sb.from("cartas").insert(nova).select("id, sala, tipo, nivel, texto, midia, autor, modo").single();
    btn.disabled = false;
    if (error) {
      const msg = /limite de cartas/.test(error.message || "")
        ? "A sala chegou a 300 cartas de vocês. Apague alguma para criar outra."
        : "Não consegui salvar a carta. Confira a internet e tente de novo.";
      erro("erroCarta", msg);
      erro("erroJogo", msg);
      return;
    }
    erro("erroJogo", "");
    juntarCarta(data);
    $("dlgCarta").close();
    depoisDeAcao();
  }

  async function apagarCarta(x) {
    if (!await perguntar(`Apagar esta carta?\n\n"${x.texto}"`)) return;
    const { error } = await sb.from("cartas").delete().eq("id", x.id);
    if (error) return erro("erroJogo", "Não consegui apagar a carta. Confira a internet e tente de novo.");
    erro("erroJogo", "");
    tirarCarta(x.id);
  }

  function mudarNiveis() {
    if (config.chipsQuemMuda === "dono" && !souDono) return;
    if (etapaDoRoteiro(estado)) return aplicar(estado, true, true);
    const sel = [...document.querySelectorAll("#niveis input:checked")].map(i => i.value).filter(v => permitido("nivel", v));
    gravar(n => { n.niveis = sel.length ? sel : [maisLeve()]; });
  }

  // ---------- instalar app (PWA) ----------
  let pedidoInstalar = null;
  addEventListener("beforeinstallprompt", ev => {
    ev.preventDefault();
    pedidoInstalar = ev;
    $("instalar").hidden = false;
  });
  addEventListener("appinstalled", () => { pedidoInstalar = null; $("instalar").hidden = true; });

  async function instalar() {
    if (!pedidoInstalar) return;
    pedidoInstalar.prompt();
    try { await pedidoInstalar.userChoice; } catch (err) { }
    pedidoInstalar = null;
    $("instalar").hidden = true;
  }

  // ---------- início ----------
  function iniciar() {
    $("instalar").addEventListener("click", instalar);
    desenharAjustes();
    $("som").addEventListener("click", trocarSom);
    $("novoEnvelope").addEventListener("click", abrirNovoEnvelope);
    $("formEnvelope").addEventListener("submit", salvarEnvelope);
    $("cancelarEnvelope").addEventListener("click", () => $("dlgEnvelope").close());
    $("envTexto").addEventListener("input", () => { $("envContador").textContent = $("envTexto").value.length + "/500"; });
    document.querySelectorAll('input[name="envTipo"]').forEach(r => r.addEventListener("change", tipoDoEnvelope));
    $("envSugerir").addEventListener("click", sugerirEnvelope);
    $("envFechar").addEventListener("click", () => { $("envAbrindo").hidden = true; });
    $("novaCapsula").addEventListener("click", abrirNovaCapsula);
    $("novaEspelho").addEventListener("click", abrirNovaEspelho);
    $("bateriaLigar").addEventListener("click", () => { const o = $("bateriaOpcoes"); o.hidden = !o.hidden; $("bateriaLigar").setAttribute("aria-expanded", String(!o.hidden)); });
    document.querySelectorAll("[data-bat]").forEach(b => b.addEventListener("click", () => ligarBateria(b.dataset.bat)));
    $("bateriaDesligar").addEventListener("click", desligarBateria);
    $("cuidadoRecado").addEventListener("click", abrirRecado);
    $("cuidadoPensei").addEventListener("click", () => mandarCarinho("pensei"));
    $("recadoNovoAbrir").addEventListener("click", abrirRecado);
    $("formRecado").addEventListener("submit", enviarRecado);
    $("recadoCancelar").addEventListener("click", () => $("dlgRecado").close());
    $("recadoFechar").addEventListener("click", fecharRecado);
    $("cardCompanhia").addEventListener("click", entrarCompanhia);
    $("compSair").addEventListener("click", sairCompanhia);
    $("compLuz").addEventListener("click", tocarLuz);
    $("compTocar").addEventListener("click", tocarCompanhia);
    $("nossoAnoAbrir").addEventListener("click", abrirNossoAno);
    $("casaNossoAnoAbrir").addEventListener("click", abrirNossoAno);
    $("naFechar").addEventListener("click", () => { $("nossoAno").hidden = true; });
    $("naAntes").addEventListener("click", () => passarTelaAno(-1));
    $("naDepois").addEventListener("click", () => passarTelaAno(1));
    $("naTela").addEventListener("click", ev => { const r = $("naTela").getBoundingClientRect(); passarTelaAno(ev.clientX < r.left + r.width / 3 ? -1 : 1); });
    document.querySelectorAll('input[name="naPeriodo"]').forEach(r => r.addEventListener("change", abrirNossoAno));
    $("nivelSemana").addEventListener("change", () => { const v = $("nivelSemana").value; if (LEVEL_NAMES[v]) gravar(n => { n.nivelSemana = v; }); });
    $("capOutra").addEventListener("click", outraPergunta);
    $("formCapsula").addEventListener("submit", salvarCapsula);
    $("cancelarCapsula").addEventListener("click", () => $("dlgCapsula").close());
    $("formMomento").addEventListener("submit", salvarMomento);
    $("abrirPosicoes").addEventListener("click", () => abrirGuia());
    $("abrirPoses").addEventListener("click", () => abrirPoses(true));
    $("cardPoses").addEventListener("click", () => abrirPoses(false));
    $("fecharPoses").addEventListener("click", () => $("dlgPoses").close());
    iaPose = painelIAPose();
    $("dlgPoses").addEventListener("close", () => iaPose.limpar());
    $("sortearPose").addEventListener("click", sortearPose);
    ["poseFiltroTipo", "poseFiltroNivel", "poseFiltroEnq"].forEach(id => $(id).addEventListener("change", desenharPoses));
    $("montarCardapio").addEventListener("click", () => abrirGuia("cardapio"));
    $("abrirPosicoesSala").addEventListener("click", () => abrirGuia());
    $("cardPosicoes").addEventListener("click", () => abrirGuia());
    $("fecharPosicoes").addEventListener("click", () => $("dlgPosicoes").close());
    $("sortearPosicao").addEventListener("click", sortearPosicao);
    $("posGuardar").addEventListener("click", guardarCardapio);
    ["posFiltroDif", "posFiltroClima", "posFiltroMarca"].forEach(id => $(id).addEventListener("change", desenharPosicoes));
    $("meuTitulo").addEventListener("change", () => { const v = $("meuTitulo").value || null; gravar(n => { n.titulos[eu] = v; }); });
    document.querySelectorAll("#marcas [data-marca]").forEach(b => b.addEventListener("click", () => marcarCarta(estado && estado.carta && estado.carta.id, b.dataset.marca)));
    $("cancelarMomento").addEventListener("click", () => $("dlgMomento").close());
    document.querySelectorAll("#albumFiltro [data-filtro]").forEach(b => b.addEventListener("click", () => { filtroAlbum = b.dataset.filtro; desenharAlbum(); }));
    $("capAtalhos").addEventListener("click", ev => { const m = Number(ev.target.dataset && ev.target.dataset.meses); if (m) $("capData").value = somarMeses(hojeISO(), m); });
    // Casa do casal: qualquer elemento com data-abre troca de vista
    document.addEventListener("click", ev => {
      const b = ev.target.closest && ev.target.closest("[data-abre]");
      if (b && $("jogo").contains(b)) mostrarVista(b.dataset.abre);
    });
    addEventListener("pagehide", () => { segurar(false); try { if (canal) canal.untrack(); } catch (err) { } });
    [0, 1].forEach(i => {
      $("cidadeBuscar" + i).addEventListener("click", () => buscarCidade(i));
      $("cidadeBusca" + i).addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); buscarCidade(i); } });
      $("cidadeSoNome" + i).addEventListener("click", () => soNomeCidade(i));
    });
    $("distManualSalvar").addEventListener("click", salvarDistanciaManual);
    $("novoMarco").addEventListener("click", () => abrirMarco(null));
    $("motivoGuardar").addEventListener("click", guardarMotivo);
    $("encerrarNoite").addEventListener("click", encerrarNoite);
    $("assumirDono").addEventListener("click", () => assumirDono(eu));
    $("entrarDono").addEventListener("click", abrirEntrarDono);
    $("formEntrarDono").addEventListener("submit", entrarComoDono);
    $("cancelarEntrarDono").addEventListener("click", () => $("dlgEntrarDono").close());
    $("copiarCodigoDono").addEventListener("click", copiarCodigoDono);
    $("fecharCodigoDono").addEventListener("click", () => $("dlgCodigoDono").close());
    $("trilhaNossa").addEventListener("click", () => alternarNossa(idMusicaAtual(estado && estado.musica)));
    $("soNossas").addEventListener("change", () => { const v = $("soNossas").checked; gravar(n => { n.playlistSoNossas = v; }); });
    $("encerrarNoiteFim").addEventListener("click", encerrarNoite);
    $("noiteEnviar").addEventListener("click", () => enviarFraseNoite(false));
    $("noitePular").addEventListener("click", () => enviarFraseNoite(true));
    $("noiteDormir").addEventListener("click", boaNoite);
    $("noiteCancelar").addEventListener("click", cancelarNoite);
    $("pdResponder").addEventListener("click", responderPergunta);
    $("pdEditar").addEventListener("click", () => { editandoResposta = true; $("pdResposta").value = ""; desenharPergunta(); $("pdResposta").focus(); });
    $("diarioMais").addEventListener("click", () => { paginasDiario++; desenharDiarioCasal(); });
    $("motivoTirar").addEventListener("click", tirarMotivo);
    $("motivoPapel").addEventListener("click", () => { $("motivoPapel").hidden = true; });
    $("novaAbra").addEventListener("click", () => abrirNovaAbra(null));
    $("formAbra").addEventListener("submit", salvarAbra);
    $("cancelarAbra").addEventListener("click", () => $("dlgAbra").close());
    $("abraOcasiao").addEventListener("change", () => { $("abraOutraLinha").hidden = $("abraOcasiao").value !== "outra"; });
    $("abraTexto").addEventListener("input", () => { $("abraContador").textContent = `${$("abraTexto").value.length}/1000`; });
    $("fecharAbraLer").addEventListener("click", () => $("dlgAbraLer").close());
    $("formMarco").addEventListener("submit", salvarMarco);
    $("cancelarMarco").addEventListener("click", () => $("dlgMarco").close());
    document.querySelectorAll("#marcoIcones [data-icone]").forEach(b => b.addEventListener("click", () => {
      $("marcoIcone").value = b.dataset.icone;
      document.querySelectorAll("#marcoIcones .btn-icone-opcao").forEach(x => x.classList.remove("selecionado"));
      b.classList.add("selecionado");
      if (!$("marcoTitulo").value.trim() && b.dataset.titulo) $("marcoTitulo").value = b.dataset.titulo;
    }));
    document.querySelectorAll("#carinhoBotoes [data-carinho]").forEach(b => b.addEventListener("click", () => mandarCarinho(b.dataset.carinho)));
    $("carinhoResumoFechar").addEventListener("click", () => { resumoCarinhos = ""; desenharCarinhos(); });
    const coracao = $("maosCoracao");
    coracao.addEventListener("pointerdown", ev => { ev.preventDefault(); try { coracao.setPointerCapture(ev.pointerId); } catch (err) { } segurar(true); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => coracao.addEventListener(t, () => segurar(false)));
    coracao.addEventListener("contextmenu", ev => ev.preventDefault());
    document.addEventListener("visibilitychange", () => { if (document.hidden) segurar(false); });
    $("camera").addEventListener("change", mudarCamera);
    $("navRecolher").addEventListener("click", () => recolherNav(true));
    $("dengoPedir").addEventListener("click", botaoPedir);
    $("seqFeito").addEventListener("click", feitoEtapa);
    $("modoBtn").addEventListener("click", trocarModo);
    $("chamadaBtn").addEventListener("click", apertarChamada);
    $("callCard").querySelectorAll("[data-h]").forEach(b => b.addEventListener("click", () => votarComoFoi(b.dataset.h)));
    document.addEventListener("pointerdown", toqueChamada, true);
    presencaMudou.push(conferirPresencaChamada);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden || !codigo) return;
      if (presencaContaChamada()) sinalChamada("presenca");   // ao voltar, sinal na hora
      else if (botaoLigado()) sinalChamada("botao");
    });
    $("chamadaRegistrar").addEventListener("click", abrirChamadaPassada);
    $("chViagemSalvar").addEventListener("click", salvarViagem);
    $("formChamadaPassada").addEventListener("submit", salvarChamadaPassada);
    $("chPassadaCancelar").addEventListener("click", () => $("dlgChamadaPassada").close());
    document.querySelectorAll('input[name="chDia"]').forEach(r => r.addEventListener("change", () => { $("chDataLinha").hidden = document.querySelector('input[name="chDia"]:checked').value !== "outro"; }));
    document.querySelectorAll("#chAtalhos [data-min]").forEach(b => b.addEventListener("click", () => { const m = Number(b.dataset.min); $("chHoras").value = Math.floor(m / 60); $("chMinutos").value = m % 60; }));
    $("formChamadaAjustar").addEventListener("submit", ev => salvarAjuste(ev, false));
    $("chAjustarCerto").addEventListener("click", () => salvarAjuste(null, true));
    $("chamadasMais").addEventListener("click", () => { paginasChamadas++; desenharChamadas(); });
    $("contadorJuntos").addEventListener("click", trocarModo);
    $("umCelular").addEventListener("change", mudarUmCelular);
    $("passeOk").addEventListener("click", confirmarPasse);
    $("cumprirSortear").addEventListener("click", sortearPromessa);
    $("cumprirSim").addEventListener("click", () => cumprirSorteada(true));
    $("cumprirNao").addEventListener("click", () => cumprirSorteada(false));
    $("cumprirAte").addEventListener("click", abrirJuntosAte);
    $("formJuntosAte").addEventListener("submit", salvarJuntosAte);
    $("juntosAteDepois").addEventListener("click", () => $("dlgJuntosAte").close());
    $("formResumoJuntos").addEventListener("submit", salvarProximo);
    $("resumoFechar").addEventListener("click", () => $("dlgResumoJuntos").close());
    document.querySelectorAll("[data-modo-hoje]").forEach(b => b.addEventListener("click", () => {
      modoHoje = modoHoje === b.dataset.modoHoje ? null : b.dataset.modoHoje;
      if (estado) desenharModosHoje(estado);
    }));
    $("dadoRolar").addEventListener("click", rolarDado);
    $("dadoTimer").addEventListener("click", iniciarTimerDado);
    $("massagemComecar").addEventListener("click", comecarMassagem);
    $("massagemTerminar").addEventListener("click", terminarMassagem);
    $("vendadoLigar").addEventListener("click", () => ligarVendado(true));
    $("vendadoDesligar").addEventListener("click", () => ligarVendado(false));
    $("vendadaLer").addEventListener("click", () => { vendadaLida = estado && estado.carta ? estado.carta.chave : null; if (estado) mostrarCarta(estado); });
    $("quenteAcao").addEventListener("click", acaoQuente);
    $("quenteDesistir").addEventListener("click", () => achou(true));
    $("roteiroAbrir").addEventListener("click", abrirRoteiros);
    $("campanhaAbrir").addEventListener("click", abrirCampanhas);
    $("enredoAbrir").addEventListener("click", abrirEnredos);
    $("secretaBtn").addEventListener("click", alternarSecreta);
    $("card").addEventListener("pointerdown", ev => { if ($("card").dataset.secreta) { ev.preventDefault(); segurarCarta(true); } });
    ["pointerup", "pointercancel", "pointerleave"].forEach(t => $("card").addEventListener(t, () => { if (segurandoCarta) segurarCarta(false); }));
    $("card").addEventListener("contextmenu", ev => { if ($("card").dataset.secreta) ev.preventDefault(); });
    $("silencioBtn").addEventListener("click", ligarSilencio);
    $("silencioComecar").addEventListener("click", comecarSilencio);
    $("silencioCancelar").addEventListener("click", cancelarSilencio);
    $("fecharEnredos").addEventListener("click", () => $("dlgEnredos").close());
    $("enredoVoltar").addEventListener("click", () => { $("enredosEscolher").hidden = false; $("enredosPapeis").hidden = true; });
    $("enredoComecar").addEventListener("click", comecarEnredo);
    $("enredoCumpri").addEventListener("click", cumpriTrecho);
    $("enredoSair").addEventListener("click", () => sairEnredo(false));
    $("enredoContinuar").addEventListener("click", () => sairEnredo(true));
    $("fecharCampanhas").addEventListener("click", () => $("dlgCampanhas").close());
    $("campanhaJogar").addEventListener("click", jogarNoite);
    $("campanhaRecomecar").addEventListener("click", recomecarCampanha);
    $("campanhaSair").addEventListener("click", sairCampanha);
    $("campanhaQuebrei").addEventListener("click", quebreiRegra);
    $("fichaNivelUsar").addEventListener("click", () => usarFicha("nivel"));
    $("fichaQuem").addEventListener("click", () => usarFicha("quem"));
    $("fichaPular").addEventListener("click", () => usarFicha("pular"));
    $("fecharRoteiros").addEventListener("click", () => $("dlgRoteiros").close());
    $("dlgRoteiros").addEventListener("close", fecharRoteiros);
    $("roteiroSair").addEventListener("click", sairRoteiro);
    $("roteiroContinuar").addEventListener("click", sairRoteiro);
    $("roteiroCofre").addEventListener("click", () => estado && estado.roteiro && abrirGuardar(estado.roteiro.ultima));
    $("seqParar").addEventListener("click", pararSequencia);
    document.querySelectorAll("#histFiltro [data-f]").forEach(b => b.addEventListener("click", () => { filtroHist = b.dataset.f; desenharLinhaTempo(); }));
    $("histMais").addEventListener("click", () => { diasHist += 30; desenharLinhaTempo(); });
    const cv = $("muralCanvas");
    cv.addEventListener("pointerdown", comecarTraco);
    cv.addEventListener("pointermove", moverTraco);
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => cv.addEventListener(t, fimTraco));
    $("muralBorracha").addEventListener("click", () => { muralBorracha = !muralBorracha; desenharFerramentas(); });
    $("muralDesfazer").addEventListener("click", desfazerMural);
    $("muralLimpar").addEventListener("click", limparMural);
    $("muralFundo").addEventListener("change", mudarFundoMural);
    $("muralEnviar").addEventListener("click", () => salvarMural(false));
    $("muralGuardar").addEventListener("click", () => salvarMural(true));
    $("muralJuntos").addEventListener("click", comecarJuntos);
    $("muralSairJuntos").addEventListener("click", () => sairJuntos());
    $("muralConviteEntrar").addEventListener("click", entrarNoConvite);
    $("muralConviteFechar").addEventListener("click", esconderConvite);
    $("muralInicioDesenhar").addEventListener("click", () => abrirMural(false));
    $("fecharMuralVer").addEventListener("click", () => $("dlgMuralVer").close());
    $("muralApagar").addEventListener("click", apagarMural);
    $("cartaMural").addEventListener("click", () => abrirMural(ambosPresentes()));
    document.querySelectorAll("#muralFiltro [data-f]").forEach(b => b.addEventListener("click", () => { filtroMural = b.dataset.f; desenharGaleria(); }));
    addEventListener("resize", () => { if (vista === "vMural") redesenharMural(); });
    document.querySelectorAll("#humorCaras button").forEach(b => b.addEventListener("click", () => escolherHumor(Number(b.dataset.v))));
    $("humorNotaSalvar").addEventListener("click", salvarNotaHumor);
    $("humorNota").addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); salvarNotaHumor(); } });
    $("faixaHumorUsar").addEventListener("click", usarFaixaHumor);
    $("faixaHumorFechar").addEventListener("click", () => { faixaHumorFechada = true; desenharFaixaHumor(); });
    $("formDengo").addEventListener("submit", enviarDengo);
    $("dengoVoltar").addEventListener("click", () => $("dlgDengo").close());
    $("dengoCancelar").addEventListener("click", cancelarDengo);
    $("dengoRespOk").addEventListener("click", fecharResposta);
    $("drIndo").addEventListener("click", () => { dengoRespondendo = "indo"; desenharDengo(); $("drIndoTexto").focus(); });
    $("drNao").addEventListener("click", () => { dengoRespondendo = "nao"; desenharDengo(); });
    $("drIndoEnviar").addEventListener("click", () => responderDengo("indo", $("drIndoTexto").value));
    $("drNaoEnviar").addEventListener("click", () => {
      const t = $("drNaoTexto").value.trim();
      if (!t) return erro("erroDengoResp", "Escolha uma frase ou escreva uma resposta.");
      responderDengo("nao_consigo", t);
    });
    document.querySelectorAll("#drFrases button").forEach(b => b.addEventListener("click", () => responderDengo("nao_consigo", b.textContent)));
    $("drAqui").addEventListener("click", () => responderDengo("indo", "Tô aqui quando precisar"));
    $("dengoEditar").addEventListener("click", abrirPedidos);
    $("fecharPedidos").addEventListener("click", () => $("dlgPedidos").close());
    $("pedidosSalvar").addEventListener("click", salvarPedidos);
    $("pedidosRestaurar").addEventListener("click", restaurarPedidos);
    $("pedidoNovo").addEventListener("click", novoPedido);
    setInterval(() => { if (vista === "casa" && !document.hidden) desenharDengo(); }, 60000);   // "há X min"
    $("navMostrar").addEventListener("click", () => recolherNav(false));
    try { new ResizeObserver(() => document.documentElement.style.setProperty("--nav", $("navBaixo").offsetHeight + "px")).observe($("navBaixo")); } catch (err) {}
    if ($("temaOpcoes")) {
      const aplicarTema = val => {
        if (val === "noite" || val === "papel") {
          document.documentElement.setAttribute("data-tema", val);
          try { localStorage.setItem("lp-tema", val); } catch (e) {}
        } else {
          document.documentElement.removeAttribute("data-tema");
          try { localStorage.removeItem("lp-tema"); } catch (e) {}
        }
        $("temaOpcoes").querySelectorAll("[data-tema-val]").forEach(b => {
          b.setAttribute("aria-pressed", (b.dataset.temaVal === (val === "noite" || val === "papel" ? val : "auto")) ? "true" : "false");
        });
        desenharRoleta();
      };
      let temaSalvo = "auto";
      try { const t = localStorage.getItem("lp-tema"); if (t === "noite" || t === "papel") temaSalvo = t; } catch (e) {}
      aplicarTema(temaSalvo);
      $("temaOpcoes").querySelectorAll("[data-tema-val]").forEach(b => {
        b.addEventListener("click", () => aplicarTema(b.dataset.temaVal));
      });
    }
    try { new ResizeObserver(() => document.documentElement.style.setProperty("--barra", $("barraAcoes").offsetHeight + "px")).observe($("barraAcoes")); } catch (err) { }
    desenharRoleta();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", desenharRoleta);

    const nome = lerLocal("lp-nome");
    if (nome) $("nome").value = nome;
    const salaUrl = new URLSearchParams(location.search).get("sala");
    if ($("abrirCodigo") && $("codigoBox")) {
      $("abrirCodigo").addEventListener("click", () => {
        const aberto = !$("codigoBox").hidden;
        $("codigoBox").hidden = aberto;
        $("abrirCodigo").setAttribute("aria-expanded", String(!aberto));
        if (!aberto) $("codigo").focus();
      });
    }
    if (salaUrl) {
      $("codigo").value = lerCodigo(salaUrl) || salaUrl;
      if ($("codigoBox")) $("codigoBox").hidden = false;
      if ($("abrirCodigo")) $("abrirCodigo").setAttribute("aria-expanded", "true");
    }
    desenharRecentes();

    if (!configurado() || !window.supabase) {
      erro("erroLobby", !configurado()
        ? "Falta configurar o Supabase no arquivo config.js."
        : "Sem conexão. Tentando de novo…");
      $("criar").disabled = $("entrar").disabled = true;
      return;
    }
    sb = window.supabase.createClient(window.LP_CONFIG.url, window.LP_CONFIG.anonKey);

    $("criar").addEventListener("click", () => criarSala(false));
    $("criarFixa").addEventListener("click", () => criarSala(true));
    $("reencontroSalvar").addEventListener("click", salvarReencontro);
    document.addEventListener("visibilitychange", ligarContador);
    ligarContador();
    $("reencontroMudar").addEventListener("click", () => { editandoData = true; desenharReencontro(estado); $("reencontroData").focus(); });
    $("guardar").addEventListener("click", abrirGuardar);
    $("abrirMusica").addEventListener("click", abrirMusica);
    $("formMusica").addEventListener("submit", salvarMusica);
    $("cancelarMusica").addEventListener("click", () => $("dlgMusica").close());
    $("trilhaTocar").addEventListener("click", tocarAqui);
    $("trilhaOutra").addEventListener("click", outraMusica);
    $("diarioCumpri").addEventListener("click", cumpriHoje);
    $("nivelDiario").addEventListener("change", () => { const v = $("nivelDiario").value; gravar(n => { n.nivelDiario = v; }); });
    setInterval(desenharDiario, 60000);   // vira o dia sozinho
    $("formCofre").addEventListener("submit", salvarCofre);
    $("cancelarCofre").addEventListener("click", () => $("dlgCofre").close());
    document.querySelectorAll('input[name="filtroCofre"]').forEach(r => r.addEventListener("change", desenharCofre));
    $("entrar").addEventListener("click", () => entrarSala($("codigo").value));
    $("codigo").addEventListener("keydown", ev => { if (ev.key === "Enter") entrarSala($("codigo").value); });
    $("sair").addEventListener("click", sair);

    // opções da sala: folha que sobe de baixo; fecha ao escolher uma opção (som e seletores mantêm aberta)
    const folha = $("dlgSala");
    $("abrirMenuSala").addEventListener("click", () => folha.showModal());
    $("fecharMenuSala").addEventListener("click", () => folha.close());
    folha.addEventListener("click", ev => {
      const r = folha.getBoundingClientRect();
      if (ev.target === folha && (ev.clientY < r.top || ev.clientY > r.bottom || ev.clientX < r.left || ev.clientX > r.right)) return folha.close();   // toque fora
      const b = ev.target.closest("button");
      if (b && !b.hasAttribute("data-fica") && folha.open) folha.close();
    });

    // cor da barra do navegador acompanha o fundo (modo presencial, tema e as telas cheias da noite e da companhia)
    const corDaBarra = () => {
      const cheia = ["noite", "companhia"].map($).find(x => x && !x.hidden);
      const cor = getComputedStyle(cheia || document.body).backgroundColor;
      document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", cor));
    };
    const obs = new MutationObserver(corDaBarra);
    obs.observe(document.body, { attributes: true, attributeFilter: ["data-modo"] });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
    ["noite", "companhia"].forEach(id => { if ($(id)) obs.observe($(id), { attributes: true, attributeFilter: ["hidden"] }); });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", corDaBarra);
    corDaBarra();
    $("spin").addEventListener("click", girar);
    $("pickV").addEventListener("click", () => escolher("verdade"));
    $("pickD").addEventListener("click", () => escolher("desafio"));
    $("done").addEventListener("click", cumprir);
    $("skip").addEventListener("click", pular);
    $("liberar").addEventListener("click", liberar);
    $("deixarReencontro").addEventListener("click", deixarParaReencontro);
    $("dcComecar").addEventListener("click", () => passoDescongelar(-1));
    $("dcPular").addEventListener("click", terminarDescongelar);
    $("dcJogar").addEventListener("click", terminarDescongelar);
    $("dcProximo").addEventListener("click", () => estado && estado.descongelar && passoDescongelar(estado.descongelar.passo));
    $("resgateIniciar").addEventListener("click", iniciarResgate);
    $("resgateQuitar").addEventListener("click", quitarResgate);
    $("resgateFechar").addEventListener("click", () => gravarFresco(n => { n.resgate = null; }));
    document.querySelectorAll('input[name="filtroFatura"]').forEach(r => r.addEventListener("change", () => estado && desenharCumprir(estado)));
    $("formDesejo").addEventListener("submit", criarDesejo);
    $("cardapioEnviar").addEventListener("click", enviarCardapio);
    $("cardapioRevelar").addEventListener("click", () => revelarCardapio(false));
    $("avaliar").addEventListener("click", ev => { const k = Number(ev.target.dataset && ev.target.dataset.n); if (k) avaliar(k); });
    $("notaAdv").addEventListener("change", mudarNota);
    $("escolhaCegas").addEventListener("change", mudarCegas);
    $("morteSubita").addEventListener("change", mudarMorteSubita);
    $("msDesistir").addEventListener("click", desistirMorteSubita);
    $("prendasFofas").addEventListener("change", mudarPrendasFofas);
    $("timerIniciar").addEventListener("click", () => iniciarTimer(Number($("timerIniciar").dataset.seg)));
    $("timerAbrir").addEventListener("click", () => { $("timerOpcoes").hidden = !$("timerOpcoes").hidden; });
    $("timerOpcoes").addEventListener("click", ev => { const s = Number(ev.target.dataset && ev.target.dataset.seg); if (s) iniciarTimer(s); });
    $("timerPausar").addEventListener("click", pausarTimer);
    $("timerCancelar").addEventListener("click", cancelarTimer);
    $("novaPartida").addEventListener("click", novaPartida);
    $("meta").addEventListener("change", mudarMeta);
    $("eventos").addEventListener("change", mudarEventos);
    $("eventoFim").addEventListener("click", concluirEvento);
    $("reverso").addEventListener("click", usarReverso);
    $("efeitoAceitar").addEventListener("click", aceitarEfeito);
    $("efeitoRecusar").addEventListener("click", recusarEfeito);
    $("dueloComecar").addEventListener("click", comecarDuelo);
    $("sintoniaEnviar").addEventListener("click", enviarSintonia);
    $("minhaMissaoBtn").addEventListener("click", () => { missaoAberta = !missaoAberta; if (estado) desenharSecretas(estado); });
    $("mmCumpri").addEventListener("click", pedirMissao);
    $("cmSim").addEventListener("click", () => julgarMissao(true));
    $("cmNao").addEventListener("click", () => julgarMissao(false));
    $("duplaVotos").addEventListener("click", ev => { const v = ev.target.dataset && ev.target.dataset.v; if (v) votarDupla(v); });
    $("sintoniaJulgar").addEventListener("click", ev => { const j = ev.target.dataset && ev.target.dataset.j; if (j) julgarSintonia(j); });
    $("dueloVotos").addEventListener("click", ev => { const v = ev.target.dataset && ev.target.dataset.v; if (v) votarDuelo(v); });
    $("pulosMax").addEventListener("change", mudarPulosMax);
    $("niveis").addEventListener("change", mudarNiveis);
    $("abrirCarta").addEventListener("click", abrirDialogo);
    iaCarta = painelIA("carta", () => ({ tipo: document.querySelector('input[name="tipoCarta"]:checked').value, nivel: $("nivelCarta").value }), c => {
      $("textoCarta").value = c.texto.slice(0, 280);
      contarTexto();
      const m = ["foto", "video", "audio"].includes(c.midia) ? c.midia : null;
      $("temMidia").checked = !!m;
      $("midiaCarta").hidden = !m;
      if (m) $("midiaCarta").value = m;
    });
    iaEnvelope = painelIA("env", () => ({ tipo: document.querySelector('input[name="envTipo"]:checked').value === "desafio" ? "desafio" : "ideia_mensagem", nivel: $("envNivel").value }), c => {
      $("envTexto").value = c.texto.slice(0, 500);
      $("envContador").textContent = `${$("envTexto").value.length}/500`;
    });
    $("formCarta").addEventListener("submit", salvarCarta);
    $("cancelarCarta").addEventListener("click", () => $("dlgCarta").close());
    $("textoCarta").addEventListener("input", contarTexto);
    $("temMidia").addEventListener("change", () => { $("midiaCarta").hidden = !$("temMidia").checked; });
    $("copiar").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(linkSala(codigo)); $("copiar").textContent = "Link copiado"; }
      catch (e) { $("copiar").textContent = "Copie da barra de endereço"; }
      setTimeout(() => { $("copiar").textContent = "Copiar link"; }, 2500);
    });

    // voltou para o app depois de um tempo? pega o estado mais novo
    document.addEventListener("visibilitychange", async () => {
      if (document.visibilityState !== "visible" || !codigo) return;
      try { const e = await buscarSala(codigo); if (e) aplicar(e, false); } catch (e) { }
    });

    // link com ?sala= e nome já salvo: entra direto
    if (salaUrl && nome) entrarSala(salaUrl);
  }

  // ============================================================================
  // Investigação — mistério cooperativo para dois
  // ============================================================================
  const invModoTeste = (() => {
    try {
      if (new URLSearchParams(location.search).get("teste") === "1") {
        sessionStorage.setItem("lp-inv-teste", "1");
        return true;
      }
      return sessionStorage.getItem("lp-inv-teste") === "1";
    } catch (e) {
      return new URLSearchParams(location.search).get("teste") === "1";
    }
  })();
  const INV_TEMAS = [
    ["todos", "Todos"],
    ["policial", "Policial"],
    ["misterio", "Mistério"],
    ["sombrio", "Sombrio"],
    ["fantasia", "Fantasia"],
    ["folclore", "Folclore"],
    ["futuro", "Futuro"]
  ];
  const INV_TEMA_NOME = {
    policial: "Policial", misterio: "Mistério", sombrio: "Sombrio",
    fantasia: "Fantasia", folclore: "Folclore", futuro: "Futuro"
  };
  const INV_FILTRO_SELOS = [
    ["todos", "Lenda e criaturas"],
    ["lenda", "Só lenda"],
    ["criaturas", "Só criaturas"]
  ];
  const INV_FORMATOS = [["todos", "Qualquer"], ["curto", "Curto"], ["medio", "Médio"], ["longo", "Longo"]];
  const INV_DIFS = [["todas", "Qualquer", 0], ["1", "Fácil", 1], ["2", "Média", 2], ["3", "Difícil", 3]];
  const INV_SELOS = { lenda: "Lenda", criaturas: "Criaturas", mundo: "Pelo mundo" };
  const INV_DOC_IC = {
    briefing: "file-text", depoimento: "file-text", laudo: "scroll-text",
    chat: "message-circle", email: "mail", registro: "file-text",
    extrato: "receipt", recibo: "receipt", folheto: "newspaper",
    aviso: "alert-circle", bilhete: "scroll", planta: "map",
    audio: "mic", foto: "camera"
  };
  const INV_DOC_NOME = {
    briefing: "Briefing", depoimento: "Depoimento", laudo: "Laudo",
    chat: "Conversa", email: "E-mail", registro: "Registro",
    extrato: "Extrato", recibo: "Recibo", folheto: "Folheto",
    aviso: "Aviso", bilhete: "Bilhete", planta: "Planta",
    audio: "Áudio", foto: "Foto"
  };

  const INV_STATUS = [
    ["todos", "Todos"],
    ["disponiveis", "Disponíveis"],
    ["andamento", "Em andamento"],
    ["novos", "Não iniciados"],
    ["concluidos", "Concluídos"]
  ];
  let invCasos = [];
  let invPartidas = [];
  let invProntos = null;             // Set de IDs com retratos completos (null = não carregou ainda)
  let invFiltroTema = "todos";
  let invFiltroSelo = "todos";
  let invFiltroFmt = "todos";
  let invFiltroDif = "todas";
  let invFiltroStatus = "todos";
  let invBusca = "";
  const invNormTxt = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  (function invLerFiltrosSalvos() {
    try {
      const f = JSON.parse(localStorage.getItem("lp-inv-filtros") || "{}");
      if (f && INV_TEMAS.some(x => x[0] === f.tema)) invFiltroTema = f.tema;
      if (invFiltroTema === "folclore" && f && INV_FILTRO_SELOS.some(x => x[0] === f.selo)) invFiltroSelo = f.selo;
      if (f && INV_FORMATOS.some(x => x[0] === f.fmt)) invFiltroFmt = f.fmt;
      if (f && INV_DIFS.some(x => x[0] === f.dif)) invFiltroDif = f.dif;
      if (f && INV_STATUS.some(x => x[0] === f.status)) invFiltroStatus = f.status;
    } catch (e) {}
  })();
  function invSalvarFiltros() {
    try {
      localStorage.setItem("lp-inv-filtros", JSON.stringify({
        tema: invFiltroTema,
        selo: invFiltroSelo,
        fmt: invFiltroFmt,
        dif: invFiltroDif,
        status: invFiltroStatus
      }));
    } catch (e) {}
  }
  let invCasoAtual = null;
  let invPartidaAtual = null;
  let invDossie = null;
  let invRelatorio = null;
  let invNotas = [];
  let invAba = "dossie";
  let invFiltroNota = "todas";
  let invTravasConhecidas = new Set();
  let invTimerContagem = null;
  let invTimerToast = null;
  let invDocAberto = null;
  let invCarregando = false;

  function aviso(texto) {
    if (!texto) return;
    try { mostrarAviso({ id: "inv-" + Date.now() + "-" + Math.random(), texto }, false); } catch (e) { }
    const v = $("vInvestigacao");
    if (!v) return;
    let bar = $("invToastBar");
    if (!bar) {
      bar = el("div", "inv-faixa-aviso");
      bar.id = "invToastBar";
      bar.setAttribute("role", "status");
      v.insertBefore(bar, $("invRaiz"));
    }
    bar.textContent = texto;
    bar.hidden = false;
    clearTimeout(invTimerToast);
    invTimerToast = setTimeout(() => { bar.hidden = true; }, 4000);
  }

  function invIcone(nome, tam = 20, cls = "") {
    const id = ICONES_CONHECIDOS.has((nome || "").trim()) ? nome.trim() : "sparkles";
    return icone(id, tam, cls);
  }

  let invWake = null;

  async function invManterTelaAcesa(ligar) {
    try {
      if (ligar && !invWake && navigator.wakeLock) {
        invWake = await navigator.wakeLock.request("screen");
        invWake.addEventListener("release", () => { invWake = null; });
      } else if (!ligar && invWake) {
        await invWake.release();
        invWake = null;
      }
    } catch (e) { }
  }

  function invNotificarParceiro(texto) {
    aviso(texto);
    try {
      const C = window.Capacitor;
      const LN = C && C.Plugins && C.Plugins.LocalNotifications;
      if (LN && typeof LN.schedule === "function") {
        LN.schedule({ notifications: [{ id: Math.floor(Date.now() % 100000), title: "Investigação", body: texto }] }).catch(() => { });
        return;
      }
      if ("Notification" in window && document.hidden && Notification.permission === "granted") {
        new Notification("Longe & Perto — Investigação", { body: texto });
      }
    } catch (e) { }
  }

  async function invGanharVales3Estrelas(row) {
    if (!row || row.estado !== "concluido" || row.estrelas !== 3 || row.caso === "teste-biscoito") return;
    if (!config || !config.fatura || !config.fatura.vales || !codigo) return;
    const pool = (valesModelos || []).filter(v => config.niveis[v.nivel]);
    if (!pool.length) return;
    const credores = row.um_celular ? [0, 1] : [eu];
    for (const c of credores) {
      if (!nomeDe(c)) continue;
      const chave = `inv-vale:${row.id}:${c}`;
      if (valesDados.has(chave)) continue;
      valesDados.add(chave);
      const v = pool[Math.floor(Math.random() * pool.length)];
      const { data, error } = await sb.from("cofre")
        .insert({ sala: codigo, carta: v.texto.slice(0, 280), nota: "Caso resolvido com 3 estrelas", autor: nomeDe(c).slice(0, 20), tipo: "vale", credor: c, minutos: v.minutos || null })
        .select("*").single();
      if (!error && data) juntarCofre(data);
    }
  }

  function invAplicarVisibilidade() {
    const semBateria = typeof bateriaAlguem === "function" && estado && bateriaAlguem(estado);
    const ativo = !(config && config.investigacao && config.investigacao.ativo === false) && !semBateria;
    if ($("atalhoInvestigacao")) $("atalhoInvestigacao").hidden = !ativo;
    if ($("jogoBtnInvWrap")) $("jogoBtnInvWrap").hidden = !ativo;
    if (!ativo && vista === "vInvestigacao") {
      invManterTelaAcesa(false);
      mostrarVista(estado && estado.fixa ? "casa" : "jogo");
    }
  }

  function invTrack(lendo) {
    if (!canal) return;
    try {
      canal.track({ jogador: eu, online_em: new Date().toISOString(), inv_lendo: lendo || null }).catch(() => { });
    } catch (e) { }
  }

  function invTextoPresenca() {
    if (!canal || !invPartidaAtual || invPartidaAtual.um_celular) return "";
    const st = canal.presenceState() || {};
    const lista = st[String(1 - eu)] || [];
    const lendo = lista.map(x => x && x.inv_lendo).find(x => x && x.inv === invPartidaAtual.id);
    if (!lendo) return "";
    return `${nomeDe(1 - eu)} está lendo: ${lendo.titulo}`;
  }

  function invPararContagem() {
    if (invTimerContagem) { clearInterval(invTimerContagem); invTimerContagem = null; }
  }

  function invPararFala() {
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (e) { }
  }

  let invAudiosCasoId = null;
  let invAudiosCaso = null;
  let invAudioAtivo = null;
  let invFalaAtiva = null;

  const INV_VOZ_PREF = ["natural", "neural", "online", "google", "francisca", "antonio", "luciana"];
  const INV_MESES_FALA = ["", "janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

  function invEscolherVozPt() {
    try {
      if (!("speechSynthesis" in window)) return null;
      const todas = window.speechSynthesis.getVoices() || [];
      let pts = todas.filter(v => (v.lang || "").toLowerCase().startsWith("pt-br"));
      if (!pts.length) pts = todas.filter(v => (v.lang || "").toLowerCase().startsWith("pt"));
      if (!pts.length) return null;
      try {
        const salva = localStorage.getItem("lp-inv-voz-pt");
        if (salva) {
          const achada = pts.find(v => (v.voiceURI || v.name) === salva);
          if (achada) return achada;
        }
      } catch (e) { }
      const score = v => {
        const nome = (v.name || "").toLowerCase();
        const idx = INV_VOZ_PREF.findIndex(p => nome.includes(p));
        return idx === -1 ? INV_VOZ_PREF.length : idx;
      };
      const melhor = pts.slice().sort((a, b) => score(a) - score(b))[0] || pts[0];
      try {
        if (melhor) localStorage.setItem("lp-inv-voz-pt", melhor.voiceURI || melhor.name || "");
      } catch (e) { }
      return melhor;
    } catch (e) { return null; }
  }

  try {
    if ("speechSynthesis" in window && typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", invEscolherVozPt);
    }
  } catch (e) { }

  function invParaFala(texto) {
    let t = String(texto || "").replace(/\u00a0/g, " ");
    t = t.replace(/\b(\d{1,2})h(\d{2})\b/g, "$1:$2");
    t = t.replace(/\b1h\b/g, "1 hora");
    t = t.replace(/\b(\d{1,2})h\b/g, "$1 horas");
    t = t.replace(/nº/gi, "número");
    t = t.replace(/\b([A-Za-z0-9_]+)\.(mp3|wav|mp4|mov)\b/gi, "$1 ponto $2");
    t = t.replace(/(^|[^A-Za-zÀ-ÿ])([A-ZÀ-Ý]{4,})(?![A-Za-zÀ-ÿ])/g, (_, pre, p) => pre + p.charAt(0) + p.slice(1).toLowerCase());
    t = t.replace(/\b(DE|DA|DO|DAS|DOS)\b/g, m => m.toLowerCase());
    t = t.replace(/\b(\d{1,2})\/(\d{1,2})\b(?!\/)/g, (m, d, mes) => {
      const n = Number(mes);
      return n >= 1 && n <= 12 ? `${Number(d)} de ${INV_MESES_FALA[n]}` : m;
    });
    t = t.replace(/ · /g, ", ").replace(/·/g, ",");
    t = t.replace(/[“”"]/g, "");
    return t.replace(/\s+/g, " ").trim();
  }

  function invQuebrarFrases(texto) {
    const limpo = invParaFala(texto);
    if (!limpo) return [];
    return limpo.replace(/([.!?…;])\s+/g, "$1\n").split(/\n+/).map(s => s.trim()).filter(Boolean);
  }

  function invPararAudio() {
    invPararFala();
    if (invFalaAtiva) {
      const f = invFalaAtiva;
      invFalaAtiva = null;
      f.tocando = false;
      if (typeof f.sincronizar === "function") f.sincronizar();
    }
    if (invAudioAtivo) {
      const ativo = invAudioAtivo;
      invAudioAtivo = null;
      try { ativo.audio.pause(); } catch (e) { }
      if (typeof ativo.sincronizar === "function") ativo.sincronizar();
    }
  }

  function invCriarPlayerFala(doc) {
    const wrap = el("div", "inv-audio-wrap");
    const bar = el("div", "inv-audio-player");

    function montarSemVoz() {
      bar.textContent = "";
      bar.appendChild(el("p", "inv-audio-aviso", "Este aparelho não tem voz em português"));
    }

    function montarComVoz() {
      bar.textContent = "";
      const textoBruto = doc.texto || (doc.mensagens || []).map(m => `${m.de}: ${m.texto}`).join(". ");
      const frases = invQuebrarFrases(textoBruto);
      const estadoFala = { tocando: false, idx: 0, sincronizar: null };

      const btnPlay = el("button", "inv-audio-play");
      btnPlay.type = "button";
      btnPlay.setAttribute("aria-label", "Tocar áudio");
      btnPlay.appendChild(invIcone("play", 18));

      const rotulo = el("span", "inv-audio-tempo", "Voz do aparelho");

      function sincronizar() {
        btnPlay.textContent = "";
        btnPlay.appendChild(invIcone(estadoFala.tocando ? "pause" : "play", 18));
        btnPlay.setAttribute("aria-label", estadoFala.tocando ? "Pausar áudio" : "Tocar áudio");
      }
      estadoFala.sincronizar = sincronizar;

      function falarProxima() {
        if (!estadoFala.tocando || invFalaAtiva !== estadoFala) return;
        if (estadoFala.idx >= frases.length) {
          estadoFala.tocando = false;
          estadoFala.idx = 0;
          invFalaAtiva = null;
          sincronizar();
          return;
        }
        const voz = invEscolherVozPt();
        const u = new SpeechSynthesisUtterance(frases[estadoFala.idx]);
        u.lang = (voz && voz.lang) || "pt-BR";
        if (voz) u.voice = voz;
        u.rate = 0.95;
        u.pitch = 1;
        u.onend = () => {
          if (!estadoFala.tocando || invFalaAtiva !== estadoFala) return;
          estadoFala.idx++;
          falarProxima();
        };
        u.onerror = () => {
          if (invFalaAtiva === estadoFala) invFalaAtiva = null;
          estadoFala.tocando = false;
          sincronizar();
        };
        try {
          window.speechSynthesis.speak(u);
        } catch (e) {
          if (invFalaAtiva === estadoFala) invFalaAtiva = null;
          estadoFala.tocando = false;
          sincronizar();
        }
      }

      btnPlay.addEventListener("click", () => {
        if (!frases.length) return;
        if (estadoFala.tocando) {
          estadoFala.tocando = false;
          if (invFalaAtiva === estadoFala) invFalaAtiva = null;
          invPararFala();
          sincronizar();
          return;
        }
        invPararAudio();
        estadoFala.tocando = true;
        invFalaAtiva = estadoFala;
        sincronizar();
        falarProxima();
      });

      bar.append(btnPlay, rotulo);
    }

    if (invEscolherVozPt()) {
      montarComVoz();
    } else {
      montarSemVoz();
      try {
        if ("speechSynthesis" in window && typeof window.speechSynthesis.addEventListener === "function") {
          const aoMudarVozes = () => {
            if (!wrap.isConnected) {
              window.speechSynthesis.removeEventListener("voiceschanged", aoMudarVozes);
              return;
            }
            if (invEscolherVozPt()) {
              window.speechSynthesis.removeEventListener("voiceschanged", aoMudarVozes);
              montarComVoz();
            }
          };
          window.speechSynthesis.addEventListener("voiceschanged", aoMudarVozes);
        }
      } catch (e) { }
    }

    wrap.appendChild(bar);
    return wrap;
  }

  async function invCarregarAudiosCaso(casoId) {
    if (!casoId || invAudiosCasoId === casoId) return;
    invAudiosCasoId = casoId;
    invAudiosCaso = { servico: null, docs: {} };
    try {
      const r = await fetch(`casos/${casoId}/audio/audios.json`, { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      if (d && typeof d === "object") {
        invAudiosCaso = {
          servico: d.servico || null,
          docs: (d.docs && typeof d.docs === "object") ? d.docs : {}
        };
      }
    } catch (e) { }
  }

  function invFmtTempo(seg) {
    if (!isFinite(seg) || seg < 0) return "0:00";
    const s = Math.floor(seg);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function invCriarPlayerMp3(casoId, doc, servico, onErro) {
    const wrap = el("div", "inv-audio-wrap");
    const bar = el("div", "inv-audio-player");

    const audio = document.createElement("audio");
    audio.preload = "none";
    audio.src = `casos/${casoId}/audio/${doc.id}.mp3`;

    const btnPlay = el("button", "inv-audio-play");
    btnPlay.type = "button";
    btnPlay.setAttribute("aria-label", "Tocar áudio");
    btnPlay.appendChild(invIcone("play", 18));

    const btnVoltar = el("button", "inv-audio-voltar");
    btnVoltar.type = "button";
    btnVoltar.setAttribute("aria-label", "Voltar 10 segundos");
    btnVoltar.appendChild(invIcone("rotate-ccw", 16));

    const range = document.createElement("input");
    range.type = "range";
    range.className = "inv-audio-progresso";
    range.min = "0";
    range.max = "1000";
    range.value = "0";
    range.setAttribute("aria-label", "Progresso do áudio");

    const tempo = el("span", "inv-audio-tempo", "0:00 / 0:00");

    const velocidades = [0.8, 1, 1.25];
    let idxVel = 1;
    const btnVel = el("button", "inv-audio-vel", "1×");
    btnVel.type = "button";
    btnVel.setAttribute("aria-label", "Velocidade de reprodução");

    let arrastando = false;

    function atualizarTempo() {
      const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      const cur = audio.currentTime || 0;
      const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
      if (!arrastando) {
        range.value = dur > 0 ? String(Math.round((cur / dur) * 1000)) : "0";
      }
      range.style.setProperty("--pct", `${pct}%`);
      tempo.textContent = `${invFmtTempo(cur)} / ${invFmtTempo(dur)}`;
    }

    function sincronizar() {
      const tocando = !audio.paused && !audio.ended;
      btnPlay.textContent = "";
      btnPlay.appendChild(invIcone(tocando ? "pause" : "play", 18));
      btnPlay.setAttribute("aria-label", tocando ? "Pausar áudio" : "Tocar áudio");
      atualizarTempo();
    }

    btnPlay.addEventListener("click", () => {
      if (!audio.paused && !audio.ended) {
        audio.pause();
        if (invAudioAtivo && invAudioAtivo.audio === audio) invAudioAtivo = null;
        sincronizar();
        return;
      }
      invPararAudio();
      audio.playbackRate = velocidades[idxVel];
      invAudioAtivo = { audio, sincronizar };
      audio.play().then(sincronizar).catch(() => {
        if (invAudioAtivo && invAudioAtivo.audio === audio) invAudioAtivo = null;
        sincronizar();
      });
    });

    btnVoltar.addEventListener("click", () => {
      audio.currentTime = Math.max(0, (audio.currentTime || 0) - 10);
      atualizarTempo();
    });

    range.addEventListener("input", () => {
      arrastando = true;
      const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      const pct = Number(range.value) / 10;
      range.style.setProperty("--pct", `${pct}%`);
      if (dur > 0) {
        tempo.textContent = `${invFmtTempo((Number(range.value) / 1000) * dur)} / ${invFmtTempo(dur)}`;
      }
    });
    range.addEventListener("change", () => {
      arrastando = false;
      const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      if (dur > 0) audio.currentTime = (Number(range.value) / 1000) * dur;
      atualizarTempo();
    });

    btnVel.addEventListener("click", () => {
      idxVel = (idxVel + 1) % velocidades.length;
      const v = velocidades[idxVel];
      audio.playbackRate = v;
      btnVel.textContent = String(v).replace(".", ",") + "×";
    });

    audio.addEventListener("loadedmetadata", atualizarTempo);
    audio.addEventListener("timeupdate", atualizarTempo);
    audio.addEventListener("play", sincronizar);
    audio.addEventListener("pause", sincronizar);
    audio.addEventListener("ended", () => {
      if (invAudioAtivo && invAudioAtivo.audio === audio) invAudioAtivo = null;
      sincronizar();
    });
    audio.addEventListener("error", () => {
      if (invAudioAtivo && invAudioAtivo.audio === audio) invAudioAtivo = null;
      if (typeof onErro === "function") onErro();
    });

    bar.append(btnPlay, btnVoltar, range, tempo, btnVel, audio);
    wrap.appendChild(bar);
    if (servico === "elevenlabs") {
      wrap.appendChild(el("p", "inv-audio-credito", "Vozes: ElevenLabs"));
    }
    return wrap;
  }

  function invTemVozPt() {
    try {
      if (!("speechSynthesis" in window)) return false;
      const vozes = window.speechSynthesis.getVoices() || [];
      return vozes.some(v => (v.lang || "").toLowerCase().startsWith("pt"));
    } catch (e) { return false; }
  }

  function invFormatarRestante(ateIso) {
    const ms = new Date(ateIso).getTime() - Date.now();
    if (ms <= 0) return "";
    const s = Math.ceil(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
  }

  async function invCarregarPrateleira() {
    if (!codigo) return;
    const [{ data: cData, error: cErr }, { data: pData, error: pErr }, prontosRes] = await Promise.all([
      sb.from("casos").select("id,titulo,icone,tema,selo,formato,minutos,dificuldade,sinopse,serie,capitulo,versao,n_suspeitos,n_docs,teste,ativo").eq("ativo", true).order("tema").order("id"),
      sb.from("investigacoes").select("*").eq("sala", codigo),
      fetch("casos/prontos.json", { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    if (!cErr && cData) invCasos = cData.filter(c => invModoTeste || !c.teste);
    if (!pErr && pData) invPartidas = pData;
    if (Array.isArray(prontosRes)) invProntos = new Set(prontosRes);
    invAtualizarResumoInicio();
  }

  function invAtualizarResumoInicio() {
    const elInfo = $("inicioInvInfo");
    if (!elInfo) return;
    const emAndamento = invPartidas.filter(p => p.estado === "investigando" || p.estado === "acusacao");
    const concluidos = invPartidas.filter(p => p.estado === "concluido");
    if (emAndamento.length) {
      const c = invCasos.find(x => x.id === emAndamento[0].caso);
      elInfo.textContent = c ? `Em andamento: ${c.titulo}` : `${emAndamento.length} caso em andamento`;
    } else if (concluidos.length) {
      elInfo.textContent = `${concluidos.length} ${concluidos.length === 1 ? "caso resolvido" : "casos resolvidos"}`;
    } else {
      elInfo.textContent = "Mistério cooperativo para dois";
    }
  }

  async function invAbrirTela() {
    if ($("invVoltarTexto")) $("invVoltarTexto").textContent = invCasoAtual ? "Casos" : (estado && estado.fixa ? "Início" : "Jogo");
    if (!invCasos.length && codigo) await invCarregarPrateleira();
    invRender();
  }

  async function invAbrirCaso(caso) {
    if (!codigo || invCarregando) return;
    invCarregando = true;
    try {
      let partida = invPartidas.find(p => p.caso === caso.id) || null;
      if (!partida) {
        const umCelular = !!(estado && estado.juntos && invEscolheuUmCelular);
        const { data: invId, error } = await sb.rpc("inv_iniciar", { p_sala: codigo, p_caso: caso.id, p_um_celular: umCelular });
        if (error) { aviso(error.message || "Não deu para iniciar o caso."); return; }
        const { data: pNova } = await sb.from("investigacoes").select("*").eq("id", invId).single();
        partida = pNova;
        if (partida) {
          invPartidas = invPartidas.filter(x => x.id !== partida.id).concat(partida);
        }
      }
      invCasoAtual = caso;
      invPartidaAtual = partida;
      if (invCasoParceiro && invCasoParceiro.casoId === caso.id) invCasoParceiro = null;
      if (window.LPCoreBroadcast && caso.id !== "teste-biscoito" && !caso.teste) {
        window.LPCoreBroadcast.enviar("inv_caso_aberto", {
          casoId: caso.id,
          titulo: caso.titulo,
          tema: caso.tema,
          minutos: caso.minutos,
          jogador: eu
        }, { throttleMs: 0 });
      }
      invAba = "dossie";
      invRelatorio = null;
      invDossie = null;
      invTravasConhecidas = new Set((partida && partida.travas_abertas) || []);
      await Promise.all([
        invCarregarEstadoCaso(),
        invCarregarAudiosCaso(caso.id),
        window.InvImersao ? window.InvImersao.conectarCaso(codigo, caso.id) : Promise.resolve(),
        window.InvFase2 ? window.InvFase2.conectarCaso(codigo, caso.id) : Promise.resolve()
      ]);
      invRender();
    } finally {
      invCarregando = false;
      invEscolheuUmCelular = false;
    }
  }

  let invEscolheuUmCelular = false;
  let invUltimoSorteadoId = null;
  let invCasoParceiro = null;

  if (window.LPCoreBroadcast && typeof window.LPCoreBroadcast.escutar === "function") {
    window.LPCoreBroadcast.escutar("inv_caso_aberto", dados => {
      if (!dados || !dados.casoId || dados.casoId === "teste-biscoito") return;
      if (Number(dados.jogador) === eu) return;
      if (invCasoAtual && invCasoAtual.id === dados.casoId) return;
      invCasoParceiro = {
        casoId: String(dados.casoId),
        titulo: String(dados.titulo || ""),
        tema: dados.tema || "",
        minutos: Number(dados.minutos || 0),
        jogador: Number(dados.jogador),
        ts: Date.now()
      };
      if (vista === "vInvestigacao" && !invCasoAtual) {
        if (window.LPSensorial) window.LPSensorial.vibrar("toque");
        invRender();
      }
    });
    window.LPCoreBroadcast.escutar("inv_caso_saiu", dados => {
      if (!dados || !dados.casoId) return;
      if (invCasoParceiro && invCasoParceiro.casoId === dados.casoId) {
        invCasoParceiro = null;
        if (vista === "vInvestigacao" && !invCasoAtual) invRender();
      }
    });
  }

  function invObterBannerAtivo() {
    if (invCasoParceiro && Date.now() - invCasoParceiro.ts < 30 * 60000) {
      const pParc = invPartidas.find(p => p.caso === invCasoParceiro.casoId);
      const encerrado = pParc && (pParc.estado === "concluido" || pParc.estado === "revelado");
      if (!encerrado) {
        const casoObj = invCasos.find(c => c.id === invCasoParceiro.casoId) || {
          id: invCasoParceiro.casoId,
          titulo: invCasoParceiro.titulo,
          tema: invCasoParceiro.tema,
          minutos: invCasoParceiro.minutos
        };
        const quem = nomeDe(invCasoParceiro.jogador) || "Parceiro";
        return {
          caso: casoObj,
          rotulo: `${quem} abriu um caso agora`,
          aoVivo: true
        };
      }
      invCasoParceiro = null;
    }

    const abertos = invPartidas
      .filter(p => (p.estado === "envelope" || p.estado === "investigando" || p.estado === "acusacao") && p.caso !== "teste-biscoito")
      .sort((a, b) => {
        const ta = Date.parse(a.atualizada_em || a.criada_em || "") || 0;
        const tb = Date.parse(b.atualizada_em || b.criada_em || "") || 0;
        return tb - ta;
      });
    for (const p of abertos) {
      const casoObj = invCasos.find(c => c.id === p.caso && !c.teste);
      if (casoObj) {
        return {
          caso: casoObj,
          rotulo: "Em andamento na sala",
          aoVivo: false
        };
      }
    }
    return null;
  }

  function invSortearDaLista(elegiveis) {
    if (!elegiveis || !elegiveis.length) return { caso: null, todosResolvidos: false };
    const naoResolvidos = elegiveis.filter(c => {
      const p = invPartidas.find(x => x.caso === c.id);
      return !(p && (p.estado === "concluido" || p.estado === "revelado"));
    });
    const todosResolvidos = naoResolvidos.length === 0;
    const base = todosResolvidos ? elegiveis : naoResolvidos;
    const pool = base.length > 1 && invUltimoSorteadoId
      ? base.filter(c => c.id !== invUltimoSorteadoId)
      : base;
    const escolhido = pool[Math.floor(Math.random() * pool.length)] || base[0];
    if (escolhido) invUltimoSorteadoId = escolhido.id;
    return { caso: escolhido, todosResolvidos, totalBase: base.length };
  }

  function invAbrirModalSorteio(elegiveis) {
    if (!elegiveis || !elegiveis.length) return;
    let dlg = $("dlgInvSorteio");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "dlgInvSorteio";
      dlg.className = "inv-sorteio-dlg";
      dlg.setAttribute("aria-labelledby", "invSorteioTitulo");
      document.body.appendChild(dlg);
    }

    const desenharSorteio = () => {
      if (window.LPSensorial) {
        window.LPSensorial.vibrar("toque");
        window.LPSensorial.som("clique");
      }
      const { caso, todosResolvidos, totalBase } = invSortearDaLista(elegiveis);
      if (!caso) return;
      dlg.textContent = "";

      const topo = el("div", "folha-topo");
      const h2 = el("h2", "", "Caso sorteado");
      h2.id = "invSorteioTitulo";
      const bFecharX = el("button", "folha-fechar");
      bFecharX.type = "button";
      bFecharX.setAttribute("aria-label", "Fechar");
      bFecharX.appendChild(invIcone("x", 20));
      bFecharX.addEventListener("click", () => dlg.close());
      topo.append(h2, bFecharX);
      dlg.appendChild(topo);

      if (todosResolvidos) {
        dlg.appendChild(el("p", "inv-sorteio-aviso", "Todos os casos deste filtro já foram resolvidos"));
      }

      const card = el("div", "inv-sorteio-card");
      const cardTopo = el("div", "inv-caso-topo");
      const icBox = el("div", "inv-caso-ic");
      icBox.appendChild(invIcone(caso.icone || "search", 20));
      const meta = el("div", "inv-caso-meta");
      const tLinha = el("div", "inv-caso-titulo-linha");
      tLinha.appendChild(el("h3", "inv-caso-titulo", caso.titulo));
      if (caso.selo && INV_SELOS[caso.selo]) {
        tLinha.appendChild(el("span", "inv-selo", INV_SELOS[caso.selo]));
      }
      meta.appendChild(tLinha);
      const chips = el("div", "inv-sorteio-meta");
      if (INV_TEMA_NOME[caso.tema]) chips.appendChild(el("span", "inv-sorteio-chip", INV_TEMA_NOME[caso.tema]));
      chips.appendChild(el("span", "inv-sorteio-chip", `~${caso.minutos} min`));
      chips.appendChild(el("span", "inv-sorteio-chip", `Dificuldade ${caso.dificuldade}/3`));
      meta.appendChild(chips);
      cardTopo.append(icBox, meta);
      card.appendChild(cardTopo);
      card.appendChild(el("p", "inv-sorteio-sinopse", caso.sinopse || ""));
      dlg.appendChild(card);

      const acoes = el("div", "inv-sorteio-acoes");
      const bAbrir = el("button", "primary", "Abrir caso");
      bAbrir.type = "button";
      bAbrir.addEventListener("click", () => {
        dlg.close();
        invAbrirCaso(caso);
      });
      const bOutro = el("button", "secondary inv-sorteio-outro");
      bOutro.type = "button";
      bOutro.disabled = totalBase <= 1;
      bOutro.append(invIcone("shuffle", 16), el("span", "", "Sortear outro"));
      bOutro.addEventListener("click", desenharSorteio);
      const bFechar = el("button", "linkbtn", "Fechar");
      bFechar.type = "button";
      bFechar.addEventListener("click", () => dlg.close());
      acoes.append(bAbrir, bOutro, bFechar);
      dlg.appendChild(acoes);
    };

    desenharSorteio();
    if (!dlg.open) dlg.showModal();
  }

  async function invCarregarEstadoCaso() {
    if (!invPartidaAtual || !codigo) return;
    const invId = invPartidaAtual.id;
    if (invCasoAtual && invAudiosCasoId !== invCasoAtual.id) {
      invCarregarAudiosCaso(invCasoAtual.id);
    }
    const [{ data: pRow }, { data: nRows }] = await Promise.all([
      sb.from("investigacoes").select("*").eq("id", invId).single(),
      sb.from("investigacoes_notas").select("*").eq("investigacao", invId).order("criada_em", { ascending: true })
    ]);
    if (pRow) {
      invPartidaAtual = pRow;
      invPartidas = invPartidas.filter(x => x.id !== pRow.id).concat(pRow);
    }
    if (nRows) invNotas = nRows;

    if (invPartidaAtual.estado === "investigando" || invPartidaAtual.estado === "acusacao") {
      const { data: dData, error: dErr } = await sb.rpc("inv_dossie", { p_sala: codigo, p_inv: invId, p_jogador: eu });
      if (!dErr && dData) {
        const abertas = (dData.travas || []).filter(t => t.aberta).map(t => t.id);
        const novas = abertas.filter(id => !invTravasConhecidas.has(id));
        if (invTravasConhecidas.size > 0 && novas.length > 0) {
          aviso("Novas provas chegaram ao dossiê.");
        }
        abertas.forEach(id => invTravasConhecidas.add(id));
        invDossie = dData;
      }
    } else if (invPartidaAtual.estado === "concluido" || invPartidaAtual.estado === "revelado") {
      const { data: rData, error: rErr } = await sb.rpc("inv_relatorio", { p_sala: codigo, p_inv: invId });
      if (!rErr && rData) invRelatorio = rData;
      if (invPartidaAtual.estado === "concluido") {
        verificarConquistas();
        invGanharVales3Estrelas(invPartidaAtual);
      }
    }
  }

  async function invReceberPartida(tipo, row) {
    if (!row) return;
    const antes = invPartidas.find(p => p.id === row.id) || null;
    if (tipo === "DELETE") {
      invPartidas = invPartidas.filter(p => p.id !== row.id);
      if (invPartidaAtual && invPartidaAtual.id === row.id) {
        invPartidaAtual = null;
        invDossie = null;
        invRelatorio = null;
        invNotas = [];
        invCasoAtual = null;
        aviso("A partida foi reiniciada.");
        if (vista === "vInvestigacao") invRender();
      }
      invAtualizarResumoInicio();
      return;
    }
    invPartidas = invPartidas.filter(p => p.id !== row.id).concat(row);
    invAtualizarResumoInicio();

    if (!row.um_celular) {
      if (row.estado === "envelope" && row.abriu && row.abriu[1 - eu] && !row.abriu[eu] && (!antes || !antes.abriu || !antes.abriu[1 - eu])) {
        invNotificarParceiro(`${nomeDe(1 - eu)} abriu um caso. Seu envelope está esperando.`);
      } else if (row.estado === "acusacao" && row.proposta && row.proposta.por !== eu && (!antes || antes.estado !== "acusacao")) {
        invNotificarParceiro(`${nomeDe(1 - eu)} fez uma acusação e precisa da sua assinatura.`);
      } else if (antes && Array.isArray(row.travas_abertas) && Array.isArray(antes.travas_abertas) && row.travas_abertas.length > antes.travas_abertas.length) {
        invNotificarParceiro("Uma prova foi destrancada.");
      }
    }
    if (row.estado === "concluido" && (!antes || antes.estado !== "concluido")) {
      verificarConquistas();
      invGanharVales3Estrelas(row);
    }

    if (invPartidaAtual && invPartidaAtual.id === row.id) {
      invPartidaAtual = row;
      await invCarregarEstadoCaso();
      if (vista === "vInvestigacao") invRender();
    } else if (vista === "vInvestigacao" && !invCasoAtual) {
      invRender();
    }
  }

  function invReceberNota(tipo, row) {
    if (!row || !invPartidaAtual) return;
    if (tipo === "DELETE") {
      invNotas = invNotas.filter(n => n.id !== row.id);
      if (vista === "vInvestigacao" && invCasoAtual) invRender();
      return;
    }
    if (row.investigacao !== invPartidaAtual.id) return;
    const idx = invNotas.findIndex(n => n.id === row.id);
    if (idx >= 0) invNotas[idx] = row;
    else invNotas.push(row);
    if (vista === "vInvestigacao" && invCasoAtual) invRender();
  }

  function invRender() {
    invPararContagem();
    invManterTelaAcesa(vista === "vInvestigacao" && !!invCasoAtual);
    const raiz = $("invRaiz");
    if (!raiz) return;
    raiz.textContent = "";
    if ($("invVoltarTexto")) $("invVoltarTexto").textContent = invCasoAtual ? "Casos" : (estado && estado.fixa ? "Início" : "Jogo");

    if (!invCasoAtual || !invPartidaAtual) {
      invRenderPrateleira(raiz);
      return;
    }
    invRenderCaso(raiz);
  }

  function invRenderPrateleira(raiz) {
    const cab = el("div", "inv-cab");
    const cabLinha = el("div", "inv-cab-linha");
    cabLinha.appendChild(el("h2", "inv-titulo", "Investigação"));
    if (window.InvFase2) {
      cabLinha.appendChild(window.InvFase2.criarBotaoArquivoCasal(invCasos, invPartidas));
    }
    cab.appendChild(cabLinha);
    cab.appendChild(el("p", "inv-sub", "Cada um abre seu envelope no celular e vocês cruzam as pistas pela conversa."));
    raiz.appendChild(cab);

    // Banner de acesso rápido (caso aberto pelo parceiro ou em andamento na sala)
    const bannerInfo = invObterBannerAtivo();
    if (bannerInfo && bannerInfo.caso) {
      const bc = bannerInfo.caso;
      const banner = el("div", "inv-ativo-banner" + (bannerInfo.aoVivo ? " ao-vivo" : ""));
      const bTxt = el("div", "inv-ativo-txt");
      bTxt.appendChild(el("span", "inv-ativo-rotulo", bannerInfo.rotulo));
      bTxt.appendChild(el("strong", "inv-ativo-titulo", bc.titulo || bc.id));
      const partesMeta = [];
      if (bc.tema && INV_TEMA_NOME[bc.tema]) partesMeta.push(INV_TEMA_NOME[bc.tema]);
      if (bc.minutos) partesMeta.push(`~${bc.minutos} min`);
      if (partesMeta.length) bTxt.appendChild(el("span", "inv-ativo-meta", partesMeta.join(" · ")));
      const bEntrar = el("button", "primary inv-ativo-btn", "Entrar no caso");
      bEntrar.type = "button";
      bEntrar.addEventListener("click", () => invAbrirCaso(bc));
      banner.append(bTxt, bEntrar);
      raiz.appendChild(banner);
    }

    // Filtros
    const filtros = el("div", "inv-filtros");

    // 0. Barra de pesquisa
    const buscaWrap = el("div", "inv-busca-wrap");
    const buscaIc = el("span", "inv-busca-ic");
    buscaIc.appendChild(invIcone("search", 16));
    const inpBusca = document.createElement("input");
    inpBusca.type = "search";
    inpBusca.name = "invBusca";
    inpBusca.className = "inv-busca-input";
    inpBusca.placeholder = "Buscar caso por título ou sinopse…";
    inpBusca.value = invBusca;
    inpBusca.setAttribute("aria-label", "Buscar caso");
    const btnLimparBusca = el("button", "inv-busca-limpar");
    btnLimparBusca.type = "button";
    btnLimparBusca.setAttribute("aria-label", "Limpar busca");
    btnLimparBusca.appendChild(invIcone("x", 16));
    btnLimparBusca.hidden = !invBusca;
    buscaWrap.append(buscaIc, inpBusca, btnLimparBusca);
    filtros.appendChild(buscaWrap);

    // 1. Tipo (+ Selo quando Folclore)
    const bTipo = el("div", "inv-filtro-bloco");
    bTipo.appendChild(el("p", "inv-filtro-rotulo", "Tipo"));
    const abasTema = el("div", "inv-tema-abas");
    abasTema.setAttribute("role", "group");
    abasTema.setAttribute("aria-label", "Tipo");
    INV_TEMAS.forEach(([val, rot]) => {
      const b = el("button", "inv-tab-btn", rot);
      b.type = "button";
      b.setAttribute("aria-pressed", invFiltroTema === val ? "true" : "false");
      b.addEventListener("click", () => {
        invFiltroTema = val;
        if (val !== "folclore") invFiltroSelo = "todos";
        invSalvarFiltros();
        invRender();
      });
      abasTema.appendChild(b);
    });
    bTipo.appendChild(abasTema);

    if (invFiltroTema === "folclore") {
      const abasSelo = el("div", "inv-tema-abas");
      abasSelo.setAttribute("role", "group");
      abasSelo.setAttribute("aria-label", "Selo de Folclore");
      INV_FILTRO_SELOS.forEach(([val, rot]) => {
        const b = el("button", "inv-tab-btn", rot);
        b.type = "button";
        b.setAttribute("aria-pressed", invFiltroSelo === val ? "true" : "false");
        b.addEventListener("click", () => {
          invFiltroSelo = val;
          invSalvarFiltros();
          invRender();
        });
        abasSelo.appendChild(b);
      });
      bTipo.appendChild(abasSelo);
    }
    filtros.appendChild(bTipo);

    // 2. Duração (controle segmentado)
    const bDur = el("div", "inv-filtro-bloco");
    bDur.appendChild(el("p", "inv-filtro-rotulo", "Duração"));
    const segDur = el("div", "inv-seg");
    segDur.setAttribute("role", "group");
    segDur.setAttribute("aria-label", "Duração");
    INV_FORMATOS.forEach(([val, rot]) => {
      const b = el("button", "inv-seg-btn", rot);
      b.type = "button";
      b.setAttribute("aria-pressed", invFiltroFmt === val ? "true" : "false");
      b.addEventListener("click", () => {
        invFiltroFmt = val;
        invSalvarFiltros();
        invRender();
      });
      segDur.appendChild(b);
    });
    bDur.appendChild(segDur);
    filtros.appendChild(bDur);

    // 3. Dificuldade (controle segmentado com 3 barrinhas)
    const bDif = el("div", "inv-filtro-bloco");
    bDif.appendChild(el("p", "inv-filtro-rotulo", "Dificuldade"));
    const segDif = el("div", "inv-seg");
    segDif.setAttribute("role", "group");
    segDif.setAttribute("aria-label", "Dificuldade");
    INV_DIFS.forEach(([val, rot, nBarras]) => {
      const b = el("button", "inv-seg-btn");
      b.type = "button";
      b.setAttribute("aria-pressed", invFiltroDif === val ? "true" : "false");
      if (nBarras > 0) {
        const bw = el("span", "inv-seg-barras");
        bw.setAttribute("aria-hidden", "true");
        for (let i = 1; i <= 3; i++) {
          bw.appendChild(el("span", "inv-seg-barra" + (i <= nBarras ? " ativo" : "")));
        }
        b.appendChild(bw);
      }
      b.appendChild(el("span", "", rot));
      b.addEventListener("click", () => {
        invFiltroDif = val;
        invSalvarFiltros();
        invRender();
      });
      segDif.appendChild(b);
    });
    bDif.appendChild(segDif);
    filtros.appendChild(bDif);

    // 4. Situação
    const bStatus = el("div", "inv-filtro-bloco");
    bStatus.appendChild(el("p", "inv-filtro-rotulo", "Situação"));
    const abasStatus = el("div", "inv-tema-abas");
    abasStatus.setAttribute("role", "group");
    abasStatus.setAttribute("aria-label", "Situação");
    INV_STATUS.forEach(([val, rot]) => {
      const b = el("button", "inv-tab-btn", rot);
      b.type = "button";
      b.setAttribute("aria-pressed", invFiltroStatus === val ? "true" : "false");
      b.addEventListener("click", () => {
        invFiltroStatus = val;
        invSalvarFiltros();
        invRender();
      });
      abasStatus.appendChild(b);
    });
    bStatus.appendChild(abasStatus);
    filtros.appendChild(bStatus);

    const resLinha = el("div", "inv-resultado-linha");
    filtros.appendChild(resLinha);
    raiz.appendChild(filtros);

    // Lista de casos (atualizada separadamente para não perder foco ao digitar)
    const lista = el("div", "inv-casos-lista");
    raiz.appendChild(lista);

    const renderLista = () => {
      const q = invNormTxt(invBusca);
      const filtrados = invCasos.filter(c => {
        if (invFiltroTema !== "todos" && c.tema !== invFiltroTema) return false;
        if (invFiltroTema === "folclore" && invFiltroSelo !== "todos" && c.selo !== invFiltroSelo) return false;
        if (invFiltroFmt !== "todos" && c.formato !== invFiltroFmt) return false;
        if (invFiltroDif !== "todas" && String(c.dificuldade) !== invFiltroDif) return false;
        const p = invPartidas.find(x => x.caso === c.id);
        const bloq = !p && !c.teste && invProntos !== null && !invProntos.has(c.id);
        if (invFiltroStatus === "disponiveis" && bloq) return false;
        if (invFiltroStatus === "andamento" && !(p && (p.estado === "envelope" || p.estado === "investigando" || p.estado === "acusacao"))) return false;
        if (invFiltroStatus === "novos" && (p || bloq)) return false;
        if (invFiltroStatus === "concluidos" && !(p && (p.estado === "concluido" || p.estado === "revelado"))) return false;
        if (q) {
          const hay = invNormTxt(c.titulo + " " + c.sinopse + " " + (INV_TEMA_NOME[c.tema] || ""));
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const elegiveisSorteio = filtrados.filter(c => {
        if (c.id === "teste-biscoito" || c.teste) return false;
        const p = invPartidas.find(x => x.caso === c.id);
        const bloq = !p && invProntos !== null && !invProntos.has(c.id);
        return !bloq;
      });

      resLinha.textContent = "";
      const resEsq = el("div", "inv-resultado-esq");
      resEsq.appendChild(el("span", "", `${filtrados.length} ${filtrados.length === 1 ? "caso" : "casos"}`));
      const temFiltro = invFiltroTema !== "todos" || invFiltroSelo !== "todos" || invFiltroFmt !== "todos" || invFiltroDif !== "todas" || invFiltroStatus !== "todos" || !!invBusca;
      if (temFiltro) {
        const btnLimpar = el("button", "linkbtn", "Limpar filtros");
        btnLimpar.type = "button";
        btnLimpar.addEventListener("click", () => {
          invFiltroTema = "todos";
          invFiltroSelo = "todos";
          invFiltroFmt = "todos";
          invFiltroDif = "todas";
          invFiltroStatus = "todos";
          invBusca = "";
          invSalvarFiltros();
          invRender();
        });
        resEsq.appendChild(btnLimpar);
      }
      const btnSortear = el("button", "secondary inv-sorteio-btn");
      btnSortear.type = "button";
      btnSortear.disabled = elegiveisSorteio.length === 0;
      btnSortear.append(invIcone("shuffle", 16), el("span", "", "Sortear caso"));
      btnSortear.addEventListener("click", () => invAbrirModalSorteio(elegiveisSorteio));
      resLinha.append(resEsq, btnSortear);

      lista.textContent = "";
      if (!filtrados.length) {
        lista.appendChild(el("p", "inv-sub", "Nenhum caso encontrado com esses filtros."));
        return;
      }

      filtrados.forEach(c => {
      const p = invPartidas.find(x => x.caso === c.id);
      const bloqueado = !p && !c.teste && invProntos !== null && !invProntos.has(c.id);
      const card = el("div", "inv-caso-card" + (bloqueado ? " bloqueado" : ""));
      if (!bloqueado) {
        card.setAttribute("role", "button");
        card.tabIndex = 0;
      } else {
        card.setAttribute("aria-disabled", "true");
      }

      const topo = el("div", "inv-caso-topo");
      const icBox = el("div", "inv-caso-ic");
      icBox.appendChild(invIcone(bloqueado ? "lock" : c.icone, 20));
      topo.appendChild(icBox);

      const meta = el("div", "inv-caso-meta");
      const tLinha = el("div", "inv-caso-titulo-linha");
      tLinha.appendChild(el("h3", "inv-caso-titulo", c.titulo));
      if (c.selo && INV_SELOS[c.selo]) {
        tLinha.appendChild(el("span", "inv-selo", INV_SELOS[c.selo]));
      }
      meta.appendChild(tLinha);
      meta.appendChild(el("p", "inv-caso-sinopse", c.sinopse));
      topo.appendChild(meta);
      card.appendChild(topo);

      const rodape = el("div", "inv-caso-rodape");
      const info = el("div", "inv-caso-info");
      if (INV_TEMA_NOME[c.tema]) info.appendChild(el("span", "", INV_TEMA_NOME[c.tema]));
      info.appendChild(el("span", "", `~${c.minutos} min`));
      const difWrap = el("span", "inv-dif-tracos");
      difWrap.setAttribute("aria-label", `Dificuldade ${c.dificuldade} de 3`);
      for (let i = 1; i <= 3; i++) {
        difWrap.appendChild(el("span", "inv-dif-traco" + (i <= c.dificuldade ? " ativo" : "")));
      }
      info.appendChild(difWrap);
      rodape.appendChild(info);

      if (bloqueado) {
        const bl = el("span", "inv-status-pill");
        bl.appendChild(invIcone("lock", 12));
        bl.appendChild(el("span", "", "Em breve · gerando retratos"));
        rodape.appendChild(bl);
      } else if (!p) {
        rodape.appendChild(el("span", "inv-status-pill", "Novo"));
      } else if (p.estado === "envelope") {
        rodape.appendChild(el("span", "inv-status-pill", "Envelope fechado"));
      } else if (p.estado === "investigando" || p.estado === "acusacao") {
        const l0 = (p.lidos && p.lidos["0"]) || [];
        const l1 = (p.lidos && p.lidos["1"]) || [];
        const uniao = new Set([...l0, ...l1]).size;
        rodape.appendChild(el("span", "inv-status-pill", `Vocês leram ${uniao} de ${c.n_docs}`));
      } else if (p.estado === "concluido") {
        const st = el("span", "inv-status-pill gold");
        for (let i = 0; i < (p.estrelas || 0); i++) st.appendChild(invIcone("star", 14));
        st.appendChild(el("span", "", "Concluído"));
        rodape.appendChild(st);
      } else if (p.estado === "revelado") {
        rodape.appendChild(el("span", "inv-status-pill", "Revelado"));
      }
      card.appendChild(rodape);

      // Modo um celular só no modo Juntos (quando o caso ainda não começou)
      if (bloqueado) {
        card.addEventListener("click", () => aviso("Este caso será liberado assim que os retratos terminarem de ser gerados."));
      } else if (!p && estado && estado.juntos) {
        const rowJ = el("div", "row");
        const btnDois = el("button", "primary", "Dois celulares");
        btnDois.type = "button";
        btnDois.addEventListener("click", ev => { ev.stopPropagation(); invEscolheuUmCelular = false; invAbrirCaso(c); });
        const btnUm = el("button", "secondary", "Jogar num celular só");
        btnUm.type = "button";
        btnUm.addEventListener("click", ev => { ev.stopPropagation(); invEscolheuUmCelular = true; invAbrirCaso(c); });
        rowJ.append(btnDois, btnUm);
        card.appendChild(rowJ);
      } else {
        card.addEventListener("click", () => { invEscolheuUmCelular = false; invAbrirCaso(c); });
        card.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); invEscolheuUmCelular = false; invAbrirCaso(c); } });
      }
      lista.appendChild(card);
    });
    };

    inpBusca.addEventListener("input", () => {
      invBusca = inpBusca.value;
      btnLimparBusca.hidden = !invBusca;
      renderLista();
    });
    btnLimparBusca.addEventListener("click", () => {
      invBusca = "";
      inpBusca.value = "";
      btnLimparBusca.hidden = true;
      renderLista();
      inpBusca.focus();
    });
    renderLista();
  }

  function invRenderCaso(raiz) {
    const c = invCasoAtual;
    const p = invPartidaAtual;

    const cab = el("div", "inv-cab");
    const cabLinha = el("div", "inv-cab-linha");
    cabLinha.appendChild(el("h2", "inv-titulo", c.titulo));
    if (p.um_celular) cabLinha.appendChild(el("span", "inv-status-pill", "Um celular"));
    if (window.InvImersao && (p.estado === "investigando" || p.estado === "acusacao")) {
      const cabAcoes = el("div", "inv-cab-acoes");
      const docsDig = ((invDossie && invDossie.docs) || []).some(d => window.InvImersao.ehDocumentoDigital(d));
      const travaCel = ((invDossie && invDossie.travas) || []).find(t => !t.aberta && window.InvImersao.ehTravaCelular(t));
      if (docsDig || travaCel) {
        const btnCelCab = el("button", "secondary inv-btn-delegado");
        btnCelCab.type = "button";
        btnCelCab.append(invIcone("smartphone", 16), el("span", "", "Celular"));
        btnCelCab.addEventListener("click", () => window.InvImersao.abrirCelularSuspeito({ trava: travaCel || null }));
        cabAcoes.appendChild(btnCelCab);
      }
      if (window.InvFase2) {
        cabAcoes.appendChild(window.InvFase2.criarBotaoInterrogar(null, true));
      }
      cabAcoes.appendChild(window.InvImersao.criarBotaoDelegado());
      if (window.InvFase2) {
        cabAcoes.appendChild(window.InvFase2.criarControlesSom(c.tema));
      }
      cabLinha.appendChild(cabAcoes);
    }
    cab.appendChild(cabLinha);
    cab.appendChild(el("p", "inv-sub", c.sinopse));
    raiz.appendChild(cab);

    // Aviso de versão corrigida
    if (p.versao !== c.versao) {
      const av = el("div", "inv-faixa-aviso");
      av.appendChild(el("span", "", "Este caso foi corrigido desde o início da partida."));
      const btnRec = el("button", "secondary", "Recomeçar");
      btnRec.type = "button";
      btnRec.addEventListener("click", invPedirReinicio);
      av.appendChild(btnRec);
      raiz.appendChild(av);
    }

    // Estado: envelope
    if (p.estado === "envelope") {
      invRenderEnvelope(raiz, c, p);
      return;
    }

    // Estado: concluido ou revelado
    if (p.estado === "concluido" || p.estado === "revelado") {
      invRenderRelatorio(raiz, c, p);
      return;
    }

    // Presença do parceiro
    const txtPres = invTextoPresenca();
    if (txtPres) {
      const faixa = el("div", "inv-faixa-presenca");
      faixa.appendChild(avatarEl(1 - eu, "mini"));
      faixa.appendChild(el("span", "inv-pres-txt", txtPres));
      raiz.appendChild(faixa);
    }

    // Abas
    const abas = el("div", "inv-abas");
    abas.setAttribute("role", "tablist");
    [
      ["dossie", "folder", "Dossiê"],
      ["suspeitos", "users", "Suspeitos"],
      ["quadro", "pin", "Quadro"],
      ["linha", "clock", "Linha"],
      ["caso", "scale", "Caso"]
    ].forEach(([id, ic, rot]) => {
      const b = el("button", "inv-aba-btn");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", invAba === id ? "true" : "false");
      b.appendChild(invIcone(ic, 18));
      b.appendChild(el("span", "", rot));
      b.addEventListener("click", () => { invPararAudio(); invAba = id; invRender(); });
      abas.appendChild(b);
    });
    raiz.appendChild(abas);

    if (invAba === "dossie") invRenderAbaDossie(raiz, p);
    else if (invAba === "suspeitos") invRenderAbaSuspeitos(raiz, p);
    else if (invAba === "quadro") invRenderAbaQuadro(raiz, p);
    else if (invAba === "linha" && window.InvFase2) window.InvFase2.renderizarLinhaTempo(raiz, { dossie: invDossie });
    else invRenderAbaCaso(raiz, p);
  }

  function invRenderEnvelope(raiz, c, p) {
    const box = el("div", "inv-card inv-card-destaque");
    const euAbri = !!(p.abriu && p.abriu[eu]);
    const outroAbri = !!(p.abriu && p.abriu[1 - eu]);

    if (!euAbri) {
      box.appendChild(el("h3", "inv-caso-titulo", "Seu envelope está pronto"));
      box.appendChild(el("p", "inv-sub", p.um_celular
        ? "Todos os documentos serão abertos neste celular."
        : "Cada um recebe pistas diferentes. A investigação começa quando os dois abrirem."));
      const btn = el("button", "primary", "Abrir meu envelope");
      btn.type = "button";
      btn.addEventListener("click", async () => {
        const { error } = await sb.rpc("inv_abrir", { p_sala: codigo, p_inv: p.id, p_jogador: eu });
        if (error) { aviso(error.message || "Erro ao abrir envelope."); return; }
        await invCarregarEstadoCaso();
        invRender();
      });
      box.appendChild(btn);
    } else {
      box.appendChild(el("h3", "inv-caso-titulo", `Esperando ${nomeDe(1 - eu)} abrir o envelope`));
      box.appendChild(el("p", "inv-sub", outroAbri ? "Carregando dossiê..." : "Assim que a outra pessoa abrir, os documentos aparecem."));
      if (!estado || !estado.jogadores || !estado.jogadores[1]) {
        const wa = el("a", "secondary", "Convidar no WhatsApp");
        wa.href = "https://wa.me/?text=" + encodeURIComponent(`Bora investigar "${c.titulo}" no Longe & Perto? Entra na sala ${codigo}: ${linkSala(codigo)}`);
        wa.target = "_blank";
        wa.rel = "noopener";
        box.appendChild(wa);
      }
    }
    raiz.appendChild(box);
    if (window.InvFase2) {
      window.InvFase2.renderizarCartaoDossie(raiz, p, c);
    }
  }

  function invRenderAbaDossie(raiz, p) {
    if (!invDossie) { raiz.appendChild(el("p", "inv-sub", "Carregando dossiê...")); return; }
    const docs = invDossie.docs || [];
    const lidosEu = new Set((p.lidos && p.lidos[String(eu)]) || []);

    const briefing = docs.find(d => d.tipo === "briefing");
    const meuPac = invDossie.meu_envelope;
    const paraAmbos = docs.filter(d => d.id !== (briefing && briefing.id) && (!d.exclusivo || (meuPac && d.para !== meuPac)));
    const meuEnv = docs.filter(d => d.exclusivo && (!meuPac || d.para === meuPac));
    const travas = invDossie.travas || [];
    const doParceiro = invDossie.do_parceiro || [];

    if (briefing) {
      const grp = el("div", "inv-grupo");
      grp.appendChild(el("p", "inv-grupo-titulo", "Briefing"));
      grp.appendChild(invCriarItemDoc(briefing, lidosEu.has(briefing.id)));
      raiz.appendChild(grp);
    }

    if (paraAmbos.length) {
      const grp = el("div", "inv-grupo");
      grp.appendChild(el("p", "inv-grupo-titulo", p.um_celular ? "Documentos" : "Para os dois"));
      paraAmbos.forEach(d => grp.appendChild(invCriarItemDoc(d, lidosEu.has(d.id))));
      raiz.appendChild(grp);
    }

    if (meuEnv.length) {
      const grp = el("div", "inv-grupo");
      grp.appendChild(el("p", "inv-grupo-titulo", "Meu envelope"));
      meuEnv.forEach(d => grp.appendChild(invCriarItemDoc(d, lidosEu.has(d.id))));
      raiz.appendChild(grp);
    }

    const travasPendentes = travas.filter(t => !t.aberta);
    if (travasPendentes.length) {
      const grp = el("div", "inv-grupo");
      grp.appendChild(el("p", "inv-grupo-titulo", "Provas trancadas e objetivos"));
      travasPendentes.forEach(t => {
        const rest = t.bloqueada_ate ? invFormatarRestante(t.bloqueada_ate) : "";
        const aoAbrir = () => {
          if (window.InvImersao && window.InvImersao.ehTravaCelular(t)) {
            window.InvImersao.abrirCelularSuspeito({ trava: t });
          } else {
            invAbrirTrava(t);
          }
        };
        if (window.LPCoreEstado) {
    window.LPCoreEstado.vincular({
      getSb: () => sb,
      getSala: () => codigo,
      getEu: () => eu,
      getEstado: () => estado,
      getConfig: () => config,
      juntos: () => juntos(),
      parceiroOnline: () => presencaPronta && presentes.has(String(1 - eu)),
      permitido: (rec, nv) => permitido(rec, nv),
      euNome: () => nomeDe(eu),
      outroNome: () => nomeDe(1 - eu)
    });
  }

  if (window.LPSensorial) {
    const atualizarSensorialUI = () => {
      const bHap = $("btnPrefHaptica");
      const bSom = $("btnPrefSom");
      if (bHap) {
        const on = window.LPSensorial.hapticaAtiva();
        bHap.setAttribute("aria-pressed", on ? "true" : "false");
        bHap.textContent = on ? "Ligada" : "Desligada";
      }
      if (bSom) {
        const on = window.LPSensorial.somAtivo();
        bSom.setAttribute("aria-pressed", on ? "true" : "false");
        bSom.textContent = on ? "Ligado" : "Desligado";
      }
    };
    atualizarSensorialUI();
    if ($("btnPrefHaptica")) {
      $("btnPrefHaptica").addEventListener("click", () => {
        window.LPSensorial.setHaptica(!window.LPSensorial.hapticaAtiva());
        atualizarSensorialUI();
      });
    }
    if ($("btnPrefSom")) {
      $("btnPrefSom").addEventListener("click", () => {
        window.LPSensorial.setSom(!window.LPSensorial.somAtivo());
        atualizarSensorialUI();
      });
    }
    ["dlgInvDoc", "dlgInvTrava", "dlgInvNota", "dlgInvAcusacao"].forEach(id => {
      if ($(id)) window.LPSensorial.ativarArrasteFechar($(id));
    });
  }

  if (window.LPPresencaVD && $("wheel")) {
    window.LPPresencaVD.ativarRoletaFisica({
      wheelEl: $("wheel"),
      ponteiraEl: $("ponteira"),
      segmentos: SEGMENTOS,
      podeGirar: () => !!(estado && !girando && estado.vez === eu && !estado.carta && estado.vencedor === null && !estado.enredo && !bateriaAlguem(estado)),
      getRotacao: () => rotacao,
      setRotacao: g => { rotacao = g; },
      onDispararGiro: () => girar()
    });
  }

  if (window.InvImersao) {
          grp.appendChild(window.InvImersao.criarCartaoEnvelopeLacrado(t, rest, aoAbrir));
        } else {
          const item = el("button", "inv-doc-item");
          item.type = "button";
          const ic = el("span", "inv-doc-ic");
          ic.appendChild(invIcone(t.formato === "escolha" ? "target" : "lock", 18));
          item.appendChild(ic);
          const txt = el("div", "inv-doc-txt");
          txt.appendChild(el("span", "inv-doc-titulo", t.formato === "escolha" ? `Objetivo: ${t.titulo}` : t.titulo));
          txt.appendChild(el("span", "inv-doc-meta", t.descricao || ""));
          item.appendChild(txt);
          item.appendChild(el("span", "inv-doc-badge", rest ? `Bloqueado (${rest})` : "Abrir"));
          item.addEventListener("click", aoAbrir);
          grp.appendChild(item);
        }
      });
      raiz.appendChild(grp);
    }

    if (doParceiro.length && !p.um_celular) {
      const grp = el("div", "inv-grupo");
      grp.appendChild(el("p", "inv-grupo-titulo", `Com ${nomeDe(1 - eu)}`));
      doParceiro.forEach(d => {
        const item = el("button", "inv-doc-item parceiro");
        item.type = "button";
        const ic = el("span", "inv-doc-ic");
        ic.appendChild(invIcone(INV_DOC_IC[d.tipo] || "file-text", 18));
        item.appendChild(ic);
        const txt = el("div", "inv-doc-txt");
        txt.appendChild(el("span", "inv-doc-titulo", d.titulo));
        txt.appendChild(el("span", "inv-doc-meta", INV_DOC_NOME[d.tipo] || "Documento"));
        item.appendChild(txt);
        item.addEventListener("click", () => aviso(`Peça para ${nomeDe(1 - eu)} te contar o que diz aqui.`));
        grp.appendChild(item);
      });
      raiz.appendChild(grp);
    }
  }

  function invCriarItemDoc(d, lido) {
    const item = el("button", "inv-doc-item");
    item.type = "button";
    const ic = el("span", "inv-doc-ic");
    ic.appendChild(invIcone(INV_DOC_IC[d.tipo] || "file-text", 18));
    item.appendChild(ic);

    const txt = el("div", "inv-doc-txt");
    txt.appendChild(el("span", "inv-doc-titulo", d.titulo));
    const meta = [INV_DOC_NOME[d.tipo] || "Documento"];
    const ehMeuOrig = !invDossie || !invDossie.meu_envelope || d.para === invDossie.meu_envelope;
    if (d.mostrado) meta.push(ehMeuOrig ? `Mostrado a ${nomeDe(1 - eu)}` : `Mostrado por ${nomeDe(1 - eu)}`);
    txt.appendChild(el("span", "inv-doc-meta", meta.join(" · ")));
    item.appendChild(txt);

    item.appendChild(el("span", "inv-doc-badge" + (lido ? " lido" : ""), lido ? "Lido" : "Novo"));
    item.addEventListener("click", () => invAbrirDocumento(d));
    return item;
  }

  async function invAbrirDocumento(doc) {
    const dlg = $("dlgInvDoc");
    if (!dlg) return;
    invDocAberto = doc;
    invTrack({ inv: invPartidaAtual.id, titulo: doc.titulo });

    // Marca como lido no banco
    if (invPartidaAtual.estado === "investigando" || invPartidaAtual.estado === "acusacao") {
      sb.rpc("inv_ler", { p_sala: codigo, p_inv: invPartidaAtual.id, p_jogador: eu, p_doc: doc.id }).then(({ data }) => {
        if (data && invPartidaAtual) {
          const l = invPartidaAtual.lidos || { "0": [], "1": [] };
          const arr = l[String(eu)] || [];
          if (!arr.includes(doc.id)) {
            l[String(eu)] = arr.concat(doc.id);
            invPartidaAtual.lidos = l;
          }
        }
      });
    }

    dlg.textContent = "";
    const topo = el("div", "inv-leitor-topo");
    const tEl = el("h3", "inv-doc-box-titulo", doc.titulo);
    tEl.id = "invDocTitulo";
    topo.appendChild(tEl);
    const fechar = el("button", "linkbtn", "Fechar");
    fechar.type = "button";
    fechar.addEventListener("click", () => dlg.close());
    topo.appendChild(fechar);
    dlg.appendChild(topo);

    const corpo = el("div", "inv-leitor-corpo");
    const playerSlot = el("div", "inv-audio-slot");
    const temMp3 = !!(invCasoAtual && invAudiosCaso && invAudiosCaso.docs && Object.prototype.hasOwnProperty.call(invAudiosCaso.docs, doc.id));
    const acoes = el("div", "inv-leitor-acoes");

    function montarReservaFala() {
      playerSlot.textContent = "";
      if (doc.tipo !== "audio") return;
      playerSlot.appendChild(invCriarPlayerFala(doc));
      if (!playerSlot.parentNode) corpo.prepend(playerSlot);
    }

    if (temMp3) {
      playerSlot.appendChild(invCriarPlayerMp3(invCasoAtual.id, doc, invAudiosCaso.servico, montarReservaFala));
      corpo.appendChild(playerSlot);
    } else if (doc.tipo === "audio") {
      montarReservaFala();
      corpo.appendChild(playerSlot);
    }
    corpo.appendChild(invRenderConteudoDoc(doc));
    dlg.appendChild(corpo);

    if (invPartidaAtual && (invPartidaAtual.estado === "investigando" || invPartidaAtual.estado === "acusacao")) {
      const btnAnotar = el("button", "secondary");
      btnAnotar.type = "button";
      btnAnotar.appendChild(invIcone("pin", 16));
      btnAnotar.appendChild(el("span", "", "Anotar"));
      btnAnotar.addEventListener("click", () => {
        invAbrirModalNota(null, `[${doc.titulo}] `);
      });
      acoes.appendChild(btnAnotar);

      const ehMeuOrig = doc.exclusivo && (!invDossie || !invDossie.meu_envelope || doc.para === invDossie.meu_envelope);
      if (ehMeuOrig && !doc.mostrado && !invPartidaAtual.um_celular && invDossie && invDossie.limites) {
        const restam = Math.max(0, invDossie.limites.mostrar - invDossie.limites.mostrei);
        const btnMostrar = el("button", "primary");
        btnMostrar.type = "button";
        btnMostrar.disabled = restam <= 0;
        btnMostrar.appendChild(invIcone("eye", 16));
        btnMostrar.appendChild(el("span", "", restam > 0 ? `Mostrar a ${nomeDe(1 - eu)} (restam ${restam})` : "Limite de provas mostradas"));
        btnMostrar.addEventListener("click", async () => {
          const { data, error } = await sb.rpc("inv_mostrar", { p_sala: codigo, p_inv: invPartidaAtual.id, p_jogador: eu, p_doc: doc.id });
          if (error) { aviso(error.message || "Erro ao mostrar prova."); return; }
          if (data && !data.ok && data.motivo === "limite") { aviso("Vocês já atingiram o limite de provas mostradas."); return; }
          aviso(`Prova mostrada a ${nomeDe(1 - eu)}.`);
          await invCarregarEstadoCaso();
          dlg.close();
          invRender();
        });
        acoes.appendChild(btnMostrar);
      }
    }

    dlg.appendChild(acoes);
    if (window.LPCoreEstado) {
    window.LPCoreEstado.vincular({
      getSb: () => sb,
      getSala: () => codigo,
      getEu: () => eu,
      getEstado: () => estado,
      getConfig: () => config,
      juntos: () => juntos(),
      parceiroOnline: () => presencaPronta && presentes.has(String(1 - eu)),
      permitido: (rec, nv) => permitido(rec, nv),
      euNome: () => nomeDe(eu),
      outroNome: () => nomeDe(1 - eu)
    });
  }

  if (window.LPSensorial) {
    const atualizarSensorialUI = () => {
      const bHap = $("btnPrefHaptica");
      const bSom = $("btnPrefSom");
      if (bHap) {
        const on = window.LPSensorial.hapticaAtiva();
        bHap.setAttribute("aria-pressed", on ? "true" : "false");
        bHap.textContent = on ? "Ligada" : "Desligada";
      }
      if (bSom) {
        const on = window.LPSensorial.somAtivo();
        bSom.setAttribute("aria-pressed", on ? "true" : "false");
        bSom.textContent = on ? "Ligado" : "Desligado";
      }
    };
    atualizarSensorialUI();
    if ($("btnPrefHaptica")) {
      $("btnPrefHaptica").addEventListener("click", () => {
        window.LPSensorial.setHaptica(!window.LPSensorial.hapticaAtiva());
        atualizarSensorialUI();
      });
    }
    if ($("btnPrefSom")) {
      $("btnPrefSom").addEventListener("click", () => {
        window.LPSensorial.setSom(!window.LPSensorial.somAtivo());
        atualizarSensorialUI();
      });
    }
    ["dlgInvDoc", "dlgInvTrava", "dlgInvNota", "dlgInvAcusacao"].forEach(id => {
      if ($(id)) window.LPSensorial.ativarArrasteFechar($(id));
    });
  }

  if (window.LPPresencaVD && $("wheel")) {
    window.LPPresencaVD.ativarRoletaFisica({
      wheelEl: $("wheel"),
      ponteiraEl: $("ponteira"),
      segmentos: SEGMENTOS,
      podeGirar: () => !!(estado && !girando && estado.vez === eu && !estado.carta && estado.vencedor === null && !estado.enredo && !bateriaAlguem(estado)),
      getRotacao: () => rotacao,
      setRotacao: g => { rotacao = g; },
      onDispararGiro: () => girar()
    });
  }

  if (window.InvImersao) {
      window.InvImersao.prepararDocumentoAberto(dlg, corpo, acoes, doc);
    }
    if (window.InvFase2) {
      window.InvFase2.anexarModoPericia(corpo, acoes, doc);
      window.InvFase2.tocarSom("papel");
    }
    dlg.onclose = () => {
      if (window.InvImersao) window.InvImersao.aoFecharDocumento();
      invDocAberto = null;
      invPararAudio();
      invTrack(null);
      if (vista === "vInvestigacao") invRender();
    };
    dlg.showModal();
  }

  function invRenderConteudoDoc(doc) {
    const tipo = doc.tipo || "cartao";
    const box = el("div", "inv-doc-box");
    if (tipo === "briefing" || tipo === "depoimento") box.classList.add("inv-doc-papel");
    else if (tipo === "laudo") {
      box.classList.add("inv-doc-laudo");
      box.appendChild(el("span", "inv-doc-laudo-selo", "PERÍCIA"));
    } else if (tipo === "registro" || tipo === "extrato" || tipo === "recibo") {
      box.classList.add("inv-doc-tabela");
    }

    if (tipo === "email" && doc.texto) {
      const linhas = String(doc.texto).split("\n");
      const cab = el("div", "inv-doc-email-cab");
      let idxCorpo = 0;
      while (idxCorpo < linhas.length && /^(de|para|assunto|data):/i.test(linhas[idxCorpo].trim())) {
        cab.appendChild(el("div", "", linhas[idxCorpo]));
        idxCorpo++;
      }
      if (cab.childNodes.length) {
        box.appendChild(cab);
        const resto = linhas.slice(idxCorpo).join("\n").trim();
        if (resto) box.appendChild(el("p", "inv-doc-texto", resto));
        return box;
      }
    }

    if (Array.isArray(doc.mensagens) && doc.mensagens.length) {
      const lista = el("div", "inv-chat-lista");
      const primeiroRem = doc.mensagens[0].de;
      doc.mensagens.forEach(m => {
        const bolha = el("div", "inv-chat-msg" + (m.de !== primeiroRem ? " dir" : ""));
        const cab = el("div", "inv-chat-cab");
        cab.appendChild(el("strong", "", m.de || ""));
        cab.appendChild(el("span", "", m.hora || ""));
        bolha.appendChild(cab);
        bolha.appendChild(el("p", "inv-chat-txt", m.texto || ""));
        lista.appendChild(bolha);
      });
      box.appendChild(lista);
    }

    if (doc.texto) {
      box.appendChild(el("p", "inv-doc-texto", doc.texto));
    }
    return box;
  }

  function invAbrirTrava(t) {
    const dlg = $("dlgInvTrava");
    if (!dlg) return;
    dlg.textContent = "";
    const topo = el("div", "pos-topo");
    const h = el("h3", "", t.formato === "escolha" ? `Objetivo: ${t.titulo}` : t.titulo);
    h.id = "invTravaTitulo";
    topo.appendChild(h);
    const f = el("button", "linkbtn", "Fechar"); f.type = "button"; f.addEventListener("click", () => dlg.close());
    topo.appendChild(f);
    dlg.appendChild(topo);

    dlg.appendChild(el("p", "inv-sub", t.descricao || ""));
    const msgErro = el("p", "erro");
    const atualizarBloqueio = ate => {
      const r = ate ? invFormatarRestante(ate) : "";
      msgErro.textContent = r ? `Bloqueado temporariamente (${r})` : "";
    };
    if (t.bloqueada_ate) atualizarBloqueio(t.bloqueada_ate);

    if (t.formato === "codigo") {
      let valor = "";
      const visor = el("div", "inv-codigo-visor", "----");
      const teclado = el("div", "inv-teclado");
      const atualizarVisor = () => { visor.textContent = valor || "----"; };
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Limpar", "0", "Apagar"].forEach(k => {
        const b = el("button", "inv-tecla", k);
        b.type = "button";
        b.addEventListener("click", () => {
          if (k === "Limpar") valor = "";
          else if (k === "Apagar") valor = valor.slice(0, -1);
          else if (valor.length < 12) valor += k;
          atualizarVisor();
        });
        teclado.appendChild(b);
      });
      const btnOk = el("button", "primary", "Destravar");
      btnOk.type = "button";
      btnOk.addEventListener("click", async () => {
        if (!valor) return;
        const { data, error } = await sb.rpc("inv_destravar", { p_sala: codigo, p_inv: invPartidaAtual.id, p_jogador: eu, p_trava: t.id, p_tentativa: valor });
        if (error) { msgErro.textContent = error.message; return; }
        if (data && data.ok) {
          aviso("Prova destravada!");
          const concluir = async () => {
            dlg.close();
            await invCarregarEstadoCaso();
            invRender();
          };
          if (window.InvImersao) window.InvImersao.animarAberturaLacre(dlg, concluir);
          else await concluir();
        } else {
          valor = "";
          atualizarVisor();
          if (data && data.bloqueada_ate) atualizarBloqueio(data.bloqueada_ate);
          else msgErro.textContent = `Código incorreto. Restam ${data && data.restam !== undefined ? data.restam : "?"} tentativas.`;
        }
      });
      dlg.append(visor, teclado, msgErro, btnOk);
    } else if (t.formato === "escolha") {
      let sel = "";
      const ops = el("div", "inv-opcoes-lista");
      (t.opcoes || []).forEach(o => {
        const b = el("button", "inv-opcao-btn", o.texto);
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => {
          sel = o.id;
          ops.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
        });
        ops.appendChild(b);
      });
      const btnOk = el("button", "primary", "Confirmar resposta");
      btnOk.type = "button";
      btnOk.addEventListener("click", async () => {
        if (!sel) { msgErro.textContent = "Escolha uma opção."; return; }
        const { data, error } = await sb.rpc("inv_destravar", { p_sala: codigo, p_inv: invPartidaAtual.id, p_jogador: eu, p_trava: t.id, p_tentativa: sel });
        if (error) { msgErro.textContent = error.message; return; }
        if (data && data.ok) {
          aviso("Objetivo concluído! Novas provas chegaram.");
          dlg.close();
          await invCarregarEstadoCaso();
          invRender();
        } else if (data && data.bloqueada_ate) {
          atualizarBloqueio(data.bloqueada_ate);
        }
      });
      dlg.append(ops, msgErro, btnOk);
    } else {
      const form = el("form", "inv-form");
      const inp = document.createElement("input");
      inp.type = "text";
      inp.name = "tentativa";
      inp.placeholder = "Digite a palavra-chave";
      inp.required = true;
      const btnOk = el("button", "primary", "Destravar");
      btnOk.type = "submit";
      form.addEventListener("submit", async ev => {
        ev.preventDefault();
        const { data, error } = await sb.rpc("inv_destravar", { p_sala: codigo, p_inv: invPartidaAtual.id, p_jogador: eu, p_trava: t.id, p_tentativa: inp.value });
        if (error) { msgErro.textContent = error.message; return; }
        if (data && data.ok) {
          aviso("Prova destravada!");
          const concluir = async () => {
            dlg.close();
            await invCarregarEstadoCaso();
            invRender();
          };
          if (window.InvImersao) window.InvImersao.animarAberturaLacre(dlg, concluir);
          else await concluir();
        } else {
          if (data && data.bloqueada_ate) atualizarBloqueio(data.bloqueada_ate);
          else msgErro.textContent = `Palavra incorreta. Restam ${data && data.restam !== undefined ? data.restam : "?"} tentativas.`;
        }
      });
      form.append(inp, msgErro, btnOk);
      dlg.appendChild(form);
    }
    dlg.showModal();
  }

  function invCriarRetrato(s, casoIdArg) {
    const wrap = el("div", "inv-retrato-wrap");
    const inicial = ((s && s.nome ? String(s.nome).trim()[0] : "?") || "?").toUpperCase();
    const casoId = casoIdArg || (invCasoAtual && invCasoAtual.id) || (invPartidaAtual && invPartidaAtual.caso) || "";
    const rawRetrato = s && s.retrato ? String(s.retrato).trim() : "";
    const caminho = rawRetrato || (casoId && s && s.id ? `casos/${casoId}/${s.id}` : "");
    if (!caminho) {
      wrap.appendChild(el("span", "inv-retrato-inicial", inicial));
      return wrap;
    }
    const base = caminho.replace(/\.(jpg|jpeg|png|svg|webp)$/i, "");
    const exts = [".jpg", ".png", ".svg"];
    let idx = 0;
    const img = document.createElement("img");
    img.className = "inv-retrato-img";
    img.alt = s.nome || "Suspeito";
    img.src = base + exts[idx];
    img.addEventListener("error", () => {
      idx++;
      if (idx < exts.length) {
        img.src = base + exts[idx];
      } else {
        wrap.textContent = "";
        wrap.appendChild(el("span", "inv-retrato-inicial", inicial));
      }
    });
    wrap.appendChild(img);
    return wrap;
  }

  function invRenderAbaSuspeitos(raiz, p) {
    if (!invDossie || !invDossie.suspeitos) return;
    const lista = el("div", "inv-suspeitos-lista");
    const marcas = p.marcacoes || {};

    invDossie.suspeitos.forEach(s => {
      const card = el("div", "inv-suspeito-card");
      const cab = el("div", "inv-suspeito-cab");
      cab.appendChild(invCriarRetrato(s));

      const info = el("div", "inv-suspeito-info");
      info.appendChild(el("h3", "inv-suspeito-nome", s.idade ? `${s.nome}, ${s.idade}` : s.nome));
      if (s.aparencia) info.appendChild(el("p", "inv-suspeito-det", s.aparencia));
      if (s.vinculo) info.appendChild(el("p", "inv-suspeito-det", `Vínculo: ${s.vinculo}`));
      if (s.motivo) info.appendChild(el("p", "inv-suspeito-det", `Motivo: ${s.motivo}`));
      if (s.alibi) info.appendChild(el("p", "inv-suspeito-det", `Álibi: ${s.alibi}`));
      cab.appendChild(info);
      card.appendChild(cab);

      const atual = marcas[s.id] || "neutro";
      const rowM = el("div", "inv-suspeito-marcas");
      [
        ["suspeito", "Suspeito", "m-suspeito"],
        ["alibi", "Álibi confirmado", "m-alibi"],
        ["descartado", "Descartado", "m-descartado"]
      ].forEach(([est, rot, cls]) => {
        const b = el("button", "inv-marca-btn " + cls, rot);
        b.type = "button";
        b.setAttribute("aria-pressed", atual === est ? "true" : "false");
        b.addEventListener("click", async () => {
          const prox = atual === est ? "neutro" : est;
          const { error } = await sb.rpc("inv_marcar", { p_sala: codigo, p_inv: p.id, p_suspeito: s.id, p_estado: prox });
          if (error) { aviso(error.message || "Não foi possível marcar."); return; }
          if (prox === "neutro") delete marcas[s.id]; else marcas[s.id] = prox;
          p.marcacoes = marcas;
          invRender();
        });
        rowM.appendChild(b);
      });
      card.appendChild(rowM);
      if (window.InvFase2) {
        card.appendChild(window.InvFase2.criarBotaoInterrogar(s.id, false));
      }

      const notasSusp = invNotas.filter(n => n.suspeito === s.id);
      if (notasSusp.length) {
        const boxN = el("div", "inv-suspeito-notas");
        notasSusp.forEach(n => {
          boxN.appendChild(el("p", "inv-sub", `${n.hora ? n.hora + " · " : ""}${n.texto} (${nomeDe(n.autor)})`));
        });
        card.appendChild(boxN);
      }
      lista.appendChild(card);
    });
    raiz.appendChild(lista);
  }

  function invRenderAbaQuadro(raiz) {
    if (window.InvFase2) {
      window.InvFase2.renderizarQuadroVivo(raiz, {
        dossie: invDossie,
        partida: invPartidaAtual,
        notas: invNotas
      });
    } else if (window.InvImersao) {
      window.InvImersao.renderizarQuadroVisual(raiz, {
        dossie: invDossie,
        partida: invPartidaAtual,
        notas: invNotas
      });
    }
    const topo = el("div", "inv-cab-linha");
    const filtros = el("div", "inv-chips-linha");
    [["todas", "Todas"], ["fato", "Fatos"], ["duvida", "Dúvidas"], ["linha", "Linha do tempo"]].forEach(([v, rot]) => {
      const b = el("button", "inv-chip", rot);
      b.type = "button";
      b.setAttribute("aria-pressed", invFiltroNota === v ? "true" : "false");
      b.addEventListener("click", () => { invFiltroNota = v; invRender(); });
      filtros.appendChild(b);
    });
    const btnNova = el("button", "primary");
    btnNova.type = "button";
    btnNova.appendChild(invIcone("plus", 16));
    btnNova.appendChild(el("span", "", "Nova nota"));
    btnNova.addEventListener("click", () => invAbrirModalNota(null, ""));
    topo.append(filtros, btnNova);
    raiz.appendChild(topo);

    let notas = invNotas.slice();
    if (invFiltroNota === "fato") notas = notas.filter(n => n.marca === "fato");
    else if (invFiltroNota === "duvida") notas = notas.filter(n => n.marca === "duvida");
    else if (invFiltroNota === "linha") notas = notas.filter(n => !!n.hora).sort((a, b) => a.hora.localeCompare(b.hora));

    if (!notas.length) {
      raiz.appendChild(el("p", "inv-sub", invFiltroNota === "linha"
        ? "Nenhuma nota com horário ainda. Adicione um horário (HH:MM) para montar a linha do tempo."
        : "Nenhuma nota no quadro ainda."));
      return;
    }

    const lista = el("div", "inv-notas-lista");
    const suspMap = new Map(((invDossie && invDossie.suspeitos) || []).map(s => [s.id, s.nome]));
    notas.forEach(n => {
      const card = el("div", "inv-nota-card");
      const nTopo = el("div", "inv-nota-topo");
      const tags = el("div", "inv-nota-tags");
      const spAut = el("span", "");
      spAut.append(avatarEl(n.autor, "mini"), document.createTextNode(nomeDe(n.autor)));
      tags.appendChild(spAut);
      if (n.hora) tags.appendChild(el("span", "inv-status-pill", n.hora));
      if (n.suspeito && suspMap.has(n.suspeito)) tags.appendChild(el("span", "inv-status-pill", suspMap.get(n.suspeito)));
      if (n.marca === "fato") tags.appendChild(el("span", "inv-nota-marca fato", "Fato"));
      if (n.marca === "duvida") tags.appendChild(el("span", "inv-nota-marca duvida", "Dúvida"));
      nTopo.appendChild(tags);
      card.appendChild(nTopo);
      card.appendChild(el("p", "inv-nota-texto", n.texto));

      if (n.autor === eu || (invPartidaAtual && invPartidaAtual.um_celular)) {
        const acoes = el("div", "inv-nota-acoes");
        const bEd = el("button", "linkbtn", "Editar");
        bEd.type = "button";
        bEd.addEventListener("click", () => invAbrirModalNota(n, ""));
        const bAp = el("button", "linkbtn", "Apagar");
        bAp.type = "button";
        bAp.addEventListener("click", async () => {
          if (!await perguntar("Apagar esta nota?")) return;
          const { error } = await sb.from("investigacoes_notas").delete().eq("id", n.id);
          if (error) aviso("Não foi possível apagar.");
        });
        acoes.append(bEd, bAp);
        card.appendChild(acoes);
      }
      lista.appendChild(card);
    });
    raiz.appendChild(lista);
  }

  function invAbrirModalNota(nota, textoInicial) {
    const dlg = $("dlgInvNota");
    if (!dlg || !invPartidaAtual) return;
    dlg.textContent = "";
    const topo = el("div", "pos-topo");
    const h = el("h3", "", nota ? "Editar nota" : "Nova nota");
    h.id = "invNotaTitulo";
    topo.appendChild(h);
    const fechar = el("button", "linkbtn", "Fechar"); fechar.type = "button"; fechar.addEventListener("click", () => dlg.close());
    topo.appendChild(fechar);
    dlg.appendChild(topo);

    const form = el("form", "inv-form");
    const cTexto = el("label", "inv-campo", "Texto");
    const ta = document.createElement("textarea");
    ta.name = "texto";
    ta.rows = 3;
    ta.maxLength = 500;
    ta.required = true;
    ta.value = nota ? nota.texto : (textoInicial || "");
    cTexto.appendChild(ta);

    const cSusp = el("label", "inv-campo", "Suspeito (opcional)");
    const selSusp = document.createElement("select");
    selSusp.name = "suspeito";
    const op0 = document.createElement("option"); op0.value = ""; op0.textContent = "Nenhum";
    selSusp.appendChild(op0);
    ((invDossie && invDossie.suspeitos) || []).forEach(s => {
      const op = document.createElement("option"); op.value = s.id; op.textContent = s.nome;
      selSusp.appendChild(op);
    });
    selSusp.value = (nota && nota.suspeito) || "";
    cSusp.appendChild(selSusp);

    const cHora = el("label", "inv-campo", "Horário na linha do tempo (opcional, HH:MM)");
    const inpHora = document.createElement("input");
    inpHora.type = "text";
    inpHora.name = "hora";
    inpHora.placeholder = "Ex.: 21:30";
    inpHora.pattern = "^[0-2][0-9]:[0-5][0-9]$";
    inpHora.value = (nota && nota.hora) || "";
    cHora.appendChild(inpHora);

    const cMarca = el("label", "inv-campo", "Classificação");
    const selMarca = document.createElement("select");
    selMarca.name = "marca";
    [["", "Sem marca"], ["fato", "Fato (confirmado)"], ["duvida", "Dúvida (a conferir)"]].forEach(([v, r]) => {
      const op = document.createElement("option"); op.value = v; op.textContent = r;
      selMarca.appendChild(op);
    });
    selMarca.value = (nota && nota.marca) || "";
    cMarca.appendChild(selMarca);

    const msgErro = el("p", "erro");
    const btnSalvar = el("button", "primary", "Salvar nota");
    btnSalvar.type = "submit";
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const texto = ta.value.trim();
      const hora = inpHora.value.trim() || null;
      if (!texto) { msgErro.textContent = "Escreva a nota."; return; }
      if (hora && !/^[0-2][0-9]:[0-5][0-9]$/.test(hora)) { msgErro.textContent = "Use o formato HH:MM."; return; }
      const payload = {
        texto,
        suspeito: selSusp.value || null,
        hora,
        marca: selMarca.value || null
      };
      if (nota) {
        payload.atualizada_em = new Date().toISOString();
        const { error } = await sb.from("investigacoes_notas").update(payload).eq("id", nota.id);
        if (error) { msgErro.textContent = error.message; return; }
      } else {
        const { error } = await sb.from("investigacoes_notas").insert({
          investigacao: invPartidaAtual.id,
          sala: codigo,
          autor: eu,
          ...payload
        });
        if (error) { msgErro.textContent = error.message; return; }
      }
      dlg.close();
      await invCarregarEstadoCaso();
      invRender();
    });
    form.append(cTexto, cSusp, cHora, cMarca, msgErro, btnSalvar);
    dlg.appendChild(form);
    dlg.showModal();
  }

  function invRenderAbaCaso(raiz, p) {
    if (!invDossie) return;
    // Progresso
    const boxProg = el("div", "inv-card");
    const euDocs = (invDossie.docs || []).length;
    const parDocs = (invDossie.do_parceiro || []).length + (invDossie.docs || []).filter(d => !d.exclusivo).length;
    const lEu = ((p.lidos && p.lidos[String(eu)]) || []).length;
    const lOutro = ((p.lidos && p.lidos[String(1 - eu)]) || []).length;
    boxProg.appendChild(el("p", "inv-sub", p.um_celular
      ? `Vocês leram ${lEu} de ${euDocs} documentos`
      : `Você leu ${lEu} de ${euDocs} · ${nomeDe(1 - eu)} leu ${lOutro} de ${parDocs}`));
    if (p.tentativas > 0 || p.feedback) {
      boxProg.appendChild(el("p", "inv-sub", `Tentativas de acusação: ${p.tentativas}`));
      if (p.feedback) boxProg.appendChild(el("p", "inv-nota-texto", p.feedback));
    }
    raiz.appendChild(boxProg);

    // Acusação pendente
    if (window.InvFase2 && p.estado === "investigando") {
      window.InvFase2.renderizarTeoriaAsCegas(raiz, {
        dossie: invDossie,
        partida: p,
        onIrAcusacao: invAbrirModalAcusacao
      });
    }
    if (p.estado === "acusacao" && p.proposta) {
      const boxAc = el("div", "inv-card inv-card-destaque");
      const propPor = p.proposta.por;
      boxAc.appendChild(el("h3", "inv-caso-titulo", propPor === eu ? `Aguardando ${nomeDe(1 - eu)} assinar` : `${nomeDe(propPor)} propôs a acusação`));
      const ul = el("div", "inv-casos-lista");
      (invDossie.perguntas || []).forEach(q => {
        const respId = p.proposta.respostas && p.proposta.respostas[q.id];
        const op = (q.opcoes || []).find(o => o.id === respId);
        ul.appendChild(el("p", "inv-sub", `${q.rotulo}: ${op ? op.texto : respId}`));
      });
      boxAc.appendChild(ul);
      const row = el("div", "row");
      if (propPor === eu) {
        const bRet = el("button", "secondary", "Retirar acusação");
        bRet.type = "button";
        bRet.addEventListener("click", async () => {
          await sb.rpc("inv_retirar", { p_sala: codigo, p_inv: p.id, p_jogador: eu });
          await invCarregarEstadoCaso();
          invRender();
        });
        row.appendChild(bRet);
      } else {
        const bAss = el("button", "primary", "Assinar acusação");
        bAss.type = "button";
        bAss.addEventListener("click", async () => {
          await sb.rpc("inv_confirmar", { p_sala: codigo, p_inv: p.id, p_jogador: eu, p_aceita: true });
          await invCarregarEstadoCaso();
          invRender();
        });
        const bDev = el("button", "secondary", "Ainda não");
        bDev.type = "button";
        bDev.addEventListener("click", async () => {
          await sb.rpc("inv_confirmar", { p_sala: codigo, p_inv: p.id, p_jogador: eu, p_aceita: false });
          await invCarregarEstadoCaso();
          invRender();
        });
        row.append(bAss, bDev);
      }
      boxAc.appendChild(row);
      raiz.appendChild(boxAc);
    } else if (p.estado === "investigando") {
      // Botão Acusação final + espera
      const boxAc = el("div", "inv-card");
      const esperaMin = (invDossie.limites && invDossie.limites.espera_min) || 5;
      const livreEm = p.ultima_tentativa ? new Date(new Date(p.ultima_tentativa).getTime() + esperaMin * 60000).toISOString() : null;
      const restEspera = livreEm ? invFormatarRestante(livreEm) : "";
      const btnAc = el("button", "primary", restEspera ? `Aguarde ${restEspera} para acusar` : "Acusação final");
      btnAc.type = "button";
      btnAc.disabled = !!restEspera;
      btnAc.addEventListener("click", invAbrirModalAcusacao);
      boxAc.appendChild(btnAc);
      if (restEspera) {
        invTimerContagem = setInterval(() => {
          const r = invFormatarRestante(livreEm);
          btnAc.textContent = r ? `Aguarde ${r} para acusar` : "Acusação final";
          btnAc.disabled = !!r;
          if (!r) invPararContagem();
        }, 1000);
      }
      raiz.appendChild(boxAc);
    }

    // Dicas
    const boxDicas = el("div", "inv-card");
    boxDicas.appendChild(el("h3", "inv-caso-titulo", "Dicas"));
    const dicas = invDossie.dicas || [];
    const totalDicas = invDossie.dicas_total || 0;
    if (!dicas.length) boxDicas.appendChild(el("p", "inv-sub", "Nenhuma dica pedida ainda."));
    dicas.forEach((d, idx) => boxDicas.appendChild(el("p", "inv-nota-texto", `${idx + 1}. ${d}`)));
    if (p.estado === "investigando" && dicas.length < totalDicas) {
      const bDica = el("button", "secondary", `Pedir dica (${dicas.length}/${totalDicas})`);
      bDica.type = "button";
      bDica.addEventListener("click", async () => {
        if (!await perguntar("Pedir uma dica pode reduzir as estrelas finais do caso. Continuar?")) return;
        const { error } = await sb.rpc("inv_dica", { p_sala: codigo, p_inv: p.id });
        if (error) { aviso(error.message || "Erro ao pedir dica."); return; }
        await invCarregarEstadoCaso();
        invRender();
      });
      boxDicas.appendChild(bDica);
    }
    raiz.appendChild(boxDicas);

    // Revelar solução & Recomeçar
    const boxAcoes = el("div", "inv-card");
    const row = el("div", "row");
    if (p.estado === "investigando" && p.tentativas >= 1) {
      const euDesisti = !!(p.desistiu && p.desistiu[eu]);
      const outroDesistiu = !!(p.desistiu && p.desistiu[1 - eu]);
      const rot = euDesisti ? "Cancelar pedido de revelar" : (outroDesistiu ? `Revelar solução (${nomeDe(1 - eu)} pediu)` : "Revelar a solução");
      const bDes = el("button", "secondary", rot);
      bDes.type = "button";
      bDes.addEventListener("click", async () => {
        if (!euDesisti && !await perguntar("Revelar a solução encerra o caso com 0 estrelas. Os dois precisam concordar. Continuar?")) return;
        await sb.rpc("inv_desistir", { p_sala: codigo, p_inv: p.id, p_jogador: eu, p_quer: !euDesisti });
        await invCarregarEstadoCaso();
        invRender();
      });
      row.appendChild(bDes);
    }
    const bRec = el("button", "linkbtn", "Recomeçar o caso");
    bRec.type = "button";
    bRec.addEventListener("click", invPedirReinicio);
    row.appendChild(bRec);
    boxAcoes.appendChild(row);
    raiz.appendChild(boxAcoes);
  }

  async function invPedirReinicio() {
    if (!invPartidaAtual) return;
    if (!await perguntar("Recomeçar apaga o progresso e todas as notas deste caso para os dois. Confirmar?")) return;
    const { error } = await sb.rpc("inv_reiniciar", { p_sala: codigo, p_inv: invPartidaAtual.id });
    if (error) { aviso(error.message || "Erro ao recomeçar."); return; }
    invPartidaAtual = null;
    invDossie = null;
    invRelatorio = null;
    invNotas = [];
    await invCarregarPrateleira();
    invAbrirCaso(invCasoAtual);
  }

  function invAbrirModalAcusacao() {
    const dlg = $("dlgInvAcusacao");
    if (!dlg || !invDossie) return;
    dlg.textContent = "";
    const topo = el("div", "pos-topo");
    const h = el("h3", "", "Acusação final");
    h.id = "invAcusacaoTitulo";
    topo.appendChild(h);
    const f = el("button", "linkbtn", "Fechar"); f.type = "button"; f.addEventListener("click", () => dlg.close());
    topo.appendChild(f);
    dlg.appendChild(topo);

    const form = el("form", "inv-form");
    const escolhas = {};
    (invDossie.perguntas || []).forEach(q => {
      const grp = el("div", "inv-grupo");
      grp.appendChild(el("p", "inv-doc-titulo", q.texto || q.rotulo));
      const ops = el("div", "inv-opcoes-lista");
      (q.opcoes || []).forEach(o => {
        const b = el("button", "inv-opcao-btn", o.texto);
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => {
          escolhas[q.id] = o.id;
          ops.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
        });
        ops.appendChild(b);
      });
      grp.appendChild(ops);
      form.appendChild(grp);
    });

    const msgErro = el("p", "erro");
    const btnEnv = el("button", "primary", invPartidaAtual.um_celular ? "Enviar acusação" : `Enviar para ${nomeDe(1 - eu)} assinar`);
    btnEnv.type = "submit";
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const falta = (invDossie.perguntas || []).find(q => !escolhas[q.id]);
      if (falta) { msgErro.textContent = `Falta responder: ${falta.rotulo}`; return; }
      const { data, error } = await sb.rpc("inv_propor", { p_sala: codigo, p_inv: invPartidaAtual.id, p_jogador: eu, p_respostas: escolhas });
      if (error) { msgErro.textContent = error.message; return; }
      if (data && !data.ok && data.motivo === "espera") {
        msgErro.textContent = `Aguarde ${invFormatarRestante(data.livre_em)} para tentar novamente.`;
        return;
      }
      dlg.close();
      await invCarregarEstadoCaso();
      invRender();
    });
    form.append(msgErro, btnEnv);
    dlg.appendChild(form);
    dlg.showModal();
  }

  function invRenderRelatorio(raiz, c, p) {
    if (!invRelatorio) { raiz.appendChild(el("p", "inv-sub", "Carregando relatório...")); return; }
    const r = invRelatorio;
    const box = el("div", "inv-card inv-card-destaque");
    const est = el("div", "inv-estrelas");
    for (let i = 0; i < 3; i++) est.appendChild(invIcone("star", 20, i < (r.estrelas || 0) ? "icone-estrela-cheia" : ""));
    box.appendChild(est);
    box.appendChild(el("h3", "inv-caso-titulo", p.estado === "concluido" ? "Caso resolvido!" : "Solução revelada"));

    const durMin = (r.iniciada_em && r.concluida_em) ? Math.max(1, Math.round((new Date(r.concluida_em) - new Date(r.iniciada_em)) / 60000)) : null;
    const resumoMeta = [`Tentativas erradas: ${r.tentativas || 0}`, `Dicas: ${r.dicas || 0}`];
    if (durMin) resumoMeta.push(`Tempo: ${durMin} min`);
    box.appendChild(el("p", "inv-sub", resumoMeta.join(" · ")));

    if (r.solucao && r.solucao.resumo) {
      box.appendChild(el("p", "inv-doc-texto", r.solucao.resumo));
    }
    raiz.appendChild(box);
    if (window.InvFase2) {
      window.InvFase2.renderizarCartaoDossie(raiz, p, c);
    }

    if (r.solucao && Array.isArray(r.solucao.linha_do_tempo) && r.solucao.linha_do_tempo.length) {
      const boxTl = el("div", "inv-card");
      boxTl.appendChild(el("h3", "inv-caso-titulo", "Linha do tempo real"));
      const tl = el("div", "inv-timeline");
      r.solucao.linha_do_tempo.forEach(item => {
        const it = el("div", "inv-tl-item");
        it.appendChild(el("span", "inv-tl-hora", item.hora || ""));
        it.appendChild(el("p", "inv-tl-txt", item.texto || ""));
        tl.appendChild(it);
      });
      boxTl.appendChild(tl);
      raiz.appendChild(boxTl);
    }

    if (r.solucao && Array.isArray(r.solucao.falsas_pistas) && r.solucao.falsas_pistas.length) {
      const boxFp = el("div", "inv-card");
      boxFp.appendChild(el("h3", "inv-caso-titulo", "Pistas falsas explicadas"));
      r.solucao.falsas_pistas.forEach(fp => boxFp.appendChild(el("p", "inv-tl-txt", `• ${fp}`)));
      raiz.appendChild(boxFp);
    }

    if (Array.isArray(r.docs) && r.docs.length) {
      const grp = el("div", "inv-grupo");
      grp.appendChild(el("p", "inv-grupo-titulo", "Todos os documentos do caso"));
      r.docs.forEach(d => grp.appendChild(invCriarItemDoc(d, true)));
      raiz.appendChild(grp);
    }

    const bRec = el("button", "secondary", "Recomeçar este caso");
    bRec.type = "button";
    bRec.addEventListener("click", invPedirReinicio);
    raiz.appendChild(bRec);
  }

  presencaMudou.push(() => {
    if (vista === "vInvestigacao" && invCasoAtual && invPartidaAtual) {
      const faixa = document.querySelector("#invRaiz .inv-faixa-presenca");
      const txt = invTextoPresenca();
      if (txt && !faixa) invRender();
      else if (txt && faixa) { const s = faixa.querySelector(".inv-pres-txt"); if (s) s.textContent = txt; }
      else if (!txt && faixa) faixa.remove();
    }
  });
  manualMudouFns.push(() => {
    if (vista === "vInvestigacao") invRender();
  });

  if ($("avatarModoSeg")) {
    $("avatarModoSeg").querySelectorAll("[data-avatar-modo]").forEach(b => {
      b.addEventListener("click", () => {
        avatarModoAba = b.dataset.avatarModo;
        fecharAjusteAvatar();
      });
    });
  }
  if ($("avatarTirarFoto") && $("avatarInputFoto")) {
    $("avatarTirarFoto").addEventListener("click", () => {
      $("avatarInputFoto").setAttribute("capture", "user");
      $("avatarInputFoto").click();
    });
  }
  if ($("avatarEscolherFoto") && $("avatarInputFoto")) {
    $("avatarEscolherFoto").addEventListener("click", () => {
      $("avatarInputFoto").removeAttribute("capture");
      $("avatarInputFoto").click();
    });
  }
  if ($("avatarInputFoto")) {
    $("avatarInputFoto").addEventListener("change", () => {
      const f = $("avatarInputFoto").files && $("avatarInputFoto").files[0];
      if (f) abrirAjusteAvatar(f);
    });
  }
  if ($("avatarRemoverFoto")) {
    $("avatarRemoverFoto").addEventListener("click", () => {
      salvarFotoAvatar(null);
    });
  }
  if ($("avatarAjusteZoom")) {
    $("avatarAjusteZoom").addEventListener("input", () => {
      avZoom = Number($("avatarAjusteZoom").value) || 1;
      desenharCanvasAvatar();
    });
  }
  if ($("avatarAjusteQuadro")) {
    const q = $("avatarAjusteQuadro");
    q.addEventListener("pointerdown", ev => {
      if (!avImg) return;
      ev.preventDefault();
      avArrastando = true;
      avIniX = ev.clientX - avDx;
      avIniY = ev.clientY - avDy;
      try { q.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    q.addEventListener("pointermove", ev => {
      if (!avArrastando || !avImg) return;
      avDx = ev.clientX - avIniX;
      avDy = ev.clientY - avIniY;
      desenharCanvasAvatar();
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => {
      q.addEventListener(t, () => { avArrastando = false; });
    });
  }
  if ($("avatarAjusteCancelar")) {
    $("avatarAjusteCancelar").addEventListener("click", fecharAjusteAvatar);
  }
  if ($("avatarAjusteSalvar")) {
    $("avatarAjusteSalvar").addEventListener("click", async () => {
      const dataUrl = exportarCanvasAvatar();
      fecharAjusteAvatar();
      if (dataUrl) await salvarFotoAvatar(dataUrl);
    });
  }

  if ($("invVoltar")) {
    $("invVoltar").addEventListener("click", () => {
      if (invCasoAtual) {
        const saiuCasoId = invCasoAtual.id;
        if (window.LPCoreBroadcast && saiuCasoId && saiuCasoId !== "teste-biscoito") {
          window.LPCoreBroadcast.enviar("inv_caso_saiu", { casoId: saiuCasoId, jogador: eu }, { throttleMs: 0 });
        }
        if (window.InvImersao) window.InvImersao.desconectar();
        if (window.InvFase2) window.InvFase2.desconectar();
        invPararAudio();
        invCasoAtual = null;
        invPartidaAtual = null;
        invDossie = null;
        invRelatorio = null;
        invNotas = [];
        invRender();
      } else {
        mostrarVista(estado && estado.fixa ? "casa" : "jogo");
      }
    });
  }

  if (window.LPCoreEstado) {
    window.LPCoreEstado.vincular({
      getSb: () => sb,
      getSala: () => codigo,
      getEu: () => eu,
      getEstado: () => estado,
      getConfig: () => config,
      juntos: () => juntos(),
      parceiroOnline: () => presencaPronta && presentes.has(String(1 - eu)),
      permitido: (rec, nv) => permitido(rec, nv),
      euNome: () => nomeDe(eu),
      outroNome: () => nomeDe(1 - eu)
    });
  }

  if (window.LPSensorial) {
    const atualizarSensorialUI = () => {
      const bHap = $("btnPrefHaptica");
      const bSom = $("btnPrefSom");
      if (bHap) {
        const on = window.LPSensorial.hapticaAtiva();
        bHap.setAttribute("aria-pressed", on ? "true" : "false");
        bHap.textContent = on ? "Ligada" : "Desligada";
      }
      if (bSom) {
        const on = window.LPSensorial.somAtivo();
        bSom.setAttribute("aria-pressed", on ? "true" : "false");
        bSom.textContent = on ? "Ligado" : "Desligado";
      }
    };
    atualizarSensorialUI();
    if ($("btnPrefHaptica")) {
      $("btnPrefHaptica").addEventListener("click", () => {
        window.LPSensorial.setHaptica(!window.LPSensorial.hapticaAtiva());
        atualizarSensorialUI();
      });
    }
    if ($("btnPrefSom")) {
      $("btnPrefSom").addEventListener("click", () => {
        window.LPSensorial.setSom(!window.LPSensorial.somAtivo());
        atualizarSensorialUI();
      });
    }
    ["dlgInvDoc", "dlgInvTrava", "dlgInvNota", "dlgInvAcusacao"].forEach(id => {
      if ($(id)) window.LPSensorial.ativarArrasteFechar($(id));
    });
  }

  if (window.LPPresencaVD && $("wheel")) {
    window.LPPresencaVD.ativarRoletaFisica({
      wheelEl: $("wheel"),
      ponteiraEl: $("ponteira"),
      segmentos: SEGMENTOS,
      podeGirar: () => !!(estado && !girando && estado.vez === eu && !estado.carta && estado.vencedor === null && !estado.enredo && !bateriaAlguem(estado)),
      getRotacao: () => rotacao,
      setRotacao: g => { rotacao = g; },
      onDispararGiro: () => girar()
    });
  }

  if (window.InvImersao) {
    window.InvImersao.configurar({
      getSb: () => sb,
      getSala: () => codigo,
      getCaso: () => invCasoAtual,
      getPartida: () => invPartidaAtual,
      getDossie: () => invDossie,
      getEu: () => eu,
      getNomeDe: idx => nomeDe(idx),
      icone: (nome, tam, cls) => invIcone(nome, tam, cls),
      aviso,
      permitidoIa: () => permitido("ia"),
      recarregarEstado: () => invCarregarEstadoCaso(),
      renderizar: () => { if (vista === "vInvestigacao") invRender(); },
      aoAtualizarImersao: () => { if (vista === "vInvestigacao" && invCasoAtual && invAba === "quadro") invRender(); }
    });
  }

  if (window.InvFase2) {
    window.InvFase2.configurar({
      getSb: () => sb,
      getSala: () => codigo,
      getCaso: () => invCasoAtual,
      getPartida: () => invPartidaAtual,
      getDossie: () => invDossie,
      getEu: () => eu,
      getNomeDe: idx => nomeDe(idx),
      icone: (nome, tam, cls) => invIcone(nome, tam, cls),
      aviso,
      permitidoIa: () => permitido("ia"),
      renderizar: () => { if (vista === "vInvestigacao") invRender(); },
      aoAtualizarFase2: () => { if (vista === "vInvestigacao" && invCasoAtual && (invAba === "linha" || invAba === "caso" || invAba === "quadro")) invRender(); },
      tocarSom: tipo => window.InvFase2.tocarSom(tipo)
    });
  }

  // ---------- Hub de Jogos ----------
  let jogosFiltroRitmo = "todos";

  function jogosAplicarVisibilidade() {
    const semBateria = typeof bateriaAlguem === "function" && estado && bateriaAlguem(estado);
    const ativo = permitido("jogos") && !semBateria;
    if ($("jogoBtnVoltarJogos")) $("jogoBtnVoltarJogos").hidden = !ativo;
    if (!ativo && vista === "vJogos") {
      if (window.JogosHub && window.JogosHub.partidaAtual) window.JogosHub.sairPartida(true);
      mostrarVista(estado && estado.fixa ? "casa" : "jogo");
    } else if (ativo && vista === "vJogos" && $("tela-jogos") && !$("tela-jogos").hidden) {
      jogosRenderPrateleira();
    }
  }

  function jogosAbrirTela() {
    if ($("jogos-palco")) $("jogos-palco").hidden = true;
    if ($("tela-jogos")) $("tela-jogos").hidden = false;
    if ($("jogosVoltarWrap")) $("jogosVoltarWrap").hidden = false;
    jogosRenderPrateleira();
  }

  function jogosRenderPrateleira() {
    const raiz = $("tela-jogos");
    if (!raiz) return;
    raiz.textContent = "";

    const catalogo = Array.isArray(window.JOGOS_CATALOGO) ? window.JOGOS_CATALOGO : [];
    const emJuntos = juntos();
    const nRapidos = catalogo.filter(j => j.ritmo === "rapido").length;
    const nNoite = catalogo.filter(j => j.ritmo === "noite").length;

    const cab = el("div", "jogos-cab");
    cab.appendChild(el("h1", "jogos-titulo", "Jogos"));
    cab.appendChild(el("p", "jogos-sub", `${catalogo.length} jogos (${nRapidos} rápidos, ${nNoite} de noite inteira) · Modo atual: ${emJuntos ? "Juntos" : "Longe"}`));
    raiz.appendChild(cab);

    const filtros = el("div", "jogos-filtros");
    filtros.setAttribute("role", "group");
    filtros.setAttribute("aria-label", "Filtrar por ritmo");
    [
      ["todos", "Todos"],
      ["rapido", "Rápidos na chamada"],
      ["noite", "Noite inteira"]
    ].forEach(([val, rot]) => {
      const b = el("button", "jogos-chip", rot);
      b.type = "button";
      b.setAttribute("aria-pressed", jogosFiltroRitmo === val ? "true" : "false");
      b.addEventListener("click", () => {
        jogosFiltroRitmo = val;
        jogosRenderPrateleira();
      });
      filtros.appendChild(b);
    });
    raiz.appendChild(filtros);

    if (jogosFiltroRitmo === "todos" || jogosFiltroRitmo === "noite") {
      const vd = el("article", "jogos-card jogos-destaque-vd");
      const topoVd = el("div", "jogos-card-topo");
      const icVd = el("div", "jogos-card-ic");
      icVd.appendChild(icone("dices", 20));
      topoVd.appendChild(icVd);

      const metaVd = el("div", "jogos-card-meta");
      const tLinhaVd = el("div", "jogos-card-titulo-linha");
      tLinhaVd.appendChild(el("h3", "jogos-card-titulo", "Verdade ou Desafio"));
      tLinhaVd.appendChild(el("span", "jogos-selo jogos-selo-longe", "Principal"));
      metaVd.appendChild(tLinhaVd);
      metaVd.appendChild(el("p", "jogos-card-desc", "Roleta sincronizada, níveis, eventos especiais e modo Juntos."));
      topoVd.appendChild(metaVd);
      vd.appendChild(topoVd);

      const rodapeVd = el("div", "jogos-card-rodape");
      const infoVd = el("div", "jogos-card-info");
      infoVd.appendChild(el("span", "", "Clássico da sala"));
      rodapeVd.appendChild(infoVd);
      const btnVd = el("button", "primary jogos-jogar-btn", "Jogar");
      btnVd.type = "button";
      btnVd.addEventListener("click", () => mostrarVista("jogo"));
      rodapeVd.appendChild(btnVd);
      vd.appendChild(rodapeVd);
      raiz.appendChild(vd);
    }

    const lista = catalogo.filter(j => jogosFiltroRitmo === "todos" || j.ritmo === jogosFiltroRitmo);
    const grid = el("div", "jogos-grid");
    lista.forEach(j => {
      const card = el("article", "jogos-card");
      const topo = el("div", "jogos-card-topo");
      const icBox = el("div", "jogos-card-ic");
      icBox.appendChild(icone(j.icone, 20));
      topo.appendChild(icBox);

      const meta = el("div", "jogos-card-meta");
      const tLinha = el("div", "jogos-card-titulo-linha");
      tLinha.appendChild(el("h3", "jogos-card-titulo", j.titulo));
      if (emJuntos && Array.isArray(j.modos) && j.modos.length === 1 && j.modos[0] === "longe") {
        tLinha.appendChild(el("span", "jogos-selo jogos-selo-longe", "Ideal para Longe"));
      }
      meta.appendChild(tLinha);
      meta.appendChild(el("p", "jogos-card-desc", j.descricao));
      topo.appendChild(meta);
      card.appendChild(topo);

      const rodape = el("div", "jogos-card-rodape");
      const info = el("div", "jogos-card-info");
      info.appendChild(el("span", "", j.ritmo === "rapido" ? "Rápido" : "Noite inteira"));
      info.appendChild(el("span", "", j.duracao));
      rodape.appendChild(info);

      if (j.disponivel) {
        const btn = el("button", "primary jogos-jogar-btn", "Jogar");
        btn.type = "button";
        btn.addEventListener("click", () => {
          if (window.JogosHub) window.JogosHub.abrirPartida(j.id, $("jogos-palco"));
        });
        rodape.appendChild(btn);
      } else {
        rodape.appendChild(el("span", "jogos-selo", "Em breve"));
      }
      card.appendChild(rodape);
      grid.appendChild(card);
    });
    raiz.appendChild(grid);
  }

  if (window.JogosHub) {
    window.JogosHub.configurar({
      getSb: () => sb,
      getSala: () => codigo,
      getEu: () => eu,
      getNomes: () => [nomeDe(0) || "Jogador 1", nomeDe(1) || "Jogador 2"],
      isJuntos: () => juntos(),
      isParceiroOnline: () => !!(typeof presentes !== "undefined" && presentes && presentes.has(1 - eu)),
      permitidoOusado: () => permitido("nivel", "picante") || permitido("nivel", "pesado"),
      permitidoIa: () => permitido("ia"),
      icone,
      aviso,
      aoAbrir: () => {
        if ($("tela-jogos")) $("tela-jogos").hidden = true;
        if ($("jogosVoltarWrap")) $("jogosVoltarWrap").hidden = true;
        if ($("jogos-palco")) $("jogos-palco").hidden = false;
      },
      aoSair: () => {
        if ($("jogos-palco")) $("jogos-palco").hidden = true;
        if ($("jogosVoltarWrap")) $("jogosVoltarWrap").hidden = false;
        if ($("tela-jogos")) $("tela-jogos").hidden = false;
        jogosRenderPrateleira();
      }
    });
  }

  iniciar();
})();