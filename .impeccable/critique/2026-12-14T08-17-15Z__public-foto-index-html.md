---
target: la página de las fotos /foto/ (PrintFlow v10.84.204), pasada 1
total_score: 30
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\foto\\index.html"
target_fingerprint: "sha256:2abefd802f967561b4e146f615e0615f23d0c77759063b83b6a5022279d317e0"
target_path: "C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\foto\\index.html"
timestamp: 2026-12-14T08-17-15Z
slug: public-foto-index-html
---
⚠️ DEGRADED: single-context (la regla de agentes de Marcelo: sin su OK escrito no se lanzan agentes; A y B en este contexto, A primero). Calificación propia.

# /impeccable critique — la página de las fotos `/foto/` (PrintFlow v10.84.204), pasada 1 · 14-dic-2026, de noche

## Design Health Score

| # | Heurística | Puntos | Lo principal |
|---|---|---|---|
| 1 | Visibilidad del estado | 3 | «0 de 5 fotos», el reloj del código y cada foto con su estado (Subiendo, Lista, No se subió) |
| 2 | El lenguaje de Pre-prensa | 3 | «Toma las fotos», «Llegan solas a la ventana de la computadora» |
| 3 | Control y salida | 3 | «No se subió · Reintentar»; la misma foto no cuenta doble |
| 4 | Consistencia | 3 | los botones de la familia; «Tomar foto» es una etiqueta de un campo escondido |
| 5 | Prevención de errores | 3 | no pasa de 5 y lo dice; la foto que no se abre no se manda |
| 6 | Reconocer, no recordar | 3 | todo a la vista |
| 7 | Flexibilidad | 3 | la galería con varias a la vez |
| 8 | Estética y lo mínimo | 4 | dos botones, el contador y las fotos |
| 9 | Recuperarse de errores | 2 | el final bueno (ya están las 5) salía en la caja roja de error, y no decía que ya se puede cerrar |
| 10 | Ayuda | 3 | «La prueba firmada, o lo que sirva de evidencia» |
| **Total** | | **30/40** | **Bien (75 %)** |

## Design Specificity Verdict

Hecha para el celular de Noemí junto a la computadora: un toque abre la cámara y la foto llega sola. El detector sólo marcó el salto de tamaños del título (1.24, pide 1.25).

## Priority Issues

- **[P2] El final bueno, como error.** Al llegar a las 5: «Ya van las 5 fotos: ya están en la computadora.» en la caja roja, y nada de «ya puedes cerrar». **Fix:** un aviso de «listo» (role=status) que diga que ya puede cerrar la página. → /impeccable clarify
- **[P3] «Tomar foto» sin anillo de foco con el teclado** (la etiqueta de un campo de archivo escondido). **Fix:** el anillo en la etiqueta cuando el campo tiene el foco. → /impeccable polish
- **[P3] «No se puede» sin marca ni folio** (lo mismo que en /autoriza/). → /impeccable harden

## Persona Red Flags

- **Noemí (Pre-prensa, el celular en una mano y la prueba en la otra):** al terminar no sabe si ya puede cerrar; la caja roja le dice que algo salió mal.
- **Sam (teclado):** no ve dónde está el foco en «Tomar foto».
