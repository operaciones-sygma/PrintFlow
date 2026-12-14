// v10.84.204 — la lógica de la función pública evidencia-publica (supabase/functions/evidencia-publica/logica.js), probada con node: lo que debería pasar
// para el cliente que autoriza desde su celular, para Pre-prensa que manda fotos con el suyo, y para el auditor (que no salga nada que no deba salir).
// Uso: node scripts/probar-funcion-publica.mjs   (una línea PASA/FALLA por caso; sale con 1 si alguno falla)
import * as L from "../supabase/functions/evidencia-publica/logica.js";

const res = [];
const ok = (id, cond, desc, detalle = "") => res.push(`${cond ? "PASA " : "FALLA"} ${id} ${desc}${cond ? "" : "  · " + detalle}`);
const J = x => JSON.stringify(x);
const cabeceras = o => ({ get: k => o[k.toLowerCase()] ?? null });

// ── CORS: sólo la página de producción ──
ok("fp-01", L.cors("https://produccion.sygma.mx")["Access-Control-Allow-Origin"] === "https://produccion.sygma.mx", "la página de producción sí puede llamar");
ok("fp-02", !("Access-Control-Allow-Origin" in L.cors("https://print-flow-eosin.vercel.app")) && !("Access-Control-Allow-Origin" in L.cors("https://evil.example"))
  && !("Access-Control-Allow-Origin" in L.cors(null)), "ninguna otra (ni eosin, ni otra página, ni sin origen)");
ok("fp-03", L.cors("x")["Cache-Control"] === "no-store" && L.cors("x").Vary === "Origin", "no se guarda en caché y varía por origen");

// ── la IP y el navegador ──
ok("fp-04", L.ipDe(cabeceras({ "x-forwarded-for": "189.203.10.4, 172.70.1.1" })) === "189.203.10.4", "la IP es la primera de x-forwarded-for");
ok("fp-05", L.ipDe(cabeceras({ "x-forwarded-for": "2806:2f0:9000::1" })) === "2806:2f0:9000::1", "también una IPv6");
ok("fp-06", L.ipDe(cabeceras({ "x-forwarded-for": "<script>alert(1)</script>" })) === null && L.ipDe(cabeceras({})) === null, "lo que no es una IP no se guarda");
ok("fp-07", L.navegadorDe(cabeceras({ "user-agent": "x".repeat(900) })).length === 400 && L.navegadorDe(cabeceras({})) === null, "el navegador, hasta 400 letras");

// ── las huellas ──
ok("fp-08", (await L.huellaHex("abc")) === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "SHA-256 de un texto, igual que la base (sha256 de «abc»)");
ok("fp-09", (await L.huellaHex(new Uint8Array([97, 98, 99]))) === (await L.huellaHex("abc")), "y de unos bytes");
ok("fp-10", (await L.huellaDelToken("Ab3_-".padEnd(32, "x"))) === (await L.huellaHex("Ab3_-".padEnd(32, "x"))), "el token de 32 letras va por su huella");
ok("fp-11", (await L.huellaDelToken("corto")) === "no-es-token" && (await L.huellaDelToken(undefined)) === "no-es-token" && (await L.huellaDelToken("a".repeat(33))) === "no-es-token"
  && (await L.huellaDelToken({ t: 1 })) === "no-es-token", "lo que no es token llega a la base como «no-es-token» (cuenta como intento fallido)");

// ── qué es un archivo, por sus bytes ──
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 10, 10, 10, 10]);
const HEIC = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
ok("fp-12", L.tipoPorBytes(JPG) === "image/jpeg" && L.tipoPorBytes(PNG) === "image/png" && L.tipoPorBytes(WEBP) === "image/webp" && L.tipoPorBytes(PDF) === "application/pdf",
  "JPG, PNG, WEBP y PDF por sus primeros bytes");
ok("fp-13", L.tipoPorBytes(HEIC) === null && L.tipoPorBytes(new Uint8Array(3)) === null && L.tipoPorBytes(new TextEncoder().encode("<html><body>hola</body></html>")) === null,
  "HEIC, algo vacío o un HTML con nombre de foto no son foto");

// ── la firma: un PNG en data URL ──
const b64 = u => btoa(String.fromCharCode(...u));
ok("fp-14", J([...L.firmaDe("data:image/png;base64," + b64(PNG))]) === J([...PNG]), "la firma PNG llega como sus bytes");
ok("fp-15", L.firmaDe("data:image/jpeg;base64," + b64(JPG)) === null && L.firmaDe("data:image/png;base64," + b64(JPG)) === null, "una foto JPG no es firma (ni disfrazada de PNG)");
ok("fp-16", L.firmaDe("data:image/png;base64,%%%no-es-base64") === null && L.firmaDe("") === null && L.firmaDe(null) === null && L.firmaDe(123) === null, "lo roto no es firma");
const grande = new Uint8Array(L.TOPE_FIRMA + 10); grande.set(PNG);
ok("fp-17", L.firmaDe("data:image/png;base64," + Buffer.from(grande).toString("base64")) === null, "una firma de más de 300 KB no entra");

