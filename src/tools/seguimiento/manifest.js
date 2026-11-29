// Datos que muestra el launcher. Sin funciones: se envían tal cual a la interfaz.
module.exports = {
  id: 'seguimiento',
  name: 'Seguimiento',
  tagline: 'Mira cómo evoluciona el ELO de tus alumnos.',
  description:
    'Reúne a tus alumnos del CRM que tienen usuario de Lichess (y los que añadas a mano) y muestra su ELO actual, ' +
    'cuánto ha cambiado en el último mes y en tres meses, y su evolución en una gráfica. Saca un informe en PDF para las familias. ' +
    'Los datos se guardan en este equipo y se pueden ver sin conexión.',
  features: [
    'Alumnos del CRM con Lichess, sin escribir nada en el CRM',
    'ELO actual y cambio a 30 y 90 días',
    'Gráfica por modalidad: bala, blitz, rápidas, clásicas y problemas',
    'Última lectura guardada para verla sin internet',
    'Informe en PDF para familias con nota del profesor',
  ],
  roles: ['profesor', 'admin'],
  shortcuts: [],
  icon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M4 4v16h16"/><path d="M7 15l4-4 3 3 5-6" stroke="#ee7b30"/><circle cx="19" cy="8" r="1.2" fill="#ee7b30" stroke="#ee7b30"/></svg>',
  preview:
    '<svg viewBox="0 0 160 120" width="320" height="240" aria-hidden="true" font-family="DM Sans, sans-serif">' +
    '<defs><linearGradient id="sgp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ee7b30" stop-opacity=".35"/><stop offset="1" stop-color="#ee7b30" stop-opacity="0"/></linearGradient></defs>' +
    '<rect x="2" y="2" width="156" height="116" rx="8" fill="#060607" stroke="#22252b"/>' +
    '<text x="12" y="18" font-size="5" font-weight="700" fill="#ee7b30" letter-spacing="1">BLITZ · ÚLTIMOS 6 MESES</text>' +
    '<text x="12" y="31" font-size="10" font-weight="800" fill="#f2f1ec">Lucía Muñoz</text>' +
    '<text x="148" y="31" font-size="10" font-weight="800" fill="#ee7b30" text-anchor="end">1486</text>' +
    '<g stroke="#22252b" stroke-width=".6"><line x1="12" y1="50" x2="148" y2="50"/><line x1="12" y1="68" x2="148" y2="68"/><line x1="12" y1="86" x2="148" y2="86"/></g>' +
    '<path d="M12 84 L28 80 L42 82 L56 72 L70 74 L86 64 L100 66 L116 56 L130 52 L148 44 L148 92 L12 92 Z" fill="url(#sgp)"/>' +
    '<path d="M12 84 L28 80 L42 82 L56 72 L70 74 L86 64 L100 66 L116 56 L130 52 L148 44" fill="none" stroke="#ee7b30" stroke-width="2" stroke-linejoin="round"/>' +
    '<circle cx="148" cy="44" r="2.6" fill="#ee7b30" stroke="#060607"/>' +
    '<rect x="12" y="98" width="42" height="13" rx="3" fill="#121316" stroke="#22252b"/><text x="33" y="107" font-size="6" font-weight="700" fill="#6fcf97" text-anchor="middle">+64 · 90 d</text>' +
    '<rect x="58" y="98" width="42" height="13" rx="3" fill="#121316" stroke="#22252b"/><text x="79" y="107" font-size="6" font-weight="700" fill="#f2f1ec" text-anchor="middle">+21 · 30 d</text>' +
    '</svg>',
};
