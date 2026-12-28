// 生き物の形（11種類）：どの形の部品を、どこに、どんな大きさ・向き・色で付けるかの一覧。色と名前は species.js、組み立てるのは ../creatures.js
//
// 座標は、x 右（生き物から見て左）／y 上／z 前。足の裏が y=0 で、体の半径が約 0.3
//
// 部品：
//   geo    形 [種類, 大きさ…]。Sphere [半径, 横の分け数, 縦の分け数]／Cone [底の半径, 高さ, 角の数]／Capsule [半径, 長さ]／
//          Cylinder [上の半径, 下の半径, 高さ]／Torus [輪の半径, 太さ, …, 開き]（three.js の〜Geometry と同じ並び）／
//          Shape [[x, y]…] 折れ線で囲んだ平たい板／Strand [通る点…], 太さ  根元が太く先の細い毛束やしっぽ
//   mat    材質。'fur' 毛・'dark' 黒（目・鼻）・'pink' ほお・耳の中・'white' 目の光、または { color, rough ざらつき, double 裏も描く }
//   at     位置 [x, y, z]／scale 伸び縮み [x, y, z]／rot 回す角度 [x, y, z]（ラジアン）
//   dir    円すいの先を向ける方向（rot の代わり）
//   shadow false なら影を落とさない（目や鼻のような、ほかの部品にくっついた小さな物）
//   parts  この部品に付ける子の部品（位置は親から見た所）
// 色（color）：数ならその色。{ light: k }・{ dark: k } なら、選んだ体の色を k だけ白・黒に近づけた色
const { PI } = Math;

// 左右に1つずつ付ける部品：make(s) を s = -1（右）, 1（左）で2回呼ぶ
const both = (make) => [-1, 1].flatMap(make);
// make(0), make(1), … を n 個並べる
const row = (n, make) => Array.from({ length: n }, (_, i) => make(i));

// どの生き物にもある、丸い胴・目・ほお・口
//   stretch 胴の伸び縮み／belly おなかの色（省略なら無し）／eyes 目の位置 [左右の開き, 高さ, 前後]（null なら目とほおを付けない）／mouth 口を付けるか
function torso({ stretch = [1, 0.92, 1], belly, eyes = [0.1, 0.37, 0.265], mouth = true }) {
  const parts = [{ geo: ['Sphere', 0.3, 32, 24], mat: 'fur', at: [0, 0.3 * stretch[1] + 0.03, 0], scale: stretch }]; // 底が足の高さに来るように置く
  if (belly !== undefined) parts.push({ geo: ['Sphere', 0.22, 24, 16], mat: { color: belly, rough: 0.85 }, at: [0, 0.26, 0.12], scale: [1, 1, 0.75] }); // 少し前に出した球
  if (eyes) {
    const [ex, ey, ez] = eyes;
    parts.push(...both((s) => [
      { geo: ['Sphere', 0.058, 16, 12], mat: 'dark', at: [s * ex, ey, ez], scale: [0.85, 1.1, 0.6], shadow: false },
      { geo: ['Sphere', 0.017, 8, 6], mat: 'white', at: [s * ex + 0.017, ey + 0.025, ez + 0.03], shadow: false }, // 目の中の光
      { geo: ['Sphere', 0.045, 12, 8], mat: 'pink', at: [s * (ex + 0.09), ey - 0.07, ez - 0.035], scale: [1, 0.6, 0.4], shadow: false }, // ほお
    ]));
    // 口：半分の輪を下向きの弧にする
    if (mouth) parts.push({ geo: ['Torus', 0.025, 0.008, 6, 12, PI], mat: 'dark', at: [0, ey - 0.06, ez + 0.02], rot: [0, 0, PI], shadow: false });
  }
  return parts;
}
// 両足（前後に長い、つぶれた球）。どの生き物も同じ
export const FEET = both((s) => [{ geo: ['Sphere', 0.075, 12, 8], mat: 'feet', at: [s * 0.12, 0.03, 0.06], scale: [1, 0.55, 1.3] }]);

