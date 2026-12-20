(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const todos = (sel) => document.querySelectorAll(sel);
  const CHAVE = "noel-pedido";
  const ESTADOS = ["form", "pagamento", "gerando", "pronto", "falhou"];
  const sessao = sessionStorage.getItem("noel-sessao") ||
    Math.random().toString(36).slice(2, 10);
  sessionStorage.setItem("noel-sessao", sessao);
  const origem = new URLSearchParams(location.search).get("origem") || document.referrer || null;

  let pedido = null, videoBlob = null, consulta = null, barra = null;

  // ---------------------------------------------------------------- eventos
  function registrar(evento, extra) {
    const corpo = JSON.stringify({ evento, sessao, origem, codigo: pedido?.codigo, ...extra });
    try {
      if (!(navigator.sendBeacon && navigator.sendBeacon("/api/eventos", corpo)))
        fetch("/api/eventos", { method: "POST", body: corpo, keepalive: true });
    } catch (_) {}
  }
  registrar("visita");

  // ------------------------------------------------------------ configuração
  fetch("/api/config").then((r) => r.json()).then((c) => {
    const preco = "R$ " + Number(c.preco).toFixed(2).replace(".", ",");
    todos("[data-preco]").forEach((el) => (el.textContent = preco));
    todos("[data-marca]").forEach((el) => {
      el.textContent = (el.classList.contains("marca") ? "🎅 " : "") + c.marca;
    });
    if (c.simulado) $("teste").classList.add("on");
  }).catch(() => {});

  // ---------------------------------------------------- mini caça aos presentes
  let achados = 0;
  todos(".presente").forEach((g) => g.addEventListener("click", () => {
    if (g.classList.contains("ok")) return;
    g.classList.add("ok");
    achados++;
    $("contagem").textContent = achados + " de 3";
    todos(".placar i")[achados - 1].classList.add("ok");
    if (navigator.vibrate) navigator.vibrate(30);
    if (achados === 3) {
      $("achou").classList.add("on");
      document.querySelector(".hero .cta").classList.add("pulsa");
      registrar("jogo_completo");
    }
  }));

  // barra fixa some quando o pedido está na tela
  new IntersectionObserver((e) => $("fixa").classList.toggle("some", e[0].isIntersecting))
    .observe($("pedido"));

  // ----------------------------------------------------------------- estados
  function mostrar(estado) {
    ESTADOS.forEach((id) => $(id).classList.toggle("oculto", id !== estado));
    $("fixa-cta").textContent = estado === "form" ? $("fixa-cta").dataset.original
      : estado === "pronto" ? "Ver meu vídeo ›" : "Continuar meu pedido ›";
  }
  $("fixa-cta").dataset.original = $("fixa-cta").textContent;

  function preencher(p) {
    todos("[data-nome]").forEach((el) => (el.textContent = p.nome));
    todos("[data-de]").forEach((el) => (el.textContent = p.de || ""));
    todos("[data-de-linha]").forEach((el) => el.classList.toggle("oculto", !p.de));
    todos("[data-codigo]").forEach((el) => (el.textContent = p.codigo));
  }

  function aplicar(p) {
    pedido = p;
    preencher(p);
    if (p.status === "aguardando_pagamento") {
      $("pix").value = p.pix.copiaECola;
      if (p.pix.qrBase64) {
        $("qr").src = "data:image/png;base64," + p.pix.qrBase64;
        $("ver-qr").classList.remove("oculto");
      }
      mostrar("pagamento");
    } else if (["pago", "gerando"].includes(p.status)) {
      mostrar("gerando");
      animarBarra();
    } else if (p.status === "pronto") {
      pararBarra();
      mostrarVideo(p);
    } else if (p.status === "erro") {
      mostrar("gerando");   // o servidor tenta gerar de novo sozinho
    } else {
      const falhou = p.status === "falhou";
      $("falhou-msg").textContent = falhou
        ? "Não conseguimos gerar o vídeo. Seu pagamento está registrado. Guarde o código " + p.codigo + " e fale com a gente."
        : p.status === "cancelado" ? "O Pix expirou ou foi cancelado. Faça um novo pedido."
        : "Este pedido foi estornado.";
      $("tentar").textContent = "Fazer novo pedido";
      $("tentar").classList.toggle("oculto", falhou);   // já pagou: não oferecer pagar de novo
      $("tentar").onclick = novoPedido;
      mostrar("falhou");
    }
  }

  // ------------------------------------------------------------- acompanhar
  const FINAIS = ["pronto", "cancelado", "estornado", "falhou"];
  let falhas = 0;

  async function acompanhar() {
    clearTimeout(consulta);
    if (!pedido || FINAIS.includes(pedido.status)) return;
    try {
      // pago: pede o vídeo (essa chamada demora o tempo do render)
      const gerar = ["pago", "gerando", "erro"].includes(pedido.status) ? "?gerar=1" : "";
      const r = await fetch("/api/pedidos/" + pedido.codigo + gerar, { cache: "no-store" });
      if (r.status === 404) return novoPedido();
      const p = await r.json();
      if (!r.ok) throw new Error(p.erro);
      falhas = 0;
      aplicar(p);
    } catch (_) {
      if (++falhas >= 8 && pedido.status !== "aguardando_pagamento") {
        $("falhou-msg").textContent =
          "O vídeo está demorando mais que o normal. Seu pagamento está seguro: toque em tentar de novo.";
        $("tentar").textContent = "Tentar de novo";
        $("tentar").classList.remove("oculto");
        $("tentar").onclick = () => { falhas = 0; mostrar("gerando"); acompanhar(); };
        return mostrar("falhou");
      }
    }
    if (!FINAIS.includes(pedido.status))
      consulta = setTimeout(acompanhar, pedido.status === "aguardando_pagamento" ? 3000 : 1500);
  }
  // voltou do app do banco: confere na hora
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && pedido) acompanhar();
  });

  function animarBarra() {
    if (barra) return;
    let pct = 5;
    barra = setInterval(() => {
      pct = Math.min(95, pct + (95 - pct) * 0.12);
      $("progresso").style.width = pct + "%";
    }, 1000);
  }
  function pararBarra() {
    clearInterval(barra); barra = null;
    $("progresso").style.width = "100%";
  }

  // ------------------------------------------------------------------ vídeo
  function linkDoPedido() {
    return location.origin + location.pathname + "?pedido=" + pedido.codigo;
  }

  function mostrarVideo(p) {
    if ($("video").dataset.codigo !== p.codigo) {
      $("video").src = p.video.assistir;
      $("video").dataset.codigo = p.codigo;
      $("baixar").href = p.video.baixar;
      $("baixar").setAttribute("download", p.video.nomeArquivo);
      videoBlob = null;
      // baixa o arquivo já: no iPhone o "Compartilhar" precisa estar pronto no toque
      fetch(p.video.assistir).then((r) => r.blob())
        .then((b) => (videoBlob = new File([b], p.video.nomeArquivo, { type: "video/mp4" })))
        .catch(() => {});
      history.replaceState(null, "", "?pedido=" + p.codigo);
    }
    mostrar("pronto");
    $("pedido").scrollIntoView({ behavior: "smooth" });
  }

  $("video").addEventListener("play", () => registrar("video_assistido"), { once: true });
  $("baixar").addEventListener("click", () => registrar("video_baixado"));

  $("compartilhar").addEventListener("click", async () => {
    const texto = `O Papai Noel mandou um vídeo para ${pedido.nome}! 🎅🎁`;
    try {
      if (videoBlob && navigator.canShare && navigator.canShare({ files: [videoBlob] })) {
        await navigator.share({ files: [videoBlob], title: "Vídeo do Papai Noel", text: texto });
      } else if (navigator.share) {
        await navigator.share({ title: "Vídeo do Papai Noel", text: texto, url: linkDoPedido() });
      } else {
        await copiar(linkDoPedido());
        $("compartilhar").textContent = "Link copiado!";
        setTimeout(() => ($("compartilhar").textContent = "Compartilhar"), 3000);
      }
      registrar("video_compartilhado");
    } catch (e) {
      if (e && e.name === "AbortError") return;   // a pessoa desistiu
    }
  });

  $("copiar-link").addEventListener("click", async () => {
    await copiar(linkDoPedido());
    $("copiar-link").textContent = "Link copiado!";
    registrar("link_copiado");
    setTimeout(() => ($("copiar-link").textContent = "Copiar link do vídeo"), 3000);
  });

  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); }
    catch (_) {
      const t = document.createElement("textarea");
      t.value = txt; document.body.appendChild(t); t.select();
      document.execCommand("copy"); t.remove();
    }
  }

  $("copiar").addEventListener("click", async () => {
    await copiar($("pix").value);
    $("copiar").textContent = "Copiado! Agora cole no app do banco";
    registrar("pix_copiado");
    setTimeout(() => ($("copiar").textContent = "Copiar código Pix"), 4000);
  });

  // ----------------------------------------------------------------- pedido
  const NOME = /^\p{L}+(?:[ '\-]\p{L}+)*$/u;
  const limpa = (s) => s.replace(/\s+/g, " ").trim();
  const nomeOk = (s) => s.length >= 1 && s.length <= 30 && NOME.test(s);
  const emailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

  let iniciou = false;
  $("form").addEventListener("input", () => {
    if (!iniciou) { iniciou = true; registrar("formulario_iniciado"); }
  });

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const dados = { nome: limpa($("nome").value), de: limpa($("de").value),
      email: limpa($("email").value).toLowerCase() };
    const ok = { nome: nomeOk(dados.nome), de: !dados.de || nomeOk(dados.de), email: emailOk(dados.email) };
    for (const k of ["nome", "de", "email"]) $("erro-" + k).classList.toggle("on", !ok[k]);
    const primeiroErro = ["nome", "de", "email"].find((k) => !ok[k]);
    if (primeiroErro) return $(primeiroErro).focus();

    $("enviar").disabled = true;
    $("enviar").textContent = "Gerando Pix…";
    $("erro-geral").classList.remove("on");
    try {
      const r = await fetch("/api/pedidos", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...dados, sessao, origem }) });
      const p = await r.json();
      if (!r.ok) {
        if (p.campos) for (const k in p.campos) $("erro-" + k)?.classList.add("on");
        throw new Error(p.erro === "dados" ? "Confira os campos acima." : p.erro);
      }
      try { localStorage.setItem(CHAVE, p.codigo); } catch (_) {}
      aplicar(p);
      $("pedido").scrollIntoView({ behavior: "smooth" });
      consulta = setTimeout(acompanhar, 3000);
    } catch (err) {
      $("erro-geral").textContent = err.message || "Não deu certo. Tente de novo.";
      $("erro-geral").classList.add("on");
    } finally {
      $("enviar").disabled = false;
      $("enviar").innerHTML = 'Gerar Pix de <span data-preco>' +
        document.querySelector("[data-preco]").textContent + "</span>";
    }
  });

  function novoPedido() {
    clearTimeout(consulta); pararBarra();
    try { localStorage.removeItem(CHAVE); } catch (_) {}
    pedido = null;
    history.replaceState(null, "", location.pathname);
    $("form").reset();
    mostrar("form");
    $("nome").focus();
  }
  todos("[data-novo]").forEach((b) => b.addEventListener("click", novoPedido));

  // ------------------------------------------ retomar pedido (link ou volta do banco)
  const codigoSalvo = new URLSearchParams(location.search).get("pedido") ||
    (() => { try { return localStorage.getItem(CHAVE); } catch (_) { return null; } })();
  if (codigoSalvo && /^NOEL[A-Z0-9]{6,12}$/.test(codigoSalvo)) {
    pedido = { codigo: codigoSalvo, status: "?" };
    acompanhar().then(() => {
      if (pedido && pedido.status !== "?") $("pedido").scrollIntoView();
    });
  }
})();
