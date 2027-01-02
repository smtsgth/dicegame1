# BGM の楽器と効果音の録音を作る：python3 scripts/build-instruments.py 作業フォルダ [inst|se]（省くと両方）
# 自由に使える録音（CC0 / CC BY 3.0）から必要な音だけを取り出し、頭の無音を削って短く切り、mp3 にして
# assets/inst/（BGM）と assets/se/（効果音）に置く。あわせて、録音ごとの本当の音の高さ（実際に測る）と大きさを
# それぞれの manifest.json に書く。
# 元の録音（作業フォルダへ取りに行く）：
#   VSCO 2 CE（CC0）              https://github.com/sgossner/VSCO-2-CE
#   VCSL（CC0）                   https://github.com/sgossner/VCSL
#   Virtuosity Drums（CC0）       https://github.com/sfzinstruments/virtuosity_drums
#   tonejs-instruments（CC BY 3.0。エレキベースは Karoryfer の録音） https://github.com/nbrosowsky/tonejs-instruments
# 使うもの：git、curl、ffmpeg（libmp3lame）、numpy
import json, math, os, subprocess, sys
import numpy as np

# WORK 録音を取ってくる場所、OUT・SE_OUT 書き出す先、SR 1秒の標本の数
WORK = sys.argv[1] if len(sys.argv) > 1 else '/tmp/inst-work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'inst')
SE_OUT = os.path.join(ROOT, 'assets', 'se')
SR = 44100

# 録音の出どころ
REPOS = {
    'vsco': 'https://github.com/sgossner/VSCO-2-CE',
    'vcsl': 'https://github.com/sgossner/VCSL',
    'vd': 'https://github.com/sfzinstruments/virtuosity_drums',
}
# 取得元の版は固定する（先の版が改ざんされても取り込まないように）。版を上げる時は、中身を確かめてから書き換える
COMMITS = {
    'vsco': '52ceb8232052f43e60090dbdccc6eff7d0252ac2',
    'vcsl': '7f9e4b50cf48d03092cbcb8091c77bc67cd81409',
    'vd': '9f04cf9a734527edfbb0a4eee1f674e45bbf71bc',
}
TONEJS = 'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/samples/'

# 音名から MIDI の高さ。ライブラリによってオクターブの数え方が違う（sci：C4＝60、yam：C3＝60）
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
# 音名（例 A#3）を MIDI の番号に
def note(n, conv):
    pc = PC[n[0]] + (1 if n[1:2] in ('#', 's') else 0)
    o = int(n[2:] if n[1:2] in ('#', 's') else n[1:])
    return 12 * (o + (1 if conv == 'sci' else 2)) + pc
# 書き方を決めた名前から、音ごとのファイルの一覧を作る
def src(repo, pat, notes, conv):
    return [(repo, pat % n, note(n, conv)) for n in notes]

