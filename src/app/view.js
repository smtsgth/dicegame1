// 画面・音・操作への出口（ポート）。盤面を進める部分（update / actions / match / setup）は、画面や音を直接触らず、ここを通す。
// 何も差し込まなければ全部「何もしない」ので、DOM のない場所（Web Worker・Node）でもそのまま動く。
// 画面のあるアプリでは src/app/wire.js が本物（光の演出・音・HUD・入力・チュートリアル・お題）を差し込む。
import { G } from './state.js';
import * as THREE from '../../vendor/three.module.min.js';

const quiet = () => new Proxy({}, { get: () => () => {} }); // どんなメソッドを呼んでも何もしない

// 出口の一覧。引数は、差し込む本物の側（wire.js）の関数と同じ
export const view = {
  fx: quiet(),                       // 光・かけら・紙吹雪などの演出
  audio: quiet(),                    // 効果音
  cam: { target: new THREE.Vector3(), yaw: 0 }, // 音の大きさ・演出の出し分けに使うカメラの位置
  popup() {}, bigText() {}, flash() {},         // 得点の表示・大きな文字・画面のフラッシュ
  tutEvent() {}, tutRecord() {}, tutUpdate() {}, // チュートリアル
  pzAct() { return false; }, pzUpdate() {}, diceBusy() { return false; }, pzVanish() {}, // お題解き
  humanControl() {},                 // 操作中の生き物への入力（キー・マウス）
  endGame() { G.state = 'over'; },   // ゲームの終わり（結果の窓など）
  // 生き物の見た目（モデルと名札）を作って盤面に置く／外す。何もなければ空の入れ物
  makeCreature() { return { mesh: new THREE.Object3D(), label: new THREE.Object3D() }; },
  removeCreature() {}, // 生き物の見た目を盤から外す
};
