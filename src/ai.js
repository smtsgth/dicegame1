// CPU の思考ルーチン
// 歩いて（または跳んで）行けるサイコロを探し、そこから数手転がした結果を評価して、最善手の「最初の1歩」を返す。

// パラメータ
//  depth      先読み：何回先の転がしまで考えるか (1〜100)
//  radius     見る範囲：何マス先のサイコロまで探しに行くか (2〜240。120で60×60の盤面の端から端まで届き、それ以上は調べるマスの数が増える)
//  delay      考える時間（秒、0〜20）。小さいほど素早く動く。0 なら動き終わったらすぐ次の手
//  randomness 気まぐれ：でたらめに動く確率 (0〜1)
//  chainLove  チェイン好き：チェインを狙う度合い (0〜10)
//  setup      準備上手：同じ目を寄せ集める度合い (0〜20)
//  chainOne   連鎖に1つずつ繋ぐ：沈んでいる所へ1個ずつ繋いで連鎖数を伸ばす手を好む度合い (0〜20)
//  oneLove    1の目を沈んでいる所へ繋ぐ（ワンボーナス）手を狙う度合い (0〜20)
//  chainLong  長連鎖狙い：今の連鎖数が大きい所ほど繋ぎたがり、連鎖を長く伸ばそうとする度合い (0〜30)
//  bigLove    大きい目の連鎖好き：大きい目（4〜6）の連鎖を好み、小さい目の連鎖を後回しにする度合い (0〜20)
//  jump1      1マスジャンプの頻度：歩いて移る所を1マスジャンプで跳んで行く割合 (0〜1)
//  flip1      サイコロごとジャンプの頻度：転がす所を1マス隣への跳び転がしで行う割合 (0〜1)
//  push1      押し飛ばしの頻度：床の上で隣のサイコロ（列）を押せるとき、点にならなくても押す割合 (0〜1)
//  walkSpeed  歩く速さの倍率 (0.5〜30)
//  rollSpeed  転がす速さの倍率 (0.5〜30)
//  jumpSpeed  ジャンプ（跳ぶ・飛び降りる・サイコロごとジャンプ）の速さの倍率 (0.5〜30)
//  jump       ジャンプを使うか
//  push       床の上でサイコロを押し飛ばすか
//  flip       サイコロごとジャンプ（2マス先か1マス隣へ。サイコロがあれば積む）を使うか
//  whimBurst  気まぐれが続く手数：気まぐれが出たら何手続けてでたらめに動くか (0〜20、0なら気まぐれで動かない)
//  jumpFar    2マス跳び越しの頻度：サイコロの上を歩いて移る所を、2マス先へ跳び越して行く割合 (0〜1)
//  flipFar    2マス先への跳び転がしの頻度：転がす所を、2マス先へのサイコロごとジャンプにする割合 (0〜1。出る目は変わる)
//  flipWalk   歩く代わりにサイコロごと跳ぶ頻度：隣の列へ歩いて移る所を、乗っているサイコロごと跳んで積む割合 (0〜1)
//  flipChain  続けてサイコロごとジャンプする頻度：サイコロごとジャンプの直後に、もう一度続けて跳ぶ割合 (0〜1)
//  flipPrefer 消す手でサイコロごとジャンプを選ぶ度合い (0〜5)
//  flipShow   連鎖を繋ぐ手でサイコロごとジャンプを選ぶ度合い (0〜5)
//  stackLove  積みたがる：点にならなくても、隣のサイコロへ積む手を選ぶ度合い (0〜20)
//  towerLove  高く積みたがる：高い列ほど積みたがる度合い (0〜20)
//  pushSeek   押せるサイコロを探しに行く頻度：床の上で、押せるサイコロの横まで歩いて行って押す割合 (0〜1)
//  pushSlide  押し飛ばしで端まで滑らせる割合（残りは1マスだけ押す） (0〜1)
//  jumpArc / flipArc  ジャンプ・サイコロごとジャンプの跳ぶ高さ（見た目だけ） (×0.5〜×5)
//  grab       サイコロを持ち上げて投げるを使うか
//  grabRate   持ち上げて投げる頻度：隣のサイコロを持ち上げて投げる（または隣へ置く）割合 (0〜1。狙いのある投げ（消せそう・下のサイコロが消せる）はこの3倍の割合で選ぶ)
//  trick      消した後に空中技をするか
//  trickRate  空中技をする割合：消したときに空中技を決める割合 (0〜1)
//  trickLv    空中技の難しさ (1〜10。大きな連鎖・たくさん消したときはさらに難しい技に。同じ設定でも少しずつ変わる)
//  randWalk / randJump / randPush / randFlip  気まぐれで動くときに使う動き（歩く・転がす／ジャンプ／押し飛ばし／サイコロごとジャンプ）
export const AI_PARAM_DEFS = [
  { key: 'depth', label: '先読み（手数）', min: 1, max: 100, step: 1, fmt: (v) => `${v}手` },
  { key: 'radius', label: '見る範囲', min: 2, max: 240, step: 1, fmt: (v) => `${v}マス` },
  { key: 'delay', label: '考える時間', min: 0, max: 20, step: 0.05, fmt: (v) => `${v.toFixed(2)}秒` },
  { key: 'randomness', auto: true, label: '気まぐれ', min: 0, max: 1, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'whimBurst', label: '気まぐれが続く手数', min: 0, max: 20, step: 1, fmt: (v) => `${v}手` },
  { key: 'chainLove', tip: '沈んでいるサイコロに同じ目を繋げて消す（チェイン）手をどれだけ好むか', label: 'チェイン好き', min: 0, max: 10, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'setup', tip: '同じ目を寄せ集めて、あとで消せるように準備する手をどれだけ好むか', label: '準備上手', min: 0, max: 20, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'chainOne', tip: '連鎖に1個ずつ繋いで、連鎖の数を長く伸ばす手をどれだけ好むか', label: '連鎖に1つずつ繋ぐ', min: 0, max: 20, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'oneLove', tip: '1の目を連鎖に巻き込んで一緒に消す手をどれだけ好むか', label: '1の目を連鎖に繋ぐ', min: 0, max: 20, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'bigLove', tip: '大きい目（5・6）で消す・連鎖する手をどれだけ好むか（小さい目の手は控えめに）', label: '大きい目の連鎖好き', min: 0, max: 20, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'chainLong', tip: '今続いている連鎖を切らさず、長い連鎖を狙う手をどれだけ好むか', label: '長連鎖狙い', min: 0, max: 30, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'jump1', auto: true, label: '1マスジャンプの頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'jumpFar', auto: true, label: '2マス跳び越しの頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'flip1', auto: true, label: 'サイコロごとジャンプの頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'flipFar', auto: true, label: '2マス先への跳び転がしの頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'flipWalk', auto: true, label: '歩く代わりにサイコロごと跳ぶ頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'flipChain', auto: true, label: '続けてサイコロごとジャンプする頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'flipPrefer', tip: '消す手をサイコロごとジャンプで作ることをどれだけ好むか', off: true, label: '消す手にサイコロごとジャンプ', min: 0, max: 5, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'flipShow', tip: '沈んでいるサイコロへの連鎖をサイコロごとジャンプで繋ぐことをどれだけ好むか', off: true, label: '連鎖にサイコロごとジャンプ', min: 0, max: 5, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'stackLove', tip: 'サイコロを積み上げる手をどれだけ好むか', off: true, label: '積みたがる', min: 0, max: 20, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'towerLove', tip: 'サイコロをより高く積む手をどれだけ好むか（高いほど好む）', off: true, label: '高く積みたがる', min: 0, max: 20, step: 0.1, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'push1', auto: true, label: '押し飛ばしの頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'pushSeek', auto: true, label: '押せるサイコロを探しに行く頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'pushSlide', auto: true, label: '押し飛ばしで端まで滑らせる割合', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'grabRate', label: '持ち上げて投げる頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'trickRate', label: '空中技の頻度', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'trickLv', label: '空中技の難しさ', min: 1, max: 10, step: 1, fmt: (v) => `Lv.${v}` },
  { key: 'walkSpeed', label: '歩く速さ', min: 0.5, max: 30, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'rollSpeed', label: '転がす速さ', min: 0.5, max: 30, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'jumpSpeed', label: 'ジャンプの速さ', min: 0.5, max: 30, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'jumpArc', label: 'ジャンプの高さ（見た目）', min: 0.5, max: 5, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'flipArc', label: 'サイコロごと跳ぶ高さ（見た目）', min: 0.5, max: 5, step: 0.1, fmt: (v) => `×${v.toFixed(1)}` },
  { key: 'jump', label: 'ジャンプを使う', type: 'bool' },
  { key: 'push', label: '押し飛ばしを使う', type: 'bool' },
  { key: 'flip', label: 'サイコロごとジャンプを使う', type: 'bool' },
  { key: 'grab', label: '持ち上げて投げるを使う', type: 'bool' },
  { key: 'trick', label: '消した後に空中技をする', type: 'bool' },
  { key: 'randWalk', label: '気まぐれで歩く・転がす', type: 'bool' },
  { key: 'randJump', label: '気まぐれでジャンプ', type: 'bool' },
  { key: 'randPush', label: '気まぐれで押し飛ばし', type: 'bool' },
  { key: 'randFlip', label: '気まぐれでサイコロごとジャンプ', type: 'bool' },
];

// 割合の設定の「自動」：ゲームの設定（盤面の広さ・サイコロ量・湧く速さ・ジャンプの高さ・積める段数・押せる段数）と
// その CPU の他の設定（先読み・速さ・ジャンプ/押し飛ばし/サイコロごとジャンプを使うか・積みたがる度合い）から決める
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const AUTO_FN = {
  // 先読みが浅いほど気まぐれ（1手→30%、2手→8%、3手→3%、深いほど0に近づく）
  randomness: (P) => 0.3 / (P.depth * P.depth),
  // 混んだ盤面・高く跳べる・ジャンプが歩きより速いほど跳ぶ
  jump1: (P, S, c) => !P.jump ? 0 : (0.08 + 0.04 * Math.min(S.jump1H - 1, 5) + 0.25 * c.crowd) * c.jumpVsWalk,
  // 広い・混んだ盤面ほど跳び越す
  jumpFar: (P, S, c) => !P.jump ? 0 : (0.05 + 0.15 * c.crowd + 0.1 * c.big) * c.jumpVsWalk,
  // 高く積めるほど・跳ぶのが転がすより速いほど
  flip1: (P, S, c) => !P.flip ? 0 : (0.08 + 0.04 * Math.min(S.maxStack - 1, 5)) * c.jumpVsRoll,
  flipFar: (P) => !P.flip ? 0 : 0.5 * P.flip1,
  // 積める段数が多いほど・積みたがるほど
  flipWalk: (P, S) => !P.flip || S.maxStack <= 1 ? 0 : 0.03 * Math.min(S.maxStack - 1, 10) + 0.03 * (P.stackLove + P.towerLove),
  flipChain: (P, S) => !P.flip || S.maxStack <= 1 ? 0 : 0.05 * Math.min(S.maxStack - 1, 10) + 0.05 * P.towerLove,
  // 押せる段数が多いほど・混んだ盤面ほど押す
  push1: (P, S, c) => !P.push ? 0 : 0.05 + 0.03 * Math.min(S.pushMax - 1, 10) + 0.2 * c.crowd,
  pushSeek: (P) => !P.push ? 0 : 0.5 * P.push1,
  // 広い盤面ほど端まで滑らせず1マスだけ押す
  pushSlide: (P, S) => Math.max(0.2, Math.min(0.8, 0.8 - (S.size - 8) / 120)),
};
// 初期値で「自動」にする項目（頻度・割合の項目は初期値では自動にしない）
export const AUTO_DEFAULT = [];
// 100% を超えられる項目のスライダーを動かす時の吹き出し：何を好むかと、いまの値の強さを説明する
export function aiTipText(d, v) {
  const pct = Math.round(v * 100);
  const how = v <= 0 ? 'この手を特に好まない'
    : v < 1 ? `ふつう（100%）より弱め（${+(v).toFixed(2)}倍）`
    : v === 1 ? 'ふつうの強さ'
    : v < 5 ? `ふつうの${+(v).toFixed(1)}倍の強さ。ほかの手より選びやすくなる`
    : `ふつうの${+(v).toFixed(1)}倍のとても強い好み。ほかの良い手をあきらめてでも、この手を選ぶことが増える`;
  return `<b>${d.label}</b>：${d.tip}<br><span class="tipv">${pct}%</span> → ${how}<br><small>100%がふつう。${Math.round(d.max * 100)}%まで上げられます</small>`;
}
// 「自動」の機能を使うか（無効：設定画面にも出さない）
export const AUTO_ENABLED = false;
if (!AUTO_ENABLED) for (const d of AI_PARAM_DEFS) delete d.auto;
// 割合・頻度（%で表す）の項目はすべて「無効」にできる（無効にすると 0 として扱う）
for (const d of AI_PARAM_DEFS) if (d.fmt && d.type !== 'bool' && String(d.fmt(0.5)).endsWith('%')) d.off = true;
// 初期値で「無効」にする項目：準備上手・チェイン好き・長連鎖狙い・大きい目の連鎖好き・持ち上げて投げる頻度・空中技の頻度 以外の割合・頻度の項目
const OFF_KEEP = ['setup', 'chainLove', 'chainLong', 'bigLove', 'grabRate', 'trickRate'];
export const OFF_DEFAULT = AI_PARAM_DEFS.filter((d) => d.off && !OFF_KEEP.includes(d.key)).map((d) => d.key);

// 自動にした項目の値を計算して返す（P はコピーして返す）
export function resolveAuto(slot, S) {
  const P = { ...slot };
  // 「無効」にした項目は使わない（0 として扱う）
  if (Array.isArray(slot.off)) for (const k of slot.off) P[k] = 0;
  // 「自動」は無効にした（どの項目も設定した値をそのまま使う）
  const auto = AUTO_ENABLED && Array.isArray(slot.auto) ? slot.auto : [];
  if (!auto.length) return P;
  const c = {
    crowd: clamp01((S.dens - 25) / 75 + (S.spawn - 100) / 900),
    big: clamp01((S.size - 24) / 40),
    jumpVsWalk: Math.max(0.5, Math.min(2, P.jumpSpeed / P.walkSpeed)),
    jumpVsRoll: Math.max(0.5, Math.min(2, P.jumpSpeed / P.rollSpeed)),
  };
  for (const k of Object.keys(AUTO_FN)) if (auto.includes(k)) P[k] = Math.round(clamp01(AUTO_FN[k](P, S, c)) * 100) / 100;
  return P;
}

export const AI_LEVELS = {
  easy: { depth: 1, radius: 4, delay: 0.55, randomness: 0.3, chainLove: 0.5, setup: 0.5, chainOne: 0, oneLove: 0.5, chainLong: 0, bigLove: 0, jump1: 0, flip1: 0, push1: 0, walkSpeed: 1, rollSpeed: 1, jumpSpeed: 1, whimBurst: 1, jumpFar: 0, flipFar: 0, flipWalk: 0, flipChain: 0, flipPrefer: 0, flipShow: 0, stackLove: 0, towerLove: 0, pushSeek: 0, pushSlide: 0.5, jumpArc: 1, flipArc: 1, jump: false, push: false, flip: false, grab: true, grabRate: 0.1, trick: true, trickRate: 0.5, trickLv: 1, randWalk: true, randJump: false, randPush: false, randFlip: false },
  normal: { depth: 2, radius: 8, delay: 0.3, randomness: 0.08, chainLove: 1, setup: 1, chainOne: 0.3, oneLove: 1, chainLong: 0.5, bigLove: 0.3, jump1: 0.1, flip1: 0.1, push1: 0.05, walkSpeed: 1, rollSpeed: 1, jumpSpeed: 1, whimBurst: 1, jumpFar: 0, flipFar: 0, flipWalk: 0, flipChain: 0, flipPrefer: 0, flipShow: 0, stackLove: 0, towerLove: 0, pushSeek: 0, pushSlide: 0.5, jumpArc: 1, flipArc: 1, jump: true, push: false, flip: false, grab: true, grabRate: 0.2, trick: true, trickRate: 0.5, trickLv: 3, randWalk: true, randJump: false, randPush: false, randFlip: false },
  hard: { depth: 3, radius: 12, delay: 0.14, randomness: 0, chainLove: 1.4, setup: 1.3, chainOne: 0.8, oneLove: 1.2, chainLong: 1.5, bigLove: 0.6, jump1: 0.2, flip1: 0.25, push1: 0.15, walkSpeed: 1, rollSpeed: 1, jumpSpeed: 1, whimBurst: 1, jumpFar: 0, flipFar: 0, flipWalk: 0, flipChain: 0, flipPrefer: 0, flipShow: 0, stackLove: 0, towerLove: 0, pushSeek: 0, pushSlide: 0.5, jumpArc: 1, flipArc: 1, jump: true, push: true, flip: true, grab: true, grabRate: 0.3, trick: true, trickRate: 0.5, trickLv: 5, randWalk: true, randJump: false, randPush: false, randFlip: false },
  oni: { depth: 20, radius: 64, delay: 0.12, randomness: 0, chainLove: 1.5, setup: 1.4, chainOne: 1.2, oneLove: 1.5, chainLong: 3, bigLove: 0.8, jump1: 0.25, flip1: 0.2, push1: 0.1, walkSpeed: 1, rollSpeed: 1, jumpSpeed: 1, whimBurst: 1, jumpFar: 0, flipFar: 0, flipWalk: 0, flipChain: 0, flipPrefer: 0, flipShow: 0, stackLove: 0, towerLove: 0, pushSeek: 0, pushSlide: 0.5, jumpArc: 1, flipArc: 1, jump: true, push: true, flip: true, grab: true, grabRate: 0.3, trick: true, trickRate: 0.5, trickLv: 7, randWalk: true, randJump: false, randPush: false, randFlip: false },
};
export const AI_LEVEL_NAMES = { easy: 'よわい', normal: 'ふつう', hard: 'つよい', oni: 'おに', custom: 'カスタム' };

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function rollFaces(f, dir) {
  switch (dir) {
    case 0: return { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w };
    case 2: return { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w };
    case 1: return { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s };
    default: return { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s };
  }
}

// 位置 (x,z) に上面 top のサイコロ（元は die の位置）が来たときの価値
// landLv：着地する段（1以上＝積んだサイコロは消えないので価値なし）
// 直前の evaluate が「沈んでいる所へ繋ぐ（連鎖）」手だったか
let lastEvalSinking = false;
function evaluate(G, die, x, z, top, P, landLv = 0) {
  lastEvalSinking = false;
  if (landLv > 0) return -1;
  const at = (ax, az) => ((ax === die.x && az === die.z) || (ax === x && az === z) ? null : G.at(ax, az));
  const ok = (d) => d && !d.anim && d.lv === 0 && (d.state === 'normal' || d.state === 'sinking');
  if (top === 1) {
    // 1の目を沈んでいる所へ繋ぐ（ワンボーナス）。どれだけ狙うかは設定の度合いで
    const o = P.oneLove ?? 1;
    if (o > 0) for (const [dx, dz] of DIRS) { const n = at(x + dx, z + dz); if (n && n.lv === 0 && n.state === 'sinking' && !n.anim) { lastEvalSinking = true; return 40 * o; } }
    return -1;
  }
  const seen = new Set([x + ',' + z]);
  const stack = [[x, z]];
  let count = 1, sinking = false, chain = 0;
  while (stack.length) {
    const [cx, cz] = stack.pop();
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx, nz = cz + dz, key = nx + ',' + nz;
      if (seen.has(key)) continue;
      const n = at(nx, nz);
      if (ok(n) && n.top === top) {
        seen.add(key); stack.push([nx, nz]);
        if (n.state === 'sinking') { sinking = true; chain = Math.max(chain, n.chain || 1); } else count++;
      }
    }
  }
  if (sinking) {
    lastEvalSinking = true;
    let v = 60 + (60 + top * 4 + count * 3) * P.chainLove;
    // 連鎖に1つずつ繋ぐ：1個だけを繋ぐ手（連鎖数を1つずつ伸ばせる）を好み、連鎖が長いほど続けたがる
    const one = P.chainOne ?? 0;
    if (one > 0) v = Math.max(61, v + (count === 1 ? 40 : -15 * (count - 1)) * one + chain * 8 * one);
    // 長連鎖狙い：今の連鎖数が大きい所ほど繋ぎたがる（連鎖を切らさず伸ばす）
    const lng = P.chainLong ?? 0;
    if (lng > 0) v += (chain * 12 + (count === 1 ? 20 : 0)) * lng; // 1個ずつ繋ぐと連鎖数を多く稼げる
    // 大きい目の連鎖好き：6の目なら大きく加点、2の目なら減点（沈んでいる所へ繋ぐ価値は残す）
    const big = P.bigLove ?? 0;
    if (big > 0) v = Math.max(v + (top - 3.5) * (16 + count * 2) * big, Math.min(v, 61));
    return v;
  }
  if (count >= top) {
    const big = P.bigLove ?? 0;
    return 70 + top * count * 2 + (big > 0 ? (top - 3.5) * 6 * big : 0);
  }
  // 準備の価値は、すぐ消せる手（70〜）を超えないようにする
  let prep = ((count - 1) / top * 18 + (count > 1 ? 2 : 0)) * P.setup;
  // 長連鎖狙い：同じ目で沈んでいる所（連鎖中）の近くへ寄せておき、次に繋げるようにする
  const lng = P.chainLong ?? 0;
  if (lng > 0) {
    let best = 0;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const dist = Math.abs(dx) + Math.abs(dz);
      if (dist < 2 || dist > 3) continue;
      const n = at(x + dx, z + dz);
      if (n && n.lv === 0 && n.state === 'sinking' && n.top === top && n.h > 0.3) best = Math.max(best, (10 + (n.chain || 1) * 3) / (dist - 1));
    }
    prep += best * lng;
  }
  return Math.min(65, prep);
}