// 1種類ぶん。base：上の torso の設定と、fur 毛の色（省略なら選んだ色）・rough 毛のざらつき・feet 足の色（省略なら毛を少し暗く）、own：その生き物だけの部品
const shape = ({ fur, rough = 0.85, feet, ...base }, own) => ({ fur, rough, feet, parts: [...torso(base), ...own] });

const NOSE = (y, z, r = 0.03) => ({ geo: ['Sphere', r, 10, 8], mat: 'dark', at: [0, y, z], shadow: false }); // 黒い鼻
const BEAK = 0xf5a54a; // ペンギンのくちばしと、鳥の足の色
const HORN = 0xfff0c8; // ドラコの角とおなかの色
// 2か所以上で使う材質（同じものを渡すと、1つの材質を使い回す）
const HORN_MAT = { color: HORN, rough: 0.5 }, SPIKE_MAT = { color: { light: 0 }, rough: 0.7 }, MASK_MAT = { color: { dark: 0.55 } }; // ドラコの角・ハリコの殻と針（選んだ色のまま）・タヌポの黒い模様

// 種類（species.js の id）→ 形
export const SHAPES = {
  // モフ：丸い耳と、丸いしっぽ
  mofu: shape({}, [
    ...both((s) => [{
      geo: ['Sphere', 0.085, 20, 16], mat: 'fur', at: [s * 0.22, 0.56, -0.02], scale: [1, 1, 0.45], rot: [0, 0, -s * 0.3],
      parts: [{ geo: ['Sphere', 0.055, 16, 12], mat: 'pink', at: [0, 0, 0.04], scale: [1, 1, 0.4], shadow: false }], // 耳の中
    }]),
    { geo: ['Sphere', 0.075, 14, 10], mat: 'fur', at: [0, 0.2, -0.3] },
  ]),
  // ピョン（うさぎ）：長い耳・白いしっぽ・ピンクの鼻
  pyon: shape({ belly: { light: 0.6 } }, [
    ...both((s) => [{
      geo: ['Capsule', 0.06, 0.32, 6, 12], mat: 'fur', at: [s * 0.1, 0.78, -0.03], rot: [-0.15, 0, -s * 0.18],
      parts: [{ geo: ['Capsule', 0.035, 0.24, 6, 10], mat: 'pink', at: [0, 0, 0.035], shadow: false }],
    }]),
    { geo: ['Sphere', 0.09, 14, 10], mat: { color: { light: 0.7 } }, at: [0, 0.18, -0.3] }, // しっぽ
    { geo: ['Sphere', 0.022, 10, 8], mat: 'pink', at: [0, 0.32, 0.29], shadow: false }, // 鼻
  ]),
  // ニャモ（ねこ）：三角の耳・ひげ・曲がったしっぽ
  nyamo: shape({ belly: { light: 0.55 } }, [
    ...both((s) => [
      // 四角すいを 45 度回して、面が前を向く三角の耳に
      { geo: ['Cone', 0.09, 0.17, 4], mat: 'fur', at: [s * 0.16, 0.6, 0], rot: [0, PI / 4, -s * 0.3] },
      { geo: ['Cone', 0.05, 0.1, 4], mat: 'pink', at: [s * 0.16, 0.59, 0.03], rot: [0, PI / 4, -s * 0.3], shadow: false },
      // ひげを片側2本ずつ、少し開いて付ける
      ...both((k) => [{ geo: ['Cylinder', 0.004, 0.004, 0.16], mat: 'dark', at: [s * 0.2, 0.3 + k * 0.02, 0.24], rot: [0, 0, PI / 2 + k * 0.15 * s], shadow: false }]),
    ]),
    { geo: ['Strand', [[0, 0.15, -0.26], [0, 0.2, -0.45], [0.05, 0.45, -0.5], [0.12, 0.55, -0.4]], 0.045], mat: 'fur' }, // しっぽ
  ]),
  // ペンタ（ペンギン）：白いおなか・くちばし・羽
  penta: shape({ belly: 0xffffff, stretch: [1, 1, 1], feet: BEAK, mouth: false }, [
    { geo: ['Cone', 0.05, 0.12, 12], mat: { color: BEAK }, at: [0, 0.3, 0.32], rot: [PI / 2, 0, 0] }, // くちばし（円すいを前へ倒す）
    ...both((s) => [{ geo: ['Sphere', 0.1, 12, 8], mat: 'fur', at: [s * 0.3, 0.26, 0], scale: [0.3, 1, 0.6], rot: [0, 0, s * 0.4] }]), // 体の横の平たい羽
  ]),
  // ピヨ（ひよこ）：くちばし・小さな羽・頭の3本の毛
  piyo: shape({ feet: BEAK, mouth: false }, [
    { geo: ['Cone', 0.045, 0.1, 12], mat: { color: 0xf59a3a }, at: [0, 0.31, 0.31], rot: [PI / 2, 0, 0] },
    ...both((s) => [{ geo: ['Sphere', 0.1, 12, 8], mat: 'fur', at: [s * 0.29, 0.28, -0.02], scale: [0.35, 0.8, 1], rot: [0, 0, s * 0.6] }]),
    ...[-1, 0, 1].map((i) => ({ geo: ['Strand', [[i * 0.03, 0.56, 0], [i * 0.06, 0.68, 0.02], [i * 0.1, 0.74, 0.07]], 0.03], mat: 'fur' })),
  ]),
  // ケロ（かえる）：頭の上に飛び出た目と、大きな口。目・口・ほおは自前で付ける
  kero: shape({ belly: { light: 0.6 }, stretch: [1, 0.8, 1], eyes: null, feet: { dark: 0.1 } }, [
    ...both((s) => [
      // 目の土台（体と同じ色）→ 白目 → 黒目の順に前へ重ねる
      { geo: ['Sphere', 0.1, 16, 12], mat: 'fur', at: [s * 0.14, 0.5, 0.12] },
      { geo: ['Sphere', 0.075, 16, 12], mat: { color: 0xffffff, rough: 0.3 }, at: [s * 0.14, 0.52, 0.17], shadow: false },
      { geo: ['Sphere', 0.04, 12, 8], mat: 'dark', at: [s * 0.14, 0.53, 0.235], shadow: false },
      { geo: ['Sphere', 0.04, 12, 8], mat: 'pink', at: [s * 0.2, 0.3, 0.22], scale: [1, 0.6, 0.4], shadow: false },
    ]),
    { geo: ['Torus', 0.12, 0.01, 6, 24, PI], mat: 'dark', at: [0, 0.33, 0.24], rot: [-0.3, 0, PI], shadow: false }, // 横に広い口
  ]),
  // クマポン：丸い耳・明るい色の鼻先
  kuma: shape({ mouth: false }, [
    ...both((s) => [
      { geo: ['Sphere', 0.09, 16, 12], mat: 'fur', at: [s * 0.2, 0.58, -0.02], scale: [1, 1, 0.6] },
      { geo: ['Sphere', 0.05, 12, 8], mat: { color: { light: 0.45 } }, at: [s * 0.2, 0.58, 0.02], scale: [1, 1, 0.5], shadow: false },
    ]),
    { geo: ['Sphere', 0.09, 16, 12], mat: { color: { light: 0.5 } }, at: [0, 0.28, 0.25], scale: [1.1, 0.8, 0.7], shadow: false }, // 鼻先
    NOSE(0.31, 0.31),
  ]),
  // モチ：低く平たい体に、葉っぱを1枚のせる
  mochi: shape({ stretch: [1.1, 0.72, 1.1], eyes: [0.1, 0.28, 0.285], rough: 0.6, feet: { light: 0.2 } }, [
    { geo: ['Sphere', 0.12, 16, 10], mat: { color: 0x5fae4a, rough: 0.6 }, at: [0.04, 0.47, -0.02], scale: [1, 0.2, 0.55], rot: [0, 0.6, 0.3] },
    { geo: ['Cylinder', 0.01, 0.01, 0.06], mat: { color: 0x3d7a32 }, at: [-0.04, 0.47, -0.02] }, // 葉の茎
  ]),
  // タヌポ：目の周りの黒い模様・黒い耳・しま模様のしっぽ
  tanu: shape({ belly: { light: 0.6 } }, [
    ...both((s) => [
      { geo: ['Sphere', 0.075, 16, 12], mat: MASK_MAT, at: [s * 0.1, 0.36, 0.235], scale: [1.2, 0.9, 0.5], shadow: false }, // 目の周りの模様（目より後ろに置く）
      { geo: ['Sphere', 0.075, 16, 12], mat: MASK_MAT, at: [s * 0.19, 0.57, -0.02], scale: [1, 1, 0.5] },
    ]),
    NOSE(0.31, 0.3),
    ...row(4, (i) => ({ geo: ['Sphere', 0.1 - i * 0.008, 14, 10], mat: i % 2 ? MASK_MAT : 'fur', at: [0, 0.15 + i * 0.07, -0.3 - i * 0.06] })), // 球を4つつないだしっぽ
  ]),
  // ドラコ：角・コウモリの羽・背中のとげ・太いしっぽ
  dora: shape({ belly: HORN }, [
    ...both((s) => [
      { geo: ['Cone', 0.035, 0.16, 10], mat: HORN_MAT, at: [s * 0.12, 0.62, -0.04], rot: [-0.3, 0, -s * 0.3] },
      // 羽：左右を裏返し（scale の s）、後ろへ少し開く
      { geo: ['Shape', [[0, 0], [0.22, 0.12], [0.2, -0.02], [0.14, 0.02], [0.1, -0.06], [0, 0]]], mat: { color: { dark: 0.2 }, rough: 0.6, double: true }, at: [s * 0.18, 0.38, -0.2], scale: [s, 1, 1], rot: [0, s * 0.7, 0] },
    ]),
    // 背中のとげを頭から順に4本、下へ行くほど後ろへ倒す
    ...row(4, (i) => ({ geo: ['Cone', 0.035, 0.08, 6], mat: { color: { dark: 0.25 } }, at: [0, 0.55 - i * 0.12, -0.18 - i * 0.05], rot: [-0.6 - i * 0.3, 0, 0] })),
    { geo: ['Strand', [[0, 0.12, -0.25], [0, 0.08, -0.45], [0.06, 0.12, -0.6]], 0.08], mat: 'fur' },
  ]),
  // ハリコ（はりねずみ）：背中をおおう色つきの殻と、らせんに並べた 26 本の針。顔と足は選んだ色を明るくした色
  hari: shape({ fur: { light: 0.55 }, mouth: false }, [
    // 殻：球の上側だけを使い、後ろへ倒して顔を空ける
    { geo: ['Sphere', 0.31, 24, 16, 0, PI * 2, 0, PI * 0.6], mat: SPIKE_MAT, at: [0, 0.3, -0.04], rot: [-0.9, 0, 0] },
    ...row(26, (i) => {
      const th = (i / 26) * PI * 2 * 3.1, ph = 0.25 + (i / 26) * 1.2; // 横の回り（3.1 周）と、上からの開き
      // 針の向き。z を必ず後ろ向きにして、顔の側には生やさない
      const v = [Math.sin(ph) * Math.cos(th) * 0.9, Math.cos(ph) * 0.6 + 0.3, -Math.abs(Math.sin(ph) * Math.sin(th)) - 0.3];
      const k = 1 / Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), dir = v.map((n) => n * k); // 長さを 1 にそろえる
      return { geo: ['Cone', 0.04, 0.16, 6], mat: SPIKE_MAT, at: [dir[0] * 0.3, 0.3 + dir[1] * 0.3, dir[2] * 0.3], dir };
    }),
    NOSE(0.3, 0.3, 0.035),
  ]),
};
// どの生き物にも使う材質と大きさ：dark 目・pink ほお [色, ざらつき]／feet 足（決まった色が無い時に毛の色を暗くする量と、ざらつき）／size 盤の上での大きさの倍率
export const BODY = { dark: [0x22202a, 0.3], pink: [0xff9fb8, 0.8], feet: { dark: 0.15, rough: 0.7 }, size: 1.15 };
export const STRAND = { seg: 12, rad: 6, thin: 0.88 }; // 毛束の筒：長さと輪の分け方、先で細くなる割合
