// CADA BOTÓN QUE MUEVE UNA ORDEN DE ETAPA MANDA SU PETICIÓN, con la app REAL (compilada o publicada), como Producción, Pre-prensa y Germán, y SIN escribir
// nada. Central, 17-dic-2026: la bitácora traía 13 renglones en todo el día (lo normal, de 40 a 140), y desde la base no se distingue un día flojo de un botón
// que no hace nada. Las tandas con banco prueban qué hace cada botón; aquí se comprueba que, en la app publicada y con la base de verdad, la petición sale.
// Unas órdenes de prueba (P-9951 a P-9961) existen sólo en este navegador: se agregan a lo que contesta la base al leer `orders`. Toda escritura se corta aquí:
// las de esas órdenes se contestan como la base (y la orden de prueba cambia con ellas); cualquier otra, con 418.
// Lo que DEBE pasar: un clic (o arrastrarla a una máquina) manda UN cambio de esa orden, a la etapa que toca y con el candado de la etapa de donde sale, y la
// anota en la bitácora. Lo de Karla, en karla-planta.mjs (B y G).
// Uso:  npm run build && node tests/recorrido/mover-etapas.mjs                    (sirve dist/ en 127.0.0.1:4279)
//       node tests/recorrido/mover-etapas.mjs https://print-flow-eosin.vercel.app (la app publicada)
//       SOLO=german corre sólo ese rol. Sale con 1 si algo sale MAL.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { contextoDeSitio, conSalida } from "./sitio.mjs";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(RAIZ, "tests/salida/mover-etapas"); fs.mkdirSync(OUT, { recursive: true });
const CRED = JSON.parse(fs.readFileSync(process.env.PF_CREDENCIAL || "C:/Users/padil/claude-navegador/credencial-printflow.json", "utf8"));
// las RPC que sólo leen (STABLE/IMMUTABLE), como en recorrido.mjs
const LECTURAS = new Set(["client_credit_balance", "get_app_config", "get_client_aliases", "get_client_billing_info", "get_client_seller_label", "get_folio_emitter_enabled",
  "get_last_contact_for_client", "get_pantone_by_code", "get_my_session", "list_anticipo_clients", "list_consecutive_cobranza_folios", "list_corona_oc_invoices",
  "list_linkable_invoices_for_oc", "list_linkable_invoices_for_order", "list_linkable_invoices_for_split", "list_stock_clients", "load_credit_ledger", "oc_shared_folio_is_cancelled",
  "ordenes_saldo_consumido", "order_folio_is_cancelled", "pf_archivos_del_bucket", "resolve_client_for_order", "search_clients_typeahead", "search_pantone", "sugerencia_folios",
  "validate_production_number", "conceptos_para_ligar_en_oc", "a_nombre_de_quien", "evidencias_que_faltan", "indicadores_del_mes_en_curso"]);
let base = process.argv[2], servidor = null;
if (!base) { const { preview } = await import("vite"); servidor = await preview({ root: RAIZ, logLevel: "error", preview: { host: "127.0.0.1", port: 4279, strictPort: true } }); base = "http://127.0.0.1:4279"; }
let nav; try { nav = await chromium.launch({ headless: true }); } catch { nav = await chromium.launch({ headless: true, channel: "chrome" }); }
let falla = false; const res = [];
const ok = (nombre, c, x) => { res.push((c ? "BIEN " : "MAL  ") + " " + nombre + (x ? " · " + x : "")); if (!c) falla = true; };
const iso = h => new Date(Date.now() - h * 3600000).toISOString();
const dia = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
// qué hace cada quien: la orden como está, qué botón (o a qué máquina se arrastra) y a qué etapa va
const CASOS = {
  produccion: [
    { pn: "P-9951", de: { stage: "draft", validated_by_production: false, validated_by_preprensa: true }, boton: /^Validar Producción$/, a: "design" },
    { pn: "P-9952", de: { stage: "placas_listas" }, boton: /Recoger Placas/, a: "ready" },
    { pn: "P-9953", de: { stage: "in_production", current_machine: "off_gto", machine_queue_position: 0 }, boton: /^Empaque$/, a: "packaging", fila: true },
    { pn: "P-9954", de: { stage: "packaging", current_machine: "vm_manual" }, boton: /^Enviar a Salidas$/, pregunta: /^Sí, pasar$/, a: "salidas" },
    { pn: "P-9955", de: { stage: "ready" }, maquina: "GTO 1 Color", a: "in_production", enMaquina: "off_gto" }],
  preprensa: [
    { pn: "P-9956", de: { stage: "draft", validated_by_production: true, validated_by_preprensa: false }, boton: /^Validar Pre-prensa$/, a: "design" },
    { pn: "P-9957", de: { stage: "design" }, boton: /^Prueba de Color/, a: "proof_printing" },
    { pn: "P-9958", de: { stage: "proof_client" }, boton: /^Pide Cambios$/, a: "design" }],
  german: [
    { pn: "P-9960", de: { stage: "ctp" }, boton: /^A CTP$/, enMaquina: "pp_ctp" },
    { pn: "P-9961", de: { stage: "ctp", current_machine: "pp_proc", machine_queue_position: 0 }, boton: /^Placas Listas$/, a: "placas_listas", fila: true }],
};
const orden = (plantilla, c) => ({ ...plantilla, client: "CLIENTE DE PRUEBA ME", client_company: null, purchase_order_id: null, invoice_folio: null, invoice_type: null, invoice_pre_assigned: false,
  grouped_invoice_folio: null, return_covered_by_folio: null, cancelled_at: null, cancelled_by: null, delivered_at: null, snooze_reason: null, snoozed_by: null, snooze_stage: null, snooze_until: null,
  snooze_kind: null, order_type: "interna", stock_role: null, created_at: iso(48), due_date: dia(3), price: 1000, quantity: 500, source: null, web_order_ref: null, cart_folio: null, web_folio: null,
  created_by: "secretaria", plate_status: null, validated_by_production: true, validated_by_preprensa: true, current_machine: null, machine_queue_position: null, needs_reprint: false,
  id: "PRUEBA-ME-" + c.pn.slice(2), production_number: c.pn, product_type: "Etiquetas de prueba " + c.pn, ...c.de });

