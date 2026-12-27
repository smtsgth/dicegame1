// キーボードの割り当て：キー（KeyboardEvent.code。Q なら 'KeyQ'）→ すること。
// すること（右側の名前）の中身は ../app/input.js の DO_PLAY・DO_PAUSE にある。キーを変える時はここと、画面の操作説明（index.html）を直す

// 動く向き（画面で見て）：0 上・1 右・2 下・3 左
export const MOVE_KEYS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
// 遊んでいる間（Shift・Space・X・K・J は押し方で変わるので input.js の moveKey が受け持つ）
export const PLAY_KEYS = {
  KeyQ: 'turnLeft', KeyE: 'turnRight', KeyZ: 'nudgeLeft', KeyC: 'nudgeRight', KeyR: 'tiltUp', KeyF: 'tiltDown', KeyV: 'front',
  KeyG: 'fixCamera', Tab: 'nextCreature', NumpadAdd: 'zoomIn', NumpadSubtract: 'zoomOut',
  KeyP: 'pause', Escape: 'pause', KeyU: 'undo', Backspace: 'undo',
  KeyN: 'nextSong', KeyB: 'prevSong', KeyM: 'mute', KeyL: 'map', Digit1: 'compass', KeyH: 'help',
};
// 一時停止中
export const PAUSE_KEYS = {
  KeyC: 'cpu', KeyV: 'parts', KeyD: 'dice', KeyT: 'title',
  KeyN: 'nextSong', ArrowRight: 'nextSong', KeyB: 'prevSong', ArrowLeft: 'prevSong', KeyS: 'shuffle', KeyM: 'mute',
};
export const RESUME_KEYS = ['KeyP', 'Escape', 'Enter', 'Space']; // 一時停止から戻る
// お題解き・チュートリアルの間だけ：上の窓の、この id の釦を押したのと同じ。並べて書いたものは、先に見えている方
export const PANEL_KEYS = {
  pz: { KeyT: ['pzretry'], KeyO: ['pzans'], KeyI: ['pzmenu'], Comma: ['pzprev'], Period: ['pznext'] },
  tut: { KeyT: ['tuttry'], KeyO: ['tutdemo'], Period: ['tutskip', 'tutnext'] }, // できた後は「次のレッスン」に替わる
};
// 拡大・縮小（カメラの距離の増減）。配列によって場所の違うキーなので、出る文字（KeyboardEvent.key）で見分ける
export const ZOOM_KEYS = { '+': -2, '=': -2, '-': 2 };
// 1回の操作で動く量：wheel ホイール・pad テンキーの距離、tilt 見下ろす角度、nudge 少しだけ回す角度（ラジアン）
export const VIEW_STEP = { wheel: 1.5, pad: 2, tilt: 0.12, nudge: Math.PI / 12 };
