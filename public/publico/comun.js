// v10.84.204 — lo que comparten las páginas públicas de PrintFlow (/autoriza/ y /foto/). Sin librerías ni nada de la app: el navegador del celular.
// La dirección de la función pública la pone publico/config.js (lo escribe vite.config.js al compilar). El token va en el FRAGMENTO de la dirección
// (#t=… o #c=…): el navegador no lo manda al servidor, así que no queda en los registros ni en el Referer.
(function () {
  "use strict";
  var PF = (window.PF = window.PF || {});

  PF.tokenDelFragmento = function (clave) {
    var m = new RegExp("(?:^#|&)" + clave + "=([A-Za-z0-9_-]{32})(?:&|$)").exec(location.hash || "");
    return m ? m[1] : null;
  };

  // llamar a la función pública. Contesta {red:false} si no hubo respuesta (sin señal, o tardó más del tope): eso NO es «no existe».
  PF.llamar = function (cuerpo, tope) {
    var url = window.PF_FUNCION || "";
    if (!url) return Promise.resolve({ red: false, sinConfig: true, datos: null });
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var reloj = setTimeout(function () { if (ctrl) ctrl.abort(); }, tope || 20000);
    var esForm = typeof FormData !== "undefined" && cuerpo instanceof FormData;
    return fetch(url, {
      method: "POST", body: esForm ? cuerpo : JSON.stringify(cuerpo), headers: esForm ? undefined : { "Content-Type": "application/json" },
      signal: ctrl ? ctrl.signal : undefined, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) { return { red: true, status: r.status, datos: d || { estado: "error" } }; });
    }, function (e) {
      return { red: false, abortado: !!(e && e.name === "AbortError"), datos: null };
    }).finally(function () { clearTimeout(reloj); });
  };

  PF.escapar = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  };

  // la hora del servidor contra la del celular (un celular con la hora mal no debe decir «venció» de más ni de menos)
  PF.desfase = 0;
  PF.ponerReloj = function (iso) { var s = Date.parse(iso || ""); if (!isNaN(s)) PF.desfase = s - Date.now(); };
  PF.ahora = function () { return Date.now() + PF.desfase; };

  // fechas en palabras, en hora de México
  var ZONA = "America/Mexico_City";
  var formato = function (iso, op) {
    var d = new Date(iso || "");
    if (isNaN(d.getTime())) return "";
    try { return new Intl.DateTimeFormat("es-MX", Object.assign({ timeZone: ZONA }, op)).format(d); } catch (e) { return d.toLocaleString("es-MX"); }
  };
  PF.fecha = function (iso) { return formato(iso, { weekday: "long", day: "numeric", month: "long" }); };
  PF.fechaHora = function (iso) { return formato(iso, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }); };
  PF.numero = function (n) { var x = Number(n); return isFinite(x) ? x.toLocaleString("es-MX") : ""; };

  // quién la manda: «Te la manda Noemí, Pre-prensa de SYGMA»
  PF.areaDe = function (rol) { return { preprensa: "Pre-prensa de SYGMA", vendedor: "Ventas de SYGMA", admin: "Dirección de SYGMA" }[rol] || "de SYGMA"; };

  // v10.84.205 — los íconos, dibujados con un solo trazo en el color del texto (eran letras: ✓ ✎ ✕ ◐, y el lápiz salía como emoji en unos celulares)
  var SVG = function (d) { return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>"; };
  PF.ICONO = {
    ok: SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    av: SVG('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    no: SVG('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
    color: SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>'),
  };
  // v10.84.205 — la marca de SYGMA y de qué es la página, arriba de TODO lo que se ve: también en la constancia (se invita a guardarla como captura) y en
  //   «no se puede». Sin ella, una captura o un aviso no dicen quién los emitió. Cada página dice su sección en PF.cabeza (y el folio, cuando lo sabe).
  PF.cabeza = { seccion: "", folio: null };
  PF.marca = function (seccion, folio) {
    return '<div class="marca"><img src="/sygma-logo.png" alt="SYGMA" height="24"><span>' + PF.escapar(seccion || "") + (folio ? " · <b>" + PF.escapar(folio) + "</b>" : "") + "</span></div>";
  };

  // la tarjeta de «no se puede» (enlace roto, vencido, sin señal…): el título se lleva el foco para que el lector de pantalla lo diga
  PF.mostrarEstado = function (cont, titulo, texto, boton) {
    cont.innerHTML = '<section class="estado" aria-live="polite">' + PF.marca(PF.cabeza.seccion, PF.cabeza.folio) + '<h2 tabindex="-1">' + PF.escapar(titulo) + "</h2>" +
      (texto ? "<p>" + PF.escapar(texto) + "</p>" : "") + (boton ? '<button class="btn prim" type="button" id="estado-boton">' + PF.escapar(boton.texto) + "</button>" : "") + "</section>";
    if (boton) document.getElementById("estado-boton").addEventListener("click", boton.alTocar);
    var h = cont.querySelector("h2"); if (h) h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };

  // achicar una foto a «lado» px en JPEG, en el celular. La cámara la entrega de lado: se respeta su orientación. Una HEIC sólo si el navegador la abre (Safari sí).
  function conImg(archivo) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(archivo), img = new Image();
      img.onload = function () { URL.revokeObjectURL(u); res(img); };
      img.onerror = function () { URL.revokeObjectURL(u); rej(new Error("no-abre")); };
      img.src = u;
    });
  }
  PF.achicar = function (archivo, lado, calidad) {
    lado = lado || 2000; calidad = calidad || 0.85;
    var abrir = typeof createImageBitmap === "function"
      ? createImageBitmap(archivo, { imageOrientation: "from-image" }).catch(function () { return conImg(archivo); })
      : conImg(archivo);
    return abrir.then(function (im) {
      var w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height;
      if (!w0 || !h0) throw new Error("no-abre");
      var k = Math.min(1, lado / Math.max(w0, h0));
      var w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
      var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); cx.drawImage(im, 0, 0, w, h);
      if (im.close) im.close();
      return new Promise(function (res, rej) { cv.toBlob(function (b) { if (b) res(b); else rej(new Error("no-se-pudo")); }, "image/jpeg", calidad); });
    });
  };

  // la firma con el dedo (o el ratón). Los trazos se guardan para volver a dibujarlos si la pantalla gira. «Vacía» = menos de 30 px de trazo (un toque sin querer no firma).
  PF.firmaEn = function (cont, alCambiar) {
    cont.innerHTML = '<canvas aria-label="Tu firma: dibújala con el dedo"></canvas><div class="linea"></div><span class="pista">Firma con el dedo</span>' +
      '<button class="borrar" type="button">Borrar</button>';
    var cv = cont.querySelector("canvas"), cx = cv.getContext("2d"), pista = cont.querySelector(".pista");
    var trazos = [], actual = null, ancho = 0;
    var largo = function () {
      var t = 0;
      trazos.forEach(function (s) { for (var i = 1; i < s.length; i++) t += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y); });
      return t;
    };
    var pintar = function () {
      var r = cv.getBoundingClientRect(), k = window.devicePixelRatio || 1;
      if (r.width < 1) return;
      if (ancho && Math.abs(r.width - ancho) > 1) { var f = r.width / ancho; trazos.forEach(function (s) { s.forEach(function (p) { p.x *= f; }); }); }
      ancho = r.width;
      cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
      cx.setTransform(k, 0, 0, k, 0, 0);
      cx.lineWidth = 2.6; cx.lineCap = "round"; cx.lineJoin = "round"; cx.strokeStyle = "#1a1a1f";
      trazos.forEach(function (s) { cx.beginPath(); s.forEach(function (p, i) { if (i) cx.lineTo(p.x, p.y); else cx.moveTo(p.x, p.y); }); if (s.length === 1) cx.lineTo(s[0].x + 0.1, s[0].y); cx.stroke(); });
      pista.classList.toggle("oculto", trazos.length > 0);
    };
    var punto = function (e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener("pointerdown", function (e) {
      e.preventDefault(); actual = [punto(e)]; trazos.push(actual);
      try { cv.setPointerCapture(e.pointerId); } catch (er) { /* sin captura */ }
      pista.classList.add("oculto");
    });
    cv.addEventListener("pointermove", function (e) {
      if (!actual) return;
      var p = punto(e), u = actual[actual.length - 1];
      cx.beginPath(); cx.moveTo(u.x, u.y); cx.lineTo(p.x, p.y); cx.stroke(); actual.push(p);
    });
    var soltar = function () { if (actual) { actual = null; if (alCambiar) alCambiar(); } };
    cv.addEventListener("pointerup", soltar); cv.addEventListener("pointercancel", soltar); cv.addEventListener("lostpointercapture", soltar);
    cont.querySelector(".borrar").addEventListener("click", function () { trazos = []; actual = null; pintar(); if (alCambiar) alCambiar(); });
    window.addEventListener("resize", pintar);
    requestAnimationFrame(pintar);
    return {
      vacia: function () { return largo() < 30; },
      // el PNG del trazo, hasta 900 px de ancho (pesa poco: 20 a 80 KB)
      png: function () {
        var r = cv.getBoundingClientRect(), k = Math.min(900 / Math.max(1, r.width), window.devicePixelRatio || 1, 3);
        var o = document.createElement("canvas"); o.width = Math.round(r.width * k); o.height = Math.round(r.height * k);
        var c = o.getContext("2d"); c.setTransform(k, 0, 0, k, 0, 0); c.lineWidth = 2.6; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = "#1a1a1f";
        trazos.forEach(function (s) { c.beginPath(); s.forEach(function (p, i) { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); if (s.length === 1) c.lineTo(s[0].x + 0.1, s[0].y); c.stroke(); });
        return o.toDataURL("image/png");
      },
    };
  };

  // «Ver en grande»: la imagen a pantalla completa, con «Acercar» y el zoom de dos dedos del navegador. Esc o «Cerrar» regresan el foco a quien la abrió.
  PF.visor = function (src, titulo, quien) {
    var v = document.createElement("div");
    v.className = "visor"; v.setAttribute("role", "dialog"); v.setAttribute("aria-modal", "true"); v.setAttribute("aria-label", titulo);
    v.innerHTML = '<div class="barra"><span>' + PF.escapar(titulo) + '</span><div class="botones"><button type="button" data-z="1">Acercar</button>' +
      '<button type="button" data-c="1">Cerrar</button></div></div><div class="lienzo"><img alt="' + PF.escapar(titulo) + '"></div>';
    var img = v.querySelector("img"), lienzo = v.querySelector(".lienzo"), zoom = 1;
    var ajustar = function () { img.style.width = (zoom * 100) + "%"; v.querySelector("[data-z]").textContent = zoom >= 3 ? "Ajustar" : "Acercar"; };
    // v10.84.206 — una prueba horizontal en un celular vertical abre llenando lo alto y se recorre de lado: al ancho, «en grande» medía lo mismo que en la página
    img.onload = function () {
      var alto = lienzo.clientWidth * img.naturalHeight / Math.max(1, img.naturalWidth), k = alto > 0 ? lienzo.clientHeight / alto : 1;
      if (k > 1.15) { zoom = Math.min(3, k); ajustar(); lienzo.scrollLeft = (lienzo.scrollWidth - lienzo.clientWidth) / 2; }
    };
    img.src = src; ajustar();
    var cerrar = function () { document.removeEventListener("keydown", tecla); v.remove(); document.body.style.overflow = ""; if (quien) quien.focus({ preventScroll: true }); };
    var tecla = function (e) { if (e.key === "Escape") cerrar(); };
    v.querySelector("[data-c]").addEventListener("click", cerrar);
    v.querySelector("[data-z]").addEventListener("click", function () { zoom = zoom >= 3 ? 1 : Math.min(3, zoom + 1); ajustar(); });
    document.addEventListener("keydown", tecla);
    document.body.style.overflow = "hidden";
    document.body.appendChild(v);
    v.querySelector("[data-c]").focus();
  };
})();