// 盤面が混んでいるとき用：サイコロが (ox,oz) から (tx,tz) へ動いて空いたマスへ、
// 隣のサイコロを転がし込むと消せるか（2手先の読み）。消せるならその価値を返す
// 同じ空きマスは1回の思考の中で一度だけ調べる（memo：空きマス→4方向それぞれの価値）
function vacateValue(G, P, ox, oz, tx, tz, memo) {
  const key = ox * 4096 + oz;
  let vals = memo.get(key);
  if (!vals) {
    vals = [0, 0, 0, 0];
    for (let dir = 0; dir < 4; dir++) {
      const nx = ox + DIRS[dir][0], nz = oz + DIRS[dir][1];
      if (!G.inBounds(nx, nz) || G.height(nx, nz) !== 1) continue;
      const n = G.at(nx, nz);
      if (!n || n.state !== 'normal' || n.anim || n.h < 1) continue;
      const top = rollFaces(G.faces(n), (dir + 2) % 4).t; // 空いたマスへ向かって転がす
      const v = evaluate(G, n, ox, oz, top, P, 0);
      if (v > 30) vals[dir] = v;
    }
    memo.set(key, vals);
  }
  let best = 0;
  for (let dir = 0; dir < 4; dir++) if (vals[dir] > best && !(ox + DIRS[dir][0] === tx && oz + DIRS[dir][1] === tz)) best = vals[dir];
  return best;
}

