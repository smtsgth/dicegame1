// 演出効果：光の粒、紙吹雪、衝撃波リング、土ぼこり
import * as THREE from '../vendor/three.module.min.js';
import { BITS, BIT_MOVE, BIT_SIZE, BURST, CONFETTI_COLORS, DUST, DUST_COLOR, DUST_LOOK, FIREWORK, GLOW, HOMING, HOMING_START, MAX_BITS, MAX_SPARKS, POOL_CAP, RING, RISE, ROCKET, SHARD_COLORS, SHARD_SPREAD, SPARK, TRAIL } from './data/effects.js';
import { beamTexture, glowTexture, starTexture } from './gfx/fx-textures.js';
import { Pool, sendRange } from './gfx/instance-pool.js';
import { SPARK_FRAG, SPARK_VERT } from './gfx/shaders.js';

// [最低, 足す幅] から、毎回ちがう値を1つ決める
const ranged = ([min, extra]) => min + Math.random() * extra;
// 0 を中心に、幅 w の中の値を1つ決める
const around = (w) => (Math.random() - 0.5) * w;
const GOLDEN = 2.39996; // 黄金角（ラジアン）：この角度ずつ回すと、球の上に偏りなく並ぶ
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); // 地面に寝かせる

// 足し算で重ねる光は、裏と表を描く順で結果が変わらないので、両面を1回で描く（three.js は半透明の両面を2回に分けて描く）
const additive = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });

