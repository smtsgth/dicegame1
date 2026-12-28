// サイコロの動きの時間と高さ。動かすのは ../app/die-moves.js（転がす・跳ぶ・滑る）・actions.js（歩く・登る）・carry.js（持つ・置く・投げる）・update.js（落ちる・沈む・湧く）。CPU の先読み（../game/nn-sim.js の moveTimes）も同じ値を使う
// 時間は秒、長さの 1 はサイコロ1個ぶん。動きの長さは CPU どうしの試合の結果にも効くので、変えると前に残したリプレイは同じ展開にならない
// （歩く・転がす・跳ぶの基本の時間は ../game/constants.js）

export const GRAB = { secs: 0.22 }; // 頭の上へ持ち上げる
export const PLACE = { secs: 0.28, arc: 0.25 }; // そっと置く：時間と弧の高さ
// 投げる：遠さ k マスごとに、時間は secs＋perSecs×k、弧は arc＋perArc×k。clear は途中の物の上を越える余裕、turns は空中で必ず回る 90 度の回数
export const THROW = { secs: 0.3, perSecs: 0.07, arc: 0.8, perArc: 0.12, clear: 0.9, turns: 2 };
// サイコロごと跳ぶ：arc 弧の高さ（1段上がるごとに climb を足す）／clear 間の物を越える余裕／slowest 高く跳ぶ時に時間を延ばす上限（倍）
export const FLIP = { arc: 1.3, climb: 0.6, clear: 0.75, slowest: 1.6 };
export const SLIDE = { start: 0.6, perCell: 0.07 }; // 滑る：基本の時間の何倍から始めて、1マスごとに何秒足すか
export const FALL = { secs: 0.1, perLv: 0.09 }; // 下へ落ちる：段の差ごとに延ばす
// 生き物の2マス跳び：arc ふだんの弧（これより高く跳ぶ時は、slowest 倍まで時間を延ばす）／clear 足元の余裕
export const LEAP = { arc: 1.1, slowest: 1.5, clear: 0.1 };
export const CREATURE_H = 0.95; // 生き物の頭の高さ（跳び越える時の障害物として数える）
// 着地の土ぼこりの数：サイコロ（そっと置く・跳んだ後・落ちた後・滑った後）と、生き物（2マス跳び・飛び降り）
export const LAND_DUST = { soft: 3, flip: 10, fall: 6, slide: 8, jump: 8, hop: 5 };
export const WALK_UP = { climb: 1.2, jump1: 0.8 }; // 登る時間（歩きの何倍か）と、1マス跳ぶ時間（2マス跳びの何倍か）
// 着地の音と揺れ：roll 転がり終わりの「コトン」の大きさ／soft そっと置いた時の割合／shake 落ちた時・slideShake 滑って止まった時の画面の揺れ
export const LANDING = { roll: 0.8, soft: 0.5, shake: 0.1, slideShake: 0.06, slideY: 0.1 };
// 行動の音の大きさ：動けない時の「コツ」・段を歩く音・サイコロごと跳ぶ時に重ねる転がる音
export const ACT_VOL = { bump: 0.6, step: 0.7, flipRoll: 0.7 };
// 始まりの並び：盤の広さの何割の輪に立つか（8人まで・9〜16人の内側・17人以上の3つの輪）。think 最初に考えるまでの秒 [下限, 足す幅]、go は GO! の後の幅、room 終わる埋まり具合から空けておく割合
export const START = { ring: { one: 0.3, inner: 0.16, three: [0.34, 0.22, 0.1] }, think: [0.5, 0.5], go: 0.05, room: 0.04 };
