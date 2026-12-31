// 先読みのシミュレーター（src/game/nn-sim.js）と、実際のゲームの動きを突き合わせる。
// 使い方：node scripts/sim-diff.mjs [盤面の数]。食い違いが1つでもあれば、終了コード 1 で終わる（npm test でも、少ない盤面で流す）
import { openGame } from '../tests/lib.mjs';

const { page: p, errors, close } = await openGame();
const T = Number(process.argv[2] || 60);
// ブラウザの中で：同じ局面から、先読み用の模擬と本物のゲームで同じ手を打ち、結果を比べる
const r = await p.evaluate(async (T) => {
  const board = await import('/src/game/board.js'), { settings } = await import('/src/game/settings.js'), { seedRandom } = await import('/src/game/rng.js');
  const { G } = await import('/src/app/state.js'), { update } = await import('/src/app/update.js'), { act } = await import('/src/app/actions.js');
  const { setupBoard } = await import('/src/app/setup.js'), { initSession, makeSetups } = await import('/src/app/session.js');
  const { GAME } = await import('/src/app/selfplay.js'), { OUT } = await import('/src/game/nn-net.js'), { observe } = await import('/src/game/nn-observe.js'), SE = await import('/src/game/nn-search.js'), SIM = await import('/src/game/nn-sim.js');
  Object.assign(settings, GAME, { sinkTime: 1000, riseTime: 1000, spawn: 0 });
  settings.aiSlots = Array.from({ length: 4 }, () => ({ preset: 'normal', nn: false, nnw: '', species: -1, color: -1 }));
  const settle = (c) => { let quiet = 0; for (let i = 0; i < 200 && quiet < 3; i++) { update(1 / 30); let busy = !!c.anim; for (const d of board.dice) if (d.anim) busy = true; quiet = busy ? 0 : quiet + 1; } }; // 動きが全部止まるまで進める（3コマ続けて静かなら終わり）
  const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // 種を渡せる乱数
  // 局面の作り方：盤面ごとに制限を変え、ばらまいたサイコロの上にも積む（段差・積める段数・押せる数の制限に当たる手が出るように）
  const LIMITS = [{ climb: 1, maxStack: 3, pushMax: 1, jump1H: 2, throwMax: 3 }, { climb: 2, maxStack: 4, pushMax: 2, jump1H: 2, throwMax: 5 }, { climb: 1, maxStack: 2, pushMax: 3, jump1H: 1, throwMax: 2 }, {}];
  const usual = Object.fromEntries(Object.keys(LIMITS[0]).map((k) => [k, settings[k]])); // ふだんの制限（{} の盤面で使う）
  const pile = (rg) => { for (const d of [...board.dice]) if (rg() < 0.6) for (let k = 1 + ((rg() * 3) | 0); k > 0 && board.grid[d.z * board.N + d.x].length < Math.min(4, settings.maxStack); k--) if (!board.creatureAt(d.x, d.z)) board.createDie(d.x, d.z); };
  const drop = (d) => { board.liftDie(d); board.dice.delete(d); }; // サイコロを盤面から取り除く
  // 生き物 c の4方向の隣に 1〜4 段の列を置き、その向こうを空ける（床の上から、押せる数・登れる段数の、ちょうど境目を試すため）
  const ring = (c) => {
    for (const d of [...board.grid[c.z * board.N + c.x]]) drop(d); // 始めは自分のサイコロの上にいるので、床に降ろす
    for (const [dir, [dx, dz]] of [[0, -1], [1, 0], [0, 1], [-1, 0]].entries()) {
      const at = (k) => [c.x + dx * k, c.z + dz * k], [x, z] = at(1), [fx, fz] = at(2);
      if (board.inBounds(fx, fz)) for (const d of [...board.grid[fz * board.N + fx]]) drop(d);
      if (!board.inBounds(x, z) || board.creatureAt(x, z)) continue;
      for (const d of [...board.grid[z * board.N + x]]) drop(d);
      for (let k = Math.min(dir + 1, settings.maxStack); k > 0; k--) board.createDie(x, z);
    }
  };
  const setup = (seed, floor) => { Object.assign(settings, usual, LIMITS[seed % LIMITS.length], { size: 8, dens: 45 }); seedRandom(seed); setupBoard(settings.size, settings.dens / 100, makeSetups()); pile(mulberry(seed)); if (floor) ring(board.creatures[0]); initSession(); G.state = 'play'; for (const k of board.creatures) k.scripted = true; return board.creatures[0]; }; // 種 seed の局面を作り、CPU が勝手に動かないようにする
  const stat = {}, ex = {}; let bad = 0; // 行動ごとの数・違いの例・違いの合計
  const NAMES = ['歩く/転がす', '降りる/押す', '2マス跳ぶ', '1マス跳ぶ', 'サイコロごと2', 'サイコロごと1', '持つ/投げる', '置く'];
  const bump = (j, k) => { stat[j] = stat[j] || { both: 0, simOnly: 0, realOnly: 0, none: 0, pos: 0, dice: 0, sink: 0 }; stat[j][k]++; }; // 手 j の、結果の種類 k を1つ数える
  const note = (j, s) => { bad++; ex[j] = ex[j] || []; if (ex[j].length < 3) ex[j].push(s); }; // 手 j の違いを数え、例を3つまで残す
  for (let t = 0; t < T; t++) {
    // prefix 手だけでたらめに進めた局面（0 手なら床の上から。押す手は床の上でしか出ない）で、32 通りの手を全部試す
    const seed = 100 + t, prefix = [0, 3, 6, 1, 8][t % 5], rg = mulberry(seed * 7 + 1);
    const picks = Array.from({ length: prefix }, () => [rg(), rg()]);
    for (let a = 0; a < 32; a++) {
      const c = setup(seed, prefix === 0);
      // 同じ手順で、いろいろな盤面（登った・持っている・消え始め）をつくる
      for (const [u] of picks) { const m = new Uint8Array(OUT); observe(c, undefined, m); const ok = [...m.keys()].filter((k) => m[k]); if (!ok.length) break; const k = ok[(u * ok.length) | 0]; act(c, (k / 8) | 0, SIM.MV[k % 8][0], SIM.MV[k % 8][1]); settle(c); }
      const mask = new Uint8Array(OUT); observe(c, undefined, mask);
      // 同じ盤面から同じ手を、模擬（S0 → S1）と本物（act）の両方で打って比べる。a は手の番号（向き×8＋種類）
      const S0 = SE.simOf(c), dir = (a / 8) | 0, j = a % 8, S1 = SIM.act(S0, dir, j);
      // 実際の盤面の写し（サイコロの番号は simOf と同じ順）
      const idOf = new Map(); let n = 0; for (let i = 0; i < board.N * board.N; i++) for (const d of board.grid[i]) idOf.set(d, n++);
      const before = new Set([...idOf].filter(([d]) => d.state === 'sinking').map(([, id]) => id));
      const heldId = c.held ? n : -2, heldDie = c.held;
      const sim = !!S1, real = !!mask[a];
      if (sim && real) bump(j, 'both'); else if (sim) bump(j, 'simOnly'); else if (real) bump(j, 'realOnly'); else bump(j, 'none');
      if (!(sim && real)) { if (sim !== real && !(j === 6 && c.held)) { const nx = c.x + [0, 1, 0, -1][dir], nz = c.z + [-1, 0, 1, 0][dir]; note(j, `${sim ? '模擬だけできる' : '実際だけできる'} dir${dir} N=${board.N} 自分(${c.x},${c.z}) 高さ${board.grid[c.z * board.N + c.x].length} 持つ=${!!c.held} 隣(${nx},${nz}) 高さ${board.inBounds(nx, nz) ? board.grid[nz * board.N + nx].length : 'はみ出し'} 生き物=${!!board.creatureAt(nx, nz, c)} 2マス先の高さ${board.inBounds(nx * 2 - c.x, nz * 2 - c.z) ? board.grid[(nz * 2 - c.z) * board.N + nx * 2 - c.x].length : 'はみ出し'}`); } continue; }
      const ok = act(c, dir, SIM.MV[j][0], SIM.MV[j][1]); settle(c);
      if (!ok) { note(j, '実際は動けなかった'); continue; }
      const pos = c.x === S1.cx && c.z === S1.cz;
      const rs = new Map(); for (const [d, id] of idOf) rs.set(id, d); if (heldDie) rs.set(heldId, heldDie);
      let diceOK = true, sinkOK = true, why = '';
      const cell = (d) => `${d.x},${d.z},${d.lv}`;
      for (const [id, d] of rs) {
        if (before.has(id)) continue;
        // 模擬の置き場所
        let at = null; for (let i = 0; i < S1.cols.length; i++) { const k = S1.cols[i].indexOf(id); if (k >= 0) { at = `${i % S1.N},${(i / S1.N) | 0},${k}`; break; } }
        // 持っているか・置き場所・上の目・沈んでいるかを、順に比べる（番号 2 は消えたサイコロなので比べない）
        const held = S1.held === id, rheld = c.held === d;
        if (held !== rheld) { diceOK = false; why = `持つ ${id}`; break; }
        if (held) continue;
        if (at !== cell(d) && !(S1.s[id] === 2)) { diceOK = false; why = `置き場所 ${id}: 模擬 ${at} 実際 ${cell(d)}`; break; }
        if (id === heldId && j === 6) continue; // 投げたサイコロの目は、ゲームでも乱数で決まる（目によって沈むかも変わる）ので、置き場所だけを比べる
        if (SIM.ORIENT[S1.o[id]].t !== d.top && S1.s[id] !== 2) { diceOK = false; why = `目 ${id}: 模擬 ${SIM.ORIENT[S1.o[id]].t} 実際 ${d.top}`; break; }
        if ((S1.s[id] === 1) !== (d.state === 'sinking')) { sinkOK = false; why = why || `沈み ${id}: 模擬 ${S1.s[id]} 実際 ${d.state}`; }
      }
      // 位置・サイコロ・沈み方のそれぞれで、合っていれば数え、違えば例として残す
      if (pos) bump(j, 'pos'); else note(j, `位置 模擬(${S1.cx},${S1.cz}) 実際(${c.x},${c.z})`);
      if (diceOK) bump(j, 'dice'); else note(j, why);
      if (sinkOK) bump(j, 'sink'); else note(j, why);
    }
  }
  return { stat, ex, NAMES, bad };
}, T);
// 行動ごとの一致した数と、食い違いの例を出す
for (const j of Object.keys(r.stat)) { const s = r.stat[j]; console.log(r.NAMES[j].padEnd(10), JSON.stringify(s)); for (const e of r.ex[j] || []) console.log('    ', e); }
for (const e of errors) console.log('ERR', e);
await close();
// 比べた数が 0 の行動があれば、確かめたことにならないので失敗にする
const rows = r.NAMES.map((_, j) => r.stat[j]?.both ?? 0), fails = r.bad + errors.length + rows.filter((n) => !n).length;
console.log(JSON.stringify({ test: 'sim-diff', boards: T, compared: rows.reduce((a, b) => a + b, 0), fails }));
process.exit(fails ? 1 : 0);
