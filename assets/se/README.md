# 効果音の録音

ゲームの効果音は、自由に使える（CC0）実際の楽器の録音を短く切って mp3 にしたもの。
作り方：`python3 scripts/build-instruments.py 作業フォルダ se`（どの録音を使うか、どう切るかはスクリプトに書いてある）。
`manifest.json` に、録音ごとの音の高さ（実際に測った値）と大きさを書いてある。

| 効果音 | 録音 | 出どころ |
|---|---|---|
| 歩く | 木魚（ウッドブロック） | VCSL |
| サイコロを転がす | スリットドラム（低） | VCSL |
| よじ登る | スリットドラム（高） | VCSL |
| 跳ぶ | ギロ | VCSL |
| 小さく跳ぶ | ボンゴ（ミュート） | VCSL |
| 着地 | フレームドラム（ミュート） | VCSL |
| 押す | ギロ（1打） | VCSL |
| サイコロが湧く | シェイカー | VCSL |
| ぶつかる | カホン | VCSL |
| 消える・1の目 | ビブラフォン・グロッケンシュピール・ベルツリー | VCSL |
| 連鎖 | ビブラフォン・グロッケンシュピール・フレームドラム・ベルツリー | VCSL |
| ゲームオーバー | ビブラフォン | VCSL |
| 勝ち | トランペット（スタッカート）・ビブラフォン・ウィンドチャイム | VSCO 2 CE・VCSL |
| ボタン | グロッケンシュピール | VCSL |

- VCSL（Versilian Community Sample Library）：Versilian Studios、CC0 — https://github.com/sgossner/VCSL
- VSCO 2 Community Edition：Versilian Studios、CC0 — https://github.com/sgossner/VSCO-2-CE
