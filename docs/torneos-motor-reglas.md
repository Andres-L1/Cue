# Motor de torneos · reglas FIDE usadas (resumen propio)

Consultado el 2026-11-28 en el Manual FIDE. Versiones vigentes en esa fecha:

| Texto | Vigencia | URL |
|---|---|---|
| C.04.1 Reglas básicas de sistemas suizos | desde 2026-02-01 | https://handbook.fide.com/chapter/C0401202507 |
| C.04.2 Reglas generales de gestión de suizos | desde 2026-02-01 | https://handbook.fide.com/chapter/GeneralHandlingRulesForSwissTournaments202602 |
| C.04.3 Sistema FIDE (holandés) | desde 2026-02-01 (aprobado 28-10-2025) | https://handbook.fide.com/chapter/C0403202602 |
| C.07 Desempates (Play-off and Tie-break Regulations) | desde 2026-03-01 | https://handbook.fide.com/chapter/TieBreakRegulations032026 |

Casos de prueba de terceros: archivos de texto de `test/tests/` de bbpPairings (https://github.com/BieremaBoyzProgramming/bbpPairings), solo leídos.

## C.04.1 · Reglas básicas
1. Número de rondas fijado de antemano.
2. Dos jugadores se enfrentan como máximo una vez.
3. Con número impar, uno queda sin rival: bye asignado por el emparejamiento (PAB). Sin color; vale lo mismo que una victoria salvo que las bases digan otra cosa (igual para todos los PAB).
4. No recibe PAB quien ya tuvo uno o quien ya sumó los puntos de una victoria sin jugar (bye completo, victoria por incomparecencia).
5. Se empareja, en general, a jugadores con la misma puntuación.
6–7. Diferencia de color entre −2 y +2 y nunca tres veces seguidas el mismo color, salvo excepciones del sistema (en el holandés: los *topscorers* de la última ronda).
8. Se da el color menos jugado; si están igualados, el contrario al último.

## C.04.2 · Gestión
- Orden inicial y número de emparejamiento (TPN): por fuerza (rating), luego título, luego orden alfabético. Sin rating fiable, el árbitro lo estima. El motor ordena por rating descendente (sin rating al final), luego nombre (`localeCompare('es')`) y luego orden de alta.
- Retirados: no se emparejan más. Quien avisa de que no jugará una ronda no se empareja y suma 0 salvo bases (byes solicitados de medio punto o cero).
- Partidas no jugadas (incomparecencias): los dos jugadores pueden volver a ser emparejados; para el color solo cuentan las partidas jugadas y la secuencia se alinea a la derecha (`BWBuW` se trata como `uBWBW`, art. 3.4).
- Orden de publicación de mesas: por puntuación del mejor clasificado, suma de puntuaciones y orden inicial (el motor usa esas tres claves; el PAB y los byes solicitados al final).

## C.04.3 · Holandés (versión 2026)
**Definiciones.** Orden: puntos y después TPN. Grupo de puntuación (scoregroup); *bracket* = residentes de un grupo + no emparejados que bajan del anterior (MDP). Homogéneo (una puntuación) o heterogéneo. *Downfloater*: quien queda sin emparejar en su bracket y baja. *Float*: tras una partida entre puntuaciones distintas, el mejor clasificado recibe downfloat y el otro upfloat; también recibe downfloat quien tiene PAB o suma más que una derrota sin jugar.
**Preferencia de color** (diferencia de color = blancas − negras, solo partidas jugadas): absoluta si la diferencia es > +1 o < −1, o los dos últimos colores coinciden; fuerte si la diferencia es ±1; suave si es 0 (alternar el último); sin partidas, ninguna. *Topscorer*: más del 50 % del máximo posible al emparejar la última ronda.

**Criterios absolutos.** C1 nadie repite rival. C2 nadie repite PAB (ni lo recibe tras sumar una victoria sin jugar). C3 dos no-topscorers con la misma preferencia absoluta no se enfrentan.
**Completitud.** C4: tras cada bracket debe seguir existiendo un emparejamiento legal para todos los que faltan.
**Criterio del PAB.** C5: minimizar la puntuación de quien recibe el PAB (prioridad sobre todos los de calidad; caso de prueba de bbpPairings `dutch_2025_C5`).
**Calidad (por prioridad).** C6 mínimo de downfloaters (máximo de parejas). C7 puntuaciones de los downfloaters lo más bajas posible (en orden descendente). C8 elegir los downfloaters para que el bracket siguiente cumpla C1–C7. C9 mínimas partidas no jugadas de quien recibe el PAB (solo en el bracket que baja un único jugador al PAB). C10 topscorers o sus rivales con diferencia de color fuera de ±2. C11 topscorers o sus rivales con tres colores iguales seguidos. C12 jugadores sin su preferencia de color. C13 jugadores sin su preferencia fuerte. C14 downfloaters residentes que bajaron la ronda anterior. C15 rivales de MDP que subieron la ronda anterior. C16 = C14 dos rondas antes. C17 = C15 dos rondas antes. C18 diferencias de puntuación de MDP que bajaron la ronda anterior. C19 ídem de rivales de MDP que subieron la ronda anterior. C20/C21 = C18/C19 dos rondas antes.

**Proceso de un bracket.** Se empareja de arriba abajo. Parámetros: M0 (MDP que llegan), MaxPairs (máximo de parejas posibles), M1 (MDP que se emparejan). S1 = primeros MaxPairs (homogéneo) o los M1 MDP emparejables (heterogéneo); S2 = resto de residentes; *Limbo* = MDP que no se emparejan (vuelven a bajar). Candidato: S1[i] contra S2[i]; en heterogéneo, la parte MDP contra residentes y el *resto* de residentes se empareja como homogéneo. Si cumple C1–C5 y todos los de calidad es «perfecto» y se acepta; si no, se generan alternativas en este orden:
- Homogéneo o resto: transposiciones de S2 (orden lexicográfico de los primeros |S1| números de bracket); agotadas, intercambios entre S1 y S2 originales, ordenados por: menos jugadores intercambiados; menor diferencia entre la suma de números que suben a S1 y la que baja a S2; mayor número más alto que baja de S1; menor número más bajo que sube de S2. Tras cada intercambio, transposiciones de nuevo.
- Heterogéneo: primero todas las alternativas del resto; luego la siguiente transposición de S2 (nueva parte MDP); luego, si hay Limbo, el siguiente conjunto de MDP emparejables (válido si el Limbo cumple C7; ordenados por el menor número de bracket diferente).
- Sin perfecto: el mejor candidato (C5 y después C6…C21 por prioridad); a igualdad, el generado antes.

**Colores** (por pareja, primera regla que decide): 1) dar ambas preferencias; 2) dar la más fuerte (si ambas absolutas, a la mayor diferencia de color); 3) alternar respecto a la última ronda en que tuvieron colores distintos (historias alineadas a la derecha); 4) la preferencia del mejor clasificado; 5) si el mejor clasificado tiene TPN impar, el color inicial (sorteado antes de la ronda 1); si par, el contrario.

