// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
import * as THREE from '../../vendor/three.module.min.js';
import { AUTO_RES, QUALITY } from '../data/display.js';
import { settings } from '../game/settings.js';

// スマートフォン・タブレット（指で触る画面）で「自動」のときは、景色（草・花・木）を減らし、影も粗くして始める
const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const TOUCH_AUTO = { ...QUALITY.auto, shadow: 1024, scenery: 'low' }; // 指で触る端末の「自動」の表
// 今の設定での画質の表
const qcfg = () => (settings.quality === 'auto' && touch ? TOUCH_AUTO : QUALITY[settings.quality] || QUALITY.auto);
// 自動のときは、画面が広いほど細かさを下げて描く点の数を抑える（大きな画面・全画面で重くならないように）
// スマートフォン・タブレットは描く力が小さいので、点の数をさらに抑える
const PIX_BUDGET = touch ? 1.1e6 : 2.4e6, MIN_PR = 0.5;
const fitPR = () => Math.sqrt(PIX_BUDGET / Math.max(1, window.innerWidth * window.innerHeight)); // 画面の画素の合計が予算に収まる倍率
// 解像度の上限：画質の設定・端末・予算のうち、いちばん小さいもの
const maxPR = () => {
  const pr = Math.min(window.devicePixelRatio || 1, qcfg().pr);
  return settings.quality === 'auto' ? Math.max(MIN_PR, Math.min(pr, fitPR())) : pr;
};

// 影の切り替え。変わったものだけを当て直す（材質の作り直しは重い）
function createShadow(renderer, scene, sun) {
  const map = renderer.shadowMap;
  const needsMat = () => scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); }); // 影の有無や種類を変えたときは、全部の材質を作り直す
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

// 画質の設定（high・medium・low・自動）と、描画解像度・影・景色の細かさを切り替える関数を作る。自動はフレームの重さを見て解像度を上げ下げする
export function createQuality(renderer, scene, sun) {
  // 自動で解像度を変えるための状態：pr 今の倍率、frames・time 数えた枚数と時間、cool 変えた後に待つ回数、slow 遅かった回数
  const dynRes = { pr: 0, frames: 0, time: 0, cool: 0, slow: 0 };
  const shadow = createShadow(renderer, scene, sun);
  // 描く細かさを画面の pr 倍にする
  const setRes = (pr) => { renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight); };
  // 設定のとおりに当て直す。影は、設定で「なし」なら消し、「あり」なら（自動で消していても）付け直す
  function applyQuality() {
    const q = qcfg();
    shadow.enable(settings.shadows !== 'off');
    // 自動の調整は、最大の解像度から始め直す
    dynRes.slow = 0;
    dynRes.pr = maxPR();
    setRes(dynRes.pr);
    shadow.soft(q.soft);
    shadow.size(q.shadow);
  }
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
  // 自動：0.5秒ごとに平均フレーム時間を見て、重ければ解像度を下げ、余裕があれば戻す
  // とても重いときは大きく下げ、いちばん下げても重ければ影も粗くする
  function autoResolution(realDt) {
    if (settings.quality !== 'auto' || document.hidden) return;
    if (realDt > 1) return; // 別のタブから戻ったときなど
    // 0.5 秒ごとに平均の描く時間を見て、倍率を決め直す
    dynRes.frames++; dynRes.time += realDt;
    if (dynRes.time < AUTO_RES.every) return;
    const ms = (dynRes.time / dynRes.frames) * 1000;
    dynRes.frames = 0; dynRes.time = 0;
    // 変えた直後は落ち着くまで様子を見る
    if (dynRes.cool > 0) { dynRes.cool--; return; }
    const pr = nextPR(ms);
    // ごくわずかな差では変えない（変えるたびに画面の作り直しになる）
    if (Math.abs(pr - dynRes.pr) > 0.02) {
      dynRes.pr = pr; dynRes.cool = 1;
      setRes(pr);
    }
  }
  return { qcfg, applyQuality, autoResolution, dynRes, maxPR };
}
