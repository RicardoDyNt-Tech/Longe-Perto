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
    quadro: { cartoes: [], fios: [], status_suspeitos: {} },
    delegado_historico: []
  };
  let docAbertoAtual = null;
  let corpoDocAtual = null;
  let modoGrifoAtivo = false;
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
      cartoes: Array.isArray(qRaw.cartoes) ? qRaw.cartoes : [],
      fios: Array.isArray(qRaw.fios) ? qRaw.fios : [],
      status_suspeitos: qRaw.status_suspeitos && typeof qRaw.status_suspeitos === "object" ? qRaw.status_suspeitos : {}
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
      quadro: { cartoes: [], fios: [], status_suspeitos: {} },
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
    animarAberturaLacre
  };
})();