// ── lo que pide cada decisión ──
const H = "a".repeat(64);
const base = { decision: "autorizo", revisado: [...L.PUNTOS], nombre: "José Pérez", puesto: "Compras", prueba_huella: H, firma: "data:image/png;base64,x" };
const v = o => L.validarDecision({ ...base, ...o });
ok("fp-18", v({}).ok === true && v({}).datos.cambios === null && J(v({}).datos.revisado) === J(L.PUNTOS), "autorizar con los 8 puntos, nombre, puesto y firma");
ok("fp-19", v({ revisado: L.PUNTOS.slice(0, 7) }).mensaje === "Para autorizar, palomea los 8 puntos.", "con 7 puntos no autoriza");
ok("fp-20", v({ firma: undefined }).mensaje === "Falta tu firma." && v({ decision: "con_cambios", cambios: "El teléfono", firma: undefined }).mensaje === "Falta tu firma.", "autorizar (también con cambios) pide la firma");
ok("fp-21", v({ decision: "no_autorizo", cambios: "Cambiar el logo", firma: undefined }).ok === true && J(v({ decision: "no_autorizo", cambios: "Cambiar el logo" }).datos.revisado) === "[]",
  "«No autorizo» no pide firma ni puntos");
ok("fp-22", v({ decision: "con_cambios", cambios: "  " }).mensaje === "Escribe qué hay que cambiar." && v({ decision: "no_autorizo", cambios: "ab" }).mensaje === "Escribe qué hay que cambiar.",
  "con cambios y «No autorizo» piden qué cambiar (3 letras o más)");
ok("fp-23", v({ decision: "con_cambios", cambios: "x".repeat(2001) }).ok === false && v({ decision: "con_cambios", cambios: "x".repeat(2000) }).ok === true, "hasta 2000 letras de cambios");
ok("fp-24", v({ nombre: "Jo" }).mensaje === "Escribe tu nombre." && v({ puesto: " " }).mensaje === "Escribe tu puesto." && v({ nombre: "x".repeat(121) }).ok === false,
  "nombre (3 a 120) y puesto (2 a 80), siempre");
ok("fp-25", v({ nombre: "  María   José  Ñúñez-O'Connor " }).datos.nombre === "María José Ñúñez-O'Connor", "el nombre se limpia de espacios y conserva acentos, eñe, guion y apóstrofo");
ok("fp-26", v({ decision: "tal_vez" }).ok === false && v({ decision: undefined }).ok === false && v({ revisado: ["textos", "otro"] }).ok === false, "una decisión o un punto que no existen");
ok("fp-27", v({ prueba_huella: "x" }).ok === false && v({ prueba_huella: undefined }).ok === false, "sin la huella de la versión que vio, no decide");
ok("fp-28", v({ revisado: [...L.PUNTOS, "textos", 5, null] }).datos.revisado.length === 8, "los puntos repetidos o raros no cuentan doble");
ok("fp-29", v({ cambios: "esto no va" }).datos.cambios === null && v({ pdf_revisado: "true" }).datos.pdf_revisado === false && v({ pdf_revisado: true }).datos.pdf_revisado === true,
  "autorizar sin cambios; «revisé el PDF» sólo con true");

// ── lo que ve el cliente: sin rutas ni ids ──
const deLaBase = {
  estado: "vigente", motivo: null, ahora: "2026-12-14T16:00:00Z", order_id: "OP-SECRETA", vence_en: "2026-12-21T16:00:00Z",
  orden: { folio: "P-1288", producto: "Etiquetas", tipo: "Etiqueta", cantidad: 5000, ancho_cm: 5, alto_cm: 3, tamano: null, tintas: "4x0", tinta_frente: "CMYK", tinta_vuelta: null },
  remitente: { nombre: "Noemí", rol: "preprensa" },
  prueba: { version: 2, enviada_en: "2026-12-14T10:20:00Z", ruta: "OP-SECRETA/" + H + ".jpg", tipo: "image/jpeg", nombre: "v2.jpg", huella: H },
  decision: null,
};
const vista = L.paraElCliente(deLaBase, { prueba: "https://x.supabase.co/storage/v1/object/sign/pruebas-cliente/abc?token=t" });
const textoVista = J(vista);
ok("fp-30", !textoVista.includes("OP-SECRETA") && !textoVista.includes("ruta") && !textoVista.includes("order_id"), "no sale la ruta ni el id de la orden");
ok("fp-31", vista.prueba.url.startsWith("https://") && vista.prueba.huella === H && vista.orden.producto === "Etiquetas" && vista.remitente.nombre === "Noemí", "sale lo que la página necesita");
const anulado = L.paraElCliente({ ...deLaBase, estado: "anulado", motivo: "nueva_version" }, { prueba: "https://liga" });
ok("fp-32", anulado.prueba.url === null && anulado.orden.producto === null && anulado.prueba.huella === null && anulado.orden.folio === "P-1288" && anulado.motivo === "nueva_version",
  "lo apagado no enseña la prueba ni el producto (sí el folio y el motivo, para decir qué pasó)");
