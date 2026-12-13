# 効果音の録音

ゲームの効果音は、自由に使える（CC0）実際の楽器の録音を短く切って mp3 にしたもの（やわらかい音を選んである）。
作り方：`python3 scripts/build-instruments.py 作業フォルダ se`（どの録音を使うか、どう切るかはスクリプトに書いてある）。
`manifest.json` に、録音ごとの音の高さ（実際に測った値）と大きさを書いてある。

| 効果音 | 録音 | 出どころ |
|---|---|---|
| 歩く | フレームドラム（手でそっと叩く・小） | VCSL |
| サイコロを転がす | スリットドラム（低・弱く） | VCSL |
| よじ登る・跳ぶ | マリンバ（BGM と同じ録音）の上がる2音 | VCSL |
| 小さく跳ぶ | ボンゴ（ミュート・弱く） | VCSL |
| 着地 | フレームドラム（ミュート） | VCSL |
| 押す | フレームドラム（手で叩く・大） | VCSL |
| サイコロが湧く | シェイカー | VCSL |
| ぶつかる | フレームドラム（ミュート・小） | VCSL |
| 消える・1の目 | ビブラフォン（やわらかいマレット）・グロッケン（そっと叩く）・ベルツリー | VCSL |
| 連鎖 | ビブラフォン・グロッケン・フレームドラム・ベルツリー | VCSL |
| ゲームオーバー | ビブラフォン | VCSL |
| 勝ち | ホルン（BGM と同じ録音）・ビブラフォン・ウィンドチャイム | VSCO 2 CE・VCSL |
| ボタン | グロッケン（そっと叩く） | VCSL |

効果音はやわらかく聞こえるよう、立ち上がりを 6ms かけてふくらませ、5kHz より上をなだらかに削ってから鳴らす。

- VCSL（Versilian Community Sample Library）：Versilian Studios、CC0 — https://github.com/sgossner/VCSL
- VSCO 2 Community Edition：Versilian Studios、CC0 — https://github.com/sgossner/VSCO-2-CE
