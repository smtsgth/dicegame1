// 演出効果：光の粒、紙吹雪、衝撃波リング、土ぼこり
import * as THREE from '../vendor/three.module.min.js';
import { beamTexture, glowTexture, starTexture } from './gfx/fx-textures.js';

const MAX_SPARKS = 3000; // 光の粒の上限
const MAX_BITS = 700; // 紙吹雪の上限

// 同じ形・同じ材質の演出をまとめて1回で描く入れ物（インスタンスメッシュ）。毎フレーム begin → put → end
// 色と不透明度はインスタンスごとに持つ（不透明度はシェーダーに足す）
class Pool {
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
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float iAlpha;\nvarying float vIAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIAlpha = iAlpha;');
      // 材質の opacity と同じく、色を出す前の不透明度に掛ける
      sh.fragmentShader = 'varying float vIAlpha;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vIAlpha;');
    };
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

// 属性の先頭 len 個だけを GPU へ送る
function sendRange(attr, len) {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, len);
  attr.needsUpdate = true;
}
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); // 地面に寝かせる

// 光の粒のシェーダー：近いほど大きい点に、丸い光と十字のきらめきを描く
// 光の粒：奥にあるほど小さくする
const SPARK_VERT = `
  attribute vec3 pcolor; attribute float psize; attribute float palpha;
  varying vec3 vC; varying float vA; uniform float uScale;
  void main(){
    vC = pcolor; vA = palpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = psize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
// 光の粒の色：ぼんやりした丸（a）＋十字の光（star）＋白い芯（core）
const SPARK_FRAG = `
  varying vec3 vC; varying float vA;
  void main(){
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    float a = smoothstep(0.5, 0.0, d);
    float star = max(0.0, 1.0 - abs(p.x * p.y) * 60.0) * smoothstep(0.5, 0.1, d);
    float core = smoothstep(0.18, 0.0, d);
    gl_FragColor = vec4(vC * (a * 0.8 + star * 0.6) + core * 0.7, (a + star * 0.5) * vA);
  }`;
// 足し算で重ねる光は、裏と表を描く順で結果が変わらないので、両面を1回で描く（three.js は半透明の両面を2回に分けて描く）
const additive = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });

// 演出の本体。種類ごとの呼び出し：
//   spark／burst 光の粒（加算合成）  firework・_boom 花火  homing 得点の光が生き物へ飛ぶ  shards 消える時のかけら
//   confetti 紙吹雪  ring 衝撃波の輪  glow・star・spread・beam 光の円・十字のきらめき・広がる光・光の柱  dust 土ぼこり  rise 上へ昇る粒
//  毎フレーム update(dt) で全部を進めて、インスタンス描画（Pool）にまとめて書き込む
export class FX {
  constructor(scene, pixelRatio) {
    this.scene = scene;
    this._initSparks(pixelRatio);
    this._initBits();
    this._initPools();
    // 計算用の置き場（使い回す）
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._born = []; this._bornY = []; // 尾を引く粒とその高さを一時的に覚える
    this._qz = new THREE.Quaternion(); this._z = new THREE.Vector3(0, 0, 1);
  }
  // 光の粒（加算合成のポイント）
  _initSparks(pixelRatio) {
    this.sparks = [];
    const g = new THREE.BufferGeometry();
    const attr = (name, size) => { const a = new Float32Array(MAX_SPARKS * size); g.setAttribute(name, new THREE.BufferAttribute(a, size).setUsage(THREE.DynamicDrawUsage)); return a; };
    this.sPos = attr('position', 3); this.sCol = attr('pcolor', 3); this.sSize = attr('psize', 1); this.sAlpha = attr('palpha', 1);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 300 * pixelRatio } }, vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.scene.add(this.points);
  }
  // 紙吹雪・かけら（小さな立方体）
  _initBits() {
    this.bits = [];
    const mesh = (this.bitMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.02), new THREE.MeshStandardMaterial({ roughness: 0.4, side: THREE.DoubleSide }), MAX_BITS));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color());
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    this.scene.add(mesh);
  }
  // 衝撃波の輪・地面の光・きらめき・光の柱・土ぼこり
  // 数の多い効果は種類ごとに「まとめて描く入れ物」へ入れて、描く回数を減らす
  _initPools() {
    this.rings = []; this.dusts = []; this.glows = [];
    this.dustCol = new THREE.Color(0xf2ead8);
    const plane = new THREE.PlaneGeometry(1, 1), glow = glowTexture(), beam = beamTexture(), star = starTexture();
    this.pools = {
      ring: new Pool(this.scene, new THREE.RingGeometry(0.85, 1, 64), additive(null), 256),
      ground: new Pool(this.scene, plane, additive(glow), 256, { renderOrder: 2 }),
      star: new Pool(this.scene, plane, additive(star), 512, { renderOrder: 2 }),
      beam: new Pool(this.scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1, true).translate(0, 0.5, 0), additive(beam), 256),
      dust: new Pool(this.scene, new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, roughness: 1 }), 512),
    };
    this.poolList = Object.values(this.pools);
  }

  // 光の粒を1つ足す（位置・速度・色・大きさ・寿命・重力）。上限を超えた分は次の update で古い方から捨てる
  spark(x, y, z, vx, vy, vz, color, size = 0.35, life = 1, grav = -1.5, extra = null) {
    // 上限を超えた分（古い粒）は次の update の始めにまとめて捨てる（1つずつ前へ詰めると、上限近くで重くなる）
    // 描かずに進めるとき（テストなど）も増えすぎないよう、上限の2倍になったら古い方を半分まとめて捨てる
    if (this.sparks.length >= MAX_SPARKS * 2 && !this._busy) this.sparks.splice(0, MAX_SPARKS);
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const s = { x, y, z, vx, vy, vz, r: c.r, g: c.g, b: c.b, size, life, max: life, grav };
    if (extra) Object.assign(s, extra);
    this.sparks.push(s);
    return s;
  }

  // 平たい加算合成の板（地面の光・十字のきらめき）
  // 地面に寝かせた光の板（glow・star・spread の共通部分）を足す
  _quad(pos, color, size, life, kind) {
    this.glows.push({ p: pos.clone(), c: new THREE.Color(color), life, max: life, size, kind, spin: (Math.random() - 0.5) * 3 });
  }
  glow(pos, color, size = 3, life = 0.9) { this._quad(pos, color, size, life, 'ground'); } // 地面に広がる光
  star(pos, color, size = 1.4, life = 0.5) { this._quad(pos, color, size, life, 'star'); } // カメラを向く星形の光
  // 中心から広がる光の円（中心が明るく外へ薄くなるグラデーション）。湧き上がるサイコロの足元に
  spread(pos, color, size = 1.3, life = 0.3) { this._quad(pos, color, size, life, 'spread'); }

  // 足元から立ちのぼる光の柱
  // 光の柱（下から上へ伸びて消える）
  beam(pos, color, height = 4, life = 1, radius = 0.55) {
    this.glows.push({ p: pos.clone(), c: new THREE.Color(color), life, max: life, kind: 'beam', height, radius });
  }

  // 打ち上げ花火：尾を引いて上がり、頂点ではじける
  // 花火を打ち上げる：上がって、頂点で _boom（広がる粒）
  firework(pos, color, height = 5) {
    const c = new THREE.Color(color);
    this.spark(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 1.2, height * 1.5, (Math.random() - 0.5) * 1.2, 0xfff2c0, 0.4,
      0.55 + Math.random() * 0.15, -height * 1.2, { trail: c, boom: c });
  }
  // 花火の爆発：球状に広がる粒と、あとから降る光
  _boom(s) {
    const c = s.boom, n = 70, p = new THREE.Vector3(s.x, s.y, s.z);
    for (let i = 0; i < n; i++) {
      // 球面上に均等に散らす
      const yy = 1 - (i / (n - 1)) * 2, rr = Math.sqrt(1 - yy * yy), th = i * 2.39996;
      const sp = 3.2 + Math.random() * 0.6;
      this.spark(s.x, s.y, s.z, Math.cos(th) * rr * sp, yy * sp, Math.sin(th) * rr * sp,
        i % 5 === 0 ? 0xffffff : c, 0.3, 1.1 + Math.random() * 0.5, -1.2, i % 3 === 0 ? { trail: c, tiny: true } : null);
    }
    this.star(p, c, 3.2, 0.45);
  }

  // スコアの光が持ち主へ飛んでいく
  // 光の粒が、動く target（生き物）へ向かって飛ぶ（得点の光が消した生き物へ入る）
  homing(pos, color, target, n = 8) {
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2;
      this.spark(pos.x, pos.y + 0.3, pos.z, Math.cos(th) * 3, 3 + Math.random() * 2, Math.sin(th) * 3, color, 0.42, 3, 0,
        { home: target, delay: 0.25 + Math.random() * 0.25, trail: new THREE.Color(color), tiny: true });
    }
  }

  // サイコロが消える時のかけら（目の色と白）
  shards(pos, color, n = 10) {
    const hex = new THREE.Color(color).getHex();
    this.confetti(pos, n, 0.7, [0xffffff, 0xfff6e0, hex]);
  }

  // 四方へ飛び散る光の粒
  burst(pos, color, n = 20, speed = 3, size = 0.35) {
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.5;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.spark(pos.x, pos.y, pos.z, Math.cos(th) * Math.cos(ph) * sp, Math.sin(ph) * sp + 1, Math.sin(th) * Math.cos(ph) * sp,
        color, size * (0.6 + Math.random() * 0.8), 0.6 + Math.random() * 0.7, -4);
    }
  }

  // 沈むサイコロから立ちのぼる光
  // ゆっくり昇る光の粒
  rise(pos, color) {
    this.spark(pos.x + (Math.random() - 0.5) * 0.9, pos.y, pos.z + (Math.random() - 0.5) * 0.9,
      (Math.random() - 0.5) * 0.2, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 0.2, color, 0.22 + Math.random() * 0.2, 1.0, 0.5);
  }

  // 紙吹雪（ひらひら落ちる色つきの小片）
  confetti(pos, n = 60, spread = 1, colors = [0xff5e7a, 0xffd34d, 0x5ed67a, 0x4fb3ff, 0xb07cff, 0xff9a3d]) {
    for (let i = 0; i < n; i++) {
      // 上限なら古いものから捨てる
      if (this.bits.length >= MAX_BITS) this.bits.shift();
      const th = Math.random() * Math.PI * 2;
      const sp = (1.5 + Math.random() * 3) * spread;
      this.bits.push({
        // 真上へ高く、横へは小さく飛ばす
        p: new THREE.Vector3(pos.x, pos.y, pos.z),
        v: new THREE.Vector3(Math.cos(th) * sp * 0.6, 4 + Math.random() * 4 * spread, Math.sin(th) * sp * 0.6),
        // 回る軸・今の角度・回る速さ
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        ang: Math.random() * 6, spin: 6 + Math.random() * 10,
        color: new THREE.Color(colors[Math.floor(Math.random() * colors.length)]),
        life: 2.5 + Math.random(), scale: 0.8 + Math.random() * 0.8,
      });
    }
  }

  // 地面に広がる衝撃波の輪
  ring(pos, color, maxR = 3, life = 0.7, alpha = 0.9) {
    this.rings.push({ p: new THREE.Vector3(pos.x, pos.y, pos.z), c: new THREE.Color(color), life, max: life, maxR, a: alpha });
  }

  // 土ぼこり（着地・滑りの時）
  dust(pos, n = 6) {
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const p = new THREE.Vector3(pos.x + Math.cos(th) * 0.25, pos.y + 0.05, pos.z + Math.sin(th) * 0.25);
      this.dusts.push({ p, v: new THREE.Vector3(Math.cos(th) * 1.2, 0.4 + Math.random() * 0.4, Math.sin(th) * 1.2), life: 0.45, max: 0.45 });
    }
  }

  // 画面に描かない学習中は、演出の呼び出しを何もしない関数に差し替える（光の粒などを作らない）
  setMuted(on) {
    for (const k of ['spark', 'glow', 'star', 'spread', 'beam', 'firework', 'homing', 'shards', 'burst', 'rise', 'confetti', 'ring', 'dust']) {
      if (on) this[k] = () => {}; else delete this[k];
    }
  }
  // 演出を全部消す（試合の始まりなど）
  clear() {
    this.sparks = []; this.bits = [];
    this.rings = []; this.dusts = []; this.glows = [];
    for (const pl of Object.values(this.pools)) { pl.begin(); pl.end(); }
  }

  // 全部の演出を dt 秒進める：光の粒 → 紙吹雪・かけら → 輪・光の板・土ぼこり
  update(dt) {
    this._updateSparks(dt);
    this._updateBits(dt);
    this._updatePools(dt);
  }

  // 持ち主（s.home）へ飛んでいく粒：少し漂ってから加速し、着いたら光って消える。e3・e4：速さの減り方
  _steer(s, dt, e3, e4) {
    if (s.delay > 0) { s.delay -= dt; s.vx *= e3; s.vy *= e3; s.vz *= e3; return; }
    const t = s.home.position, dx = t.x - s.x, dy = t.y + 0.6 - s.y, dz = t.z - s.z, d = Math.hypot(dx, dy, dz);
    if (d < 0.35) { s.life = 0; this.star(new THREE.Vector3(t.x, t.y + 0.6, t.z), new THREE.Color(s.r, s.g, s.b), 1.1, 0.3); }
    const acc = 40;
    s.vx += (dx / d) * acc * dt; s.vy += (dy / d) * acc * dt; s.vz += (dz / d) * acc * dt;
    s.vx *= e4; s.vy *= e4; s.vz *= e4;
  }
  // 粒 s を、描く配列の n 番目に書き込む
  _drawSpark(n, s) {
    const k = n * 3;
    this.sPos[k] = s.x; this.sPos[k + 1] = s.y; this.sPos[k + 2] = s.z;
    this.sCol[k] = s.r; this.sCol[k + 1] = s.g; this.sCol[k + 2] = s.b;
    const f = s.life / s.max;
    this.sSize[n] = s.size * (0.5 + 0.5 * f);
    this.sAlpha[n] = Math.min(1, f * 1.8) * (0.75 + 0.25 * Math.sin(s.life * 40));
  }
  // 尾を引く粒は、今いる所に小さな粒を残す（この回で動いた後の位置）
  _leaveTrails(nb) {
    const born = this._born;
    for (let i = 0; i < nb; i++) {
      const s = born[i];
      this.spark(s.x, this._bornY[i], s.z, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, s.trail, s.tiny ? 0.12 : 0.2, 0.35 + Math.random() * 0.2, -0.5);
      born[i] = null;
    }
  }
  // 光の粒
  _updateSparks(dt) {
    let n = 0;
    // 残る粒は同じ配列の前へ詰め直す（毎回新しい配列を作らない）。途中で増えた粒（花火の破裂）もこの回で動かす
    const sparks = this.sparks, born = this._born;
    if (sparks.length > MAX_SPARKS) sparks.splice(0, sparks.length - MAX_SPARKS);
    let w = 0, nb = 0;
    // どの粒にも同じ dt なので、減り方の係数は1回だけ計算する
    const e3 = Math.exp(-3 * dt), e4 = Math.exp(-4 * dt), eDrag = Math.exp(-1.6 * dt);
    this._busy = true; // 下のループの間は配列の前を捨てない（詰め直しがずれるので）
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      s.life -= dt;
      if (s.home) this._steer(s, dt, e3, e4);
      if (s.life <= 0) { if (s.boom) this._boom(s); continue; }
      s.vy += s.grav * dt;
      const drag = s.home ? 1 : eDrag;
      s.vx *= drag; s.vz *= drag;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.trail && Math.random() < (s.tiny ? 0.35 : 0.9)) { born[nb] = s; this._bornY[nb++] = s.y; }
      if (s.y < 0.02) { s.y = 0.02; s.vy *= -0.4; }
      sparks[w++] = s;
      if (n >= MAX_SPARKS) continue; // 途中で増えて上限を超えた分は、この回は描かない（次の回の始めに古い方から捨てる）
      this._drawSpark(n++, s);
    }
    sparks.length = w;
    this._busy = false;
    this._leaveTrails(nb);
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    this.points.visible = n > 0;
    if (n > 0) {
      sendRange(g.attributes.position, n * 3); sendRange(g.attributes.pcolor, n * 3);
      sendRange(g.attributes.psize, n); sendRange(g.attributes.palpha, n);
    }
  }

  // 紙吹雪
  _updateBits(dt) {
    let bi = 0;
    const bits = this.bits, eBit = Math.exp(-1.8 * dt);
    let wb = 0;
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      b.v.y -= 6 * dt;
      b.v.multiplyScalar(eBit);
      if (b.v.y < -1.6) b.v.y = -1.6; // ひらひら落ちる
      b.p.addScaledVector(b.v, dt);
      b.p.x += Math.sin(b.life * 5 + b.ang) * dt * 0.6;
      if (b.p.y < 0.02) { b.p.y = 0.02; b.v.set(0, 0, 0); }
      b.ang += b.spin * dt;
      this._q.setFromAxisAngle(b.axis, b.ang);
      const sc = b.scale * Math.min(1, b.life * 2);
      this._s.set(sc, sc, sc);
      this._m.compose(b.p, this._q, this._s);
      this.bitMesh.setMatrixAt(bi, this._m);
      this.bitMesh.setColorAt(bi, b.color);
      bi++;
      bits[wb++] = b;
    }
    bits.length = wb;
    this.bitMesh.count = bi;
    this.bitMesh.visible = bi > 0;
    if (bi > 0) {
      sendRange(this.bitMesh.instanceMatrix, bi * 16);
      if (this.bitMesh.instanceColor) sendRange(this.bitMesh.instanceColor, bi * 3);
    }
  }

  // リング・地面の光・光の柱・十字光・土ぼこり：まとめて描く入れ物へ
  _updatePools(dt) {
    for (const pl of this.poolList) pl.begin();
    this.rings = this._age(this.rings, dt, (r, f) => this._drawRing(r, f));
    this.glows = this._age(this.glows, dt, (g, f) => this._drawGlow(g, f));
    this._updateDusts(dt);
    for (const pl of this.poolList) pl.end();
  }
  // 一覧 list を dt 秒進め、残っているものごとに draw(もの, 進み具合 0〜1) を呼ぶ。消えたものを除いた一覧を返す
  _age(list, dt, draw) {
    return list.filter((o) => {
      o.life -= dt;
      if (o.life <= 0) return false;
      draw(o, 1 - o.life / o.max);
      return true;
    });
  }
  // 広がる輪：初めは速く、だんだんゆっくり大きくなりながら薄くなる
  _drawRing(r, f) { this.pools.ring.put(this._m.compose(r.p, FLAT, this._s.setScalar(0.1 + (1 - Math.pow(1 - f, 3)) * r.maxR)), r.c, r.a * (1 - f)); }
  // 光の板：beam 立ちのぼる柱／star こちらを向いて回る十字／spread 足元に広がる円／ground 地面の光
  _drawGlow(g, f) {
    const P = this.pools, m = this._m, q = this._q, sc = this._s;
    // 光の柱：立ち上がってから細くなって消える
    if (g.kind === 'beam') {
      const r = g.radius * (1 - f * 0.6);
      P.beam.put(m.compose(g.p, q.identity(), sc.set(r * 2, g.height * (0.4 + Math.min(1, f * 4) * 0.6), r * 2)), g.c, Math.min(1, (1 - f) * 2) * 0.6);
    } else if (g.kind === 'star') {
      // 星：いつもカメラの方を向けて、回しながら ふくらんで しぼむ
      if (this.camera) q.copy(this.camera.quaternion); else q.identity();
      q.multiply(this._qz.setFromAxisAngle(this._z, f * g.spin));
      P.star.put(m.compose(g.p, q, sc.setScalar(Math.max(0.01, g.size * Math.sin(Math.PI * Math.min(1, f * 1.1))))), g.c, 1 - f * 0.5);
    } else if (g.kind === 'spread') {
      // 地面をすべるように広がる光
      P.ground.put(m.compose(g.p, FLAT, sc.setScalar(g.size * (0.15 + 0.85 * (1 - (1 - f) * (1 - f))))), g.c, (1 - f) * 0.75);
    } else {
      // その場でふんわり消える光
      P.ground.put(m.compose(g.p, FLAT, sc.setScalar(g.size * (0.6 + f * 0.6))), g.c, (1 - f) * (1 - f) * 0.5);
    }
  }
  // 土ぼこり。半透明なので、奥から順に描く（1つずつ描いていた時と同じ重なり方に）
  _updateDusts(dt) {
    // 土ぼこり：進みながら空気の抵抗で遅くなる
    const eDust = Math.exp(-5 * dt);
    this.dusts = this._age(this.dusts, dt, (d) => { d.p.addScaledVector(d.v, dt); d.v.multiplyScalar(eDust); });
    // 透けるものは奥から順に描かないと、重なりがおかしくなる
    if (this.camera) {
      const cp = this.camera.position;
      for (const d of this.dusts) d.dist = d.p.distanceToSquared(cp);
      this.dusts.sort((a, b) => b.dist - a.dist);
    }
    for (const d of this.dusts) {
      // 大きくなりながら薄くなる
      const f = 1 - d.life / d.max;
      this.pools.dust.put(this._m.compose(d.p, this._q.identity(), this._s.setScalar(0.6 + f * 1.4)), this.dustCol, 0.8 * (1 - f));
    }
  }
}
