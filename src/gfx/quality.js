// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
import * as THREE from '../../vendor/three.module.min.js';
import { creatureMaterials } from '../creatures.js';
import { AUTO_RES, MIN_PR, PIX_BUDGET, QUALITY, RES_STEP, TOUCH_AUTO } from '../data/display.js';
import { settings } from '../game/settings.js';

// 指で触る画面か（スマートフォン・タブレット）。描く力が小さいので、景色・影・ふちのなめらか処理を軽くする分かれ道に使う
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// 今の設定での画質の表。指で触る画面で「自動」のときは、景色（草・花・木）を減らし、影も粗くして始める
const qcfg = () => (settings.quality === 'auto' && TOUCH ? TOUCH_AUTO : QUALITY[settings.quality] || QUALITY.auto);
// 自動のときは、画面が広いほど細かさを下げて描く点の数を抑える（大きな画面・全画面で重くならないように）
// スマートフォン・タブレットは描く力が小さいので、点の数をさらに抑える
const budget = TOUCH ? PIX_BUDGET.touch : PIX_BUDGET.desk;
const fitPR = () => Math.sqrt(budget / Math.max(1, window.innerWidth * window.innerHeight)); // 画面の画素の合計が予算に収まる倍率
// 解像度の上限：画質の設定・端末・予算のうち、いちばん小さいもの
const maxPR = () => {
  const pr = Math.min(window.devicePixelRatio || 1, qcfg().pr);
  return settings.quality === 'auto' ? Math.max(MIN_PR, Math.min(pr, fitPR())) : pr;
};

// 影の切り替え。変わったものだけを当て直す（材質の作り直しは重い）
function createShadow(renderer, scene, sun) {
  const map = renderer.shadowMap;
  // 影の有無や種類を変えたときは、全部の材質を作り直す（使い回すために取ってある、盤に出ていない生き物の分も）
  const needsMat = () => {
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    for (const m of creatureMaterials()) m.needsUpdate = true;
  };
  return {
    enable(on) { if (map.enabled !== on) { map.enabled = on; needsMat(); } },
    // 影の縁をぼかすか
    soft(on) {
      const type = on ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
      if (map.type !== type) { map.type = type; needsMat(); }
    },
    // 影の絵の大きさを変える（古い絵は捨てて作り直す）
    size(n) {
      const sh = sun.shadow; if (sh.mapSize.x === n) return;
      sh.mapSize.set(n, n);
      if (sh.map) { sh.map.dispose(); sh.map = null; }
    },
  };
}

// 重さの測り手：1フレームの時間を足していき、区切り（AUTO_RES.every 秒）が来たら平均のミリ秒を、まだなら null を返す関数を作る
function frameMeter() {
  let frames = 0, time = 0;
  return (realDt) => {
    frames++; time += realDt;
    if (time < AUTO_RES.every) return null;
    const ms = (time / frames) * 1000;
    frames = 0; time = 0;
    return ms;
  };
}
// 自動の解像度：フレームの重さを見て上げ下げする。setRes：描く細かさを変える関数
function createAutoRes({ sun, shadow, setRes }) {
  // pr 今の倍率、cool 変えた後に待つ回数、slow 遅かった回数
  const dynRes = { pr: 0, cool: 0, slow: 0 }, average = frameMeter();
  // いちばん下げた解像度でも重い時：影を粗くし、それでもとても重ければ影を消す（画質か影を選び直すと戻る）
  function lighten(ms) {
    if (++dynRes.slow < 2) return;
    if (sun.shadow.mapSize.x > AUTO_RES.shadow) { shadow.size(AUTO_RES.shadow); dynRes.slow = 0; }
    else if (ms > AUTO_RES.noShadow && dynRes.slow >= 4) shadow.enable(false);
  }
  // 平均フレーム時間 ms から、次の解像度を決める
  function nextPR(ms) {
    if (ms > AUTO_RES.slow) {
      const pr = Math.max(MIN_PR, dynRes.pr * (ms > AUTO_RES.awful ? AUTO_RES.drop : AUTO_RES.down));
      if (pr === dynRes.pr) lighten(ms);
      return pr;
    }
    if (ms >= AUTO_RES.fine) return dynRes.pr;
    dynRes.slow = 0;
    return Math.min(maxPR(), dynRes.pr * AUTO_RES.up);
  }
  // 最大の解像度から始め直す
  function restart() { dynRes.slow = 0; dynRes.pr = maxPR(); setRes(dynRes.pr); }
  // 毎フレーム呼ぶ：重ければ解像度を下げ、余裕があれば戻す。とても重いときは大きく下げ、いちばん下げても重ければ影も粗くする
  function autoResolution(realDt) {
    if (settings.quality !== 'auto' || document.hidden || realDt > 1) return; // 1秒より長い：別のタブから戻ったときなど
    const ms = average(realDt);
    if (ms === null) return;
    // 変えた直後は落ち着くまで様子を見る
    if (dynRes.cool > 0) { dynRes.cool--; return; }
    const pr = nextPR(ms);
    if (Math.abs(pr - dynRes.pr) <= RES_STEP) return;
    dynRes.pr = pr; dynRes.cool = 1;
    setRes(pr);
  }
  return { dynRes, restart, autoResolution };
}

// 画質の設定（high・medium・low・自動）と、描画解像度・影・景色の細かさを切り替える関数を作る
export function createQuality(renderer, scene, sun) {
  const shadow = createShadow(renderer, scene, sun);
  // 描く細かさを画面の pr 倍にする
  const setRes = (pr) => { renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight); };
  const { dynRes, restart, autoResolution } = createAutoRes({ sun, shadow, setRes });
  // 設定のとおりに当て直す。影は、設定で「なし」なら消し、「あり」なら（自動で消していても）付け直す
  function applyQuality() {
    const q = qcfg();
    shadow.enable(settings.shadows !== 'off');
    restart();
    shadow.soft(q.soft);
    shadow.size(q.shadow);
  }
  return { qcfg, applyQuality, autoResolution, dynRes, maxPR };
}
