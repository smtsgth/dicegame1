// 同じ形の演出を、まとめて1回で描く入れ物（fx.js が種類ごとに1つ使う）
import * as THREE from '../../vendor/three.module.min.js';
import { addInstanceAlpha } from './shaders.js';

// 属性の先頭 len 個だけを GPU へ送る
export function sendRange(attr, len) {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, len);
  attr.needsUpdate = true;
}
// 同じ形・同じ材質の演出をまとめて1回で描く入れ物（インスタンスメッシュ）。毎フレーム begin → put → end
// 色と不透明度はインスタンスごとに持つ（不透明度はシェーダーに足す）
export class Pool {
  // geo 形・mat 材質・cap 入る数・renderOrder 重ねる順番
  constructor(scene, geo, mat, cap, { renderOrder = 0 } = {}) {
    this.cap = cap;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    // インスタンスごとの不透明度：形は入れ物ごとに写しを使う（属性を足すので）
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    this.mesh.geometry = geo.clone();
    this.mesh.geometry.setAttribute('iAlpha', this.alpha);
    mat.onBeforeCompile = addInstanceAlpha;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.count = 0;
    // 空のときは描かない。ただし土ぼこり（光を受ける半透明）は、隠すとほかの物の描かれ方が数画素だけ変わるので、前と同じく出したままにする
    this.hideEmpty = mat.blending === THREE.AdditiveBlending;
    this.mesh.visible = !this.hideEmpty;
    this.n = 0;
    this.last = 0; // 前のフレームに使った数（空が続くときは何も送らない）
    scene.add(this.mesh);
  }
  begin() { this.n = 0; } // 1コマの描き始め：数を0に
  // 1個ぶんの場所・色・濃さを書き足す（上限を超えたら捨てる）
  put(m, c, a = 1) {
    if (this.n >= this.cap) return;
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n, c);
    this.alpha.array[this.n] = a;
    this.n++;
  }
  // 1コマの描き終わり：書いた数だけを描き、変わった範囲だけを GPU へ送る
  end() {
    const n = this.n;
    this.mesh.count = n;
    this.mesh.visible = n > 0 || !this.hideEmpty;
    // 使っている所だけ GPU へ送る（入れ物全体を毎フレーム送らない）
    if (n > 0) {
      sendRange(this.mesh.instanceMatrix, n * 16);
      sendRange(this.mesh.instanceColor, n * 3);
      sendRange(this.alpha, n);
    }
    this.last = n;
  }
}
