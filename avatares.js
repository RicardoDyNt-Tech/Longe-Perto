// Longe & Perto v2.1 — Galeria de 16 avatares ilustrados em SVG (traço fino, currentColor, zero emojis).
(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";

  const LISTA = [
    { id: "lua", nome: "Lua", paths: ["M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"] },
    { id: "sol", nome: "Sol", paths: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "M12 2v2", "M12 20v2", "m4.9 4.9 1.4 1.4", "m17.7 17.7 1.4 1.4", "M2 12h2", "M20 12h2", "m6.3 17.7-1.4 1.4", "m19.1 4.9-1.4 1.4"] },
    { id: "estrela", nome: "Estrela", paths: ["m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9Z"] },
    { id: "flor", nome: "Flor", paths: ["M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z", "M12 2.5c2 0 3 1.7 3 3.5S13.6 9.5 12 9.5 9 7.8 9 6s1-3.5 3-3.5Z", "M12 14.5c1.6 0 3 1.7 3 3.5s-1 3.5-3 3.5-3-1.7-3-3.5 1.4-3.5 3-3.5Z", "M2.5 12c0-2 1.7-3 3.5-3S9.5 10.4 9.5 12 7.8 15 6 15s-3.5-1-3.5-3Z", "M14.5 12c0-1.6 1.7-3 3.5-3s3.5 1 3.5 3-1.7 3-3.5 3-3.5-1.4-3.5-3Z"] },
    { id: "cafe", nome: "Café", paths: ["M4 10h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5Z", "M16 11h2.2a2.3 2.3 0 0 1 0 4.6H16", "M7 4v2.5", "M10 3v3.5", "M13 4v2.5"] },
    { id: "fone", nome: "Fone", paths: ["M4 15v-3a8 8 0 0 1 16 0v3", "M4 15a2 2 0 0 1 2-2h1v6H6a2 2 0 0 1-2-2v-2Z", "M20 15a2 2 0 0 0-2-2h-1v6h1a2 2 0 0 0 2-2v-2Z"] },
    { id: "livro", nome: "Livro", paths: ["M2.5 6.5A2.5 2.5 0 0 1 5 4h5a3 3 0 0 1 2 1 3 3 0 0 1 2-1h5a2.5 2.5 0 0 1 2.5 2.5V19a1.5 1.5 0 0 1-1.5 1.5H14a2 2 0 0 0-2 1.5 2 2 0 0 0-2-1.5H4A1.5 1.5 0 0 1 2.5 19V6.5Z", "M12 5v15"] },
    { id: "camera", nome: "Câmera", paths: ["M4 8h3l1.6-2.5h6.8L17 8h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z", "M12 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"] },
    { id: "aviao", nome: "Avião", paths: ["M21 3 10 14", "m21 3-6.5 18-3.5-7-7-3.5L21 3Z"] },
    { id: "bussola", nome: "Bússola", paths: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "m15.5 8.5-2.2 5.3-5.3 2.2 2.2-5.3 5.3-2.2Z"] },
    { id: "gato", nome: "Gato", paths: ["M5 10V5l3.5 2.5h7L19 5v5a7 7 0 0 1-14 0Z", "M9.5 12h.01", "M14.5 12h.01", "M10.5 15c.9.7 2.1.7 3 0"] },
    { id: "cachorro", nome: "Cachorro", paths: ["M6 9c-1.8 0-3 1.5-3 3.5S4.2 15 6 15", "M18 9c1.8 0 3 1.5 3 3.5S19.8 15 18 15", "M6 9a6 6 0 0 1 12 0v5a6 6 0 0 1-12 0V9Z", "M9.5 11.5h.01", "M14.5 11.5h.01", "M11 14.5h2l-1 1.2-1-1.2Z"] },
    { id: "coracao", nome: "Coração duplo", paths: ["M9.5 18.5S3 14.4 3 9.7A3.7 3.7 0 0 1 9.5 7.2 3.7 3.7 0 0 1 16 9.7c0 4.7-6.5 8.8-6.5 8.8Z", "M15.2 6.8A3.5 3.5 0 0 1 21 9.5c0 4.1-5.2 7.7-5.8 8.2"] },
    { id: "onda", nome: "Onda", paths: ["M2 9.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0", "M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"] },
    { id: "montanha", nome: "Montanha", paths: ["m2.5 19 6.5-11 4.2 6.8 2.8-4.3L21.5 19H2.5Z", "M17.5 6.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"] },
    { id: "carta", nome: "Carta", paths: ["M3 6h18v12H3V6Z", "m3 7 9 6 9-6"] }
  ];

  const POR_ID = new Map(LISTA.map(x => [x.id, x]));

  function obter(id) {
    return id ? POR_ID.get(String(id)) || null : null;
  }

  function criarSvg(id, cls) {
    const item = obter(id);
    if (!item) return null;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.75");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("class", cls || "avatar-svg");
    svg.setAttribute("aria-hidden", "true");
    item.paths.forEach(d => {
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    });
    return svg;
  }

  window.LPAvatares = { LISTA, obter, criarSvg };
})();
