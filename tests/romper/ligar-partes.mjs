// Tratar de ROMPER la cuenta de «las facturas sin orden que juntas dan el total» (v10.84.209, P-0908 de BRANDING): src/lib/ligarPorPartes.js con
// Node, sin banco. Lo que DEBE pasar: F-386 ($5,467.08) y F-420 ($796.92) dan los $6,264.00 de P-0908 ($5,400 + IVA) y se ligan como dos partes
// con lo de SU factura ($4,713.00 y $687.00, no las piezas a $0.27) y las piezas en proporción (17,456 y 2,544); lo que la base no ligaría
// (tres centavos de más, otro tipo, una que se pasa) no se ofrece. La regla de la base: assign_invoice_splits con p_allow_link (±$0.02 con IVA por
// factura, las partes suman lo de la orden). La pantalla la prueban las tandas folio, partes y sesion-9.
// Uso: node tests/romper/ligar-partes.mjs   ·   SOLO=<regex> corre sólo los casos que coinciden
import { subtotalDeFactura, cabeEnLaFactura, listaDeFolios, subtotalesQueCuadran, piezasEnProporcion, planParaLigar, facturasQueSuman, queLigar, sumanElTotal }
  from "../../src/lib/ligarPorPartes.js";
const res = [];
const ok = (id, cond, desc, detalle = "") => { if (process.env.SOLO && !new RegExp(process.env.SOLO).test(id)) return; res.push(`${cond ? "PASA " : "FALLA"} ${id} ${desc}${cond ? "" : "  · " + detalle}`); };
const f = (doc_number, amount, doc_type = "factura", x = {}) => ({ doc_number, doc_type, amount, monto_cuadra: false, dias_sin_orden: 3, ...x });
const nums = xs => (xs || []).map(c => c.doc_number).join(",");
const j = x => JSON.stringify(x);
const F386 = f("F-386", 5467.08, "factura", { status: "pagada" }), F420 = f("F-420", 796.92);
const P0908 = { subtotal: 5400, piezas: 20000 };

// ── el caso de Karla
ok("lp-01", subtotalDeFactura(F386) === 4713 && subtotalDeFactura(F420) === 687, "el subtotal de F-386 es $4,713.00 y el de F-420 $687.00", subtotalDeFactura(F386) + " / " + subtotalDeFactura(F420));
const s02 = facturasQueSuman([F386, F420], 5400);
ok("lp-02", s02.length === 1 && nums(s02[0]) === "F-386,F-420", "F-386 y F-420 juntas dan el total de P-0908 (y es la única forma)", j(s02.map(nums)));
const p03 = planParaLigar(P0908, [F386, F420]);
ok("lp-03", !p03.error && p03.resto === null && j(p03.partes.map(x => [x.qty, x.subtotal, x.doc_type, x.folio])) === j([[17456, 4713, "factura", "F-386"], [2544, 687, "factura", "F-420"]]),
  "las partes: F-386 con 17,456 pzas y $4,713.00, F-420 con 2,544 y $687.00 (los pasos que se le dieron a Karla)", j(p03));
ok("lp-04", !cabeEnLaFactura(4713.12, F386) && cabeEnLaFactura(4713, F386) && cabeEnLaFactura(4713.02, F386) && !cabeEnLaFactura(4713.03, F386) && !cabeEnLaFactura(686.88, F420),
  "la base liga F-386 con $4,713.00 (y con dos centavos de redondeo), no con $4,713.12 ni $4,713.03 (las piezas a $0.27)", "");

// ── lo que no se ofrece
ok("lp-05", facturasQueSuman([F386, f("F-420", 796.95)], 5400).length === 0, "con F-420 por $796.95 (tres centavos de más) ya no dan el total", "");
ok("lp-06", facturasQueSuman([F386, f("RS-420", 687, "remision")], 5400).length === 0, "una factura y una remisión no se suman (no son del mismo tipo)", "");
ok("lp-07", facturasQueSuman([F386], 5400).length === 0 && facturasQueSuman([F386, F420, f("F-430", 1160)], 5400).map(nums).join("|") === "F-386,F-420",
  "una sola no es «juntas»; con una de otro trabajo además, sólo la pareja", j(facturasQueSuman([F386, F420, f("F-430", 1160)], 5400).map(nums)));
