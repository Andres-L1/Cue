// Catálogo de señales verticales (Reglamento General de Circulación) con SVG propio, viewBox 0 0 120 120.
const SIGNS = (() => {
  const R = '#c8102e', B = '#1f5fbf', K = '#111', W = '#fff', Y = '#f2c200', G = '#888';
  const svg = (b) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' + b + '</svg>';
  const txt = (y, s, t, c, x) => '<text x="' + (x || 60) + '" y="' + y + '" font-family="Arial,sans-serif" font-weight="bold" font-size="' + s + '" text-anchor="middle" fill="' + (c || K) + '">' + t + '</text>';
  // Coloca un pictograma dibujado alrededor de (0,0) en (x,y) con escala s y giro a.
  const at = (x, y, s, b, a) => '<g transform="translate(' + x + ' ' + y + ')' + (a ? ' rotate(' + a + ')' : '') + ' scale(' + s + ')">' + b + '</g>';

  // Formas base
  const peligro = (b) => svg('<polygon points="60,6 116,108 4,108" fill="' + R + '"/><polygon points="60,24 102,100 18,100" fill="' + W + '"/>' + b);
  const ring = (b) => svg('<circle cx="60" cy="60" r="54" fill="' + R + '"/><circle cx="60" cy="60" r="42" fill="' + W + '"/>' + (b || ''));
  const blueC = (b) => svg('<circle cx="60" cy="60" r="54" fill="' + B + '" stroke="' + W + '" stroke-width="2"/>' + b);
  const panel = (b) => svg('<rect x="8" y="8" width="104" height="104" rx="8" fill="' + B + '" stroke="' + W + '" stroke-width="3"/>' + b);
  const diag = '<line x1="31" y1="31" x2="89" y2="89" stroke="' + R + '" stroke-width="10"/>';
  const lines = (n, len, w, c) => {
    let s = '';
    for (let i = 0; i < n; i++) {
      const k = (i - (n - 1) / 2) * 6 * 0.707, d = len * 0.707;
      s += '<line x1="' + (60 + k - d).toFixed(1) + '" y1="' + (60 + k + d).toFixed(1) + '" x2="' + (60 + k + d).toFixed(1) + '" y2="' + (60 + k - d).toFixed(1) + '" stroke="' + (c || K) + '" stroke-width="' + w + '"/>';
    }
    return s;
  };
  const endRing = (b) => svg('<circle cx="60" cy="60" r="54" fill="' + W + '" stroke="' + G + '" stroke-width="3"/>' + (b || '') + lines(5, 38, 2.5));
  const OCT = '40,6 80,6 114,40 114,80 80,114 40,114 6,80 6,40';
  const DIAM = (inner) => svg('<polygon points="60,4 116,60 60,116 4,60" fill="' + W + '" stroke="#333" stroke-width="2"/><polygon points="60,20 100,60 60,100 20,60" fill="' + Y + '"/>' + (inner || ''));

  // Pictogramas centrados en (0,0)
  const person = (c) => '<g fill="' + c + '" stroke="' + c + '" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"><circle cx="0" cy="0" r="9" stroke="none"/><path d="M0 16 L-6 46 M-2 22 L-18 36 M-2 22 L14 34 M-6 46 L-18 72 M-6 46 L8 72" fill="none"/></g>';
  const car = (c) => '<g fill="' + c + '"><rect x="-30" y="-4" width="60" height="16" rx="4"/><path d="M-18 -4 L-10 -16 H12 L20 -4 Z"/><circle cx="-16" cy="14" r="6"/><circle cx="16" cy="14" r="6"/></g>';
  const carFront = (c) => '<g fill="' + c + '"><rect x="-16" y="-6" width="32" height="16" rx="3"/><path d="M-12 -6 L-8 -18 H8 L12 -6 Z"/><rect x="-15" y="10" width="7" height="7"/><rect x="8" y="10" width="7" height="7"/></g>';
  const truck = (c) => '<g fill="' + c + '"><rect x="-32" y="-20" width="40" height="30"/><path d="M10 -10 H22 L32 0 V10 H10 Z"/><circle cx="-20" cy="14" r="6"/><circle cx="22" cy="14" r="6"/></g>';
  const moto = (c) => '<g stroke="' + c + '" stroke-width="4" fill="none" stroke-linecap="round"><circle cx="-16" cy="6" r="8"/><circle cx="16" cy="6" r="8"/><path d="M-16 6 L-4 -6 H8 L16 6 M8 -6 L12 -14"/><rect x="-6" y="-12" width="12" height="3" fill="' + c + '"/></g>';
  const bike = (c) => '<g stroke="' + c + '" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="-20" cy="8" r="12"/><circle cx="20" cy="8" r="12"/><path d="M-20 8 L-8 -12 L14 -12 L20 8 M-8 -12 L0 8 L14 -12 M-20 8 L0 8 M-12 -20 H-2 M14 -12 L12 -20 H20"/></g>';
  const bus = '<rect x="30" y="38" width="60" height="38" rx="6" fill="' + W + '"/><rect x="36" y="44" width="14" height="12" fill="' + B + '"/><rect x="53" y="44" width="14" height="12" fill="' + B + '"/><rect x="70" y="44" width="14" height="12" fill="' + B + '"/><circle cx="44" cy="80" r="6" fill="' + W + '" stroke="' + B + '" stroke-width="2"/><circle cx="76" cy="80" r="6" fill="' + W + '" stroke="' + B + '" stroke-width="2"/>';
  const deer = '<g fill="' + K + '" stroke="' + K + '" stroke-linecap="round"><ellipse cx="0" cy="0" rx="18" ry="8" stroke="none"/><path d="M-12 4 V22 M-6 4 V22 M10 4 V22 M15 4 V22" stroke-width="4"/><path d="M14 -4 L22 -18" stroke-width="6"/><ellipse cx="26" cy="-20" rx="6" ry="4" stroke="none"/><path d="M22 -22 L18 -34 M20 -28 L13 -30 M25 -23 L29 -35 M27 -29 L34 -31" stroke-width="2.5" fill="none"/></g>';
  const train = '<g fill="' + K + '"><rect x="-26" y="-8" width="36" height="18"/><rect x="10" y="-20" width="18" height="30"/><rect x="-20" y="-20" width="8" height="12"/><circle cx="-16" cy="14" r="5"/><circle cx="0" cy="14" r="5"/><circle cx="18" cy="14" r="5"/><polygon points="-26,6 -34,16 -26,16"/></g>';
  const ARROW = '0,-34 20,-10 7,-10 7,34 -7,34 -7,-10 -20,-10';
  const arrow = (c) => '<polygon points="' + ARROW + '" fill="' + c + '"/>';
  const turn = (c) => '<path d="M-10 34 V-4 Q-10 -14 0 -14 H12" stroke="' + c + '" stroke-width="12" fill="none"/><polygon points="12,-30 32,-14 12,2" fill="' + c + '"/>';
  const uturn = '<path d="M14 34 V-6 A14 14 0 0 0 -14 -6 V12" stroke="' + K + '" stroke-width="10" fill="none"/><polygon points="-26,10 -2,10 -14,28" fill="' + K + '"/>';
  const roads = '<polygon points="22,104 48,104 56,52 52,52" fill="' + W + '"/><polygon points="72,104 98,104 68,52 64,52" fill="' + W + '"/>';

  const S = (c, code, name, m, s) => ({ c, code, name, m, svg: s });
  return [
    // PRIORIDAD
    S('prioridad', 'R-1', 'Ceda el paso', 'Debes ceder el paso en la próxima intersección a los vehículos que circulen por la vía a la que te aproximas. No es obligatorio detenerse si no viene nadie.',
      svg('<polygon points="6,12 114,12 60,110" fill="' + R + '"/><polygon points="26,24 94,24 60,88" fill="' + W + '"/>')),
    S('prioridad', 'R-2', 'STOP', 'Detención obligatoria en la línea de detención y ceder el paso a los vehículos de la vía a la que te aproximas.',
      svg('<polygon points="' + OCT + '" fill="' + R + '" stroke="' + W + '" stroke-width="4"/>' + txt(71, 30, 'STOP', W))),
    S('prioridad', 'R-3', 'Calzada con prioridad', 'Indica que circulas por una calzada con prioridad: los vehículos de las vías que la cruzan deben cederte el paso.', DIAM()),
    S('prioridad', 'R-4', 'Fin de prioridad', 'Fin de la calzada con prioridad: a partir de aquí vuelven a aplicarse las normas generales de prioridad.', DIAM(lines(5, 32, 3))),
    S('prioridad', 'R-5', 'Prioridad en sentido contrario', 'Paso estrecho: debes ceder el paso a los vehículos que vienen en sentido contrario.',
      ring(at(46, 60, 0.7, arrow(R)) + at(74, 60, 0.9, arrow(K), 180))),
    S('prioridad', 'R-6', 'Prioridad respecto al sentido contrario', 'Paso estrecho en el que tienes prioridad sobre los vehículos que vienen en sentido contrario.',
      panel(at(46, 60, 1, arrow(W)) + at(76, 60, 0.7, arrow(R), 180))),
    S('prioridad', 'P-1', 'Intersección con prioridad', 'Peligro por la proximidad de una intersección con una vía cuyos usuarios deben cederte el paso.',
      peligro('<rect x="54" y="44" width="12" height="52" fill="' + K + '"/><rect x="38" y="68" width="44" height="6" fill="' + K + '"/>')),
    S('prioridad', 'P-2', 'Intersección con prioridad a la derecha', 'Próxima intersección donde rige la regla general: debes ceder el paso a los vehículos que se acerquen por tu derecha.',
      peligro('<path d="M44 56 L76 92 M76 56 L44 92" stroke="' + K + '" stroke-width="9"/>')),

    // PELIGRO
    S('peligro', 'P-3', 'Semáforos', 'Peligro por la proximidad de una intersección o tramo regulado por semáforos.',
      peligro('<rect x="50" y="44" width="20" height="52" rx="4" fill="' + K + '"/><circle cx="60" cy="55" r="6" fill="' + R + '"/><circle cx="60" cy="70" r="6" fill="' + Y + '"/><circle cx="60" cy="85" r="6" fill="#1a9b3c"/>')),
    S('peligro', 'P-8', 'Paso a nivel sin barreras', 'Peligro por la proximidad de un paso a nivel sin barreras ni semibarreras: extrema la precaución y asegúrate de que no se acerca ningún tren.',
      peligro(at(62, 78, 0.85, train))),
    S('peligro', 'P-13a', 'Curva peligrosa hacia la derecha', 'Peligro por la proximidad de una curva peligrosa hacia la derecha: reduce la velocidad.',
      peligro('<path d="M50 96 V74 Q50 54 74 52" stroke="' + K + '" stroke-width="10" fill="none"/>')),
    S('peligro', 'P-15a', 'Resalto', 'Peligro por un resalto (badén elevado) en la calzada: reduce la velocidad.',
      peligro('<path d="M28 94 V90 H44 Q60 62 76 90 H92 V94 Z" fill="' + K + '"/>')),
    S('peligro', 'P-17', 'Estrechamiento de calzada', 'Peligro porque la calzada se estrecha por ambos lados.',
      peligro('<path d="M44 98 V82 L52 70 V52 M76 98 V82 L68 70 V52" stroke="' + K + '" stroke-width="6" fill="none"/>')),
    S('peligro', 'P-18', 'Obras', 'Peligro por obras en la vía: reduce la velocidad y presta atención a operarios y señalización provisional.',
      peligro(at(52, 50, 0.5, person(K)) + '<path d="M60 64 L76 88" stroke="' + K + '" stroke-width="4"/><polygon points="70,96 82,84 94,96" fill="' + K + '"/>')),
    S('peligro', 'P-19', 'Pavimento deslizante', 'Peligro porque la calzada puede ser muy deslizante: modera la velocidad y evita maniobras bruscas.',
      peligro(at(60, 60, 0.8, carFront(K), -12) + '<path d="M50 96 Q44 88 52 82 Q58 77 52 72 M70 96 Q64 88 72 82 Q78 77 72 72" stroke="' + K + '" stroke-width="3" fill="none"/>')),
    S('peligro', 'P-20', 'Peatones', 'Peligro por la proximidad de un paso para peatones o zona frecuentada por peatones.',
      peligro(at(60, 46, 0.5, person(K)) + '<rect x="34" y="90" width="8" height="5" fill="' + K + '"/><rect x="48" y="90" width="8" height="5" fill="' + K + '"/><rect x="62" y="90" width="8" height="5" fill="' + K + '"/><rect x="76" y="90" width="8" height="5" fill="' + K + '"/>')),
    S('peligro', 'P-21', 'Niños', 'Peligro por la proximidad de un lugar frecuentado por niños (colegios, parques): extrema la precaución.',
      peligro(at(50, 50, 0.52, person(K)) + at(72, 62, 0.4, person(K)))),
    S('peligro', 'P-22', 'Ciclistas', 'Peligro porque ciclistas pueden salir a la vía o circular por ella.',
      peligro(at(60, 78, 0.85, bike(K)))),
    S('peligro', 'P-24', 'Paso de animales en libertad', 'Peligro por la posible presencia de animales salvajes en la calzada.',
      peligro(at(56, 80, 0.75, deer))),
    S('peligro', 'P-25', 'Circulación en los dos sentidos', 'Peligro: el tramo pasa a tener circulación en ambos sentidos.',
      peligro(at(70, 76, 0.55, arrow(K)) + at(50, 76, 0.55, arrow(K), 180))),
    S('peligro', 'P-50', 'Otros peligros', 'Advierte de un peligro distinto de los señalados por otras señales; suele llevar un panel que lo explica.',
      peligro('<rect x="55" y="46" width="10" height="32" rx="3" fill="' + K + '"/><circle cx="60" cy="89" r="5" fill="' + K + '"/>')),

    // PROHIBICIÓN
    S('prohibicion', 'R-100', 'Circulación prohibida', 'Prohibida la circulación de toda clase de vehículos en ambos sentidos.', ring()),
    S('prohibicion', 'R-101', 'Entrada prohibida', 'Prohibido el acceso a toda clase de vehículos (vía en sentido contrario).',
      svg('<circle cx="60" cy="60" r="54" fill="' + R + '"/><rect x="24" y="52" width="72" height="16" fill="' + W + '"/>')),
    S('prohibicion', 'R-102', 'Entrada prohibida a vehículos de motor', 'Prohibido el acceso a vehículos de motor.',
      ring(at(60, 46, 0.75, car(K)) + at(60, 80, 0.8, moto(K)))),
    S('prohibicion', 'R-106', 'Entrada prohibida a camiones', 'Prohibido el acceso a vehículos destinados al transporte de mercancías.',
      ring(at(58, 62, 0.85, truck(K)))),
    S('prohibicion', 'R-114', 'Entrada prohibida a ciclos', 'Prohibido el acceso a ciclos (bicicletas).',
      ring(at(60, 60, 0.85, bike(K)))),
    S('prohibicion', 'R-301', 'Velocidad máxima 30', 'Prohibido circular a más de 30 km/h a partir de la señal.', ring(txt(75, 42, '30'))),
    S('prohibicion', 'R-301', 'Velocidad máxima 50', 'Prohibido circular a más de 50 km/h a partir de la señal.', ring(txt(75, 42, '50'))),
    S('prohibicion', 'R-301', 'Velocidad máxima 80', 'Prohibido circular a más de 80 km/h a partir de la señal.', ring(txt(75, 42, '80'))),
    S('prohibicion', 'R-301', 'Velocidad máxima 120', 'Prohibido circular a más de 120 km/h a partir de la señal.', ring(txt(73, 36, '120'))),
    S('prohibicion', 'R-302', 'Giro a la derecha prohibido', 'Prohibido girar a la derecha en la próxima intersección.',
      ring(at(58, 62, 0.95, turn(K)) + diag)),
    S('prohibicion', 'R-303', 'Giro a la izquierda prohibido', 'Prohibido girar a la izquierda en la próxima intersección.',
      ring('<g transform="translate(62 62) scale(-0.95 0.95)">' + turn(K) + '</g>' + diag)),
    S('prohibicion', 'R-304', 'Media vuelta prohibida', 'Prohibido cambiar de sentido (dar media vuelta).',
      ring(at(60, 58, 0.95, uturn) + diag)),
    S('prohibicion', 'R-305', 'Adelantamiento prohibido', 'Prohibido adelantar a vehículos de motor que no sean motocicletas de dos ruedas, desde la señal hasta la próxima intersección o señal de fin.',
      ring(at(42, 60, 0.85, carFront(R)) + at(78, 60, 0.85, carFront(K)))),
    S('prohibicion', 'R-307', 'Parada y estacionamiento prohibidos', 'Prohibido parar y estacionar en el lado de la calzada donde está la señal.',
      svg('<circle cx="60" cy="60" r="54" fill="' + R + '"/><circle cx="60" cy="60" r="42" fill="' + B + '"/>' + diag + '<line x1="89" y1="31" x2="31" y2="89" stroke="' + R + '" stroke-width="10"/>')),
    S('prohibicion', 'R-308', 'Estacionamiento prohibido', 'Prohibido estacionar en el lado de la calzada donde está la señal; la parada sí está permitida.',
      svg('<circle cx="60" cy="60" r="54" fill="' + R + '"/><circle cx="60" cy="60" r="42" fill="' + B + '"/>' + diag)),
    S('prohibicion', 'R-500', 'Fin de prohibiciones', 'Fin de todas las prohibiciones específicas señalizadas anteriormente para vehículos en movimiento.', endRing()),
    S('prohibicion', 'R-501', 'Fin de la limitación de velocidad', 'Termina la limitación de velocidad señalizada antes; rige de nuevo la velocidad genérica de la vía.',
      endRing(txt(75, 42, '80', '#999'))),

    // OBLIGACIÓN
    S('obligacion', 'R-400', 'Sentido obligatorio recto', 'Obligatorio seguir de frente en el sentido de la flecha.', blueC(at(60, 60, 1.05, arrow(W)))),
    S('obligacion', 'R-400', 'Sentido obligatorio a la derecha', 'Obligatorio circular en el sentido indicado por la flecha (a la derecha).', blueC(at(60, 60, 1.05, arrow(W), 90))),
    S('obligacion', 'R-401a', 'Paso obligatorio por la derecha', 'Obligatorio pasar por el lado derecho de la señal (por ejemplo, de una isleta).', blueC(at(60, 60, 1.05, arrow(W), 135))),
    S('obligacion', 'R-402', 'Intersección de sentido giratorio obligatorio', 'Obligatorio circular por la glorieta en el sentido de las flechas; los que están dentro tienen prioridad.',
      blueC([0, 120, 240].map((a) => at(60, 60, 1, '<path d="M26 0 A26 26 0 0 0 0 -26" stroke="' + W + '" stroke-width="8" fill="none"/><polygon points="-12,-26 2,-38 2,-14" fill="' + W + '"/>', a)).join(''))),
    S('obligacion', 'R-403', 'Únicas direcciones permitidas: recto y derecha', 'En la próxima intersección solo puedes seguir de frente o girar a la derecha.',
      blueC('<path d="M54 96 V40" stroke="' + W + '" stroke-width="12"/><polygon points="54,18 72,42 36,42" fill="' + W + '"/><path d="M54 74 Q54 62 68 62 H72" stroke="' + W + '" stroke-width="12" fill="none"/><polygon points="72,46 92,62 72,78" fill="' + W + '"/>')),
    S('obligacion', 'R-407', 'Vía reservada para ciclos', 'Vía ciclista: obligatoria para los ciclos y prohibida para el resto de vehículos.', blueC(at(60, 60, 0.95, bike(W)))),
    S('obligacion', 'R-410', 'Camino reservado para peatones', 'Vía peatonal: obligatoria para peatones y prohibida para vehículos.', blueC(at(62, 26, 0.85, person(W)))),
    S('obligacion', 'R-411', 'Velocidad mínima', 'Obligatorio circular, como mínimo, a la velocidad indicada (km/h) si las condiciones lo permiten.', blueC(txt(76, 44, '60', W))),
    S('obligacion', 'R-412', 'Cadenas para nieve', 'Obligatorio circular con cadenas para nieve u otros dispositivos autorizados.',
      blueC('<circle cx="60" cy="60" r="28" stroke="' + W + '" stroke-width="10" fill="none"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => at(60, 60, 1, '<rect x="-3" y="-38" width="6" height="18" fill="' + B + '" stroke="' + W + '" stroke-width="2"/>', a)).join(''))),
    S('obligacion', 'R-413', 'Alumbrado de corto alcance', 'Obligatorio llevar encendido el alumbrado de corto alcance (luz de cruce).',
      blueC('<path d="M56 40 Q34 40 34 58 Q34 76 56 76 Z" fill="' + W + '"/><path d="M62 46 L88 54 M62 58 L88 66 M62 70 L88 78" stroke="' + W + '" stroke-width="5"/>')),

    // INDICACIÓN
    S('indicacion', 'S-1', 'Autopista', 'Indica el principio de una autopista: rigen sus normas especiales (prohibido a peatones, ciclos, etc.).',
      panel(roads + '<rect x="16" y="40" width="88" height="10" fill="' + W + '"/><rect x="24" y="50" width="6" height="12" fill="' + W + '"/><rect x="90" y="50" width="6" height="12" fill="' + W + '"/>')),
    S('indicacion', 'S-2', 'Fin de autopista', 'Indica el final de la autopista: dejan de aplicarse sus normas especiales.',
      panel(roads + '<rect x="16" y="40" width="88" height="10" fill="' + W + '"/><line x1="22" y1="98" x2="98" y2="22" stroke="' + R + '" stroke-width="9"/>')),
    S('indicacion', 'S-1a', 'Autovía', 'Indica el principio de una autovía: rigen sus normas especiales.',
      panel(roads + at(60, 38, 0.8, carFront(W)))),
    S('indicacion', 'S-7', 'Velocidad máxima aconsejada', 'Recomienda no superar la velocidad indicada (km/h) aunque las condiciones sean favorables.', panel(txt(78, 50, '60', W))),
    S('indicacion', 'S-11', 'Calzada de sentido único', 'Indica que en la calzada se circula en un único sentido, el de la flecha.', panel(at(60, 60, 1.2, arrow(W)))),
    S('indicacion', 'S-13', 'Situación de un paso para peatones', 'Indica la ubicación de un paso para peatones.',
      panel('<polygon points="60,18 104,98 16,98" fill="' + W + '"/>' + at(62, 44, 0.48, person(K)) + '<rect x="38" y="88" width="8" height="5" fill="' + K + '"/><rect x="52" y="88" width="8" height="5" fill="' + K + '"/><rect x="66" y="88" width="8" height="5" fill="' + K + '"/>')),
    S('indicacion', 'S-15a', 'Calzada sin salida', 'Indica que la calzada no tiene salida para vehículos.',
      panel('<rect x="52" y="40" width="16" height="60" fill="' + W + '"/><rect x="30" y="24" width="60" height="16" fill="' + R + '"/>')),
    S('indicacion', 'S-17', 'Estacionamiento', 'Indica un lugar o zona habilitada para estacionar.', panel(txt(90, 80, 'P', W))),
    S('indicacion', 'S-19', 'Parada de autobuses', 'Lugar reservado para la parada de autobuses; no se puede estacionar en él.', panel(bus)),
    S('indicacion', 'S-23', 'Hospital', 'Indica la proximidad de un hospital con urgencias: evita ruidos innecesarios.', panel(txt(88, 72, 'H', W))),
    S('indicacion', 'S-30', 'Zona 30', 'Zona en la que la velocidad máxima es 30 km/h; los peatones tienen especial protección.',
      svg('<rect x="8" y="8" width="104" height="104" rx="8" fill="' + W + '" stroke="#333" stroke-width="3"/>' + txt(32, 20, 'ZONA') + '<circle cx="60" cy="72" r="32" fill="' + R + '"/><circle cx="60" cy="72" r="24" fill="' + W + '"/>' + txt(83, 30, '30'))),
    S('indicacion', 'S', 'Carril reservado para autobuses', 'Carril solo para autobuses (y los vehículos que se autoricen); el resto no debe circular por él.',
      panel('<rect x="18" y="66" width="4" height="40" fill="' + W + '"/><rect x="98" y="66" width="4" height="40" fill="' + W + '"/><rect x="58" y="70" width="4" height="12" fill="' + W + '"/><rect x="58" y="90" width="4" height="12" fill="' + W + '"/>' + txt(56, 32, 'BUS', W))),
  ];
})();
