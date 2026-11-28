// Torneos · motor: punto de entrada. En Node reexporta los módulos; en el navegador, cargar antes (en este orden)
// common.js, matching.js, swiss.js, scoring.js, roundrobin.js, knockout.js y validate.js.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const mods = isNode
    ? [require('./common.js'), require('./swiss.js'), require('./scoring.js'), require('./roundrobin.js'), require('./knockout.js'), require('./validate.js')]
    : [root.TorneosCommon, root.TorneosSwiss, root.TorneosScoring, root.TorneosRoundRobin, root.TorneosKnockout, root.TorneosValidate];
  const api = Object.assign({}, ...mods);
  if (isNode) module.exports = api;
  else root.TorneosEngine = api;
})(this);
