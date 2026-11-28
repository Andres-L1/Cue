// Torneos · motor: emparejamiento máximo en grafos generales (Edmonds, flores). Lo usa el suizo para C4/C5.
(function (root) {
  // adj: listas de vecinos (índices 0..n-1). match: emparejamiento inicial opcional (se respeta y se amplía).
  // Devuelve { match, size, outer(root) }: outer(v) marca los vértices alcanzables por caminos alternos pares desde v
  // (con un único vértice libre, son justo los que pueden quedarse libres en algún emparejamiento máximo).
  function maxMatching(n, adj, initial) {
    const match = initial ? initial.slice() : new Array(n).fill(-1);
    const p = new Array(n), base = new Array(n), used = new Array(n), mark = new Array(n), seen = new Array(n);

    function lca(a, b) {
      seen.fill(false);
      for (;;) { a = base[a]; seen[a] = true; if (match[a] === -1) break; a = p[match[a]]; }
      for (;;) { b = base[b]; if (seen[b]) return b; b = p[match[b]]; }
    }
    function markPath(v, b, child) {
      while (base[v] !== b) {
        mark[base[v]] = mark[base[match[v]]] = true;
        p[v] = child; child = match[v]; v = p[match[v]];
      }
    }
    function findPath(rootV) {
      used.fill(false); p.fill(-1);
      for (let i = 0; i < n; i++) base[i] = i;
      used[rootV] = true;
      const q = [rootV];
      for (let qh = 0; qh < q.length; qh++) {
        const v = q[qh];
        for (const to of adj[v]) {
          if (base[v] === base[to] || match[v] === to) continue;
          if (to === rootV || (match[to] !== -1 && p[match[to]] !== -1)) {
            const cb = lca(v, to);
            mark.fill(false);
            markPath(v, cb, to); markPath(to, cb, v);
            for (let i = 0; i < n; i++) if (mark[base[i]]) { base[i] = cb; if (!used[i]) { used[i] = true; q.push(i); } }
          } else if (p[to] === -1) {
            p[to] = v;
            if (match[to] === -1) return to;
            used[match[to]] = true; q.push(match[to]);
          }
        }
      }
      return -1;
    }
    for (let v = 0; v < n; v++) {
      if (match[v] !== -1) continue;
      let u = findPath(v);
      while (u !== -1) { const pu = p[u], nx = match[pu]; match[u] = pu; match[pu] = u; u = nx; }
    }
    let size = 0;
    for (let v = 0; v < n; v++) if (match[v] > v) size++;
    return {
      match, size,
      outer(v) { if (match[v] !== -1) return null; findPath(v); return used.slice(); },
    };
  }

  // Emparejamiento de peso máximo (Edmonds con duales, O(n³); estructura del algoritmo de J. van Rantwijk).
  // edges: [[i, j, peso entero]]; maxCard: entre los de cardinalidad máxima. Devuelve mate[v] (−1 si libre).
  function maxWeightMatching(nvertex, edges, maxCard) {
    const mateOut = new Array(nvertex).fill(-1);
    if (!edges.length) return mateOut;
    const n = nvertex, nedge = edges.length;
    const wrap = (arr, j) => arr[((j % arr.length) + arr.length) % arr.length];
    let maxweight = 0;
    for (const e of edges) maxweight = Math.max(maxweight, e[2]);
    const endpoint = [];
    for (const [i, j] of edges) endpoint.push(i, j);
    const neighbend = Array.from({ length: n }, () => []);
    edges.forEach(([i, j], k) => { neighbend[i].push(2 * k + 1); neighbend[j].push(2 * k); });
    const mate = new Array(n).fill(-1);
    const label = new Array(2 * n).fill(0), labelend = new Array(2 * n).fill(-1);
    const inblossom = [...Array(n).keys()];
    const blossomparent = new Array(2 * n).fill(-1), blossomchilds = new Array(2 * n).fill(null);
    const blossombase = [...Array(n).keys()].concat(new Array(n).fill(-1));
    const blossomendps = new Array(2 * n).fill(null), bestedge = new Array(2 * n).fill(-1);
    const blossombestedges = new Array(2 * n).fill(null);
    const unused = []; for (let b = 2 * n - 1; b >= n; b--) unused.push(b);
    const dualvar = new Array(n).fill(maxweight).concat(new Array(n).fill(0));
    const allowedge = new Array(nedge).fill(false);
    let queue = [];
    const slack = (k) => dualvar[edges[k][0]] + dualvar[edges[k][1]] - 2 * edges[k][2];
    const leaves = (b, out = []) => { if (b < n) out.push(b); else for (const t of blossomchilds[b]) leaves(t, out); return out; };

    function assignLabel(w, t, p) {
      const b = inblossom[w];
      label[w] = label[b] = t; labelend[w] = labelend[b] = p; bestedge[w] = bestedge[b] = -1;
      if (t === 1) queue.push(...leaves(b));
      else if (t === 2) { const base = blossombase[b]; assignLabel(endpoint[mate[base]], 1, mate[base] ^ 1); }
    }
    function scanBlossom(v, w) {
      const path = [];
      let base = -1;
      while (v !== -1 || w !== -1) {
        let b = inblossom[v];
        if (label[b] & 4) { base = blossombase[b]; break; }
        path.push(b); label[b] = 5;
        if (labelend[b] === -1) v = -1;
        else { v = endpoint[labelend[b]]; b = inblossom[v]; v = endpoint[labelend[b]]; }
        if (w !== -1) { const t = v; v = w; w = t; }
      }
      for (const b of path) label[b] = 1;
      return base;
    }
    function addBlossom(base, k) {
      let [v, w] = edges[k];
      const bb = inblossom[base];
      let bv = inblossom[v], bw = inblossom[w];
      const b = unused.pop();
      blossombase[b] = base; blossomparent[b] = -1; blossomparent[bb] = b;
      const path = [], endps = [];
      while (bv !== bb) { blossomparent[bv] = b; path.push(bv); endps.push(labelend[bv]); v = endpoint[labelend[bv]]; bv = inblossom[v]; }
      path.push(bb); path.reverse(); endps.reverse(); endps.push(2 * k);
      while (bw !== bb) { blossomparent[bw] = b; path.push(bw); endps.push(labelend[bw] ^ 1); w = endpoint[labelend[bw]]; bw = inblossom[w]; }
      blossomchilds[b] = path; blossomendps[b] = endps;
      label[b] = 1; labelend[b] = labelend[bb]; dualvar[b] = 0;
      for (const x of leaves(b)) { if (label[inblossom[x]] === 2) queue.push(x); inblossom[x] = b; }
      const bestedgeto = new Array(2 * n).fill(-1);
      for (const c of path) {
        const lists = blossombestedges[c] === null ? leaves(c).map((x) => neighbend[x].map((p) => p >> 1)) : [blossombestedges[c]];
        for (const list of lists) for (const kk of list) {
          let [i, j] = edges[kk];
          if (inblossom[j] === b) { const t = i; i = j; j = t; }
          const bj = inblossom[j];
          if (bj !== b && label[bj] === 1 && (bestedgeto[bj] === -1 || slack(kk) < slack(bestedgeto[bj]))) bestedgeto[bj] = kk;
        }
        blossombestedges[c] = null; bestedge[c] = -1;
      }
      blossombestedges[b] = bestedgeto.filter((x) => x !== -1);
      bestedge[b] = -1;
      for (const kk of blossombestedges[b]) if (bestedge[b] === -1 || slack(kk) < slack(bestedge[b])) bestedge[b] = kk;
    }
    function expandBlossom(b, endstage) {
      for (const s of blossomchilds[b]) {
        blossomparent[s] = -1;
        if (s < n) inblossom[s] = s;
        else if (endstage && dualvar[s] === 0) expandBlossom(s, endstage);
        else for (const x of leaves(s)) inblossom[x] = s;
      }
      if (!endstage && label[b] === 2) {
        const childs = blossomchilds[b], endps = blossomendps[b];
        const entrychild = inblossom[endpoint[labelend[b] ^ 1]];
        let j = childs.indexOf(entrychild), jstep, endptrick;
        if (j & 1) { j -= childs.length; jstep = 1; endptrick = 0; } else { jstep = -1; endptrick = 1; }
        let p = labelend[b];
        while (j !== 0) {
          label[endpoint[p ^ 1]] = 0;
          label[endpoint[wrap(endps, j - endptrick) ^ endptrick ^ 1]] = 0;
          assignLabel(endpoint[p ^ 1], 2, p);
          allowedge[wrap(endps, j - endptrick) >> 1] = true;
          j += jstep;
          p = wrap(endps, j - endptrick) ^ endptrick;
          allowedge[p >> 1] = true;
          j += jstep;
        }
        let bv = wrap(childs, j);
        label[endpoint[p ^ 1]] = label[bv] = 2;
        labelend[endpoint[p ^ 1]] = labelend[bv] = p;
        bestedge[bv] = -1;
        j += jstep;
        while (wrap(childs, j) !== entrychild) {
          bv = wrap(childs, j);
          if (label[bv] === 1) { j += jstep; continue; }
          let found = -1;
          for (const x of leaves(bv)) if (label[x] !== 0) { found = x; break; }
          if (found !== -1) {
            label[found] = 0; label[endpoint[mate[blossombase[bv]]]] = 0;
            assignLabel(found, 2, labelend[found]);
          }
          j += jstep;
        }
      }
      label[b] = labelend[b] = -1;
      blossomchilds[b] = blossomendps[b] = null;
      blossombase[b] = -1; blossombestedges[b] = null; bestedge[b] = -1;
      unused.push(b);
    }
    function augmentBlossom(b, v) {
      let t = v;
      while (blossomparent[t] !== b) t = blossomparent[t];
      if (t >= n) augmentBlossom(t, v);
      const childs = blossomchilds[b], endps = blossomendps[b];
      const i = childs.indexOf(t);
      let j = i, jstep, endptrick;
      if (i & 1) { j -= childs.length; jstep = 1; endptrick = 0; } else { jstep = -1; endptrick = 1; }
      while (j !== 0) {
        j += jstep; t = wrap(childs, j);
        const p = wrap(endps, j - endptrick) ^ endptrick;
        if (t >= n) augmentBlossom(t, endpoint[p]);
        j += jstep; t = wrap(childs, j);
        if (t >= n) augmentBlossom(t, endpoint[p ^ 1]);
        mate[endpoint[p]] = p ^ 1; mate[endpoint[p ^ 1]] = p;
      }
      blossomchilds[b] = childs.slice(i).concat(childs.slice(0, i));
      blossomendps[b] = endps.slice(i).concat(endps.slice(0, i));
      blossombase[b] = blossombase[blossomchilds[b][0]];
    }
    function augmentMatching(k) {
      const [v, w] = edges[k];
      for (let [s, p] of [[v, 2 * k + 1], [w, 2 * k]]) {
        for (;;) {
          const bs = inblossom[s];
          if (bs >= n) augmentBlossom(bs, s);
          mate[s] = p;
          if (labelend[bs] === -1) break;
          const t = endpoint[labelend[bs]], bt = inblossom[t];
          s = endpoint[labelend[bt]];
          const j = endpoint[labelend[bt] ^ 1];
          if (bt >= n) augmentBlossom(bt, j);
          mate[j] = labelend[bt];
          p = labelend[bt] ^ 1;
        }
      }
    }

    for (let stage = 0; stage < n; stage++) {
      label.fill(0); bestedge.fill(-1);
      for (let b = n; b < 2 * n; b++) blossombestedges[b] = null;
      allowedge.fill(false); queue = [];
      for (let v = 0; v < n; v++) if (mate[v] === -1 && label[inblossom[v]] === 0) assignLabel(v, 1, -1);
      let augmented = false;
      for (;;) {
        while (queue.length && !augmented) {
          const v = queue.pop();
          for (const p of neighbend[v]) {
            const k = p >> 1, w = endpoint[p];
            if (inblossom[v] === inblossom[w]) continue;
            let kslack = 0;
            if (!allowedge[k]) { kslack = slack(k); if (kslack <= 0) allowedge[k] = true; }
            if (allowedge[k]) {
              if (label[inblossom[w]] === 0) assignLabel(w, 2, p ^ 1);
              else if (label[inblossom[w]] === 1) {
                const base = scanBlossom(v, w);
                if (base >= 0) addBlossom(base, k);
                else { augmentMatching(k); augmented = true; break; }
              } else if (label[w] === 0) { label[w] = 2; labelend[w] = p ^ 1; }
            } else if (label[inblossom[w]] === 1) {
              const b = inblossom[v];
              if (bestedge[b] === -1 || kslack < slack(bestedge[b])) bestedge[b] = k;
            } else if (label[w] === 0) {
              if (bestedge[w] === -1 || kslack < slack(bestedge[w])) bestedge[w] = k;
            }
          }
        }
        if (augmented) break;
        let deltatype = -1, delta = 0, deltaedge = -1, deltablossom = -1;
        if (!maxCard) { deltatype = 1; delta = Math.min(...dualvar.slice(0, n)); }
        for (let v = 0; v < n; v++) if (label[inblossom[v]] === 0 && bestedge[v] !== -1) {
          const d = slack(bestedge[v]);
          if (deltatype === -1 || d < delta) { delta = d; deltatype = 2; deltaedge = bestedge[v]; }
        }
        for (let b = 0; b < 2 * n; b++) if (blossomparent[b] === -1 && label[b] === 1 && bestedge[b] !== -1) {
          const d = slack(bestedge[b]) / 2;
          if (deltatype === -1 || d < delta) { delta = d; deltatype = 3; deltaedge = bestedge[b]; }
        }
        for (let b = n; b < 2 * n; b++) if (blossombase[b] >= 0 && blossomparent[b] === -1 && label[b] === 2 && (deltatype === -1 || dualvar[b] < delta)) {
          delta = dualvar[b]; deltatype = 4; deltablossom = b;
        }
        if (deltatype === -1) { deltatype = 1; delta = Math.max(0, Math.min(...dualvar.slice(0, n))); }
        for (let v = 0; v < n; v++) { const l = label[inblossom[v]]; if (l === 1) dualvar[v] -= delta; else if (l === 2) dualvar[v] += delta; }
        for (let b = n; b < 2 * n; b++) if (blossombase[b] >= 0 && blossomparent[b] === -1) { if (label[b] === 1) dualvar[b] += delta; else if (label[b] === 2) dualvar[b] -= delta; }
        if (deltatype === 1) break;
        if (deltatype === 2) {
          allowedge[deltaedge] = true;
          let [i, j] = edges[deltaedge];
          if (label[inblossom[i]] === 0) { const t = i; i = j; j = t; }
          queue.push(i);
        } else if (deltatype === 3) { allowedge[deltaedge] = true; queue.push(edges[deltaedge][0]); }
        else expandBlossom(deltablossom, false);
      }
      if (!augmented) break;
      for (let b = n; b < 2 * n; b++) if (blossomparent[b] === -1 && blossombase[b] >= 0 && label[b] === 1 && dualvar[b] === 0) expandBlossom(b, true);
    }
    for (let v = 0; v < n; v++) mateOut[v] = mate[v] >= 0 ? endpoint[mate[v]] : -1;
    return mateOut;
  }

  const api = { maxMatching, maxWeightMatching };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TorneosMatching = api;
})(this);
