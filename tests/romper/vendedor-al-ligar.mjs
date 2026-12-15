// Tanda «vendedor-al-ligar» (v10.84.214): al ligar por «Facturar por partes» (assign_invoice_splits con p_allow_link), la factura toma el vendedor de
// su orden, como en las otras puertas que ligan (link_invoice_to_order, link_invoice_to_oc, facturar_siguiente_parte, el plan de la OC y la venta de
// inventario; leído en la base viva el 15-dic). El caso: F-420 (P-0908 de BRANDING) se ligó por aquí el 15-dic a las 09:52 y quedó sin vendedor, con
// la orden diciendo «Manuel» (la invariante 50 de CobranzaFlow). Marcelo, 15-dic ~14:14, por CobranzaFlow Impeccable.
//
// Cada caso corre como la persona (JWT simulado, rol authenticated) dentro de una transacción que termina en RAISE EXCEPTION: nada queda escrito.
// Los datos son propios (las órdenes, capturadas por la cuenta de pruebas: su OC las toma de ahí): un cliente, cinco órdenes y facturas F-99xxxx que nacen y mueren en la transacción (no depende de F-420 ni de nada vivo).
// El pago de la timbrada entra por cobranza.apply_payment_manual con la sesión de Karla, como en CobranzaFlow.
// v10.84.214b (Marcelo, 15-dic ~16:05: «arregla también Folio de Alpha»): assign_historic_folio liga la factura que Alpha ya había emitido (D- o R-)
//   y tampoco ponía el vendedor. vnd-07 a vnd-10, con un D- y una R- de Alpha por debajo del piso del corte que no existan (se buscan los huecos), con
//   la sesión de Karla. La que no existía no se prueba aquí: la crea el puente (gastaría un ref_cobro de verdad) y esa rama no cambió.
// Uso: node tests/romper/vendedor-al-ligar.mjs   (lo corre scripts/probar.mjs; necesita SUPABASE_ACCESS_TOKEN, sin él FALLA)
//      node tests/romper/vendedor-al-ligar.mjs --ensayar docs/migrations/<archivo>.sql
//        esa migración va ANTES, en la misma transacción implícita del pedido (varias sentencias en un solo pedido son una transacción), y se deshace
//        con la prueba: es el ensayo. Por eso no puede traer su propio begin/commit (lo confirmaría): si lo trae, la tanda no corre.
import fs from "node:fs";
const PROYECTO = "uvhardaeooaxjrrgdjwa";
const iEnsayo = process.argv.indexOf("--ensayar");
// en LF: las migraciones de texto llevan su ancla tal cual en pg_get_functiondef, y con los CRLF de la copia de trabajo (autocrlf) no cuadraría
const ANTES = iEnsayo >= 0 ? fs.readFileSync(process.argv[iEnsayo + 1], "utf8").replace(/\r\n/g, "\n") : "";
if (/^\s*(begin\s*;|commit\b|rollback\b|start\s+transaction\b)/im.test(ANTES)) {
  console.log("FALLA vnd-00-el-ensayo-no-confirma  la migración trae su propio begin/commit: se confirmaría en vez de deshacerse; no se corre");
  process.exitCode = 1;
  process.exit();
}

const NOMBRE = "PRUEBA DEL VENDEDOR AL LIGAR (se deshace)";
// liga como `quien` (su JWT y el rol authenticated) y deja en r el estado ('pasó' o el código y el mensaje) y el vendedor de cada folio
const liga = (clave, quien, orden, partes, folios) => `
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid->>'${quien}', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.assign_invoice_splits('${orden}', ${partes}, '${quien}', true);
    v_estado := 'pasó';
  exception when others then v_estado := sqlstate || ' ' || left(sqlerrm, 160);
  end;
  execute 'reset role';
  r := r || jsonb_build_object('${clave}', v_estado, '${clave}_vend',
    (select jsonb_agg(seller order by doc_number) from cobranza.invoices where doc_number = any(${folios}) and status <> 'cancelada'));`;
