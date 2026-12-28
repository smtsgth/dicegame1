// 生き物の見た目の動き：跳ねる高さ・倒れ方・呼吸・魂。動かすのは ../app/creature-pose.js と ../app/soul.js
// 長さの 1 はサイコロ1マスぶん、時間は秒、角度はラジアン。見た目だけの値で、ゲームの勝ち負けには関わらない

// 動きの弧の高さ：jump 2マス跳び／jump1 1マス跳び（登る高さ1につき climb を足す）／hop 飛び降り／walk 歩き（段の差1につき step を足す）
export const ARC = { jump: 1.1, jump1: 0.8, climb: 0.3, hop: 0.35, walk: 0.25, step: 0.4 };
export const JUMP_TILT = 0.3; // 2マス跳びの、体の前後の傾き
export const RIDE = { lift: 0.45, tilt: -0.25 }; // サイコロごと跳ぶ時の浮き上がりと、乗っている時の傾き
export const FALL_SPEED = 6; // 足元が下がった時に落ちる速さ（1秒あたり）
export const TURN_RATE = 18; // 向きを変える速さ（大きいほど素早い）
export const CHEER = { secs: 0.7, height: 0.35 }; // 得点した時の喜びの跳ね：続く時間と高さ
export const BREATH = { rate: 3, depth: 0.03 }; // 呼吸の速さと、伸び縮みの幅
export const SQUISH = { wide: 0.08, low: 0.1, trick: 0.8 }; // 跳ねた時に横へ広がる量・縦に縮む量・空中技の着地の効き具合
export const LABEL_UP = 1.15; // 名札の高さ（足元から）

// 空中技：center 回る中心（体のまん中）の高さ／rest 着地してひと呼吸おく時間／land この進みから着地で縮み始める／name 技の名前を出す高さ
export const TRICK = { center: 0.42, rest: 0.12, land: 0.9, name: 1.6 };
// 倒れる：secs 倒れるまで／up 床に埋まらないよう持ち上げる高さ／bounce 着いた後の弾み [時間, 高さ]
export const FAINT = { secs: 0.35, up: 0.32, bounce: [0.25, 0.08] };
// 魂：wait 倒れてから抜け出すまで／rise 昇りきるまで／up 昇る高さ／sway 左右の揺れ／grow 大きくなる量／alpha いちばん濃い時の不透明度／fade [現れきる進み, 薄くなり始める進み]
export const SOUL = { color: 0xffffff, eye: 0x5a6a90, wait: 0.45, rise: 2.2, up: 2.0, sway: 0.2, grow: 0.7, alpha: 0.92, fade: [0.12, 0.65] };

// サイコロの動き：held 持ち上げ（over 頭の上のすき間／arc 弧の高さ／shrink 小さくなる量）、spark 長くすべる時の火花 [出す確率, 高さ, 上への速さ, 色, 大きさ, 秒]
export const DIE_POSE = { held: { over: 0.35, arc: 0.3, shrink: 0.2 }, spark: { rate: 0.25, y: 0.05, up: 0.6, color: 0xf2ead8, size: 0.3, life: 0.4 }, thin: 0.02 }; // thin：消える時のいちばん小さい大きさ
// 魂の形：head・eye は半径と場所、tail はしっぽの円すい（半径・長さ・高さ）
export const SOUL_SHAPE = { opacity: 0.8, head: { r: 0.2, y: 0.12 }, tail: { r: 0.17, len: 0.42, y: -0.16 }, eye: { r: 0.025, at: [0.07, 0.16, 0.18] } };
// 魂のゆれ：from 出てくる高さ／side 左右の揺れの速さ／turn 首ふり [速さ, 幅]／lean 傾き
export const SOUL_WAVE = { from: 0.2, side: 4, turn: [3, 0.3], lean: 0.25 };
