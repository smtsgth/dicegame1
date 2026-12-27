// 設定（settings）を、画面からシグナルとして使う窓口。設定画面の部品は、ここを通して読み書きする
//   opt('size')        …… 読む。effect の中で読むと、その項目が変わった時に自動でもう一度動く
//   change({ size: 12 }) …… 変える。読んでいる表示が追従し、端末への保存もここで行う
// settings そのものはふつうのオブジェクトのままにする（ゲームの進行や CPU が毎フレーム何度も読むので、遅くしない）
import { settings } from '../game/settings.js';
import { saveSettings } from './core.js';
import { batch, signal } from './signal.js';

const signals = new Map(); // 設定の項目 → シグナル（初めて読まれた時に作る）
// 設定 key の値を読む。effect の中で読むと、change で変わった時にその effect がもう一度動く
export function opt(key) {
  if (!signals.has(key)) signals.set(key, signal(settings[key]));
  signals.get(key).get(); // 読んだことを覚えさせる。値は settings のものを返す
  return settings[key];
}
// 項目をまとめて変えて保存する。配列やオブジェクト（aiSlots など）は、中身だけ変えた後に同じものを渡してもよい
export function change(values) {
  Object.assign(settings, values);
  saveSettings();
  refreshOptions(Object.keys(values));
}
// settings が直接書き換えられた後（チュートリアル・お題・リプレイの設定への入れ替えなど）に、表示を今の値に合わせる。保存はしない
export function refreshOptions(keys = [...signals.keys()]) {
  batch(() => { for (const k of keys) signals.get(k)?.set(settings[k]); });
}