const F = k => `('F-' || (v_base + ${k}))`;
// v10.84.214b — «Folio de Alpha» como Karla: registra el folio (assign_historic_folio) y deja el estado, el vendedor y la orden de esa factura
const historico = (clave, orden, folio) => `
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid->>'karla', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.assign_historic_folio('${orden}', ${folio}, 'karla');
    v_estado := 'pasó';
  exception when others then v_estado := sqlstate || ' ' || left(sqlerrm, 160);
  end;
  execute 'reset role';
  r := r || jsonb_build_object('${clave}', v_estado, '${clave}_vend',
    (select seller from cobranza.invoices where doc_number = ${folio} and status <> 'cancelada' limit 1),
    '${clave}_orden', (select source_order_id from cobranza.invoices where doc_number = ${folio} and status <> 'cancelada' limit 1));`;
const parte = (qty, amount, folio) => `jsonb_build_object('qty', ${qty}, 'amount', ${amount}, 'doc_type', 'factura', 'folio', ${folio})`;
const resto = `jsonb_build_object('qty', 4, 'amount', 400, 'doc_type', 'por_facturar')`;

const SQL = `${ANTES}
do $prueba$
declare
  r jsonb := '{}'::jsonb;
  v_estado text;
  v_uid jsonb := (select jsonb_object_agg(username, user_id) from public.users where username in ('karla', 'admin'));
  v_manuel uuid := cobranza.resolve_seller('Manuel');
  v_genaro uuid := cobranza.resolve_seller('Genaro');
  v_pepe uuid := cobranza.resolve_seller('Pepe Chuy');
  v_cli uuid;
  v_base int;
  v_t_inicio timestamptz := clock_timestamp();
  v_piso_d int := (select last_number from public.invoice_counters where type = 'factura');
  v_piso_r int := (select last_number from public.invoice_counters where type = 'remision');
  v_d int[]; v_r int;
  v_t0 timestamptz;
begin
  if (select count(*) from jsonb_object_keys(coalesce(v_uid, '{}'::jsonb))) <> 2 then
    raise exception 'CUENTAS: faltan karla o admin en public.users (están: %)', coalesce(v_uid, '{}'::jsonb);
  end if;
  if v_manuel is null or v_genaro is null or v_pepe is null then
    raise exception 'VENDEDORES: «Manuel», «Genaro» o «Pepe Chuy» ya no resuelven a un vendedor';
  end if;
  -- folios que no existen: arriba de los F-99xxxx que hubiera
  select coalesce(max(substring(doc_number from '[0-9]+$')::int), 990000) + 10 into v_base from cobranza.invoices where doc_number ~ '^F-99[0-9]{4}$';

  -- los datos propios: un cliente, cinco órdenes en Salidas ($1,000 sin IVA, 10 piezas) y sus facturas sin orden ni vendedor
  insert into cobranza.clients (name) values ('${NOMBRE}') returning id into v_cli;
  insert into public.orders (id, client, client_id, product_type, agent, price, quantity, stage, order_type, created_by) values
    ('OP-PRUEBA-VND-1', '${NOMBRE}', v_cli, 'Etiquetas', 'Manuel', 1000, 10, 'salidas', 'interna', 'claude-pruebas'),
    ('OP-PRUEBA-VND-2', '${NOMBRE}', v_cli, 'Etiquetas', 'Genaro', 1000, 10, 'salidas', 'interna', 'claude-pruebas'),
    ('OP-PRUEBA-VND-3', '${NOMBRE}', v_cli, 'Etiquetas', 'Fulano Que No Existe', 1000, 10, 'salidas', 'interna', 'claude-pruebas'),
    ('OP-PRUEBA-VND-5', '${NOMBRE}', v_cli, 'Etiquetas', 'Pepe Chuy', 1000, 10, 'salidas', 'interna', 'claude-pruebas');
  -- la orden sin agente: desde fn_require_agent una interna no nace sin él (las 11 de antes sí existen). Como la devolución real sin agente
  --   (source 'devolucion': ni fn_require_agent ni el folio web la tocan), en su bloque: si no se arma, lo dice y lo demás corre
  begin
    insert into public.orders (id, client, client_id, product_type, agent, price, quantity, stage, order_type, source, created_by)
    values ('OP-PRUEBA-VND-4', '${NOMBRE}', v_cli, 'Etiquetas', null, 1000, 10, 'salidas', 'interna', 'devolucion', 'claude-pruebas');
    r := r || jsonb_build_object('k4_armada', 'sí');
  exception when others then r := r || jsonb_build_object('k4_armada', sqlstate || ' ' || left(sqlerrm, 160));
  end;
  -- ref_cobro a mano: es identity, y sin esto cada factura de la prueba gastaría un número de verdad (el rollback no regresa las secuencias)
  insert into cobranza.invoices (doc_type, doc_number, client_id, amount, balance, issued_date, status, source, ref_cobro)
  select 'factura', 'F-' || (v_base + k), v_cli, a, a, current_date, 'pendiente', 'sin_orden', 9000000000 + v_base + k
    from (values (1, 696.00), (2, 464.00), (4, 696.00), (5, 696.00)) t(k, a);
  -- la timbrada (se paga abajo, por la puerta de CobranzaFlow)
  insert into cobranza.invoices (doc_type, doc_number, client_id, amount, balance, issued_date, status, source, cfdi_status, cfdi_uuid, metodo_pago, ref_cobro)
  values ('factura', 'F-' || (v_base + 3), v_cli, 696.00, 696.00, current_date, 'pendiente', 'sin_orden', 'stamped', gen_random_uuid(), 'PUE', 9000000000 + v_base + 3);
  -- la que ya trae su vendedor (Genaro), por la puerta que el guard reconoce
  perform set_config('app.seller_change', 'on', true);
  insert into cobranza.invoices (doc_type, doc_number, client_id, amount, balance, issued_date, status, source, seller, ref_cobro)
  values ('factura', 'F-' || (v_base + 6), v_cli, 696.00, 696.00, current_date, 'pendiente', 'sin_orden', v_genaro, 9000000000 + v_base + 6);
  perform set_config('app.seller_change', '', true);

  -- el pago de la timbrada, como Karla en CobranzaFlow
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid->>'karla', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform cobranza.apply_payment_manual((select id from cobranza.invoices where doc_number = ${F(3)}), 696.00, 'transferencia', 'PRUEBA-VND', current_date,
      'ensayo del vendedor al ligar', (v_uid->>'karla')::uuid);
    v_estado := 'pasó';
  exception when others then v_estado := sqlstate || ' ' || left(sqlerrm, 160);
  end;
  execute 'reset role';
  r := r || jsonb_build_object('pago', v_estado, 'pagada', (select status from cobranza.invoices where doc_number = ${F(3)}));

  -- desde aquí la transacción tiene tomado invoice_counters (assign_invoice_splits lo toma con FOR UPDATE): se mide hasta el RAISE
  v_t0 := clock_timestamp();
  -- 1. Karla liga dos por partes (como F-386 y F-420)
  ${liga("k1", "karla", "OP-PRUEBA-VND-1", `jsonb_build_array(${parte(6, 600, F(1))}, ${parte(4, 400, F(2))})`, `array[${F(1)}, ${F(2)}]`)}
  -- 2. Dirección liga la timbrada y pagada; la orden es de Genaro (tasa 0.05: corre la comisión)
  ${liga("d2", "admin", "OP-PRUEBA-VND-2", `jsonb_build_array(${parte(6, 600, F(3))}, ${resto})`, `array[${F(3)}]`)}
  -- 3. una orden con un agente que no es nadie, y 4. una sin agente: ligan sin vendedor y sin error
  ${liga("k3", "karla", "OP-PRUEBA-VND-3", `jsonb_build_array(${parte(6, 600, F(4))}, ${resto})`, `array[${F(4)}]`)}
  ${liga("k4", "karla", "OP-PRUEBA-VND-4", `jsonb_build_array(${parte(6, 600, F(5))}, ${resto})`, `array[${F(5)}]`)}
  -- 5. la que ya trae su vendedor (Genaro) en una orden de Pepe Chuy: no se pisa
  ${liga("k5", "karla", "OP-PRUEBA-VND-5", `jsonb_build_array(${parte(6, 600, F(6))}, ${resto})`, `array[${F(6)}]`)}

  -- «Folio de Alpha» (assign_historic_folio): huecos de D- y R- por debajo del piso del corte, que no existan ni estén en una orden
  select array_agg(g) into v_d from (select g from generate_series(v_piso_d, 1, -1) g
    where not exists (select 1 from cobranza.invoices i where i.doc_number = 'D-' || g)
      and not exists (select 1 from public.orders o where o.invoice_folio = 'D-' || g) limit 3) h;
  select g into v_r from generate_series(v_piso_r, 1, -1) g
    where not exists (select 1 from cobranza.invoices i where i.doc_number = 'R-' || g)
      and not exists (select 1 from public.orders o where o.invoice_folio = 'R-' || g) limit 1;
  if coalesce(array_length(v_d, 1), 0) < 3 or v_r is null then
    raise exception 'ALPHA: no hay huecos de D- (%) o R- (%) por debajo del piso (D %, R %)', v_d, v_r, v_piso_d, v_piso_r;
  end if;
  insert into public.orders (id, client, client_id, product_type, agent, price, quantity, stage, order_type, created_by, production_number) values
    ('OP-PRUEBA-VND-7', '${NOMBRE}', v_cli, 'Etiquetas', 'Genaro', 1000, 10, 'salidas', 'interna', 'claude-pruebas', 'P-PRUEBA-VND-7'),
    ('OP-PRUEBA-VND-8', '${NOMBRE}', v_cli, 'Etiquetas', 'Manuel', 1000, 10, 'salidas', 'interna', 'claude-pruebas', 'P-PRUEBA-VND-8'),
    ('OP-PRUEBA-VND-9', '${NOMBRE}', v_cli, 'Etiquetas', 'Fulano Que No Existe', 1000, 10, 'salidas', 'interna', 'claude-pruebas', 'P-PRUEBA-VND-9'),
    ('OP-PRUEBA-VND-10', '${NOMBRE}', v_cli, 'Etiquetas', 'Pepe Chuy', 1000, 10, 'salidas', 'interna', 'claude-pruebas', 'P-PRUEBA-VND-10');
  insert into cobranza.invoices (doc_type, doc_number, client_id, amount, balance, issued_date, status, source, ref_cobro) values
    ('factura', 'D-' || v_d[1], v_cli, 1160.00, 1160.00, current_date, 'pendiente', 'sin_orden', 9000000000 + v_base + 7),
    ('remision', 'R-' || v_r, v_cli, 1000.00, 1000.00, current_date, 'pendiente', 'sin_orden', 9000000000 + v_base + 8),
    ('factura', 'D-' || v_d[2], v_cli, 1160.00, 1160.00, current_date, 'pendiente', 'sin_orden', 9000000000 + v_base + 9);
  perform set_config('app.seller_change', 'on', true);
  insert into cobranza.invoices (doc_type, doc_number, client_id, amount, balance, issued_date, status, source, seller, ref_cobro)
  values ('factura', 'D-' || v_d[3], v_cli, 1160.00, 1160.00, current_date, 'pendiente', 'sin_orden', v_genaro, 9000000000 + v_base + 10);
  perform set_config('app.seller_change', '', true);
  r := r || jsonb_build_object('alpha', jsonb_build_object('d', v_d, 'r', v_r, 'piso_d', v_piso_d, 'piso_r', v_piso_r));
  ${historico("h7", "OP-PRUEBA-VND-7", "'D-' || v_d[1]")}
  ${historico("h8", "OP-PRUEBA-VND-8", "'R-' || v_r")}
  ${historico("h9", "OP-PRUEBA-VND-9", "'D-' || v_d[2]")}
  ${historico("h10", "OP-PRUEBA-VND-10", "'D-' || v_d[3]")}

  r := r || jsonb_build_object('manuel', v_manuel, 'genaro', v_genaro, 'pepe', v_pepe,
    'd2_comisiones', (select count(*) from cobranza.commissions c join cobranza.invoices i on i.id = c.invoice_id where i.doc_number = ${F(3)} and c.status <> 'anulada'),
    'ligadas', (select count(*) from cobranza.invoices where client_id = v_cli and source_order_id like 'OP-PRUEBA-VND-%'));
  r := r || jsonb_build_object('ms_ligando', round(extract(epoch from clock_timestamp() - v_t0) * 1000), 'ms_transaccion', round(extract(epoch from clock_timestamp() - v_t_inicio) * 1000));
  raise exception 'PRUEBA %', r;
end $prueba$;`;