const p08 = planParaLigar(P0908, [F386, f("F-440", 9999.99)]);
ok("lp-08", !!p08.error && /pasan del total/.test(p08.error), "dos que se pasan del total no se reparten (lo dice)", j(p08));
const p09 = planParaLigar({ subtotal: 5400, piezas: 1 }, [F386, F420]);
ok("lp-09", !!p09.error && /1 pieza/.test(p09.error), "una orden de 1 pieza no se parte en 2 (cada parte lleva al menos una pieza)", j(p09));
ok("lp-10", facturasQueSuman([f("F-1", 3132, "factura", { monto_cuadra: true }), F386, F420], 5400).map(nums).join("|") === "F-386,F-420",
  "la del mismo importe (monto_cuadra) no entra a las combinaciones: ésa se liga sola", "");

// ── por donde no se diseñó
const tres = [f("F-501", 2320), f("F-502", 2320), f("F-503", 1624)];
const p11 = planParaLigar(P0908, tres);
ok("lp-11", facturasQueSuman(tres, 5400).map(nums).join("|") === "F-501,F-502,F-503" && !p11.error && p11.partes.reduce((a, x) => a + x.qty, 0) === 20000
  && j(p11.partes.map(x => x.subtotal)) === j([2000, 2000, 1400]), "tres que suman el total: las tres, con sus subtotales y 20,000 piezas en total", j(p11));
const dos = facturasQueSuman([F386, F420, f("F-387", 5467.08), f("F-421", 796.92)], 5400);
ok("lp-12", dos.length >= 2, "con dos parejas que suman el total, las dos salen (no se escoge una a ciegas)", j(dos.map(nums)));
const F90 = f("F-90", 6887.5, "factura", { status: "pagada" });
const p13 = planParaLigar({ subtotal: 56900, piezas: 5000 }, [F90]);
ok("lp-13", !p13.error && j(p13.partes.map(x => [x.qty, x.subtotal, x.folio])) === j([[522, 5937.5, "F-90"]]) && j(p13.resto) === j({ qty: 4478, subtotal: 50962.5 }),
  "un anticipo (F-90 de P-0531): la parte 1 con lo de F-90 y lo demás en el resto", j(p13));
// HAKUNA (7-oct): cada CFDI un centavo arriba (precio unitario de 6 decimales × cantidad): se liga con lo de la orden
const hak = [f("F-130", 18268.35), f("F-131", 13701.27)];
const p14 = planParaLigar({ subtotal: 27560, piezas: 35000 }, hak);
ok("lp-14", facturasQueSuman(hak, 27560).length === 1 && !p14.error && j(p14.partes.map(x => x.subtotal)) === j([15748.57, 11811.43]) && p14.partes.every(x => cabeEnLaFactura(x.subtotal, x.factura)),
  "HAKUNA: F-130 y F-131, cada una un centavo arriba, suman el total y se ligan con lo de la orden ($15,748.57 + $11,811.43)", j(p14.partes?.map(x => x.subtotal)));
const rem = [f("RS-11", 3000, "remision"), f("RS-12", 2400, "remision")];
ok("lp-15", facturasQueSuman(rem, 5400).map(nums).join("|") === "RS-11,RS-12" && j(planParaLigar(P0908, rem).partes.map(x => x.subtotal)) === j([3000, 2400]),
  "dos remisiones que suman el subtotal (sin IVA) también", "");
ok("lp-16", [null, undefined, [], [null, undefined, 3, "x", {}], [f("F-1", -5), f("F-2", 0)]].every(c => { const q = queLigar(c, P0908); return q.juntas.length === 0 && q.una === null; })
  && planParaLigar(P0908, null).error && planParaLigar({ subtotal: 0, piezas: 10 }, [F386, F420]).error && planParaLigar(P0908, [F386, F386]).error,
  "sin facturas, con basura, con importes en cero o negativos, sin precio o con la misma dos veces: no truena y no ofrece nada", "");
const q17 = queLigar([F386, F420], P0908, "factura");
ok("lp-17", q17.juntas.length === 1 && q17.juntas[0].suma === 6264 && !q17.juntas[0].plan.error && q17.una?.doc_number === "F-386" && queLigar([F386, F420], P0908, "remision").juntas.length === 0,
  "queLigar: juntas suman $6,264.00 y se pueden ligar; sola cabe F-386; con remisión, nada", j({ juntas: q17.juntas.map(x => [nums(x.facturas), x.suma]), una: q17.una?.doc_number }));
