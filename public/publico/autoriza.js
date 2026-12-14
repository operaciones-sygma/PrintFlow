// v10.84.204 — la página donde el cliente autoriza su prueba desde el celular: produccion.sygma.mx/autoriza/#t=…
// La estructura C que escogió Marcelo (13-dic, «primero la decisión»): el encabezado (folio, producto y quién la manda; sin precio ni fecha), la prueba (la
// imagen en la página con «Ver en grande»; el PDF aparte, con «Ya revisé el PDF completo»), el aviso del color, las tres decisiones, y lo que pide la que
// escoja: los 8 puntos (para autorizar), qué cambiar (con cambios y «No autorizo»), nombre y puesto (siempre) y la firma con el dedo (para autorizar). Arriba
// del botón, el aviso de privacidad simplificado. Al mandar, la constancia en pantalla; el enlace ya no deja cambiar nada (la base contesta la misma
// decisión). Lo que se decidió: docs/autorizacion-por-enlace.md. Lo que la vigila: tests/romper/publico.mjs.
(function () {
  "use strict";
  var PF = window.PF, P = document.getElementById("pagina"), esc = PF.escapar;
  var PUNTOS = [["textos", "Textos"], ["datos", "Datos: teléfonos, direcciones, precios"], ["medidas", "Medidas"], ["colores", "Colores"], ["logos", "Logos"],
    ["acabados", "Cortes y acabados"], ["frente_vuelta", "Frente y vuelta"], ["cantidad", "Cantidad"]];
  var DECISION = {
    autorizo: { clase: "ok", titulo: "Autorizo", sub: "Está bien, que la impriman así.", boton: "Autorizar la prueba" },
    con_cambios: { clase: "av", titulo: "Autorizo con estos cambios", sub: "Cambios chicos: que los hagan y la impriman.", boton: "Autorizar con estos cambios" },
    // v10.84.205 — el botón dice lo que pasa (era «Mandar: no autorizo»)
    no_autorizo: { clase: "no", titulo: "No autorizo", sub: "Hay que corregirla y mandarme otra versión.", boton: "No autorizar y pedir otra versión" },
  };
  // el aviso de privacidad simplificado (Central, 13-dic: quién es el responsable, qué datos, para qué y dónde está el integral). Su texto lo aprueba Marcelo.
  var AVISO_PRIV = '<div class="aviso priv" role="note"><span><b>Padilla Hnos. Impresora (SYGMA)</b> guarda tu nombre, tu puesto, la imagen de tu firma, la fecha y la hora, ' +
    "tu dirección IP y tu navegador, para que tu decisión quede como evidencia de la autorización de este trabajo. " +
    '<a href="/publico/privacidad.html" target="_blank" rel="noopener">Aviso de privacidad completo</a>.</span></div>';
  var token = PF.tokenDelFragmento("t");
  PF.cabeza = { seccion: "Autorización de prueba", folio: null };   // v10.84.205 — la marca de «no se puede» y de la constancia
  var d = null, eleccion = null, firma = null, enviando = false, esPdf = false, urlPrueba = null, refresco = null;
  var limpio = function (s) { return String(s || "").replace(/\s+/g, " ").trim(); };
  var valor = function (id) { var e = document.getElementById(id); return e ? e.value : ""; };
  var num = function (x) { var n = Number(x); return isFinite(n) ? n.toLocaleString("es-MX", { maximumFractionDigits: 2 }) : ""; };

  if (!token) { noValido(); return; }
  window.addEventListener("hashchange", function () { location.reload(); });   // pegaron otro enlace en la misma pestaña
  abrir();

  function abrir() {
    P.innerHTML = '<section class="estado" aria-busy="true"><p>Abriendo tu prueba…</p><div class="esqueleto"></div><div class="esqueleto alto"></div><div class="esqueleto"></div></section>';
    PF.llamar({ accion: "abrir", t: token }).then(function (r) {
      if (!r.red) return sinSenal("No se pudo abrir tu prueba", abrir);
      d = r.datos || {};
      PF.ponerReloj(d.ahora);
      segunEstado(d);
    });
  }

  function segunEstado(x) {
    if (x && x.orden && x.orden.folio) PF.cabeza.folio = x.orden.folio;
    var quien = x && x.remitente && x.remitente.nombre;
    var pide = quien ? "Si la necesitas, pídesela a " + quien + " contestando el mensaje donde te llegó este enlace."
      : "Si la necesitas, pídela contestando el mensaje donde te llegó este enlace.";
    switch (x && x.estado) {
      case "vigente": return pintar(x);
      case "decidido": return constancia(x, false);
      case "vencido": return PF.mostrarEstado(P, "Este enlace ya venció", (x.vence_en ? "Venció el " + PF.fecha(x.vence_en) + ". " : "") + pide);
      case "anulado":
        return PF.mostrarEstado(P, x.motivo === "nueva_version" ? "Hay una versión más nueva de esta prueba" : "Este enlace ya no vale",
          (x.motivo === "nuevo_enlace" ? "Te mandaron un enlace más nuevo: usa ése. " : x.motivo === "nueva_version" ? "Te van a mandar el enlace de la versión nueva. " : "") + pide);
      case "ya_no_espera": return PF.mostrarEstado(P, "Esta prueba ya no está esperando tu decisión", "La orden " + ((x.orden && x.orden.folio) ? x.orden.folio + " " : "") + "ya siguió su camino. " + pide);
      case "otra_version": return PF.mostrarEstado(P, "La prueba cambió mientras la veías", "Ábrela otra vez para ver la versión que sigue.", { texto: "Abrir otra vez", alTocar: abrir });
      case "demasiados": return PF.mostrarEstado(P, "Espera unos minutos", "Hubo demasiados intentos desde esta conexión. Vuelve a abrir el enlace en unos minutos.");
      case "no_existe": return noValido();
      default: return PF.mostrarEstado(P, "No se pudo abrir tu prueba", "Algo falló de nuestro lado. Intenta otra vez en un momento.", { texto: "Intentar otra vez", alTocar: abrir });
    }
  }
  function noValido() {
    PF.mostrarEstado(P, "Este enlace no es válido", "Revisa que esté completo (a veces se corta al copiarlo), o pide otro contestando el mensaje donde te llegó.");
  }
  function sinSenal(titulo, reintentar) {
    PF.mostrarEstado(P, titulo, "Parece que no hay señal o la conexión está lenta.", { texto: "Intentar otra vez", alTocar: reintentar });
  }

  function tamano(id) { var s = String(id || "").replace(/[_-]+/g, " ").trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }
  function cabeza(x) {
    var o = x.orden || {}, p = x.prueba || {}, r = x.remitente || {};
    var medidas = o.ancho_cm && o.alto_cm ? num(o.ancho_cm) + " × " + num(o.alto_cm) + " cm" : o.tamano ? tamano(o.tamano) : "";
    var tintas = o.tinta_frente ? "Frente: " + o.tinta_frente + (o.tinta_vuelta ? " · Vuelta: " + o.tinta_vuelta : "") : o.tintas ? o.tintas + " tintas" : "";
    var datos = [o.cantidad ? "<b>" + esc(PF.numero(o.cantidad)) + " piezas</b>" : "", esc(medidas), esc(tintas)].filter(Boolean).join(" · ");
    return '<header class="cabeza"><div class="marca"><img src="/sygma-logo.png" alt="SYGMA" height="24"><span>Autorización de prueba</span></div>' +
      "<h1>" + esc(o.producto || "Tu prueba") + "</h1>" +
      "<div>" + (o.folio ? '<span class="folio">' + esc(o.folio) + "</span>" : "") + '<span class="ver">versión ' + esc(p.version) + " de la prueba</span></div>" +
      (datos ? '<p class="datos">' + datos + "</p>" : "") +
      '<div class="quien">' + (r.nombre ? "<p>Te la manda <b>" + esc(r.nombre) + "</b>, " + esc(PF.areaDe(r.rol)) + ".</p>" : "") +
      "<p>¿Dudas? Contesta el mensaje donde te llegó este enlace.</p></div></header>";
  }
  // v10.84.205 — sin repetir la versión (la dice el encabezado) y sin «1:02 a.m..»: la hora ya termina en punto
  function lineaVersion(x) {
    var p = x.prueba || {}, partes = [];
    if (p.enviada_en) partes.push("Enviada el " + esc(PF.fechaHora(p.enviada_en)));
    if (x.vence_en) partes.push("El enlace vale hasta el " + esc(PF.fecha(x.vence_en)));
    return partes.length ? '<p class="version">' + partes.join(" · ") + "</p>" : "";
  }
  // v10.84.205 — la prueba a un toque mientras se palomea o se escribe qué cambiar (arriba, ya no se ve): la imagen en grande, o el PDF
  function botonVer() {
    return esPdf ? '<a class="boton-chico ver-prueba" href="' + esc(urlPrueba || "#") + '" target="_blank" rel="noopener noreferrer">Abrir el PDF</a>'
      : '<button class="boton-chico ver-prueba" type="button">Ver la prueba</button>';
  }
  // v10.84.206 — las tres decisiones son UN grupo de opciones (radio): una parada de Tab y las flechas para moverse (eran tres botones «presionados»)
  function tarjeta(k, i) {
    var t = DECISION[k];
    return '<button class="tarjeta ' + t.clase + '" type="button" role="radio" data-d="' + k + '" aria-checked="false" tabindex="' + (i ? -1 : 0) + '"><span class="ic" aria-hidden="true">' + PF.ICONO[t.clase] + "</span><span><b>" +
      t.titulo + "</b><small>" + t.sub + "</small></span></button>";
  }

  function pintar(x) {
    var p = x.prueba || {};
    esPdf = p.tipo === "application/pdf";
    urlPrueba = p.url || null;
    document.title = (x.orden && x.orden.folio ? x.orden.folio + " · " : "") + "Autorización de prueba · SYGMA";
    var bloquePrueba = esPdf
      ? '<div class="pdf"><p>La prueba viene en PDF' + (p.nombre ? ': <span class="nombre-pdf">' + esc(p.nombre) + "</span>" : "") + ". Ábrela, revísala completa y regresa aquí para decidir.</p>" +
        '<a class="btn prim" id="abrir-pdf" href="' + esc(urlPrueba || "#") + '" target="_blank" rel="noopener noreferrer">Abrir el PDF</a>' +
        '<label class="check" id="check-pdf"><input type="checkbox" id="pdf-revisado"><span>Ya revisé el PDF completo</span></label></div>' + lineaVersion(x)
      : '<div class="prueba" id="prueba"><img id="img-prueba" alt="La prueba, versión ' + esc(p.version) + '"></div>' +
        '<div class="bajo-prueba">' + lineaVersion(x) + '<button class="zoom" type="button" id="zoom">Ver en grande</button></div>';
    P.innerHTML = cabeza(x) +
      '<section class="bloque" aria-labelledby="t-prueba"><h2 id="t-prueba">La prueba</h2>' + bloquePrueba +
      '<div class="aviso color" role="note"><span class="ic-aviso" aria-hidden="true">' + PF.ICONO.color + '</span><span><b>El color en tu pantalla puede variar</b> del impreso. Si el color es importante, pide la prueba en papel.</span></div></section>' +
      '<section class="bloque" aria-labelledby="t-decides"><h2 id="t-decides">¿Qué decides?</h2><div class="tarjetas" role="radiogroup" aria-labelledby="t-decides">' +
      Object.keys(DECISION).map(tarjeta).join("") + "</div></section>" +
      // v10.84.206 — «Ver la prueba» en el renglón de la ayuda: junto al título lo partía en dos renglones a 390
      '<section class="bloque oculto" id="b-revisar" aria-labelledby="t-revisar"><h2 id="t-revisar">Palomea lo que revisaste</h2>' +
      '<div class="ayuda-con-boton"><p class="ayuda" id="ayuda-revisar"></p>' + botonVer() + '</div><ul class="lista">' +
      PUNTOS.map(function (q) { return '<li><label class="check"><input type="checkbox" value="' + q[0] + '"><span>' + q[1] + "</span></label></li>"; }).join("") + "</ul></section>" +
      '<section class="bloque oculto" id="b-cambios"><div class="ver-en-cambios oculto">' + botonVer() + '</div><label class="campo"><span id="t-cambios">¿Qué cambios?</span><textarea id="cambios" maxlength="2000"></textarea></label>' +
      '<span class="cuenta" id="cuenta-cambios" aria-live="polite"></span></section>' +
      '<section class="bloque oculto" id="b-quien" aria-labelledby="t-quien"><h2 id="t-quien">Quién decide</h2>' +
      '<label class="campo"><span>Tu nombre</span><input type="text" id="nombre" autocomplete="name" maxlength="120" placeholder="Nombre y apellido"></label>' +
      '<label class="campo"><span>Tu puesto</span><input type="text" id="puesto" autocomplete="organization-title" maxlength="80" placeholder="Por ejemplo, Compras"></label>' +
      '<div id="b-firma"><p class="eyebrow" id="t-firma">Tu firma</p><div class="firma" id="firma" role="group" aria-labelledby="t-firma"></div></div></section>' +
      '<section class="bloque oculto" id="b-mandar">' + AVISO_PRIV + '<button class="btn" type="button" id="mandar"></button>' +
      '<p class="falta" id="falta" aria-live="polite"></p><div id="error-mandar" aria-live="assertive"></div></section>';
    if (!esPdf) ponerImagen();
    P.querySelectorAll(".tarjeta").forEach(function (t) { t.addEventListener("click", function () { elegir(t.dataset.d); }); });
    // las flechas mueven la opción (como un grupo de radio): sin desplazar la página, para no dejar el foco fuera de la vista
    var grupo = P.querySelector(".tarjetas");
    grupo.addEventListener("keydown", function (e) {
      var ts = [].slice.call(grupo.querySelectorAll(".tarjeta")), i = ts.indexOf(document.activeElement);
      var paso = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
      if (i < 0 || !paso) return;
      e.preventDefault();
      var t = ts[(i + paso + ts.length) % ts.length]; t.focus(); elegir(t.dataset.d, true);
    });
    P.querySelectorAll(".check input").forEach(function (c) {
      c.addEventListener("change", function () { c.closest(".check").classList.toggle("marcado", c.checked); c.closest(".check").classList.remove("falta-aqui"); repintar(); });
    });
    ["nombre", "puesto", "cambios"].forEach(function (id) {
      document.getElementById(id).addEventListener("input", function (e) { e.target.classList.remove("falta-aqui"); repintar(); });
    });
    document.getElementById("mandar").addEventListener("click", alTocarMandar);
    P.querySelectorAll("button.ver-prueba").forEach(function (b) { b.addEventListener("click", function () { if (urlPrueba) PF.visor(urlPrueba, "La prueba, versión " + (p.version || ""), b); }); });
    var z = document.getElementById("zoom");
    if (z) z.addEventListener("click", function () { if (urlPrueba) PF.visor(urlPrueba, "La prueba, versión " + (p.version || ""), z); });
    // las ligas firmadas valen 30 minutos: mientras la página siga abierta se renuevan (sin contar otra apertura)
    clearInterval(refresco);
    refresco = setInterval(renovarLigas, 20 * 60 * 1000);
  }

  function ponerImagen() {
    var caja = document.getElementById("prueba"), img = document.getElementById("img-prueba");
    if (!caja || !img) return;
    img.onerror = function () {
      img.classList.add("oculto");
      if (!caja.querySelector(".falla-img")) {
        var f = document.createElement("div"); f.className = "falla-img";
        f.innerHTML = '<p>No se pudo cargar la imagen.</p><button class="boton-chico" type="button">Cargarla otra vez</button>';
        f.querySelector("button").addEventListener("click", function () { f.remove(); renovarLigas().then(ponerImagen); });
        caja.appendChild(f);
      }
    };
    img.onload = function () { img.classList.remove("oculto"); };
    if (urlPrueba) img.src = urlPrueba; else img.onerror();
  }
  function renovarLigas() {
    return PF.llamar({ accion: "abrir", t: token, recargar: true }).then(function (r) {
      var x = r.red ? r.datos || {} : null;
      if (x && x.estado === "vigente" && x.prueba && x.prueba.url) {
        urlPrueba = x.prueba.url;
        var a = document.getElementById("abrir-pdf"); if (a) a.href = urlPrueba;
        P.querySelectorAll("a.ver-prueba").forEach(function (v) { v.href = urlPrueba; });
      }
    });
  }

  function elegir(k, conTeclado) {
    eleccion = k;
    P.querySelectorAll(".tarjeta").forEach(function (t) { var si = t.dataset.d === k; t.setAttribute("aria-checked", String(si)); t.tabIndex = si ? 0 : -1; });
    var revisar = document.getElementById("b-revisar"), cambios = document.getElementById("b-cambios");
    revisar.classList.toggle("oculto", k === "no_autorizo");
    cambios.classList.toggle("oculto", k === "autorizo");
    cambios.querySelector(".ver-en-cambios").classList.toggle("oculto", k !== "no_autorizo");   // (con la lista a la vista, ahí ya está)
    document.getElementById("t-cambios").textContent = k === "no_autorizo" ? "¿Qué hay que corregir?" : "¿Qué cambios?";
    document.getElementById("cambios").placeholder = k === "no_autorizo" ? "Por ejemplo: el logo va más grande y el teléfono es 477 123 4567" : "Por ejemplo: el teléfono es 477 123 4567";
    document.getElementById("b-quien").classList.remove("oculto");
    document.getElementById("b-firma").classList.toggle("oculto", k === "no_autorizo");
    if (k !== "no_autorizo" && !firma) firma = PF.firmaEn(document.getElementById("firma"), repintar);
    document.getElementById("b-mandar").classList.remove("oculto");
    var b = document.getElementById("mandar");
    b.className = "btn " + DECISION[k].clase; b.textContent = DECISION[k].boton;
    document.getElementById("error-mandar").innerHTML = "";
    repintar();
    var sig = k === "no_autorizo" ? cambios : revisar, r = sig.getBoundingClientRect();
    if (!conTeclado && r.top > window.innerHeight * 0.6) sig.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  function marcados() { return [].slice.call(P.querySelectorAll("#b-revisar .check input")).filter(function (c) { return c.checked; }).map(function (c) { return c.value; }); }
  // lo que falta, en orden de la página, con a dónde llevar al tocar el botón
  function queFalta() {
    if (!eleccion) return [];
    var f = [], n = marcados().length;
    if (esPdf && eleccion !== "no_autorizo" && !document.getElementById("pdf-revisado").checked) f.push(["revisar el PDF", document.getElementById("check-pdf")]);
    if (eleccion === "autorizo" && n < 8) {
      var sin = [].slice.call(P.querySelectorAll("#b-revisar .check input")).filter(function (c) { return !c.checked; })[0];
      f.push(["palomear " + (8 - n) + (8 - n === 1 ? " punto" : " puntos"), sin ? sin.closest(".check") : null]);
    }
    if (eleccion !== "autorizo" && valor("cambios").trim().length < 3) f.push([eleccion === "no_autorizo" ? "qué hay que corregir" : "qué cambios", document.getElementById("cambios")]);
    if (limpio(valor("nombre")).length < 3) f.push(["tu nombre", document.getElementById("nombre")]);
    if (limpio(valor("puesto")).length < 2) f.push(["tu puesto", document.getElementById("puesto")]);
    if (eleccion !== "no_autorizo" && (!firma || firma.vacia())) f.push(["tu firma", document.getElementById("firma")]);
    return f;
  }
  function enLista(xs) { return xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1]; }
  function repintar() {
    var f = queFalta(), b = document.getElementById("mandar");
    if (!b) return;
    b.setAttribute("aria-disabled", f.length ? "true" : "false");
    // v10.84.205 — la lista dice cuántos faltan (al tocar el botón con faltantes, la página baja aquí y la razón estaba abajo, junto al botón)
    var ay = document.getElementById("ayuda-revisar"), n = marcados().length;
    if (ay && eleccion) ay.textContent = eleccion === "autorizo" ? (n < 8 ? "Para autorizar, palomea los 8. Faltan " + (8 - n) + "." : "Ya están los 8.") : "Palomea lo que sí está bien.";
    document.getElementById("falta").textContent = f.length ? "Falta " + enLista(f.map(function (x) { return x[0]; })) + "." : "";
    var c = valor("cambios").length, cuenta = document.getElementById("cuenta-cambios");
    if (cuenta) cuenta.textContent = c > 1800 ? c + " de 2000 letras" : "";
  }
  function alTocarMandar() {
    var f = queFalta();
    if (!f.length) return enviar();
    // con algo pendiente, el botón lleva a lo primero que falta (no se queda gris sin decir nada)
    var el = f[0][1];
    if (el) {
      el.classList.add("falta-aqui");
      el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      var foco = el.matches("input,textarea") ? el : el.querySelector("input,canvas");
      if (foco && foco.focus) setTimeout(function () { foco.focus({ preventScroll: true }); }, 250);
    }
  }
  function errorMandar(texto) {
    document.getElementById("error-mandar").innerHTML = '<div class="error">' + esc(texto) + "</div>";
  }
  function enviar() {
    if (enviando) return;   // el doble toque manda una sola decisión (y la base, si llegaran dos, contesta la misma)
    enviando = true;
    var b = document.getElementById("mandar"), texto = b.textContent;
    b.disabled = true; b.textContent = "Mandando…";
    document.getElementById("error-mandar").innerHTML = "";
    var cuerpo = {
      accion: "decidir", t: token, decision: eleccion,
      revisado: eleccion === "no_autorizo" ? [] : marcados(),
      pdf_revisado: esPdf && eleccion !== "no_autorizo" ? document.getElementById("pdf-revisado").checked : false,
      cambios: eleccion === "autorizo" ? null : valor("cambios").trim(),
      nombre: limpio(valor("nombre")), puesto: limpio(valor("puesto")),
      prueba_huella: d && d.prueba ? d.prueba.huella : null,
      firma: eleccion === "no_autorizo" ? null : firma.png(),
    };
    var otraVez = function (msg) { enviando = false; b.disabled = false; b.textContent = texto; errorMandar(msg); };
    PF.llamar(cuerpo, 30000).then(function (r) {
      if (!r.red) return otraVez("No se pudo confirmar que llegó: parece que no hay señal. Lo que escribiste sigue aquí; toca el botón otra vez. Si ya había llegado, verás tu constancia.");
      var x = r.datos || {};
      if (x.estado === "decidido") { enviando = false; clearInterval(refresco); return constancia(x, true); }
      if (x.estado === "invalido") return otraVez(x.mensaje || "Revisa lo que escribiste.");
      if (!x.estado || x.estado === "error") return otraVez("Algo falló de nuestro lado y no se guardó. Intenta otra vez en un momento.");
      enviando = false; clearInterval(refresco);
      segunEstado(x);   // venció, otro enlace, otra versión, la orden ya no espera, demasiados intentos
    });
  }

  function fila(t, v) { return "<div><dt>" + esc(t) + "</dt><dd>" + esc(v) + "</dd></div>"; }
  function constancia(x, recien) {
    clearInterval(refresco);
    var dd = x.decision || {}, o = x.orden || {}, p = x.prueba || {};
    var s = {
      autorizo: ["ok", "Autorizaste la prueba", "SYGMA ya puede imprimirla."],
      con_cambios: ["av", "Autorizaste con cambios", "Pre-prensa hará los cambios que pediste antes de imprimir."],
      no_autorizo: ["no", "No autorizaste la prueba", "Pre-prensa revisará lo que pediste y te mandará otra versión."],
    }[dd.decision] || ["ok", "Tu decisión quedó registrada", ""];
    var rev = dd.decision === "no_autorizo" ? "" : (dd.revisado || []).length === 8 ? "Los 8 puntos" : (dd.revisado || []).length + " de 8 puntos";
    document.title = (o.folio ? o.folio + " · " : "") + "Constancia · SYGMA";
    // v10.84.205 — con la marca y el folio arriba (se invita a guardarla como captura) y el sello teñido con su ícono: un bloque rojo pleno le hablaba en
    //   color de error a quien sólo pidió cambios
    P.innerHTML = '<section class="constancia" aria-live="polite">' + PF.marca("Constancia de tu decisión", o.folio) + '<div class="sello ' + s[0] + '"><span class="ic" aria-hidden="true">' +
      PF.ICONO[s[0]] + '</span><div><h2 tabindex="-1">' + esc(s[1]) + "</h2><p>" + esc(s[2]) + "</p></div></div><dl>" +
      fila("Orden", (o.folio ? o.folio + " · " : "") + "versión " + (dd.version || p.version || "")) +
      (o.producto ? fila("Producto", o.producto) : "") +
      fila("Quién", (dd.nombre || "") + (dd.puesto ? ", " + dd.puesto : "")) +
      fila("Cuándo", PF.fechaHora(dd.decidida_en)) +
      (rev ? fila("Revisó", rev) : "") +
      (dd.cambios ? fila(dd.decision === "no_autorizo" ? "Qué corregir" : "Cambios", dd.cambios) : "") + "</dl>" +
      (dd.firma_url ? '<div class="firma-vista"><p class="eyebrow">Firma</p><img src="' + esc(dd.firma_url) + '" alt="La firma de ' + esc(dd.nombre || "") + '"></div>' : "") +
      (p.url && p.tipo !== "application/pdf" ? '<div class="prueba-vista"><p class="eyebrow">La prueba que viste</p><img src="' + esc(p.url) + '" alt="La prueba, versión ' + esc(p.version) + '"></div>' : "") +
      (p.url && p.tipo === "application/pdf" ? '<div class="prueba-vista"><p class="eyebrow">La prueba que viste</p><a class="boton-chico" href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;text-decoration:none">Ver el PDF</a></div>' : "") +
      '<p class="nota">' + (recien ? "Quedó registrada. " : "Ya habías decidido esta prueba. ") +
      "Este enlace ya no deja cambiar la decisión; si necesitas algo, contesta el mensaje donde te llegó. Puedes guardar una captura de esta pantalla.</p></section>";
    var h = P.querySelector("h2"); if (h) h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
})();
