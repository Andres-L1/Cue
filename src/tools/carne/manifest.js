// Datos que muestra el launcher. Sin funciones: se envían tal cual a la interfaz.
module.exports = {
  id: 'carne',
  name: 'Carnet',
  tagline: 'Sácate el carnet de coche y llega a cada torneo.',
  description:
    'Prepara el teórico del permiso B a tu ritmo para poder desplazarte por tu cuenta a torneos, clases y eventos. ' +
    'Aprende por temas con tarjetas cortas, practica con tests explicados y mide tu nivel con simulacros como el examen real.',
  features: [
    'Ruta de 14 temas con tarjetas y test por tema',
    'Tests con la explicación de cada respuesta',
    'Simulacro de 30 preguntas en 30 minutos, aprobado con 3 fallos',
    'Catálogo de señales y juego para reconocerlas',
    'Repaso espaciado de fallos y progreso, todo guardado solo en tu ordenador',
  ],
  roles: ['admin'],
  shortcuts: [],
  icon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v2H3z"/><path d="M5 11h14" stroke="#ee7b30"/>' +
    '<circle cx="7.5" cy="18.5" r="1.5"/><circle cx="16.5" cy="18.5" r="1.5"/></svg>',
  preview:
    '<svg viewBox="0 0 160 120" width="320" height="240" aria-hidden="true" font-family="DM Sans, sans-serif">' +
    '<rect x="2" y="2" width="156" height="116" rx="8" fill="#060607" stroke="#22252b"/>' +
    '<text x="12" y="17" font-size="5" font-weight="700" fill="#ee7b30" letter-spacing="1">SIMULACRO · 12 / 30</text>' +
    '<text x="148" y="17" font-size="6" font-weight="700" fill="#ee7b30" text-anchor="end">24:10</text>' +
    '<text x="12" y="31" font-size="7.5" font-weight="800" fill="#f2f1ec">¿Qué indica esta señal?</text>' +
    '<rect x="12" y="38" width="136" height="20" rx="4" fill="#121316" stroke="#22252b"/>' +
    '<circle cx="21" cy="48" r="4.5" fill="#181a1e" stroke="#22252b"/><text x="21" y="50" font-size="5" font-weight="800" fill="#f2f1ec" text-anchor="middle">A</text>' +
    '<text x="30" y="50" font-size="6" fill="#f2f1ec">Ceda el paso</text>' +
    '<rect x="12" y="62" width="136" height="20" rx="4" fill="rgba(111,207,151,.12)" stroke="#6fcf97"/>' +
    '<circle cx="21" cy="72" r="4.5" fill="#6fcf97"/><text x="21" y="74" font-size="5" font-weight="800" fill="#0a0a0b" text-anchor="middle">✓</text>' +
    '<text x="30" y="74" font-size="6" fill="#f2f1ec">Detención obligatoria</text>' +
    '<rect x="12" y="86" width="136" height="20" rx="4" fill="#121316" stroke="#22252b"/>' +
    '<circle cx="21" cy="96" r="4.5" fill="#181a1e" stroke="#22252b"/><text x="21" y="98" font-size="5" font-weight="800" fill="#f2f1ec" text-anchor="middle">C</text>' +
    '<text x="30" y="98" font-size="6" fill="#f2f1ec">Prohibido girar</text>' +
    '<rect x="12" y="110" width="136" height="3" rx="1.5" fill="#181a1e"/><rect x="12" y="110" width="54" height="3" rx="1.5" fill="#ee7b30"/>' +
    '</svg>',
};