**PAB.** Va al único jugador que baja del último bracket, cumpliendo C2, con la menor puntuación posible (C5) y, a igualdad, el menor número de partidas no jugadas (C9). Sin rival ni color; vale una victoria salvo bases.

## Cómo cuenta cada resultado
| Resultado | Puntos | ¿Jugada? (color, C1) | Downfloat | Categoría C.07 art. 16 |
|---|---|---|---|---|
| 1-0 / 0-1 / ½-½ | victoria / derrota / tablas | sí | si puntuaciones distintas | — |
| `+--` / `--+` incomparecencia | victoria al presente, 0 al ausente | no (pueden volver a cruzarse) | el ganador | 2 (gana) / 4 (pierde, VUR) |
| `-/-` doble incomparecencia | 0 y 0 | no | no | 4 (VUR) |
| PAB (`pab`) | `points.bye` (victoria por defecto) | no | sí | 1 |
| Bye completo (`full`) | victoria | no; bloquea PAB (C2) | sí | 1 |
| Bye de medio punto (`half`) | tablas | no | sí si tablas > derrota | 3 o 5 (VUR) |
| Bye de cero (`zero`), ausencia, rondas tras retirarse | 0 | no | no | 3 o 5 (VUR) |

## C.07 · Desempates (versión 2026-03-01)
- **Encuentro directo (DE, art. 6):** mini-tabla con las partidas entre los empatados (sin incomparecencias); si dos se vieron varias veces, la media. Si no se han enfrentado todos, solo decide el que queda primero pase lo que pase en las partidas no jugadas (6.3), y se repite.
- **WIN (7.1):** rondas con puntos de victoria, jugadas o no (cuenta PAB, bye completo e incomparecencia ganada). **WON (7.2):** solo partidas ganadas sobre el tablero. **BPG (7.3):** partidas jugadas con negras.
- **Progresivo (PS, 7.5):** suma de la puntuación acumulada tras cada ronda.
- **Buchholz (8.1):** suma de las puntuaciones (ajustadas) de los rivales. Corte 1 quita la menor; Mediana 1 quita la menor y la mayor.
- **Sonneborn-Berger (9.1):** suma de puntuación (ajustada) del rival × resultado obtenido contra él (1, ½, 0).
- **Rondas no jugadas (art. 16, suizos):** VUR = bye solicitado (½ o 0, incluidas las rondas tras retirarse) o derrota por incomparecencia. Categorías: 1 PAB o bye completo; 2 victoria por incomparecencia; 3 bye solicitado seguido de alguna ronda que no es VUR; 4 derrota por incomparecencia; 5 bye solicitado seguido solo de VUR o en la última ronda. *Puntuación ajustada* de un rival: categorías 1–4 con su resultado y la 5 como tablas. Rondas no jugadas propias: rival ficticio con la puntuación del propio jugador, limitada a la puntuación ajustada del rival previsto (categorías 2 y 4) o a tablas × número de rondas (1, 3, 5). Con Corte 1 se quita primero la menor aportación de un VUR (art. 16.5).
- **Puntos estándar (STD, 7.7):** es un desempate propio, no una conversión. Por ronda vale 1 si el jugador logra más puntos que su rival previsto (o, sin jugar, más que unas tablas), ½ si logra los mismos y 0 si logra menos. Con 3/1/0 da 1/½/0. Comprobado en el texto del 2026-03-01: ningún artículo obliga a calcular Buchholz, SB u otros desempates en 1/½/0 cuando la puntuación es otra. Todos hablan de «puntos otorgados» (arts. 7.1, 8.1, 9.1 y 16.3–16.4).

