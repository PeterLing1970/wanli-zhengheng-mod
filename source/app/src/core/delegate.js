// 委任 (0.4.6, with 将令制; not in the ROM). Each city may hold a 方针 (g.policy[cid]); when a house's month ends, every officer
// of it who carried out no command this month (and is not at war) carries out his city's 方针 once, by himself, at AUTO_K% of
// what the same command given by hand would raise, at its full cost. Gold is never spent below GOLD_FLOOR. The computer's
// houses have no 方针: their idle officers take the job their own domestic draw would (ai.js autoJob).
// Rules only: the telling is the caller's (src/app.js io.delegate).
import { NONE, citiesOf, name, devCost, develop, disasterCost, prevent, conscript, conscriptNeed, conscriptMax, search, idleIn, markActed, rng, setDelegate } from './game.js';
import { delegateCutRatio } from './traits.js';
import { autoJob } from './ai.js';

export const POLICY = { land: '开发土地', industry: '开发产业', pop: '开发人口', disaster: '防灾', conscript: '征兵', search: '搜索' };
export const AUTO_K = 70, GOLD_FLOOR = 100, AUTO_CONSCRIPT = 2; // 征兵: 200 a man (20 gold a hundred)
const cut = (before, after, ratio = AUTO_K) => (after > before ? before + Math.floor(((after - before) * ratio) / 100) : after);
const FIELD = { land: '土地', industry: '产业', pop: '人口' };

// One officer's 方针 in a player's city. Returns { msg } for a line, { stop } when the city can do no more of it this month
// (gold at the floor, nothing left to raise), { offer } for a talent who names his price (the player answers it).
function playerJob(g, c, id, k) {
  const ratio = delegateCutRatio(g, c, id);
  if (FIELD[k]) {
    const cost = devCost(g, id); if (c.gold - cost < GOLD_FLOOR) return { stop: '金不足' };
    const before = c[k], r = develop(g, c.id, id, k, cost); if (!r.ok) return { stop: r.msg };
    c[k] = cut(before, c[k], ratio); const d = c[k] - before;
    return { msg: `${FIELD[k]} +${k === 'pop' ? d * 100 : d}` };
  }
  if (k === 'disaster') {
    const cost = disasterCost(g, id); if (c.gold - cost < GOLD_FLOOR) return { stop: '金不足' };
    const before = c.disaster, r = prevent(g, c.id, id, cost); if (!r.ok) return { stop: r.msg };
    c.disaster = cut(before, c.disaster, ratio);
    return { msg: `防灾 +${c.disaster - before}` };
  }
  if (k === 'conscript') {
    if (!conscriptNeed(g, c).need) return { stop: '兵力已足' };
    const n = Math.min(AUTO_CONSCRIPT, conscriptMax(c), Math.floor((c.gold - GOLD_FLOOR) / 20)); if (n < 1) return { stop: '金不足' };
    const r = conscript(g, c.id, n); return r.ok ? { msg: r.msg } : { stop: r.msg };
  }
  if (k === 'search') {
    const had = { gold: c.gold, rice: c.rice }, r = search(g, c.id, id);
    if (r.joined != null) return { msg: `${name(r.joined)} 出仕`, joined: r.joined, stop: '遇到人才' };
    if (r.offer != null) return { offer: { cid: c.id, by: id, id: r.offer, price: r.price }, msg: `${name(r.offer)} 求见`, stop: '遇到人才' };
    if (r.refused != null) return { msg: `${name(r.refused)} 拒绝出仕`, stop: '遇到人才' };
    c.gold = cut(had.gold, c.gold); c.rice = cut(had.rice, c.rice);
    const got = [c.gold > had.gold && `金 ${c.gold - had.gold}`, c.rice > had.rice && `米 ${c.rice - had.rice}`].filter(Boolean).join('、');
    return { msg: r.msg.startsWith('发现了宝物') ? r.msg : got ? `发现了${got}` : '一无所获' };
  }
  return { stop: '没有方针' };
}

// The month's 委任 for house f. Returns { lines: [{ cid, policy, items: [{ id, msg }], stop }], offers: [{ cid, by, id, price }] }.
export function delegateTurn(g, f) {
  const rep = { lines: [], offers: [] };
  if (!g.officerBooks || f == null || f === NONE || !g.factions[f] || g.factions[f].ruler == null) return rep;
  const ai = g.factions[f].ai, r = rng(g);
  for (const c of citiesOf(g, f)) {
    const k = ai ? 'auto' : g.policy?.[c.id];
    if (!k) continue;
    const line = { cid: c.id, policy: k, items: [], stop: null };
    for (const id of idleIn(g, c)) {
      if (!c.officers.includes(id)) continue;
      const res = ai ? (autoJob(g, f, c, r) ? { msg: 'ok' } : { stop: '金不足' }) : playerJob(g, c, id, k);
      if (res.msg) { line.items.push({ id, msg: res.msg }); markActed(g, id); }
      if (res.offer) rep.offers.push(res.offer);
      if (res.stop) { line.stop = res.stop; break; }
    }
    if (line.items.length || (line.stop && !ai)) rep.lines.push(line);
  }
  return rep;
}
setDelegate(delegateTurn);
