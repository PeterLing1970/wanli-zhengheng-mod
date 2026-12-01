// 霸王 mod · 玩法第一批：丝绸之路 8 大商埠分红（4月 / 10月随月度收入结算）
import { data, rng, traitsBind, traitsEnabled, cultureOf, setSilkRoadHooks, citiesOf, NONE } from './game.js';

export function silkRoadInfo(g, factionId) {
  const sr = traitsBind()?.silkroad;
  if (!traitsEnabled(g) || !sr || factionId == null || factionId === NONE || !g.factions[factionId] || g.factions[factionId].ruler == null) {
    return { count: 0, hubs: [], ownHubs: [], gold: 0, treasure: 0, mult: 1 };
  }
  const D = data();
  const hubSet = new Set(sr.hubIds);
  const allied = (f) => f === factionId || (g.factions[factionId].alliance?.[f] ?? 0) > 0;
  const seen = new Set();
  let best = { hubs: [], ownHubs: [] };

  for (const c of citiesOf(g, factionId)) {
    if (!hubSet.has(c.id) || seen.has(c.id)) continue;
    const q = [c.id];
    const compHubs = [], compOwn = [];
    seen.add(c.id);
    while (q.length) {
      const cur = q.shift();
      if (hubSet.has(cur)) {
        compHubs.push(cur);
        if (g.cities[cur].faction === factionId) compOwn.push(cur);
      }
      for (const nb of D.cities[cur].roads || []) {
        if (seen.has(nb) || !allied(g.cities[nb].faction)) continue;
        seen.add(nb);
        q.push(nb);
      }
    }
    if (compHubs.length > best.hubs.length) best = { hubs: compHubs, ownHubs: compOwn };
  }

  const n = best.hubs.length;
  const mult = cultureOf(factionId)?.silkMult ?? 1;
  let baseGold = 0;
  if (n >= 2) {
    const tbl = sr.goldByCount;
    baseGold = n < tbl.length ? tbl[n] : tbl[tbl.length - 1] + (n - (tbl.length - 1)) * (sr.extraGoldPerHub ?? 250);
  }
  const tresTbl = sr.treasureByCount;
  const treasure = n >= 2 ? (n < tresTbl.length ? tresTbl[n] : tresTbl[tresTbl.length - 1]) : 0;

  return {
    count: n,
    hubs: best.hubs,
    ownHubs: best.ownHubs,
    gold: baseGold * mult,
    treasure,
    mult,
  };
}

function awardRareEquip(g, seatCity, pool) {
  const D = data(), r = rng(g);
  const worn = new Set();
  for (const id of seatCity.officers) {
    const o = g.officers[id];
    worn.add(o.weapon);
    worn.add(24 + o.armor);
  }
  const cands = pool.filter((eq) => D.equipment[eq] && !worn.has(eq));
  if (!cands.length) return null;
  const eq = cands[r(cands.length)], e = D.equipment[eq];
  // 优先颁给君主（在首位），其次颁给当前持装备较弱的一员
  let pick = seatCity.officers[0];
  if (e.kind === 'weapon') {
    for (const id of seatCity.officers) {
      if ((D.equipment[g.officers[id].weapon]?.atk ?? 0) < (D.equipment[g.officers[pick].weapon]?.atk ?? 0)) pick = id;
    }
    g.officers[pick].weapon = eq;
  } else {
    for (const id of seatCity.officers) {
      if ((D.equipment[24 + g.officers[id].armor]?.dfn ?? 0) < (D.equipment[24 + g.officers[pick].armor]?.dfn ?? 0)) pick = id;
    }
    g.officers[pick].armor = eq - 24;
  }
  return { officer: pick, officerName: D.officers[pick].name, eq, eqName: e.name };
}

export function settleSilkRoad(g) {
  const sr = traitsBind()?.silkroad;
  if (!traitsEnabled(g) || !sr) return [];
  const r = rng(g), out = [];
  for (const fac of g.factions) {
    if (!fac || fac.ruler == null || fac.city == null) continue;
    const info = silkRoadInfo(g, fac.id);
    if (info.count < 2 || !info.gold) continue;
    const seat = g.cities[fac.city];
    if (!seat || seat.faction !== fac.id) continue;
    seat.gold = Math.min(9999, seat.gold + info.gold);
    if (info.treasure) seat.treasure = Math.min(99, seat.treasure + info.treasure);

    let rare = null;
    const pKey = info.count >= 5 ? '5' : String(info.count);
    const pct = sr.equipChance?.[pKey] ?? 0;
    if (pct > 0 && seat.officers.length && r(100) < pct) {
      rare = awardRareEquip(g, seat, sr.rareEquipPool || []);
    }
    out.push({ faction: fac.id, city: seat.id, count: info.count, gold: info.gold, treasure: info.treasure, rare });
  }
  return out;
}

setSilkRoadHooks({ silkRoadInfo, settleSilkRoad });