# 楽器ごとの元ファイル（リポジトリ, パス, 音名からの高さ）。len は切る長さ（秒）
V = 'Strings/Violin Section/susVib/VlnEns_susVib_%s_v1.wav'
SV = 'Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_%s_p.wav'
C = 'Strings/Cello Section/susvib/susvib_%s_v1_1.wav'
INST = {
    # エレキベース（Karoryfer。tonejs-instruments の変換版）
    'ebass': {'len': 3.4, 'src': src('tonejs', 'bass-electric/%s.mp3', ['G1', 'As1', 'Cs2', 'E2', 'G2', 'As2', 'Cs3', 'E3', 'G3', 'As3', 'Cs4', 'E4', 'G4', 'As4'], 'sci')},
    # ウッドベース（コントラバスのピチカート）
    'ubass': {'len': 1.3, 'src': src('vsco', 'Strings/Solo Contrabass/Pizz/BKCtbss_Pizz_%s_v1_rr1.wav', ['A#0', 'C1', 'D1', 'E1', 'F#1', 'G#1', 'A1', 'C#2', 'E2', 'G#2', 'B2'], 'yam')},
    # 弦楽器：低い所はチェロの合奏、真ん中はバイオリンの合奏、高い所はバイオリン独奏
    'strings': {'len': 3.6, 'src': src('vsco', C, ['G1', 'B1', 'D2', 'F2'], 'yam') + src('vsco', V, ['G2', 'A2', 'B2', 'D3', 'F#3', 'A3', 'C4', 'E4', 'G4', 'B4', 'D5'], 'yam') + src('vsco', SV, ['E6', 'G6', 'A6', 'C7'], 'sci')},
    # パイプオルガン（静かな音栓）。ファイル名の番号から 86 を引くと MIDI の高さ
    'organ': {'len': 3.6, 'src': [('vsco', 'Keys/Organ/Quiet/NT5_Man3Quiet_%d_rr1.wav' % n, n - 86) for n in range(122, 183, 3)]},
    # やわらかい金管：ホルン（真ん中の抜けている所はトロンボーンとトランペットで埋める）、高い所はトランペット
    'horn': {'len': 3.6, 'src': src('vsco', 'Brass/F Horn/sus/MOHorn_sus_%s_v2_1.wav', ['A#1', 'D2', 'F2', 'A2', 'C3'], 'yam') + src('vsco', 'Brass/Tenor Trombone/sus/tenortbn_sus_%s_v2_1.wav', ['D#3', 'F3'], 'yam') + src('vsco', 'Brass/Trumpet/sus/Sum_SHTrumpet_sus_%s_v1_rr1.wav', ['A#3'], 'yam') + src('vsco', 'Brass/F Horn/sus/MOHorn_sus_%s_v1_1.wav', ['D4', 'F4'], 'yam') + src('vsco', 'Brass/Trumpet/sus/Sum_SHTrumpet_sus_%s_v1_rr1.wav', ['A4', 'C5'], 'yam')},
    'flute': {'len': 2.0, 'src': src('vsco', 'Woodwinds/Flute/susvib/LDFlute_susvib_%s_v1_1.wav', ['A3', 'C4', 'E4', 'A4', 'C5', 'E5', 'A5', 'C6'], 'yam')},
    # 明るい笛（ファイフ・リコーダーのような音）はピッコロ
    'piccolo': {'len': 1.4, 'src': src('vsco', 'Woodwinds/Piccolo/Sus/piccolo_%s_sustain1.wav', ['G4', 'C5', 'G5', 'C6', 'G6'], 'yam')},
    'marimba': {'len': 1.6, 'src': src('vcsl', 'Idiophones/Struck Idiophones/Marimba/Marimba_hit_Outrigger_%s_med_01.wav', ['G2', 'B2', 'F3', 'C4', 'G4', 'B4', 'F5', 'C6'], 'yam')},
}
# 効果音で使う、音程のある楽器（効果音の旋律・和音に使う）
IS = 'Idiophones/Struck Idiophones/'
MS = 'Membranophones/Struck Membranophones/'
SE_INST = {
    # やわらかい音にするため、グロッケンはそっと叩いた録音、ビブラフォンはやわらかいマレットの録音
    'glock': {'len': 1.5, 'src': [('vcsl', IS + 'Glockenspiel/glock_soft_%s.wav' % f, note(f[:2], 'yam')) for f in ['G4_01', 'C5_02', 'G5_01', 'C6_01', 'G6_01', 'C7_03']]},
    'vibes': {'len': 2.4, 'src': src('vcsl', IS + 'Vibraphone/Soft Mallets/Vibes_soft_%s_v2_rr1_Main.wav', ['F2', 'A2', 'C3', 'E3', 'G3', 'B3', 'D4', 'F4', 'A4', 'C5', 'E5'], 'yam')},
}
# 効果音の1回鳴らす録音（名前, リポジトリ, パス, 切る長さ）。硬い音（木魚・ギロ・カホン・クラベス）はやめ、手で叩く太鼓などのやわらかい音に
SE = [
    ('handhi', 'vcsl', MS + 'Frame Drum/HDrumS_Hand_v1_rr1_Sum.wav', 0.4),
    ('handlo', 'vcsl', MS + 'Frame Drum/HDrumL_Hand_rr1_Sum.wav', 0.6),
    ('loglo', 'vcsl', IS + 'Slit Drum/LogDrumLo_MedM_v1_rr1_Sum.wav', 0.6),
    ('loghi', 'vcsl', IS + 'Slit Drum/LogDrumHi_MedM_v1_rr1_Sum.wav', 0.5),
    ('bongo', 'vcsl', MS + 'Bongos/BongoH_HitMuted1_v1_rr1_Mid.wav', 0.3),
    ('frame', 'vcsl', MS + 'Frame Drum/HDrumL_HitMuted_v2_rr1_Sum.wav', 0.6),
    ('framesoft', 'vcsl', MS + 'Frame Drum/HDrumS_HitMuted_v2_rr1_Sum.wav', 0.5),
    ('shaker', 'vcsl', IS + 'Shaker, Small/Mid_ShakerDouble_Up_rr1.wav', 0.6),
    ('belltree', 'vcsl', IS + 'Bell Tree/Stroke/BellTree_Stroke_1_Mid.wav', 2.0),
    ('chimes', 'vcsl', IS + 'Mark Trees/Legacy/windchimes_desc1.wav', 3.0),
]

# 太鼓の1音：(名前, 秒数, [マイク, ファイル, 混ぜる大きさ])
def kit(name, length, parts):
    return (name, length, parts)
# virtuosity_drums の、マイクごとのファイルの場所
def vd(mic, path):
    return ('Samples/%s/%s' % (mic, path.replace('MIC', mic)))
