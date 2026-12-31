// 端末に残せる数の上限。保存する所と、ほかの端末の記録を合わせる所（../app/transfer.js）で同じ値を使う
export const MAX_SAVES = 16; // 名前を付けて保存する重み
export const MAX_CUSTOM = 100; // 自動で作ったお題
export const MAX_GHOSTS = 12; // ゴースト（自己ベストの動き）
export const MAX_DELETED = 500; // 消した成績の番号（同期で戻ってこないようにする）
export const MAX_COUNTED = 500; // 通算に数えた試合の番号（合わせる時に二重に数えないようにする）
export const MAX_FOES = 7; // 学習の対戦相手の数の上限（自分と合わせて 8 体）
