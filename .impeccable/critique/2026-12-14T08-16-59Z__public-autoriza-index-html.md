---
target: la página del cliente /autoriza/ (PrintFlow v10.84.204), pasada 1
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\autoriza\\index.html"
target_fingerprint: "sha256:b06192d6b72392f04c3a720aab0e16ac8a7e3b83bed99e57c47c3192a0324aac"
target_path: "C:\\Users\\Marcelo\\Projects\\PrintFlow\\public\\autoriza\\index.html"
timestamp: 2026-12-14T08-16-59Z
slug: public-autoriza-index-html
---
⚠️ DEGRADED: single-context (la regla de agentes de Marcelo: sin su OK escrito, con cuántos y cuántos tokens, no se lanzan agentes; la evaluación A y la B se hicieron en este mismo contexto, la A primero y completa antes de leer el detector). Calificación propia, no de un revisor aparte.

# /impeccable critique — la página del cliente `/autoriza/` (PrintFlow v10.84.204), pasada 1 · 14-dic-2026, de noche

## Design Health Score

| # | Heurística | Puntos | Lo principal |
|---|---|---|---|
| 1 | Visibilidad del estado | 3 | «Abriendo tu prueba…», «Mandando…» y la constancia; pero el botón con lo que falta iba deslavado (opacidad .55, 2.6:1) y parecía roto |
| 2 | El lenguaje del cliente | 3 | «Palomea», «Te la manda Noemí», «¿Dudas? Contesta el mensaje…»; «Mandar: no autorizo» no dice qué pasa y «1:02 a.m..» |
| 3 | Control y salida | 3 | «Borrar» la firma y cambiar de decisión antes de mandar; después, el mensaje (decidido así: el enlace ya no cambia) |
| 4 | Consistencia | 2 | íconos de letras (✓ ✎ ✕ ◐; el lápiz sale como emoji), «Abrir el PDF» subrayado, el sello de la constancia en color pleno (DESIGN.md lo prohíbe) |
| 5 | Prevención de errores | 3 | no deja mandar incompleto y lleva a lo que falta; el doble toque manda una vez |
| 6 | Reconocer, no recordar | 2 | al palomear (o al escribir qué corregir), la prueba ya está arriba, fuera de la pantalla: hay que subir y bajar por cada punto |
| 7 | Flexibilidad | 3 | autocompleta nombre y puesto, funciona con teclado; es una tarea de una vez |
| 8 | Estética y lo mínimo | 3 | calma y orden; la versión dicha dos veces, 8 cajas con borde dentro de la tarjeta |
| 9 | Recuperarse de errores | 3 | «Lo que escribiste sigue aquí» y «Intentar otra vez»; al tocar con faltantes, la página baja al primero y la razón queda abajo, junto al botón |
| 10 | Ayuda | 3 | el aviso del color debajo de la prueba, «¿Dudas?», el aviso de privacidad a un toque |
| **Total** | | **28/40** | **Bien (70 %)** |

## Design Specificity Verdict

**Evaluación propia:** es de SYGMA, no de una plantilla. El orden es el de la tarea del cliente (quién te la manda, la prueba, ¿qué decides?, lo que pide esa decisión, la constancia) y la voz es la de la planta. Lo que la hacía genérica son los detalles: los íconos de letras, el sello rojo lleno y las 8 cajas iguales.

**Detector (B):** en la página, «una palabra sola en el último renglón» («enlace.», «firma.», «imprimir.»), la jerarquía de tipo plana (el salto más grande, 1.24; pide 1.25) y «Geist en el 100 %». Esto último es falso positivo: DESIGN.md manda Geist para todo. En los archivos, sólo el aviso integral (`privacidad.html`): su letra de sistema (no Geist), unos grises, tamaños y un radio fuera de DESIGN.md, y la cadencia de su texto. El texto no se toca: lo aprobó Marcelo y la ISO lo usa.

## Overall Impression

La página hace bien lo difícil: un cliente que nunca la ha visto decide, palomea, firma y se queda con su constancia, sin cuenta ni contraseña. Lo que más falta es que, al revisar punto por punto, la prueba deje de estar lejos.

## What's Working

- «Primero la decisión» (la C de Marcelo): las tres tarjetas antes de pedir nada, y lo que pide cada decisión aparece sólo al escogerla.
- El botón nunca deja al cliente sin saber qué falta: lo dice y lo lleva ahí.
- La constancia dice qué decidió, quién, cuándo (la hora de la base) y qué versión vio, con la firma y la prueba.

## Priority Issues

- **[P2] Al palomear, la prueba ya no se ve.** Los 8 puntos («Textos», «Medidas»…) se revisan contra la prueba, que quedó ~700 px arriba. **Fix:** «Ver la prueba» junto al título de la lista (y en «¿Qué hay que corregir?»), que la abre en grande; con PDF, «Abrir el PDF». → /impeccable layout
- **[P2] El botón con lo que falta, deslavado.** Opacidad .55: blanco sobre verde pálido, 2.6:1; parecía roto. **Fix:** en su gris (como el botón trabado de la app), legible, y el color al estar completo. → /impeccable polish
- **[P2] La constancia, un bloque de color pleno y sin la marca.** El rojo lleno de «No autorizaste» le habla en color de error a quien sólo pidió cambios, y se le pide guardarla como captura sin que diga de quién es. **Fix:** la marca y el folio arriba; el sello teñido con su ícono y el título en su tinta. → /impeccable polish
- **[P2] «No se puede» sin marca ni folio.** «Este enlace ya venció» en una tarjeta sin SYGMA, desde un enlace de WhatsApp, parece sospechoso. **Fix:** la marca y el folio en todas. → /impeccable harden
- **[P3] Los detalles:** la versión dos veces y «a.m..»; «Mandar: no autorizo»; íconos de letras; «Abrir el PDF» subrayado; el visor al 95 % deja ver la página; la lista no dice cuántas faltan; palabras solas en su renglón; el salto del título. → /impeccable clarify, /impeccable polish, /impeccable typeset

## Persona Red Flags

- **Casey (celular, una mano):** la lista de 8 lejos de la prueba; el botón deslavado al fondo; al tocarlo con faltantes, baja al primero sin decir por qué ahí.
- **Jordan (primera vez):** «Mandar: no autorizo» no dice qué sigue; la constancia roja asusta; un aviso de «venció» sin marca.
- **Sam (lector de pantalla y teclado):** las tres tarjetas son botones «presionados» (aria-pressed), no las opciones de un grupo; en /foto/, «Tomar foto» sin anillo de foco.
- **El de Compras del cliente (de PRODUCT y del flujo):** abre el enlace desde el correo en la computadora o desde WhatsApp; quiere su comprobante para su jefe: la captura sin la marca no le sirve.

## Minor Observations

- El aviso integral con su letra de sistema y colores fuera de DESIGN.md: es sólo estilo (el texto no cambia); queda para otra pasada, con el sí de Marcelo.
- En la computadora la columna de 560 px se lee bien; la prueba podría aprovechar más ancho.
- Las tarjetas de decisión podrían ser un grupo de radio (P3, pasada 2).

## Questions to Consider

- ¿Y si «Ver la prueba» estuviera a un toque en cada paso, no sólo arriba?
- ¿La constancia de «No autorizo» en el rojo de su tarjeta (teñido) o en ámbar, que es «pendiente de otra versión»?
