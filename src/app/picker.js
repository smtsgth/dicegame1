// タイトル画面の「あなたの生き物」：全種類がサイコロに乗って並ぶ盤面から選ぶ。名前・能力値・色の釦もここで出す
import { BREATH, CHEER } from '../data/motion.js';
import { PICK_LOOK, SPIN } from '../data/title-stage.js';
import { SPECIES } from '../creatures.js';
import { $, audio } from './core.js';
import { calm, createDiceStage, stageCreature } from './dice-stage.js';
import { abilityHtml, btnHtml, swatchHtml } from './html.js';
import { change, opt } from './options.js';
import { effect } from './signal.js';

// 種類ごとの釦（名前の札）は、始めに1度だけ作る（選び直しても、キーで選んでいる場所が外れないように）
$('species').insertAdjacentHTML('beforeend', SPECIES.map((s, i) => btnHtml(`<b>${s.name}</b>`, { cls: 'stagebtn', data: { i } })).join(''));
const buttons = [...$('species').querySelectorAll('.stagebtn')];
export const pick = createDiceStage({ buttons, look: PICK_LOOK });

// サイコロに乗っている生き物：m モデル、color 色の番号、cheer 喜びの跳ねの残り秒数
const pets = SPECIES.map(() => ({ m: null, color: -1, cheer: 0 }));
let clock = 0; // 呼吸に使う秒数
// i 番目の生き物を、色 color のものにする（同じ色なら何もしない）
function setPet(i, color) {
  const p = pets[i];
  if (p.color === color) return;
  p.m?.removeFromParent();
  p.m = stageCreature(i, color, PICK_LOOK.size); p.color = color;
  pick.group.add(p.m);
}
// i 番目の生き物を喜ばせる（小さく跳ねる）
const cheer = (i) => { if (!calm()) pets[i].cheer = CHEER.secs; };
// 種類を選ぶ。種類を変えたら、色は1つ目に戻す
export function pickSpecies(i) {
  cheer(i);
  if (i !== opt('species')) change({ species: i, color: 0 });
}

// 選んでいるものは選んだ色で、ほかは1番目の色で並べる
effect(() => {
  const species = opt('species'), color = opt('color');
  pets.forEach((p, i) => setPet(i, i === species ? color : 0));
  pick.choose(species);
  buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === species)));
});
// 名前・能力値・色の釦
effect(() => {
  const color = opt('color'), sp = SPECIES[opt('species')];
  $('colors').innerHTML = sp.colors.map((c, i) => swatchHtml(c, sp.colorNames[i], i === color, { i })).join('');
  $('pickname').textContent = `${sp.name}（${sp.colorNames[color]}）`;
  $('pickstats').innerHTML = abilityHtml(sp.ab);
});
// 自分のキャラクター選びは、「あなた」がいる時だけ出す（観戦では、サイコロの上の生き物・札・名前の欄を全部隠す。視点は title-stage.js が合わせ直す）
effect(() => { const off = opt('control') !== 'human'; for (const id of ['species', 'picker']) $(id).hidden = off; pick.group.visible = !off; });
buttons.forEach((b, i) => {
  b.addEventListener('click', () => { pickSpecies(i); audio.init(); audio.sfx('ui'); });
  b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') cheer(i); }); // マウスを乗せたら、跳ねて応える
});
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  change({ color: Number(b.dataset.i) }); audio.sfx('ui');
});

// 毎コマ：全員が息をし、選ばれた1匹はゆっくり回って姿を見せる
export function pickTick(dt) {
  clock += dt;
  const still = calm();
  pets.forEach((p, i) => {
    const on = i === pick.chosen, { m } = p, d = pick.dice[i];
    p.cheer = Math.max(0, p.cheer - dt);
    // 2回、だんだん低く跳ねる
    const ph = 1 - p.cheer / CHEER.secs, up = Math.abs(Math.sin(ph * Math.PI * 2)) * CHEER.height * (1 - ph * 0.6);
    m.position.set(d.x, pick.topOf(i) + up, d.z);
    m.rotation.y = on && !still ? m.rotation.y + dt * SPIN : 0;
    m.userData.body.scale.y = still ? 1 : 1 + Math.sin(clock * BREATH.rate + i) * BREATH.depth; // 呼吸は1匹ずつずらす
  });
  pick.tick(dt);
}