### Cómo aplica el motor una puntuación distinta de 1/½/0 (p. ej. 3/1/0)
- La clasificación principal y todos los desempates usan los puntos configurados, como dice el texto. Quien quiera la escala 1/½/0 añade `standardPoints` a la lista de desempates.
- Buchholz (y Corte 1 y Mediana): suma de las puntuaciones ajustadas de los rivales, en puntos configurados. El tope del rival ficticio es «puntos de tablas × rondas» (16.4.2) o la puntuación ajustada del rival previsto (16.4.1). Una ronda de categoría 5 cuenta como tablas configuradas (16.3.2).
- Sonneborn-Berger: puntuación del rival × puntos obtenidos contra él, ambos configurados. Con 3/1/0 una victoria pesa 3 y unas tablas 1. Es lo que dice 9.1, aunque cambia la proporción respecto a 1/½/0.
- WIN (7.1): rondas en que se obtienen tantos puntos como una victoria. Un PAB configurado como tablas no cuenta.
- Encuentro directo y progresivo: puntos configurados.
- STD con doble incomparecencia: ambos quedan con 0, que es «igual que el rival previsto», así que vale ½. Es la lectura literal.

## Interpretaciones tomadas por el motor (no explícitas en el texto)
- «Perfecto» = vector de criterios igual al mínimo teórico; el resultado equivale a «el primer candidato, en el orden de generación, con el vector lexicográficamente mínimo (C4, C5, C6…C21)».
- Si no existe candidato con MaxPairs parejas que cumpla C4, se aceptan menos parejas (C6 lo penaliza).
- C3 solo prohíbe el cruce cuando ambos son no-topscorers.
- C8 se mide como el mejor (C5, C6, C7) alcanzable en el bracket siguiente con esos MDP.
- C9 solo se aplica en el último bracket (el que entrega el PAB).
- C13 cuenta preferencias fuertes y absolutas no concedidas.
- C18–C21: los MDP emparejados cuentan su diferencia con el rival; los MDP que vuelven a bajar (Limbo) cuentan su diferencia con la puntuación del grupo siguiente. Así lo hace bbpPairings (comprobado con issue_7, ronda 14).
- Liga con número impar: el descanso se registra como `bye: 'zero'` (0 puntos, no es PAB).
- Sin `totalRounds` no hay topscorers (no se sabe cuál es la última ronda).

## Implementación (resumen)
- `swissPair` devuelve `{ n, pairings, warnings }` (+ `secondLeg` con `twoGames`). Solo `method: 'dutch'`; Dubov, Burstein y Lim lanzan «no disponible» porque no están implementados ni verificados.
- Por bracket: (1) elige los MDP que bajan minimizando (C5, C6, C7) con emparejamiento máximo de Edmonds, filtrados por C8 (o C9 en el último); (2) búsqueda en el orden de generación con poda por cotas. Si supera 20 000 nodos pasa a un método exacto: emparejamiento de peso máximo para el óptimo del resto, división S1/S2 y fijado lexicográfico de rivales. Si aun así supera 400 000 nodos, devuelve el mejor hallado y un aviso en `warnings`.

## Verificación (ejecutada el 2026-11-28, `node test/torneos-engine.test.js`)
- bbpPairings (texto, Apache-2.0, ver `test/fixtures/bbp/NOTICE.txt`): dutch_2025_C5, dutch_2025_C9 e issue_7 coinciden; en issue_7 (60 jugadores) se re-emparejan las 15 rondas idénticas. issue_15 se descartó: es un caso de Burstein.
- Referencia por fuerza bruta (`test/torneos-reference.js`, ≤ 10 jugadores, sin código compartido con swiss.js): 1044 rondas con la búsqueda normal y 502 forzando el método exacto, 0 discrepancias (colores incluidos). En una prueba más larga fuera del test: 1500 torneos / 6309 rondas y 800 / 3379 rondas, 0 discrepancias.
- Desempates con 3/1/0 (PAB, incomparecencias, bye de ½ y de 0) comprobados con valores calculados a mano.
- Simulaciones de 6 a 60 jugadores con retiradas: validador sin errores, sin avisos, diferencia de color ≤ 2, un PAB por jugador, 60 × 9 rondas en ~160 ms.

## No cubierto
- Dubov, Burstein, Lim; emparejamientos acelerados; altas tardías (renumeración de TPN); doble KO sin final de reset; desempates de C.07 no pedidos (BWG, REP, AOB, Fore Buchholz, Koya, los de rating).
- Con muchos MDP en un mismo bracket la búsqueda exacta puede agotar el presupuesto (aviso, sin garantía de óptimo). No observado en las pruebas.
