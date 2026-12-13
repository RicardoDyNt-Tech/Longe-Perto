// Investigação: Imersão — Longe & Perto
// Módulo dedicado: templates visuais, marca-texto sincronizado, Envelope Lacrado,
// Quadro com barbante vermelho, Chat do Delegado e Celular do Suspeito.
(function () {
  let cfg = {};
  let canalImersao = null;
  let salaAtiva = null;
  let casoAtivo = null;
  let estadoImersao = {
    grifos: {},
    quadro: { cartoes: [], fios: [], status_suspeitos: {}, posicoes: {} },
    delegado_historico: []
  };
  let docAbertoAtual = null;
  let corpoDocAtual = null;
  let modoGrifoAtivo = false;
  let modoLigarAtivo = false;
  let origemFioId = null;
  let destinoFioPendente = null;
  let quadroContainerAtual = null;
  let dlgDelegadoEl = null;
  let dlgCelularEl = null;
  let carregandoDelegado = false;
  let restantesDelegadoHoje = null;
  let salvando = false;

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

  function normalizarEstado(row) {
    const grifos = row && row.grifos && typeof row.grifos === "object" ? row.grifos : {};
    const qRaw = row && row.quadro && typeof row.quadro === "object" ? row.quadro : {};
    const quadro = {
      ...qRaw,
      cartoes: Array.isArray(qRaw.cartoes) ? qRaw.cartoes : [],
      fios: Array.isArray(qRaw.fios) ? qRaw.fios : [],
      status_suspeitos: qRaw.status_suspeitos && typeof qRaw.status_suspeitos === "object" ? qRaw.status_suspeitos : {},
      posicoes: qRaw.posicoes && typeof qRaw.posicoes === "object" ? qRaw.posicoes : {}
    };
    const delegado_historico = Array.isArray(row && row.delegado_historico) ? row.delegado_historico : [];
    return { grifos, quadro, delegado_historico };
  }

  async function desconectar() {
    const sb = getSb();
    if (canalImersao && sb) {
      try { await sb.removeChannel(canalImersao); } catch (_) { }
    }
    canalImersao = null;
    salaAtiva = null;
    casoAtivo = null;
    docAbertoAtual = null;
    corpoDocAtual = null;
    modoGrifoAtivo = false;
    estadoImersao = {
      grifos: {},
      quadro: { cartoes: [], fios: [], status_suspeitos: {}, posicoes: {} },
      delegado_historico: []
    };
  }

  async function conectarCaso(salaCodigo, casoId) {
    const sb = getSb();
    if (!sb || !salaCodigo || !casoId) return;
    if (salaAtiva === salaCodigo && casoAtivo === casoId && canalImersao) return;

    await desconectar();
    salaAtiva = salaCodigo;
    casoAtivo = casoId;

    try {
      const { data } = await sb
        .from("investigacao_imersao")
        .select("grifos, quadro, delegado_historico")
        .eq("sala_codigo", salaCodigo)
        .eq("caso_id", casoId)
        .maybeSingle();
      if (data) estadoImersao = normalizarEstado(data);
    } catch (_) { }

    try {
      canalImersao = sb
        .channel(`inv-imersao-${salaCodigo}-${casoId}`)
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
            if (payload.eventType === "DELETE") {
              estadoImersao = normalizarEstado(null);
            } else {
              estadoImersao = normalizarEstado(row);
            }
            if (docAbertoAtual && corpoDocAtual) {
              atualizarVisualGrifosDoc(corpoDocAtual, docAbertoAtual.id);
            }
            if (dlgDelegadoEl && dlgDelegadoEl.open) {
              renderizarConteudoDelegado();
            }
            if (window.InvFase2 && typeof window.InvFase2.estaArrastando === "function" && window.InvFase2.estaArrastando()) {
              return;
            }
            if (typeof cfg.aoAtualizarImersao === "function") {
              cfg.aoAtualizarImersao();
            }
          }
        )
        .subscribe();
    } catch (_) { }
  }

  async function salvarImersao(patch) {
    const sb = getSb();
    if (!sb || !salaAtiva || !casoAtivo) return false;
    estadoImersao = {
      ...estadoImersao,
      ...(patch || {})
    };
    if (salvando) return true;
    salvando = true;
    try {
      const { error } = await sb
        .from("investigacao_imersao")
        .upsert(
          {
            sala_codigo: salaAtiva,
            caso_id: casoAtivo,
            grifos: estadoImersao.grifos,
            quadro: estadoImersao.quadro,
            delegado_historico: estadoImersao.delegado_historico,
            atualizado_em: new Date().toISOString()
          },
          { onConflict: "sala_codigo,caso_id" }
        );
      if (error) return false;
      return true;
    } catch (_) {
      return false;
    } finally {
      salvando = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Fase 2.1 — Templates visuais por tipo de documento
  // ---------------------------------------------------------------------------
  function detectarTemplateDoc(doc) {
    const tipo = String((doc && doc.tipo) || "").toLowerCase();
    const titulo = String((doc && doc.titulo) || "").toLowerCase();
    if (tipo === "depoimento" || /depoimento|interrogat[oó]rio|declara[cç][aã]o/.test(titulo)) {
      return "depoimento";
    }
    if (tipo === "laudo" || /laudo|per[ií]cia|aut[oó]psia|exame/.test(titulo)) {
      return "laudo";
    }
    if (
      tipo === "jornal" ||
      tipo === "noticia" ||
      tipo === "recorte" ||
      /jornal|not[ií]cia|manchete|gazeta|recorte|imprensa/.test(titulo)
    ) {
      return "jornal";
    }
    if (
      tipo === "bilhete" ||
      tipo === "carta" ||
      tipo === "diario" ||
      tipo === "nota" ||
      tipo === "cartao" ||
      /bilhete|carta|recado|anota[cç][aã]o|di[aá]rio/.test(titulo)
    ) {
      return "bilhete";
    }
    return "padrao";
  }

  function aplicarTemplateDocumento(box, doc) {
    if (!box || !doc) return;
    const tpl = detectarTemplateDoc(doc);
    const idCurto = String(doc.id || "000").slice(0, 8).toUpperCase();

    if (tpl === "depoimento") {
      box.classList.add("inv-doc-depoimento");
      const cab = el("div", "inv-tpl-cab");
      cab.appendChild(el("span", "inv-tpl-org", "DELEGACIA · TERMO DE DEPOIMENTO"));
      cab.appendChild(el("span", "inv-tpl-carimbo", "DEPOIMENTO"));
      box.prepend(cab);
    } else if (tpl === "laudo") {
      box.classList.add("inv-doc-laudo-imersao");
      const seloAntigo = box.querySelector(".inv-doc-laudo-selo");
      if (seloAntigo) seloAntigo.remove();
      const cab = el("div", "inv-tpl-cab inv-tpl-cab-laudo");
      cab.appendChild(el("span", "inv-tpl-org", "RELATÓRIO DE PERÍCIA"));
      cab.appendChild(el("span", "inv-tpl-num", `PROC. ${idCurto}`));
      box.prepend(cab);
    } else if (tpl === "jornal") {
      box.classList.add("inv-doc-jornal");
      const cab = el("div", "inv-tpl-jornal-cab");
      cab.appendChild(el("span", "inv-tpl-jornal-selo", "RECORTE DE IMPRENSA"));
      cab.appendChild(el("h4", "inv-tpl-jornal-manchete", doc.titulo || "Edição especial"));
      box.prepend(cab);
    } else if (tpl === "bilhete") {
      box.classList.add("inv-doc-bilhete");
      const cab = el("div", "inv-tpl-cab");
      cab.appendChild(el("span", "inv-tpl-org", "REGISTRO MANUSCRITO"));
      box.prepend(cab);
    }
  }

  // ---------------------------------------------------------------------------
  // Fase 2.2 — Marca-texto sincronizado em tempo real
  // ---------------------------------------------------------------------------
  function normalizarTrecho(txt) {
    return String(txt || "").replace(/\s+/g, " ").trim().slice(0, 220);
  }

  function atualizarVisualGrifosDoc(corpo, docId) {
    if (!corpo || !docId) return;
    const lista = Array.isArray(estadoImersao.grifos[docId]) ? estadoImersao.grifos[docId] : [];
    const mapa = new Map(lista.map(g => [normalizarTrecho(g.trecho), g]));
    corpo.querySelectorAll(".inv-grifo-alvo").forEach(node => {
      const chave = node.dataset.grifoChave || "";
      const item = mapa.get(chave);
      node.classList.toggle("inv-grifado", !!item);
      let tag = node.querySelector(".inv-grifo-autor");
      if (item) {
        const nomeAutor = typeof item.autor === "number" ? getNomeDe(item.autor) : String(item.autor || "");
        if (!tag) {
          tag = el("span", "inv-grifo-autor");
          node.appendChild(tag);
        }
        tag.textContent = nomeAutor ? `Grifado por ${nomeAutor}` : "Grifado";
      } else if (tag) {
        tag.remove();
      }
    });
  }

  async function alternarGrifo(docId, trecho) {
    const chave = normalizarTrecho(trecho);
    if (!chave || !docId) return;
    const atual = Array.isArray(estadoImersao.grifos[docId]) ? estadoImersao.grifos[docId].slice() : [];
    const idx = atual.findIndex(g => normalizarTrecho(g.trecho) === chave);
    if (idx >= 0) {
      atual.splice(idx, 1);
    } else {
      atual.push({
        trecho: chave,
        autor: getEu(),
        criado_em: new Date().toISOString()
      });
    }
    const novosGrifos = { ...estadoImersao.grifos };
    if (atual.length) novosGrifos[docId] = atual;
    else delete novosGrifos[docId];

    estadoImersao.grifos = novosGrifos;
    if (corpoDocAtual) atualizarVisualGrifosDoc(corpoDocAtual, docId);
    await salvarImersao({ grifos: novosGrifos });
  }

  function prepararParagrafosGrifaveis(box, docId) {
    if (!box || !docId) return;
    const paragrafos = [...box.querySelectorAll("p.inv-doc-texto")];
    paragrafos.forEach(p => {
      const textoOriginal = p.textContent || "";
      const blocos = textoOriginal.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
      if (!blocos.length) return;
      const frag = document.createDocumentFragment();
      blocos.forEach(bloco => {
        const pNovo = el("p", "inv-doc-texto inv-grifo-alvo");
        pNovo.dataset.grifoChave = normalizarTrecho(bloco);
        pNovo.appendChild(el("span", "inv-grifo-txt", bloco));
        pNovo.addEventListener("click", () => {
          if (!modoGrifoAtivo) return;
          alternarGrifo(docId, bloco);
        });
        frag.appendChild(pNovo);
      });
      p.replaceWith(frag);
    });

    box.querySelectorAll(".inv-chat-msg").forEach(bolha => {
      const txtEl = bolha.querySelector(".inv-chat-txt");
      if (!txtEl) return;
      const trecho = normalizarTrecho(txtEl.textContent || "");
      if (!trecho) return;
      bolha.classList.add("inv-grifo-alvo");
      bolha.dataset.grifoChave = trecho;
      bolha.addEventListener("click", () => {
        if (!modoGrifoAtivo) return;
        alternarGrifo(docId, trecho);
      });
    });
  }

  function prepararDocumentoAberto(dlg, corpo, acoes, doc) {
    if (!dlg || !corpo || !doc) return;
    docAbertoAtual = doc;
    corpoDocAtual = corpo;
    modoGrifoAtivo = false;

    const box = corpo.querySelector(".inv-doc-box");
    if (box) {
      aplicarTemplateDocumento(box, doc);
      prepararParagrafosGrifaveis(box, doc.id);
      atualizarVisualGrifosDoc(corpo, doc.id);
    }

    const avisoGrifo = el("p", "inv-grifo-dica", "Modo marca-texto ativo: toque em qualquer parágrafo para grifar ou remover.");
    avisoGrifo.hidden = true;
    corpo.prepend(avisoGrifo);

    if (acoes) {
      const btnGrifar = el("button", "secondary inv-btn-grifar");
      btnGrifar.type = "button";
      btnGrifar.setAttribute("aria-pressed", "false");
      btnGrifar.appendChild(icone("highlighter", 16));
      btnGrifar.appendChild(el("span", "", "Grifar"));
      btnGrifar.addEventListener("click", () => {
        modoGrifoAtivo = !modoGrifoAtivo;
        btnGrifar.setAttribute("aria-pressed", modoGrifoAtivo ? "true" : "false");
        corpo.classList.toggle("inv-modo-grifo", modoGrifoAtivo);
        avisoGrifo.hidden = !modoGrifoAtivo;
      });
      acoes.prepend(btnGrifar);

      const btnFixar = el("button", "secondary inv-btn-fixar-doc");
      btnFixar.type = "button";
      const jaFixado = (estadoImersao.quadro.cartoes || []).some(c => c.id === `doc-${doc.id}`);
      btnFixar.appendChild(icone("pin", 16));
      btnFixar.appendChild(el("span", "", jaFixado ? "Fixado no Quadro" : "Fixar no Quadro"));
      btnFixar.addEventListener("click", async () => {
        const atual = (estadoImersao.quadro.cartoes || []).slice();
        const cid = `doc-${doc.id}`;
        if (atual.some(c => c.id === cid)) {
          avisar("Esta prova já está fixada no Quadro.");
          return;
        }
        const resumo = String(doc.texto || "").replace(/\s+/g, " ").trim().slice(0, 90);
        atual.push({
          id: cid,
          tipo: "prova",
          doc_id: doc.id,
          titulo: doc.titulo || "Prova",
          resumo,
          autor: getEu()
        });
        await salvarImersao({ quadro: { ...estadoImersao.quadro, cartoes: atual } });
        btnFixar.querySelector("span").textContent = "Fixado no Quadro";
        avisar("Prova fixada no Quadro.");
      });
      acoes.appendChild(btnFixar);

      if (ehDocumentoDigital(doc)) {
        const btnCel = el("button", "secondary inv-btn-celular-doc");
        btnCel.type = "button";
        btnCel.appendChild(icone("smartphone", 16));
        btnCel.appendChild(el("span", "", "Abrir no Celular Apreendido"));
        btnCel.addEventListener("click", () => {
          abrirCelularSuspeito({ doc });
        });
        acoes.appendChild(btnCel);
      }
    }
  }

  function aoFecharDocumento() {
    docAbertoAtual = null;
    corpoDocAtual = null;
    modoGrifoAtivo = false;
  }

  // ---------------------------------------------------------------------------
  // Fase 2.3 — Selo de Envelope Lacrado
  // ---------------------------------------------------------------------------
  function criarCartaoEnvelopeLacrado(trava, restTexto, onClick) {
    const item = el("button", "inv-doc-item inv-lacre-card");
    item.type = "button";

    const selo = el("span", "inv-lacre-selo");
    selo.appendChild(icone(trava.formato === "escolha" ? "target" : "lock", 18));
    item.appendChild(selo);

    const txt = el("div", "inv-doc-txt");
    txt.appendChild(el("span", "inv-lacre-tag", trava.formato === "escolha" ? "OBJETIVO LACRADO" : "ENVELOPE LACRADO"));
    txt.appendChild(el("span", "inv-doc-titulo", trava.formato === "escolha" ? `Objetivo: ${trava.titulo}` : trava.titulo));
    if (trava.descricao) {
      txt.appendChild(el("span", "inv-doc-meta", trava.descricao));
    }
    item.appendChild(txt);

    item.appendChild(el("span", "inv-doc-badge inv-lacre-badge", restTexto ? `Bloqueado (${restTexto})` : "Abrir lacre"));
    item.addEventListener("click", onClick);
    return item;
  }

  function animarAberturaLacre(dlg, onFim) {
    if (window.InvFase2 && typeof window.InvFase2.tocarSom === "function") {
      window.InvFase2.tocarSom("lacre");
    }
    if (!dlg) {
      if (typeof onFim === "function") onFim();
      return;
    }
    const overlay = el("div", "inv-lacre-abrindo");
    const disco = el("div", "inv-lacre-abrindo-selo");
    disco.appendChild(icone("unlock", 24));
    overlay.append(disco, el("p", "inv-lacre-abrindo-txt", "Lacre rompido — revelando prova..."));
    dlg.appendChild(overlay);
    setTimeout(() => {
      overlay.remove();
      if (typeof onFim === "function") onFim();
    }, 650);
  }

  // ---------------------------------------------------------------------------
  // Fase 3 — Quadro de Investigação com Barbante Vermelho Sincronizado
  // ---------------------------------------------------------------------------
  const STATUS_SUSPEITO = [
    { id: "neutro", label: "Em análise" },
    { id: "suspeito", label: "Suspeito" },
    { id: "alibi", label: "Álibi confirmado" },
    { id: "descartado", label: "Descartado" }
  ];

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
      if (idx < exts.length) {
        img.src = base + exts[idx];
      } else {
        wrap.textContent = "";
        wrap.appendChild(el("span", "inv-q-avatar-ini", inicial));
      }
    });
    wrap.appendChild(img);
    return wrap;
  }

  function desenharBarbantes(painel, svg, fios, onRemoverFio) {
    if (!painel || !svg) return;
    const rectPainel = painel.getBoundingClientRect();
    const w = Math.max(1, Math.round(rectPainel.width));
    const h = Math.max(1, Math.round(rectPainel.height));
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.textContent = "";

    const ns = "http://www.w3.org/2000/svg";
    (fios || []).forEach(fio => {
      const elA = painel.querySelector(`[data-q-id="${CSS.escape(fio.de)}"]`);
      const elB = painel.querySelector(`[data-q-id="${CSS.escape(fio.para)}"]`);
      if (!elA || !elB) return;
      const rA = elA.getBoundingClientRect();
      const rB = elB.getBoundingClientRect();
      const x1 = rA.left - rectPainel.left + rA.width / 2;
      const y1 = rA.top - rectPainel.top + 5;
      const x2 = rB.left - rectPainel.left + rB.width / 2;
      const y2 = rB.top - rectPainel.top + 5;

      const linha = document.createElementNS(ns, "line");
      linha.setAttribute("x1", String(Math.round(x1)));
      linha.setAttribute("y1", String(Math.round(y1)));
      linha.setAttribute("x2", String(Math.round(x2)));
      linha.setAttribute("y2", String(Math.round(y2)));
      linha.setAttribute("class", "inv-quadro-fio");
      svg.appendChild(linha);

      const hit = document.createElementNS(ns, "line");
      hit.setAttribute("x1", String(Math.round(x1)));
      hit.setAttribute("y1", String(Math.round(y1)));
      hit.setAttribute("x2", String(Math.round(x2)));
      hit.setAttribute("y2", String(Math.round(y2)));
      hit.setAttribute("class", "inv-quadro-fio-hit");
      hit.addEventListener("click", () => onRemoverFio(fio.id));
      svg.appendChild(hit);

      [
        [x1, y1],
        [x2, y2]
      ].forEach(([cx, cy]) => {
        const pino = document.createElementNS(ns, "circle");
        pino.setAttribute("cx", String(Math.round(cx)));
        pino.setAttribute("cy", String(Math.round(cy)));
        pino.setAttribute("r", "4");
        pino.setAttribute("class", "inv-quadro-pino");
        svg.appendChild(pino);
      });
    });
  }

  function renderizarQuadroVisual(raiz, opcoes) {
    if (!raiz) return;
    quadroContainerAtual = raiz;
    const dossie = (opcoes && opcoes.dossie) || (typeof cfg.getDossie === "function" ? cfg.getDossie() : null);
    const partida = (opcoes && opcoes.partida) || (typeof cfg.getPartida === "function" ? cfg.getPartida() : null);
    const suspeitos = (dossie && Array.isArray(dossie.suspeitos)) ? dossie.suspeitos : [];
    const quadro = estadoImersao.quadro || { cartoes: [], fios: [], status_suspeitos: {} };
    const cartoes = Array.isArray(quadro.cartoes) ? quadro.cartoes : [];
    const fios = Array.isArray(quadro.fios) ? quadro.fios : [];
    const statusMap = quadro.status_suspeitos && typeof quadro.status_suspeitos === "object" ? quadro.status_suspeitos : {};
    const marcasLegado = (partida && partida.marcacoes) || {};

    const secao = el("section", "inv-quadro-sec");
    const barra = el("div", "inv-quadro-barra");
    barra.appendChild(el("p", "inv-grupo-titulo", "Quadro de investigação"));

    const acoes = el("div", "inv-quadro-acoes");
    const btnLigar = el("button", "secondary inv-quadro-btn");
    btnLigar.type = "button";
    btnLigar.setAttribute("aria-pressed", modoLigarAtivo ? "true" : "false");
    btnLigar.appendChild(icone("link-2", 16));
    btnLigar.appendChild(el("span", "", modoLigarAtivo ? "Concluir ligação" : "Ligar pistas"));
    btnLigar.addEventListener("click", () => {
      modoLigarAtivo = !modoLigarAtivo;
      origemFioId = null;
      destinoFioPendente = null;
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    });
    acoes.appendChild(btnLigar);
    barra.appendChild(acoes);
    secao.appendChild(barra);

    if (modoLigarAtivo) {
      const msgLigar = !origemFioId
        ? "Toque no primeiro cartão para iniciar o barbante vermelho."
        : "Agora toque no segundo cartão para conectar as pistas.";
      secao.appendChild(el("p", "inv-grifo-dica", msgLigar));
    }

    // Form rápido de post-it no Quadro
    const formPostit = el("form", "inv-q-postit-form");
    const inpPostit = document.createElement("input");
    inpPostit.type = "text";
    inpPostit.maxLength = 120;
    inpPostit.placeholder = "Novo post-it rápido...";
    inpPostit.setAttribute("aria-label", "Texto do post-it");
    const btnAddPostit = el("button", "secondary inv-q-postit-btn");
    btnAddPostit.type = "submit";
    btnAddPostit.appendChild(icone("plus", 16));
    btnAddPostit.appendChild(el("span", "", "Post-it"));
    formPostit.append(inpPostit, btnAddPostit);
    formPostit.addEventListener("submit", async ev => {
      ev.preventDefault();
      const txt = inpPostit.value.trim();
      if (!txt) return;
      const novosCartoes = cartoes.concat({
        id: "postit-" + Date.now().toString(36),
        tipo: "postit",
        titulo: "Post-it",
        resumo: txt,
        autor: getEu()
      });
      inpPostit.value = "";
      await salvarImersao({ quadro: { ...quadro, cartoes: novosCartoes } });
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    });
    secao.appendChild(formPostit);

    // Painel com SVG de barbante + grade de cartões
    const painel = el("div", "inv-quadro-painel");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "inv-quadro-svg");
    svg.setAttribute("aria-hidden", "true");
    painel.appendChild(svg);

    const grid = el("div", "inv-quadro-grid");
    const mapaNomesCartoes = new Map();

    async function removerFio(fioId) {
      const novosFios = fios.filter(f => f.id !== fioId);
      await salvarImersao({ quadro: { ...quadro, fios: novosFios } });
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    }

    function aoTocarCartao(cardId) {
      if (!modoLigarAtivo) return;
      if (!origemFioId) {
        origemFioId = cardId;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
        return;
      }
      if (origemFioId === cardId) {
        origemFioId = null;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
        return;
      }
      destinoFioPendente = { de: origemFioId, para: cardId };
      origemFioId = null;
      if (typeof cfg.renderizar === "function") cfg.renderizar();
    }

    // Cartões de suspeitos
    suspeitos.forEach(s => {
      const cid = `susp-${s.id}`;
      mapaNomesCartoes.set(cid, s.nome || "Suspeito");
      const stAtual = statusMap[s.id] || marcasLegado[s.id] || "neutro";
      const card = el("div", `inv-q-card inv-q-suspeito st-${stAtual}`);
      card.dataset.qId = cid;
      if (origemFioId === cid) card.classList.add("inv-q-origem");
      if (modoLigarAtivo) card.classList.add("inv-q-ligavel");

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
      sel.addEventListener("click", ev => ev.stopPropagation());
      sel.addEventListener("change", async ev => {
        ev.stopPropagation();
        const prox = sel.value;
        const novoStatus = { ...statusMap, [s.id]: prox };
        await salvarImersao({ quadro: { ...quadro, status_suspeitos: novoStatus } });
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      card.appendChild(sel);

      card.addEventListener("click", () => aoTocarCartao(cid));
      grid.appendChild(card);
    });

    // Cartões pinados (provas e post-its)
    cartoes.forEach(c => {
      const rotulo = c.tipo === "postit" ? (c.resumo || "Post-it").slice(0, 32) : (c.titulo || "Prova");
      mapaNomesCartoes.set(c.id, rotulo);
      const card = el("div", `inv-q-card inv-q-${c.tipo === "postit" ? "postit" : "prova"}`);
      card.dataset.qId = c.id;
      if (origemFioId === c.id) card.classList.add("inv-q-origem");
      if (modoLigarAtivo) card.classList.add("inv-q-ligavel");

      const cab = el("div", "inv-q-card-cab");
      cab.appendChild(el("span", "inv-q-tipo", c.tipo === "postit" ? `POST-IT · ${getNomeDe(c.autor)}` : "PROVA PINADA"));
      const btnRem = el("button", "linkbtn inv-q-rem", "Remover");
      btnRem.type = "button";
      btnRem.addEventListener("click", async ev => {
        ev.stopPropagation();
        const novosCartoes = cartoes.filter(x => x.id !== c.id);
        const novosFios = fios.filter(f => f.de !== c.id && f.para !== c.id);
        await salvarImersao({ quadro: { ...quadro, cartoes: novosCartoes, fios: novosFios } });
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      cab.appendChild(btnRem);
      card.appendChild(cab);

      if (c.tipo !== "postit") {
        card.appendChild(el("strong", "inv-q-nome", c.titulo || "Prova"));
      }
      if (c.resumo) {
        card.appendChild(el("p", "inv-q-resumo", c.resumo));
      }

      card.addEventListener("click", () => aoTocarCartao(c.id));
      grid.appendChild(card);
    });

    painel.appendChild(grid);
    secao.appendChild(painel);

    // Formulário rápido de etiqueta ao concluir uma ligação A -> B
    if (destinoFioPendente) {
      const boxFio = el("form", "inv-q-fio-form");
      const nomeA = mapaNomesCartoes.get(destinoFioPendente.de) || "Cartão A";
      const nomeB = mapaNomesCartoes.get(destinoFioPendente.para) || "Cartão B";
      boxFio.appendChild(el("p", "inv-q-fio-titulo", `Conectar: ${nomeA} e ${nomeB}`));
      const inpEt = document.createElement("input");
      inpEt.type = "text";
      inpEt.maxLength = 60;
      inpEt.placeholder = "Etiqueta opcional (ex.: estava no local às 21h)";
      inpEt.setAttribute("aria-label", "Etiqueta da conexão");
      const rowB = el("div", "inv-q-fio-btns");
      const bSalvar = el("button", "primary", "Prender barbante");
      bSalvar.type = "submit";
      const bCanc = el("button", "secondary", "Cancelar");
      bCanc.type = "button";
      bCanc.addEventListener("click", () => {
        destinoFioPendente = null;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      rowB.append(bSalvar, bCanc);
      boxFio.append(inpEt, rowB);
      boxFio.addEventListener("submit", async ev => {
        ev.preventDefault();
        const jaExiste = fios.some(
          f => (f.de === destinoFioPendente.de && f.para === destinoFioPendente.para) ||
               (f.de === destinoFioPendente.para && f.para === destinoFioPendente.de)
        );
        if (!jaExiste) {
          const novosFios = fios.concat({
            id: "fio-" + Date.now().toString(36),
            de: destinoFioPendente.de,
            para: destinoFioPendente.para,
            etiqueta: inpEt.value.trim().slice(0, 60)
          });
          await salvarImersao({ quadro: { ...quadro, fios: novosFios } });
        }
        destinoFioPendente = null;
        modoLigarAtivo = false;
        if (typeof cfg.renderizar === "function") cfg.renderizar();
      });
      secao.appendChild(boxFio);
    }

    // Lista de conexões de barbante (toque acessível para remover)
    if (fios.length) {
      const listaFios = el("div", "inv-q-fios-lista");
      listaFios.appendChild(el("p", "inv-sint-rotulo", `Conexões (${fios.length})`));
      fios.forEach(fio => {
        const linha = el("div", "inv-q-fio-item");
        const txt = el("div", "inv-q-fio-txt");
        const nA = mapaNomesCartoes.get(fio.de) || "Pista";
        const nB = mapaNomesCartoes.get(fio.para) || "Pista";
        txt.appendChild(el("strong", "", `${nA} — ${nB}`));
        if (fio.etiqueta) txt.appendChild(el("span", "inv-sub", fio.etiqueta));
        const btnDes = el("button", "linkbtn inv-q-rem", "Soltar");
        btnDes.type = "button";
        btnDes.addEventListener("click", () => removerFio(fio.id));
        linha.append(txt, btnDes);
        listaFios.appendChild(linha);
      });
      secao.appendChild(listaFios);
    }

    raiz.appendChild(secao);

    requestAnimationFrame(() => desenharBarbantes(painel, svg, fios, removerFio));
  }

  // ---------------------------------------------------------------------------
  // Fase 4 — Chat do Delegado (Dicas Progressivas e Validação)
  // ---------------------------------------------------------------------------
  function maiorNivelDicaUsado() {
    const hist = Array.isArray(estadoImersao.delegado_historico) ? estadoImersao.delegado_historico : [];
    return hist.reduce((acc, m) => Math.max(acc, Number(m && m.nivel_dica) || 0), 0);
  }

  function garantirDialogDelegado() {
    if (dlgDelegadoEl && document.body.contains(dlgDelegadoEl)) return dlgDelegadoEl;
    let dlg = document.getElementById("dlgInvDelegado");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "dlgInvDelegado";
      dlg.className = "dlg inv-dlg-delegado";
      dlg.setAttribute("aria-labelledby", "invDelegadoTitulo");
      document.body.appendChild(dlg);
    }
    dlgDelegadoEl = dlg;
    return dlg;
  }

  async function consultarDelegado(modo, nivelDica, mensagemTexto) {
    if (carregandoDelegado) return;
    const sb = getSb();
    if (!sb || !salaAtiva || !casoAtivo) return;
    const permitidoIa = typeof cfg.permitidoIa === "function" ? !!cfg.permitidoIa() : true;
    if (!permitidoIa) {
      avisar("As consultas ao Delegado (IA) estão desativadas nas Configurações da sala.");
      return;
    }

    const histAtual = Array.isArray(estadoImersao.delegado_historico)
      ? estadoImersao.delegado_historico.slice()
      : [];

    const pedidoTexto = modo === "dica"
      ? (nivelDica === 1
          ? "Pediu Dica 1 (Onde olhar)"
          : nivelDica === 2
            ? "Pediu Dica 2 (Cruzar provas)"
            : "Pediu Dica 3 (Contradição)")
      : String(mensagemTexto || "").trim();

    if (modo === "validar" && pedidoTexto.length < 4) {
      avisar("Escreva uma hipótese um pouco mais completa para o Delegado.");
      return;
    }

    histAtual.push({
      id: "m-" + Date.now().toString(36),
      de: "jogador",
      autor: getEu(),
      texto: pedidoTexto,
      modo,
      nivel_dica: modo === "dica" ? nivelDica : null,
      criado_em: new Date().toISOString()
    });
    estadoImersao.delegado_historico = histAtual;
    carregandoDelegado = true;
    renderizarConteudoDelegado();

    try {
      const partida = typeof cfg.getPartida === "function" ? cfg.getPartida() : null;
      const progresso = {
        travas_abertas: Array.isArray(partida && partida.travas_abertas) ? partida.travas_abertas : [],
        suspeitos_marcados: (estadoImersao.quadro && estadoImersao.quadro.status_suspeitos) || (partida && partida.marcacoes) || {}
      };

      const { data, error } = await sb.functions.invoke("delegado-investigacao", {
        body: {
          sala_codigo: salaAtiva,
          caso_id: casoAtivo,
          modo,
          nivel_dica: modo === "dica" ? nivelDica : undefined,
          mensagem: modo === "validar" ? pedidoTexto : undefined,
          progresso
        }
      });

      let respostaTexto = "";
      if (error) {
        let msg = "O Delegado está em outra ocorrência no momento. Tente novamente em instantes.";
        let statusHttp = 0;
        try {
          if (error.context && typeof error.context.status === "number") statusHttp = error.context.status;
          if (error.context && typeof error.context.json === "function") {
            const bodyErr = await error.context.json();
            if (bodyErr && bodyErr.mensagem) msg = bodyErr.mensagem;
            if (bodyErr && typeof bodyErr.restantes_hoje === "number") {
              restantesDelegadoHoje = bodyErr.restantes_hoje;
            }
          }
        } catch (_) { }
        if (statusHttp === 429) {
          restantesDelegadoHoje = 0;
          if (msg.includes("outra ocorrência")) {
            msg = "Vocês atingiram o limite diário de consultas ao Delegado. Tentem novamente amanhã.";
          }
        }
        respostaTexto = msg;
      } else if (data && typeof data.resposta === "string" && data.resposta.trim()) {
        respostaTexto = data.resposta.trim();
        if (typeof data.restantes_hoje === "number") {
          restantesDelegadoHoje = data.restantes_hoje;
        }
      } else {
        respostaTexto = (data && data.mensagem) || "Não consegui analisar o dossiê agora. Tente de novo.";
      }

      const histNovo = (estadoImersao.delegado_historico || []).concat({
        id: "d-" + Date.now().toString(36),
        de: "delegado",
        texto: respostaTexto,
        modo,
        nivel_dica: modo === "dica" ? nivelDica : null,
        criado_em: new Date().toISOString()
      });
      await salvarImersao({ delegado_historico: histNovo });
    } catch (_) {
      avisar("Falha de conexão ao falar com o Delegado.");
    } finally {
      carregandoDelegado = false;
      renderizarConteudoDelegado();
    }
  }

  function renderizarConteudoDelegado() {
    const dlg = garantirDialogDelegado();
    dlg.textContent = "";

    const topo = el("div", "inv-leitor-topo");
    const titWrap = el("div", "inv-del-topo-tit");
    titWrap.appendChild(icone("shield", 18));
    const h = el("h3", "inv-doc-box-titulo", "Delegado");
    h.id = "invDelegadoTitulo";
    titWrap.appendChild(h);
    const btnFechar = el("button", "linkbtn", "Fechar");
    btnFechar.type = "button";
    btnFechar.addEventListener("click", () => dlg.close());
    topo.append(titWrap, btnFechar);
    dlg.appendChild(topo);

    const permitidoIa = typeof cfg.permitidoIa === "function" ? !!cfg.permitidoIa() : true;
    const nivelAtual = maiorNivelDicaUsado();

    const dicasWrap = el("div", "inv-del-dicas");
    [
      { n: 1, label: "Dica 1 (Onde olhar)" },
      { n: 2, label: "Dica 2 (Cruzar provas)" },
      { n: 3, label: "Dica 3 (Contradição)" }
    ].forEach(d => {
      const b = el("button", "secondary inv-del-dica-btn", d.label);
      b.type = "button";
      const bloqueada = d.n > nivelAtual + 1;
      b.disabled = !permitidoIa || carregandoDelegado || bloqueada || restantesDelegadoHoje === 0;
      if (d.n <= nivelAtual) b.classList.add("usada");
      b.addEventListener("click", () => consultarDelegado("dica", d.n, ""));
      dicasWrap.appendChild(b);
    });
    dlg.appendChild(dicasWrap);

    if (!permitidoIa) {
      dlg.appendChild(el("p", "inv-sub", "Ative 'Ideias da IA' nas Configurações da sala para conversar com o Delegado."));
    } else if (typeof restantesDelegadoHoje === "number") {
      dlg.appendChild(el("p", "inv-del-cota", `Restam ${restantesDelegadoHoje} consultas hoje`));
    }

    const lista = el("div", "inv-del-lista");
    const hist = Array.isArray(estadoImersao.delegado_historico) ? estadoImersao.delegado_historico : [];
    if (!hist.length) {
      const boasVindas = el("div", "inv-del-msg delegado");
      boasVindas.appendChild(el("strong", "inv-del-autor", "Delegado"));
      boasVindas.appendChild(el("p", "inv-del-txt", "Estou acompanhando o caso. Peçam uma dica progressiva acima ou enviem uma hipótese para eu avaliar sem estragar a investigação."));
      lista.appendChild(boasVindas);
    } else {
      hist.forEach(m => {
        const ehDel = m.de === "delegado";
        const box = el("div", "inv-del-msg " + (ehDel ? "delegado" : "jogador"));
        const autor = ehDel ? "Delegado" : getNomeDe(typeof m.autor === "number" ? m.autor : 0);
        box.appendChild(el("strong", "inv-del-autor", autor));
        box.appendChild(el("p", "inv-del-txt", m.texto || ""));
        lista.appendChild(box);
      });
    }

    if (carregandoDelegado) {
      const load = el("div", "inv-del-msg delegado inv-del-loading");
      load.appendChild(el("strong", "inv-del-autor", "Delegado"));
      load.appendChild(el("p", "inv-del-txt", "Analisando o dossiê..."));
      lista.appendChild(load);
    }
    dlg.appendChild(lista);

    const form = el("form", "inv-del-form");
    const inp = document.createElement("input");
    inp.type = "text";
    inp.maxLength = 320;
    inp.placeholder = "Escreva sua hipótese...";
    inp.setAttribute("aria-label", "Hipótese para o Delegado");
    inp.disabled = !permitidoIa || carregandoDelegado || restantesDelegadoHoje === 0;
    const btnEnv = el("button", "primary inv-del-env", "Enviar");
    btnEnv.type = "submit";
    btnEnv.disabled = !permitidoIa || carregandoDelegado || restantesDelegadoHoje === 0;
    form.append(inp, btnEnv);
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const txt = inp.value.trim();
      if (!txt) return;
      inp.value = "";
      await consultarDelegado("validar", 0, txt);
    });
    dlg.appendChild(form);

    requestAnimationFrame(() => {
      lista.scrollTop = lista.scrollHeight;
    });
  }

  function abrirDelegado() {
    const dlg = garantirDialogDelegado();
    renderizarConteudoDelegado();
    if (!dlg.open) dlg.showModal();
  }

  function criarBotaoDelegado() {
    const btn = el("button", "secondary inv-btn-delegado");
    btn.type = "button";
    btn.appendChild(icone("shield", 16));
    btn.appendChild(el("span", "", "Delegado"));
    btn.addEventListener("click", abrirDelegado);
    return btn;
  }

  // ---------------------------------------------------------------------------
  // Fase 5 — Celular do Suspeito Interativo (PIN + Mini-apps)
  // ---------------------------------------------------------------------------
  function ehDocumentoDigital(doc) {
    if (!doc) return false;
    const tipo = String(doc.tipo || "").toLowerCase();
    const titulo = String(doc.titulo || "").toLowerCase();
    if (Array.isArray(doc.mensagens) && doc.mensagens.length) return true;
    if (["mensagem", "mensagens", "chat", "whatsapp", "email", "celular", "chamada", "chamadas", "ligacao"].includes(tipo)) {
      return true;
    }
    return /mensagem|mensagens|celular|smartphone|whatsapp|chat|e-?mail|liga[cç][aã]o|chamada|notas digitais|registro telef/i.test(titulo);
  }

  function ehTravaCelular(trava) {
    if (!trava || trava.formato !== "codigo") return false;
    const txt = `${trava.titulo || ""} ${trava.descricao || ""}`.toLowerCase();
    return /celular|smartphone|aparelho|\bpin\b/i.test(txt);
  }

  function garantirDialogCelular() {
    if (dlgCelularEl && document.body.contains(dlgCelularEl)) return dlgCelularEl;
    let dlg = document.getElementById("dlgInvCelular");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "dlgInvCelular";
      dlg.className = "dlg inv-dlg-celular";
      dlg.setAttribute("aria-labelledby", "invCelularTitulo");
      document.body.appendChild(dlg);
    }
    dlgCelularEl = dlg;
    return dlg;
  }

  function extrairDadosCelular(docFoco) {
    const dossie = typeof cfg.getDossie === "function" ? cfg.getDossie() : null;
    const todosDocs = (dossie && Array.isArray(dossie.docs)) ? dossie.docs : [];
    const digitais = todosDocs.filter(ehDocumentoDigital);
    if (docFoco && !digitais.some(d => d.id === docFoco.id)) {
      digitais.unshift(docFoco);
    }

    const mensagens = [];
    const emails = [];
    const notas = [];
    const chamadas = [];
    let horaFicticia = "21:47";

    digitais.forEach(d => {
      const tipo = String(d.tipo || "").toLowerCase();
      const titulo = String(d.titulo || "Arquivo");
      const texto = String(d.texto || "");
      const mHora = texto.match(/\b([0-2][0-9]:[0-5][0-9])\b/);
      if (mHora && horaFicticia === "21:47") horaFicticia = mHora[1];

      if (Array.isArray(d.mensagens) && d.mensagens.length) {
        d.mensagens.forEach(m => {
          if (m.hora && horaFicticia === "21:47") horaFicticia = m.hora;
          mensagens.push({
            conversa: titulo,
            de: m.de || "Contato",
            hora: m.hora || "",
            texto: m.texto || ""
          });
        });
      } else if (tipo === "email" || /e-?mail/i.test(titulo)) {
        const linhas = texto.split("\n");
        let de = "";
        let assunto = titulo;
        let data = "";
        let idx = 0;
        while (idx < linhas.length && /^(de|para|assunto|data):/i.test(linhas[idx].trim())) {
          const l = linhas[idx].trim();
          if (/^de:/i.test(l)) de = l.replace(/^de:\s*/i, "");
          else if (/^assunto:/i.test(l)) assunto = l.replace(/^assunto:\s*/i, "");
          else if (/^data:/i.test(l)) data = l.replace(/^data:\s*/i, "");
          idx++;
        }
        const corpo = linhas.slice(idx).join("\n").trim() || texto;
        emails.push({ de: de || "Remetente", assunto, data, corpo });
      } else if (tipo === "chamada" || tipo === "chamadas" || tipo === "ligacao" || /liga[cç][aã]o|chamada|registro telef/i.test(titulo)) {
        const linhas = texto.split("\n").map(l => l.trim()).filter(Boolean);
        if (linhas.length) {
          linhas.forEach(l => {
            const mh = l.match(/\b([0-2][0-9]:[0-5][0-9])\b/);
            chamadas.push({
              titulo: l,
              hora: mh ? mh[1] : "",
              origem: titulo
            });
          });
        } else {
          chamadas.push({ titulo, hora: "", origem: "Registro" });
        }
      } else {
        notas.push({ titulo, texto });
      }
    });

    return { horaFicticia, mensagens, emails, notas, chamadas };
  }

  function appInicialParaDoc(doc) {
    if (!doc) return "home";
    const tipo = String(doc.tipo || "").toLowerCase();
    const titulo = String(doc.titulo || "").toLowerCase();
    if ((Array.isArray(doc.mensagens) && doc.mensagens.length) || ["mensagem", "mensagens", "chat", "whatsapp"].includes(tipo) || /mensagem|whatsapp|chat/.test(titulo)) {
      return "mensagens";
    }
    if (tipo === "email" || /e-?mail/.test(titulo)) return "emails";
    if (tipo === "chamada" || tipo === "chamadas" || tipo === "ligacao" || /liga[cç][aã]o|chamada/.test(titulo)) return "chamadas";
    return "notas";
  }

  function abrirCelularSuspeito(opcoes) {
    const opts = opcoes || {};
    const trava = opts.trava || null;
    const docFoco = opts.doc || null;
    const dlg = garantirDialogCelular();
    let tela = trava && !trava.aberta ? "pin" : (docFoco ? appInicialParaDoc(docFoco) : "home");
    let pinValor = "";
    let erroPin = "";

    function renderCelular() {
      const dados = extrairDadosCelular(docFoco);
      dlg.textContent = "";

      const moldura = el("div", "inv-cel-moldura");
      const status = el("div", "inv-cel-status");
      status.appendChild(el("span", "inv-cel-hora", dados.horaFicticia));
      const hTit = el("span", "inv-cel-status-tit", "CELULAR APREENDIDO");
      hTit.id = "invCelularTitulo";
      status.appendChild(hTit);
      const btnFechar = el("button", "linkbtn inv-cel-fechar", "Fechar");
      btnFechar.type = "button";
      btnFechar.addEventListener("click", () => dlg.close());
      status.appendChild(btnFechar);
      moldura.appendChild(status);

      const corpo = el("div", "inv-cel-tela");

      if (tela === "pin" && trava) {
        const lockBox = el("div", "inv-cel-pin-box");
        const icLock = el("div", "inv-cel-lock-ic");
        icLock.appendChild(icone("lock", 22));
        lockBox.appendChild(icLock);
        lockBox.appendChild(el("h3", "inv-cel-pin-tit", trava.titulo || "Tela bloqueada"));
        if (trava.descricao) lockBox.appendChild(el("p", "inv-sub", trava.descricao));

        const dots = el("div", "inv-cel-pin-dots");
        const tamAlvo = Math.max(4, pinValor.length);
        for (let i = 0; i < tamAlvo; i++) {
          const d = el("span", "inv-cel-dot" + (i < pinValor.length ? " cheio" : ""));
          dots.appendChild(d);
        }
        lockBox.appendChild(dots);
        lockBox.appendChild(el("div", "inv-cel-pin-visor", pinValor || "----"));

        if (erroPin) lockBox.appendChild(el("p", "erro", erroPin));

        const teclado = el("div", "inv-teclado inv-cel-teclado");
        ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Limpar", "0", "Apagar"].forEach(k => {
          const b = el("button", "inv-tecla", k);
          b.type = "button";
          b.addEventListener("click", () => {
            if (window.InvFase2 && typeof window.InvFase2.tocarSom === "function") {
              window.InvFase2.tocarSom("pin");
            }
            if (k === "Limpar") pinValor = "";
            else if (k === "Apagar") pinValor = pinValor.slice(0, -1);
            else if (pinValor.length < 12) pinValor += k;
            erroPin = "";
            renderCelular();
          });
          teclado.appendChild(b);
        });
        lockBox.appendChild(teclado);

        const btnDesbloq = el("button", "primary", "Desbloquear");
        btnDesbloq.type = "button";
        btnDesbloq.addEventListener("click", async () => {
          if (!pinValor) return;
          const sb = getSb();
          const partida = typeof cfg.getPartida === "function" ? cfg.getPartida() : null;
          if (!sb || !partida || !salaAtiva) return;
          const { data, error } = await sb.rpc("inv_destravar", {
            p_sala: salaAtiva,
            p_inv: partida.id,
            p_jogador: getEu(),
            p_trava: trava.id,
            p_tentativa: pinValor
          });
          if (error) {
            erroPin = error.message || "Erro ao validar PIN.";
            renderCelular();
            return;
          }
          if (data && data.ok) {
            avisar("Aparelho desbloqueado!");
            if (typeof cfg.recarregarEstado === "function") await cfg.recarregarEstado();
            if (typeof cfg.renderizar === "function") cfg.renderizar();
            tela = "home";
            pinValor = "";
            erroPin = "";
            renderCelular();
          } else {
            pinValor = "";
            erroPin = data && data.bloqueada_ate
              ? "Muitas tentativas. Aguarde alguns instantes."
              : `PIN incorreto. Restam ${data && data.restam !== undefined ? data.restam : "?"} tentativas.`;
            renderCelular();
          }
        });
        lockBox.appendChild(btnDesbloq);
        corpo.appendChild(lockBox);
      } else if (tela === "home") {
        corpo.appendChild(el("p", "inv-cel-home-sub", "Escolha um aplicativo do aparelho"));
        const grid = el("div", "inv-cel-apps");
        [
          { id: "mensagens", nome: "Mensagens", ic: "message-square", qtd: dados.mensagens.length },
          { id: "emails", nome: "E-mails", ic: "mail", qtd: dados.emails.length },
          { id: "notas", nome: "Arquivos / Notas", ic: "file-text", qtd: dados.notas.length },
          { id: "chamadas", nome: "Chamadas", ic: "phone", qtd: dados.chamadas.length }
        ].forEach(app => {
          const btn = el("button", "inv-cel-app-btn");
          btn.type = "button";
          const icW = el("span", "inv-cel-app-ic");
          icW.appendChild(icone(app.ic, 22));
          btn.append(
            icW,
            el("span", "inv-cel-app-nome", app.nome),
            el("span", "inv-cel-app-qtd", app.qtd === 1 ? "1 item" : `${app.qtd} itens`)
          );
          btn.addEventListener("click", () => {
            tela = app.id;
            renderCelular();
          });
          grid.appendChild(btn);
        });
        corpo.appendChild(grid);
      } else {
        const nav = el("div", "inv-cel-app-topo");
        const bVoltar = el("button", "linkbtn inv-cel-voltar");
        bVoltar.type = "button";
        bVoltar.append(icone("chevron-left", 16), el("span", "", "Início"));
        bVoltar.addEventListener("click", () => {
          tela = "home";
          renderCelular();
        });
        const nomesApp = {
          mensagens: "Mensagens",
          emails: "E-mails",
          notas: "Arquivos / Notas",
          chamadas: "Chamadas"
        };
        nav.append(bVoltar, el("strong", "inv-cel-app-titulo", nomesApp[tela] || "App"));
        corpo.appendChild(nav);

        if (tela === "mensagens") {
          if (!dados.mensagens.length) {
            corpo.appendChild(el("p", "inv-sub", "Nenhuma troca de mensagens nos documentos liberados."));
          } else {
            const lista = el("div", "inv-chat-lista");
            const prim = dados.mensagens[0].de;
            dados.mensagens.forEach(m => {
              const bolha = el("div", "inv-chat-msg" + (m.de !== prim ? " dir" : ""));
              const cab = el("div", "inv-chat-cab");
              cab.appendChild(el("strong", "", m.de));
              cab.appendChild(el("span", "", m.hora));
              bolha.append(cab, el("p", "inv-chat-txt", m.texto));
              lista.appendChild(bolha);
            });
            corpo.appendChild(lista);
          }
        } else if (tela === "emails") {
          if (!dados.emails.length) {
            corpo.appendChild(el("p", "inv-sub", "Nenhum e-mail nos documentos liberados."));
          } else {
            const lista = el("div", "inv-cel-lista");
            dados.emails.forEach(em => {
              const card = el("div", "inv-cel-card");
              card.appendChild(el("strong", "inv-cel-card-tit", em.assunto));
              card.appendChild(el("p", "inv-cel-card-meta", `De: ${em.de}${em.data ? " · " + em.data : ""}`));
              card.appendChild(el("p", "inv-cel-card-txt", em.corpo));
              lista.appendChild(card);
            });
            corpo.appendChild(lista);
          }
        } else if (tela === "notas") {
          if (!dados.notas.length) {
            corpo.appendChild(el("p", "inv-sub", "Nenhuma nota ou arquivo digital liberado."));
          } else {
            const lista = el("div", "inv-cel-lista");
            dados.notas.forEach(nt => {
              const card = el("div", "inv-cel-card");
              card.appendChild(el("strong", "inv-cel-card-tit", nt.titulo));
              card.appendChild(el("p", "inv-cel-card-txt", nt.texto));
              lista.appendChild(card);
            });
            corpo.appendChild(lista);
          }
        } else if (tela === "chamadas") {
          if (!dados.chamadas.length) {
            corpo.appendChild(el("p", "inv-sub", "Nenhum registro de chamadas nos documentos liberados."));
          } else {
            const lista = el("div", "inv-cel-lista");
            dados.chamadas.forEach(ch => {
              const card = el("div", "inv-cel-card inv-cel-chamada");
              card.appendChild(icone("phone", 16));
              const tx = el("div", "inv-cel-chamada-txt");
              tx.appendChild(el("span", "", ch.titulo));
              if (ch.hora) tx.appendChild(el("span", "inv-cel-card-meta", ch.hora));
              card.appendChild(tx);
              lista.appendChild(card);
            });
            corpo.appendChild(lista);
          }
        }
      }

      moldura.appendChild(corpo);
      dlg.appendChild(moldura);
    }

    renderCelular();
    if (!dlg.open) dlg.showModal();
  }

  window.InvImersao = {
    configurar(opcoes) {
      cfg = { ...cfg, ...(opcoes || {}) };
    },
    conectarCaso,
    desconectar,
    getEstado() { return estadoImersao; },
    salvarImersao,
    detectarTemplateDoc,
    prepararDocumentoAberto,
    aoFecharDocumento,
    criarCartaoEnvelopeLacrado,
    animarAberturaLacre,
    renderizarQuadroVisual,
    abrirDelegado,
    criarBotaoDelegado,
    ehDocumentoDigital,
    ehTravaCelular,
    abrirCelularSuspeito
  };
})();
