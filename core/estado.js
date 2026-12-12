// Longe & Perto 2.0 — Core: Estado central e helpers compartilhados da sala.
// Expõe uma ponte única (window.LPCoreEstado) para módulos de tela, jogos e investigação,
// evitando bugs de referência global ou estado divergente.
(function () {
  const ouvintes = new Set();
  let provedores = {
    getSb: () => null,
    getSala: () => null,
    getEu: () => 0,
    getEstado: () => null,
    getConfig: () => null,
    juntos: () => false,
    parceiroOnline: () => false,
    permitido: () => false,
    euNome: () => "Você",
    outroNome: () => "Parceiro"
  };

  function vincular(mapa) {
    if (!mapa || typeof mapa !== "object") return;
    provedores = { ...provedores, ...mapa };
    notificar("vincular", null);
  }

  function notificar(tipo, dados) {
    ouvintes.forEach(fn => {
      try { fn(tipo, dados); } catch (_) { }
    });
  }

  function aoMudar(fn) {
    if (typeof fn !== "function") return () => {};
    ouvintes.add(fn);
    return () => ouvintes.delete(fn);
  }

  function getSb() { return provedores.getSb(); }
  function getSala() { return provedores.getSala(); }
  function getEu() { return Number(provedores.getEu() || 0); }
  function getEstado() { return provedores.getEstado(); }
  function getConfig() { return provedores.getConfig(); }
  function juntos() { return !!provedores.juntos(); }
  function parceiroOnline() { return !!provedores.parceiroOnline(); }
  function permitido(recurso, nivel) { return !!provedores.permitido(recurso, nivel); }
  function euNome() { return String(provedores.euNome() || "Você"); }
  function outroNome() { return String(provedores.outroNome() || "Parceiro"); }

  window.LPCoreEstado = {
    vincular,
    notificar,
    aoMudar,
    getSb,
    getSala,
    getEu,
    getEstado,
    getConfig,
    juntos,
    parceiroOnline,
    permitido,
    euNome,
    outroNome
  };
})();