// 最近いたマスを覚えておき、同じ所を行ったり来たりしないようにする
function remember(c, x, z) {
  if (!c.aiHist) c.aiHist = [];
  c.aiHist.push(x + ',' + z);
  if (c.aiHist.length > 10) c.aiHist.shift();
}
function visits(c, x, z) {
  const k = x + ',' + z;
  let n = 0;
  for (const h of c.aiHist || []) if (h === k) n++;
  return n;
}

// 計測用（テストから見る）：考えた回数と、役に立つ手が見つからず歩き回った回数
export const aiStats = { think: 0, explore: 0, floor: 0, whim: 0, modes: {} };

export function think(G, c, P) {
  aiStats.think++;
  // サイコロを持っていたら投げる（投げる所が無ければ、持ったまま歩いて場所を変える）
  if (c.held) {
    const t = G.throwTarget ? throwMove(G, c, P) : null;
    if (t) return finish(G, c, t);
  } else if (P.grab && (P.grabRate ?? 0) > 0 && G.grabbable) {
    // 隣のサイコロを持ち上げる：消せそうな所へ投げられる・下のサイコロが顔を出して消せるなら狙って、そうでなくても時々
    const g = grabMove(G, c, P);
    if (g && Math.random() < (g.score >= 15 ? Math.min(1, P.grabRate * 3) : P.grabRate * 0.25)) {
      if (g.score >= 15) c.aiPlanned = true;
      return finish(G, c, { dir: g.dir, mode: 'grab', dist: 1 });
    }
  }
  const here0 = G.at(c.x, c.z);
  // 続けてサイコロごとジャンプ：直前にサイコロごと跳んでいたら、設定の頻度でもう一度跳ぶ
  if (c.aiLastFlip && (P.flipChain ?? 0) > 0 && Math.random() < P.flipChain) {
    const a = flipCands(G, c, here0, [1, 2]);
    if (a.length) return finish(G, c, { ...a[Math.floor(Math.random() * a.length)] });
  }
  const mv = decide(G, c, P);
  if (mv) {
    const here = here0;
    const tx = c.x + DIRS[mv.dir][0], tz = c.z + DIRS[mv.dir][1];
    // サイコロの上で隣の列へ歩いて移る手か
    const walkOnDice = here && mv.mode === 'normal' && G.inBounds(tx, tz) && G.height(tx, tz) > here.lv;
    const rolls = here && mv.mode === 'normal' && G.inBounds(tx, tz) && G.height(tx, tz) <= here.lv;
    // 2マス跳び越し：歩いて移る所を、2マス先へ跳び越して行く
    if ((walkOnDice || (here && mv.mode === 'special')) && (P.jumpFar ?? 0) > 0 && Math.random() < P.jumpFar) {
      const jx = c.x + DIRS[mv.dir][0] * 2, jz = c.z + DIRS[mv.dir][1] * 2;
      if (G.inBounds(jx, jz) && !G.creatureAt(jx, jz, c) && G.surface(jx, jz) - G.surface(c.x, c.z) <= G.climbH) { mv.mode = 'jump'; mv.dist = 2; }
    }
    // 歩く代わりにサイコロごと跳ぶ：隣の列へ、乗っているサイコロごと跳んで積む
    else if (walkOnDice && (P.flipWalk ?? 0) > 0 && Math.random() < P.flipWalk) {
      if (flipCands(G, c, here, [1]).some((f) => f.dir === mv.dir)) { mv.mode = 'flip'; mv.dist = 1; }
    }
    // 2マス先への跳び転がし：転がす所を、2マス先へのサイコロごとジャンプにする
    // 転がすだけで済む目的のある手は、そのまま転がす（目的なく歩き回るときだけ跳び転がしにする）
    else if (rolls && !c.aiPlanned && (P.flipFar ?? 0) > 0 && Math.random() < P.flipFar) {
      if (flipCands(G, c, here, [2]).some((f) => f.dir === mv.dir)) { mv.mode = 'flip'; mv.dist = 2; }
    }
  }
  // 歩いて移る手を、設定の頻度で1マスジャンプに置きかえる
  if (mv && (P.jump1 ?? 0) > 0 && Math.random() < P.jump1) {
    const here = G.at(c.x, c.z);
    const tx = c.x + DIRS[mv.dir][0], tz = c.z + DIRS[mv.dir][1];
    const walking = here
      ? (mv.mode === 'special' || (mv.mode === 'normal' && G.height(tx, tz) > here.lv))
      : mv.mode === 'normal';
    if (walking && G.inBounds(tx, tz) && G.surface(tx, tz) - G.surface(c.x, c.z) <= G.jumpH) {
      mv.mode = 'jump'; mv.dist = 1;
    }
  }
  // 床の上では、設定の頻度で隣のサイコロ（押せる段数までの列）を押し飛ばす
  if (mv && !G.at(c.x, c.z) && (P.push1 ?? 0) > 0 && Math.random() < P.push1) {
    const dirs = [mv.dir, 0, 1, 2, 3];
    for (const dir of dirs) {
      const [dx, dz] = DIRS[dir];
      const x = c.x + dx, z = c.z + dz, col = G.inBounds(x, z) ? G.colAt(x, z) : [];
      if (!col.length || col.length > G.pushMax || G.creatureAt(x, z, c) || col.some((d) => d.state !== 'normal' || d.anim)) continue;
      const bx = x + dx, bz = z + dz;
      if (!G.inBounds(bx, bz) || G.at(bx, bz) || G.creatureAt(bx, bz, c)) continue;
      // 端まで滑らせるか、1マスだけ押すかは「端まで滑らせる割合」で
      mv.dir = dir; mv.mode = slideMode(P); mv.dist = 1;
      break;
    }
  }
  // 転がす手を、設定の頻度でサイコロごとジャンプ（1マス隣）に置きかえる（行き先と出る目は同じ）
  // 転がすだけで済む目的のある手は、そのまま転がす（目的なく歩き回るときだけ）
  if (mv && mv.mode === 'normal' && !c.aiPlanned && (P.flip1 ?? 0) > 0 && Math.random() < P.flip1) {
    const here = G.at(c.x, c.z);
    const tx = c.x + DIRS[mv.dir][0], tz = c.z + DIRS[mv.dir][1];
    if (here && here.state === 'normal' && !here.anim && G.inBounds(tx, tz) && !G.creatureAt(tx, tz, c)) {
      const th = G.height(tx, tz), tt = G.at(tx, tz);
      const rolls = th <= here.lv; // 普通に進むと転がる手
      if (rolls && th < G.MAX_STACK && (!tt || (tt.state === 'normal' && !tt.anim))) { mv.mode = 'flip'; mv.dist = 1; }
    }
  }
  // サイコロを持っている間は、サイコロごとジャンプ・押し飛ばしはできないので歩く
  if (mv && c.held && (mv.mode === 'flip' || (mv.mode === 'special' && !G.at(c.x, c.z)))) { mv.mode = 'normal'; mv.dist = 2; }
  return finish(G, c, mv);
}
// 投げたサイコロが (x,z) に落ちたときの価値の見込み（出る目は運なので、6つの目の平均）
function throwValue(G, P, T) {
  if (!T || T.lv > 0) return 0;
  const ghost = { x: -99, z: -99 };
  let sum = 0;
  for (let top = 1; top <= 6; top++) sum += Math.max(0, evaluate(G, ghost, T.x, T.z, top, P, 0));
  return sum / 6;
}
// 置いたときの価値：置くと上の目は変わらないので、そのまま見積もれる
function placeValue(G, P, T, top) {
  if (!T || T.lv > 0) return 0;
  return Math.max(0, evaluate(G, { x: -99, z: -99 }, T.x, T.z, top, P, 0));
}
// 持っているサイコロを投げるか置くか：投げる（出る目は運・遠くまで）と置く（目はそのまま・隣だけ）の見込みを比べて良い方
// どちらも点にならないときは、たいてい投げて、時々置く
function throwMove(G, c, P) {
  let best = null, bv = -1;
  for (let dir = 0; dir < 4; dir++) {
    const T = G.throwTarget(c, dir);
    if (!T) continue;
    const v = throwValue(G, P, T) + Math.random() * 0.5 - (T.lv > 0 ? 1 : 0);
    if (v > bv) { bv = v; best = { dir, mode: 'grab', dist: 1 }; }
  }
  if (G.placeTarget && c.held) {
    for (let dir = 0; dir < 4; dir++) {
      const T = G.placeTarget(c, dir);
      if (!T) continue;
      const pv = placeValue(G, P, T, c.held.top);
      const v = pv + (pv > 0 ? 0.6 : Math.random() < 0.3 ? 0.8 : -1) + Math.random() * 0.5 - (T.lv > 0 ? 1 : 0);
      if (v > bv) { bv = v; best = { dir, mode: 'place', dist: 1 }; }
    }
  }
  return best;
}
// 持ち上げる候補：持てる隣のサイコロのうち、下のサイコロが顔を出して消せる・消せそうな所へ投げられるものほど高い
function grabMove(G, c, P) {
  let best = null;
  for (let dir = 0; dir < 4; dir++) {
    const d = G.grabbable(c, dir);
    if (!d) continue;
    let score = 0;
    if (d.lv > 0) {
      const lower = G.colAt(d.x, d.z)[d.lv - 1];
      if (lower && lower.lv === 0 && lower.state === 'normal' && !lower.anim) score += Math.max(0, evaluate(G, lower, lower.x, lower.z, lower.top, P, 0)) * 0.8;
    }
    let tv = 0;
    for (let td = 0; td < 4; td++) {
      const T = G.throwTarget(c, td); if (T && !(T.x === d.x && T.z === d.z)) tv = Math.max(tv, throwValue(G, P, T));
      // 持ち上げて隣へ置き直す（目はそのまま）
      const Q = G.placeTarget ? G.placeTarget(c, td) : null; if (Q && !(Q.x === d.x && Q.z === d.z)) tv = Math.max(tv, placeValue(G, P, Q, d.top));
    }
    score += tv;
    // 消えそうな手を自分で崩さない：このサイコロが今の場所で消える・連鎖に繋がる所なら持たない
    if (d.lv === 0 && evaluate(G, d, d.x, d.z, d.top, P, 0) > 30) continue;
    if (!best || score > best.score) best = { dir, score };
  }
  return best;
}
function finish(G, c, mv) {
  if (mv) { if (!aiStats.modes || typeof aiStats.modes !== 'object') aiStats.modes = {}; const k = (G.at(c.x, c.z) ? 'die_' : 'floor_') + mv.mode + (mv.mode === 'flip' ? (mv.dist ?? 2) : '') + (c.aiPlanned ? '' : '_wander'); aiStats.modes[k] = (aiStats.modes[k] || 0) + 1; }
  const onDie = !!G.at(c.x, c.z);
  c.aiLastFlip = !!(mv && mv.mode === 'flip' && onDie);
  if (mv) {
    // 行き先を履歴へ（転がす・歩く・跳ぶのいずれでも移動先のマス）
    const [dx, dz] = DIRS[mv.dir];
    const k = (mv.mode === 'jump' || mv.mode === 'flip') && onDie ? (mv.dist ?? 2) : 1;
    remember(c, c.x, c.z);
    c.aiNext = [c.x + dx * k, c.z + dz * k];
  }
  return mv;
}