# 太鼓：近くのマイク（バスドラム・スネアだけ）と、上のマイク（左右）、部屋のマイク（左右）を混ぜて1つの音にする
DRUMS = [
    kit('kick1', 0.7, [('kickmic', 'kick/MIC_kick_snoff_vl3_rr1.flac', 1.0), ('oh', 'kick/MIC_kick_snoff_vl3_rr1.flac', 0.5), ('room', 'kick/MIC_kick_snoff_vl3_rr1.flac', 0.35)]),
    kit('kick2', 0.7, [('kickmic', 'kick/MIC_kick_snoff_vl3_rr2.flac', 1.0), ('oh', 'kick/MIC_kick_snoff_vl3_rr2.flac', 0.5), ('room', 'kick/MIC_kick_snoff_vl3_rr2.flac', 0.35)]),
    kit('snare1', 0.6, [('snaremic', 'snare/MIC_snare_center_vl24.flac', 1.0), ('oh', 'snare/MIC_snare_center_vl24.flac', 0.6), ('room', 'snare/MIC_snare_center_vl24.flac', 0.35)]),
    kit('snare2', 0.6, [('snaremic', 'snare/MIC_snare_center_vl32.flac', 1.0), ('oh', 'snare/MIC_snare_center_vl32.flac', 0.6), ('room', 'snare/MIC_snare_center_vl32.flac', 0.35)]),
    kit('rim', 0.35, [('snaremic', 'snare/MIC_snare_crossstick_vl12.flac', 1.0), ('oh', 'snare/MIC_snare_crossstick_vl12.flac', 0.6), ('room', 'snare/MIC_snare_crossstick_vl12.flac', 0.3)]),
    kit('hat1', 0.3, [('oh', 'hh/MIC_hh_closed_vl3_rr1.flac', 1.0), ('room', 'hh/MIC_hh_closed_vl3_rr1.flac', 0.3)]),
    kit('hat2', 0.3, [('oh', 'hh/MIC_hh_closed_vl3_rr2.flac', 1.0), ('room', 'hh/MIC_hh_closed_vl3_rr2.flac', 0.3)]),
    kit('hat3', 0.3, [('oh', 'hh/MIC_hh_closed_vl2_rr1.flac', 1.0), ('room', 'hh/MIC_hh_closed_vl2_rr1.flac', 0.3)]),
    kit('ohat', 1.0, [('oh', 'hh/MIC_hh_open_vl3_rr1.flac', 1.0), ('room', 'hh/MIC_hh_open_vl3_rr1.flac', 0.3)]),
    kit('crash', 2.6, [('oh', 'crash/MIC_crash_crash_vl2_rr1.flac', 1.0), ('room', 'crash/MIC_crash_crash_vl2_rr1.flac', 0.35)]),
]

# コマンドを動かす（失敗したら止まる）
def sh(*a, **k):
    return subprocess.run(a, check=True, **k)

# 必要なファイルだけを取り出す（倉庫の全部は落とさない）
def fetch_repo_file(repo, path):
    d = os.path.join(WORK, repo)
    if not os.path.isdir(d):
        sh('git', 'clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', REPOS[repo], d)
        sh('git', '-C', d, 'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', COMMITS[repo])
    p = os.path.join(d, path)
    if not os.path.exists(p):
        sh('git', '-C', d, 'checkout', COMMITS[repo], '--', path)
    return p

# 録音1つを用意して、置き場所を返す
def fetch(src):
    repo, path = src[0], src[1]
    if repo == 'tonejs':
        p = os.path.join(WORK, 'tonejs', path)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        if not os.path.exists(p):
            sh('curl', '-sfL', '-o', p, TONEJS + path)
        return p
    return fetch_repo_file(repo, path)

# どの形式でも、ch チャンネル・SR の数の列にして読む
def load(path, ch):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, ch).copy()

# 音の始まり。いちばん大きい所の frac 倍を初めて超えた位置
def onset(x, frac=0.03):
    a = np.abs(x).max(axis=1)
    i = int(np.argmax(a > a.max() * frac))
    return max(0, i - int(0.003 * SR))  # 立ち上がりの直前から

