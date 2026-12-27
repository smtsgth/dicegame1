// GPU で動く小さなプログラム（GLSL シェーダー）の文字列をまとめた所。渡す値（uniform・attribute）は、使う側のファイルで用意する

// ---- 光の粒（fx.js） ----
// 近いほど大きい点にする。psize 大きさ・palpha 濃さ・pcolor 色（粒ごと）／uScale 画面の細かさに合わせた倍率
export const SPARK_VERT = `
  attribute vec3 pcolor; attribute float psize; attribute float palpha;
  varying vec3 vC; varying float vA; uniform float uScale;
  void main(){
    vC = pcolor; vA = palpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = psize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
// 粒の色：ぼんやりした丸（a）＋十字の光（star）＋白い芯（core）
export const SPARK_FRAG = `
  varying vec3 vC; varying float vA;
  void main(){
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    float a = smoothstep(0.5, 0.0, d);
    float star = max(0.0, 1.0 - abs(p.x * p.y) * 60.0) * smoothstep(0.5, 0.1, d);
    float core = smoothstep(0.18, 0.0, d);
    gl_FragColor = vec4(vC * (a * 0.8 + star * 0.6) + core * 0.7, (a + star * 0.5) * vA);
  }`;

// ---- 空（scenery.js） ----
export const SKY_VERT = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
// 見上げる角度 h で、水平線の下 bot → 少し上 mid → 真上 top となめらかに変える
export const SKY_FRAG = `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;
      void main(){ float h = normalize(vP).y; vec3 c = h > 0.15 ? mix(mid, top, smoothstep(0.15, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.15, h));
      gl_FragColor = vec4(c, 1.0); }`;

// ---- three.js の標準の材質への差し込み（onBeforeCompile で sh を書き換える） ----
// インスタンスごとの不透明度 iAlpha を、材質の opacity と同じく、色を出す前の不透明度に掛ける
export function addInstanceAlpha(sh) {
  sh.vertexShader = 'attribute float iAlpha;\nvarying float vIAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIAlpha = iAlpha;');
  sh.fragmentShader = 'varying float vIAlpha;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vIAlpha;');
}
// 風で横へずらす。wpos 植物の生えた場所、hgt 揺れやすさ（fromUv なら先ほど大きい）、gust 強弱のうねり、sway 細かい揺れ。strength 揺れの大きさ。uTime（秒）は使う側が渡す
export function addSway(sh, strength, fromUv) {
  sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 wpos = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      #else
        vec3 wpos = vec3(0.0);
      #endif
      float hgt = ${fromUv ? 'uv.y * uv.y' : '1.0'};
      float gust = sin(uTime * 0.6 + wpos.x * 0.05) * 0.5 + 0.5;
      float sway = sin(uTime * 1.8 + wpos.x * 0.37 + wpos.z * 0.29) * (0.6 + gust) + sin(uTime * 3.7 + wpos.z * 1.1) * 0.25;
      transformed.x += sway * hgt * ${strength.toFixed(3)};
      transformed.z += sway * hgt * ${(strength * 0.5).toFixed(3)};
    `);
}