function decide(G, c, P) {
  c.aiPlanned = false; // 目的のある手（消す・準備・連鎖）を選んだか
  const here = G.at(c.x, c.z);
  const blocked = (x, z) => !G.inBounds(x, z) || G.creatureAt(x, z, c);
  const backPenalty = (x, z) => visits(c, x, z) * 7;

  // 気まぐれ：一度出ると「気まぐれが続く手数」だけ続けてでたらめに動く
  if (c.whimLeft > 0) { c.whimLeft--; return whim(G, c, here, blocked, backPenalty, P); }
  if ((P.whimBurst ?? 1) > 0 && Math.random() < P.randomness) { c.whimLeft = Math.max(0, (P.whimBurst ?? 1) - 1); return whim(G, c, here, blocked, backPenalty, P); }
  if (!here) return floorMove(G, c, blocked, P, backPenalty);

  // 歩いて（跳んで）行けるサイコロを BFS で列挙
  const maxNodes = 10 + Math.min(P.radius, 240) * 6;
  // 1回の思考で調べる局面の上限（先読みが深くても固まらないように）
  // 20手より深いときは、その分だけ少し多めに調べる
  const extra = Math.max(0, P.depth - 20);
  let budget = 6000 + extra * 200;
  const nodes = [{ x: c.x, z: c.z, dist: 0, first: null }];
  const seen = new Set([c.x + ',' + c.z]);
  for (let i = 0; i < nodes.length && nodes.length < maxNodes; i++) {
    const nd = nodes[i];
    if (nd.dist >= P.radius) continue;
    for (let dir = 0; dir < 4; dir++) {
      for (const step of P.jump ? [1, 2] : [1]) {
        const nx = nd.x + DIRS[dir][0] * step, nz = nd.z + DIRS[dir][1] * step, key = nx + ',' + nz;
        if (seen.has(key) || blocked(nx, nz)) continue;
        const d = G.at(nx, nz);
        // 湧き上がり中のサイコロは待たずに、既にあるサイコロを使う（もうすぐ上がりきるものは使う）
        if (!d || d.h < 0.35 || (d.state === 'rising' && d.h < 0.85)) continue;
        // 歩いて登れるのは設定の段数まで。ジャンプを使うなら1マスジャンプで2段まで跳び乗れる
        const rise = G.surface(nx, nz) - G.surface(nd.x, nd.z);
        const hi = step === 1 && rise > G.climbH;
        if (rise > G.climbH && !(hi && P.jump && rise <= G.jumpH)) continue;
        if (step === 2 && G.at(nd.x + DIRS[dir][0], nd.z + DIRS[dir][1])) continue;
        seen.add(key);
        // 低い列へ普通に進むとサイコロを転がしてしまうので、降りるときは Shift（special）
        const down = step === 1 && G.height(nx, nz) < G.height(nd.x, nd.z);
        const first = nd.first || { dir, mode: step === 2 || hi ? 'jump' : down ? 'special' : 'normal', dist: hi ? 1 : 2, x: nx, z: nz };
        nodes.push({ x: nx, z: nz, dist: nd.dist + step, first });
      }
    }
  }

  // 盤面の混み具合（自分の周り）。混んでいるときだけ2手先（どかして空けたマスへ転がし込む）まで読む
  let near = 0, cells = 0;
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (G.inBounds(c.x + dx, c.z + dz)) { cells++; if (G.at(c.x + dx, c.z + dz)) near++; }
  const dense = near >= cells * 0.6;
  const vmemo = new Map();

  let best = null, bestV = 0.5;
  for (const nd of nodes) {
    const die = G.at(nd.x, nd.z);
    if (!die || die.state !== 'normal' || die.anim) continue;
    const f0 = G.faces(die);
    let keep = die.id === c.aiTarget ? 5 : 0; // 決めた目標は続けやすく
    // 積んだサイコロを転がしてどかすと、下のサイコロが顔を出して消せるようになる
    if (die.lv > 0) {
      const lower = G.colAt(die.x, die.z)[die.lv - 1];
      let u = Math.min(60, 4 * P.setup); // すぐ消せる手（70〜）は超えないように
      if (lower && lower.lv === 0 && lower.state === 'normal' && !lower.anim) u += Math.max(0, evaluate(G, lower, lower.x, lower.z, lower.top, P, 0)) * 0.8;
      keep += u;
    }
    // 列の高さ（転がしているサイコロ自身は数えない）
    const colH = (x, z) => G.height(x, z) - (x === die.x && z === die.z ? 1 : 0);
    // 転がし方を幅優先で調べる。同じ場所・同じ向きは一度だけ（深い先読みでも爆発しない）
    if (budget <= 0) break;
    const cap = Math.min(budget, 1500 + extra * 50);
    let used = 0;
    const seenS = new Set([die.x + ',' + die.z + ',' + f0.t + f0.n]);
    let layer = [{ x: die.x, z: die.z, f: f0, lv: die.lv, fr: -1 }];
    for (let depth = 0; depth < P.depth && layer.length && used < cap; depth++) {
      const next = [];
      for (const st of layer) {
        for (let dir = 0; dir < 4 && used < cap; dir++) {
          const nx = st.x + DIRS[dir][0], nz = st.z + DIRS[dir][1];
          if (!G.inBounds(nx, nz)) continue;
          const hn = colH(nx, nz);
          if (hn > st.lv) continue; // 横がふさがっている
          if (hn > 0 && !(nx === die.x && nz === die.z)) {
            const t = G.at(nx, nz);
            if (t.state !== 'normal' || t.anim) continue;
          }
          if (G.creatureAt(nx, nz, c)) continue;
          const f2 = rollFaces(st.f, dir);
          const key = nx + ',' + nz + ',' + f2.t + f2.n;
          if (seenS.has(key)) continue;
          seenS.add(key);
          used++;
          const v = evaluate(G, die, nx, nz, f2.t, P, hn);
          const fr = st.fr < 0 ? dir : st.fr;
          let total = v - (nd.dist + depth) * 2.2 + keep;
          let first;
          if (nd.dist > 0) first = nd.first;
          else first = { dir: fr, mode: 'normal', x: die.x + DIRS[fr][0], z: die.z + DIRS[fr][1] };
          if (v < 30) {
            total -= backPenalty(first.x, first.z); // まだ消えない手なら、戻る動きを嫌う
            // 混んだ盤面：このサイコロをどかして空いたマスへ、隣のサイコロを転がし込めば消せる手
            if (depth === 0 && dense && nd.dist <= 8) {
              const w = vacateValue(G, P, die.x, die.z, nx, nz, vmemo);
              if (w > 0) total = Math.max(total, w * 0.5 - (nd.dist + 1) * 2.2 - backPenalty(first.x, first.z) + keep);
            }
          }
          if (total > bestV) { bestV = total; best = { ...first, target: die.id }; }
          if (v > 30) continue; // 消える手の先は読まない
          next.push({ x: nx, z: nz, f: f2, lv: hn, fr });
        }
      }
      layer = next;
    }
    budget -= used;

    // サイコロごとジャンプ
    if (P.flip) {
      // 2マス先と、1マス隣（Shift+X）の両方を考える
      for (const dist of [2, 1]) for (let dir = 0; dir < 4; dir++) {
        const tx = die.x + DIRS[dir][0] * dist, tz = die.z + DIRS[dir][1] * dist;
        if (!G.inBounds(tx, tz) || G.creatureAt(tx, tz, c)) continue;
        const th = G.height(tx, tz), tt = G.at(tx, tz);
        let top;
        if (th === 0) top = dist === 2 ? rollFaces(rollFaces(f0, dir), dir).t : rollFaces(f0, dir).t;
        else {
          if (th >= G.MAX_STACK || th > die.lv + 1 || tt.state !== 'normal' || tt.anim) continue;
          top = rollFaces(f0, dir).t;
        }
        const v = evaluate(G, die, tx, tz, top, P, th);
        const first = nd.dist > 0 ? nd.first : { dir, mode: 'flip', dist, x: tx, z: tz };
        let total = v - (nd.dist + 1) * 2.2 - 1.5 + keep;
        if (dist === 1 && th === 0) {
          // 1マス隣への跳び転がしは普通に転がすのと同じ結果。どれだけ使うかは「頻度」の設定で決める
          total = v - nd.dist * 2.2 + keep - 0.01;
        }
        if (v < 30) total -= backPenalty(first.x, first.z) + (dist === 1 && th === 0 ? 0 : 3); // 積むだけの手はあまり選ばない
        // 性格：積みたがる・高く積みたがる・消す手や連鎖を繋ぐ手でサイコロごとジャンプを選ぶ
        if (th > 0) total += (P.stackLove ?? 0) * 12 + (P.towerLove ?? 0) * (th + 1) * 6;
        if (v > 30) total += (P.flipPrefer ?? 0) * 4;
        if (lastEvalSinking) total += (P.flipShow ?? 0) * 6;
        // 混んだ盤面：サイコロごと跳んで空けたマスへ、隣のサイコロを転がし込めば消せる手
        if (v < 30 && dense && nd.dist <= 8 && die.lv === 0 && G.height(die.x, die.z) === 1) {
          const w = vacateValue(G, P, die.x, die.z, tx, tz, vmemo);
          if (w > 0) total = Math.max(total, w * 0.5 - (nd.dist + 1) * 2.2 - 2 - backPenalty(first.x, first.z) + keep);
        }
        if (total > bestV) { bestV = total; best = { ...first, target: die.id }; }
      }
    }
  }
  if (best) { c.aiTarget = best.target; c.aiPlanned = true; return { dir: best.dir, mode: best.mode, dist: best.dist }; }
  c.aiTarget = null;

  // 混んだ盤面で役に立つ手が無いとき：でたらめに歩き回らず、空いたマスの隣のサイコロ（転がせる所）へ向かう
  if (dense && here.state === 'normal') {
    const holeNext = (x, z) => G.height(x, z) === 1 && DIRS.some(([dx, dz]) => G.inBounds(x + dx, z + dz) && !G.at(x + dx, z + dz) && !G.creatureAt(x + dx, z + dz, c));
    let goal = null, gs = Infinity;
    for (const nd of nodes) {
      if (nd.dist === 0 || !holeNext(nd.x, nd.z)) continue;
      const d = G.at(nd.x, nd.z);
      if (!d || d.state !== 'normal' || d.anim) continue;
      const s = nd.dist + visits(c, nd.x, nd.z) * 3 + backPenalty(nd.first.x, nd.first.z) * 0.3;
      if (s < gs) { gs = s; goal = nd; }
    }
    if (goal) return { dir: goal.first.dir, mode: goal.first.mode, dist: goal.first.dist };
    // 近くに空いたマスが無い：サイコロごと隣へ跳んで積み、マスを空ける（空いたマスでまた転がせるように）
    if (P.flip && here.lv === 0 && G.height(c.x, c.z) === 1 && !nodes.some((nd) => holeNext(nd.x, nd.z))) {
      let fb = null, fs = Infinity;
      for (let dir = 0; dir < 4; dir++) {
        const tx = c.x + DIRS[dir][0], tz = c.z + DIRS[dir][1];
        if (!G.inBounds(tx, tz) || G.creatureAt(tx, tz, c)) continue;
        const th = G.height(tx, tz), tt = G.at(tx, tz);
        if (th !== 1 || th >= G.MAX_STACK || !tt || tt.state !== 'normal' || tt.anim) continue;
        const s = Math.random() + visits(c, tx, tz);
        if (s < fs) { fs = s; fb = { dir, mode: 'flip', dist: 1 }; }
      }
      if (fb) return fb;
    }
  }

  if (here.state === 'sinking') {
    for (let dir = 0; dir < 4; dir++) {
      const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
      if (!blocked(nx, nz) && G.at(nx, nz) && G.at(nx, nz).state !== 'sinking') return { dir, mode: 'normal' };
    }
  }
  return explore(G, c, here, blocked, backPenalty);
}

