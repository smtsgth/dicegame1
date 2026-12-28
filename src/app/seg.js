// 選ぶ項目をボタンの並びで見せる。元の <select> は隠して値の置き場に使う（読み書き・change の処理はそのまま）
//   <select data-seg> …… すぐ後ろにボタンの並びを作る
//   <div data-for="id"> …… 別の場所（一時停止の窓など）に、その <select> を操るボタンの並びを作る
// ボタンの文字は option の data-s（短い名前）か、無ければ option の文字。プログラムから value を変えてもボタンが追従する
// hidden の option（CPUの強さの「カスタム」など）は、選ばれているときだけ押せない印として出す
const VALUE = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const groups = new Map(); // select → その select を操るボタンの並び

// <select> の今の値に合わせて、ボタンの選択状態を直す
function refresh(sel) {
  // VALUE は元の value の読み書き（下で上書きするので控えておいたもの）
  const v = VALUE.get.call(sel);
  for (const box of groups.get(sel) || []) {
    [...box.children].forEach((b, i) => {
      const on = b.dataset.v === v, o = sel.options[i];
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      b.hidden = !!(o && o.hidden && !on); b.disabled = !!(o && o.hidden);
    });
  }
}

// 初めて結び付ける select に、値を書き換えられたときにも釦の見た目がそろうよう、value を差し替える
function watchValue(sel) {
  groups.set(sel, []);
  Object.defineProperty(sel, 'value', {
    configurable: true,
    get() { return VALUE.get.call(this); },
    set(v) { VALUE.set.call(this, v); refresh(this); },
  });
  sel.addEventListener('change', () => refresh(sel));
}
// 釦が押された時：select の値を変えて change を起こす。ほかの処理は select だけを見ていればよい
function choose(sel, value) {
  if (VALUE.get.call(sel) === value) return;
  VALUE.set.call(sel, value);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  refresh(sel);
}
// 選択肢 o の釦。長い文は title に、短い名前（data-s）があればそちらを表示
function makeButton(sel, o) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.v = o.value; b.textContent = o.dataset.s || o.textContent; b.title = o.textContent;
  b.addEventListener('click', (e) => {
    e.preventDefault();
    b.blur(); // 釦に残ったフォーカスで、ゲームのキーが効かなくなるのを防ぐ
    choose(sel, o.value);
  });
  return b;
}
// <select> に対応するボタンの並び box を作る
function bind(sel, box) {
  if (!sel) return;
  if (!groups.has(sel)) watchValue(sel);
  box.classList.add('seg');
  box.setAttribute('role', 'group');
  box.append(...[...sel.options].map((o) => makeButton(sel, o)));
  groups.get(sel).push(box);
  refresh(sel);
}

// <select> のすぐ後ろにボタンの並びを作る（option をあとから入れる select は、入れたあとにこれを呼ぶ）
export function segify(sel) {
  const box = document.createElement('div');
  sel.after(box);
  sel.classList.add('segsrc');
  bind(sel, box);
}
for (const sel of document.querySelectorAll('select[data-seg]')) segify(sel);
for (const box of document.querySelectorAll('div[data-for]')) bind(document.getElementById(box.dataset.for), box);
