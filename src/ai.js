// CPU の設定（性格の項目・プリセット・おまかせの決め方・吹き出しの文）
// 思考ルーチンそのもの（歩いて（または跳んで）行けるサイコロを探し、そこから数手転がした結果を評価して、最善手の「最初の1歩」を返す）は
// PureScript 版（purs/src/AI.purs）。JavaScript 版は削除した（コミット 4c78d52 までの git の履歴にある）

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

// 計測用（テストから見る）：考えた回数と、役に立つ手が見つからず歩き回った回数、手の種類ごとの数
// 考えるのは PureScript 版（purs/src/AI.purs をまとめた src/ai-ps.js）。ゲーム本体がその結果をここへ足す
export const aiStats = { think: 0, explore: 0, floor: 0, whim: 0, modes: {} };