// (x,z) に立ったとき、押し飛ばせる列がある向き（押せる段数まで・後ろが空いている）
function pushDirs(G, c, px, pz) {
  const out = [];
  for (let dir = 0; dir < 4; dir++) {
    const [dx, dz] = DIRS[dir];
    const x = px + dx, z = pz + dz, col = G.inBounds(x, z) ? G.colAt(x, z) : [];
    if (!col.length || col.length > G.pushMax || G.creatureAt(x, z, c) || col.some((d) => d.state !== 'normal' || d.anim)) continue;
    const bx = x + dx, bz = z + dz;
    if (!G.inBounds(bx, bz) || G.at(bx, bz) || G.creatureAt(bx, bz, c)) continue;
    out.push(dir);
  }
  return out;
}
// 今乗っているサイコロごと跳べる手（dists マス先。跳び先にサイコロがあれば積める高さか）
function flipCands(G, c, here, dists) {
  const a = [];
  if (!here || here.state !== 'normal' || here.anim) return a;
  for (let dir = 0; dir < 4; dir++) for (const dist of dists) {
    const tx = c.x + DIRS[dir][0] * dist, tz = c.z + DIRS[dir][1] * dist;
    if (!G.inBounds(tx, tz) || G.creatureAt(tx, tz, c)) continue;
    const th = G.height(tx, tz), tt = G.at(tx, tz);
    if (th > 0 && (th >= G.MAX_STACK || th > here.lv + 1 || tt.state !== 'normal' || tt.anim)) continue;
    a.push({ dir, mode: 'flip', dist });
  }
  return a;
}
const slideMode = (P) => (Math.random() < (P.pushSlide ?? 0.5) ? 'special' : 'flip');

