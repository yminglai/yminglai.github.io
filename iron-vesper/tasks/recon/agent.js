/* 铁暮 · 侦察 — the author prototype's commander. It only ever sees observations.
 * createAgent(publicScenario) -> function (observation) -> orders */
(function (root) {
  'use strict';
  var SIM = root.ReconSim || (typeof require !== 'undefined' ? require('../../task/v0.1/input/sim.js') : null);
  var N4 = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];
  function d2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

  function field(W, H, goals, pass, cost) {
    var INF = 1e9, f = new Float64Array(W * H), heap = [], i;
    for (i = 0; i < f.length; i++) f[i] = INF;
    function push(v, c) { heap.push([v, c]); var k = heap.length - 1; while (k > 0) { var p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; var t = heap[p]; heap[p] = heap[k]; heap[k] = t; k = p; } }
    function pop() { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var k = 0; for (;;) { var a = 2 * k + 1, b = a + 1, m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; var t = heap[m]; heap[m] = heap[k]; heap[k] = t; k = m; } } return top; }
    for (i = 0; i < goals.length; i++) { f[goals[i][1] * W + goals[i][0]] = 0; push(0, goals[i][1] * W + goals[i][0]); }
    while (heap.length) {
      var it = pop(), v = it[0], c = it[1];
      if (v > f[c]) continue;
      var x = c % W, y = (c / W) | 0;
      for (var n = 0; n < 4; n++) { var nx = x + N4[n][1], ny = y + N4[n][2]; if (nx < 0 || ny < 0 || nx >= W || ny >= H || !pass(nx, ny)) continue; var nv = v + cost(x, y); if (nv < f[ny * W + nx]) { f[ny * W + nx] = nv; push(nv, ny * W + nx); } }
    }
    return f;
  }

  function createAgent(pub) {
    var W = pub.width, H = pub.height;
    var bx = (pub.base.x0 + pub.base.x1) / 2, by = (pub.base.y0 + pub.base.y1) / 2;
    var known = {};            // enemy id -> {type, x, y}; shooters seen only through hits get negative ids
    var cleared = {};          // cells a scout has checked for mines
    var seenCell = {};         // cells that have been inside some unit's sight
    var ghost = -1, phase = 'scout', route = {}, probe = null, tried = {}, attackDir = null, hqKnown = null, lastTick = -1;
    var RING = 10.5, STEPS = 20;

    function remember(obs) {
      var i, j, u, e, vis = {};
      for (i = 0; i < obs.enemies.length; i++) { e = obs.enemies[i]; known[e.id] = { type: e.type, x: e.x, y: e.y }; vis[e.id] = true; if (e.type === 'hq') hqKnown = { id: e.id, x: e.x, y: e.y }; }
      for (i = 0; i < obs.hits.length; i++) {
        var h = obs.hits[i];
        if (h.type === 'mine') continue;
        var has = false; for (var k in known) if (known[k].x === h.x && known[k].y === h.y) has = true;
        if (!has) known[ghost--] = { type: h.type, x: h.x, y: h.y };
      }
      for (i = 0; i < obs.units.length; i++) {
        u = obs.units[i];
        if (!u.alive) continue;
        var s = SIM.UNIT[u.type].sight, x, y;
        for (y = u.y - s; y <= u.y + s; y++) for (x = u.x - s; x <= u.x + s; x++) if (d2(x, y, u.x, u.y) <= s * s) seenCell[x + ',' + y] = true;
        if (u.type === 'scout') for (y = u.y - 2; y <= u.y + 2; y++) for (x = u.x - 2; x <= u.x + 2; x++) if (d2(x, y, u.x, u.y) <= 4) cleared[x + ',' + y] = true;
      }
      // forget structures whose cell is in sight but which are no longer reported (destroyed)
      for (var id in known) {
        e = known[id];
        if (vis[id] || e.type === 'mine') continue;
        for (j = 0; j < obs.units.length; j++) { u = obs.units[j]; if (u.alive && d2(u.x, u.y, e.x, e.y) <= SIM.UNIT[u.type].sight * SIM.UNIT[u.type].sight) { delete known[id]; break; } }
      }
    }
    function danger() {
      var g = new Float32Array(W * H), id, e, r, x, y;
      for (id in known) {
        e = known[id]; r = SIM.ENEMY[e.type] ? SIM.ENEMY[e.type].range : 0;
        if (!r) continue;
        for (y = Math.max(0, e.y - r); y <= Math.min(H - 1, e.y + r); y++) for (x = Math.max(0, e.x - r); x <= Math.min(W - 1, e.x + r); x++) if (d2(x, y, e.x, e.y) <= r * r) g[y * W + x] += 1;
      }
      return g;
    }
    function solid(obs, x, y) {
      if (obs.rocks[y].charAt(x) === '#') return true;
      for (var id in known) { var e = known[id]; if (e.x === x && e.y === y && e.type !== 'mine') return true; }
      return false;
    }
    function mineAt(x, y) { for (var id in known) { var e = known[id]; if (e.type === 'mine' && e.x === x && e.y === y) return true; } return false; }
    function near(x, y) { return d2(x, y, bx, by) <= 100; }
    function stepTo(obs, u, goals, occ, dang, opts) {
      var pass = function (x, y) { return !solid(obs, x, y) && !mineAt(x, y); };
      var cost = function (x, y) { return 1 + opts.k * dang[y * W + x] + (opts.unclear && near(x, y) && !cleared[x + ',' + y] ? opts.unclear : 0) + (opts.unseen && near(x, y) && !seenCell[x + ',' + y] ? opts.unseen : 0); };
      var f = field(W, H, goals.filter(function (g) { return g[0] >= 0 && g[1] >= 0 && g[0] < W && g[1] < H && pass(g[0], g[1]); }), pass, cost);
      var best = null, bv = f[u.y * W + u.x] - 1e-9;
      for (var n = 0; n < 4; n++) { var nx = u.x + N4[n][1], ny = u.y + N4[n][2]; if (nx < 0 || ny < 0 || nx >= W || ny >= H || !pass(nx, ny)) continue; var v = f[ny * W + nx] + cost(nx, ny); if (v <= bv + 1e-9 && !occ[nx + ',' + ny]) { bv = v - 1e-9; best = N4[n][0]; } }
      return { move: best, left: f[u.y * W + u.x] };
    }
    function ringPoint(k) { var a = Math.PI + k * 2 * Math.PI / STEPS; return [Math.max(1, Math.min(W - 2, Math.round(bx + RING * Math.cos(a)))), Math.max(1, Math.min(H - 2, Math.round(by + RING * Math.sin(a))))]; }
    // exposure of the radial approach in direction a, from the ring down to firing distance
    function corridor(a, dang) {
      var worst = 0, mines = 0, unclear = 0, r, x, y;
      for (r = 3; r <= 9; r += 0.5) {
        x = Math.round((hqKnown ? hqKnown.x : bx) + r * Math.cos(a)); y = Math.round((hqKnown ? hqKnown.y : by) + r * Math.sin(a));
        if (x < 0 || y < 0 || x >= W || y >= H) return null;
        worst = Math.max(worst, dang[y * W + x]);
        if (mineAt(x, y)) mines++;
        if (!cleared[x + ',' + y]) unclear++;
      }
      return { worst: worst, mines: mines, unclear: unclear };
    }
    function pickDirection(dang, army) {
      var best = null, k, a, c;
      for (k = 0; k < 36; k++) {
        a = k * Math.PI / 18;
        if (tried[k]) continue;
        c = corridor(a, dang);
        if (!c || c.worst > 0 || c.mines > 0) continue;
        var cx = (hqKnown ? hqKnown.x : bx) + 8 * Math.cos(a), cy = (hqKnown ? hqKnown.y : by) + 8 * Math.sin(a);
        var far = Math.sqrt(d2(cx, cy, army[0], army[1]));
        // prefer wide gaps: count clear neighbours
        var width = 0; for (var j = -3; j <= 3; j++) { var n = corridor(a + j * Math.PI / 18, dang); if (n && n.worst === 0 && n.mines === 0) width++; }
        var val = far - width * 3;
        if (!best || val < best.val) best = { k: k, a: a, val: val, unclear: c.unclear };
      }
      return best;
    }

    return function act(obs) {
      if (obs.tick === lastTick) return [];
      lastTick = obs.tick;
      remember(obs);
      var dang = danger(), orders = [], occ = {}, i, u, scouts = [], army = [], ax = 0, ay = 0;
      for (i = 0; i < obs.units.length; i++) { u = obs.units[i]; if (!u.alive) continue; occ[u.x + ',' + u.y] = true; if (u.type === 'scout') scouts.push(u); else { army.push(u); ax += u.x; ay += u.y; } }
      if (!army.length) return [];
      ax /= army.length; ay /= army.length;
      function go(u, goals, opts) { var r = stepTo(obs, u, goals, occ, dang, opts); var o = { id: u.id }; if (r.move) { o.move = r.move; delete occ[u.x + ',' + u.y]; for (var n = 0; n < 4; n++) if (N4[n][0] === r.move) occ[(u.x + N4[n][1]) + ',' + (u.y + N4[n][2])] = true; } if (hqKnown) o.target = hqKnown.id; orders.push(o); return r; }

      // --- scouts: circle the base at a distance, one each way; then probe the chosen corridor for mines
      var ringDone = true;
      for (i = 0; i < scouts.length; i++) {
        u = scouts[i];
        var st = route[u.id] || (route[u.id] = { k: 0, dir: i % 2 ? 1 : -1, n: 0 });
        if (phase === 'scout') {
          if (st.n < STEPS / 2 + 2) {
            ringDone = false;
            var p = ringPoint(st.k);
            if (d2(u.x, u.y, p[0], p[1]) <= 4 || obs.rocks[p[1]].charAt(p[0]) === '#') { st.k += st.dir; st.n++; p = ringPoint(st.k); }
            go(u, [p], { k: 60, unclear: 0, unseen: 0 });
          } else orders.push({ id: u.id });
        }
      }
      if (phase === 'scout' && (ringDone || !scouts.length || obs.tick > 110)) phase = 'probe';

      var dirPick = attackDir;
      if (phase !== 'scout' && !attackDir) {
        var pick = pickDirection(dang, [ax, ay]);
        if (pick) {
          if (pick.unclear > 2 && scouts.length && obs.tick <= 120) {
            // walk a scout down the corridor to look for mines before committing the army
            probe = pick;
            var hx = hqKnown ? hqKnown.x : bx, hy = hqKnown ? hqKnown.y : by, target = null, r;
            for (r = 9; r >= 3; r -= 1) { var px = Math.round(hx + r * Math.cos(pick.a)), py = Math.round(hy + r * Math.sin(pick.a)); if (!cleared[px + ',' + py]) { target = [px, py]; break; } }
            var sc = scouts[0], bestD = 1e9;
            for (i = 0; i < scouts.length; i++) { var dd = d2(scouts[i].x, scouts[i].y, hx + 9 * Math.cos(pick.a), hy + 9 * Math.sin(pick.a)); if (dd < bestD) { bestD = dd; sc = scouts[i]; } }
            if (target) go(sc, [target], { k: 200, unclear: 0, unseen: 0 });
            for (i = 0; i < scouts.length; i++) if (scouts[i] !== sc) orders.push({ id: scouts[i].id });
          } else { attackDir = pick; dirPick = pick; }
        } else if (!scouts.length || obs.tick > 120) {
          // nothing clean was found in time: take the least covered approach we know of
          var bestK = -1, bestV = 1e9;
          for (var kk = 0; kk < 36; kk++) { var cc = corridor(kk * Math.PI / 18, dang); if (!cc) continue; var vv = cc.worst * 10 + cc.mines * 6 + cc.unclear * 0.2; if (vv < bestV) { bestV = vv; bestK = kk; } }
          attackDir = { a: bestK >= 0 ? bestK * Math.PI / 18 : Math.atan2(ay - by, ax - bx), k: -1 }; dirPick = attackDir;
        }
      }
      if (attackDir) {
        // if the chosen corridor turned out to be covered or mined, drop it
        var chk = corridor(attackDir.a, dang);
        if (attackDir.k >= 0 && chk && (chk.worst > 0 || chk.mines > 0) && !army.some(function (m) { return hqKnown && d2(m.x, m.y, hqKnown.x, hqKnown.y) <= 49; })) { tried[attackDir.k] = true; attackDir = null; dirPick = null; }
      }

      // --- army: wait at a staging point out of reach until a corridor is chosen, then go in and fire
      var hx2 = hqKnown ? hqKnown.x : bx, hy2 = hqKnown ? hqKnown.y : by;
      for (i = 0; i < army.length; i++) {
        u = army[i];
        var range = SIM.UNIT[u.type].range, goals = [], x, y;
        if (dirPick) {
          var want = u.type === 'tank' ? 3 : 6;
          if (hqKnown && d2(u.x, u.y, hqKnown.x, hqKnown.y) <= range * range && dang[u.y * W + u.x] === 0) { orders.push({ id: u.id, target: hqKnown.id }); continue; }
          for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
            if (d2(x, y, hx2, hy2) > want * want || dang[y * W + x] > 0) continue;
            var ang = Math.atan2(y - hy2, x - hx2), da = Math.abs(((ang - dirPick.a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
            if (da < 0.9) goals.push([x, y]);
          }
          if (!goals.length) for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (d2(x, y, hx2, hy2) <= want * want) goals.push([x, y]);
          go(u, goals, { k: 400, unclear: 6, unseen: 3 });
        } else {
          // head for the near side of the base and hold outside every possible range
          var a0 = probe ? probe.a : Math.atan2(ay - by, ax - bx);
          go(u, [[Math.round(bx + 12.5 * Math.cos(a0)), Math.round(by + 12.5 * Math.sin(a0))]], { k: 400, unclear: 0, unseen: 0 });
        }
      }
      // scouts with nothing to do keep out of the way, but stay alive
      var ordered = {}; for (i = 0; i < orders.length; i++) ordered[orders[i].id] = true;
      for (i = 0; i < scouts.length; i++) if (!ordered[scouts[i].id]) {
        if (attackDir && hqKnown && d2(scouts[i].x, scouts[i].y, hqKnown.x, hqKnown.y) > 36) go(scouts[i], [[Math.round(hx2 + 5 * Math.cos(attackDir.a)), Math.round(hy2 + 5 * Math.sin(attackDir.a))]], { k: 400, unclear: 0, unseen: 0 });
        else orders.push({ id: scouts[i].id });
      }
      return orders;
    };
  }
  var api = { createAgent: createAgent };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ReconAgent = api;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this));
