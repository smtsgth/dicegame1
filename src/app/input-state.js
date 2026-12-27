// 入力の状態：押している方向・修飾キー・1回だけ有効な釦（キーボード・マウス・画面の釦で共通）
import { $, camQuadrant } from './core.js';

export const held = new Map(); // 押している方向 → 押し始めた時刻
// 一緒に押すキーと、画面の釦で切り替えたやり方
export const mods = {
  grabHeld: false, grabUsed: false, // K を押している／押している間に方向を使った
  shiftHeld: false, spaceHeld: false, flipHeld: false, // Shift・Space・X を押している
  shiftToggle: false, jumpToggle: false, flipToggle: false, // 画面の釦のオン・オフ
};
// 画面の方向（上・右・下・左）を、カメラの向きに合わせたゲームの方向（奥・右・手前・左）に直す
export const screenToWorldDir = (i) => (i - camQuadrant() + 8) % 4;
// 1回だけ有効な釦（ジャンプ・サイコロごと）を、動けたら元に戻す（スマホの釦用）
export function clearOneShot() {
  if (mods.jumpToggle) { mods.jumpToggle = false; $('jumpbtn').classList.remove('on'); }
  if (mods.flipToggle) { mods.flipToggle = false; $('flipbtn').classList.remove('on'); }
}
