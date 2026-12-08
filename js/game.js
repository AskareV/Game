// Ecos de Valdren — RPG de acción 2D.
// Todo el juego se dibuja en un <canvas>; los menús son HTML.
(() => {
'use strict';

// ---------------------------------------------------------------- Constantes
const TILE = 32, MAP_W = 380, MAP_H = 380;
const VX = 190, VY = 190, VILLAGE_R = 7;          // centro y radio de la aldea (en casillas)
const VCX = (VX + 0.5) * TILE, VCY = (VY + 0.5) * TILE;
const T = { GRASS: 0, TREE: 1, WATER: 2, PATH: 3, HOUSE: 4, FORGE: 5, ROCK: 6, FLOOR: 7, ARENA: 8 };
const SOLID = [false, true, true, false, true, true, true, false, false];
const MAP_VERSION = 2;
const RING_ROADS = [40, 95, 150];   // caminos circulares alrededor de la aldea (radio en casillas)
const WORLD_SEED = 1337;
const SAVE_KEY = 'ecos-valdren-save-v1';
const MAX_INV = 24, MAX_UP = 10, MAX_POTIONS = 9, ENEMY_TARGET = 45;
const BOSS_RESPAWN = 300, MINI_RESPAWN = 180;   // segundos

// ---------------------------------------------------------------- Utilidades
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let uidCounter = Date.now();
const uid = () => (uidCounter++).toString(36);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------- Canvas
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0;
function resize() {
  const dpr = window.devicePixelRatio || 1;
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- Mapa
function hash(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, s) => noise(x, y, s) * 0.6 + noise(x * 2, y * 2, s + 7) * 0.3 + noise(x * 4, y * 4, s + 13) * 0.1;

const map = new Uint8Array(MAP_W * MAP_H);
const deco = new Float32Array(MAP_W * MAP_H);
const houses = [];
const bossSpecs = [];   // posiciones de jefes y mini jefes
let forge = null;
let minimap = null;

const tileAt = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) ? T.TREE : map[y * MAP_W + x];
const solidTile = (x, y) => SOLID[tileAt(x, y)];
const tileDist = (x, y) => Math.hypot(x - VX, y - VY);

function genMap(seed) {
  houses.length = 0;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const i = y * MAP_W + x, d = tileDist(x, y);
      deco[i] = hash(x, y, seed + 3);
      let t = T.GRASS;
      if (x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1) t = T.TREE;
      else if (d <= VILLAGE_R) t = T.FLOOR;
      else if (d > VILLAGE_R + 2) {
        const w = fbm(x / 13, y / 13, seed), f = fbm(x / 5, y / 5, seed + 50);
        if (w < 0.3) t = T.WATER;
        else if (f > 0.66 || hash(x, y, seed + 99) < 0.025) t = d > 90 && hash(x, y, seed + 5) < 0.6 ? T.ROCK : T.TREE;
      }
      map[i] = t;
    }
  }
  // Caminos en cruz que salen de la aldea (cruzan el agua como puentes).
  for (let k = 1; k < MAP_W - 1; k++) {
    for (const o of [0, 1]) {
      for (const [x, y] of [[k, VY + o], [VX + o, k]]) {
        if (tileDist(x, y) > VILLAGE_R) map[y * MAP_W + x] = T.PATH;
      }
    }
  }
  for (const [ox, oy] of [[-5, -4], [2, -5], [-5, 2]]) {
    const hx = VX + ox, hy = VY + oy;
    houses.push({ x: hx, y: hy });
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) map[(hy + dy) * MAP_W + hx + dx] = T.HOUSE;
  }
  forge = { x: VX + 3, y: VY + 2 };
  map[forge.y * MAP_W + forge.x] = T.FORGE;

  // Caminos circulares: conectan las zonas y llevan a los mini jefes.
  const setPath = (x, y) => {
    if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1 || tileDist(x, y) <= VILLAGE_R) return;
    map[y * MAP_W + x] = T.PATH;
  };
  for (const r of RING_ROADS) {
    for (let a = 0; a < Math.PI * 2; a += 0.4 / r) {
      const x = Math.round(VX + Math.cos(a) * r), y = Math.round(VY + Math.sin(a) * r);
      setPath(x, y); setPath(x + 1, y); setPath(x, y + 1); setPath(x + 1, y + 1);
    }
  }
  // Arenas despejadas para los combates importantes.
  const clearArena = (cx, cy, rad) => {
    for (let y = cy - rad; y <= cy + rad; y++) for (let x = cx - rad; x <= cx + rad; x++) {
      if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
      if (Math.hypot(x - cx, y - cy) <= rad) map[y * MAP_W + x] = T.ARENA;
    }
  };
  bossSpecs.length = 0;
  for (const b of BOSSES) {
    const tx = VX + b.dir[0] * b.dist, ty = VY + b.dir[1] * b.dist;
    clearArena(tx, ty, 8);
    bossSpecs.push({ kind: 'boss', id: b.id, def: b, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
  }
  // Mini jefes: 6 en cada camino circular, lejos de los caminos rectos.
  RING_ROADS.forEach((r, ri) => {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6 + (hash(k, ri, seed + 21) - 0.5) * 0.5;
      const tx = Math.round(VX + Math.cos(a) * r), ty = Math.round(VY + Math.sin(a) * r);
      clearArena(tx, ty, 4);
      bossSpecs.push({ kind: 'mini', id: `mini-${ri}-${k}`, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
    }
  });
  buildMinimap();
}

// Biomas por distancia: pradera, bosque, tierras secas y páramo ceniciento.
function grassColor(x, y) {
  const d = tileDist(x, y);
  return d < 40 ? '#4b8b3b' : d < 90 ? '#3d7536' : d < 140 ? '#6a6a4c' : '#5b5566';
}

function buildMinimap() {
  minimap = document.createElement('canvas');
  minimap.width = MAP_W; minimap.height = MAP_H;
  const m = minimap.getContext('2d');
  const colors = { [T.ARENA]: '#7a6f63', [T.TREE]: '#1f4a1c', [T.WATER]: '#2b62a3', [T.PATH]: '#9c7f55', [T.HOUSE]: '#9e3b2f', [T.FORGE]: '#ff8a2a', [T.ROCK]: '#55524a', [T.FLOOR]: '#b0915f' };
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const t = map[y * MAP_W + x];
    m.fillStyle = t === T.GRASS ? grassColor(x, y) : colors[t];
    m.fillRect(x, y, 1, 1);
  }
}

// Nivel de peligro de una zona: crece con la distancia a la aldea.
const ZONE_WIDTH = 7; // casillas por cada nivel de peligro
const zoneLevel = (px, py) => 1 + Math.floor(Math.max(0, Math.hypot(px - VCX, py - VCY) / TILE - VILLAGE_R - 2) / ZONE_WIDTH);
const inVillage = (px, py) => Math.hypot(px - VCX, py - VCY) < (VILLAGE_R + 1.5) * TILE;

function blockedAt(px, py, r) {
  for (const [ox, oy] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
    if (solidTile(Math.floor((px + ox) / TILE), Math.floor((py + oy) / TILE))) return true;
  }
  return false;
}
function moveEnt(ent, dx, dy, r, avoidVillage) {
  const nx = ent.x + dx;
  if (!blockedAt(nx, ent.y, r) && !(avoidVillage && inVillage(nx, ent.y))) ent.x = nx;
  const ny = ent.y + dy;
  if (!blockedAt(ent.x, ny, r) && !(avoidVillage && inVillage(ent.x, ny))) ent.y = ny;
}

// ---------------------------------------------------------------- Objetos
function rollRarity(ilvl, boost) {
  let total = 0;
  const ws = RARITIES.map((r, i) => { const w = r.weight * (i ? 1 + ilvl * 0.06 + boost : 1); total += w; return w; });
  let x = Math.random() * total;
  for (let i = 0; i < ws.length; i++) { x -= ws[i]; if (x <= 0) return i; }
  return 0;
}
function makeName(base, ri) {
  if (ri === 4) return `${base.name} ${pick(LEGENDARY_SUFFIX)}`;
  const adj = RARITY_ADJ[ri];
  if (!adj) return base.name;
  return `${base.name} ${pick(adj)[base.g === 'f' ? 1 : 0]}`;
}
function makeItem(ilvl, boost = 0, minRarity = 0) {
  const slot = pick(Object.keys(SLOTS));
  const base = pick(ITEM_BASES[slot]);
  const ri = Math.max(minRarity, rollRarity(ilvl, boost)), r = RARITIES[ri];
  const scale = (1 + ilvl * 0.3) * r.mult;
  const it = {
    id: uid(), slot, rarity: ri, ilvl, up: 0, bonus: {},
    name: makeName(base, ri),
    atk: base.atk ? Math.max(1, Math.round(base.atk * scale)) : 0,
    def: base.def ? Math.max(1, Math.round(base.def * scale)) : 0,
  };
  const nBonus = Math.min(4, r.bonuses + (slot === 'anillo' ? 1 : 0));
  for (const k of shuffle(['fue', 'def', 'vit', 'agi']).slice(0, nBonus)) {
    it.bonus[k] = 1 + Math.floor(Math.random() * (1 + ilvl * 0.4 * r.mult));
  }
  return it;
}
// Cada mejora suma un 15% del valor base, y como mínimo +1.
const upgraded = (v, up) => v ? v + Math.max(up, Math.round(v * 0.15 * up)) : 0;
const itemAtk = (it) => upgraded(it.atk, it.up);
const itemDef = (it) => upgraded(it.def, it.up);
const itemBonus = (it, k) => it.bonus[k] + Math.floor(it.up / 3);
const itemLabel = (it) => it.name + (it.up ? ` +${it.up}` : '');
const upgradeCost = (it) => Math.round(12 * Math.pow(it.up + 1, 1.7) * RARITIES[it.rarity].mult * (1 + it.ilvl * 0.25));
const sellValue = (it) => Math.round(4 * RARITIES[it.rarity].mult * (1 + it.ilvl * 0.5) * (1 + it.up * 0.4));
const potionPrice = () => 20 + player.level * 3;
function itemScore(it) {
  if (!it) return 0;
  let s = itemAtk(it) * 1.2 + itemDef(it) * 1.5;
  for (const k in it.bonus) s += itemBonus(it, k) * 2;
  return s;
}
function itemLines(it) {
  const lines = [];
  if (it.atk) lines.push(`Ataque +${itemAtk(it)}`);
  if (it.def) lines.push(`Defensa +${itemDef(it)}`);
  for (const k in it.bonus) lines.push(`${STAT_NAMES[k]} +${itemBonus(it, k)}`);
  return lines;
}

// ---------------------------------------------------------------- Jugador
function newPlayer() {
  const p = {
    x: VCX, y: VCY + TILE * 2, dir: { x: 0, y: 1 },
    level: 1, xp: 0, points: 0, base: { fue: 1, def: 1, vit: 1, agi: 1 },
    hp: 1, gold: 20, potions: 3, kills: 0, defeated: [], mapV: MAP_VERSION,
    inv: [], eq: { arma: null, armadura: null, casco: null, anillo: null },
    atkCd: 0, swing: 0, swingDir: { x: 0, y: 1 }, hurtT: 0, potCd: 0, walk: 0,
  };
  p.eq.arma = { id: uid(), slot: 'arma', rarity: 0, ilvl: 0, up: 0, bonus: {}, name: 'Espada de Entrenamiento', atk: 3, def: 0 };
  return p;
}
let player = newPlayer();

function stats() {
  const s = { ...player.base };
  let atk = 0, def = 0;
  for (const slot in player.eq) {
    const it = player.eq[slot];
    if (!it) continue;
    atk += itemAtk(it); def += itemDef(it);
    for (const k in it.bonus) s[k] += itemBonus(it, k);
  }
  return {
    ...s,
    atk: 2 + s.fue * 2 + atk,
    armor: s.def * 1.5 + def,
    maxHp: 40 + s.vit * 12 + player.level * 4,
    cd: Math.max(0.22, 0.55 - s.agi * 0.012),
    crit: Math.min(0.5, 0.05 + s.agi * 0.01),
    speed: Math.min(230, 150 + s.agi * 2),
  };
}
const xpNeed = (lvl) => Math.floor(25 * Math.pow(lvl, 1.6));

// ---------------------------------------------------------------- Estado del mundo
let state = 'title';           // title | play | inventory | forge | dead
let enemies = [], loot = [], texts = [], logs = [];
let hazards = [], projectiles = [], respawns = [];
let time = 0, spawnT = 0, saveT = 0;
let selected = null;           // id del objeto seleccionado en el inventario
const keys = new Set();
const mouse = { x: 0, y: 0, down: false };
let cam = { x: 0, y: 0 };

function addText(x, y, text, color = '#fff', size = 14) {
  texts.push({ x, y, text, color, size, t: 0, life: 1 });
}
function log(text, color = '#e8e0cc') {
  logs.push({ text, color, t: 0 });
  if (logs.length > 6) logs.shift();
}

// ---------------------------------------------------------------- Enemigos
function makeEnemy(px, py, lvl) {
  const options = ENEMY_TYPES.filter((e) => e.tier <= lvl);
  const type = pick(options.slice(-3));
  const elite = Math.random() < 0.08;
  const m = 1 + 0.35 * (lvl - 1);
  const hp = Math.round(type.hp * m * (elite ? 2.5 : 1));
  return {
    type, lvl, elite, x: px, y: py, hp, maxHp: hp,
    atk: type.atk * (1 + 0.22 * (lvl - 1)) * (elite ? 1.5 : 1),
    xp: Math.round(type.xp * (1 + 0.4 * (lvl - 1)) * (elite ? 3 : 1)),
    size: type.size * (elite ? 1.25 : 1), speed: type.speed,
    atkCd: 0, hitT: 0, anim: Math.random() * 10, wanderT: 0, wx: 0, wy: 0, face: 1,
  };
}
// Los enemigos normales aparecen alrededor del jugador y desaparecen al quedar lejos.
const nearBossHome = (px, py) => bossSpecs.some((b) => Math.hypot(b.x - px, b.y - py) < 11 * TILE);
function spawnEnemy(minDist = 600) {
  for (let tries = 0; tries < 40; tries++) {
    const a = Math.random() * Math.PI * 2, r = rand(minDist, 1400);
    const px = player.x + Math.cos(a) * r, py = player.y + Math.sin(a) * r;
    const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    if (tx < 1 || ty < 1 || tx >= MAP_W - 1 || ty >= MAP_H - 1 || solidTile(tx, ty)) continue;
    if (Math.hypot(px - VCX, py - VCY) < (VILLAGE_R + 3) * TILE || nearBossHome(px, py)) continue;
    enemies.push(makeEnemy((tx + 0.5) * TILE, (ty + 0.5) * TILE, zoneLevel(px, py)));
    return;
  }
}

function makeBoss(spec) {
  const boss = spec.kind === 'boss';
  const lvl = zoneLevel(spec.x, spec.y) + (boss ? 2 : 1);
  const m = 1 + 0.35 * (lvl - 1), ma = 1 + 0.22 * (lvl - 1);
  let src, abilities, name;
  if (boss) {
    src = spec.def; abilities = src.abilities; name = src.name;
  } else {
    const options = ENEMY_TYPES.filter((t) => t.tier <= lvl);
    src = options[Math.floor(hash(spec.x, spec.y, 77) * Math.min(3, options.length)) + Math.max(0, options.length - 3)] || options[options.length - 1];
    name = `${src.name} ${src.mini}`;
    abilities = ['slam'];
    if (src.speed >= 100) abilities.push('charge');
    if (['skel', 'golem', 'wraith', 'demon'].includes(src.shape)) abilities.push('ring');
  }
  const hp = Math.round(src.hp * (boss ? 15 : 6) * m);
  return {
    type: { name: src.name, shape: src.shape, color: src.color, aggro: 0 }, lvl, elite: false,
    x: spec.x, y: spec.y, home: { x: spec.x, y: spec.y }, hp, maxHp: hp,
    atk: src.atk * ma * (boss ? 1.5 : 1.6),
    xp: Math.round(src.xp * (1 + 0.4 * (lvl - 1)) * (boss ? 20 : 8)),
    size: boss ? src.size : src.size * 1.8, speed: boss ? src.speed : src.speed * 0.9,
    atkCd: 0, hitT: 0, anim: 0, wanderT: 0, wx: 0, wy: 0, face: 1,
    persistent: true, boss: spec.kind, name, spec, abilities, summon: src.summon || src.id,
    active: false, abilityT: 2, aggroR: boss ? 420 : 320, windup: 0, charge: 0, cvx: 0, cvy: 0,
  };
}

function bossAbility(e, ab, nx, ny) {
  const big = e.boss === 'boss';
  if (ab === 'slam') {
    // Círculos rojos que avisan antes de golpear: sal de ellos.
    const n = big ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const ox = i ? rand(-110, 110) : 0, oy = i ? rand(-110, 110) : 0;
      hazards.push({ x: player.x + ox, y: player.y + oy, r: big ? 78 : 60, t: 0, delay: big ? 1 : 0.9, dmg: e.atk * 1.6, hit: false });
    }
  } else if (ab === 'ring') {
    const n = big ? 18 : 10, off = Math.random() * Math.PI;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2;
      projectiles.push({ x: e.x, y: e.y, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, life: 3, dmg: e.atk * 0.6, color: e.type.color });
    }
  } else if (ab === 'charge') {
    e.windup = 0.7; e.cvx = nx; e.cvy = ny;
  } else if (ab === 'summon') {
    const type = ENEMY_TYPES.find((t) => t.id === e.summon) || ENEMY_TYPES[0];
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      const m = makeEnemy(e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60, Math.max(1, e.lvl - 2));
      m.type = type; m.hp = m.maxHp = Math.round(type.hp * (1 + 0.35 * (m.lvl - 1))); m.elite = false; m.size = type.size; m.noLoot = true;
      if (!blockedAt(m.x, m.y, m.size * 0.7)) enemies.push(m);
    }
    addText(e.x, e.y - e.size - 30, '¡Invocación!', '#ff9a5a', 15);
  }
}

