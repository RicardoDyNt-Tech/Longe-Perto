// Investigação Fase 2 — Longe & Perto
// Módulo dedicado: Quadro de Detetive Vivo (Verlet HiDPI + Broadcast),
// Linha do Tempo com detector de conflito, Modo Perícia UV/Lupa,
// Interrogatório ao Vivo IA, Teoria às Cegas, Dossiê e Áudio Tátil Web Audio.
(function () {
  let cfg = {};
  let canalFase2 = null;
  let salaAtiva = null;
  let casoAtivo = null;
  let estadoExtra = {
    linha_tempo: [],
    interrogatorio: { perguntas_usadas: 0, limite: 5, historico: [] },
    dossie: {},
    iniciado_em: null
  };

  // Estado do Quadro de Detetive Vivo
  let quadroAtivo = null;
  let rafId = null;
  let focoId = null;
  let modoLigarVivo = false;
  let origemToqueId = null;
  let destinoEtiqueta = null;
  let fioEditando = null;
  let ultimoBroadcast = 0;
  let arrastandoLocal = false;
  let cameraPorCaso = new Map();
  let limpezaFioGlobal = null;

  function cancelarArrasteFioGlobal() {
    if (!quadroAtivo) return;
    const tinha = !!quadroAtivo.fioArrastando;
    quadroAtivo.fioArrastando = null;
    arrastandoLocal = false;
    if (tinha) {
      enviarBroadcast("wire-end", {});
      acordarFisica();
    }
  }

  function registrarLimpezaFioGlobal() {
    if (limpezaFioGlobal) return;
    limpezaFioGlobal = () => cancelarArrasteFioGlobal();
    window.addEventListener("pointerup", limpezaFioGlobal);
    window.addEventListener("pointercancel", limpezaFioGlobal);
    window.addEventListener("blur", limpezaFioGlobal);
  }

  function removerLimpezaFioGlobal() {
    if (!limpezaFioGlobal) return;
    window.removeEventListener("pointerup", limpezaFioGlobal);
    window.removeEventListener("pointercancel", limpezaFioGlobal);
    window.removeEventListener("blur", limpezaFioGlobal);
    limpezaFioGlobal = null;
  }
  let dlgInterrogatorioEl = null;
  let interrogando = false;
  let suspeitoInterrogadoId = null;
  let teoriaEstado = { carregado: false, status: [], reveladas: null, debateFim: 0 };
  let timerDebateId = null;
  let audioCtx = null;
  let climaNo = null;
  let dlgArquivoEl = null;

  function somLigado() {
    try { return localStorage.getItem("lp-inv-som") === "1"; } catch (_) { return false; }
  }
  function climaLigado() {
    try { return localStorage.getItem("lp-inv-clima") === "1"; } catch (_) { return false; }
  }

  const STATUS_SUSPEITO = [
    { id: "neutro", label: "Em análise" },
    { id: "suspeito", label: "Suspeito" },
    { id: "alibi", label: "Álibi confirmado" },
    { id: "descartado", label: "Descartado" }
  ];

  function el(tag, cls, txt) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = txt;
    return n;
  }

  function icone(nome, tam = 16, cls = "") {
    if (typeof cfg.icone === "function") return cfg.icone(nome, tam, cls);
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("class", `icone icone-${tam}` + (cls ? " " + cls : ""));
    s.setAttribute("aria-hidden", "true");
    const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
    u.setAttribute("href", `icones.svg#${nome}`);
    s.appendChild(u);
    return s;
  }

  function getSb() { return typeof cfg.getSb === "function" ? cfg.getSb() : null; }
  function getEu() { return typeof cfg.getEu === "function" ? cfg.getEu() : 0; }
  function getNomeDe(idx) { return typeof cfg.getNomeDe === "function" ? cfg.getNomeDe(idx) : (idx === 0 ? "J1" : "J2"); }
  function avisar(msg) { if (typeof cfg.aviso === "function") cfg.aviso(msg); }
  function vibrar(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) { } }

  function getImersao() {
    return window.InvImersao && typeof window.InvImersao.getEstado === "function"
      ? window.InvImersao.getEstado()
      : { grifos: {}, quadro: { cartoes: [], fios: [], status_suspeitos: {}, posicoes: {} }, delegado_historico: [] };
  }

  async function salvarQuadro(novoQuadro) {
    if (window.InvImersao && typeof window.InvImersao.salvarImersao === "function") {
      return window.InvImersao.salvarImersao({ quadro: novoQuadro });
    }
    return false;
  }

  function normalizarExtra(row) {
    const lt = Array.isArray(row && row.linha_tempo) ? row.linha_tempo : [];
    const irRaw = row && row.interrogatorio && typeof row.interrogatorio === "object" ? row.interrogatorio : {};
    const interrogatorio = {
      perguntas_usadas: Number(irRaw.perguntas_usadas || 0) || 0,
      limite: Number(irRaw.limite || 5) || 5,
      historico: Array.isArray(irRaw.historico) ? irRaw.historico : []
    };
    const dossie = row && row.dossie && typeof row.dossie === "object" ? row.dossie : {};
    const iniciado_em = (row && row.iniciado_em) || null;
    return { linha_tempo: lt, interrogatorio, dossie, iniciado_em };
  }

  async function salvarExtra(patch) {
    const sb = getSb();
    if (!sb || !salaAtiva || !casoAtivo) return false;
    estadoExtra = { ...estadoExtra, ...(patch || {}) };
    try {
      const im = getImersao();
      const { error } = await sb
        .from("investigacao_imersao")
        .upsert(
          {
            sala_codigo: salaAtiva,
            caso_id: casoAtivo,
            grifos: im.grifos || {},
            quadro: im.quadro || { cartoes: [], fios: [], status_suspeitos: {} },
            delegado_historico: im.delegado_historico || [],
            linha_tempo: estadoExtra.linha_tempo,
            interrogatorio: estadoExtra.interrogatorio,
            dossie: estadoExtra.dossie,
            atualizado_em: new Date().toISOString()
          },
          { onConflict: "sala_codigo,caso_id" }
        );
      return !error;
    } catch (_) {
      return false;
    }
  }

  function pararAnimacaoQuadro() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerDebateId) {
      clearInterval(timerDebateId);
      timerDebateId = null;
    }
  }

  async function desconectar() {
    pararAnimacaoQuadro();
    removerLimpezaFioGlobal();
    pararClima();
    quadroAtivo = null;
    focoId = null;
    modoLigarVivo = false;
    origemToqueId = null;
    destinoEtiqueta = null;
    fioEditando = null;
    const sb = getSb();
    if (canalFase2 && sb) {
      try { await sb.removeChannel(canalFase2); } catch (_) { }
    }
    canalFase2 = null;
    salaAtiva = null;
    casoAtivo = null;
    estadoExtra = normalizarExtra(null);
    teoriaEstado = { carregado: false, status: [], reveladas: null, debateFim: 0 };
    suspeitoInterrogadoId = null;
  }

  async function conectarCaso(salaCodigo, casoId) {
    const sb = getSb();
    if (!sb || !salaCodigo || !casoId) return;
    if (salaAtiva === salaCodigo && casoAtivo === casoId && canalFase2) return;

    await desconectar();
    salaAtiva = salaCodigo;
    casoAtivo = casoId;

    try {
      const { data } = await sb
        .from("investigacao_imersao")
        .select("linha_tempo, interrogatorio, dossie, iniciado_em")
        .eq("sala_codigo", salaCodigo)
        .eq("caso_id", casoId)
        .maybeSingle();
      if (data) estadoExtra = normalizarExtra(data);
    } catch (_) { }

    try {
      canalFase2 = sb
        .channel(`inv-fase2-${salaCodigo}-${casoId}`, {
          config: { broadcast: { self: false } }
        })
        .on("broadcast", { event: "card-move" }, ({ payload }) => {
          if (!payload || !quadroAtivo || payload.autor === getEu()) return;
          aplicarPosicaoRemota(payload.id, payload.x, payload.y);
        })
        .on("broadcast", { event: "wire-drag" }, ({ payload }) => {
          if (!payload || !quadroAtivo || payload.autor === getEu()) return;
          quadroAtivo.fioRemoto = { de: payload.de, x: payload.x, y: payload.y };
          acordarFisica();
        })
        .on("broadcast", { event: "wire-end" }, ({ payload }) => {
          if (!payload || !quadroAtivo || payload.autor === getEu()) return;
          quadroAtivo.fioRemoto = null;
          acordarFisica();
        })
        .on("broadcast", { event: "teoria-update" }, () => {
          carregarStatusTeorias().then(() => {
            if (typeof cfg.renderizar === "function") cfg.renderizar();
          });
        })
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "investigacao_imersao",
            filter: `sala_codigo=eq.${salaCodigo}`
          },
          payload => {
            const row = payload && (payload.new || payload.old);
            if (!row || row.caso_id !== casoAtivo) return;
            estadoExtra = payload.eventType === "DELETE" ? normalizarExtra(null) : normalizarExtra(row);
            if (dlgInterrogatorioEl && dlgInterrogatorioEl.open) renderizarConteudoInterrogatorio();
            if (arrastandoLocal) return;
            if (typeof cfg.aoAtualizarFase2 === "function") cfg.aoAtualizarFase2();
          }
        )
        .subscribe();
    } catch (_) { }
  }

  function enviarBroadcast(evento, payload) {
    if (!canalFase2) return;
    const agora = performance.now();
    if (evento !== "wire-end" && agora - ultimoBroadcast < 33) return;
    ultimoBroadcast = agora;
    try {
      canalFase2.send({ type: "broadcast", event: evento, payload: { ...payload, autor: getEu() } });
    } catch (_) { }
  }

  // ---------------------------------------------------------------------------
  // Fase 2 — Motor de Física de Corda (Verlet em Canvas HiDPI) + Mural Livre
  // ---------------------------------------------------------------------------
  const CARD_W = 184;
  const CARD_H_EST = 128;
  const VERLET_NOS = 12;

  function prefereMenosMovimento() {
    try { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (_) { return false; }
  }

  function criarCorda(x1, y1, x2, y2) {
    const nos = [];
    for (let i = 0; i < VERLET_NOS; i++) {
      const t = i / (VERLET_NOS - 1);
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * 24;
      nos.push({ x, y, ox: x, oy: y });
    }
    return nos;
  }

  function passoVerlet(nos, x1, y1, x2, y2, reduzido) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const compTotal = Math.max(dist * 1.12, dist + 28);
    const segLen = compTotal / (VERLET_NOS - 1);

    if (reduzido) {
      const flecha = Math.min(42, Math.max(18, dist * 0.16));
      for (let i = 0; i < VERLET_NOS; i++) {
        const t = i / (VERLET_NOS - 1);
        nos[i].x = x1 + (x2 - x1) * t;
        nos[i].y = y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * flecha;
        nos[i].ox = nos[i].x;
        nos[i].oy = nos[i].y;
      }
      return 0;
    }

    let maxVel = 0;
    const grav = 0.46;
    const amort = 0.94;

    for (let i = 1; i < VERLET_NOS - 1; i++) {
      const n = nos[i];
      const vx = (n.x - n.ox) * amort;
      const vy = (n.y - n.oy) * amort;
      n.ox = n.x;
      n.oy = n.y;
      n.x += vx;
      n.y += vy + grav;
      const v = Math.hypot(vx, vy);
      if (v > maxVel) maxVel = v;
    }

    nos[0].x = x1; nos[0].y = y1;
    nos[VERLET_NOS - 1].x = x2; nos[VERLET_NOS - 1].y = y2;

    for (let iter = 0; iter < 6; iter++) {
      nos[0].x = x1; nos[0].y = y1;
      nos[VERLET_NOS - 1].x = x2; nos[VERLET_NOS - 1].y = y2;
      for (let i = 0; i < VERLET_NOS - 1; i++) {
        const a = nos[i];
        const b = nos[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const diff = (segLen - d) / d;
        const ox = dx * diff * 0.5;
        const oy = dy * diff * 0.5;
        if (i !== 0) { a.x -= ox; a.y -= oy; }
        if (i + 1 !== VERLET_NOS - 1) { b.x += ox; b.y += oy; }
      }
    }

    return maxVel;
  }

  function calcularLayoutAuto(suspeitos, cartoes) {
    const pos = {};
    const colGap = 216;
    const rowGap = 206; // >= 78px de respiro livre entre a base de um cartão (128px) e a tachinha do próximo
    const padX = 22;
    const padY = 26;

    const provas = cartoes.filter(c => c.tipo !== "postit");
    const postits = cartoes.filter(c => c.tipo === "postit");

    let yAtual = padY;
    suspeitos.forEach((s, i) => {
      const col = i % 3;
      const lin = Math.floor(i / 3);
      pos[`susp-${s.id}`] = { x: padX + col * colGap, y: yAtual + lin * rowGap };
    });
    if (suspeitos.length) {
      yAtual += Math.ceil(suspeitos.length / 3) * rowGap;
    }

    // Deslocamento diagonal (+96px) para provas nunca ficarem exatamente na vertical abaixo do suspeito
    const offsetProvas = 96;
    provas.forEach((c, i) => {
      const col = i % 3;
      const lin = Math.floor(i / 3);
      pos[c.id] = { x: padX + offsetProvas + col * colGap, y: yAtual + lin * rowGap };
    });
    if (provas.length) {
      yAtual += Math.ceil(provas.length / 3) * rowGap;
    }

    // Post-its abaixo com respiro amplo e leve variação horizontal
    const offsetPostits = 36;
    postits.forEach((c, i) => {
      const col = i % 3;
      const lin = Math.floor(i / 3);
      pos[c.id] = { x: padX + offsetPostits + col * colGap, y: yAtual + lin * rowGap };
    });

    return pos;
  }

  function centroTachinha(posMap, cardId) {
    const p = posMap[cardId];
    if (!p) return null;
    return { x: p.x + CARD_W / 2, y: p.y + 2 };
  }

  function aplicarPosicaoRemota(cardId, x, y) {
    if (!quadroAtivo) return;
    quadroAtivo.posicoes[cardId] = { x, y };
    const cardEl = quadroAtivo.palco.querySelector(`[data-q-id="${CSS.escape(cardId)}"]`);
    if (cardEl) {
      cardEl.style.left = `${x}px`;
      cardEl.style.top = `${y}px`;
    }
    acordarFisica();
  }

  function acordarFisica() {
    if (!quadroAtivo) return;
    quadroAtivo.quadrosAtivos = 45;
    if (!rafId) {
      rafId = requestAnimationFrame(loopFisica);
    }
  }

  function trazarCaminhoCorda(ctx, nos, offsetY) {
    ctx.beginPath();
    ctx.moveTo(nos[0].x, nos[0].y + offsetY);
    for (let i = 1; i < nos.length - 1; i++) {
      const mx = (nos[i].x + nos[i + 1].x) / 2;
      const my = (nos[i].y + nos[i + 1].y) / 2 + offsetY;
      ctx.quadraticCurveTo(nos[i].x, nos[i].y + offsetY, mx, my);
    }
    ctx.lineTo(nos[nos.length - 1].x, nos[nos.length - 1].y + offsetY);
  }

  function desenharCurva(ctx, nos, cor, corTextura, corSombra, alpha, sombra) {
    if (!nos || nos.length < 2) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Sombra suave projetada no mural abaixo da curva
    if (sombra) {
      ctx.globalAlpha = alpha * 0.2;
      ctx.strokeStyle = corSombra;
      ctx.lineWidth = 4.6;
      trazarCaminhoCorda(ctx, nos, 6);
      ctx.stroke();
    }

    // Fio principal
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = cor;
    ctx.lineWidth = 2.8;
    trazarCaminhoCorda(ctx, nos, 0);
    ctx.stroke();

    // Textura sutil de barbante trançado
    ctx.globalAlpha = alpha * 0.32;
    ctx.strokeStyle = corTextura;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    trazarCaminhoCorda(ctx, nos, -0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    // Relevo sutil das pontas presas nas tachinhas
    [nos[0], nos[nos.length - 1]].forEach(pt => {
      ctx.globalAlpha = alpha * 0.25;
      ctx.fillStyle = corSombra;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y + 3, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  function loopFisica() {
    rafId = null;
    if (!quadroAtivo || !document.body.contains(quadroAtivo.canvas)) return;

    const q = quadroAtivo;
    const canvas = q.canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = q.larguraMundo;
    const h = q.alturaMundo;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const estilo = getComputedStyle(document.documentElement);
    const corFio = (estilo.getPropertyValue("--desafio") || estilo.getPropertyValue("--acc") || "#b54b3c").trim();
    const corPonto = (estilo.getPropertyValue("--line") || "#555555").trim();
    const corTextura = (estilo.getPropertyValue("--s1") || "#ffffff").trim();
    const corSombra = (estilo.getPropertyValue("--ink") || "#000000").trim();
    const reduzido = prefereMenosMovimento();

    // Grade pontilhada sutil no fundo do Canvas
    ctx.save();
    ctx.fillStyle = corPonto;
    ctx.globalAlpha = 0.55;
    for (let gx = 16; gx < w; gx += 24) {
      for (let gy = 16; gy < h; gy += 24) {
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }
    ctx.restore();

    let maxVel = 0;

    (q.fios || []).forEach(fio => {
      const pA = centroTachinha(q.posicoes, fio.de);
      const pB = centroTachinha(q.posicoes, fio.para);
      if (!pA || !pB) return;

      if (!q.cordas.has(fio.id)) {
        q.cordas.set(fio.id, criarCorda(pA.x, pA.y, pB.x, pB.y));
      }
      const nos = q.cordas.get(fio.id);
      const v = passoVerlet(nos, pA.x, pA.y, pB.x, pB.y, reduzido);
      if (v > maxVel) maxVel = v;

      const conectadoFoco = !focoId || fio.de === focoId || fio.para === focoId;
      desenharCurva(ctx, nos, corFio, corTextura, corSombra, conectadoFoco ? 0.94 : 0.16, true);

      const tagEl = q.etiquetasEls.get(fio.id);
      if (tagEl) {
        const meio = nos[Math.floor(VERLET_NOS / 2)];
        tagEl.style.left = `${Math.round(meio.x)}px`;
        tagEl.style.top = `${Math.round(meio.y)}px`;
        tagEl.classList.toggle("inv-vivo-dim", !conectadoFoco);
      }
    });

    // Fio sendo puxado pelo usuário local
    if (q.fioArrastando) {
      const pA = centroTachinha(q.posicoes, q.fioArrastando.de);
      if (pA) {
        if (!q.cordaAtiva) q.cordaAtiva = criarCorda(pA.x, pA.y, q.fioArrastando.x, q.fioArrastando.y);
        passoVerlet(q.cordaAtiva, pA.x, pA.y, q.fioArrastando.x, q.fioArrastando.y, reduzido);
        desenharCurva(ctx, q.cordaAtiva, corFio, corTextura, corSombra, 0.95, true);
        maxVel = 1;
      }
    } else {
      q.cordaAtiva = null;
    }

    // Fio sendo puxado pelo parceiro (Broadcast)
    if (q.fioRemoto) {
      const pA = centroTachinha(q.posicoes, q.fioRemoto.de);
      if (pA) {
        if (!q.cordaRemota) q.cordaRemota = criarCorda(pA.x, pA.y, q.fioRemoto.x, q.fioRemoto.y);
        passoVerlet(q.cordaRemota, pA.x, pA.y, q.fioRemoto.x, q.fioRemoto.y, reduzido);
        desenharCurva(ctx, q.cordaRemota, corFio, corTextura, corSombra, 0.72, true);
        maxVel = 1;
      }
    } else {
      q.cordaRemota = null;
    }

    q.quadrosAtivos = Math.max(0, (q.quadrosAtivos || 0) - 1);
    if (!reduzido && (maxVel > 0.08 || q.quadrosAtivos > 0 || q.fioArrastando || q.fioRemoto)) {
      rafId = requestAnimationFrame(loopFisica);
    }
  }

  function criarAvatarResiliente(s, casoIdArg) {
    const wrap = el("div", "inv-q-avatar");
    const inicial = ((s && s.nome ? String(s.nome).trim()[0] : "?") || "?").toUpperCase();
    const casoObj = typeof cfg.getCaso === "function" ? cfg.getCaso() : null;
    const casoId = casoIdArg || (casoObj && casoObj.id) || casoAtivo || "";
    const rawRetrato = s && s.retrato ? String(s.retrato).trim() : "";
    const caminho = rawRetrato || (casoId && s && s.id ? `casos/${casoId}/${s.id}` : "");
    if (!caminho) {
      wrap.appendChild(el("span", "inv-q-avatar-ini", inicial));
      return wrap;
    }
    const base = caminho.replace(/\.(jpg|jpeg|png|svg|webp)$/i, "");
    const exts = [".jpg", ".png", ".svg"];
    let idx = 0;
    const img = document.createElement("img");
    img.className = "inv-q-avatar-img";
    img.alt = s.nome || "Suspeito";
    img.src = base + exts[idx];
    img.addEventListener("error", () => {
      idx++;
      if (idx < exts.length) img.src = base + exts[idx];
      else {
        wrap.textContent = "";
        wrap.appendChild(el("span", "inv-q-avatar-ini", inicial));
      }
    });
    wrap.appendChild(img);
    return wrap;
  }

  function renderizarQuadroVivo(raiz, opcoes) {
    if (!raiz) return;
    pararAnimacaoQuadro();

    const dossie = (opcoes && opcoes.dossie) || (typeof cfg.getDossie === "function" ? cfg.getDossie() : null);
    const partida = (opcoes && opcoes.partida) || (typeof cfg.getPartida === "function" ? cfg.getPartida() : null);
    const suspeitos = (dossie && Array.isArray(dossie.suspeitos)) ? dossie.suspeitos : [];
    const im = getImersao();
    const quadro = im.quadro || { cartoes: [], fios: [], status_suspeitos: {}, posicoes: {} };
    const cartoes = Array.isArray(quadro.cartoes) ? quadro.cartoes : [];
    const fios = Array.isArray(quadro.fios) ? quadro.fios : [];
    const statusMap = quadro.status_suspeitos && typeof quadro.status_suspeitos === "object" ? quadro.status_suspeitos : {};
    const marcasLegado = (partida && partida.marcacoes) || {};

    const layoutPadrao = calcularLayoutAuto(suspeitos, cartoes);
    const posSalvas = quadro.posicoes && typeof quadro.posicoes === "object" ? quadro.posicoes : {};
    const posicoes = {};
    Object.keys(layoutPadrao).forEach(id => {
      const s = posSalvas[id];
      posicoes[id] = s && typeof s.x === "number" && typeof s.y === "number"
        ? { x: s.x, y: s.y }
        : { ...layoutPadrao[id] };
    });

    const todosIds = Object.keys(posicoes);
    let maxX = 520;
    let maxY = 440;
    todosIds.forEach(id => {
      maxX = Math.max(maxX, posicoes[id].x + CARD_W + 40);
      maxY = Math.max(maxY, posicoes[id].y + CARD_H_EST + 60);
    });

    const secao = el("section", "inv-quadro-sec inv-vivo-sec");

    // Cabeçalho + ações
    const barra = el("div", "inv-quadro-barra");
    barra.appendChild(el("p", "inv-grupo-titulo", "Quadro de detetive vivo"));
    const acoes = el("div", "inv-quadro-acoes");

    const btnLigar = el("button", "secondary inv-quadro-btn");
    btnLigar.type = "button";
    btnLigar.setAttribute("aria-pressed", modoLigarVivo ? "true" : "false");
    btnLigar.append(icone("link-2", 16), el("span", "", modoLigarVivo ? "Concluir ligação" : "Ligar pistas"));
    btnLigar.addEventListener("click", () => {
      modoLigarVivo = !modoLigarVivo;
      origemToqueId = null;
      destinoEtiqueta = null;
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    });
    acoes.appendChild(btnLigar);

    if (focoId) {
      const btnSairFoco = el("button", "secondary inv-quadro-btn");
      btnSairFoco.type = "button";
      btnSairFoco.append(icone("crosshair", 16), el("span", "", "Sair do foco"));
      btnSairFoco.addEventListener("click", () => {
        focoId = null;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      acoes.appendChild(btnSairFoco);
    }

    barra.appendChild(acoes);
    secao.appendChild(barra);

    if (modoLigarVivo) {
      secao.appendChild(
        el("p", "inv-grifo-dica", origemToqueId
          ? "Toque no segundo cartão para prender o barbante."
          : "Toque em dois cartões ou arraste direto da tachinha no topo de um cartão.")
      );
    }

    // Form rápido de post-it
    const formPostit = el("form", "inv-q-postit-form");
    const inpPostit = document.createElement("input");
    inpPostit.type = "text";
    inpPostit.maxLength = 120;
    inpPostit.placeholder = "Novo post-it rápido...";
    inpPostit.setAttribute("aria-label", "Texto do post-it");
    const btnAddPostit = el("button", "secondary inv-q-postit-btn");
    btnAddPostit.type = "submit";
    btnAddPostit.append(icone("plus", 16), el("span", "", "Post-it"));
    formPostit.append(inpPostit, btnAddPostit);
    formPostit.addEventListener("submit", async ev => {
      ev.preventDefault();
      const txt = inpPostit.value.trim();
      if (!txt) return;
      const novoId = "postit-" + Date.now().toString(36);
      const novosCartoes = cartoes.concat({
        id: novoId,
        tipo: "postit",
        titulo: "Post-it",
        resumo: txt,
        autor: getEu()
      });
      const novasPos = { ...posicoes, [novoId]: { x: 24, y: Math.max(24, maxY - 120) } };
      inpPostit.value = "";
      await salvarQuadro({ ...quadro, cartoes: novosCartoes, posicoes: novasPos });
      if (typeof cfg.tocarSom === "function") cfg.tocarSom("tachinha");
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    });
    secao.appendChild(formPostit);

    // Viewport do Mural Livre com Pan + Zoom
    const viewport = el("div", "inv-vivo-viewport");
    const palco = el("div", "inv-vivo-palco");
    palco.style.width = `${maxX}px`;
    palco.style.height = `${maxY}px`;

    const canvas = document.createElement("canvas");
    canvas.className = "inv-vivo-canvas";
    canvas.setAttribute("aria-hidden", "true");
    palco.appendChild(canvas);

    const camadaEtiquetas = el("div", "inv-vivo-etiquetas");
    palco.appendChild(camadaEtiquetas);

    const chaveCam = `${salaAtiva || ""}:${casoAtivo || ""}`;
    const camSalva = cameraPorCaso.get(chaveCam) || null;
    let zoom = camSalva ? camSalva.zoom : 0.78;
    let panX = camSalva ? camSalva.panX : 0;
    let panY = camSalva ? camSalva.panY : 0;

    function salvarCamera() {
      cameraPorCaso.set(chaveCam, { zoom, panX, panY });
    }

    function aplicarTransform() {
      palco.style.transform = `translate3d(${Math.round(panX)}px, ${Math.round(panY)}px, 0) scale(${zoom})`;
      salvarCamera();
    }

    function expandirMundoSePreciso(x, y) {
      const novoW = Math.max(quadroAtivo ? quadroAtivo.larguraMundo : maxX, x + CARD_W + 80);
      const novoH = Math.max(quadroAtivo ? quadroAtivo.alturaMundo : maxY, y + CARD_H_EST + 80);
      if (quadroAtivo && (novoW > quadroAtivo.larguraMundo || novoH > quadroAtivo.alturaMundo)) {
        quadroAtivo.larguraMundo = novoW;
        quadroAtivo.alturaMundo = novoH;
        palco.style.width = `${novoW}px`;
        palco.style.height = `${novoH}px`;
      }
    }

    function enquadrar() {
      const r = viewport.getBoundingClientRect();
      const vw = r.width || 358;
      const vh = r.height || 380;
      if (!todosIds.length) {
        zoom = 1; panX = 0; panY = 0; aplicarTransform(); return;
      }
      let minX = Infinity, minY = Infinity, mx = -Infinity, my = -Infinity;
      todosIds.forEach(id => {
        const p = posicoes[id];
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        mx = Math.max(mx, p.x + CARD_W);
        my = Math.max(my, p.y + CARD_H_EST);
      });
      const bw = Math.max(180, mx - minX + 24);
      const bh = Math.max(180, my - minY + 24);
      zoom = Math.max(0.55, Math.min(1.05, Math.min(vw / bw, vh / bh)));
      panX = (vw - bw * zoom) / 2 - (minX - 12) * zoom;
      panY = Math.max(8, (vh - bh * zoom) / 2 - (minY - 12) * zoom);
      aplicarTransform();
    }

    function telaParaMundo(clientX, clientY) {
      const r = viewport.getBoundingClientRect();
      return {
        x: (clientX - r.left - panX) / zoom,
        y: (clientY - r.top - panY) / zoom
      };
    }

    // Barra flutuante de controle (-, +, Enquadrar, Auto-organizar)
    const ctrlBar = el("div", "inv-vivo-bar");
    const bMenos = el("button", "inv-vivo-ctrl", "-");
    bMenos.type = "button";
    bMenos.setAttribute("aria-label", "Diminuir zoom");
    bMenos.addEventListener("click", () => { zoom = Math.max(0.5, Number((zoom - 0.12).toFixed(2))); aplicarTransform(); });

    const bMais = el("button", "inv-vivo-ctrl", "+");
    bMais.type = "button";
    bMais.setAttribute("aria-label", "Aumentar zoom");
    bMais.addEventListener("click", () => { zoom = Math.min(1.35, Number((zoom + 0.12).toFixed(2))); aplicarTransform(); });

    const bEnq = el("button", "inv-vivo-ctrl");
    bEnq.type = "button";
    bEnq.append(icone("maximize-2", 14), el("span", "", "Enquadrar"));
    bEnq.addEventListener("click", enquadrar);

    const bAuto = el("button", "inv-vivo-ctrl");
    bAuto.type = "button";
    bAuto.append(icone("sparkles", 14), el("span", "", "Auto-organizar"));
    bAuto.addEventListener("click", async () => {
      const novoLayout = calcularLayoutAuto(suspeitos, cartoes);
      Object.keys(novoLayout).forEach(id => {
        posicoes[id] = { ...novoLayout[id] };
        const elC = palco.querySelector(`[data-q-id="${CSS.escape(id)}"]`);
        if (elC) {
          elC.classList.add("inv-vivo-anim");
          elC.style.left = `${novoLayout[id].x}px`;
          elC.style.top = `${novoLayout[id].y}px`;
          setTimeout(() => elC.classList.remove("inv-vivo-anim"), 360);
        }
      });
      acordarFisica();
      enquadrar();
      await salvarQuadro({ ...quadro, posicoes });
      avisar("Quadro organizado.");
    });

    ctrlBar.append(bMenos, bMais, bEnq, bAuto);

    // Pan no fundo do mural
    let panArrastando = null;
    viewport.addEventListener("pointerdown", ev => {
      if (ev.target !== viewport && ev.target !== palco) return;
      panArrastando = { sx: ev.clientX, sy: ev.clientY, ox: panX, oy: panY };
      try { viewport.setPointerCapture(ev.pointerId); } catch (_) { }
    });
    viewport.addEventListener("pointermove", ev => {
      if (!panArrastando) return;
      panX = panArrastando.ox + (ev.clientX - panArrastando.sx);
      panY = panArrastando.oy + (ev.clientY - panArrastando.sy);
      aplicarTransform();
    });
    const encerrarPan = () => { panArrastando = null; };
    viewport.addEventListener("pointerup", encerrarPan);
    viewport.addEventListener("pointercancel", encerrarPan);

    const mapaNomes = new Map();
    const conectadosFoco = new Set();
    if (focoId) {
      conectadosFoco.add(focoId);
      fios.forEach(f => {
        if (f.de === focoId) conectadosFoco.add(f.para);
        if (f.para === focoId) conectadosFoco.add(f.de);
      });
    }

    async function removerFio(fioId) {
      const novosFios = fios.filter(f => f.id !== fioId);
      fioEditando = null;
      await salvarQuadro({ ...quadro, fios: novosFios, posicoes });
      if (typeof cfg.tocarSom === "function") cfg.tocarSom("cortar");
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    }

    function criarConexaoPendente(de, para) {
      if (!de || !para || de === para) return;
      vibrar(18);
      if (typeof cfg.tocarSom === "function") cfg.tocarSom("tachinha");
      destinoEtiqueta = { de, para };
      origemToqueId = null;
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    }

    function conectarEventosCartao(card, pinBtn, cardId, idx) {
      const tilt = ((idx % 3) - 1) * 0.9;
      card.style.setProperty("--inv-tilt", `${tilt}deg`);
      card.style.left = `${posicoes[cardId].x}px`;
      card.style.top = `${posicoes[cardId].y}px`;
      if (focoId && !conectadosFoco.has(cardId)) card.classList.add("inv-vivo-dim");
      if (focoId === cardId) card.classList.add("inv-vivo-focado");
      if (origemToqueId === cardId) card.classList.add("inv-q-origem");

      // Arraste da tachinha para puxar fio vivo
      pinBtn.addEventListener("pointerdown", ev => {
        ev.stopPropagation();
        ev.preventDefault();
        arrastandoLocal = true;
        const pt = telaParaMundo(ev.clientX, ev.clientY);
        if (quadroAtivo) quadroAtivo.fioArrastando = { de: cardId, x: pt.x, y: pt.y };
        acordarFisica();
        try { pinBtn.setPointerCapture(ev.pointerId); } catch (_) { }
      });
      pinBtn.addEventListener("pointermove", ev => {
        if (!quadroAtivo || !quadroAtivo.fioArrastando || quadroAtivo.fioArrastando.de !== cardId) return;
        const pt = telaParaMundo(ev.clientX, ev.clientY);
        quadroAtivo.fioArrastando.x = pt.x;
        quadroAtivo.fioArrastando.y = pt.y;
        enviarBroadcast("wire-drag", { de: cardId, x: Math.round(pt.x), y: Math.round(pt.y) });
        acordarFisica();
      });
      const soltarFio = ev => {
        if (!quadroAtivo || !quadroAtivo.fioArrastando || quadroAtivo.fioArrastando.de !== cardId) return;
        const pt = telaParaMundo(ev.clientX, ev.clientY);
        quadroAtivo.fioArrastando = null;
        arrastandoLocal = false;
        enviarBroadcast("wire-end", {});
        // Encontra cartão sob o ponto solto
        let alvo = null;
        for (const id of Object.keys(posicoes)) {
          if (id === cardId) continue;
          const p = posicoes[id];
          if (pt.x >= p.x - 16 && pt.x <= p.x + CARD_W + 16 && pt.y >= p.y - 20 && pt.y <= p.y + CARD_H_EST + 20) {
            alvo = id;
            break;
          }
        }
        if (alvo) criarConexaoPendente(cardId, alvo);
        else acordarFisica();
      };
      pinBtn.addEventListener("pointerup", soltarFio);
      pinBtn.addEventListener("pointercancel", soltarFio);

      // Arraste do cartão no mural
      let drag = null;
      let ultimoTap = 0;
      card.addEventListener("pointerdown", ev => {
        if (ev.target.closest("select, button, input")) return;
        ev.stopPropagation();
        if (modoLigarVivo) {
          if (!origemToqueId) {
            origemToqueId = cardId;
            if (typeof cfg.renderizar === "function") cfg.renderizar();
          } else if (origemToqueId === cardId) {
            origemToqueId = null;
            if (typeof cfg.renderizar === "function") cfg.renderizar();
          } else {
            criarConexaoPendente(origemToqueId, cardId);
          }
          return;
        }
        const agora = Date.now();
        if (agora - ultimoTap < 300) {
          focoId = focoId === cardId ? null : cardId;
          if (typeof cfg.renderizar === "function") cfg.renderizar();
          return;
        }
        ultimoTap = agora;

        const pt = telaParaMundo(ev.clientX, ev.clientY);
        drag = {
          dx: pt.x - posicoes[cardId].x,
          dy: pt.y - posicoes[cardId].y,
          moveu: false
        };
        arrastandoLocal = true;
        card.classList.add("arrastando");
        try { card.setPointerCapture(ev.pointerId); } catch (_) { }
      });
      card.addEventListener("pointermove", ev => {
        if (!drag) return;
        const pt = telaParaMundo(ev.clientX, ev.clientY);
        const nx = Math.max(8, Math.round(pt.x - drag.dx));
        const ny = Math.max(12, Math.round(pt.y - drag.dy));
        posicoes[cardId] = { x: nx, y: ny };
        expandirMundoSePreciso(nx, ny);
        card.style.left = `${nx}px`;
        card.style.top = `${ny}px`;
        drag.moveu = true;
        enviarBroadcast("card-move", { id: cardId, x: nx, y: ny });
        acordarFisica();
      });
      const soltarCartao = async () => {
        if (!drag) return;
        const moveu = drag.moveu;
        drag = null;
        arrastandoLocal = false;
        card.classList.remove("arrastando");
        if (moveu) {
          acordarFisica();
          const imAtual = getImersao();
          const qAtual = (imAtual && imAtual.quadro) || quadro;
          await salvarQuadro({ ...qAtual, posicoes: { ...(qAtual.posicoes || {}), ...posicoes } });
        }
      };
      card.addEventListener("pointerup", soltarCartao);
      card.addEventListener("pointercancel", soltarCartao);
    }

    let idxCard = 0;

    // Cartões de suspeitos
    suspeitos.forEach(s => {
      const cid = `susp-${s.id}`;
      mapaNomes.set(cid, s.nome || "Suspeito");
      const stAtual = statusMap[s.id] || marcasLegado[s.id] || "neutro";
      const card = el("div", `inv-q-card inv-vivo-card inv-q-suspeito st-${stAtual}`);
      card.dataset.qId = cid;

      const pinBtn = el("button", "inv-vivo-pin");
      pinBtn.type = "button";
      pinBtn.setAttribute("aria-label", `Puxar fio de ${s.nome || "suspeito"}`);
      card.appendChild(pinBtn);

      const acSusp = el("div", "inv-vivo-card-acoes");
      const btnFoco = el("button", "inv-vivo-foco-btn");
      btnFoco.type = "button";
      btnFoco.setAttribute("aria-label", `Holofote em ${s.nome || "suspeito"}`);
      btnFoco.appendChild(icone("crosshair", 14));
      btnFoco.addEventListener("click", ev => {
        ev.stopPropagation();
        focoId = focoId === cid ? null : cid;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      acSusp.appendChild(btnFoco);
      card.appendChild(acSusp);

      const topoC = el("div", "inv-q-card-topo");
      topoC.appendChild(criarAvatarResiliente(s));
      const meta = el("div", "inv-q-card-meta");
      meta.appendChild(el("span", "inv-q-tipo", "SUSPEITO"));
      meta.appendChild(el("strong", "inv-q-nome", s.nome || "Suspeito"));
      topoC.appendChild(meta);
      card.appendChild(topoC);

      const sel = document.createElement("select");
      sel.className = "inv-q-status-sel";
      sel.setAttribute("aria-label", `Status de ${s.nome || "suspeito"}`);
      STATUS_SUSPEITO.forEach(op => {
        const o = document.createElement("option");
        o.value = op.id;
        o.textContent = op.label;
        sel.appendChild(o);
      });
      sel.value = stAtual;
      sel.addEventListener("change", async () => {
        const novoStatus = { ...statusMap, [s.id]: sel.value };
        await salvarQuadro({ ...quadro, status_suspeitos: novoStatus, posicoes });
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      card.appendChild(sel);

      conectarEventosCartao(card, pinBtn, cid, idxCard++);
      palco.appendChild(card);
    });

    // Cartões pinados (provas e post-its)
    cartoes.forEach(c => {
      const rotulo = c.tipo === "postit" ? (c.resumo || "Post-it").slice(0, 32) : (c.titulo || "Prova");
      mapaNomes.set(c.id, rotulo);
      const card = el("div", `inv-q-card inv-vivo-card inv-q-${c.tipo === "postit" ? "postit" : "prova"}`);
      card.dataset.qId = c.id;

      const pinBtn = el("button", "inv-vivo-pin");
      pinBtn.type = "button";
      pinBtn.setAttribute("aria-label", `Puxar fio de ${rotulo}`);
      card.appendChild(pinBtn);

      const acCard = el("div", "inv-vivo-card-acoes");
      const btnFoco = el("button", "inv-vivo-foco-btn");
      btnFoco.type = "button";
      btnFoco.setAttribute("aria-label", `Holofote em ${rotulo}`);
      btnFoco.appendChild(icone("crosshair", 14));
      btnFoco.addEventListener("click", ev => {
        ev.stopPropagation();
        focoId = focoId === c.id ? null : c.id;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      const btnRem = el("button", "inv-vivo-foco-btn inv-vivo-rem-btn");
      btnRem.type = "button";
      btnRem.setAttribute("aria-label", "Remover cartão");
      btnRem.appendChild(icone("x", 14));
      btnRem.addEventListener("click", async ev => {
        ev.stopPropagation();
        const novosCartoes = cartoes.filter(x => x.id !== c.id);
        const novosFios = fios.filter(f => f.de !== c.id && f.para !== c.id);
        delete posicoes[c.id];
        await salvarQuadro({ ...quadro, cartoes: novosCartoes, fios: novosFios, posicoes });
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      acCard.append(btnFoco, btnRem);
      card.appendChild(acCard);

      const cab = el("div", "inv-q-card-cab");
      cab.appendChild(el("span", "inv-q-tipo", c.tipo === "postit" ? `POST-IT · ${getNomeDe(c.autor)}` : "PROVA"));
      card.appendChild(cab);

      if (c.tipo !== "postit") card.appendChild(el("strong", "inv-q-nome", c.titulo || "Prova"));
      if (c.resumo) card.appendChild(el("p", "inv-q-resumo", c.resumo));

      conectarEventosCartao(card, pinBtn, c.id, idxCard++);
      palco.appendChild(card);
    });

    // Etiquetas penduradas nos barbantes
    const etiquetasEls = new Map();
    fios.forEach(fio => {
      const pill = el("button", "inv-vivo-etiqueta", fio.etiqueta || "Fio");
      pill.type = "button";
      pill.addEventListener("click", ev => {
        ev.stopPropagation();
        fioEditando = fio;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      camadaEtiquetas.appendChild(pill);
      etiquetasEls.set(fio.id, pill);
    });

    viewport.append(palco, ctrlBar);
    secao.appendChild(viewport);

    // Formulário de nova ligação (etiqueta opcional)
    if (destinoEtiqueta) {
      const boxFio = el("form", "inv-q-fio-form");
      const nA = mapaNomes.get(destinoEtiqueta.de) || "Cartão A";
      const nB = mapaNomes.get(destinoEtiqueta.para) || "Cartão B";
      boxFio.appendChild(el("p", "inv-q-fio-titulo", `Conectar: ${nA} e ${nB}`));
      const inpEt = document.createElement("input");
      inpEt.type = "text";
      inpEt.maxLength = 60;
      inpEt.placeholder = "Etiqueta no fio (ex.: Álibi no cinema)";
      inpEt.setAttribute("aria-label", "Etiqueta da conexão");
      const rowB = el("div", "inv-q-fio-btns");
      const bSalvar = el("button", "primary", "Prender barbante");
      bSalvar.type = "submit";
      const bCanc = el("button", "secondary", "Cancelar");
      bCanc.type = "button";
      bCanc.addEventListener("click", () => {
        destinoEtiqueta = null;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      rowB.append(bSalvar, bCanc);
      boxFio.append(inpEt, rowB);
      boxFio.addEventListener("submit", async ev => {
        ev.preventDefault();
        const jaExiste = fios.some(
          f => (f.de === destinoEtiqueta.de && f.para === destinoEtiqueta.para) ||
               (f.de === destinoEtiqueta.para && f.para === destinoEtiqueta.de)
        );
        if (!jaExiste) {
          const novosFios = fios.concat({
            id: "fio-" + Date.now().toString(36),
            de: destinoEtiqueta.de,
            para: destinoEtiqueta.para,
            etiqueta: inpEt.value.trim().slice(0, 60)
          });
          await salvarQuadro({ ...quadro, fios: novosFios, posicoes });
        }
        destinoEtiqueta = null;
        modoLigarVivo = false;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      secao.appendChild(boxFio);
    }

    // Editor rápido ao clicar na etiqueta pendurada no fio
    if (fioEditando) {
      const boxEd = el("form", "inv-q-fio-form");
      const nA = mapaNomes.get(fioEditando.de) || "Pista A";
      const nB = mapaNomes.get(fioEditando.para) || "Pista B";
      boxEd.appendChild(el("p", "inv-q-fio-titulo", `Fio: ${nA} — ${nB}`));
      const inpEd = document.createElement("input");
      inpEd.type = "text";
      inpEd.maxLength = 60;
      inpEd.value = fioEditando.etiqueta || "";
      inpEd.placeholder = "Editar etiqueta do fio...";
      const rowEd = el("div", "inv-q-fio-btns");
      const bOk = el("button", "primary", "Salvar");
      bOk.type = "submit";
      const bCortar = el("button", "secondary", "Cortar fio");
      bCortar.type = "button";
      bCortar.addEventListener("click", () => removerFio(fioEditando.id));
      const bFech = el("button", "linkbtn", "Fechar");
      bFech.type = "button";
      bFech.addEventListener("click", () => {
        fioEditando = null;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      rowEd.append(bOk, bCortar, bFech);
      boxEd.append(inpEd, rowEd);
      boxEd.addEventListener("submit", async ev => {
        ev.preventDefault();
        const novosFios = fios.map(f => f.id === fioEditando.id ? { ...f, etiqueta: inpEd.value.trim().slice(0, 60) } : f);
        fioEditando = null;
        await salvarQuadro({ ...quadro, fios: novosFios, posicoes });
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      secao.appendChild(boxEd);
    }

    raiz.appendChild(secao);

    quadroAtivo = {
      viewport,
      palco,
      canvas,
      posicoes,
      fios,
      cordas: new Map(),
      etiquetasEls,
      larguraMundo: maxX,
      alturaMundo: maxY,
      fioArrastando: null,
      fioRemoto: null,
      cordaAtiva: null,
      cordaRemota: null,
      quadrosAtivos: 45
    };
    registrarLimpezaFioGlobal();

    requestAnimationFrame(() => {
      if (camSalva) aplicarTransform();
      else enquadrar();
      acordarFisica();
    });
  }

  // ---------------------------------------------------------------------------
  // Fase 3.1 — Linha do Tempo do Crime + Detector de Conflito de Álibi
  // ---------------------------------------------------------------------------
  function horaParaMinutos(h) {
    const m = String(h || "").match(/^([0-2][0-9]):([0-5][0-9])$/);
    if (!m) return null;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh > 23 || mm > 59) return null;
    return hh * 60 + mm;
  }

  function detectarConflitosLinha(eventos) {
    const conflitos = new Set();
    for (let i = 0; i < eventos.length; i++) {
      const a = eventos[i];
      if (!a || !a.suspeito_id || a.suspeito_id === "geral") continue;
      const ma = horaParaMinutos(a.hora);
      if (ma === null) continue;
      const locA = String(a.local || "").trim().toLowerCase();
      if (!locA) continue;
      for (let j = i + 1; j < eventos.length; j++) {
        const b = eventos[j];
        if (!b || b.suspeito_id !== a.suspeito_id) continue;
        const mb = horaParaMinutos(b.hora);
        if (mb === null) continue;
        const locB = String(b.local || "").trim().toLowerCase();
        if (!locB || locA === locB) continue;
        if (Math.abs(ma - mb) <= 10) {
          conflitos.add(a.id);
          conflitos.add(b.id);
        }
      }
    }
    return conflitos;
  }

  function renderizarLinhaTempo(raiz, opcoes) {
    if (!raiz) return;
    const dossie = (opcoes && opcoes.dossie) || (typeof cfg.getDossie === "function" ? cfg.getDossie() : null);
    const suspeitos = (dossie && Array.isArray(dossie.suspeitos)) ? dossie.suspeitos : [];
    const docs = (dossie && Array.isArray(dossie.docs)) ? dossie.docs : [];
    const suspMap = new Map(suspeitos.map(s => [s.id, s.nome]));
    const docMap = new Map(docs.map(d => [d.id, d.titulo]));

    const sec = el("section", "inv-lt-sec");
    sec.appendChild(el("p", "inv-grupo-titulo", "Linha do tempo do crime"));

    // Formulário rápido
    const form = el("form", "inv-lt-form");
    const linha1 = el("div", "inv-lt-row");
    const inpHora = document.createElement("input");
    inpHora.type = "text";
    inpHora.maxLength = 5;
    inpHora.placeholder = "HH:MM";
    inpHora.setAttribute("aria-label", "Horário do evento");
    inpHora.className = "inv-lt-hora-inp";

    const selSusp = document.createElement("select");
    selSusp.setAttribute("aria-label", "Suspeito do evento");
    const opGeral = document.createElement("option");
    opGeral.value = "geral";
    opGeral.textContent = "Geral / Vítima";
    selSusp.appendChild(opGeral);
    suspeitos.forEach(s => {
      const o = document.createElement("option");
      o.value = s.id;
      o.textContent = s.nome;
      selSusp.appendChild(o);
    });
    linha1.append(inpHora, selSusp);

    const inpLocal = document.createElement("input");
    inpLocal.type = "text";
    inpLocal.maxLength = 60;
    inpLocal.placeholder = "Local (ex.: Biblioteca, Cinema)";
    inpLocal.setAttribute("aria-label", "Local do evento");

    const inpResumo = document.createElement("input");
    inpResumo.type = "text";
    inpResumo.maxLength = 140;
    inpResumo.placeholder = "O que aconteceu nesse horário...";
    inpResumo.setAttribute("aria-label", "Resumo do evento");

    const selDoc = document.createElement("select");
    selDoc.setAttribute("aria-label", "Documento relacionado (opcional)");
    const opSemDoc = document.createElement("option");
    opSemDoc.value = "";
    opSemDoc.textContent = "Sem documento vinculado";
    selDoc.appendChild(opSemDoc);
    docs.forEach(d => {
      const o = document.createElement("option");
      o.value = d.id;
      o.textContent = d.titulo;
      selDoc.appendChild(o);
    });

    const btnAdd = el("button", "primary", "Adicionar evento");
    btnAdd.type = "submit";
    form.append(linha1, inpLocal, inpResumo, selDoc, btnAdd);

    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const hora = inpHora.value.trim();
      const local = inpLocal.value.trim();
      const resumo = inpResumo.value.trim();
      if (horaParaMinutos(hora) === null) {
        avisar("Informe o horário no formato HH:MM (ex.: 21:15).");
        return;
      }
      if (!resumo) {
        avisar("Escreva um resumo curto do evento.");
        return;
      }
      const listaAtual = Array.isArray(estadoExtra.linha_tempo) ? estadoExtra.linha_tempo.slice() : [];
      listaAtual.push({
        id: "lt-" + Date.now().toString(36),
        hora,
        suspeito_id: selSusp.value || "geral",
        local,
        resumo,
        doc_id: selDoc.value || null,
        autor: getEu()
      });
      listaAtual.sort((a, b) => String(a.hora || "").localeCompare(String(b.hora || "")));
      inpHora.value = "";
      inpLocal.value = "";
      inpResumo.value = "";
      await salvarExtra({ linha_tempo: listaAtual });
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    });
    sec.appendChild(form);

    // Régua vertical cronológica
    const eventos = (Array.isArray(estadoExtra.linha_tempo) ? estadoExtra.linha_tempo.slice() : [])
      .sort((a, b) => String(a.hora || "").localeCompare(String(b.hora || "")));
    const conflitos = detectarConflitosLinha(eventos);

    if (!eventos.length) {
      sec.appendChild(el("p", "inv-sub", "Nenhum evento na linha do tempo ainda. Registre horários e locais para cruzar álibis."));
      raiz.appendChild(sec);
      return;
    }

    const regua = el("div", "inv-lt-regua");
    eventos.forEach(ev => {
      const temConflito = conflitos.has(ev.id);
      const item = el("div", "inv-lt-item" + (temConflito ? " conflito" : ""));

      const colHora = el("div", "inv-lt-col-hora");
      colHora.appendChild(el("span", "inv-lt-hora", ev.hora || "--:--"));
      colHora.appendChild(el("span", "inv-lt-ponto"));
      item.appendChild(colHora);

      const card = el("div", "inv-lt-card");
      const topoC = el("div", "inv-lt-card-topo");
      const tags = el("div", "inv-lt-tags");
      const nomeSusp = ev.suspeito_id && ev.suspeito_id !== "geral"
        ? (suspMap.get(ev.suspeito_id) || "Suspeito")
        : "Geral / Vítima";
      tags.appendChild(el("span", "inv-status-pill", nomeSusp));
      if (ev.local) tags.appendChild(el("span", "inv-status-pill", ev.local));
      if (temConflito) {
        const badge = el("span", "inv-lt-conflito-badge");
        badge.append(icone("alert-triangle", 14), el("span", "", "Conflito de horário"));
        tags.appendChild(badge);
      }
      topoC.appendChild(tags);

      const bRem = el("button", "linkbtn inv-q-rem", "Remover");
      bRem.type = "button";
      bRem.addEventListener("click", async () => {
        const nova = eventos.filter(x => x.id !== ev.id);
        await salvarExtra({ linha_tempo: nova });
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      topoC.appendChild(bRem);
      card.appendChild(topoC);

      card.appendChild(el("p", "inv-lt-resumo", ev.resumo || ""));
      if (ev.doc_id && docMap.has(ev.doc_id)) {
        card.appendChild(el("p", "inv-lt-doc-ref", `Fonte: ${docMap.get(ev.doc_id)}`));
      }

      item.appendChild(card);
      regua.appendChild(item);
    });
    sec.appendChild(regua);
    raiz.appendChild(sec);
  }

  // ---------------------------------------------------------------------------
  // Fase 3.2 — Modo Perícia (Luz Negra / UV e Lupa) nos Documentos
  // ---------------------------------------------------------------------------
  function enriquecerVestigiosUv(box) {
    if (!box || box.dataset.uvPrep === "1") return;
    box.dataset.uvPrep = "1";
    const alvos = box.querySelectorAll(".inv-grifo-txt, .inv-chat-txt");
    const reUv = /\[UV:\s*([^\]]+)\]|\b([0-2][0-9]:[0-5][0-9]|\d{2}\/\d{2}(?:\/\d{2,4})?|\d{3,6})\b/g;

    alvos.forEach(node => {
      const texto = node.textContent || "";
      if (!reUv.test(texto)) return;
      reUv.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let ult = 0;
      let m;
      while ((m = reUv.exec(texto)) !== null) {
        if (m.index > ult) frag.appendChild(document.createTextNode(texto.slice(ult, m.index)));
        if (m[1]) {
          frag.appendChild(el("span", "inv-uv-oculto", m[1].trim()));
        } else {
          frag.appendChild(el("span", "inv-uv-vestigio", m[0]));
        }
        ult = m.index + m[0].length;
      }
      if (ult < texto.length) frag.appendChild(document.createTextNode(texto.slice(ult)));
      node.textContent = "";
      node.appendChild(frag);
    });
  }

  function anexarModoPericia(corpo, acoes, doc) {
    if (!corpo || !acoes || !doc) return;
    const box = corpo.querySelector(".inv-doc-box");
    if (!box) return;
    enriquecerVestigiosUv(box);

    let modo = "normal"; // normal | lupa | uv
    const overlayUv = el("div", "inv-uv-overlay");
    overlayUv.hidden = true;
    overlayUv.setAttribute("aria-hidden", "true");
    box.classList.add("inv-doc-pericia-wrap");
    box.appendChild(overlayUv);

    function moverFeixe(clientX, clientY) {
      const r = box.getBoundingClientRect();
      const x = Math.round(clientX - r.left);
      const y = Math.round(clientY - r.top);
      overlayUv.style.background = `radial-gradient(circle 86px at ${x}px ${y}px, rgba(130, 100, 255, 0.14) 0%, rgba(16, 12, 34, 0.86) 72%)`;
    }

    box.addEventListener("pointermove", ev => {
      if (modo !== "uv") return;
      moverFeixe(ev.clientX, ev.clientY);
    });
    box.addEventListener("pointerdown", ev => {
      if (modo !== "uv") return;
      moverFeixe(ev.clientX, ev.clientY);
    });

    const btn = el("button", "secondary inv-btn-pericia");
    btn.type = "button";
    btn.setAttribute("aria-pressed", "false");
    btn.append(icone("search", 16), el("span", "", "Perícia"));

    btn.addEventListener("click", () => {
      modo = modo === "normal" ? "lupa" : (modo === "lupa" ? "uv" : "normal");
      box.classList.toggle("inv-pericia-lupa", modo === "lupa");
      box.classList.toggle("inv-pericia-uv", modo === "uv");
      overlayUv.hidden = modo !== "uv";
      if (modo === "uv") {
        const r = box.getBoundingClientRect();
        moverFeixe(r.left + r.width / 2, r.top + Math.min(120, r.height / 2));
      }
      btn.setAttribute("aria-pressed", modo !== "normal" ? "true" : "false");
      btn.querySelector("span").textContent = modo === "normal" ? "Perícia" : (modo === "lupa" ? "Perícia: Lupa" : "Perícia: UV");
    });

    acoes.appendChild(btn);
  }

  // ---------------------------------------------------------------------------
  // Fase 4.1 — Interrogatório ao Vivo com os Suspeitos (limite 5 perguntas)
  // ---------------------------------------------------------------------------
  function garantirDialogInterrogatorio() {
    if (dlgInterrogatorioEl && document.body.contains(dlgInterrogatorioEl)) return dlgInterrogatorioEl;
    let dlg = document.getElementById("dlgInvInterrogatorio");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "dlgInvInterrogatorio";
      dlg.className = "dlg inv-dlg-delegado";
      dlg.setAttribute("aria-labelledby", "invInterrogatorioTitulo");
      document.body.appendChild(dlg);
    }
    dlgInterrogatorioEl = dlg;
    return dlg;
  }

  async function enviarPerguntaInterrogatorio(suspeito, perguntaTxt) {
    if (interrogando || !suspeito) return;
    const sb = getSb();
    if (!sb || !salaAtiva || !casoAtivo) return;
    const permitidoIa = typeof cfg.permitidoIa === "function" ? !!cfg.permitidoIa() : true;
    if (!permitidoIa) {
      avisar("Ative 'Ideias da IA' nas Configurações da sala para interrogar suspeitos.");
      return;
    }

    const ir = estadoExtra.interrogatorio || { perguntas_usadas: 0, limite: 5, historico: [] };
    const limite = Number(ir.limite || 5) || 5;
    const usadas = Number(ir.perguntas_usadas || 0) || 0;
    if (usadas >= limite) {
      avisar("Vocês já usaram todas as 5 perguntas do interrogatório neste caso.");
      return;
    }

    const pergunta = String(perguntaTxt || "").trim().slice(0, 320);
    if (pergunta.length < 3) {
      avisar("Escreva uma pergunta para o suspeito.");
      return;
    }

    interrogando = true;
    renderizarConteudoInterrogatorio();

    try {
      const histSuspeito = (Array.isArray(ir.historico) ? ir.historico : [])
        .filter(h => h.suspeito_id === suspeito.id)
        .slice(-5)
        .map(h => ({ pergunta: h.pergunta, resposta: h.resposta }));

      const { data, error } = await sb.functions.invoke("delegado-investigacao", {
        body: {
          sala_codigo: salaAtiva,
          caso_id: casoAtivo,
          modo: "interrogar",
          suspeito_id: suspeito.id,
          suspeito_nome: suspeito.nome,
          pergunta,
          historico_suspeito: histSuspeito
        }
      });

      let respostaTexto = "";
      if (error) {
        let msg = "O suspeito recusou-se a responder agora. Tente novamente em instantes.";
        try {
          if (error.context && typeof error.context.json === "function") {
            const bErr = await error.context.json();
            if (bErr && bErr.mensagem) msg = bErr.mensagem;
          }
        } catch (_) { }
        avisar(msg);
        return;
      }

      respostaTexto = (data && typeof data.resposta === "string" && data.resposta.trim())
        ? data.resposta.trim()
        : "Prefiro não comentar isso agora.";

      const novoHist = (Array.isArray(ir.historico) ? ir.historico : []).concat({
        id: "iq-" + Date.now().toString(36),
        suspeito_id: suspeito.id,
        suspeito_nome: suspeito.nome,
        autor: getEu(),
        pergunta,
        resposta: respostaTexto,
        criado_em: new Date().toISOString()
      });

      await salvarExtra({
        interrogatorio: {
          perguntas_usadas: Math.min(limite, usadas + 1),
          limite,
          historico: novoHist
        }
      });
    } catch (_) {
      avisar("Falha de conexão durante o interrogatório.");
    } finally {
      interrogando = false;
      renderizarConteudoInterrogatorio();
    }
  }

  function renderizarConteudoInterrogatorio() {
    const dlg = garantirDialogInterrogatorio();
    dlg.textContent = "";

    const dossie = typeof cfg.getDossie === "function" ? cfg.getDossie() : null;
    const suspeitos = (dossie && Array.isArray(dossie.suspeitos)) ? dossie.suspeitos : [];
    if (!suspeitoInterrogadoId && suspeitos.length) {
      suspeitoInterrogadoId = suspeitos[0].id;
    }
    const suspAtual = suspeitos.find(s => s.id === suspeitoInterrogadoId) || suspeitos[0] || null;

    const ir = estadoExtra.interrogatorio || { perguntas_usadas: 0, limite: 5, historico: [] };
    const limite = Number(ir.limite || 5) || 5;
    const usadas = Number(ir.perguntas_usadas || 0) || 0;
    const restantes = Math.max(0, limite - usadas);
    const permitidoIa = typeof cfg.permitidoIa === "function" ? !!cfg.permitidoIa() : true;

    const topo = el("div", "inv-leitor-topo");
    const titWrap = el("div", "inv-del-topo-tit");
    titWrap.appendChild(icone("users", 18));
    const h = el("h3", "inv-doc-box-titulo", "Interrogatório ao vivo");
    h.id = "invInterrogatorioTitulo";
    titWrap.appendChild(h);
    const btnFechar = el("button", "linkbtn", "Fechar");
    btnFechar.type = "button";
    btnFechar.addEventListener("click", () => dlg.close());
    topo.append(titWrap, btnFechar);
    dlg.appendChild(topo);

    dlg.appendChild(el("p", "inv-inter-contador", `Perguntas restantes: ${restantes} de ${limite}`));

    // Seletor de suspeitos
    const selWrap = el("div", "inv-inter-suspeitos");
    suspeitos.forEach(s => {
      const b = el("button", "inv-chip inv-inter-chip");
      b.type = "button";
      b.setAttribute("aria-pressed", suspAtual && suspAtual.id === s.id ? "true" : "false");
      b.appendChild(el("span", "", s.nome));
      b.addEventListener("click", () => {
        suspeitoInterrogadoId = s.id;
        renderizarConteudoInterrogatorio();
      });
      selWrap.appendChild(b);
    });
    dlg.appendChild(selWrap);

    if (!permitidoIa) {
      dlg.appendChild(el("p", "inv-sub", "Ative 'Ideias da IA' nas Configurações da sala para usar o interrogatório."));
    }

    // Histórico do interrogatório
    const lista = el("div", "inv-del-lista");
    const hist = Array.isArray(ir.historico) ? ir.historico : [];
    const filtrado = suspAtual ? hist.filter(m => m.suspeito_id === suspAtual.id) : hist;

    if (!filtrado.length) {
      const vazio = el("div", "inv-del-msg delegado");
      vazio.appendChild(el("strong", "inv-del-autor", suspAtual ? suspAtual.nome : "Sala de interrogatório"));
      vazio.appendChild(el("p", "inv-del-txt", "Nenhuma pergunta feita a este suspeito ainda. Confronte horários, álibis ou provas específicas."));
      lista.appendChild(vazio);
    } else {
      filtrado.forEach(m => {
        const boxP = el("div", "inv-del-msg jogador");
        boxP.appendChild(el("strong", "inv-del-autor", getNomeDe(typeof m.autor === "number" ? m.autor : 0)));
        boxP.appendChild(el("p", "inv-del-txt", m.pergunta || ""));
        lista.appendChild(boxP);

        const boxR = el("div", "inv-del-msg delegado");
        boxR.appendChild(el("strong", "inv-del-autor", m.suspeito_nome || "Suspeito"));
        boxR.appendChild(el("p", "inv-del-txt", m.resposta || ""));
        lista.appendChild(boxR);
      });
    }

    if (interrogando && suspAtual) {
      const load = el("div", "inv-del-msg delegado inv-del-loading");
      load.appendChild(el("strong", "inv-del-autor", suspAtual.nome));
      load.appendChild(el("p", "inv-del-txt", "Pensando na resposta..."));
      lista.appendChild(load);
    }
    dlg.appendChild(lista);

    const form = el("form", "inv-del-form");
    const inp = document.createElement("input");
    inp.type = "text";
    inp.maxLength = 300;
    inp.placeholder = restantes > 0 ? "Pergunte ao suspeito..." : "Limite de 5 perguntas atingido";
    inp.setAttribute("aria-label", "Pergunta para o suspeito");
    inp.disabled = !permitidoIa || interrogando || restantes <= 0 || !suspAtual;
    const btnEnv = el("button", "primary inv-del-env", "Perguntar");
    btnEnv.type = "submit";
    btnEnv.disabled = !permitidoIa || interrogando || restantes <= 0 || !suspAtual;
    form.append(inp, btnEnv);
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const txt = inp.value.trim();
      if (!txt || !suspAtual) return;
      inp.value = "";
      await enviarPerguntaInterrogatorio(suspAtual, txt);
    });
    dlg.appendChild(form);

    requestAnimationFrame(() => { lista.scrollTop = lista.scrollHeight; });
  }

  function abrirInterrogatorio(suspeitoId) {
    if (suspeitoId) suspeitoInterrogadoId = suspeitoId;
    const dlg = garantirDialogInterrogatorio();
    renderizarConteudoInterrogatorio();
    if (!dlg.open) dlg.showModal();
  }

  function criarBotaoInterrogar(suspeitoId, compacto) {
    const btn = el("button", compacto ? "secondary inv-btn-delegado" : "secondary inv-btn-interrogar");
    btn.type = "button";
    btn.append(icone("users", 16), el("span", "", "Interrogar"));
    btn.addEventListener("click", () => abrirInterrogatorio(suspeitoId || null));
    return btn;
  }

  // ---------------------------------------------------------------------------
  // Fase 4.2 — Teoria às Cegas antes da Acusação Final (sigilo via RPC)
  // ---------------------------------------------------------------------------
  async function carregarStatusTeorias() {
    const sb = getSb();
    if (!sb || !salaAtiva || !casoAtivo) return;
    try {
      const { data, error } = await sb.rpc("inv_status_teorias", {
        p_sala_codigo: salaAtiva,
        p_caso_id: casoAtivo
      });
      if (error || !Array.isArray(data)) return;
      teoriaEstado.carregado = true;
      teoriaEstado.status = data;
      const ambos = data.length >= 2;
      if (ambos && !teoriaEstado.reveladas) {
        const rev = await sb.rpc("inv_revelar_teorias", {
          p_sala_codigo: salaAtiva,
          p_caso_id: casoAtivo
        });
        if (rev.data && rev.data.ok && Array.isArray(rev.data.teorias)) {
          teoriaEstado.reveladas = rev.data.teorias;
        }
      } else if (!ambos) {
        teoriaEstado.reveladas = null;
        teoriaEstado.debateFim = 0;
      }
    } catch (_) { }
  }

  function formatarTimerDebate(seg) {
    const s = Math.max(0, Math.ceil(seg));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function renderizarTeoriaAsCegas(raiz, opcoes) {
    if (!raiz) return;
    const dossie = (opcoes && opcoes.dossie) || (typeof cfg.getDossie === "function" ? cfg.getDossie() : null);
    const partida = (opcoes && opcoes.partida) || (typeof cfg.getPartida === "function" ? cfg.getPartida() : null);
    const onIrAcusacao = opcoes && opcoes.onIrAcusacao;
    const suspeitos = (dossie && Array.isArray(dossie.suspeitos)) ? dossie.suspeitos : [];
    const suspMap = new Map(suspeitos.map(s => [s.id, s.nome]));

    if (!teoriaEstado.carregado) {
      carregarStatusTeorias().then(() => {
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
    }

    const card = el("div", "inv-card inv-teoria-card");
    card.appendChild(el("h3", "inv-caso-titulo", "Comparar teorias antes de acusar"));
    card.appendChild(el("p", "inv-sub", "Cada um registra seu palpite em segredo. As teorias só aparecem quando os dois confirmarem."));

    const euStr = String(getEu());
    const euEnviei = teoriaEstado.status.some(s => String(s.jogador) === euStr);
    const outroStr = String(1 - getEu());
    const outroEnviou = teoriaEstado.status.some(s => String(s.jogador) === outroStr);

    if (Array.isArray(teoriaEstado.reveladas) && teoriaEstado.reveladas.length >= 2) {
      const t0 = teoriaEstado.reveladas[0];
      const t1 = teoriaEstado.reveladas[1];
      const concordam = t0 && t1 && t0.teoria && t1.teoria && t0.teoria.suspeito_id === t1.teoria.suspeito_id;

      const grid = el("div", "inv-teoria-comp");
      teoriaEstado.reveladas.forEach(item => {
        const box = el("div", "inv-teoria-box");
        const jIdx = Number(item.jogador || 0);
        const t = item.teoria || {};
        box.appendChild(el("strong", "inv-teoria-quem", getNomeDe(jIdx)));
        box.appendChild(el("p", "inv-teoria-linha", `Suspeito: ${suspMap.get(t.suspeito_id) || t.suspeito_id || "-"}`));
        if (t.motivo) box.appendChild(el("p", "inv-teoria-linha", `Motivo: ${t.motivo}`));
        if (t.prova) box.appendChild(el("p", "inv-teoria-linha", `Prova: ${t.prova}`));
        grid.appendChild(box);
      });
      card.appendChild(grid);

      if (concordam) {
        card.appendChild(el("p", "inv-teoria-status ok", "Vocês concordam no suspeito! Prontos para a acusação oficial."));
        if (typeof onIrAcusacao === "function") {
          const btnAc = el("button", "primary", "Seguir para acusação oficial");
          btnAc.type = "button";
          btnAc.addEventListener("click", onIrAcusacao);
          card.appendChild(btnAc);
        }
      } else {
        if (!teoriaEstado.debateFim) {
          teoriaEstado.debateFim = Date.now() + 120000;
        }
        const boxDeb = el("div", "inv-teoria-debate");
        boxDeb.appendChild(el("p", "inv-teoria-status div", "Teorias diferentes — 2 minutos de debate na chamada!"));
        const timerEl = el("span", "inv-teoria-timer", formatarTimerDebate((teoriaEstado.debateFim - Date.now()) / 1000));
        boxDeb.appendChild(timerEl);
        card.appendChild(boxDeb);

        if (timerDebateId) clearInterval(timerDebateId);
        timerDebateId = setInterval(() => {
          const rest = (teoriaEstado.debateFim - Date.now()) / 1000;
          timerEl.textContent = rest > 0 ? formatarTimerDebate(rest) : "Tempo esgotado";
          if (rest <= 0) {
            clearInterval(timerDebateId);
            timerDebateId = null;
          }
        }, 500);

        const rowB = el("div", "inv-q-fio-btns");
        const bRefazer = el("button", "secondary", "Refazer teorias");
        bRefazer.type = "button";
        bRefazer.addEventListener("click", async () => {
          const sb = getSb();
          if (!sb) return;
          await sb.rpc("inv_limpar_teorias", { p_sala_codigo: salaAtiva, p_caso_id: casoAtivo });
          teoriaEstado = { carregado: true, status: [], reveladas: null, debateFim: 0 };
          enviarBroadcast("teoria-update", {});
          if (typeof cfg.renderizar === "function") cfg.renderizar();
        });
        rowB.appendChild(bRefazer);
        if (typeof onIrAcusacao === "function") {
          const bIr = el("button", "primary", "Ir para acusação");
          bIr.type = "button";
          bIr.addEventListener("click", onIrAcusacao);
          rowB.appendChild(bIr);
        }
        card.appendChild(rowB);
      }
    } else if (euEnviei && !outroEnviou && !(partida && partida.um_celular)) {
      card.appendChild(el("p", "inv-grifo-dica", `Sua teoria está salva. Aguardando ${getNomeDe(1 - getEu())} enviar...`));
      const bAt = el("button", "secondary", "Atualizar status");
      bAt.type = "button";
      bAt.addEventListener("click", async () => {
        await carregarStatusTeorias();
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      card.appendChild(bAt);
    } else {
      const jogadorAlvo = (partida && partida.um_celular && euEnviei && !outroEnviou) ? outroStr : euStr;
      if (partida && partida.um_celular && euEnviei && !outroEnviou) {
        card.appendChild(el("p", "inv-grifo-dica", `Teoria de ${getNomeDe(getEu())} salva. Agora passe para ${getNomeDe(1 - getEu())} preencher.`));
      }

      const form = el("form", "inv-form");
      const sel = document.createElement("select");
      sel.required = true;
      sel.setAttribute("aria-label", "Suspeito da teoria");
      const op0 = document.createElement("option");
      op0.value = "";
      op0.textContent = "Quem é o culpado?";
      sel.appendChild(op0);
      suspeitos.forEach(s => {
        const o = document.createElement("option");
        o.value = s.id;
        o.textContent = s.nome;
        sel.appendChild(o);
      });

      const inpMot = document.createElement("input");
      inpMot.type = "text";
      inpMot.maxLength = 120;
      inpMot.placeholder = "Motivo principal (opcional)";
      inpMot.setAttribute("aria-label", "Motivo da teoria");

      const inpPrv = document.createElement("input");
      inpPrv.type = "text";
      inpPrv.maxLength = 120;
      inpPrv.placeholder = "Prova decisiva (opcional)";
      inpPrv.setAttribute("aria-label", "Prova decisiva");

      const btnSav = el("button", "secondary", "Salvar teoria em segredo");
      btnSav.type = "submit";
      form.append(sel, inpMot, inpPrv, btnSav);
      form.addEventListener("submit", async ev => {
        ev.preventDefault();
        if (!sel.value) { avisar("Escolha um suspeito."); return; }
        const sb = getSb();
        if (!sb) return;
        const { error } = await sb.rpc("inv_enviar_teoria", {
          p_sala_codigo: salaAtiva,
          p_caso_id: casoAtivo,
          p_jogador: jogadorAlvo,
          p_teoria: {
            suspeito_id: sel.value,
            motivo: inpMot.value.trim(),
            prova: inpPrv.value.trim()
          }
        });
        if (error) { avisar(error.message || "Erro ao salvar teoria."); return; }
        avisar("Teoria salva em segredo.");
        enviarBroadcast("teoria-update", {});
        await carregarStatusTeorias();
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      card.appendChild(form);
    }

    raiz.appendChild(card);
  }

  // ---------------------------------------------------------------------------
  // Fase 5.1 — Dossiê de Caso Encerrado (Arquivo de Detetives do Casal)
  // ---------------------------------------------------------------------------
  async function registrarDossieEncerrado(partida, caso) {
    if (!partida || !caso || !salaAtiva || !casoAtivo) return;
    const atual = estadoExtra.dossie && typeof estadoExtra.dossie === "object" ? estadoExtra.dossie : {};
    if (atual.encerrado_em) return;

    const im = getImersao();
    const inicio = estadoExtra.iniciado_em || partida.iniciada_em || new Date().toISOString();
    const diffMin = Math.max(1, Math.round((Date.now() - new Date(inicio).getTime()) / 60000));
    const dicasDel = (Array.isArray(im.delegado_historico) ? im.delegado_historico : [])
      .filter(m => m.de === "jogador" && m.modo === "dica").length;
    const perguntasInter = Number((estadoExtra.interrogatorio && estadoExtra.interrogatorio.perguntas_usadas) || 0);
    const fiosQtd = Array.isArray(im.quadro && im.quadro.fios) ? im.quadro.fios.length : 0;
    const resolvido = partida.estado === "concluido" && (Number(partida.estrelas || 0) > 0);

    const novoDossie = {
      status: resolvido ? "resolvido" : "arquivado",
      titulo: caso.titulo || "",
      encerrado_em: new Date().toISOString(),
      tempo_min: diffMin,
      dicas_usadas: dicasDel + Number(partida.dicas || 0),
      perguntas_interrogatorio: perguntasInter,
      fios_conectados: fiosQtd,
      frase_casal: atual.frase_casal || ""
    };
    await salvarExtra({ dossie: novoDossie });
    tocarSom("carimbo");
  }

  function renderizarCartaoDossie(raiz, partida, caso) {
    if (!raiz || !partida || !caso) return;
    registrarDossieEncerrado(partida, caso);

    const d = estadoExtra.dossie || {};
    const status = d.status || (partida.estado === "concluido" ? "resolvido" : "arquivado");
    const resolvido = status === "resolvido";

    const card = el("div", "inv-card inv-dossie-card");
    const topo = el("div", "inv-dossie-topo");
    const tit = el("div", "inv-del-topo-tit");
    tit.append(icone("award", 18), el("h3", "inv-caso-titulo", "Dossiê de encerramento"));
    const carimbo = el("span", "inv-dossie-carimbo " + (resolvido ? "resolvido" : "arquivado"), resolvido ? "CASO RESOLVIDO" : "CASO ARQUIVADO");
    topo.append(tit, carimbo);
    card.appendChild(topo);

    const stats = el("div", "inv-dossie-grid");
    [
      { lbl: "Tempo", val: `${d.tempo_min || 1} min` },
      { lbl: "Dicas", val: String(d.dicas_usadas || 0) },
      { lbl: "Interrogatório", val: `${d.perguntas_interrogatorio || 0}/5` },
      { lbl: "Fios no Quadro", val: String(d.fios_conectados || 0) }
    ].forEach(m => {
      const box = el("div", "inv-dossie-stat");
      box.append(el("strong", "inv-dossie-val", m.val), el("span", "inv-dossie-lbl", m.lbl));
      stats.appendChild(box);
    });
    card.appendChild(stats);

    const form = el("form", "inv-dossie-form");
    const inp = document.createElement("input");
    inp.type = "text";
    inp.maxLength = 140;
    inp.value = d.frase_casal || "";
    inp.placeholder = "Frase de memória do casal sobre esta noite...";
    inp.setAttribute("aria-label", "Frase de memória do casal");
    const btn = el("button", "secondary inv-q-postit-btn", "Salvar");
    btn.type = "submit";
    form.append(inp, btn);
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      await salvarExtra({ dossie: { ...estadoExtra.dossie, frase_casal: inp.value.trim() } });
      avisar("Memória salva no dossiê do casal.");
    });
    card.appendChild(form);

    raiz.appendChild(card);
  }

  function garantirDialogArquivo() {
    if (dlgArquivoEl && document.body.contains(dlgArquivoEl)) return dlgArquivoEl;
    let dlg = document.getElementById("dlgInvArquivo");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "dlgInvArquivo";
      dlg.className = "dlg inv-dlg-delegado";
      dlg.setAttribute("aria-labelledby", "invArquivoTitulo");
      document.body.appendChild(dlg);
    }
    dlgArquivoEl = dlg;
    return dlg;
  }

  async function abrirArquivoCasal(casosLista, partidasLista) {
    const dlg = garantirDialogArquivo();
    dlg.textContent = "";

    const topo = el("div", "inv-leitor-topo");
    const tit = el("div", "inv-del-topo-tit");
    tit.append(icone("folder-check", 18));
    const h = el("h3", "inv-doc-box-titulo", "Arquivo do Casal");
    h.id = "invArquivoTitulo";
    tit.appendChild(h);
    const f = el("button", "linkbtn", "Fechar");
    f.type = "button";
    f.addEventListener("click", () => dlg.close());
    topo.append(tit, f);
    dlg.appendChild(topo);

    const sb = getSb();
    const sala = typeof cfg.getSala === "function" ? cfg.getSala() : salaAtiva;
    const encerradas = (Array.isArray(partidasLista) ? partidasLista : [])
      .filter(p => p.estado === "concluido" || p.estado === "revelado");
    const casoMap = new Map((Array.isArray(casosLista) ? casosLista : []).map(c => [c.id, c]));

    let dossiesMap = new Map();
    if (sb && sala && encerradas.length) {
      try {
        const { data } = await sb
          .from("investigacao_imersao")
          .select("caso_id, dossie")
          .eq("sala_codigo", sala);
        if (Array.isArray(data)) {
          data.forEach(r => { if (r && r.caso_id && r.dossie) dossiesMap.set(r.caso_id, r.dossie); });
        }
      } catch (_) { }
    }

    if (!encerradas.length) {
      dlg.appendChild(el("p", "inv-sub", "Nenhum caso encerrado ainda. Quando vocês fecharem um caso, o dossiê dele fica guardado aqui."));
    } else {
      const lista = el("div", "inv-del-lista");
      encerradas.forEach(p => {
        const c = casoMap.get(p.caso) || { titulo: p.caso };
        const d = dossiesMap.get(p.caso) || {};
        const resolvido = (d.status || (p.estado === "concluido" ? "resolvido" : "arquivado")) === "resolvido";
        const item = el("div", "inv-cel-card");
        const cab = el("div", "inv-dossie-topo");
        cab.appendChild(el("strong", "inv-cel-card-tit", c.titulo || p.caso));
        cab.appendChild(el("span", "inv-dossie-carimbo " + (resolvido ? "resolvido" : "arquivado"), resolvido ? "RESOLVIDO" : "ARQUIVADO"));
        item.appendChild(cab);
        const meta = [
          d.tempo_min ? `${d.tempo_min} min` : null,
          typeof d.fios_conectados === "number" ? `${d.fios_conectados} fios` : null,
          typeof d.dicas_usadas === "number" ? `${d.dicas_usadas} dicas` : null
        ].filter(Boolean).join(" · ");
        if (meta) item.appendChild(el("p", "inv-cel-card-meta", meta));
        if (d.frase_casal) item.appendChild(el("p", "inv-cel-card-txt", `"${d.frase_casal}"`));
        lista.appendChild(item);
      });
      dlg.appendChild(lista);
    }

    if (!dlg.open) dlg.showModal();
  }

  function criarBotaoArquivoCasal(casosLista, partidasLista) {
    const btn = el("button", "secondary inv-btn-delegado");
    btn.type = "button";
    btn.append(icone("folder-check", 16), el("span", "", "Arquivo do Casal"));
    btn.addEventListener("click", () => abrirArquivoCasal(casosLista, partidasLista));
    return btn;
  }

  // ---------------------------------------------------------------------------
  // Fase 5.2 — Micro-efeitos Táteis e Clima Sonoro Sutil (Web Audio API)
  // ---------------------------------------------------------------------------
  function garantirAudioCtx() {
    if (audioCtx) {
      if (audioCtx.state === "suspended") {
        try { audioCtx.resume(); } catch (_) { }
      }
      return audioCtx;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function tocarSom(tipo) {
    if (!somLigado()) return;
    const ctx = garantirAudioCtx();
    if (!ctx) return;
    try {
      const agora = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);

      if (tipo === "papel" || tipo === "lacre") {
        const dur = tipo === "lacre" ? 0.16 : 0.08;
        const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * dur), ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = "bandpass";
        filt.frequency.value = tipo === "lacre" ? 1400 : 2200;
        gain.gain.setValueAtTime(0.05, agora);
        gain.gain.exponentialRampToValueAtTime(0.001, agora + dur);
        src.connect(filt);
        filt.connect(gain);
        src.start(agora);
        return;
      }

      const osc = ctx.createOscillator();
      if (tipo === "carimbo") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(140, agora);
        osc.frequency.exponentialRampToValueAtTime(48, agora + 0.14);
        gain.gain.setValueAtTime(0.09, agora);
        gain.gain.exponentialRampToValueAtTime(0.001, agora + 0.15);
        osc.connect(gain);
        osc.start(agora);
        osc.stop(agora + 0.16);
      } else if (tipo === "cortar") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(640, agora);
        osc.frequency.exponentialRampToValueAtTime(220, agora + 0.06);
        gain.gain.setValueAtTime(0.035, agora);
        gain.gain.exponentialRampToValueAtTime(0.001, agora + 0.07);
        osc.connect(gain);
        osc.start(agora);
        osc.stop(agora + 0.08);
      } else {
        // pin ou tachinha
        osc.type = "sine";
        osc.frequency.setValueAtTime(tipo === "tachinha" ? 520 : 780, agora);
        osc.frequency.exponentialRampToValueAtTime(260, agora + 0.045);
        gain.gain.setValueAtTime(0.04, agora);
        gain.gain.exponentialRampToValueAtTime(0.001, agora + 0.05);
        osc.connect(gain);
        osc.start(agora);
        osc.stop(agora + 0.055);
      }
    } catch (_) { }
  }

  function pararClima() {
    if (climaNo) {
      try { climaNo.src.stop(); } catch (_) { }
      try { climaNo.gain.disconnect(); } catch (_) { }
      climaNo = null;
    }
  }

  function iniciarClima(tema) {
    pararClima();
    if (!somLigado() || !climaLigado()) return;
    const ctx = garantirAudioCtx();
    if (!ctx) return;
    try {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      let ult = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        ult = (ult + 0.04 * w) / 1.04;
        ch[i] = ult * 2.5;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filt = ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = tema === "misterio" ? 320 : (tema === "fantasia" ? 520 : 420);
      const gain = ctx.createGain();
      gain.gain.value = 0.022;
      src.connect(filt);
      filt.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      climaNo = { src, gain };
    } catch (_) { }
  }

  function criarControlesSom(tema) {
    const wrap = el("div", "inv-som-wrap");
    const ativo = somLigado();
    const btnSom = el("button", "secondary inv-btn-delegado inv-btn-som");
    btnSom.type = "button";
    btnSom.setAttribute("aria-pressed", ativo ? "true" : "false");
    btnSom.setAttribute("aria-label", ativo ? "Desligar efeitos sonoros" : "Ligar efeitos sonoros");
    btnSom.appendChild(icone(ativo ? "volume-2" : "volume-x", 16));
    btnSom.addEventListener("click", () => {
      const prox = !somLigado();
      try { localStorage.setItem("lp-inv-som", prox ? "1" : "0"); } catch (_) { }
      if (prox) {
        tocarSom("tachinha");
        if (climaLigado()) iniciarClima(tema);
      } else {
        pararClima();
      }
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    });
    wrap.appendChild(btnSom);

    if (ativo) {
      const cAtivo = climaLigado();
      const btnClima = el("button", "secondary inv-btn-delegado inv-btn-clima", cAtivo ? "Clima: on" : "Clima");
      btnClima.type = "button";
      btnClima.setAttribute("aria-pressed", cAtivo ? "true" : "false");
      btnClima.addEventListener("click", () => {
        const prox = !climaLigado();
        try { localStorage.setItem("lp-inv-clima", prox ? "1" : "0"); } catch (_) { }
        if (prox) iniciarClima(tema);
        else pararClima();
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      wrap.appendChild(btnClima);
    }

    return wrap;
  }

  window.InvFase2 = {
    configurar(opcoes) {
      cfg = { ...cfg, ...(opcoes || {}) };
    },
    conectarCaso,
    desconectar,
    estaArrastando() { return arrastandoLocal; },
    getEstadoExtra() { return estadoExtra; },
    salvarExtra,
    renderizarQuadroVivo,
    renderizarLinhaTempo,
    anexarModoPericia,
    abrirInterrogatorio,
    criarBotaoInterrogar,
    renderizarTeoriaAsCegas,
    renderizarCartaoDossie,
    criarBotaoArquivoCasal,
    abrirArquivoCasal,
    tocarSom,
    pararClima,
    criarControlesSom
  };
})();