# 音の高さを測る：波を少しずつずらして自分と比べ、いちばん重なるずれが1周期
def pitch(x):
    # 鳴り始めて少し後（0.15〜0.65 秒）の基音を、自己相関で測る（倍音の山に引っぱられないように細かく探す）
    m = x.mean(axis=1)
    s = m[int(0.15 * SR): int(0.65 * SR)]
    s = s - s.mean()
    n = len(s)
    f = np.fft.rfft(s * np.hanning(n), 2 * n)
    ac = np.fft.irfft(np.abs(f) ** 2)[:n]
    lo, hi = int(SR / 2400), int(SR / 25)
    # 0 の遅れのまわりの山を越えて（自己相関が最初に負になる所から）探す
    neg = np.nonzero(ac[:hi] < 0)[0]
    lo = max(lo, int(neg[0]) if len(neg) else lo)
    seg = ac[lo:hi]
    thr = seg.max() * 0.85
    # 最初に閾値を超える山（＝一番短い周期で十分強いもの）を基音にする
    i = lo + int(np.argmax(seg > thr))
    while i + 1 < hi and ac[i + 1] > ac[i]:
        i += 1
    # 標本の間にある本当の山を、前後3点の放物線で求める
    y0, y1, y2 = ac[i - 1], ac[i], ac[i + 1]
    d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2) if (y0 - 2 * y1 + y2) != 0 else 0
    d = max(-0.5, min(0.5, d))
    return 69 + 12 * math.log2(SR / (i + d) / 440)

# 終わりをなめらかに消してから mp3 にする
def encode(x, path, length, kbps):
    n = min(len(x), int(length * SR))
    x = x[:n].copy()
    fade = int(min(0.15, length * 0.2) * SR)
    x[n - fade:] *= np.linspace(1, 0, fade)[:, None]
    ch = x.shape[1]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '%dk' % kbps, path],
                   input=x.astype(np.float32).tobytes(), check=True)

# 音の大きさ（鳴らすときに楽器どうしをそろえるため）
def level(x):
    # 鳴り始め 0.4 秒の大きさ（左右それぞれの2乗平均）
    s = x[: int(0.4 * SR)]
    return float(np.sqrt((s ** 2).mean()))

# 音の高さのある楽器：決めた音ごとに切り出して書き出し、高さと大きさを記録する
def pitched(table, out):
    res = {}
    for name, d in table.items():
        rows = []
        for i, src in enumerate(d['src']):
            x = load(fetch(src), 1)
            x = x[onset(x):]
            # 実際に測った高さが音名の高さと半音の半分以内なら、測った値（細かい音程のずれまで）を使う
            want = src[2]
            m = pitch(x)
            if abs(m - want) > 0.5:
                print('  音名 %d と測った高さ %.2f が違うので、音名の高さを使う' % (want, m), file=sys.stderr)
                m = want
            fn = '%s-%02d.mp3' % (name, i)
            encode(x, os.path.join(out, fn), d['len'], 64)
            rows.append({'file': fn, 'midi': round(m, 2), 'rms': round(level(x), 5), 'src': src[1]})
            print(name, src[1], 'midi %.2f' % m, file=sys.stderr)
        rows.sort(key=lambda r: r['midi'])
        res[name] = rows
    return res

# 楽器と太鼓を作って manifest.json に書く
def build_inst():
    os.makedirs(OUT, exist_ok=True)
    man = {'inst': pitched(INST, OUT), 'drums': {}}
    for name, length, parts in DRUMS:
        mix = None
        for mic, path, g in parts:
            p = fetch_repo_file('vd', vd(mic, path))
            x = load(p, 2) * g
            # 長さの違う録音は、短い方に 0 を足してから混ぜる
            mix = x if mix is None else (np.pad(mix, ((0, max(0, len(x) - len(mix))), (0, 0))) + np.pad(x, ((0, max(0, len(mix) - len(x))), (0, 0))))
        mix = mix[onset(mix):]
        fn = 'drum-%s.mp3' % name
        encode(mix, os.path.join(OUT, fn), length, 96)
        man['drums'][name] = {'file': fn, 'rms': round(level(mix), 5)}
        print('drum', name, file=sys.stderr)
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)

# 効果音を作って manifest.json に書く
def build_se():
    os.makedirs(SE_OUT, exist_ok=True)
    man = {'inst': pitched(SE_INST, SE_OUT), 'se': {}}
    for name, repo, path, length in SE:
        x = load(fetch((repo, path)), 1)
        x = x[onset(x):]
        fn = 'se-%s.mp3' % name
        encode(x, os.path.join(SE_OUT, fn), length, 64)
        # 1回鳴らす音の大きさは、鳴り始め 0.4 秒（短い音はその長さ）で測る
        s = x[: int(min(0.4, length) * SR)]
        man['se'][name] = {'file': fn, 'rms': round(float(np.sqrt((s ** 2).mean())), 5), 'src': path}
        print('se', name, file=sys.stderr)
    with open(os.path.join(SE_OUT, 'manifest.json'), 'w') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)

# 作業の場所と、作るもの（all・inst・se）は引数で選ぶ
def main():
    os.makedirs(WORK, exist_ok=True)
    what = sys.argv[2] if len(sys.argv) > 2 else 'all'
    if what in ('all', 'inst'):
        build_inst()
    if what in ('all', 'se'):
        build_se()

main()
