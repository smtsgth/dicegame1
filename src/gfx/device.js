// 遊んでいる端末のこと

// 指で触る画面か（スマートフォン・タブレット）。描く力が小さいので、景色・影・ふちのなめらか処理を軽くする分かれ道に使う
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