// 演出の本体。種類ごとの呼び出し：
//   spark／burst 光の粒（加算合成）  firework・_boom 花火  homing 得点の光が生き物へ飛ぶ  shards 消える時のかけら
//   confetti 紙吹雪  ring 衝撃波の輪  glow・star・spread・beam 光の円・十字のきらめき・広がる光・光の柱  dust 土ぼこり  rise 上へ昇る粒
//  毎フレーム update(dt) で全部を進めて、インスタンス描画（Pool）にまとめて書き込む
export class FX {
  // 光の粒・紙吹雪・まとめ描きの入れ物を、初めに全部作っておく（遊んでいる間に作ると一瞬止まる）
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
    const mesh = (this.bitMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(...BIT_SIZE), new THREE.MeshStandardMaterial({ roughness: 0.4, side: THREE.DoubleSide }), MAX_BITS));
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
    this.dustCol = new THREE.Color(DUST_COLOR);
    const plane = new THREE.PlaneGeometry(1, 1), glow = glowTexture(), beam = beamTexture(), star = starTexture();
    this.pools = {
      ring: new Pool(this.scene, new THREE.RingGeometry(0.85, 1, 64), additive(null), POOL_CAP.ring),
      ground: new Pool(this.scene, plane, additive(glow), POOL_CAP.ground, { renderOrder: 2 }),
      star: new Pool(this.scene, plane, additive(star), POOL_CAP.star, { renderOrder: 2 }),
      beam: new Pool(this.scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1, true).translate(0, 0.5, 0), additive(beam), POOL_CAP.beam),
      dust: new Pool(this.scene, new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, roughness: 1 }), POOL_CAP.dust),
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

  // 地面に寝かせた光の板（glow・star・spread の共通部分）を足す
  _quad(pos, color, size, life, kind) {
    this.glows.push({ p: pos.clone(), c: new THREE.Color(color), life, max: life, size, kind, spin: around(GLOW.spin) });
  }
  glow(pos, color, size = 3, life = 0.9) { this._quad(pos, color, size, life, 'ground'); } // 地面に広がる光
  star(pos, color, size = 1.4, life = 0.5) { this._quad(pos, color, size, life, 'star'); } // カメラを向く星形の光
  // 中心から広がる光の円（中心が明るく外へ薄くなるグラデーション）。湧き上がるサイコロの足元に
  spread(pos, color, size = 1.3, life = 0.3) { this._quad(pos, color, size, life, 'spread'); }

  // 足元の光の柱（下から上へ伸びて消える）
  beam(pos, color, height = 4, life = 1, radius = 0.55) {
    this.glows.push({ p: pos.clone(), c: new THREE.Color(color), life, max: life, kind: 'beam', height, radius });
  }

  // 花火を打ち上げる：尾を引いて上がり、頂点ではじける（_boom）
  firework(pos, color, height = 5) {
    const c = new THREE.Color(color);
    this.spark(pos.x, pos.y, pos.z, around(ROCKET.drift), height * ROCKET.climb, around(ROCKET.drift), FIREWORK.rocket, FIREWORK.rocketSize,
      ranged(ROCKET.life), -height * ROCKET.slow, { trail: c, boom: c });
  }
  // 花火の爆発：球状に広がる粒と、あとから降る光
  _boom(s) {
    const c = s.boom, { n, speed, size, whiteEvery, tailEvery, flash } = FIREWORK, p = new THREE.Vector3(s.x, s.y, s.z);
    for (let i = 0; i < n; i++) {
      // 球面上に均等に散らす
      const yy = 1 - (i / (n - 1)) * 2, rr = Math.sqrt(1 - yy * yy), th = i * GOLDEN;
      const sp = ranged(speed);
      this.spark(s.x, s.y, s.z, Math.cos(th) * rr * sp, yy * sp, Math.sin(th) * rr * sp,
        i % whiteEvery === 0 ? 0xffffff : c, size, ranged(ROCKET.burstLife), ROCKET.burstGrav, i % tailEvery === 0 ? { trail: c, tiny: true } : null);
    }
    this.star(p, c, ...flash);
  }

  // 光の粒が、動く target（生き物）へ向かって飛ぶ（得点の光が消した生き物へ入る）
  homing(pos, color, target, n = 8) {
    const H = HOMING_START;
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2;
      this.spark(pos.x, pos.y + H.y, pos.z, Math.cos(th) * H.out, ranged(H.up), Math.sin(th) * H.out, color, H.size, H.life, 0,
        { home: target, delay: ranged(H.wait), trail: new THREE.Color(color), tiny: true });
    }
  }

  // サイコロが消える時のかけら（目の色と白）
  shards(pos, color, n = 10) {
    const hex = new THREE.Color(color).getHex();
    this.confetti(pos, n, SHARD_SPREAD, [...SHARD_COLORS, hex]);
  }

  // 四方へ飛び散る光の粒
  burst(pos, color, n = 20, speed = 3, size = 0.35) {
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.5;
      const sp = speed * ranged(BURST.speed);
      this.spark(pos.x, pos.y, pos.z, Math.cos(th) * Math.cos(ph) * sp, Math.sin(ph) * sp + BURST.up, Math.sin(th) * Math.cos(ph) * sp,
        color, size * ranged(BURST.size), ranged(BURST.life), BURST.grav);
    }
  }

  // 沈むサイコロから、ゆっくり昇る光の粒
  rise(pos, color) {
    this.spark(pos.x + around(RISE.area), pos.y, pos.z + around(RISE.area),
      around(RISE.drift), ranged(RISE.up), around(RISE.drift), color, ranged(RISE.size), RISE.life, RISE.grav);
  }

  // 紙吹雪（ひらひら落ちる色つきの小片）
  confetti(pos, n = 60, spread = 1, colors = CONFETTI_COLORS) {
    for (let i = 0; i < n; i++) {
      // 上限なら古いものから捨てる
      if (this.bits.length >= MAX_BITS) this.bits.shift();
      const th = Math.random() * Math.PI * 2;
      const sp = ranged(BITS.out) * spread;
      this.bits.push({
        // 真上へ高く、横へは小さく飛ばす
        p: new THREE.Vector3(pos.x, pos.y, pos.z),
        v: new THREE.Vector3(Math.cos(th) * sp * BIT_MOVE.side, BITS.up[0] + Math.random() * BITS.up[1] * spread, Math.sin(th) * sp * BIT_MOVE.side),
        // 回る軸・今の角度・回る速さ
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        ang: Math.random() * BIT_MOVE.angle, spin: ranged(BITS.spin),
        color: new THREE.Color(colors[Math.floor(Math.random() * colors.length)]),
        life: ranged(BITS.life), scale: ranged(BITS.scale),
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
      const th = (i / n) * Math.PI * 2 + Math.random() * DUST_LOOK.turn;
      const p = new THREE.Vector3(pos.x + Math.cos(th) * DUST.from, pos.y + DUST_LOOK.y, pos.z + Math.sin(th) * DUST.from);
      this.dusts.push({ p, v: new THREE.Vector3(Math.cos(th) * DUST.out, ranged(DUST.up), Math.sin(th) * DUST.out), life: DUST.life, max: DUST.life });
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
    const { acc, reach, flash } = HOMING, t = s.home.position, dx = t.x - s.x, dy = t.y + HOMING.y - s.y, dz = t.z - s.z, d = Math.hypot(dx, dy, dz);
    if (d < reach) { s.life = 0; this.star(new THREE.Vector3(t.x, t.y + HOMING.y, t.z), new THREE.Color(s.r, s.g, s.b), ...flash); }
    s.vx += (dx / d) * acc * dt; s.vy += (dy / d) * acc * dt; s.vz += (dz / d) * acc * dt;
    s.vx *= e4; s.vy *= e4; s.vz *= e4;
  }
  // 粒 s を、描く配列の n 番目に書き込む
  _drawSpark(n, s) {
    const k = n * 3;
    this.sPos[k] = s.x; this.sPos[k + 1] = s.y; this.sPos[k + 2] = s.z;
    this.sCol[k] = s.r; this.sCol[k + 1] = s.g; this.sCol[k + 2] = s.b;
    const f = s.life / s.max;
    this.sSize[n] = s.size * (SPARK.shrink + (1 - SPARK.shrink) * f);
    this.sAlpha[n] = Math.min(1, f * SPARK.fade) * (SPARK.blink[0] + SPARK.blink[1] * Math.sin(s.life * SPARK.blink[2]));
  }
  // 尾を引く粒は、今いる所に小さな粒を残す（この回で動いた後の位置）
  _leaveTrails(nb) {
    const born = this._born;
    for (let i = 0; i < nb; i++) {
      const s = born[i];
      this.spark(s.x, this._bornY[i], s.z, around(TRAIL.jitter), around(TRAIL.jitter), around(TRAIL.jitter), s.trail, s.tiny ? TRAIL.size.tiny : TRAIL.size.big, ranged(TRAIL.life), TRAIL.grav);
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
    const e3 = Math.exp(-SPARK.driftDrag * dt), e4 = Math.exp(-SPARK.homeDrag * dt), eDrag = Math.exp(-SPARK.drag * dt);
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
      if (s.trail && Math.random() < (s.tiny ? SPARK.trailRate.tiny : SPARK.trailRate.big)) { born[nb] = s; this._bornY[nb++] = s.y; }
      if (s.y < SPARK.floor) { s.y = SPARK.floor; s.vy *= -SPARK.bounce; }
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
    const bits = this.bits, eBit = Math.exp(-BITS.drag * dt);
    let wb = 0;
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      // 重さで落ち、空気で遅くなる（eBit：1コマぶんの減り方）
      b.v.y -= BITS.gravity * dt;
      b.v.multiplyScalar(eBit);
      if (b.v.y < -BITS.maxFall) b.v.y = -BITS.maxFall; // ひらひら落ちる
      b.p.addScaledVector(b.v, dt);
      // 左右にゆれながら落ち、床に着いたら止まる
      b.p.x += Math.sin(b.life * BIT_MOVE.swayRate + b.ang) * dt * BITS.sway;
      if (b.p.y < SPARK.floor) { b.p.y = SPARK.floor; b.v.set(0, 0, 0); }
      b.ang += b.spin * dt;
      this._q.setFromAxisAngle(b.axis, b.ang);
      // 消える前の半秒で小さくなる
      const sc = b.scale * Math.min(1, b.life * BIT_MOVE.shrink);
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
  _drawRing(r, f) { this.pools.ring.put(this._m.compose(r.p, FLAT, this._s.setScalar(RING.from + (1 - Math.pow(1 - f, RING.ease)) * r.maxR)), r.c, r.a * (1 - f)); }
  // 光の板：beam 立ちのぼる柱／star こちらを向いて回る十字／spread 足元に広がる円／ground 地面の光
  _drawGlow(g, f) {
    const P = this.pools, m = this._m, q = this._q, sc = this._s;
    // 光の柱：立ち上がってから細くなって消える
    if (g.kind === 'beam') {
      const B = GLOW.beam, r = g.radius * (1 - f * B.thin);
      P.beam.put(m.compose(g.p, q.identity(), sc.set(r * 2, g.height * (B.grow + Math.min(1, f * B.rise) * (1 - B.grow)), r * 2)), g.c, Math.min(1, (1 - f) * B.fade) * B.alpha);
    } else if (g.kind === 'star') {
      // 星：いつもカメラの方を向けて、回しながら ふくらんで しぼむ
      if (this.camera) q.copy(this.camera.quaternion); else q.identity();
      q.multiply(this._qz.setFromAxisAngle(this._z, f * g.spin));
      P.star.put(m.compose(g.p, q, sc.setScalar(Math.max(GLOW.star.min, g.size * Math.sin(Math.PI * Math.min(1, f * GLOW.star.swell))))), g.c, 1 - f * GLOW.star.fade);
    } else if (g.kind === 'spread') {
      // 地面をすべるように広がる光
      P.ground.put(m.compose(g.p, FLAT, sc.setScalar(g.size * (GLOW.spread.from + (1 - GLOW.spread.from) * (1 - (1 - f) * (1 - f))))), g.c, (1 - f) * GLOW.spread.alpha);
    } else {
      // その場でふんわり消える光
      P.ground.put(m.compose(g.p, FLAT, sc.setScalar(g.size * (GLOW.ground.from + f * GLOW.ground.grow))), g.c, (1 - f) * (1 - f) * GLOW.ground.alpha);
    }
  }
  // 土ぼこり。半透明なので、奥から順に描く（1つずつ描いていた時と同じ重なり方に）
  _updateDusts(dt) {
    // 土ぼこり：進みながら空気の抵抗で遅くなる
    const eDust = Math.exp(-DUST.drag * dt);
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
      this.pools.dust.put(this._m.compose(d.p, this._q.identity(), this._s.setScalar(DUST_LOOK.from + f * DUST_LOOK.grow)), this.dustCol, DUST_LOOK.alpha * (1 - f));
    }
  }
}
