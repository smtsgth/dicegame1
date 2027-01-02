// 生き物のアイコン（種類と色ごとに1度だけ小さく描いて画像にしておく）。生き物選びのボタンと点数の表で使う
import { buildCreature } from '../creatures.js';
import { ICON_SHOT } from '../data/display.js';
import { createPortrait } from '../gfx/portrait.js';

// アイコンの画像（種族,色 ごとに1度だけ描いて、データ URL を覚えておく）
const iconCache = new Map();
let studio = null; // 絵を撮るための小さな画面（最初に使うときに1つだけ作る）
// 種族 i・色 c の顔の小さな画像（データ URL）。専用の小さな 3D 描画で1度だけ撮る。描けなければ空の文字
export function speciesIcon(i, c = 0) {
  const key = i + ',' + c;
  if (iconCache.has(key)) return iconCache.get(key);
  let url = '';
  try {
    studio ||= createPortrait({ ...ICON_SHOT, keep: true });
    const { renderer, scene, cam } = studio;
    // 少し横を向かせて1枚撮り、画像の文字列にする
    const m = buildCreature(i, c);
    m.rotation.y = ICON_SHOT.turn;
    scene.add(m); renderer.render(scene, cam);
    url = renderer.domElement.toDataURL('image/png');
    scene.remove(m);
  // 作れない端末では絵なしで続ける
  } catch (e) { url = ''; }
  iconCache.set(key, url);
  return url;
}

// 色つきの絵（assets/icons/ の SVG）を、size ピクセル四方の画像の HTML にする
export const iconImg = (name, size) => `<img class="ico" src="assets/icons/${name}.svg" width="${size}" height="${size}" alt="" />`;
// 声部（melody・piano・chords・bass・drums）のアイコン。音の提供元の小窓と同じ絵柄
export const partIcon = (part) => iconImg(part, 20);

// ---- 文字の色に合わせて塗る絵（釦・キー・マウス） ----
// 文字の色に合わせて塗る絵（釦・キー・マウス）を画面に差し込む。絵そのものは assets/icons/ui.svg。
// 画像として出すと文字の色を受け取れないので、中身を隠して画面に置き、<svg><use href="#i-名前"/></svg> で使う
fetch('assets/icons/ui.svg').then((r) => { if (!r.ok) throw new Error(`ui.svg ${r.status}`); return r.text(); }).then((t) => {
  const box = document.createElement('div');
  box.style.display = 'none'; box.innerHTML = t; document.body.prepend(box);
}).catch((e) => console.warn('釦の絵を読み込めませんでした', e));
