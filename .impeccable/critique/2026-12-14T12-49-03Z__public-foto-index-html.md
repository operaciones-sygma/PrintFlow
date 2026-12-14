---
target: la página de las fotos /foto/ (PrintFlow v10.84.206), pasada 2
total_score: 33
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\foto\\index.html"
target_fingerprint: "sha256:2abefd802f967561b4e146f615e0615f23d0c77759063b83b6a5022279d317e0"
target_path: "C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\foto\\index.html"
timestamp: 2026-12-14T12-49-03Z
slug: public-foto-index-html
---
⚠️ DEGRADED: single-context (la regla de agentes de Marcelo: sin su OK escrito no se lanzan agentes; la evaluación en este contexto). Calificación propia, no de un revisor aparte.

# /impeccable critique — la página de las fotos con el celular `/foto/` (PrintFlow v10.84.206), pasada 2 · 14-dic-2026, de madrugada

Capturas a 390 con la función simulada: abrir, el código vencido y el código lleno.

## Design Health Score

| # | Heurística | Puntos | Lo principal |
|---|---|---|---|
| 1 | Visibilidad del estado | 4 | «0 de 5 fotos», «El código vence en 9:59», cada foto con su miniatura y «Lista» o «Ya estaba» |
| 2 | El lenguaje de quien la usa | 4 | «Toma las fotos · Llegan solas a la ventana de la computadora» |
| 3 | Control y salida | 3 | la que falló se reintenta; la mandada por error se quita en la app («No es de esta orden»), no aquí |
| 4 | Consistencia | 3 | la marca y el folio como en `/autoriza/` |
| 5 | Prevención de errores | 3 | avisa cuántas caben («Sólo caben 2 más») |
| 6 | Reconocer, no recordar | 3 | las miniaturas de lo que ya se mandó |
| 7 | Flexibilidad | 3 | cámara o galería |
| 8 | Estética y lo mínimo | 4 | una tarjeta, un primario |
| 9 | Recuperarse de errores | 3 | vencido y lleno dicen qué hacer: «pide otro código en la computadora» |
| 10 | Ayuda | 3 | lo dice la tarjeta |
| **Total** | | **33/40** | **Bien (83 %)**: la pasada 1 dio 30 |

## Priority Issues

Ninguno de P0 a P2. Lo de la pasada 1 (el «listo» en la caja roja, el foco de «Tomar foto») quedó en la 205.

- **[P3] Una foto mandada por error no se quita desde el celular.** Se marca «No es de esta orden» en la app, que es donde se decide qué cuenta como evidencia. Se deja así a propósito: el depósito sólo agrega.