const decidido = L.paraElCliente({ ...deLaBase, estado: "decidido", decision: { decision: "autorizo", revisado: L.PUNTOS, pdf_revisado: false, cambios: null, nombre: "José", puesto: "Compras",
  firma_ruta: "OP-SECRETA/" + H + ".png", decidida_en: "2026-12-14T16:01:00Z", version: 2 } }, { prueba: "https://p", firma: "https://f" });
ok("fp-33", decidido.decision.firma_url === "https://f" && !J(decidido).includes("firma_ruta") && !J(decidido).includes("OP-SECRETA"), "la constancia trae su firma por liga, no por ruta");
ok("fp-34", L.paraElCliente(null).estado === "error" && L.paraElCliente({ estado: "no_existe" }).prueba.url === null, "sin respuesta de la base, «error»; el que no existe no trae nada");

// ── lo que ve el celular del código ──
const cod = L.codigoParaElCelular({ estado: "vigente", codigo_id: "11111111-2222-3333-4444-555555555555", order_id: "OP-SECRETA", fotos: 2, max: 5, vence_en: "x", ahora: "y",
  orden: { folio: "P-1288", producto: "Etiquetas" } });
ok("fp-35", !J(cod).includes("OP-SECRETA") && !J(cod).includes("1111") && cod.fotos === 2 && cod.max === 5 && cod.orden.producto === "Etiquetas", "sin el id del código ni el de la orden");
ok("fp-36", L.codigoParaElCelular({ estado: "cerrado", orden: { folio: "P-1288", producto: "Etiquetas" } }).orden.producto === null, "el código cerrado no dice el producto");

// ── el archivo que ya estaba ──
ok("fp-37", L.esDuplicado({ statusCode: "409" }) && L.esDuplicado({ message: "The resource already exists" }) && !L.esDuplicado({ statusCode: "403", message: "new row violates row-level security policy" })
  && !L.esDuplicado(null), "el mismo archivo otra vez no es error; un rechazo sí");

// ── lo que se rechaza por su tamaño se lee (y se tira) ANTES de contestar ── (13-dic, ya desplegada: con 700 KB la función contestó el 413 en 0 ms y la
// plataforma no entregó la respuesta: curl esperó 45 s sin nada. La respuesta sólo sale cuando el cuerpo se leyó.)
const PEDAZO = new Uint8Array(64 * 1024);
let entregados = 0;
const flujo = new ReadableStream({ pull(c) { if (entregados >= 11) { c.close(); return; } entregados++; c.enqueue(PEDAZO); } });
let leidos = -1, errDescartar = "";
try { leidos = await L.descartarCuerpo(new Request("https://x.test/", { method: "POST", body: flujo, duplex: "half" })); } catch (e) { errDescartar = e.message; }
ok("fp-38", leidos === 11 * 64 * 1024 && entregados === 11, "un cuerpo de 704 KB se lee completo antes de contestar el 413", `leídos ${leidos}, pedazos ${entregados} ${errDescartar}`);
let sinCuerpo = -1;
try { sinCuerpo = (await L.descartarCuerpo(new Request("https://x.test/"))) + (await L.descartarCuerpo(null)); } catch (e) { errDescartar = e.message; }
ok("fp-39", sinCuerpo === 0, "sin cuerpo (un GET) no hay nada que leer y no truena", `${sinCuerpo} ${errDescartar}`);
let cortados = 0, trueno = "";
const roto = new ReadableStream({ pull(c) { if (++cortados > 2) c.error(new Error("se cortó la señal")); else c.enqueue(PEDAZO); } });
try { await L.descartarCuerpo({ body: roto }); } catch (e) { trueno = e.message; }
ok("fp-40", !trueno && cortados >= 3, "si la subida se corta a media lectura, se contesta igual (no truena)", trueno);
// y en index.ts: toda respuesta que sale ANTES de leer el cuerpo (por su content-length, o porque no es POST) lo lee primero
const fs = await import("node:fs");
const indexTs = fs.readFileSync(new URL("../supabase/functions/evidencia-publica/index.ts", import.meta.url), "utf8").split(/\r?\n/);
const sinLeer = indexTs.map((l, i) => [i + 1, l]).filter(([, l]) => (/content-length/.test(l) && /return/.test(l)) || /,\s*405\s*,/.test(l));
ok("fp-41", sinLeer.length >= 3 && sinLeer.every(([, l]) => /descartarCuerpo\(req\)/.test(l)),
  "index.ts: el 413 por el tamaño (la foto y lo demás) y el 405 leen el cuerpo antes de contestar", sinLeer.filter(([, l]) => !/descartarCuerpo\(req\)/.test(l)).map(([n]) => "renglón " + n).join(", ") || `sólo ${sinLeer.length} renglones`);

for (const r of res) console.log(r);
const mal = res.filter(r => r.startsWith("FALLA")).length;
console.log(mal ? `${mal} de ${res.length} FALLAN` : `${res.length} de ${res.length} pasan`);
process.exitCode = mal ? 1 : 0;
