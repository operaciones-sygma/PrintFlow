---
target: la página del cliente /autoriza/ (PrintFlow v10.84.205), pasada 2
total_score: 31
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\autoriza\\index.html"
target_fingerprint: "sha256:b06192d6b72392f04c3a720aab0e16ac8a7e3b83bed99e57c47c3192a0324aac"
target_path: "C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\autoriza\\index.html"
timestamp: 2026-12-14T09-49-39Z
slug: public-autoriza-index-html
---
⚠️ DEGRADED: single-context (la regla de agentes de Marcelo: sin su OK escrito no se lanzan agentes; la evaluación y el detector en este contexto). Calificación propia, no de un revisor aparte.

# /impeccable critique — la página del cliente `/autoriza/` (PrintFlow v10.84.205), pasada 2 · 14-dic-2026, de noche

## Design Health Score

| # | Heurística | Puntos | Lo principal |
|---|---|---|---|
| 1 | Visibilidad del estado | 3 | el botón con faltantes ya se lee y la lista dice cuántos faltan |
| 2 | El lenguaje del cliente | 4 | «No autorizar y pedir otra versión», la versión una vez, sin «a.m..» |
| 3 | Control y salida | 3 | «Ver la prueba» a un toque desde la lista |
| 4 | Consistencia | 3 | íconos dibujados y el sello teñido; las decisiones seguían siendo botones «presionados», no un grupo de opciones |
| 5 | Prevención de errores | 3 | sin cambios |
| 6 | Reconocer, no recordar | 3 | la prueba a un toque; pero «Ver en grande» con una prueba horizontal en el celular la abría del mismo tamaño |
| 7 | Flexibilidad | 3 | con el teclado, cada decisión es su propia parada (3 en lugar de 1) |
| 8 | Estética y lo mínimo | 3 | una sola lista; el título de la lista partido en dos renglones por el botón de al lado |
| 9 | Recuperarse de errores | 3 | sin cambios |
| 10 | Ayuda | 3 | sin cambios |
| **Total** | | **31/40** | **Bien (78 %)** — la pasada 1 dio 28 |

## Priority Issues

- **[P2] «Ver en grande» no agranda una prueba horizontal en el celular vertical.** Una etiqueta de 9 × 5.5 cm abría de 390 × 293 px, el mismo tamaño que en la página: para leer el texto chico había que pellizcar. **Fix:** abrir llenando lo alto (se recorre de lado), con «Acercar» hasta 3 y «Ajustar». → /impeccable adapt
- **[P3] Las tres decisiones no son un grupo de opciones.** Para el lector de pantalla eran tres botones «presionados», y con el teclado tres paradas. **Fix:** un grupo de radio: una parada y flechas. → /impeccable harden
- **[P3] «Palomea lo que revisaste» partido en dos renglones** por «Ver la prueba» al lado. **Fix:** el botón en el renglón de la ayuda. → /impeccable layout

## Persona Red Flags

- **Casey (celular):** quiere leer el teléfono de la etiqueta y «Ver en grande» no se lo deja leer sin pellizcar.
- **Sam (teclado y lector):** «botón de alternar, no presionado» tres veces; no sabe que son opciones de una sola elección.