const uno = (r, k) => Array.isArray(r[k + "_vend"]) ? r[k + "_vend"][0] : r[k + "_vend"];
const CASOS = [
  ["vnd-01-karla-liga-dos-por-partes-y-toman-el-vendedor-de-la-orden",
    r => r.k1 === "pasó" && Array.isArray(r.k1_vend) && r.k1_vend.length === 2 && r.k1_vend.every(v => v === r.manuel),
    r => `Karla liga dos facturas por partes (${r.k1}); quedaron con ${JSON.stringify(r.k1_vend)}; la orden dice «Manuel» (${r.manuel})`],
  ["vnd-02-direccion-liga-una-timbrada-y-pagada-y-corre-su-comision",
    r => r.pago === "pasó" && r.pagada === "pagada" && r.d2 === "pasó" && uno(r, "d2") === r.genaro && r.d2_comisiones >= 1,
    r => `el pago de Karla ${r.pago} (${r.pagada}); Dirección la liga (${r.d2}); vendedor ${uno(r, "d2")} (Genaro es ${r.genaro}); comisiones vivas ${r.d2_comisiones}`],
  ["vnd-03-un-agente-que-no-es-nadie-liga-sin-vendedor-y-sin-error",
    r => r.k3 === "pasó" && uno(r, "k3") === null,
    r => `la orden dice «Fulano Que No Existe»: ${r.k3}, vendedor ${uno(r, "k3")}`],
  ["vnd-04-la-orden-sin-agente-liga-sin-vendedor-y-sin-error",
    r => r.k4_armada === "sí" && r.k4 === "pasó" && uno(r, "k4") === null,
    r => `la orden sin agente (armada: ${r.k4_armada}): ${r.k4}, vendedor ${uno(r, "k4")}`],
  ["vnd-05-la-que-ya-trae-su-vendedor-no-se-pisa",
    r => r.k5 === "pasó" && uno(r, "k5") === r.genaro,
    r => `la factura de Genaro en una orden de Pepe Chuy: ${r.k5}, vendedor ${uno(r, "k5")} (Genaro ${r.genaro}, Pepe Chuy ${r.pepe})`],
  // v10.84.214b — «Folio de Alpha»
  ["vnd-07-folio-de-alpha-un-d-que-ya-existia-toma-el-vendedor-de-la-orden",
    r => r.h7 === "pasó" && r.h7_orden === "OP-PRUEBA-VND-7" && r.h7_vend === r.genaro,
    r => `Karla registra el D-${r.alpha?.d?.[0]} de Alpha (piso ${r.alpha?.piso_d}) en una orden de Genaro (tasa 0.05): ${r.h7}; ligada a ${r.h7_orden}; vendedor ${r.h7_vend}`],
  ["vnd-08-folio-de-alpha-una-r-que-ya-existia-toma-el-vendedor-de-la-orden",
    r => r.h8 === "pasó" && r.h8_orden === "OP-PRUEBA-VND-8" && r.h8_vend === r.manuel,
    r => `Karla registra la R-${r.alpha?.r} de Alpha (piso ${r.alpha?.piso_r}) en una orden de Manuel: ${r.h8}; ligada a ${r.h8_orden}; vendedor ${r.h8_vend}`],
  ["vnd-09-folio-de-alpha-un-agente-que-no-es-nadie-liga-sin-vendedor",
    r => r.h9 === "pasó" && r.h9_orden === "OP-PRUEBA-VND-9" && r.h9_vend === null,
    r => `el D-${r.alpha?.d?.[1]} en una orden de «Fulano Que No Existe»: ${r.h9}; ligada a ${r.h9_orden}; vendedor ${r.h9_vend}`],
  ["vnd-10-folio-de-alpha-la-que-ya-trae-su-vendedor-no-se-pisa",
    r => r.h10 === "pasó" && r.h10_orden === "OP-PRUEBA-VND-10" && r.h10_vend === r.genaro,
    r => `el D-${r.alpha?.d?.[2]} de Genaro en una orden de Pepe Chuy: ${r.h10}; ligada a ${r.h10_orden}; vendedor ${r.h10_vend} (Genaro ${r.genaro})`],
  ["vnd-06-el-ensayo-no-gasta-numeros-de-verdad",
    r => r.secuencias_leidas === 8 && r.secuencias_movidas.length === 0,
    r => `secuencias y contadores de folios leídos ${r.secuencias_leidas} de 8; movidos: ${r.secuencias_movidas.join(", ") || "ninguno"}`],
];

