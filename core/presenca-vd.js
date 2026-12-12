// Longe & Perto 2.0 — Onda 2: Roleta Física, Carta 3D e Presença Viva (Mãos Juntas).
// 100% JS puro, zero dependências externas, sincronizado via window.LPCoreBroadcast
// e feedback tátil/sonoro via window.LPSensorial.
(function () {
  function prefereMenosMovimento() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
    catch (_) { return false; }
  }

  function vibrar(preset) {
    if (window.LPSensorial && typeof window.LPSensorial.vibrar === "function") {
      window.LPSensorial.vibrar(preset);
    }
  }

  function som(preset) {
    if (window.LPSensorial && typeof window.LPSensorial.som === "function") {
      window.LPSensorial.som(preset);
    }
  }

  // ---------------------------------------------------------------------------
  // Fase 2.1 — Roleta física arrastável no dedo (inércia + Broadcast + háptica)
  // ---------------------------------------------------------------------------
  let roletaCfg = null;
  let roletaRaf = null;

  function ativarRoletaFisica(opts) {
    roletaCfg = opts || null;
    if (!roletaCfg || !roletaCfg.wheelEl) return;
    const wheel = roletaCfg.wheelEl;
    if (wheel.dataset.fisicaAtiva === "1") return;
    wheel.dataset.fisicaAtiva = "1";
    wheel.classList.add("wheel-arrastavel");

    let arrastando = false;
    let angAnterior = 0;
    let deltaTotal = 0;
    let omega = 0;
    let ultimoPino = null;

    function anguloPonteiro(ev) {
      const r = wheel.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      return Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI;
    }

    wheel.addEventListener("pointerdown", ev => {
      if (!roletaCfg || typeof roletaCfg.podeGirar !== "function" || !roletaCfg.podeGirar()) return;
      arrastando = true;
      deltaTotal = 0;
      omega = 0;
      angAnterior = anguloPonteiro(ev);
      ultimoPino = null;
      wheel.classList.remove("anim", "puxa");
      wheel.classList.add("arrastando");
      try { wheel.setPointerCapture(ev.pointerId); } catch (_) { }
    });

    wheel.addEventListener("pointermove", ev => {
      if (!arrastando || !roletaCfg) return;
      const ang = anguloPonteiro(ev);
      let diff = ang - angAnterior;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      angAnterior = ang;
      omega = omega * 0.55 + diff * 0.45;
      deltaTotal += Math.abs(diff);

      const atual = (typeof roletaCfg.getRotacao === "function" ? roletaCfg.getRotacao() : 0) + diff;
      if (typeof roletaCfg.setRotacao === "function") roletaCfg.setRotacao(atual);
      wheel.style.transform = `rotate(${atual}deg)`;

      const passo = 360 / (roletaCfg.segmentos || 8);
      const pinoAtual = Math.floor((((atual % 360) + 360) % 360) / passo);
      if (ultimoPino !== null && pinoAtual !== ultimoPino) {
        vibrar("pino");
        som("clique");
      }
      ultimoPino = pinoAtual;

      if (window.LPCoreBroadcast) {
        window.LPCoreBroadcast.enviar("roleta-arraste", { ang: Math.round(atual) }, { throttleMs: 33 });
      }
    });

    const soltar = () => {
      if (!arrastando) return;
      arrastando = false;
      wheel.classList.remove("arrastando");
      if (Math.abs(omega) > 2.2 || deltaTotal > 18) {
        if (roletaCfg && typeof roletaCfg.onDispararGiro === "function") {
          roletaCfg.onDispararGiro(omega);
        }
      }
    };
    wheel.addEventListener("pointerup", soltar);
    wheel.addEventListener("pointercancel", soltar);

    if (window.LPCoreBroadcast) {
      window.LPCoreBroadcast.ouvir("roleta-arraste", dados => {
        if (!dados || typeof dados.ang !== "number" || arrastando) return;
        wheel.classList.remove("anim", "puxa");
        wheel.style.transform = `rotate(${dados.ang}deg)`;
        if (roletaCfg && typeof roletaCfg.setRotacao === "function") {
          roletaCfg.setRotacao(dados.ang);
        }
      });
    }
  }

  function notificarPinoRoleta() {
    vibrar("pino");
    som("clique");
  }

  function anunciarGiroBroadcast(alvo, omega) {
    if (window.LPCoreBroadcast) {
      window.LPCoreBroadcast.enviar("roleta-giro", { alvo: Math.round(alvo), omega: Number((omega || 14).toFixed(1)) }, { throttleMs: 0 });
    }
  }

  // ---------------------------------------------------------------------------
  // Fase 2.2 — Baralho com virada 3D sincronizada
  // ---------------------------------------------------------------------------
  let ultimoChave3d = null;
  let broadcastCartaRegistrado = false;

  function garantirVersoCarta(cardEl) {
    if (!cardEl || cardEl.querySelector(".carta-verso-3d")) return;
    const verso = document.createElement("div");
    verso.className = "carta-verso-3d";
    verso.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icone icone-32");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "icones.svg#marca");
    svg.appendChild(use);
    verso.appendChild(svg);
    cardEl.appendChild(verso);
  }

  function animarViradaCarta3D(cardEl, chave, emitirBroadcast) {
    if (!cardEl) return;
    garantirVersoCarta(cardEl);
    if (!broadcastCartaRegistrado && window.LPCoreBroadcast) {
      broadcastCartaRegistrado = true;
      window.LPCoreBroadcast.ouvir("carta-virar", dados => {
        const elCard = document.getElementById("card");
        if (!elCard || elCard.hidden) return;
        animarViradaCarta3D(elCard, dados && dados.chave ? dados.chave : String(Date.now()), false);
      });
    }
    if (chave && chave === ultimoChave3d) return;
    ultimoChave3d = chave || String(Date.now());

    som("papel");
    vibrar("toque");

    if (emitirBroadcast && window.LPCoreBroadcast) {
      window.LPCoreBroadcast.enviar("carta-virar", { chave: ultimoChave3d }, { throttleMs: 0 });
    }

    if (prefereMenosMovimento()) return;
    cardEl.classList.remove("virando-3d");
    void cardEl.getBoundingClientRect();
    cardEl.classList.add("virando-3d");
    setTimeout(() => cardEl.classList.remove("virando-3d"), 620);
  }

  // ---------------------------------------------------------------------------
  // Fase 2.3 — Presença Viva: "Mãos Juntas" ao vivo (halo sincronizado + batida dupla)
  // ---------------------------------------------------------------------------
  let dlgMaosEl = null;
  let maosBroadcastOff = null;
  let pulsoTimer = null;
  let relogioTimer = null;

  function garantirDialogMaos() {
    if (dlgMaosEl && document.body.contains(dlgMaosEl)) return dlgMaosEl;
    let dlg = document.getElementById("dlgMaosViva");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "dlgMaosViva";
      dlg.className = "dlg maos-viva-dlg";
      dlg.setAttribute("aria-labelledby", "maosVivaTitulo");
      document.body.appendChild(dlg);
      if (window.LPSensorial && typeof window.LPSensorial.ativarArrasteFechar === "function") {
        window.LPSensorial.ativarArrasteFechar(dlg);
      }
    }
    dlgMaosEl = dlg;
    return dlg;
  }

  function abrirMaosJuntasAoVivo() {
    const dlg = garantirDialogMaos();
    dlg.textContent = "";

    const outroNome = window.LPCoreEstado && typeof window.LPCoreEstado.outroNome === "function"
      ? window.LPCoreEstado.outroNome()
      : "seu par";

    const topo = document.createElement("div");
    topo.className = "inv-leitor-topo";
    const titWrap = document.createElement("div");
    titWrap.className = "inv-del-topo-tit";
    const ic = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    ic.setAttribute("class", "icone icone-18");
    ic.setAttribute("aria-hidden", "true");
    const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
    u.setAttribute("href", "icones.svg#heart-handshake");
    ic.appendChild(u);
    const h = document.createElement("h3");
    h.id = "maosVivaTitulo";
    h.className = "inv-doc-box-titulo";
    h.textContent = "Mãos juntas";
    titWrap.append(ic, h);

    const btnFechar = document.createElement("button");
    btnFechar.type = "button";
    btnFechar.className = "linkbtn";
    btnFechar.textContent = "Fechar";
    btnFechar.addEventListener("click", () => dlg.close());
    topo.append(titWrap, btnFechar);
    dlg.appendChild(topo);

    const statusEl = document.createElement("p");
    statusEl.className = "maos-viva-status";
    statusEl.setAttribute("aria-live", "polite");
    statusEl.textContent = "Encoste e segure o dedo na tela";
    dlg.appendChild(statusEl);

    const pad = document.createElement("div");
    pad.className = "maos-viva-pad";
    pad.setAttribute("role", "application");
    pad.setAttribute("aria-label", "Área tátil Mãos juntas");

    const guiaEl = document.createElement("span");
    guiaEl.className = "maos-viva-guia";
    guiaEl.setAttribute("aria-hidden", "true");

    const haloEu = document.createElement("span");
    haloEu.className = "maos-viva-halo eu";
    haloEu.hidden = true;

    const haloOutro = document.createElement("span");
    haloOutro.className = "maos-viva-halo outro";
    haloOutro.hidden = true;

    const fusaoEl = document.createElement("span");
    fusaoEl.className = "maos-viva-fusao";
    fusaoEl.hidden = true;

    const tempoEl = document.createElement("span");
    tempoEl.className = "maos-viva-tempo";
    tempoEl.hidden = true;

    pad.append(guiaEl, haloOutro, haloEu, fusaoEl, tempoEl);
    dlg.appendChild(pad);

    let euPt = { ativo: false, x: 0.5, y: 0.5 };
    let outroPt = { ativo: false, x: 0.5, y: 0.5 };
    let fundidos = false;
    let fundidosDesde = 0;

    function pararPulsos() {
      if (pulsoTimer) { clearInterval(pulsoTimer); pulsoTimer = null; }
      if (relogioTimer) { clearInterval(relogioTimer); relogioTimer = null; }
    }

    function atualizarUI() {
      guiaEl.classList.toggle("oculto", !!(euPt.ativo || outroPt.ativo));
      haloEu.hidden = !euPt.ativo;
      if (euPt.ativo) {
        haloEu.style.left = `${(euPt.x * 100).toFixed(1)}%`;
        haloEu.style.top = `${(euPt.y * 100).toFixed(1)}%`;
      }
      haloOutro.hidden = !outroPt.ativo;
      if (outroPt.ativo) {
        haloOutro.style.left = `${(outroPt.x * 100).toFixed(1)}%`;
        haloOutro.style.top = `${(outroPt.y * 100).toFixed(1)}%`;
      }

      const dist = (euPt.ativo && outroPt.ativo)
        ? Math.hypot(euPt.x - outroPt.x, euPt.y - outroPt.y)
        : 1;
      const agoraFundidos = euPt.ativo && outroPt.ativo && dist <= 0.18;

      if (agoraFundidos) {
        const mx = ((euPt.x + outroPt.x) / 2) * 100;
        const my = ((euPt.y + outroPt.y) / 2) * 100;
        fusaoEl.hidden = false;
        fusaoEl.style.left = `${mx.toFixed(1)}%`;
        fusaoEl.style.top = `${my.toFixed(1)}%`;
        pad.classList.add("fundidos");
        statusEl.textContent = "Mãos juntas";

        if (!fundidos) {
          fundidos = true;
          fundidosDesde = Date.now();
          vibrar("batidaDupla");
          som("acerto");
          pararPulsos();
          pulsoTimer = setInterval(() => vibrar("batidaDupla"), 1300);
          tempoEl.hidden = false;
          tempoEl.textContent = "0:00";
          relogioTimer = setInterval(() => {
            const s = Math.floor((Date.now() - fundidosDesde) / 1000);
            tempoEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
          }, 250);
        }
      } else {
        if (fundidos) {
          fundidos = false;
          pararPulsos();
        }
        fusaoEl.hidden = true;
        tempoEl.hidden = true;
        pad.classList.remove("fundidos");
        if (euPt.ativo && outroPt.ativo) {
          statusEl.textContent = `Aproxime o dedo até encontrar ${outroNome}`;
        } else if (euPt.ativo) {
          statusEl.textContent = `Segurando… esperando ${outroNome} encostar`;
        } else if (outroPt.ativo) {
          statusEl.textContent = `${outroNome} está esperando seu toque`;
        } else {
          statusEl.textContent = "Encoste e segure o dedo na tela";
        }
      }
    }

    function enviarToque(ativo, x, y, imediato) {
      if (!window.LPCoreBroadcast) return;
      window.LPCoreBroadcast.enviar(
        "maos-toque",
        { ativo: !!ativo, x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) },
        { throttleMs: imediato ? 0 : 33 }
      );
    }

    function lerCoord(ev) {
      const r = pad.getBoundingClientRect();
      const x = Math.max(0.05, Math.min(0.95, (ev.clientX - r.left) / (r.width || 1)));
      const y = Math.max(0.05, Math.min(0.95, (ev.clientY - r.top) / (r.height || 1)));
      return { x, y };
    }

    pad.addEventListener("pointerdown", ev => {
      ev.preventDefault();
      const c = lerCoord(ev);
      euPt = { ativo: true, x: c.x, y: c.y };
      vibrar("toque");
      atualizarUI();
      enviarToque(true, c.x, c.y, true);
      try { pad.setPointerCapture(ev.pointerId); } catch (_) { }
    });

    pad.addEventListener("pointermove", ev => {
      if (!euPt.ativo) return;
      const c = lerCoord(ev);
      euPt.x = c.x;
      euPt.y = c.y;
      atualizarUI();
      enviarToque(true, c.x, c.y, false);
    });

    const soltar = () => {
      if (!euPt.ativo) return;
      euPt.ativo = false;
      atualizarUI();
      enviarToque(false, euPt.x, euPt.y, true);
    };
    pad.addEventListener("pointerup", soltar);
    pad.addEventListener("pointercancel", soltar);

    if (maosBroadcastOff) { try { maosBroadcastOff(); } catch (_) { } maosBroadcastOff = null; }
    if (window.LPCoreBroadcast) {
      maosBroadcastOff = window.LPCoreBroadcast.ouvir("maos-toque", dados => {
        if (!dados || typeof dados !== "object") return;
        outroPt = {
          ativo: !!dados.ativo,
          x: typeof dados.x === "number" ? dados.x : 0.5,
          y: typeof dados.y === "number" ? dados.y : 0.5
        };
        atualizarUI();
      });
    }

    dlg.onclose = () => {
      soltar();
      pararPulsos();
      if (maosBroadcastOff) { try { maosBroadcastOff(); } catch (_) { } maosBroadcastOff = null; }
    };

    atualizarUI();
    if (!dlg.open) dlg.showModal();
  }

  window.LPPresencaVD = {
    ativarRoletaFisica,
    notificarPinoRoleta,
    anunciarGiroBroadcast,
    animarViradaCarta3D,
    abrirMaosJuntasAoVivo,
    prefereMenosMovimento
  };
})();
