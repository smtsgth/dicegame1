// 画質（自動のときはフレームの重さを見て解像度を上げ下げする）
import * as THREE from '../../vendor/three.module.min.js';
import { settings } from '../game/settings.js';

export function createQuality(renderer, scene, sun) {
  const QUALITY = {
    high: { pr: 2, shadow: 2048, soft: true, scenery: 'high' },
    medium: { pr: 1.25, shadow: 2048, soft: false, scenery: 'medium' },
    low: { pr: 0.85, shadow: 1024, soft: false, scenery: 'low' },
    auto: { pr: 2, shadow: 2048, soft: false, scenery: 'medium' },
  };
  const qcfg = () => QUALITY[settings.quality] || QUALITY.auto;
  const maxPR = () => Math.min(window.devicePixelRatio || 1, qcfg().pr);
  const dynRes = { pr: 0, frames: 0, time: 0, cool: 0 };
  function applyQuality() {
    const q = qcfg();
    dynRes.pr = maxPR();
    renderer.setPixelRatio(dynRes.pr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    const type = q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (renderer.shadowMap.type !== type) {
      renderer.shadowMap.type = type;
      scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    }
    if (sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }
  // 自動：1秒ごとに平均フレーム時間を見て、重ければ解像度を下げ、余裕があれば戻す
  function autoResolution(realDt) {
    if (settings.quality !== 'auto' || document.hidden) return;
    dynRes.frames++; dynRes.time += realDt;
    if (dynRes.time < 1) return;
    const ms = (dynRes.time / dynRes.frames) * 1000;
    dynRes.frames = 0; dynRes.time = 0;
    if (dynRes.cool > 0) { dynRes.cool--; return; }
    let pr = dynRes.pr;
    if (ms > 22) pr = Math.max(0.6, pr * 0.85);
    else if (ms < 14) pr = Math.min(maxPR(), pr * 1.1);
    if (Math.abs(pr - dynRes.pr) > 0.02) {
      dynRes.pr = pr; dynRes.cool = 1;
      renderer.setPixelRatio(pr);
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
  }
  return { qcfg, applyQuality, autoResolution, dynRes };
}
