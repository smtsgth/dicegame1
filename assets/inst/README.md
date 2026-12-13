# BGM の楽器の音（実際の楽器の録音）

ピアノ以外の BGM の楽器も、実際の楽器を録音した音で鳴らしています（ピアノは `assets/piano/`）。
どれも自由に使える録音です。`scripts/build-instruments.py` で、元の録音から必要な音だけを取り出し、
頭の無音を削って短く切り（終わりはそっと消える）、mp3 にしてここに置いています。
音の高さは録音ごとに実際に測り、大きさとあわせて `manifest.json` に書いてあります。

| 楽器（ゲームの中） | 録音 | 作者・出どころ | ライセンス |
|---|---|---|---|
| エレキベース | Electric Bass | Karoryfer Samples（[tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) の変換版） | CC BY 3.0（全文は `../piano/LICENSE-CC-BY-3.0.txt`） |
| ウッドベース | Solo Contrabass（ピチカート） | [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE)（Versilian Studios） | CC0 1.0 |
| 弦楽器 | Cello Section / Violin Section / Solo Violin | VSCO 2 Community Edition | CC0 1.0 |
| パイプオルガン | Organ（Quiet） | VSCO 2 Community Edition（録音：Simon Dalzell / Ivy Audio） | CC0 1.0 |
| ホルン・金管 | F Horn / Tenor Trombone / Trumpet | VSCO 2 Community Edition | CC0 1.0 |
| フルート | Flute | VSCO 2 Community Edition | CC0 1.0 |
| 明るい笛 | Piccolo | VSCO 2 Community Edition | CC0 1.0 |
| マリンバ | Marimba | [VCSL](https://github.com/sgossner/VCSL)（Versilian Community Sample Library） | CC0 1.0 |
| ドラム | Kick / Snare / Cross-stick / Hi-Hat / Crash | [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums)（Versilian Studios・演奏 Austin McMahon） | CC0 1.0 |

ドラムは、太鼓の近くのマイク・上のマイク・部屋のマイクの録音を混ぜて1つの音にしています。
CC0 の録音は表示の義務はありませんが、作者への感謝をこめて記しています。