// 気まぐれ：設定で選んだ動き（歩く・転がす／ジャンプ／押し飛ばし／サイコロごとジャンプ）の中から、でたらめに1つ選ぶ
function whim(G, c, here, blocked, backPenalty, P) {
  const groups = [];
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  if (P.randWalk ?? true) { const mv = explore(G, c, here, blocked, backPenalty); if (mv) groups.push([mv]); }
  if (P.randJump) {
    const a = [];
    const Sc = G.surface(c.x, c.z);
    for (let dir = 0; dir < 4; dir++) {
      const [dx, dz] = DIRS[dir];
      const x1 = c.x + dx, z1 = c.z + dz;
      if (!blocked(x1, z1) && G.surface(x1, z1) - Sc <= G.jumpH) a.push({ dir, mode: 'jump', dist: 1 });
      const x2 = c.x + dx * 2, z2 = c.z + dz * 2;
      if (here && !blocked(x2, z2) && G.surface(x2, z2) - Sc <= G.climbH) a.push({ dir, mode: 'jump', dist: 2 });
    }
    if (a.length) groups.push(a);
  }
  if (P.randPush && !here) {
    const a = [];
    for (const dir of pushDirs(G, c, c.x, c.z)) a.push({ dir, mode: 'special' }, { dir, mode: 'flip', dist: 1 });
    if (a.length) groups.push(a);
  }
  if (P.randFlip) {
    const a = flipCands(G, c, here, [1, 2]);
    if (a.length) groups.push(a);
  }
  if (!groups.length) return explore(G, c, here, blocked, backPenalty);
  return { ...pick(pick(groups)) };
}

