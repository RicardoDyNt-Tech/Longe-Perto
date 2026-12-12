// Longe & Perto 2.0 — Core: Motor Sensorial global (háptica Android, micro-sons Web Audio e transições).
// Zero dependências externas, 0 KB de arquivos de áudio, micro-sons desligados por padrão.
(function () {
  const CHAVE_HAPTICA = "lp-haptica";
  const CHAVE_SOM = "lp-microsons";
  let audioCtx = null;

  const PADROES_HAPTICA = {
    toque: 12,
    pino: 18,
    carimbo: [28, 35, 16],
    alerta: [40, 40, 40],
    batidaDupla: [22, 70, 28],
    sucesso: [16, 45, 24]
  };

  function prefereMenosMovimento() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
    catch (_) { return false; }
  }

  function hapticaAtiva() {
    try {
      const v = localStorage.getItem(CHAVE_HAPTICA);
      return v === null ? true : v === "1";
    } catch (_) {
      return true;
    }
  }

  function setHaptica(ligar) {
    try { localStorage.setItem(CHAVE_HAPTICA, ligar ? "1" : "0"); } catch (_) { }
    if (ligar) vibrar("toque");
  }

  function somAtivo() {
    try { return localStorage.getItem(CHAVE_SOM) === "1"; }
    catch (_) { return false; }
  }

  function setSom(ligar) {
    try { localStorage.setItem(CHAVE_SOM, ligar ? "1" : "0"); } catch (_) { }
    if (ligar) som("clique");
  }

  function vibrar(preset) {
    if (!hapticaAtiva() || prefereMenosMovimento()) return false;
    const padrao = typeof preset === "string" ? PADROES_HAPTICA[preset] : preset;
    if (!padrao) return false;
    try {
      if (navigator.vibrate) return !!navigator.vibrate(padrao);
    } catch (_) { }
    return false;
  }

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

  function tocarRuidoFiltrado(ctx, dur, freq, vol) {
    const agora = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.max(1, Math.round(ctx.sampleRate * dur)), ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, agora);
    gain.gain.exponentialRampToValueAtTime(0.001, agora + dur);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(ctx.destination);
    src.start(agora);
  }

  function tocarTom(ctx, tipoOnda, freqIni, freqFim, dur, vol) {
    const agora = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tipoOnda;
    osc.frequency.setValueAtTime(freqIni, agora);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqFim), agora + dur);
    gain.gain.setValueAtTime(vol, agora);
    gain.gain.exponentialRampToValueAtTime(0.001, agora + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(agora);
    osc.stop(agora + dur + 0.01);
  }

  function som(preset) {
    if (!somAtivo()) return false;
    const ctx = garantirAudioCtx();
    if (!ctx) return false;
    try {
      if (preset === "papel" || preset === "carta") {
        tocarRuidoFiltrado(ctx, 0.085, 2200, 0.045);
      } else if (preset === "lacre") {
        tocarRuidoFiltrado(ctx, 0.16, 1350, 0.055);
      } else if (preset === "agua") {
        tocarTom(ctx, "sine", 340, 170, 0.12, 0.04);
      } else if (preset === "acerto") {
        tocarTom(ctx, "triangle", 520, 780, 0.11, 0.045);
      } else if (preset === "carimbo") {
        tocarTom(ctx, "triangle", 140, 48, 0.14, 0.08);
      } else if (preset === "cortar") {
        tocarTom(ctx, "sawtooth", 640, 220, 0.06, 0.03);
      } else if (preset === "tachinha") {
        tocarTom(ctx, "sine", 520, 260, 0.045, 0.038);
      } else {
        // clique
        tocarTom(ctx, "sine", 780, 320, 0.04, 0.035);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function transicao(fn) {
    if (typeof fn !== "function") return;
    if (prefereMenosMovimento() || typeof document.startViewTransition !== "function") {
      fn();
      return;
    }
    try {
      const vt = document.startViewTransition(() => { fn(); });
      if (vt) {
        if (vt.ready) vt.ready.catch(() => {});
        if (vt.finished) vt.finished.catch(() => {});
        if (vt.updateCallbackDone) vt.updateCallbackDone.catch(() => {});
      }
    } catch (_) {
      fn();
    }
  }

  function ativarArrasteFechar(dlg) {
    if (!dlg || dlg.dataset.arrasteFechar === "1") return;
    dlg.dataset.arrasteFechar = "1";
    let inicioY = null;
    let deltaY = 0;

    dlg.addEventListener("pointerdown", ev => {
      if (!dlg.open) return;
      if (ev.target.closest("input, textarea, select, button, a")) return;
      const r = dlg.getBoundingClientRect();
      if (ev.clientY - r.top > 56) return;
      inicioY = ev.clientY;
      deltaY = 0;
    });

    dlg.addEventListener("pointermove", ev => {
      if (inicioY === null) return;
      deltaY = Math.max(0, ev.clientY - inicioY);
      if (deltaY > 8) {
        dlg.style.transform = `translateY(${Math.min(140, deltaY)}px)`;
      }
    });

    const finalizar = () => {
      if (inicioY === null) return;
      const fechar = deltaY > 72;
      inicioY = null;
      deltaY = 0;
      dlg.style.transform = "";
      if (fechar && dlg.open) {
        vibrar("toque");
        dlg.close();
      }
    };
    dlg.addEventListener("pointerup", finalizar);
    dlg.addEventListener("pointercancel", finalizar);
  }

  window.LPSensorial = {
    PADROES_HAPTICA,
    hapticaAtiva,
    setHaptica,
    somAtivo,
    setSom,
    vibrar,
    som,
    transicao,
    ativarArrasteFechar
  };
})();