async function entrar(rol) {
  const ctx = conSalida(await nav.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: false, ...contextoDeSitio(base) }));
  await ctx.addInitScript(() => { window.print = () => {}; window.open = () => null; });
  const escritas = [], errores = []; let ordenes = null;
  await ctx.route("**/*", async route => { try {
    const req = route.request(), url = req.url(), m = req.method();
    if (!/\.supabase\.co\//.test(url)) return route.continue();
    const ruta = url.replace(/^https:\/\/[^/]+/, "").replace(/\?.*$/, ""), q = new URL(url).searchParams;
    const tabla = (/^\/rest\/v1\/([a-z_]+)$/.exec(ruta) || [])[1], rpc = (/^\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(ruta) || [])[1];
    if (m === "GET" && tabla === "orders") {
      const resp = await route.fetch(); let j = await resp.json().catch(() => null);
      if (Array.isArray(j)) {
        if (!ordenes && j.length) ordenes = CASOS[rol].map(c => orden(j.find(o => o.stage === "in_production") || j[0], c));
        const id = (q.get("id") || "").replace(/^eq\./, "");
        if (ordenes && /^PRUEBA-ME/.test(id)) j = ordenes.filter(o => o.id === id);
        else if (ordenes && (q.get("offset") || "0") === "0" && /created_at/.test(q.get("order") || "")) j = [...ordenes, ...j];
      }
      return route.fulfill({ response: resp, json: j });
    }
    if (m === "GET" || m === "HEAD" || m === "OPTIONS" || ruta === "/auth/v1/token") return route.continue().catch(() => {});
    if (ruta === "/auth/v1/logout") return route.fulfill({ status: 204, body: "" });
    if (ruta.startsWith("/storage/v1/object/sign/") || ruta.startsWith("/storage/v1/object/list/")) return route.continue();
    if (rpc && LECTURAS.has(rpc)) {
      if (rpc === "get_my_session") { const resp = await route.fetch(); let j = await resp.json().catch(() => null); if (Array.isArray(j) && j[0]) j = [{ ...j[0], role: rol }]; return route.fulfill({ response: resp, json: j }); }
      return route.continue();
    }
    let cuerpo = null; try { cuerpo = req.postDataJSON(); } catch { /* sin cuerpo */ }
    escritas.push({ m, a: rpc ? "rpc/" + rpc : tabla || ruta, q: Object.fromEntries(q), cuerpo });
    const deId = (/^eq\.(PRUEBA-ME-\d+)$/.exec(q.get("id") || q.get("order_id") || "") || [])[1] || cuerpo?.p_order_id, mia = ordenes?.find(o => o.id === deId);
    if (mia && rpc === "move_order_in_queue") {
      const antes = { old_machine: mia.current_machine, old_position: mia.machine_queue_position };
      Object.assign(mia, { current_machine: cuerpo.p_target_machine || null, machine_queue_position: cuerpo.p_target_machine ? 0 : null });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ action: cuerpo.p_target_machine ? "assigned" : "removed_from_queue", ...antes, new_machine: mia.current_machine, new_position: mia.machine_queue_position, new_active_id: null }) });
    }
    if (mia && m === "PATCH" && tabla === "orders") {
      if (!q.get("stage") || q.get("stage") === "eq." + mia.stage) Object.assign(mia, cuerpo || {});
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: mia.id }]) });
    }
    if (/PRUEBA-ME/.test(JSON.stringify(cuerpo || "") + url)) return route.fulfill({ status: m === "POST" ? 201 : 200, contentType: "application/json", body: "[]" });
    return route.fulfill({ status: 418, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "solo lectura" }) });
  } catch { /* el contexto ya se cerró */ } });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", e => errores.push(e.message.slice(0, 160)));
  await p.goto(base, { timeout: 60000 });
  await p.getByText("Sistema de Producción").first().waitFor({ timeout: 20000 });
  await p.getByPlaceholder(/gerardo/).fill(CRED.username);
  await p.locator('input[type="password"]').fill(CRED.password);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByText("Operación", { exact: true }).first().waitFor({ timeout: 30000 });
  for (let i = 0; i < 2; i++) { await p.keyboard.press("Escape"); await p.waitForTimeout(200); }
  return { ctx, p, escritas, errores };
}
const despertador = async (p, ms) => { if (await p.getByText(/escribe SI ENTIENDO/i).first().waitFor({ timeout: ms }).then(() => true, () => false)) { await p.getByPlaceholder(/Escribe aquí/).first().fill("SI ENTIENDO"); await p.waitForTimeout(800); } };
const ir = async (p, vista) => { for (let i = 0; i < 3; i++) {
  await despertador(p, 300);
  const b = await p.evaluateHandle(v => [...document.querySelectorAll("button[title]")].find(x => x.getAttribute("title").replace(/\s*\(\d+\)\s*$/, "").trim() === v) || null, vista);
  if (!b.asElement()) throw new Error("no encontré la vista «" + vista + "»");
  try { await b.asElement().click({ timeout: 5000 }); return; } catch (e) { if (i === 2) throw e; await p.waitForTimeout(1500); } } };
