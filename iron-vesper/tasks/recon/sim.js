/* 铁暮 · 侦察 — the battle rules, as code. This file is part of the task input: use it unchanged.
 * It works in the browser (window.ReconSim) and in Node (module.exports). Integers only.
 *
 *   var s = ReconSim.create(scenario);          // full scenario, including the hidden enemies
 *   var obs = ReconSim.observe(s);               // what the player is allowed to know right now
 *   ReconSim.step(s, orders);                    // advance one tick; orders = [{id, move, target}, ...]
 *   ReconSim.score(s);                           // 0..100, see below
 *   ReconSim.publicView(scenario);               // the scenario without its enemies
 */
(function (root) {
  'use strict';
  var UNIT = {
    scout:  { hp: 30,  period: 1, sight: 7, range: 0, damage: 0, value: 1 },
    tank:   { hp: 130, period: 2, sight: 4, range: 3, damage: 9, value: 4 },
    mortar: { hp: 45,  period: 3, sight: 3, range: 6, damage: 7, value: 3 }
  };
  var ENEMY = {
    gun:    { hp: 90,  range: 5, damage: 10, period: 1 },
    cannon: { hp: 150, range: 6, damage: 22, period: 3 },
    mine:   { hp: 1,   range: 0, damage: 70, period: 0 },
    hq:     { hp: 400, range: 0, damage: 0,  period: 0 }
  };
  var MINE_DETECT = 2;     // a living scout reveals mines within this distance
  var MORTAR_SETTLE = 2;   // a mortar fires only if it has not moved during the last two ticks
  var DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

  function d2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

  function create(sc) {
    var s = { tick: 0, limit: sc.limit || 300, width: sc.width, height: sc.height, rocks: sc.rocks.slice(),
      status: 'playing', units: [], enemies: [], hits: [], base: sc.base ? { x0: sc.base.x0, y0: sc.base.y0, x1: sc.base.x1, y1: sc.base.y1 } : null };
    var i, id = 1;
    for (i = 0; i < sc.units.length; i++) {
      var u = sc.units[i];
      s.units.push({ id: id++, type: u.type, x: u.x, y: u.y, hp: UNIT[u.type].hp, alive: true, still: MORTAR_SETTLE });
    }
    id = 101;
    for (i = 0; i < sc.enemies.length; i++) {
      var e = sc.enemies[i];
      s.enemies.push({ id: id++, type: e.type, x: e.x, y: e.y, hp: ENEMY[e.type].hp, alive: true });
    }
    s.value0 = 0;
    for (i = 0; i < s.units.length; i++) s.value0 += UNIT[s.units[i].type].value;
    return s;
  }
  function rock(s, x, y) { return x < 0 || y < 0 || x >= s.width || y >= s.height || s.rocks[y].charAt(x) === '#'; }
  function unitAt(s, x, y) { for (var i = 0; i < s.units.length; i++) { var u = s.units[i]; if (u.alive && u.x === x && u.y === y) return u; } return null; }
  function enemyAt(s, x, y) { for (var i = 0; i < s.enemies.length; i++) { var e = s.enemies[i]; if (e.alive && e.x === x && e.y === y) return e; } return null; }

  // Is this enemy known to the player at this moment?
  function visible(s, e) {
    for (var i = 0; i < s.units.length; i++) {
      var u = s.units[i];
      if (!u.alive) continue;
      if (e.type === 'mine') { if (u.type === 'scout' && d2(u.x, u.y, e.x, e.y) <= MINE_DETECT * MINE_DETECT) return true; }
      else if (d2(u.x, u.y, e.x, e.y) <= UNIT[u.type].sight * UNIT[u.type].sight) return true;
    }
    return false;
  }

  function step(s, orders) {
    if (s.status !== 'playing') return s;
    s.tick += 1;
    s.hits = [];
    var by = {}, i, j, u, e, o;
    if (orders && orders.length) for (i = 0; i < orders.length; i++) { o = orders[i]; if (o && typeof o.id === 'number' && by[o.id] === undefined) by[o.id] = o; }

    // 1. movement, units in id order
    for (i = 0; i < s.units.length; i++) {
      u = s.units[i];
      if (!u.alive) continue;
      o = by[u.id];
      var dir = o && typeof o.move === 'string' && Object.prototype.hasOwnProperty.call(DIRS, o.move) ? DIRS[o.move] : null, moved = false;
      if (dir && s.tick % UNIT[u.type].period === 0) {
        var nx = u.x + dir[0], ny = u.y + dir[1], block = enemyAt(s, nx, ny);
        if (!rock(s, nx, ny) && !unitAt(s, nx, ny) && (!block || block.type === 'mine')) {
          u.x = nx; u.y = ny; moved = true;
          if (block) {                         // a mine: it goes off under the unit that entered
            block.alive = false;
            u.hp -= ENEMY.mine.damage;
            s.hits.push({ unit: u.id, type: 'mine', x: nx, y: ny });
            if (u.hp <= 0) { u.hp = 0; u.alive = false; }
          }
        }
      }
      u.still = moved ? 0 : u.still + 1;
    }

    // 2. the player's units fire, in id order, at what the player can see after the moves
    var seen = {};
    for (j = 0; j < s.enemies.length; j++) { e = s.enemies[j]; if (e.alive && e.type !== 'mine' && visible(s, e)) seen[e.id] = true; }
    for (i = 0; i < s.units.length; i++) {
      u = s.units[i];
      var def = UNIT[u.type];
      if (!u.alive || !def.range) continue;
      if (u.type === 'mortar' && u.still < MORTAR_SETTLE) continue;
      o = by[u.id];
      var target = null, best = 0;
      if (o && typeof o.target === 'number') {
        for (j = 0; j < s.enemies.length; j++) { e = s.enemies[j]; if (e.id === o.target && e.alive && seen[e.id] && d2(u.x, u.y, e.x, e.y) <= def.range * def.range) target = e; }
      }
      if (!target) {
        for (j = 0; j < s.enemies.length; j++) {
          e = s.enemies[j];
          if (!e.alive || !seen[e.id]) continue;
          var dd = d2(u.x, u.y, e.x, e.y);
          if (dd <= def.range * def.range && (!target || dd < best)) { target = e; best = dd; }
        }
      }
      if (target) { target.hp -= def.damage; if (target.hp <= 0) { target.hp = 0; target.alive = false; } }
    }

    // 3. the enemy fires, in id order, at the nearest living unit in range (it sees everything in range)
    for (j = 0; j < s.enemies.length; j++) {
      e = s.enemies[j];
      var ed = ENEMY[e.type];
      if (!e.alive || !ed.range) continue;
      if (ed.period > 1 && (s.tick + e.id) % ed.period !== 0) continue;
      var victim = null, vb = 0;
      for (i = 0; i < s.units.length; i++) {
        u = s.units[i];
        if (!u.alive) continue;
        var ud = d2(u.x, u.y, e.x, e.y);
        if (ud <= ed.range * ed.range && (!victim || ud < vb)) { victim = u; vb = ud; }
      }
      if (victim) {
        victim.hp -= ed.damage;
        s.hits.push({ unit: victim.id, type: e.type, x: e.x, y: e.y });
        if (victim.hp <= 0) { victim.hp = 0; victim.alive = false; }
      }
    }

    // 4. the end
    var hq = null, any = false;
    for (j = 0; j < s.enemies.length; j++) if (s.enemies[j].type === 'hq') hq = s.enemies[j];
    for (i = 0; i < s.units.length; i++) if (s.units[i].alive) any = true;
    if (hq && !hq.alive) s.status = 'won';
    else if (!any) s.status = 'lost';
    else if (s.tick >= s.limit) s.status = 'timeout';
    return s;
  }

  // What the player may know. Enemies appear only while they are visible; remembering them is the player's job.
  function observe(s) {
    var units = [], enemies = [], i;
    for (i = 0; i < s.units.length; i++) { var u = s.units[i]; units.push({ id: u.id, type: u.type, x: u.x, y: u.y, hp: u.hp, alive: u.alive }); }
    for (i = 0; i < s.enemies.length; i++) { var e = s.enemies[i]; if (e.alive && visible(s, e)) enemies.push({ id: e.id, type: e.type, x: e.x, y: e.y, hp: e.hp }); }
    return { tick: s.tick, limit: s.limit, status: s.status, width: s.width, height: s.height, rocks: s.rocks.slice(),
      base: s.base ? { x0: s.base.x0, y0: s.base.y0, x1: s.base.x1, y1: s.base.y1 } : null,
      units: units, enemies: enemies,
      hits: s.hits.map(function (h) { return { unit: h.unit, type: h.type, x: h.x, y: h.y }; }) };
  }

  // 0..100. Winning is worth 20, plus up to 40 for the share of the force (by value) still alive,
  // plus up to 40 for speed. Without a win: up to 10 for the damage done to the headquarters.
  function score(s) {
    var hq = null, alive = 0, i;
    for (i = 0; i < s.enemies.length; i++) if (s.enemies[i].type === 'hq') hq = s.enemies[i];
    for (i = 0; i < s.units.length; i++) if (s.units[i].alive) alive += UNIT[s.units[i].type].value;
    if (s.status === 'won') return Math.round((20 + 40 * alive / s.value0 + 40 * (1 - s.tick / s.limit)) * 100) / 100;
    return hq ? Math.round(10 * (ENEMY.hq.hp - hq.hp) / ENEMY.hq.hp * 100) / 100 : 0;
  }

  function publicView(sc) {
    return { width: sc.width, height: sc.height, rocks: sc.rocks.slice(), limit: sc.limit || 300,
      base: sc.base ? { x0: sc.base.x0, y0: sc.base.y0, x1: sc.base.x1, y1: sc.base.y1 } : null,
      units: sc.units.map(function (u) { return { type: u.type, x: u.x, y: u.y }; }) };
  }

  var api = { UNIT: UNIT, ENEMY: ENEMY, MINE_DETECT: MINE_DETECT, MORTAR_SETTLE: MORTAR_SETTLE, DIRS: DIRS,
    create: create, step: step, observe: observe, score: score, publicView: publicView, visible: visible };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ReconSim = api;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this));