// v10.84.214 (Central, 15-dic): el rollback deshace las tablas, no las secuencias. Las que este camino podría tocar se miden antes y después;
//   ninguna puede moverse (ref_cobro va a mano; el folio web y el del carrito sólo si algo saliera por ese lado; los cobros de Alpha no los escribe nadie)
const SECUENCIAS = ["cobranza.invoices_ref_cobro_seq", "public.web_folio_seq", "public.cart_folio_seq", "cobranza.alpha_cobros_id_seq"];
async function pedir(query) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROYECTO}/database/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(60000),
  });
  return { status: res.status, txt: await res.text() };
}
async function secuencias() {
  const { status, txt } = await pedir(`select schemaname || '.' || sequencename as s, last_value::text as v from pg_sequences where schemaname || '.' || sequencename in (${SECUENCIAS.map(x => `'${x}'`).join(", ")})`);
  if (status >= 300) throw new Error(`no se pudieron leer las secuencias (HTTP ${status}): ${txt.slice(0, 200)}`);
  const leidas = Object.fromEntries(JSON.parse(txt).map(x => [x.s, x.v]));
  // v10.84.214b (Central): los contadores de folios son tabla (el rollback los regresa), pero que la prueba lo diga
  const c = await pedir(`select 'contador ' || type as s, last_number::text as v from public.invoice_counters where type in ('factura', 'remision', 'factura_f', 'remision_rs')`);
  if (c.status >= 300) throw new Error(`no se pudieron leer los contadores (HTTP ${c.status}): ${c.txt.slice(0, 200)}`);
  for (const x of JSON.parse(c.txt)) leidas[x.s] = x.v;
  return leidas;
}