const aviso = p => p.evaluate(() => { const t = [...document.querySelectorAll("div")].find(d => { const cs = getComputedStyle(d); return cs.position === "fixed" && cs.bottom === "24px" && (d.innerText || "").trim(); }); return t ? t.innerText.replace(/\s+/g, " ").trim() : ""; });
const enLaFicha = (p, pn, re) => p.locator('[role="button"][aria-label^="Orden ' + pn + '"]').first().getByRole("button", { name: re }).first();

try {
  for (const rol of Object.keys(CASOS)) {
    if (process.env.SOLO && !process.env.SOLO.split(",").includes(rol)) continue;
    const { ctx, p, escritas, errores } = await entrar(rol);
    try {
      await despertador(p, 8000);
      for (const c of CASOS[rol]) {
        const id = "PRUEBA-ME-" + c.pn.slice(2), nombre = `${rol} · ${c.pn} ${c.de.stage} → ${c.a || c.enMaquina}`;
        try {
          if (c.maquina) {
            await ir(p, "Tablero"); await p.waitForTimeout(800);
            const ficha = p.locator("[draggable=true]", { hasText: c.pn }).first(); await ficha.scrollIntoViewIfNeeded();
            await ficha.dragTo(p.locator('div:not([aria-label="Así va la planta"] *)', { hasText: new RegExp("^" + c.maquina + "$") }).first(), { sourcePosition: { x: 20, y: 12 } });
          } else {
            await ir(p, "Pendientes"); await p.waitForTimeout(500);
            const b = enLaFicha(p, c.pn, c.boton); await b.scrollIntoViewIfNeeded(); await b.click();
            if (c.pregunta) await p.getByRole("button", { name: c.pregunta }).click();   // a Salidas pregunta antes: Karla recibe el aviso y desde el tablero no hay regreso
          }
          const suyas = () => escritas.filter(e => JSON.stringify(e).includes(id));
          const parche = () => suyas().find(e => e.m === "PATCH" && e.a === "orders" && (!c.a || e.cuerpo?.stage === c.a)), enFila = () => suyas().find(e => e.a === "rpc/move_order_in_queue");
          const esperado = () => c.enMaquina ? enFila()?.cuerpo?.p_target_machine === c.enMaquina : !!parche() && suyas().some(e => e.a === "order_timeline");
          for (let k = 0; k < 60 && !esperado(); k++) await p.waitForTimeout(250);
          await p.waitForTimeout(600);
          const s = suyas(), q = parche();
          ok(nombre, esperado() && (!q || !c.a || c.enMaquina || /^eq\./.test(q.q.stage || "")) && (!c.fila || !!enFila()) && s.filter(e => e.m === "PATCH" && e.a === "orders" && e.cuerpo?.stage).length <= 1,
            (s.length ? s.map(e => e.m + " " + e.a + (e.cuerpo?.stage ? " a " + e.cuerpo.stage + (e.q.stage ? " (" + e.q.stage + ")" : "") : "") + (e.cuerpo?.p_target_machine !== undefined ? " " + (e.cuerpo.p_target_machine || "fuera de la fila") : "")).join(", ") : "NO MANDÓ NADA") + " · aviso: «" + (await aviso(p)).slice(0, 110) + "»");
        } catch (e) { ok(nombre + " (se cayó)", false, e.message.split("\n")[0].slice(0, 200)); await p.screenshot({ path: path.join(OUT, rol + "-" + c.pn + ".png") }).catch(() => {}); }
      }
      ok(rol + " · sin errores de JavaScript", !errores.length, errores.slice(0, 3).join(" | "));
    } finally { await ctx.close(); }
  }
} catch (e) { ok("se cayó", false, e.message.split("\n")[0]); }
finally { await nav.close(); if (servidor) await servidor.close?.(); }
console.log(res.join("\n") + "\n\n" + (falla ? "HAY ALGO MAL" : "TODO BIEN")); process.exitCode = falla ? 1 : 0;
