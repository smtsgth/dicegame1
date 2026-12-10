// チュートリアル：左半分でお手本の CPU が技を見せ続け、右半分の同じ盤面で自分も一緒にやってみる
// 方向：0=↑（奥）, 1=→, 2=↓（手前）, 3=←
// dice：{ x, z, top, next: [方向, 目]（その方向へ転がすと上に来る目）, sinking: 沈んでいる途中 }。同じマスに並べると積む
// steps：{ cap: 説明, key: 押すキーの表示, dir, mode, dist, wait: 次までの秒数 }。dir が無いものは説明だけ
// goal(e)：自分の操作で起きた出来事 e（{type:'move',kind} / {type:'roll'} / {type:'flip'} / {type:'slide'} / {type:'clear',chain,isOne}）で達成になるか
// 沈んでいる途中のサイコロのかたまり（上の目 top を、目の数以上つなげて置く）
const sinkGroup = (top, cells) => cells.map(([x, z]) => ({ x, z, top, sinking: true }));

export const LESSONS = [
  {
    title: '歩く・サイコロを転がす',
    start: [1, 3],
    dice: [{ x: 3, z: 3, top: 2, next: [1, 6] }],
    steps: [
      { cap: '矢印キー（または WASD）で歩く', key: '→', dir: 1 },
      { cap: 'サイコロに向かって歩くと、上に登れる', key: '→', dir: 1 },
      { cap: 'サイコロの上で歩くと、乗ったままサイコロが転がる', key: '→', dir: 1 },
      { cap: '転がすたびに上の目が変わる。左下の表示で、転がした後の目がわかる', key: '↓', dir: 2, wait: 1.6 },
    ],
    task: 'サイコロに登って、転がしてみよう',
    goal: (e) => e.type === 'roll',
  },
  {
    title: 'サイコロを消す',
    start: [2, 3],
    dice: [{ x: 2, z: 3, top: 5, next: [1, 3] }, { x: 3, z: 2, top: 3 }, { x: 3, z: 4, top: 3 }],
    steps: [
      { cap: '上の目が同じサイコロを、その目の数以上つなげると、沈んで消える', wait: 2.4 },
      { cap: '→ に転がすと 3 の目が上になって、3 が 3 個つながる', key: '→', dir: 1, wait: 2.4 },
      { cap: '消したサイコロは、最後に動かした生き物の得点になる', wait: 2 },
    ],
    task: '→ に転がして、3 の目を 3 個つなげよう',
    goal: (e) => e.type === 'clear',
  },
  {
    title: 'チェイン（連鎖）',
    start: [2, 3],
    sink: 25,
    // 沈んでいるサイコロは、ルールどおり目の数（4個）つながっている
    dice: [{ x: 2, z: 3, top: 2, next: [1, 4] }, ...sinkGroup(4, [[4, 2], [5, 2], [4, 3], [5, 3]])],
    steps: [
      { cap: '4 が 4 個つながって沈んでいる。沈んでいるサイコロに同じ目をくっつけると「チェイン」', wait: 2.8 },
      { cap: '数がそろっていなくても、1 個くっつけるだけで一緒に沈む', key: '→', dir: 1, wait: 2.4 },
      { cap: 'チェインが続くほど得点の倍率が上がる', wait: 2 },
    ],
    task: '→ に転がして、沈んでいる 4 に 4 をくっつけよう',
    goal: (e) => e.type === 'clear' && e.chain >= 2,
  },
  {
    title: 'さいころ1の目 Bonus',
    start: [2, 3],
    sink: 25,
    // 沈んでいるサイコロは、ルールどおり目の数（5個）つながっている
    dice: [{ x: 2, z: 3, top: 3, next: [1, 1] }, ...sinkGroup(5, [[4, 2], [5, 2], [4, 3], [5, 3], [4, 4]])],
    steps: [
      { cap: '1 の目は 1 個では消えないけれど……', wait: 2 },
      { cap: '沈んでいるサイコロに触れると、一緒に沈む。得点は 2 倍！', key: '→', dir: 1, wait: 2.6 },
    ],
    task: '→ に転がして、1 の目を沈んでいるサイコロにくっつけよう',
    goal: (e) => e.type === 'clear' && e.isOne,
  },
  {
    title: '2 マス跳ぶ',
    start: [1, 3],
    dice: [{ x: 1, z: 3, top: 2 }, { x: 3, z: 3, top: 6 }],
    steps: [
      { cap: 'サイコロの上で Space＋方向 を押すと、2 マス先へ跳ぶ（間が空いていても跳び越せる）', key: 'Space ＋ →', dir: 1, mode: 'jump', dist: 2, wait: 1.4 },
      { cap: '床へ跳び降りることもできる', key: 'Space ＋ ↓', dir: 2, mode: 'jump', dist: 2, wait: 1.4 },
    ],
    task: 'Space＋→ で、隣のサイコロへ跳ぼう',
    goal: (e) => e.type === 'move' && e.kind === 'jump',
  },
  {
    title: '1 マスジャンプ',
    start: [2, 3],
    dice: [{ x: 3, z: 3, top: 4 }, { x: 3, z: 3, top: 5 }],
    steps: [
      { cap: '歩いて登れるのは 1 段まで。2 段は登れない', key: '→', dir: 1, wait: 1.4 },
      { cap: 'Shift＋Space＋方向 で 1 マスジャンプ。2 段まで跳び乗れる（床からでも）', key: 'Shift ＋ Space ＋ →', dir: 1, mode: 'jump', dist: 1, wait: 1.6 },
    ],
    task: 'Shift＋Space＋→ で、2 段のサイコロに跳び乗ろう',
    goal: (e) => e.type === 'move' && e.kind === 'jump1',
  },
  {
    title: '飛び降りる',
    start: [2, 3],
    dice: [{ x: 2, z: 3, top: 3 }, { x: 2, z: 2, top: 6 }],
    steps: [
      { cap: 'サイコロの上で歩くと、転がしてしまう。転がさずに降りたいときは……', wait: 2 },
      { cap: 'Shift＋方向 で、隣へ飛び降りる', key: 'Shift ＋ →', dir: 1, mode: 'special', wait: 1.4 },
    ],
    task: 'Shift＋→ で、転がさずに飛び降りよう',
    goal: (e) => e.type === 'move' && e.kind === 'hop',
  },
  {
    title: 'サイコロごとジャンプ',
    start: [2, 3],
    dice: [{ x: 2, z: 3, top: 2 }, { x: 4, z: 3, top: 6 }],
    steps: [
      { cap: 'X＋方向 で、乗っているサイコロごと 2 マス先へ跳ぶ。先にサイコロがあれば上に積む', key: 'X ＋ →', dir: 1, mode: 'flip', dist: 2, wait: 1.8 },
      { cap: '積んだ 2 段目以上のサイコロは消えない（高く積める段数は設定で変えられる）', wait: 2.2 },
      { cap: 'Shift＋X＋方向 なら 1 マスだけ跳ぶ。何も無ければ転がって着地', key: 'Shift ＋ X ＋ ↓', dir: 2, mode: 'flip', dist: 1, wait: 1.8 },
    ],
    task: 'X＋→ で、サイコロごと跳んで積もう',
    goal: (e) => e.type === 'flip',
  },
  {
    title: '押し飛ばし',
    start: [2, 1],
    dice: [{ x: 2, z: 2, top: 5 }, { x: 3, z: 2, top: 2 }, { x: 2, z: 5, top: 6 }],
    steps: [
      { cap: '床の上で Shift＋方向 を押すと、隣のサイコロを押し飛ばす。何かに当たるまで滑っていく', key: 'Shift ＋ ↓', dir: 2, mode: 'special', wait: 1.8 },
      { cap: '床の上で X＋方向 なら、1 マスだけ押す', key: 'X ＋ →', dir: 1, mode: 'flip', dist: 2, wait: 1.8 },
    ],
    task: 'Shift＋↓ で、サイコロを押し飛ばそう',
    goal: (e) => e.type === 'slide',
  },
];

// チュートリアル中だけ使う設定（終わったら元に戻す）
export const TUT_SETTINGS = { spawn: 0, time: 0, endFill: 100, maxStack: 3, climb: 1, pushMax: 1, jump1H: 2, chainRate: 1, oneRange: 'link', riseTime: 2, sinkTime: 5, countdown: 0, camFix: true };
