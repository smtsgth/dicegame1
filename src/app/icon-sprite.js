// 文字の色に合わせて塗る絵（釦・キー・マウス）を画面に差し込む。絵そのものは assets/icons/ui.svg。
// 画像として出すと文字の色を受け取れないので、中身を隠して画面に置き、<svg><use href="#i-名前"/></svg> で使う
fetch('assets/icons/ui.svg').then((r) => { if (!r.ok) throw new Error(`ui.svg ${r.status}`); return r.text(); }).then((t) => {
  const box = document.createElement('div');
  box.style.display = 'none'; box.innerHTML = t; document.body.prepend(box);
}).catch((e) => console.warn('釦の絵を読み込めませんでした', e));
