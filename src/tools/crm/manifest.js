// Datos que muestra el launcher. Sin funciones: se envían tal cual a la interfaz.
module.exports = {
  id: 'crm',
  name: 'CRM',
  tagline: 'Tus alumnos, clases y cobros, en un solo panel.',
  description:
    'Lleva la ficha de cada alumno, la agenda de clases, los bonos y el saldo, las tareas y los recordatorios. ' +
    'Todo se guarda solo en este equipo, con copias de seguridad, y saca informes en PDF.',
  features: [
    'Cuadro de mando con clases, ingresos y avisos',
    'Agenda semanal y mensual',
    'Fichas con nivel, objetivos y notas de progreso',
    'Bonos y saldo de clases por alumno',
    'Informes en PDF y copia de seguridad local',
  ],
  roles: ['profesor', 'admin'],
  shortcuts: [],
  icon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M8 14h3M8 17h6" stroke="#ee7b30"/></svg>',
  preview:
    '<svg viewBox="0 0 160 120" width="320" height="240" aria-hidden="true" font-family="DM Sans, sans-serif">' +
    '<rect x="2" y="2" width="156" height="116" rx="8" fill="#060607" stroke="#22252b"/>' +
    '<rect x="2" y="2" width="34" height="116" rx="8" fill="#121316"/>' +
    '<g fill="#454c58"><rect x="9" y="14" width="20" height="4" rx="2" fill="#ee7b30"/><rect x="9" y="26" width="20" height="4" rx="2"/>' +
    '<rect x="9" y="38" width="20" height="4" rx="2"/><rect x="9" y="50" width="20" height="4" rx="2"/><rect x="9" y="62" width="20" height="4" rx="2"/></g>' +
    '<g font-size="5" fill="#9a9ca3"><text x="44" y="18">Alumnos</text><text x="76" y="18">Ingresos</text><text x="128" y="18">Hoy</text></g>' +
    '<g font-size="12" font-weight="800" fill="#f2f1ec"><text x="44" y="32">24</text><text x="76" y="32">860 €</text><text x="128" y="32">3</text></g>' +
    '<rect x="44" y="42" width="106" height="68" rx="5" fill="#121316" stroke="#22252b"/>' +
    '<g font-size="5.5" fill="#f2f1ec"><text x="51" y="55">Lucía Muñoz</text><text x="51" y="70">Álvaro Pérez</text><text x="51" y="85">Sofía García</text><text x="51" y="100">Hugo Ruiz</text></g>' +
    '<g font-size="5" fill="#9a9ca3" text-anchor="end"><text x="143" y="55">16:00</text><text x="143" y="70">17:30</text><text x="143" y="100">19:00</text></g>' +
    '<text x="143" y="85" font-size="5" font-weight="700" fill="#e11d2e" text-anchor="end">saldo 0</text>' +
    '</svg>',
};