// 良い手がないとき：まだ行っていない方へ。サイコロが多い方へ転がしたり歩いたりして状況を変える
function explore(G, c, here, blocked, backPenalty) {
  aiStats.explore++;
  let best = null, bestS = -Infinity;
  const density = (x, z) => {
    let n = 0;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (G.at(x + dx, z + dz)) n++;
    return n;
  };
  for (let dir = 0; dir < 4; dir++) {
    const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
    if (blocked(nx, nz)) continue;
    const there = G.at(nx, nz);
    if (there && G.surface(nx, nz) - G.surface(c.x, c.z) > G.climbH) continue;
    let s = Math.random() * 4 - backPenalty(nx, nz) * 1.5;
    let mode = 'normal';
    if (here && !there) {
      if (here.state === 'sinking' || here.state === 'rising') { mode = 'special'; s -= 1; } // 沈む・湧き上がり中のサイコロからは飛び降りる
      else if (here.state !== 'normal' || here.anim) continue;
      else s += 2 + density(nx, nz) * 0.15; // 転がして動かす
    } else {
      s += density(nx, nz) * 0.2;
      if (there && there.state === 'rising' && there.h < 0.85) s -= 6; // 湧き上がり中のサイコロへは乗りに行かない
    }
    if (s > bestS) { bestS = s; best = { dir, mode }; }
  }
  return best;
}

