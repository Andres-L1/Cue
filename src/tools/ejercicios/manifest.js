// Datos que muestra el launcher. Sin funciones: se envían tal cual a la interfaz.
module.exports = {
  id: 'ejercicios',
  name: 'Ejercicios',
  tagline: 'Fichas de problemas listas para imprimir.',
  description:
    'Elige temas y nivel, y Ejercicios monta una ficha A4 con tableros, turno y hueco para la respuesta, con las soluciones en una página aparte. ' +
    'La base de problemas se descarga una vez (opcional) y desde entonces funciona sin conexión.',
  features: [
    'Problemas de Lichess filtrados por calidad',
    'Temas en español: mates, horquillas, clavadas, finales…',
    'Cinco niveles por ELO o rango libre',
    'No repite problemas ya usados en otras fichas',
    'Ficha y soluciones en PDF con el estilo de Chedex',
  ],
  roles: ['profesor', 'admin'],
  shortcuts: [],
  icon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h3v3H8zM13 10h3v3h-3zM8 13h3v3H8z" stroke="#ee7b30"/></svg>',
  preview:
    '<svg viewBox="0 0 160 120" width="320" height="240" aria-hidden="true" font-family="DM Sans, sans-serif">' +
    '<rect x="2" y="2" width="156" height="116" rx="8" fill="#060607" stroke="#22252b"/>' +
    '<rect x="22" y="10" width="116" height="104" rx="4" fill="#f2f1ec"/>' +
    '<rect x="28" y="16" width="104" height="14" rx="3" fill="#0a0a0b"/><rect x="28" y="29" width="104" height="1.5" fill="#ee7b30"/>' +
    '<text x="33" y="25.5" font-size="6" font-weight="800" fill="#f2f1ec">Mates en 2</text>' +
    '<g>' +
    [0, 1, 2].map((c) => [0, 1].map((r) => {
      const x = 30 + c * 34, y = 38 + r * 38;
      let sq = `<rect x="${x}" y="${y}" width="28" height="28" fill="#f1e9dc"/>`;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) sq += `<rect x="${x + i * 7}" y="${y + j * 7}" width="7" height="7" fill="#c99b74"/>`;
      return `<rect x="${x}" y="${y - 6}" width="5" height="4" rx="1" fill="#ee7b30"/>${sq}`;
    }).join('')).join('') +
    '</g></svg>',
};