function updateBoss(e, dt, st, safe) {
  const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
  e.atkCd -= dt; e.hitT -= dt; e.anim += dt;
  if (!e.active) {
    if (d < e.aggroR && !safe) {
      e.active = true; e.abilityT = 1.5;
      if (e.boss === 'boss') log(`¡${e.name} despierta!`, '#ff6b6b');
    }
    return;
  }
  // Si huyes o vuelves a la aldea, el jefe regresa a su arena y se cura.
  if (d > 900 || safe || Math.hypot(e.x - e.home.x, e.y - e.home.y) > 1100) {
    e.active = false; e.windup = 0; e.charge = 0; e.hp = e.maxHp; e.x = e.home.x; e.y = e.home.y;
    return;
  }
  e.face = Math.sign(dx) || 1;
  const touching = d < e.size + 14;
  if (e.charge > 0) {
    e.charge -= dt;
    moveEnt(e, e.cvx * e.speed * 5 * dt, e.cvy * e.speed * 5 * dt, e.size * 0.6, true);
    if (touching && e.atkCd <= 0) { e.atkCd = 1; hurtPlayer(e.atk * 1.5, st); }
    return;
  }
  if (e.windup > 0) {
    e.windup -= dt;
    if (e.windup <= 0) e.charge = 0.55;
    return;
  }
  if (!touching) moveEnt(e, (dx / d) * e.speed * dt, (dy / d) * e.speed * dt, e.size * 0.6, true);
  if (touching && e.atkCd <= 0) { e.atkCd = 1; hurtPlayer(e.atk * rand(0.85, 1.15), st); if (state !== 'play') return; }
  e.abilityT -= dt;
  if (e.abilityT <= 0) {
    // Los jefes atacan más seguido cuando les queda poca vida.
    const rage = e.hp < e.maxHp * 0.4 ? 0.7 : 1;
    e.abilityT = (e.boss === 'boss' ? rand(2.2, 3.2) : rand(3.5, 5)) * rage;
    bossAbility(e, pick(e.abilities), dx / d, dy / d);
  }
}