function randomMove(G, c) {
  const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
  for (const dir of order) {
    const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
    if (G.inBounds(nx, nz) && !G.creatureAt(nx, nz, c)) return { dir, mode: 'normal' };
  }
  return null;
}

// 床にいる：押し飛ばしでそろうなら押す。そうでなければ近くのサイコロまで歩いてよじ登る
function floorMove(G, c, blocked, P, backPenalty) {
  // 押せるサイコロを探しに行く：横に押せる列があれば押し、無ければ近くの押せる場所まで歩く
  if ((P.pushSeek ?? 0) > 0 && Math.random() < P.pushSeek) {
    const now = pushDirs(G, c, c.x, c.z);
    if (now.length) return { dir: now[Math.floor(Math.random() * now.length)], mode: slideMode(P), dist: 1 };
    const q = [{ x: c.x, z: c.z, first: -1 }], seen = new Set([c.x + ',' + c.z]);
    for (let i = 0; i < q.length && i < 400; i++) {
      const nd = q[i];
      for (let dir = 0; dir < 4; dir++) {
        const nx = nd.x + DIRS[dir][0], nz = nd.z + DIRS[dir][1], key = nx + ',' + nz;
        if (seen.has(key) || blocked(nx, nz) || G.at(nx, nz)) continue;
        seen.add(key);
        const first = nd.first < 0 ? dir : nd.first;
        if (pushDirs(G, c, nx, nz).length) return { dir: first, mode: 'normal' };
        q.push({ x: nx, z: nz, first });
      }
    }
  }
  if (P.push) {
    for (let dir = 0; dir < 4; dir++) {
      const [dx, dz] = DIRS[dir];
      const die = G.at(c.x + dx, c.z + dz);
      if (!die || die.state !== 'normal' || die.anim || G.creatureAt(die.x, die.z, c) || G.height(die.x, die.z) !== 1) continue;
      let dist = 0;
      while (G.inBounds(die.x + dx * (dist + 1), die.z + dz * (dist + 1)) && !G.at(die.x + dx * (dist + 1), die.z + dz * (dist + 1))
        && !G.creatureAt(die.x + dx * (dist + 1), die.z + dz * (dist + 1), c)) dist++;
      if (dist === 0) continue;
      const v = evaluate(G, die, die.x + dx * dist, die.z + dz * dist, die.top, P);
      if (v > 30) return { dir, mode: 'special' };
      // 1マスだけ押す（X+方向）
      if (dist > 1 && evaluate(G, die, die.x + dx, die.z + dz, die.top, P) > 30) return { dir, mode: 'flip' };
    }
    // 登れない高い列（押し飛ばせる段数まで）は、押してどかして道を開ける
    const opts = [];
    for (let dir = 0; dir < 4; dir++) {
      const [dx, dz] = DIRS[dir];
      const x = c.x + dx, z = c.z + dz, h = G.height(x, z);
      if (h < 2 || h > G.pushMax || G.surface(x, z) <= G.climbH || G.creatureAt(x, z, c)) continue;
      let ok = true;
      for (let lv = 0; lv < h; lv++) { const d = G.colAt(x, z)[lv]; if (d.state !== 'normal' || d.anim) ok = false; }
      if (!ok) continue;
      const bx = x + dx, bz = z + dz;
      if (!G.inBounds(bx, bz) || G.at(bx, bz) || G.creatureAt(bx, bz, c)) continue;
      opts.push({ dir, back: backPenalty(x, z) });
    }
    if (opts.length && Math.random() < 0.6) {
      opts.sort((a, b) => a.back - b.back);
      // 遠くまで滑らせるか、1マスだけ押すかは「端まで滑らせる割合」で
      return { dir: opts[0].dir, mode: slideMode(P) };
    }
  }
  const nodes = [{ x: c.x, z: c.z, first: -1 }];
  const seen = new Set([c.x + ',' + c.z]);
  for (let i = 0; i < nodes.length && i < 400; i++) {
    const nd = nodes[i];
    for (let dir = 0; dir < 4; dir++) {
      const nx = nd.x + DIRS[dir][0], nz = nd.z + DIRS[dir][1], key = nx + ',' + nz;
      if (seen.has(key) || blocked(nx, nz)) continue;
      seen.add(key);
      const first = nd.first < 0 ? dir : nd.first;
      const d = G.at(nx, nz);
      const usable = d && d.state !== 'sinking' && !(d.state === 'rising' && d.h < 0.85); // 湧き上がり中のサイコロは待たない（もうすぐ上がりきるものは使う）
      if (usable && G.surface(nx, nz) <= G.climbH) return { dir: first, mode: 'normal' };
      if (P.jump && nd.first < 0 && usable && d.h > 0.35 && G.surface(nx, nz) <= G.jumpH) return { dir: first, mode: 'jump', dist: 1 };
      if (d) continue; // 沈んでいる・湧き上がり中のサイコロは目標にも通り道にもしない
      nodes.push({ x: nx, z: nz, first });
    }
  }
  return explore(G, c, null, blocked, backPenalty);
}
