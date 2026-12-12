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

  window.LPPresencaVD = {
    ativarRoletaFisica,
    notificarPinoRoleta,
    anunciarGiroBroadcast,
    animarViradaCarta3D,
    prefereMenosMovimento
  };
})();
