// Longe & Perto 2.0 — Lacre tátil para Envelopes, Abra quando e Cápsulas do tempo.
(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const ICONES = {
    envelope: "mail",
    abra: "mail",
    capsula: "hourglass"
  };

  let dlg = null;
  let resolverAtual = null;

  function iconeSvg(nome, cls) {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("class", cls || "icone icone-20");
    s.setAttribute("aria-hidden", "true");
    const u = document.createElementNS(SVG_NS, "use");
    u.setAttribute("href", `icones.svg#${nome}`);
    s.appendChild(u);
    return s;
  }

  function finalizar(ok) {
    if (!dlg) return;
    const r = resolverAtual;
    resolverAtual = null;
    if (dlg.open) dlg.close();
    if (r) r(!!ok);
  }

  function criarDialog() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "dlgLacre";
    dlg.className = "lacre-dlg";
    dlg.setAttribute("aria-labelledby", "lacreTitulo");

    const topo = document.createElement("div");
    topo.className = "folha-topo";
    const h2 = document.createElement("h2");
    h2.id = "lacreTitulo";
    h2.textContent = "Romper lacre";
    const fechar = document.createElement("button");
    fechar.type = "button";
    fechar.className = "folha-fechar";
    fechar.setAttribute("aria-label", "Cancelar");
    fechar.appendChild(iconeSvg("x", "icone icone-20"));
    fechar.addEventListener("click", () => finalizar(false));
    topo.append(h2, fechar);

    const carta = document.createElement("div");
    carta.className = "lacre-carta";

    const cab = document.createElement("div");
    cab.className = "lacre-cab";
    const icWrap = document.createElement("span");
    icWrap.className = "lacre-ic";
    icWrap.id = "lacreIcone";
    const tipoTxt = document.createElement("span");
    tipoTxt.className = "lacre-tipo";
    tipoTxt.id = "lacreTipo";
    cab.append(icWrap, tipoTxt);

    const assunto = document.createElement("p");
    assunto.className = "lacre-assunto";
    assunto.id = "lacreAssunto";

    const sub = document.createElement("p");
    sub.className = "lacre-sub";
    sub.id = "lacreSub";

    const trilha = document.createElement("div");
    trilha.className = "lacre-trilha";
    trilha.id = "lacreTrilha";

    const prog = document.createElement("div");
    prog.className = "lacre-progresso";
    prog.id = "lacreProgresso";

    const dica = document.createElement("span");
    dica.className = "lacre-dica";
    dica.id = "lacreDica";
    dica.textContent = "Deslize o lacre para abrir";

    const selo = document.createElement("button");
    selo.type = "button";
    selo.className = "lacre-selo";
    selo.id = "lacreSelo";
    selo.setAttribute("aria-label", "Deslizar ou pressionar Enter para romper o lacre");
    selo.appendChild(iconeSvg("marca", "icone icone-24"));

    trilha.append(prog, dica, selo);
    carta.append(cab, assunto, sub, trilha);

    const acoes = document.createElement("div");
    acoes.className = "lacre-acoes";
    const bCancel = document.createElement("button");
    bCancel.type = "button";
    bCancel.className = "linkbtn";
    bCancel.textContent = "Agora não";
    bCancel.addEventListener("click", () => finalizar(false));
    acoes.appendChild(bCancel);

    dlg.append(topo, carta, acoes);
    dlg.addEventListener("cancel", ev => {
      ev.preventDefault();
      finalizar(false);
    });
    document.body.appendChild(dlg);

    // Física de arraste horizontal no selo de cera
    let ativo = false;
    let inicioX = 0;
    let maxDx = 1;
    let dxAtual = 0;
    let ultimoDegrau = 0;
    let rompido = false;

    function resetarPosicao(comTransicao) {
      dxAtual = 0;
      ultimoDegrau = 0;
      rompido = false;
      trilha.classList.remove("rompido", "arrastando");
      selo.style.transition = comTransicao ? "transform .22s ease" : "none";
      prog.style.transition = comTransicao ? "width .22s ease" : "none";
      selo.style.transform = "translateX(0px) rotate(0deg)";
      prog.style.width = "0px";
      dica.style.opacity = "1";
    }

    function concluirRompimento() {
      if (rompido) return;
      rompido = true;
      ativo = false;
      const largura = Math.max(1, trilha.clientWidth - selo.offsetWidth - 8);
      selo.style.transition = "transform .18s ease, opacity .22s ease";
      prog.style.transition = "width .18s ease";
      selo.style.transform = `translateX(${largura}px) rotate(24deg) scale(1.08)`;
      prog.style.width = "100%";
      dica.style.opacity = "0";
      trilha.classList.remove("arrastando");
      trilha.classList.add("rompido");
      if (window.LPSensorial) {
        window.LPSensorial.vibrar("carimbo");
        window.LPSensorial.som("lacre");
      }
      const reduzido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => finalizar(true), reduzido ? 40 : 260);
    }

    selo.addEventListener("pointerdown", ev => {
      if (rompido) return;
      ativo = true;
      inicioX = ev.clientX;
      maxDx = Math.max(1, trilha.clientWidth - selo.offsetWidth - 8);
      ultimoDegrau = 0;
      trilha.classList.add("arrastando");
      selo.style.transition = "none";
      prog.style.transition = "none";
      try { selo.setPointerCapture(ev.pointerId); } catch {}
      if (window.LPSensorial) window.LPSensorial.vibrar("toque");
    });

    selo.addEventListener("pointermove", ev => {
      if (!ativo || rompido) return;
      const raw = ev.clientX - inicioX;
      dxAtual = Math.max(0, Math.min(maxDx, raw));
      const frac = dxAtual / maxDx;
      const rot = Math.round(frac * 22);
      selo.style.transform = `translateX(${dxAtual.toFixed(1)}px) rotate(${rot}deg)`;
      prog.style.width = `${Math.round(frac * 100)}%`;
      dica.style.opacity = String(Math.max(0, 1 - frac * 1.6));
      const degrau = Math.floor(frac * 4);
      if (degrau > ultimoDegrau) {
        ultimoDegrau = degrau;
        if (window.LPSensorial) window.LPSensorial.vibrar("toque");
      }
      if (frac >= 0.78) {
        concluirRompimento();
      }
    });

    function soltar() {
      if (!ativo || rompido) return;
      ativo = false;
      if (dxAtual / maxDx >= 0.78) {
        concluirRompimento();
      } else {
        resetarPosicao(true);
      }
    }

    selo.addEventListener("pointerup", soltar);
    selo.addEventListener("pointercancel", soltar);
    selo.addEventListener("keydown", ev => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        concluirRompimento();
      }
    });

    dlg._resetarLacre = () => resetarPosicao(false);
    return dlg;
  }

  function pedirAbertura(opts) {
    const o = opts || {};
    const d = criarDialog();
    if (resolverAtual) finalizar(false);
    const tipo = o.tipo || "envelope";
    const ic = d.querySelector("#lacreIcone");
    ic.textContent = "";
    ic.appendChild(iconeSvg(ICONES[tipo] || "mail", "icone icone-18"));
    const rotTipo = tipo === "capsula" ? "Cápsula do tempo" : tipo === "abra" ? "Abra quando…" : "Envelope fechado";
    d.querySelector("#lacreTipo").textContent = rotTipo;
    d.querySelector("#lacreTitulo").textContent = o.cabecalho || "Lacre fechado";
    d.querySelector("#lacreAssunto").textContent = o.titulo || "Carta pronta para abrir";
    d.querySelector("#lacreSub").textContent = o.subtitulo || "Deslize o selo até o fim para romper o lacre.";
    d.querySelector("#lacreDica").textContent = o.acaoRotulo || "Deslize o lacre para romper";
    if (typeof d._resetarLacre === "function") d._resetarLacre();

    return new Promise(resolve => {
      resolverAtual = resolve;
      if (!d.open) d.showModal();
    });
  }

  window.LPLacre = { pedirAbertura };
})();
