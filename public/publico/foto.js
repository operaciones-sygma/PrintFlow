// v10.84.204 — la página del celular de Pre-prensa: produccion.sygma.mx/foto/#c=… (el QR de la ventana de evidencia en la computadora).
// La decisión 7 de Marcelo: el código vale 10 minutos, una orden y hasta 5 fotos; se acaba al cerrar la ventana o al registrar. Cada foto se achica aquí a
// 2000 px en JPEG (así la HEIC del iPhone llega como JPG y pesa poco) y se sube una por una; llegan solas a la ventana de la computadora, que pregunta cada
// 3 s. Sin entrar a PrintFlow: quien tiene el código, sube a ESA orden y nada más. Lo que la vigila: tests/romper/publico.mjs.
(function () {
  "use strict";
  var PF = window.PF, P = document.getElementById("pagina"), esc = PF.escapar;
  var codigo = PF.tokenDelFragmento("c");
  PF.cabeza = { seccion: "Fotos de la evidencia", folio: null };   // v10.84.205 — la marca de «no se puede»
  var max = 5, registradas = 0, venceEn = null, reloj = null, cerrado = false, cola = [], subiendo = false, enCola = 0;

  if (!codigo) { noValido(); return; }
  window.addEventListener("hashchange", function () { location.reload(); });
  abrir();

  function noValido() { PF.mostrarEstado(P, "Este código no es válido", "Escanea otra vez el código que aparece en la computadora."); }
  function segunEstado(x) {
    if (x && x.orden && x.orden.folio) PF.cabeza.folio = x.orden.folio;
    switch (x && x.estado) {
      case "vigente": return pintar(x);
      case "cerrado": return PF.mostrarEstado(P, "La ventana de la computadora ya se cerró", "Si falta alguna foto, abre otra vez «Con el celular» en la computadora y escanea el código nuevo.");
      case "vencido": return PF.mostrarEstado(P, "Este código ya venció", "Vale 10 minutos. Pide otro en la computadora («Con el celular») y escanéalo.");
      case "lleno": return PF.mostrarEstado(P, "Ya van las " + (x.max || 5) + " fotos", "Si falta alguna, pide otro código en la computadora.");
      case "demasiados": return PF.mostrarEstado(P, "Espera unos minutos", "Hubo demasiados intentos desde esta conexión.");
      case "no_existe": return noValido();
      default: return PF.mostrarEstado(P, "No se pudo abrir", "Algo falló de nuestro lado. Intenta otra vez en un momento.", { texto: "Intentar otra vez", alTocar: abrir });
    }
  }
  function abrir() {
    P.innerHTML = '<section class="estado" aria-busy="true"><p>Abriendo…</p><div class="esqueleto"></div><div class="esqueleto"></div></section>';
    PF.llamar({ accion: "codigo", c: codigo }).then(function (r) {
      if (!r.red) return PF.mostrarEstado(P, "No se pudo abrir", "Parece que no hay señal o la conexión está lenta.", { texto: "Intentar otra vez", alTocar: abrir });
      var x = r.datos || {};
      PF.ponerReloj(x.ahora);
      segunEstado(x);
    });
  }

  function pintar(x) {
    max = x.max || 5; registradas = x.fotos || 0; venceEn = Date.parse(x.vence_en || "");
    var o = x.orden || {};
    document.title = (o.folio ? o.folio + " · " : "") + "Fotos de la evidencia · SYGMA";
    P.innerHTML = '<header class="cabeza"><div class="marca"><img src="/sygma-logo.png" alt="SYGMA" height="24"><span>Fotos de la evidencia</span></div>' +
      "<h1>" + esc(o.producto || "Fotos para la orden") + "</h1><div>" + (o.folio ? '<span class="folio">' + esc(o.folio) + "</span>" : "") + "</div></header>" +
      '<section class="bloque" aria-labelledby="t-fotos"><h2 id="t-fotos">Toma las fotos</h2>' +
      '<p class="ayuda">La prueba firmada, o lo que sirva de evidencia. Llegan solas a la ventana de la computadora.</p>' +
      '<div class="fotos-botones"><label class="btn prim" for="camara" id="l-camara">Tomar foto</label>' +
      '<input class="sr" id="camara" type="file" accept="image/*" capture="environment">' +
      '<label class="btn sec" for="galeria" id="l-galeria">Elegir de la galería</label><input class="sr" id="galeria" type="file" accept="image/*" multiple></div>' +
      '<p class="contador"><span><b id="cuantas"></b></span><span id="queda"></span></p>' +
      '<ul class="fotos" id="lista" aria-label="Las fotos"></ul><div id="aviso-fotos" aria-live="polite"></div></section>';
    document.getElementById("camara").addEventListener("change", alEscoger);
    document.getElementById("galeria").addEventListener("change", alEscoger);
    contar();
    clearInterval(reloj);
    reloj = setInterval(tictac, 1000);
    tictac();
  }
  function contar() {
    var c = document.getElementById("cuantas");
    if (c) c.textContent = registradas + " de " + max + " fotos";
  }
  function tictac() {
    var q = document.getElementById("queda");
    if (!q || isNaN(venceEn)) return;
    var s = Math.max(0, Math.round((venceEn - PF.ahora()) / 1000));
    q.textContent = s > 0 ? "El código vence en " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") : "El código venció";
    if (s <= 0) terminar("Este código ya venció. Si falta alguna foto, pide otro en la computadora.");
  }
  // v10.84.205 — `bien`: se acabó porque ya están las 5 (un «listo», no la caja roja de error, que era lo que decía)
  function terminar(texto, bien) {
    if (cerrado) return;
    cerrado = true; clearInterval(reloj);
    ["camara", "galeria"].forEach(function (id) { var i = document.getElementById(id); if (i) i.disabled = true; });
    ["l-camara", "l-galeria"].forEach(function (id) { var l = document.getElementById(id); if (l) l.setAttribute("aria-disabled", "true"); });
    aviso(texto, bien);
  }
  function aviso(texto, bien) {
    var a = document.getElementById("aviso-fotos");
    if (a) a.innerHTML = !texto ? "" : bien ? '<div class="listo" role="status">' + esc(texto) + "</div>" : '<div class="error">' + esc(texto) + "</div>";
  }

  function alEscoger(e) {
    var archivos = [].slice.call(e.target.files || []);
    e.target.value = "";   // la misma foto se puede volver a escoger
    if (cerrado) return;
    var lugar = max - registradas - enCola;
    if (lugar <= 0) return aviso("Ya van las " + max + " fotos. Si falta alguna, pide otro código en la computadora.");
    if (archivos.length > lugar) aviso("Sólo caben " + lugar + " más: se suben las primeras " + lugar + ".");
    archivos.slice(0, lugar).forEach(function (f) { enCola++; cola.push({ archivo: f, li: renglon() }); });
    siguiente();
  }
  function renglon() {
    var li = document.createElement("li");
    li.innerHTML = '<span class="marca-foto">Preparando…</span>';
    document.getElementById("lista").appendChild(li);
    return li;
  }
  function marcar(li, texto, clase) {
    var m = li.querySelector(".marca-foto");
    if (m && m.tagName === "BUTTON") { var s = document.createElement("span"); s.className = "marca-foto"; li.replaceChild(s, m); m = s; }
    m.className = "marca-foto" + (clase ? " " + clase : ""); m.textContent = texto;
  }
  function siguiente() {
    if (subiendo || !cola.length) return;
    var t = cola.shift();
    subiendo = true;
    (t.blob ? Promise.resolve(t.blob) : PF.achicar(t.archivo, 2000, 0.85)).then(function (blob) {
      t.blob = blob;
      if (!t.li.querySelector("img")) { var img = document.createElement("img"); img.alt = "Foto " + (registradas + 1); img.src = URL.createObjectURL(blob); t.li.insertBefore(img, t.li.firstChild); }
      marcar(t.li, "Subiendo…");
      var fd = new FormData(); fd.append("c", codigo); fd.append("archivo", blob, "foto.jpg");
      return PF.llamar(fd, 60000).then(function (r) { resultado(t, r); });
    }, function () {
      enCola--;
      marcar(t.li, "No se puede abrir", "fallo");
      aviso("Esta foto no se puede abrir en este celular. Tómala otra vez con «Tomar foto».");
    }).then(function () { subiendo = false; siguiente(); });
  }
  function resultado(t, r) {
    if (!r.red) {
      // sin señal: la foto se queda aquí con «Reintentar» (la misma: si ya había llegado, la base no la cuenta dos veces)
      var b = document.createElement("button");
      b.type = "button"; b.className = "marca-foto fallo"; b.textContent = "No se subió · Reintentar";
      b.addEventListener("click", function () { if (cerrado) return; marcar(t.li, "En espera…"); cola.push(t); siguiente(); });
      t.li.replaceChild(b, t.li.querySelector(".marca-foto"));
      return;
    }
    var x = r.datos || {};
    if (x.estado === "ok") {
      enCola--; registradas = typeof x.fotos === "number" ? x.fotos : registradas + 1; contar();
      marcar(t.li, x.repetida ? "Ya estaba" : "Lista", "lista");
      if (registradas >= max) terminar("Ya van las " + max + " fotos: ya están en la computadora. Puedes cerrar esta página.", true);
      return;
    }
    enCola--;
    if (x.estado === "invalido") { marcar(t.li, "No se subió", "fallo"); return aviso(x.mensaje || "Esta foto no se pudo subir."); }
    if (x.estado === "lleno") { marcar(t.li, "No cupo", "fallo"); return terminar("Ya van las " + max + " fotos. Si falta alguna, pide otro código en la computadora."); }
    if (x.estado === "cerrado") { marcar(t.li, "No se subió", "fallo"); return terminar("La ventana de la computadora ya se cerró: esta foto no llegó. Si falta, abre otra vez «Con el celular»."); }
    if (x.estado === "vencido") { marcar(t.li, "No se subió", "fallo"); return terminar("Este código ya venció: esta foto no llegó. Pide otro en la computadora."); }
    marcar(t.li, "No se subió", "fallo");
    aviso("Algo falló de nuestro lado con esta foto. Intenta otra vez en un momento.");
  }
})();
