// 精锐部队 (0.6.0; not in the ROM): an officer at level 6 or above may turn his troops into an elite unit, for one 命令书 and
// gold from his city (special 500, generic 300). Special elites belong to a house or to named officers (data/elites.json,
// bound by name in game.js), generic ones follow the officer's 兵种 (平 骑士 / 山 材官 / 水 楼船). Each house keeps at most one
// special and one generic per ten officers (方案甲). The unit goes with the man: captured, gone over or back from 下野, he keeps
// it, and it counts against his new house. g.elites is set on a new game, so an older record plays as before.
import { data, eliteBind, eliteOf, officersOf, citiesOf, officerCity, NONE } from './game.js';

export const ELITE_LEVEL = 6;
// The computer's officers reach level 6 far less often than the player's (AI-vs-AI wars give little experience; 50 games of
// 天下, 0.6.0): they may convert from level 5, so its houses field elites too by the middle of the game.
export const AI_ELITE_LEVEL = 5;
export const ELITE_COST = { special: 500, generic: 300 };
const TERR = { 林: 0, 沙: 1, 平: 2, 河: 3, 山: 4, 城: 5 };

export const eliteCap = (g, f) => Math.floor(officersOf(g, f) / 10);
export function eliteCount(g, f, kind) {
  const T = eliteBind()?.table; if (!T) return 0;
  let n = 0;
  for (const c of citiesOf(g, f)) for (const id of c.officers) { const k = g.officers[id].elite; if (k && T[k]?.kind === kind) n++; }
  return n;
}
// What officer id may become now: [{ key, name, kind, cost, ok, why }]. Empty when the rule is off or he is below level 6.
export function eliteChoices(g, id, minLevel = ELITE_LEVEL) {
  const B = eliteBind(); if (!g.elites || !B) return [];
  const o = g.officers[id], c = officerCity(g, id); if (!c || c.faction === NONE) return [];
  const f = c.faction, keys = [...new Set([...(B.byOfficer[id] ?? []), ...(B.byFaction[f] ?? [])])];
  const gen = B.generic[o.army]; if (gen) keys.push(gen);
  const cur = o.elite ? B.table[o.elite] : null, cap = eliteCap(g, f);
  return keys.filter((k) => B.table[k]).map((key) => {
    const e = B.table[key], cost = ELITE_COST[e.kind];
    let why = null;
    if (o.level < minLevel) why = `需${minLevel}级`;
    else if (o.elite === key) why = '已是此部';
    else if (cur?.kind === 'special') why = '已是特殊精锐';
    else if (cur && e.kind === 'generic') why = '已是通用精锐';
    else if (eliteCount(g, f, e.kind) >= cap) why = cap ? `已达上限 ${cap}` : '武将不足10人';
    else if (c.gold < cost) why = `金不足 ${cost}`;
    return { key, name: e.name, kind: e.kind, cost, ok: !why, why };
  });
}
export function convertElite(g, id, key, minLevel = ELITE_LEVEL) {
  const ch = eliteChoices(g, id, minLevel).find((x) => x.key === key);
  if (!ch?.ok) return { ok: false, msg: ch?.why ?? '不能转职' };
  officerCity(g, id).gold -= ch.cost;
  g.officers[id].elite = key;
  return { ok: true, msg: `${data().officers[id].name}的部队编为「${ch.name}」`, key };
}

// ---------- battle hooks ----------
// The squads of an elite unit: its own split of ten (inf, arc, cav), when it has one.
export const eliteComp = (g, id) => { const e = eliteOf(g, id); return e?.comp ? { inf: e.comp[0], arc: e.comp[1], cav: e.comp[2] } : null; };
// Damage the attacker's unit u deals, ctx: { kind, ranged, round, terrain, siege, castle, foeKind }.
export function eliteDealt(g, id, dmg, ctx) {
  const e = eliteOf(g, id); if (!e) return dmg;
  const a = e.atk ?? {};
  let k = a.all ?? 1;
  if (ctx.kind !== 'gen' && a[ctx.kind]) k *= a[ctx.kind];
  if (a.first && ctx.round === 1) k *= a.first;
  if (a.cavFirst && ctx.round === 1 && ctx.kind === 'cav') k *= a.cavFirst;
  if (a.siege && ctx.siege) k *= a.siege;
  if (a.castle && ctx.castle) k *= a.castle;
  if (a.water && ctx.terrain === TERR.河) k *= a.water;
  if (a.mountain && ctx.terrain === TERR.山) k *= a.mountain;
  if (a.vsCav && ctx.foeKind === 'cav') k *= a.vsCav;
  return Math.floor(dmg * k);
}
export function eliteTaken(g, id, dmg, ctx) {
  const e = eliteOf(g, id); if (!e) return dmg;
  let k = e.take ?? 1;
  if (e.waterTake && ctx.terrain === TERR.河) k *= e.waterTake;
  if (e.fireWeak && ctx.fire) k *= 2;
  return Math.floor(dmg * k);
}
export const eliteHorseArcher = (g, id) => !!eliteOf(g, id)?.horseArcher;
export const eliteNoCapture = (g, id) => !!eliteOf(g, id)?.noCapture;
// War map: the cost of a step on terrain t, at least 1.
export function eliteMove(g, id, t, cost) {
  const m = eliteOf(g, id)?.move; if (!m) return cost;
  for (const [name, d] of Object.entries(m)) if (TERR[name] === t) return Math.max(1, cost + d);
  return cost;
}
// AI-vs-AI settlement: the weight of an elite commander's men.
export const elitePower = (g, id) => eliteOf(g, id)?.power ?? 1;

// ---------- the AI ----------
// Each AI turn: officers of level AI_ELITE_LEVEL (5)+ in cities with spare gold take the best choice open to them, special first, while
// books last. Returns the conversions made.
export function aiConvert(g, f, spendBook) {
  if (!g.elites || !eliteBind()) return [];
  const made = [];
  for (const c of citiesOf(g, f)) for (const id of c.officers) {
    if (g.officers[id].level < AI_ELITE_LEVEL) continue;
    const ch = eliteChoices(g, id, AI_ELITE_LEVEL).filter((x) => x.ok && c.gold >= x.cost + 200).sort((a, b) => (a.kind === 'special' ? 0 : 1) - (b.kind === 'special' ? 0 : 1))[0];
    if (!ch || !spendBook(id)) continue;
    convertElite(g, id, ch.key, AI_ELITE_LEVEL); made.push({ id, key: ch.key });
  }
  return made;
}