ok("lp-18", queLigar([f("F-440", 9999.99)], P0908).una === null && queLigar([F420, F386], P0908).una?.doc_number === "F-420",
  "«una» es la primera que cabe sola como parte (una que se pasa del total, nunca)", "");
ok("lp-19", j(piezasEnProporcion([5399.99, 0.01], 3)) === j([2, 1]) && piezasEnProporcion([1, 1, 1], 2) === null && j(piezasEnProporcion([1, 1], 2)) === j([1, 1]),
  "las piezas: cada parte con al menos una (la chiquita toma de la mayor) y null si hay menos piezas que partes", j(piezasEnProporcion([5399.99, 0.01], 3)));
ok("lp-20", listaDeFolios([F386]) === "F-386" && listaDeFolios([F386, F420]) === "F-386 y F-420" && listaDeFolios(tres) === "F-501, F-502 y F-503"
  && listaDeFolios([...tres, F386]) === "4 facturas" && listaDeFolios([]) === "", "los folios en palabras", listaDeFolios(tres));
{ const a = sumanElTotal(queLigar([F386, F420], P0908).juntas[0], 5400), b = sumanElTotal(queLigar(hak, { subtotal: 27560, piezas: 35000 }).juntas[0], 27560);
  ok("lp-23", a === "F-386 y F-420 suman $6,264.00, el total de esta orden" && b === "F-130 y F-131 suman $31,969.62, el total de esta orden con el redondeo de su CFDI"
    && subtotalesQueCuadran([F386, F420], 5400)?.join("+") === "4713+687", "lo que dice la ventana: «… suman $6,264.00, el total de esta orden» (y el redondeo del CFDI cuando no es al centavo)", a + " | " + b);
}
// muchas facturas: con tope, rápido, y a lo más 4 combinaciones
{ const muchas = Array.from({ length: 60 }, (_, i) => f("F-" + (900 + i), 100 + ((i * 7919) % 3000) + (i % 7) / 100));
  const t0 = Date.now(), r = facturasQueSuman(muchas, 5400), ms = Date.now() - t0;
  ok("lp-21", ms < 1500 && r.length <= 4 && r.every(fs => !planParaLigar(P0908, fs).error || /pieza/.test(planParaLigar(P0908, fs).error)), "60 facturas sin orden: contesta en menos de 1.5 s y a lo más 4 combinaciones, todas ligables", ms + " ms · " + r.length);
}
// lo que se encuentre, la base lo liga: con 400 órdenes al azar partidas en 2 a 4 facturas (cada CFDI con su redondeo, ±1 centavo)
{ let semilla = 20909; const azar = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };
  const malas = [];
  for (let k = 0; k < 400; k++) {
    const S = Math.round((500 + azar() * 90000) * 100) / 100, n = 2 + Math.floor(azar() * 3), Q = n + Math.floor(azar() * 30000);
    let corte = [], falta = Math.round(S * 100);
    for (let i = 0; i < n - 1; i++) { const c = Math.max(1, Math.floor(falta * (0.15 + azar() * 0.5))); corte.push(c); falta -= c; }
    corte.push(falta);
    if (corte.some(c => c < 1)) continue;
    const fs = corte.map((c, i) => f("F-" + (1000 + i), Math.round(c * 116 / 100 + (Math.floor(azar() * 3) - 1)) / 100));
    const q = queLigar(fs, { subtotal: S, piezas: Q });
    const hay = q.juntas.find(x => x.facturas.length === n);
    const plan = hay?.plan;
    const bien = !!plan && !plan.error && plan.partes.reduce((a, x) => a + Math.round(x.subtotal * 100), 0) === Math.round(S * 100)
      && plan.partes.reduce((a, x) => a + x.qty, 0) === Q && plan.partes.every(x => x.qty >= 1 && cabeEnLaFactura(x.subtotal, x.factura));
    if (!bien) malas.push(j({ S, Q, fs: fs.map(x => x.amount), plan }));
  }
  ok("lp-22", malas.length === 0, "400 órdenes partidas en 2 a 4 facturas con su redondeo: siempre se encuentran, suman exacto lo de la orden y sus piezas, y cada parte es la de su factura para la base", malas.slice(0, 2).join(" | "));
}

for (const r of res) console.log(r);
const mal = res.filter(r => r.startsWith("FALLA")).length;
console.log(`\nligar-partes: ${res.length - mal} pasan, ${mal} fallan`);
process.exitCode = mal ? 1 : 0;
