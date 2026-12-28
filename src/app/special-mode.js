// チュートリアルとお題に共通の、専用の設定への入れ替えと画面の切り替え
import { SPECIES } from '../creatures.js';
import { settings } from '../game/settings.js';
import { dice, liftDie } from '../game/board.js';
import { G } from './state.js';
import { $, cam, saveSettings } from './core.js';
import { held } from './input-state.js';
import { tutKey } from './key-caps.js';

// 窓（タイトル・結果・一時停止）をしまい、遊ぶ画面の表示を出す
export function showPlay() {
  for (const id of ['title', 'over', 'pause']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
}
// 遊ぶ前の設定を預かって専用の設定 data にし、窓 panel を出す。G[name]（tut か pz）に state と預かった設定を置く
export function enterSpecial(name, data, panel, state = {}) {
  saveSettings();
  const saved = {};
  for (const k of Object.keys(data)) saved[k] = settings[k];
  Object.assign(settings, data);
  G[name] = { saved, ...state };
  showPlay();
  document.body.classList.add('tutorial');
  $(panel).classList.remove('hidden');
}
// 終える：チュートリアルかお題の途中なら、預かった設定を戻して窓を閉じる
export function leaveSpecial() {
  for (const [name, panel] of [['tut', 'tutpanel'], ['pz', 'pzpanel']]) if (G[name]) {
    Object.assign(settings, G[name].saved);
    G[name] = null;
    document.body.classList.remove('tutorial');
    $(panel).classList.add('hidden');
    tutKey('');
    saveSettings();
  }
}
// 視点を、盤面全体が正面から見える始めの向きに戻す
export function resetCam() {
  cam.yaw = cam.yawTarget = 0; cam.dist = 0; cam.eff = 0; cam.pitchAdj = 0; cam.target.set(0, 0, 0);
}
// 盤面のサイコロを片付ける（盤面・景色は作り直さない）
export function clearDice(which = () => true) {
  for (const d of [...dice]) if (which(d)) { liftDie(d); dice.delete(d); }
}
// 時計・湧き上がり・押しているキーを始めの状態に戻す（follow：視点が追う生き物の番号）
export function resetClock(follow) {
  G.followIdx = follow; G.elapsed = 0; G.spawnTimer = 0; G.level = 1; G.fill = 0; G.shake = 0;
  held.clear();
}
// Space で押したボタンがまた押されないように、ボタンから離れる
export const blurActive = () => document.activeElement?.blur?.();
// 盤に出す役：お手本（自分とは別の種類にして見分けやすくする）と、自分
export const demoCast = () => ({ name: 'お手本', isAI: true, species: (settings.species + 1) % SPECIES.length, color: 0 });
export const myCast = () => ({ name: 'あなた', isAI: false, species: settings.species, color: settings.color });