function killEnemy(e) {
  player.kills++;
  gainXp(e.xp);
  if (e.persistent) { killBoss(e); return; }
  if (e.noLoot) return;
  const gold = Math.round((2 + e.lvl * 1.6) * rand(0.7, 1.3) * (e.elite ? 3 : 1));
  player.gold += gold;
  addText(e.x, e.y - 30, `+${gold} oro`, '#ffd34d', 13);
  if (Math.random() < (e.elite ? 1 : 0.2)) loot.push({ x: e.x, y: e.y, item: makeItem(e.lvl, e.elite ? 0.8 : 0), t: 0 });
  if (Math.random() < 0.1) loot.push({ x: e.x + 10, y: e.y + 4, potion: true, t: 0 });
  if (e.elite) log(`Has derrotado a un ${e.type.name} de élite`, '#ffd34d');
}

function killBoss(e) {
  const big = e.boss === 'boss';
  const gold = Math.round((2 + e.lvl * 1.6) * (big ? 40 : 10));
  player.gold += gold;
  addText(e.x, e.y - 40, `+${gold} oro`, '#ffd34d', 18);
  const n = big ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    loot.push({ x: e.x + Math.cos(a) * 30, y: e.y + Math.sin(a) * 30, item: big ? makeItem(e.lvl + 2, 3, 2) : makeItem(e.lvl + 1, 1.5, 1), t: 0 });
  }
  loot.push({ x: e.x, y: e.y + 20, potion: true, t: 0 });
  respawns.push({ spec: e.spec, at: time + (big ? BOSS_RESPAWN : MINI_RESPAWN) });
  if (big) {
    if (!player.defeated.includes(e.spec.id)) player.defeated.push(e.spec.id);
    log(`¡Has derrotado a ${e.name}! (Jefes: ${player.defeated.length}/${BOSSES.length})`, '#ffa630');
    addText(e.x, e.y - 80, '¡JEFE DERROTADO!', '#ffa630', 26);
    if (player.defeated.length === BOSSES.length) log('¡Has vencido a los cuatro jefes! Valdren está a salvo... por ahora.', '#ffe066');
    save();
  } else {
    log(`Has derrotado al mini jefe ${e.name}`, '#ff9a5a');
  }
}

function gainXp(x) {
  player.xp += x;
  addText(player.x, player.y - 40, `+${x} XP`, '#c9a7ff', 13);
  while (player.xp >= xpNeed(player.level)) {
    player.xp -= xpNeed(player.level);
    player.level++;
    player.points += 3;
    player.hp = stats().maxHp;
    addText(player.x, player.y - 60, `¡NIVEL ${player.level}!`, '#ffe066', 22);
    log(`¡Subes al nivel ${player.level}! Tienes puntos para repartir (I)`, '#ffe066');
    save();
  }
}

// ---------------------------------------------------------------- Combate
function attack(st) {
  if (player.atkCd > 0) return;
  player.atkCd = st.cd;
  player.swing = 0.16;
  player.swingDir = { ...player.dir };
  const range = 46;
  for (const e of enemies) {
    const dx = e.x - player.x, dy = e.y - player.y, d = Math.hypot(dx, dy) || 1;
    if (d > range + e.size) continue;
    const dot = (dx * player.dir.x + dy * player.dir.y) / d;
    if (dot < 0.3 && d > e.size + 16) continue;
    const crit = Math.random() < st.crit;
    const dmg = Math.round(st.atk * rand(0.85, 1.15) * (crit ? 2 : 1));
    e.hp -= dmg;
    e.hitT = 0.15;
    moveEnt(e, (dx / d) * 12, (dy / d) * 12, e.size * 0.7, true);
    addText(e.x, e.y - e.size - 8, crit ? `${dmg}!` : `${dmg}`, crit ? '#ffd34d' : '#ffffff', crit ? 19 : 14);
    if (e.hp <= 0) killEnemy(e);
  }
  enemies = enemies.filter((e) => e.hp > 0);
}

function hurtPlayer(dmg, st) {
  const taken = Math.max(1, Math.round(dmg * 60 / (60 + st.armor)));
  player.hp -= taken;
  player.hurtT = 0.25;
  addText(player.x, player.y - 30, `-${taken}`, '#ff5a5a', 15);
  if (player.hp <= 0) die();
}

function usePotion() {
  const st = stats();
  if (player.potions <= 0) { log('No te quedan pociones', '#ff8a8a'); return; }
  if (player.potCd > 0 || player.hp >= st.maxHp) return;
  player.potions--;
  player.potCd = 1;
  const heal = Math.round(st.maxHp * 0.35 + 20);
  player.hp = Math.min(st.maxHp, player.hp + heal);
  addText(player.x, player.y - 40, `+${heal}`, '#6dff8a', 16);
}

function die() {
  player.hp = 0;
  const lost = Math.floor(player.gold * 0.2);
  player.gold -= lost;
  state = 'dead';
  document.getElementById('death-msg').textContent = lost > 0 ? `Pierdes ${lost} de oro.` : 'Por suerte no llevabas oro.';
  show('death');
}
function respawn() {
  player.x = VCX; player.y = VCY + TILE * 2;
  player.hp = stats().maxHp;
  enemies = enemies.filter((e) => e.persistent || Math.hypot(e.x - VCX, e.y - VCY) > 600);
  hazards = []; projectiles = [];
  hide('death');
  state = 'play';
  save();
}

