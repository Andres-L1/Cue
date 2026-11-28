// Datos que muestra el launcher. Sin funciones: se envían tal cual a la interfaz.
module.exports = {
  id: 'torneos',
  name: 'Torneos',
  tagline: 'Organiza torneos de ajedrez de principio a fin.',
  description:
    'Crea el torneo en cuatro pasos, apunta a los jugadores y empareja cada ronda en suizo, liga o eliminatoria. ' +
    'Lleva la clasificación con desempates, la proyecta en la tele del club y saca cartel, mesas y acta en PDF. Todo se queda en este equipo.',
  features: [
    'Asistente con vista previa del cartel',
    'Suizo, liga, eliminatoria y doble eliminatoria',
    'Resultados con el teclado y desempates configurables',
    'Proyección para pantalla grande con cuenta atrás',
    'Cartel, mesas, clasificación y acta en PDF',
  ],
  roles: ['profesor', 'admin'],
  shortcuts: [],
  icon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" stroke="#ee7b30"/></svg>',
  preview:
    '<svg viewBox="0 0 160 120" width="320" height="240" aria-hidden="true" font-family="DM Sans, sans-serif">' +
    '<rect x="2" y="2" width="156" height="116" rx="8" fill="#060607" stroke="#22252b"/>' +
    '<text x="12" y="18" font-size="5" font-weight="700" fill="#ee7b30" letter-spacing="1">RONDA 3 DE 5</text>' +
    '<text x="12" y="30" font-size="10" font-weight="800" fill="#f2f1ec">Abierto de invierno</text>' +
    '<rect x="12" y="36" width="136" height="1.5" fill="#ee7b30"/>' +
    '<g font-size="5.5" fill="#f2f1ec">' +
    '<rect x="12" y="44" width="136" height="14" rx="3" fill="#121316" stroke="#22252b"/><text x="17" y="53" fill="#ee7b30" font-weight="800">1</text><text x="26" y="53">Lucía Muñoz</text><text x="80" y="53" font-weight="800">1–0</text><text x="98" y="53">Álvaro Pérez</text>' +
    '<rect x="12" y="62" width="136" height="14" rx="3" fill="#121316" stroke="#22252b"/><text x="17" y="71" fill="#ee7b30" font-weight="800">2</text><text x="26" y="71">Sofía García</text><text x="80" y="71" font-weight="800">½–½</text><text x="98" y="71">Hugo Ruiz</text>' +
    '<rect x="12" y="80" width="136" height="14" rx="3" fill="#121316" stroke="#22252b"/><text x="17" y="89" fill="#ee7b30" font-weight="800">3</text><text x="26" y="89">Noemí Sáez</text><text x="82" y="89" fill="#9a9ca3">· ·</text><text x="98" y="89">Íñigo Gil</text>' +
    '</g>' +
    '<rect x="112" y="99" width="36" height="13" rx="3" fill="#121316" stroke="#ee7b30"/><text x="130" y="108" font-size="7" font-weight="800" fill="#ee7b30" text-anchor="middle">12:40</text>' +
    '</svg>',
};