async function correr() {
  const antes = await secuencias();
  const t = Date.now();
  const { status, txt } = await pedir(SQL);
  const msPedido = Date.now() - t;
  const despues = await secuencias();
  const m = /PRUEBA (\{.*?\})(\\n|\n|")/s.exec(txt.replace(/\\"/g, '"'));
  if (!m) throw new Error(`la prueba no llegó a su final (HTTP ${status}): ${txt.slice(0, 400)}`);
  const r = JSON.parse(m[1]);
  r.secuencias_movidas = Object.keys(antes).filter(x => antes[x] !== despues[x]).map(x => `${x} ${antes[x]}→${despues[x]}`);
  r.secuencias_leidas = Object.keys(antes).length;
  r.ms_pedido = msPedido;
  return r;
}

let r = null, error = null;
try { r = await correr(); } catch (e) { error = e.message; }
let mal = 0;
for (const [id, pasa, dice] of CASOS) {
  const ok = !!r && pasa(r);
  if (!ok) mal++;
  console.log((ok ? "PASA " : "FALLA") + " " + id + "  " + (r ? dice(r) : "no se pudo probar: " + error));
}
// el candado de invoice_counters en horario de trabajo (Central, 15-dic): cuánto lo tuvo tomado la prueba
if (r) console.log(`tiempos  ligando ${r.ms_ligando} ms (del primer assign_invoice_splits al RAISE, con invoice_counters tomado) · transacción ${r.ms_transaccion} ms · pedido ${r.ms_pedido} ms`);
process.exitCode = mal ? 1 : 0;