// ---------------------------------------------------------------- Actualización
function update(dt) {
  time += dt;
  for (const t of texts) t.t += dt;
  texts = texts.filter((t) => t.t < t.life);
  for (const l of logs) l.t += dt;
  if (state !== 'play') return;

  const st = stats();
  player.hp = Math.min(player.hp, st.maxHp);

  // Movimiento
  let mx = 0, my = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (mx || my) {
    const l = Math.hypot(mx, my);
    mx /= l; my /= l;
    player.dir = { x: mx, y: my };
    moveEnt(player, mx * st.speed * dt, my * st.speed * dt, 9, false);
    player.walk += dt;
  }

  player.atkCd -= dt; player.swing -= dt; player.hurtT -= dt; player.potCd -= dt;
  if (mouse.down) {
    const wx = mouse.x + cam.x - player.x, wy = mouse.y + cam.y - player.y, l = Math.hypot(wx, wy) || 1;
    player.dir = { x: wx / l, y: wy / l };
    attack(st);
  }
  if (keys.has('Space') || keys.has('KeyJ')) attack(st);

  // Regeneración: rápida en la aldea, lenta fuera.
  const safe = inVillage(player.x, player.y);
  player.hp = Math.min(st.maxHp, player.hp + st.maxHp * (safe ? 0.08 : 0.004) * dt);

  // Enemigos
  for (const e of enemies) {
    if (e.persistent) {
      updateBoss(e, dt, st, safe);
      if (state !== 'play') return;
      continue;
    }
    const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (d > 1100) continue;
    e.atkCd -= dt; e.hitT -= dt; e.anim += dt;
    let vx, vy;
    if (d < e.type.aggro && !safe) {
      vx = dx / d; vy = dy / d;
    } else {
      e.wanderT -= dt;
      if (e.wanderT <= 0) {
        e.wanderT = rand(1, 4);
        const a = Math.random() * Math.PI * 2, still = Math.random() < 0.4;
        e.wx = still ? 0 : Math.cos(a) * 0.5; e.wy = still ? 0 : Math.sin(a) * 0.5;
      }
      vx = e.wx; vy = e.wy;
    }
    if (e.hitT > 0) { vx *= 0.2; vy *= 0.2; }
    if (vx) e.face = Math.sign(vx);
    if (d > e.size + 12) moveEnt(e, vx * e.speed * dt, vy * e.speed * dt, e.size * 0.7, true);
    if (d < e.size + 14 && e.atkCd <= 0 && !safe) {
      e.atkCd = 1;
      hurtPlayer(e.atk * rand(0.85, 1.15), st);
      if (state !== 'play') return;
    }
  }
  // Separación para que no se amontonen.
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    if (Math.abs(a.x - player.x) > 700 || Math.abs(a.y - player.y) > 700) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.size + b.size;
      if (d > 0 && d < min) {
        const push = (min - d) / 2;
        moveEnt(a, (-dx / d) * push, (-dy / d) * push, a.size * 0.7, true);
        moveEnt(b, (dx / d) * push, (dy / d) * push, b.size * 0.7, true);
      }
    }
  }

  // Botín
  for (const l of loot) {
    l.t += dt;
    if (Math.hypot(l.x - player.x, l.y - player.y) > 24) continue;
    if (l.potion) {
      if (player.potions >= MAX_POTIONS) continue;
      player.potions++; l.taken = true;
      log('Recoges una poción', '#6dff8a');
    } else if (player.inv.length < MAX_INV) {
      player.inv.push(l.item); l.taken = true;
      log(`Obtienes: ${itemLabel(l.item)} (${RARITIES[l.item.rarity].name})`, RARITIES[l.item.rarity].color);
    } else if (!l.warned) {
      l.warned = true;
      log('Mochila llena: vende o tira objetos (I)', '#ff8a8a');
    }
  }
  loot = loot.filter((l) => !l.taken);

  // Ataques especiales de los jefes.
  for (const h of hazards) {
    h.t += dt;
    if (!h.hit && h.t >= h.delay) {
      h.hit = true;
      if (Math.hypot(player.x - h.x, player.y - h.y) < h.r + 6) { hurtPlayer(h.dmg, st); if (state !== 'play') return; }
    }
  }
  hazards = hazards.filter((h) => h.t < h.delay + 0.25);
  for (const p of projectiles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (solidTile(Math.floor(p.x / TILE), Math.floor(p.y / TILE))) p.life = 0;
    else if (Math.hypot(player.x - p.x, player.y - p.y) < 14) {
      p.life = 0; hurtPlayer(p.dmg, st);
      if (state !== 'play') return;
    }
  }
  projectiles = projectiles.filter((p) => p.life > 0);

  // Aparición y desaparición de enemigos alrededor del jugador.
  enemies = enemies.filter((e) => e.persistent || Math.hypot(e.x - player.x, e.y - player.y) < 2300);
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = 0.5;
    const near = enemies.filter((e) => !e.persistent && Math.hypot(e.x - player.x, e.y - player.y) < 1600).length;
    if (near < ENEMY_TARGET) spawnEnemy();
  }
  for (const r of respawns) {
    if (time >= r.at && Math.hypot(player.x - r.spec.x, player.y - r.spec.y) > 900) { enemies.push(makeBoss(r.spec)); r.done = true; }
  }
  respawns = respawns.filter((r) => !r.done);
  saveT -= dt;
  if (saveT <= 0) { saveT = 15; save(); }
}

