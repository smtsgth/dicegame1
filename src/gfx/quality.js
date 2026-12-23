// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
import * as THREE from '../../vendor/three.module.min.js';
import { settings } from '../game/settings.js';

// 画質の設定（high・medium・low・自動）と、描画解像度・影・景色の細かさを切り替える関数を作る。自動はフレームの重さを見て解像度を上げ下げする
export function createQuality(renderer, scene, sun) {
  const QUALITY = {
    high: { pr: 2, shadow: 2048, soft: true, scenery: 'high' },
    medium: { pr: 1.25, shadow: 2048, soft: false, scenery: 'medium' },
    low: { pr: 0.85, shadow: 1024, soft: false, scenery: 'low' },
    auto: { pr: 2, shadow: 2048, soft: false, scenery: 'medium' },
  };
  // スマートフォン・タブレット（指で触る画面）で「自動」のときは、景色（草・花・木）を減らし、影も粗くして始める
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const TOUCH_AUTO = { ...QUALITY.auto, shadow: 1024, scenery: 'low' };
  const qcfg = () => (settings.quality === 'auto' && touch ? TOUCH_AUTO : QUALITY[settings.quality] || QUALITY.auto);
  // 自動のときは、画面が広いほど細かさを下げて描く点の数を抑える（大きな画面・全画面で重くならないように）
  // スマートフォン・タブレットは描く力が小さいので、点の数をさらに抑える
  const PIX_BUDGET = touch ? 1.1e6 : 2.4e6, MIN_PR = 0.5;
  const fitPR = () => Math.sqrt(PIX_BUDGET / Math.max(1, window.innerWidth * window.innerHeight));
  const maxPR = () => {
    const pr = Math.min(window.devicePixelRatio || 1, qcfg().pr);
    return settings.quality === 'auto' ? Math.max(MIN_PR, Math.min(pr, fitPR())) : pr;
  };
  const dynRes = { pr: 0, frames: 0, time: 0, cool: 0, slow: 0 };
  const needsMat = () => scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
  // 影の絵の大きさを変える（古い絵は捨てて作り直す）
  const setShadowSize = (n) => {
    sun.shadow.mapSize.set(n, n);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  };
  const setRes = (pr) => { renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight); };
  function applyQuality() {
    const q = qcfg();
    // 影：設定で「なし」なら消す。「あり」なら（自動で消していても）付け直す
    const shadowOn = settings.shadows !== 'off';
    if (renderer.shadowMap.enabled !== shadowOn) { renderer.shadowMap.enabled = shadowOn; needsMat(); }
    dynRes.slow = 0;
    dynRes.pr = maxPR();
    setRes(dynRes.pr);
    const type = q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (renderer.shadowMap.type !== type) {
      renderer.shadowMap.type = type;
      needsMat();
    }
    if (sun.shadow.mapSize.x !== q.shadow) setShadowSize(q.shadow);
  }
  // 自動：0.5秒ごとに平均フレーム時間を見て、重ければ解像度を下げ、余裕があれば戻す
  // とても重いときは大きく下げ、いちばん下げても重ければ影も粗くする
  function autoResolution(realDt) {
    if (settings.quality !== 'auto' || document.hidden) return;
    if (realDt > 1) return; // 別のタブから戻ったときなど
    dynRes.frames++; dynRes.time += realDt;
    if (dynRes.time < 0.5) return;
    const ms = (dynRes.time / dynRes.frames) * 1000;
    dynRes.frames = 0; dynRes.time = 0;
    if (dynRes.cool > 0) { dynRes.cool--; return; }
    let pr = dynRes.pr;
    if (ms > 22) {
      pr = Math.max(MIN_PR, pr * (ms > 45 ? 0.65 : 0.85));
      if (pr === dynRes.pr && ++dynRes.slow >= 2) {
        if (sun.shadow.mapSize.x > 1024) {
          setShadowSize(1024); dynRes.slow = 0;
        } else if (ms > 30 && dynRes.slow >= 4 && renderer.shadowMap.enabled) {
          // それでもとても重いときは影を消す（画質か影を選び直すと戻る）
          renderer.shadowMap.enabled = false; needsMat();
        }
      }
    }
    else if (ms < 14) { pr = Math.min(maxPR(), pr * 1.1); dynRes.slow = 0; }
    if (Math.abs(pr - dynRes.pr) > 0.02) {
      dynRes.pr = pr; dynRes.cool = 1;
      setRes(pr);
    }
  }
  return { qcfg, applyQuality, autoResolution, dynRes, maxPR };
}
