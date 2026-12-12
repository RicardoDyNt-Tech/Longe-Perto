// Longe & Perto 2.0 — Core: Canal global de Supabase Realtime Broadcast por sala.
// Para eventos efêmeros de alta frequência (arraste, ponteiro ao vivo, pulso de toque,
// roleta girando, traço do Mural) sem disputar escrita com salas.estado.
(function () {
  let sbRef = null;
  let salaAtual = null;
  let euAtual = 0;
  let canal = null;
  let conectado = false;
  const ouvintesPorEvento = new Map();
  const ultimoEnvioPorEvento = new Map();

  function despachar(evento, payload) {
    const set = ouvintesPorEvento.get(evento);
    if (!set || !set.size) return;
    set.forEach(fn => {
      try { fn(payload); } catch (_) { }
    });
  }

  async function desconectar() {
    conectado = false;
    ultimoEnvioPorEvento.clear();
    if (canal && sbRef) {
      try { await sbRef.removeChannel(canal); } catch (_) { }
    }
    canal = null;
    salaAtual = null;
  }

  async function conectar(sb, salaCodigo, eu) {
    if (!sb || !salaCodigo) return false;
    euAtual = Number(eu || 0);
    if (canal && salaAtual === salaCodigo && sbRef === sb) {
      return conectado;
    }

    await desconectar();
    sbRef = sb;
    salaAtual = String(salaCodigo);

    try {
      canal = sb
        .channel(`lp-broadcast-${salaAtual}`, {
          config: { broadcast: { self: false } }
        })
        .on("broadcast", { event: "lp_ev" }, ({ payload }) => {
          if (!payload || typeof payload !== "object") return;
          if (payload.autor === euAtual && payload.origem_id === origemId) return;
          if (payload.tipo) {
            despachar(payload.tipo, payload.dados);
            despachar("*", payload);
          }
        })
        .subscribe(status => {
          conectado = status === "SUBSCRIBED";
          despachar("_status", { conectado, sala: salaAtual });
        });
      return true;
    } catch (_) {
      conectado = false;
      return false;
    }
  }

  const origemId = Math.random().toString(36).slice(2, 10);

  function enviar(evento, dados, opcoes) {
    if (!canal || !evento) return false;
    const throttleMs = opcoes && typeof opcoes.throttleMs === "number" ? opcoes.throttleMs : 33;
    const agora = performance.now();
    if (throttleMs > 0) {
      const ult = ultimoEnvioPorEvento.get(evento) || 0;
      if (agora - ult < throttleMs) return false;
      ultimoEnvioPorEvento.set(evento, agora);
    }
    try {
      canal.send({
        type: "broadcast",
        event: "lp_ev",
        payload: {
          tipo: String(evento),
          dados: dados !== undefined ? dados : {},
          autor: euAtual,
          origem_id: origemId,
          ts: Date.now()
        }
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  function ouvir(evento, fn) {
    if (!evento || typeof fn !== "function") return () => {};
    let set = ouvintesPorEvento.get(evento);
    if (!set) {
      set = new Set();
      ouvintesPorEvento.set(evento, set);
    }
    set.add(fn);
    return () => {
      const s = ouvintesPorEvento.get(evento);
      if (s) s.delete(fn);
    };
  }

  window.LPCoreBroadcast = {
    conectar,
    desconectar,
    enviar,
    ouvir,
    estaConectado() { return conectado; },
    getSala() { return salaAtual; }
  };
})();