// ---------------------------------------------------------------- Dibujo
function drawTile(t, x, y, sx, sy) {
  const i = y * MAP_W + x, r = deco[i];
  const grass = grassColor(x, y);
  switch (t) {
    case T.GRASS:
      ctx.fillStyle = grass; ctx.fillRect(sx, sy, TILE, TILE);
      if (r > 0.7) { ctx.fillStyle = 'rgba(0,0,0,0.13)'; ctx.fillRect(sx + r * 20, sy + 8, 2, 5); ctx.fillRect(sx + r * 20 + 4, sy + 10, 2, 4); }
      if (r < 0.03) { ctx.fillStyle = r < 0.015 ? '#f2e46b' : '#f08bd0'; ctx.fillRect(sx + 12, sy + 14, 3, 3); }
      break;
    case T.TREE: {
      ctx.fillStyle = grass; ctx.fillRect(sx, sy, TILE, TILE);
      const d = tileDist(x, y);
      ctx.fillStyle = '#5a3d22'; ctx.fillRect(sx + 13, sy + 18, 6, 12);
      ctx.fillStyle = d > 140 ? '#4a3f55' : d > 90 ? '#56523a' : d > 40 ? '#24502a' : '#2e6427';
      ctx.beginPath(); ctx.arc(sx + 16, sy + 13, 12 + r * 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath(); ctx.arc(sx + 12, sy + 9, 5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case T.WATER:
      ctx.fillStyle = '#2b62a3'; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(sx + 4 + Math.sin(time * 2 + x) * 3, sy + 10 + r * 10, 10, 2);
      break;
    case T.PATH:
      ctx.fillStyle = '#9c7f55'; ctx.fillRect(sx, sy, TILE, TILE);
      if (r > 0.6) { ctx.fillStyle = '#866c47'; ctx.fillRect(sx + r * 24, sy + 6 + r * 12, 3, 3); }
      break;
    case T.ROCK:
      ctx.fillStyle = grass; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = '#6f6c64';
      ctx.beginPath(); ctx.moveTo(sx + 4, sy + 28); ctx.lineTo(sx + 8, sy + 8); ctx.lineTo(sx + 20, sy + 4); ctx.lineTo(sx + 29, sy + 14); ctx.lineTo(sx + 28, sy + 28); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8d8a80'; ctx.fillRect(sx + 10, sy + 9, 8, 4);
      break;
    case T.ARENA:
      ctx.fillStyle = '#6e655a'; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = '#5f574d'; ctx.fillRect(sx, sy + 15, TILE, 2); ctx.fillRect(sx + ((y & 1) ? 8 : 24), sy, 2, 15); ctx.fillRect(sx + ((y & 1) ? 24 : 8), sy + 17, 2, 15);
      break;
    default: // aldea (suelo, casas y herrería se dibujan encima)
      ctx.fillStyle = '#b0915f'; ctx.fillRect(sx, sy, TILE, TILE);
      if (r > 0.8) { ctx.fillStyle = '#9d7f50'; ctx.fillRect(sx + r * 20, sy + r * 20, 4, 3); }
  }
}

function drawHouse(h) {
  const sx = h.x * TILE - cam.x, sy = h.y * TILE - cam.y;
  ctx.fillStyle = '#8a5a3b'; ctx.fillRect(sx + 4, sy + 24, 56, 38);
  ctx.fillStyle = '#9e3b2f'; ctx.fillRect(sx, sy + 4, 64, 26);
  ctx.fillStyle = '#7d2c23'; for (let k = 0; k < 4; k++) ctx.fillRect(sx, sy + 8 + k * 6, 64, 2);
  ctx.fillStyle = '#4a2e1c'; ctx.fillRect(sx + 26, sy + 42, 12, 20);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(sx + 10, sy + 38, 9, 9); ctx.fillRect(sx + 45, sy + 38, 9, 9);
}

function drawForge() {
  const sx = forge.x * TILE - cam.x, sy = forge.y * TILE - cam.y;
  ctx.fillStyle = '#5e5a55'; ctx.fillRect(sx, sy, TILE, TILE);
  const flick = 0.6 + Math.sin(time * 12) * 0.2;
  ctx.fillStyle = `rgba(255,140,40,${flick})`;
  ctx.beginPath(); ctx.arc(sx + 16, sy + 8, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2d2d33';
  ctx.fillRect(sx + 6, sy + 16, 20, 6); ctx.fillRect(sx + 11, sy + 22, 10, 4); ctx.fillRect(sx + 8, sy + 26, 16, 4);
  if (nearForge()) {
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#000a'; ctx.fillRect(sx - 34, sy - 24, 100, 18);
    ctx.fillStyle = '#ffd34d'; ctx.fillText('E: Herrería', sx + 16, sy - 11);
  }
}
const nearForge = () => Math.hypot(player.x - (forge.x + 0.5) * TILE, player.y - (forge.y + 0.5) * TILE) < TILE * 2;

function drawLoot(l) {
  const sx = l.x - cam.x, sy = l.y - cam.y + Math.sin(time * 3 + l.x) * 2;
  if (l.potion) {
    ctx.fillStyle = '#e8435a'; ctx.beginPath(); ctx.arc(sx, sy + 2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9d0c0'; ctx.fillRect(sx - 2, sy - 8, 4, 5);
    return;
  }
  const c = RARITIES[l.item.rarity].color;
  ctx.globalAlpha = 0.35 + Math.sin(time * 4) * 0.15;
  ctx.fillStyle = c; ctx.beginPath(); ctx.arc(sx, sy, 13, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#7a5530'; ctx.beginPath(); ctx.arc(sx, sy + 2, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5e3f22'; ctx.fillRect(sx - 4, sy - 8, 8, 4);
  ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy + 2, 8, 0, Math.PI * 2); ctx.stroke();
}

function drawPlayer() {
  const sx = player.x - cam.x, sy = player.y - cam.y;
  const bob = Math.sin(player.walk * 14) * 1.5;
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(sx, sy + 11, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
  const hurt = player.hurtT > 0;
  ctx.fillStyle = hurt ? '#ff7070' : '#3a6fd8'; ctx.fillRect(sx - 8, sy - 6 + bob, 16, 15);
  ctx.fillStyle = '#5a3d22'; ctx.fillRect(sx - 8, sy + 3 + bob, 16, 3);
  ctx.fillStyle = hurt ? '#ffb0a0' : '#f1c27d'; ctx.beginPath(); ctx.arc(sx, sy - 12 + bob, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b3b1f'; ctx.fillRect(sx - 7, sy - 20 + bob, 14, 5);
  if (player.eq.casco) { ctx.fillStyle = '#9aa0a8'; ctx.fillRect(sx - 8, sy - 21 + bob, 16, 6); }
  const fx = player.dir.x * 3, fy = player.dir.y * 2;
  if (player.dir.y > -0.5) { ctx.fillStyle = '#222'; ctx.fillRect(sx - 3 + fx, sy - 13 + fy + bob, 2, 2); ctx.fillRect(sx + 2 + fx, sy - 13 + fy + bob, 2, 2); }
  // Espada
  const weap = player.eq.arma;
  const wc = weap ? RARITIES[weap.rarity].color : '#ccc';
  if (player.swing > 0) {
    const ang = Math.atan2(player.swingDir.y, player.swingDir.x);
    const p = 1 - player.swing / 0.16;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(sx, sy - 4, 38, ang - 1.2, ang - 1.2 + 2.4 * p); ctx.stroke();
    const a = ang - 1.2 + 2.4 * p;
    ctx.strokeStyle = wc; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * 10, sy - 4 + Math.sin(a) * 10); ctx.lineTo(sx + Math.cos(a) * 36, sy - 4 + Math.sin(a) * 36); ctx.stroke();
  } else {
    const side = player.dir.x >= 0 ? 1 : -1;
    ctx.strokeStyle = wc; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(sx + side * 10, sy + 2 + bob); ctx.lineTo(sx + side * 14, sy - 14 + bob); ctx.stroke();
  }
}

function drawEnemy(e) {
  const sx = e.x - cam.x, sy = e.y - cam.y, s = e.size, a = e.anim;
  if (sx < -60 || sy < -60 || sx > W + 60 || sy > H + 60) return;
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(sx, sy + s * 0.8, s, s * 0.35, 0, 0, Math.PI * 2); ctx.fill();
  const col = e.hitT > 0 ? '#ffffff' : e.type.color;
  ctx.fillStyle = col;
  let eyeY = sy - s * 0.3, eyeC = '#1a1a1a';
  switch (e.type.shape) {
    case 'slime': {
      const b = Math.sin(a * 6) * 2;
      ctx.beginPath(); ctx.ellipse(sx, sy + 2 - b / 2, s + b / 2, s * 0.8 - b / 2, 0, Math.PI, 0); ctx.lineTo(sx + s, sy + s * 0.6); ctx.lineTo(sx - s, sy + s * 0.6); ctx.fill();
      eyeY = sy - 2;
      break;
    }
    case 'bat': {
      const f = Math.sin(a * 18) * s * 0.7;
      ctx.beginPath(); ctx.moveTo(sx - 4, sy - 6); ctx.lineTo(sx - s * 1.8, sy - 6 - f); ctx.lineTo(sx - 6, sy + 4); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx + 4, sy - 6); ctx.lineTo(sx + s * 1.8, sy - 6 - f); ctx.lineTo(sx + 6, sy + 4); ctx.fill();
      ctx.beginPath(); ctx.arc(sx, sy - 4, s * 0.65, 0, Math.PI * 2); ctx.fill();
      eyeY = sy - 6; eyeC = '#ff4040';
      break;
    }
    case 'wolf': {
      ctx.beginPath(); ctx.ellipse(sx, sy, s, s * 0.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + e.face * s * 0.9, sy - s * 0.4, s * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(sx + e.face * s * 0.6 - 3, sy - s, 4, 6);
      eyeY = sy - s * 0.5; eyeC = '#ffd34d';
      ctx.fillStyle = eyeC; ctx.fillRect(sx + e.face * s * 1.05 - 1, eyeY, 3, 3);
      eyeC = null;
      break;
    }
    case 'skel':
      ctx.fillRect(sx - s * 0.5, sy - s * 0.2, s, s * 1.1);
      ctx.fillStyle = e.hitT > 0 ? '#fff' : '#3a3a3a';
      for (let k = 0; k < 3; k++) ctx.fillRect(sx - s * 0.4, sy + k * 4, s * 0.8, 1.5);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx, sy - s * 0.6, s * 0.6, 0, Math.PI * 2); ctx.fill();
      eyeY = sy - s * 0.7;
      break;
    case 'orc':
      ctx.beginPath(); ctx.arc(sx, sy, s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f4f0e0'; ctx.fillRect(sx - 6, sy + 2, 3, 5); ctx.fillRect(sx + 3, sy + 2, 3, 5);
      eyeY = sy - s * 0.35; eyeC = '#ff3030';
      break;
    case 'wraith': {
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(sx, sy - s * 0.3, s, Math.PI, 0);
      const w = Math.sin(a * 8) * 3;
      ctx.lineTo(sx + s, sy + s * 0.7); ctx.lineTo(sx + s * 0.5, sy + s * 0.4 + w); ctx.lineTo(sx, sy + s * 0.8); ctx.lineTo(sx - s * 0.5, sy + s * 0.4 - w); ctx.lineTo(sx - s, sy + s * 0.7);
      ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      eyeY = sy - s * 0.4; eyeC = '#0b2a3a';
      break;
    }
    case 'demon':
      ctx.beginPath(); ctx.arc(sx, sy, s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a1414';
      ctx.beginPath(); ctx.moveTo(sx - s * 0.7, sy - s * 0.6); ctx.lineTo(sx - s * 0.9, sy - s * 1.4); ctx.lineTo(sx - s * 0.3, sy - s * 0.85); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx + s * 0.7, sy - s * 0.6); ctx.lineTo(sx + s * 0.9, sy - s * 1.4); ctx.lineTo(sx + s * 0.3, sy - s * 0.85); ctx.fill();
      eyeY = sy - s * 0.3; eyeC = '#ffe14d';
      break;
    case 'golem':
      ctx.fillRect(sx - s, sy - s, s * 2, s * 1.8);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(sx - s * 0.4, sy - s * 0.2, 2, s); ctx.fillRect(sx + s * 0.3, sy - s * 0.8, 2, s * 0.7);
      eyeY = sy - s * 0.5; eyeC = '#5ff2ff';
      break;
  }
  const es = Math.max(3, Math.round(s / 6));
  if (eyeC) { ctx.fillStyle = eyeC; ctx.fillRect(sx - s * 0.35, eyeY, es, es); ctx.fillRect(sx + s * 0.35 - es, eyeY, es, es); }
  if (e.elite) { ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, s * 1.45, 0, Math.PI * 2); ctx.stroke(); }
  if (e.persistent) {
    // Corona y aura de jefe.
    const big = e.boss === 'boss';
    ctx.strokeStyle = big ? '#ff3b3b88' : '#ff9a5a77'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sx, sy, s * 1.35 + Math.sin(time * 4) * 2, 0, Math.PI * 2); ctx.stroke();
    const cy = sy - s * 1.25, cw = s * 0.9;
    ctx.fillStyle = big ? '#ffcc33' : '#d9a03a';
    ctx.beginPath(); ctx.moveTo(sx - cw / 2, cy + cw * 0.4); ctx.lineTo(sx - cw / 2, cy); ctx.lineTo(sx - cw / 4, cy + cw * 0.2); ctx.lineTo(sx, cy - cw * 0.1);
    ctx.lineTo(sx + cw / 4, cy + cw * 0.2); ctx.lineTo(sx + cw / 2, cy); ctx.lineTo(sx + cw / 2, cy + cw * 0.4); ctx.closePath(); ctx.fill();
    if (e.windup > 0) {
      ctx.strokeStyle = 'rgba(255,60,60,0.5)'; ctx.lineWidth = s;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + e.cvx * 260, sy + e.cvy * 260); ctx.stroke();
    }
    const by = cy - 14;
    ctx.font = `bold ${big ? 14 : 12}px system-ui, sans-serif`; ctx.textAlign = 'center';
    ctx.fillStyle = '#000'; ctx.fillText(`${e.name} · Nv ${e.lvl}`, sx + 1, by + 1);
    ctx.fillStyle = big ? '#ff6b6b' : '#ffb27a'; ctx.fillText(`${e.name} · Nv ${e.lvl}`, sx, by);
    if (!big) {
      const bw = s * 2.4;
      ctx.fillStyle = '#000a'; ctx.fillRect(sx - bw / 2 - 1, by + 4, bw + 2, 7);
      ctx.fillStyle = '#ff7a3a'; ctx.fillRect(sx - bw / 2, by + 5, bw * Math.max(0, e.hp / e.maxHp), 5);
    }
    return;
  }
  // Barra de vida y nivel
  const near = Math.hypot(e.x - player.x, e.y - player.y) < 260;
  if (e.hp < e.maxHp || near) {
    const bw = Math.max(26, s * 2.2), by = sy - s * 1.5 - 10;
    ctx.fillStyle = '#000a'; ctx.fillRect(sx - bw / 2 - 1, by - 1, bw + 2, 6);
    ctx.fillStyle = e.elite ? '#ffb03a' : '#e04646'; ctx.fillRect(sx - bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), 4);
    ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = e.elite ? '#ffd34d' : '#ddd';
    ctx.fillText(`${e.elite ? 'Élite · ' : ''}${e.type.name} Nv ${e.lvl}`, sx, by - 3);
  }
}

function bar(x, y, w, h, frac, color, label) {
  ctx.fillStyle = '#0008'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.strokeStyle = '#ffffff30'; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h - 3);
}

function drawHud() {
  const st = stats();
  ctx.fillStyle = 'rgba(16,12,22,0.78)'; ctx.fillRect(10, 10, 250, 104);
  ctx.strokeStyle = '#c9a24a88'; ctx.strokeRect(10.5, 10.5, 249, 103);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`Nivel ${player.level}`, 20, 31);
  const zl = zoneLevel(player.x, player.y), safe = inVillage(player.x, player.y);
  ctx.textAlign = 'right'; ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = safe ? '#8fe08f' : zl > player.level + 2 ? '#ff7070' : '#d8cfb8';
  ctx.fillText(safe ? 'Aldea de Valdren (segura)' : `Zona de peligro ${zl}`, 250, 30);
  bar(20, 40, 230, 16, player.hp / st.maxHp, '#c93a3a', `Vida ${Math.ceil(player.hp)} / ${st.maxHp}`);
  bar(20, 60, 230, 12, player.xp / xpNeed(player.level), '#7c4fd6', `XP ${player.xp} / ${xpNeed(player.level)}`);
  ctx.textAlign = 'left'; ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#ffd34d'; ctx.fillText(`● ${player.gold} oro`, 20, 94);
  ctx.fillStyle = '#ff7a8a'; ctx.fillText(`⚗ ${player.potions} pociones`, 100, 94);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffa630'; ctx.fillText(`☠ ${player.defeated.length}/${BOSSES.length}`, 250, 94); ctx.textAlign = 'left';
  if (player.points > 0) {
    ctx.fillStyle = `rgba(255,224,102,${0.7 + Math.sin(time * 5) * 0.3})`; ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(`★ ${player.points} puntos sin usar (I)`, 20, 108);
  }

  // Minimapa de la zona cercana (M abre el mapa completo)
  const ms = Math.min(150, W * 0.22), mx = W - ms - 10, my = 10, view = 100;
  const ox = clamp(player.x / TILE - view / 2, 0, MAP_W - view), oy = clamp(player.y / TILE - view / 2, 0, MAP_H - view);
  const toMini = (px, py) => [mx + (px / TILE - ox) * ms / view, my + (py / TILE - oy) * ms / view];
  ctx.fillStyle = '#000a'; ctx.fillRect(mx - 3, my - 3, ms + 6, ms + 6);
  ctx.imageSmoothingEnabled = false; ctx.drawImage(minimap, ox, oy, view, view, mx, my, ms, ms);
  for (const e of enemies) {
    if (!e.persistent) continue;
    const [px, py] = toMini(e.x, e.y);
    if (px < mx || py < my || px > mx + ms || py > my + ms) continue;
    ctx.fillStyle = e.boss === 'boss' ? '#ff3b3b' : '#ff9a3a';
    ctx.beginPath(); ctx.arc(px, py, e.boss === 'boss' ? 4 : 3, 0, Math.PI * 2); ctx.fill();
  }
  const [ppx, ppy] = toMini(player.x, player.y);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ppx, ppy, 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c9a24a'; ctx.strokeRect(mx - 0.5, my - 0.5, ms + 1, ms + 1);
  ctx.fillStyle = '#ffffffaa'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('M: mapa', mx + ms, my + ms + 14);

  // Barra del jefe activo
  const boss = enemies.filter((e) => e.persistent && e.active).sort((a, b) => (b.boss === 'boss') - (a.boss === 'boss'))[0];
  if (boss && boss.boss === 'boss') {
    const bw = Math.min(520, W - 40), bx = (W - bw) / 2, byy = W < 820 ? 130 : 22;
    ctx.fillStyle = 'rgba(16,12,22,0.85)'; ctx.fillRect(bx - 8, byy - 6, bw + 16, 44);
    ctx.textAlign = 'center'; ctx.font = 'bold 15px Georgia, serif'; ctx.fillStyle = '#ff8a7a';
    ctx.fillText(`${boss.name} · Nivel ${boss.lvl}`, W / 2, byy + 11);
    bar(bx, byy + 18, bw, 14, boss.hp / boss.maxHp, '#b3242b', `${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp}`);
  }

  // Registro de eventos
  ctx.textAlign = 'left'; ctx.font = '13px system-ui, sans-serif';
  let ly = H - 40;
  for (let i = logs.length - 1; i >= 0; i--) {
    const l = logs[i];
    const alpha = clamp(1 - (l.t - 6) / 2, 0, 1);
    if (alpha <= 0) continue;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#000a'; ctx.fillRect(10, ly - 14, ctx.measureText(l.text).width + 12, 19);
    ctx.fillStyle = l.color; ctx.fillText(l.text, 16, ly);
    ly -= 22;
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff99'; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('WASD mover · Espacio/clic atacar · Q poción · I personaje · E herrería · M mapa', W - 12, H - 12);
}

function render() {
  ctx.fillStyle = '#0f0c14'; ctx.fillRect(0, 0, W, H);
  if (state === 'title') return;
  cam.x = Math.round(clamp(player.x - W / 2, 0, Math.max(0, MAP_W * TILE - W)));
  cam.y = Math.round(clamp(player.y - H / 2, 0, Math.max(0, MAP_H * TILE - H)));
  const x0 = Math.floor(cam.x / TILE), y0 = Math.floor(cam.y / TILE);
  const x1 = Math.min(MAP_W - 1, Math.ceil((cam.x + W) / TILE)), y1 = Math.min(MAP_H - 1, Math.ceil((cam.y + H) / TILE));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) drawTile(map[y * MAP_W + x], x, y, x * TILE - cam.x, y * TILE - cam.y);
  for (const h of houses) drawHouse(h);
  drawForge();
  for (const l of loot) drawLoot(l);
  for (const h of hazards) {
    const sx = h.x - cam.x, sy = h.y - cam.y, p = Math.min(1, h.t / h.delay);
    if (h.hit) {
      ctx.fillStyle = 'rgba(255,170,60,0.55)';
      ctx.beginPath(); ctx.arc(sx, sy, h.r, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(220,30,30,0.18)'; ctx.strokeStyle = 'rgba(255,60,60,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, h.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,40,40,0.35)';
      ctx.beginPath(); ctx.arc(sx, sy, h.r * p, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const pr of projectiles) {
    const sx = pr.x - cam.x, sy = pr.y - cam.y;
    ctx.fillStyle = '#ff5a3a'; ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pr.color; ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
  }
  const ents = enemies.filter((e) => Math.abs(e.x - player.x) < W && Math.abs(e.y - player.y) < H);
  ents.push(player);
  ents.sort((a, b) => a.y - b.y);
  for (const e of ents) e === player ? drawPlayer() : drawEnemy(e);
  for (const t of texts) {
    ctx.globalAlpha = 1 - t.t / t.life;
    ctx.font = `bold ${t.size}px system-ui, sans-serif`; ctx.textAlign = 'center';
    ctx.fillStyle = '#000'; ctx.fillText(t.text, t.x - cam.x + 1, t.y - cam.y - t.t * 30 + 1);
    ctx.fillStyle = t.color; ctx.fillText(t.text, t.x - cam.x, t.y - cam.y - t.t * 30);
  }
  ctx.globalAlpha = 1;
  if (player.hp < stats().maxHp * 0.25 && state === 'play') {
    ctx.fillStyle = `rgba(200,0,0,${0.12 + Math.sin(time * 6) * 0.06})`; ctx.fillRect(0, 0, W, H);
  }
  drawHud();
  if (state === 'map') drawWorldMap();
}

function drawWorldMap() {
  ctx.fillStyle = 'rgba(8,6,12,0.88)'; ctx.fillRect(0, 0, W, H);
  const size = Math.min(W - 32, H - 110), mx = (W - size) / 2, my = 50;
  const k = size / (MAP_W * TILE);
  ctx.imageSmoothingEnabled = false; ctx.drawImage(minimap, mx, my, size, size);
  ctx.strokeStyle = '#c9a24a'; ctx.lineWidth = 2; ctx.strokeRect(mx - 1, my - 1, size + 2, size + 2);
  ctx.textAlign = 'center'; ctx.font = 'bold 20px Georgia, serif'; ctx.fillStyle = '#ffd34d';
  ctx.fillText('Mapa de Valdren', W / 2, 32);
  for (const spec of bossSpecs) {
    const px = mx + spec.x * k, py = my + spec.y * k;
    const alive = enemies.some((e) => e.spec === spec);
    if (spec.kind === 'boss') {
      const done = player.defeated.includes(spec.id);
      ctx.fillStyle = alive ? '#ff3b3b' : '#777'; ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.fillText(done ? '✓' : '☠', px, py + 4);
      ctx.fillStyle = '#ffb0a0'; ctx.font = '12px system-ui, sans-serif'; ctx.fillText(spec.def.name.split(',')[0], px, py - 13);
    } else {
      ctx.fillStyle = alive ? '#ff9a3a' : '#666'; ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(mx + VCX * k, my + VCY * k, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mx + player.x * k, my + player.y * k, 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke();
  const legend = [['#fff', 'Tú'], ['#ffd34d', 'Aldea'], ['#ff3b3b', 'Jefe'], ['#ff9a3a', 'Mini jefe'], ['#777', 'Derrotado']];
  ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'left';
  const widths = legend.map(([, t]) => ctx.measureText(t).width + 30);
  let lx = W / 2 - widths.reduce((a, b) => a + b, 0) / 2;
  const ly = my + size + 22;
  legend.forEach(([c, t], i) => {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(lx + 5, ly - 4, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d8cfb8'; ctx.fillText(t, lx + 14, ly);
    lx += widths[i];
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff88'; ctx.fillText('Pulsa M para cerrar', W / 2, ly + 18);
}

// ---------------------------------------------------------------- Menús (HTML)
const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove('hidden');
const hide = (id) => $(id).classList.add('hidden');

function findItem(id) {
  for (const slot in player.eq) if (player.eq[slot] && player.eq[slot].id === id) return { it: player.eq[slot], where: 'eq' };
  const it = player.inv.find((i) => i.id === id);
  return it ? { it, where: 'inv' } : null;
}

function itemCell(it, extra = '') {
  if (!it) return `<div class="cell empty">${extra}</div>`;
  const r = RARITIES[it.rarity];
  const better = extra === '' && itemScore(it) > itemScore(player.eq[it.slot]) ? '<span class="better">▲</span>' : '';
  return `<button class="cell ${selected === it.id ? 'sel' : ''}" style="--rc:${r.color}" data-act="sel" data-id="${it.id}" title="${esc(itemLabel(it))}">
    <span class="icon">${SLOT_ICONS[it.slot]}</span>${it.up ? `<span class="up">+${it.up}</span>` : ''}${better}</button>`;
}

function renderInventory() {
  const st = stats();
  const statRows = ['fue', 'def', 'vit', 'agi'].map((k) => {
    const extra = st[k] - player.base[k];
    return `<div class="stat-row"><div><b>${STAT_NAMES[k]}</b> <span class="muted">${STAT_DESC[k]}</span></div>
      <div class="stat-val">${st[k]}${extra ? ` <span class="bonus">(+${extra})</span>` : ''}
      ${player.points > 0 ? `<button class="plus" data-act="stat" data-k="${k}">+</button>` : ''}</div></div>`;
  }).join('');
  const eqRows = Object.keys(SLOTS).map((slot) => `<div class="eq-row">${itemCell(player.eq[slot], SLOT_ICONS[slot])}<div><div class="muted">${SLOTS[slot]}</div>${player.eq[slot] ? `<div style="color:${RARITIES[player.eq[slot].rarity].color}">${esc(itemLabel(player.eq[slot]))}</div>` : '<div class="muted">— vacío —</div>'}</div></div>`).join('');
  const cells = [];
  for (let i = 0; i < MAX_INV; i++) cells.push(itemCell(player.inv[i]));

  let details = '<p class="muted">Selecciona un objeto para ver sus detalles. ▲ indica que es mejor que el que llevas.</p>';
  const found = selected && findItem(selected);
  if (found) {
    const { it, where } = found, r = RARITIES[it.rarity];
    const cur = player.eq[it.slot];
    let compare = '';
    if (where === 'inv' && cur) {
      const diffs = [];
      const dA = itemAtk(it) - itemAtk(cur), dD = itemDef(it) - itemDef(cur);
      if (dA) diffs.push(`Ataque ${dA > 0 ? '+' : ''}${dA}`);
      if (dD) diffs.push(`Defensa ${dD > 0 ? '+' : ''}${dD}`);
      for (const k of ['fue', 'def', 'vit', 'agi']) {
        const d = (it.bonus[k] !== undefined ? itemBonus(it, k) : 0) - (cur.bonus[k] !== undefined ? itemBonus(cur, k) : 0);
        if (d) diffs.push(`${STAT_NAMES[k]} ${d > 0 ? '+' : ''}${d}`);
      }
      compare = `<div class="compare">Frente a lo equipado: ${diffs.length ? diffs.map((d) => `<span class="${d.includes('-') ? 'neg' : 'pos'}">${d}</span>`).join(' · ') : 'igual'}</div>`;
    }
    const btns = where === 'inv'
      ? `<button data-act="equip" data-id="${it.id}">Equipar</button><button data-act="sell" data-id="${it.id}">Vender (${sellValue(it)} oro)</button>`
      : `<button data-act="unequip" data-id="${it.id}">Quitar</button>`;
    details = `<div class="item-name" style="color:${r.color}">${esc(itemLabel(it))}</div>
      <div class="muted">${r.name} · ${SLOTS[it.slot]} · Nivel de objeto ${it.ilvl}</div>
      <ul>${itemLines(it).map((l) => `<li>${l}</li>`).join('') || '<li class="muted">Sin estadísticas</li>'}</ul>${compare}<div class="btns">${btns}</div>`;
  }

  $('inventory').innerHTML = `
    <div class="panel-head"><h2>Personaje</h2><button class="close" data-act="close">✕</button></div>
    <div class="inv-grid">
      <section>
        <h3>Estadísticas · Nivel ${player.level}</h3>
        <div class="points ${player.points ? 'has' : ''}">Puntos disponibles: <b>${player.points}</b></div>
        ${statRows}
        <div class="derived">
          <div>Ataque <b>${st.atk}</b></div><div>Armadura <b>${Math.round(st.armor)}</b></div>
          <div>Vida <b>${Math.ceil(player.hp)}/${st.maxHp}</b></div><div>Crítico <b>${Math.round(st.crit * 100)}%</b></div>
          <div>Ataques/s <b>${(1 / st.cd).toFixed(1)}</b></div><div>Enemigos <b>${player.kills}</b></div>
        </div>
        <div class="gold">● ${player.gold} oro · ⚗ ${player.potions} pociones</div>
      </section>
      <section><h3>Equipo</h3>${eqRows}</section>
      <section><h3>Mochila (${player.inv.length}/${MAX_INV})</h3><div class="bag">${cells.join('')}</div></section>
    </div>
    <div class="details">${details}</div>`;
}

function renderForge() {
  const all = [...Object.values(player.eq).filter(Boolean).map((it) => ({ it, eq: true })), ...player.inv.map((it) => ({ it, eq: false }))];
  const rows = all.map(({ it, eq }) => {
    const r = RARITIES[it.rarity];
    const cost = upgradeCost(it);
    const maxed = it.up >= MAX_UP;
    const next = { ...it, up: it.up + 1 };
    const gain = [];
    if (it.atk) gain.push(`Ataque ${itemAtk(it)} → ${itemAtk(next)}`);
    if (it.def) gain.push(`Defensa ${itemDef(it)} → ${itemDef(next)}`);
    if ((it.up + 1) % 3 === 0 && Object.keys(it.bonus).length) gain.push('+1 a sus bonus');
    return `<div class="forge-row">
      <span class="icon-s" style="--rc:${r.color}">${SLOT_ICONS[it.slot]}</span>
      <div class="grow"><div style="color:${r.color}">${esc(itemLabel(it))} ${eq ? '<span class="tag">equipado</span>' : ''}</div>
      <div class="muted">${maxed ? 'Mejora máxima' : gain.join(' · ') || 'Sube sus bonus cada 3 mejoras'}</div></div>
      ${maxed ? '' : `<button data-act="upgrade" data-id="${it.id}" ${player.gold < cost ? 'disabled' : ''}>Mejorar (${cost} oro)</button>`}
    </div>`;
  }).join('');
  $('forge').innerHTML = `
    <div class="panel-head"><h2>Herrería de Valdren</h2><button class="close" data-act="close">✕</button></div>
    <p class="muted">«Tráeme oro y haré que tu equipo brille.» Cada mejora sube un 15% el ataque o la defensa del objeto, hasta +${MAX_UP}.</p>
    <div class="gold">● ${player.gold} oro · ⚗ ${player.potions}/${MAX_POTIONS} pociones
      <button data-act="potion" ${player.gold < potionPrice() || player.potions >= MAX_POTIONS ? 'disabled' : ''}>Comprar poción (${potionPrice()} oro)</button></div>
    <div class="forge-list">${rows || '<p class="muted">No tienes objetos.</p>'}</div>`;
}

function openPanel(name) {
  state = name; mouse.down = false; keys.clear();
  if (name === 'inventory') renderInventory(); else renderForge();
  show(name);
}
function closePanels() {
  hide('inventory'); hide('forge');
  state = 'play'; selected = null;
  save();
}

function handlePanelClick(ev) {
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act, id = b.dataset.id;
  if (act === 'close') { closePanels(); return; }
  if (act === 'stat' && player.points > 0) {
    const before = stats().maxHp;
    player.base[b.dataset.k]++; player.points--;
    player.hp += stats().maxHp - before;
  } else if (act === 'sel') {
    selected = selected === id ? null : id;
  } else if (act === 'equip') {
    const idx = player.inv.findIndex((i) => i.id === id);
    if (idx >= 0) {
      const it = player.inv[idx], old = player.eq[it.slot];
      player.eq[it.slot] = it;
      if (old) player.inv[idx] = old; else player.inv.splice(idx, 1);
    }
  } else if (act === 'unequip') {
    const f = findItem(id);
    if (f && player.inv.length < MAX_INV) { player.eq[f.it.slot] = null; player.inv.push(f.it); }
    else log('No hay espacio en la mochila', '#ff8a8a');
  } else if (act === 'sell') {
    const idx = player.inv.findIndex((i) => i.id === id);
    if (idx >= 0) { player.gold += sellValue(player.inv[idx]); player.inv.splice(idx, 1); selected = null; }
  } else if (act === 'upgrade') {
    const f = findItem(id);
    if (f && player.gold >= upgradeCost(f.it) && f.it.up < MAX_UP) {
      player.gold -= upgradeCost(f.it); f.it.up++;
      log(`¡${itemLabel(f.it)}!`, RARITIES[f.it.rarity].color);
    }
  } else if (act === 'potion') {
    if (player.gold >= potionPrice() && player.potions < MAX_POTIONS) { player.gold -= potionPrice(); player.potions++; }
  }
  player.hp = Math.min(player.hp, stats().maxHp);
  state === 'inventory' ? renderInventory() : renderForge();
}
$('inventory').addEventListener('click', handlePanelClick);
$('forge').addEventListener('click', handlePanelClick);

// ---------------------------------------------------------------- Guardado
function save() {
  if (state === 'title') return;
  const { atkCd, swing, swingDir, hurtT, potCd, walk, ...data } = player;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, player: data })); } catch (e) { /* sin almacenamiento disponible */ }
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && data.v === 1 ? data.player : null;
  } catch (e) { return null; }
}

function startGame(saved) {
  player = Object.assign(newPlayer(), saved || {});
  if (!saved) player.hp = stats().maxHp;
  // Las partidas del mapa anterior empiezan en la aldea del mapa nuevo.
  if (player.mapV !== MAP_VERSION || solidTile(Math.floor(player.x / TILE), Math.floor(player.y / TILE))) {
    player.x = VCX; player.y = VCY + TILE * 2; player.mapV = MAP_VERSION;
  }
  if (!Array.isArray(player.defeated)) player.defeated = [];
  enemies = []; loot = []; texts = []; logs = []; hazards = []; projectiles = []; respawns = [];
  for (const spec of bossSpecs) enemies.push(makeBoss(spec));
  for (let i = 0; i < ENEMY_TARGET; i++) spawnEnemy(450);
  hide('title');
  state = 'play';
  log(saved ? '¡Bienvenido de vuelta a Valdren!' : 'Valdren te necesita: los monstruos acechan fuera de la aldea.', '#ffe9b0');
  if (!saved) log('Cuanto más te alejes, más fuertes son los enemigos (y mejor su botín).', '#d8cfb8');
  save();
}

// ---------------------------------------------------------------- Entrada
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (state === 'play') {
    keys.add(e.code);
    if (e.code === 'KeyI' || e.code === 'Tab') openPanel('inventory');
    else if (e.code === 'KeyE' && nearForge()) openPanel('forge');
    else if (e.code === 'KeyQ') usePotion();
    else if (e.code === 'KeyM') { state = 'map'; keys.clear(); mouse.down = false; }
  } else if (state === 'map' && (e.code === 'KeyM' || e.code === 'Escape')) {
    state = 'play';
  } else if ((state === 'inventory' || state === 'forge') && (e.code === 'Escape' || e.code === 'KeyI' || e.code === 'Tab' || (e.code === 'KeyE' && state === 'forge'))) {
    closePanels();
  } else if (state === 'dead' && (e.code === 'Enter' || e.code === 'Space')) {
    respawn();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.down = false; });
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; if (e.button === 0) mouse.down = true; });
window.addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

$('btn-new').addEventListener('click', () => {
  // Confirmación en dos clics (algunos entornos bloquean confirm()).
  const btn = $('btn-new');
  if (loadSave() && !btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = '¿Seguro? Se borra la partida guardada';
    return;
  }
  startGame(null);
});
$('btn-continue').addEventListener('click', () => { const s = loadSave(); if (s) startGame(s); });
$('btn-respawn').addEventListener('click', respawn);
if (loadSave()) $('btn-continue').classList.remove('hidden');

// ---------------------------------------------------------------- Bucle principal
genMap(WORLD_SEED);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Acceso para pruebas automáticas desde la consola.
window.__game = { get player() { return player; }, get enemies() { return enemies; }, get state() { return state; }, stats, makeItem, gainXp };
})();
