# 丸文字の字体（M PLUS Rounded 1c）を、ゲームで使う文字だけに絞って assets/font/ に置く：python3 scripts/build-font.py 作業フォルダ
# 文字を足したり変えたりしたら、もう一度作り直す（無い文字は、その文字だけ端末の字体で出る）。
# 使うもの：curl、fonttools（pyftsubset）、brotli
import glob, os, subprocess, sys
WORK = sys.argv[1] if len(sys.argv) > 1 else '/tmp/font-work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'font')
URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/mplusrounded1c/MPLUSRounded1c-%s.ttf'
os.makedirs(WORK, exist_ok=True); os.makedirs(OUT, exist_ok=True)
chars = set()
for f in [os.path.join(ROOT, 'index.html')] + glob.glob(os.path.join(ROOT, 'src', '**', '*.js'), recursive=True) + glob.glob(os.path.join(ROOT, 'src', '**', '*.css'), recursive=True) + glob.glob(os.path.join(ROOT, 'assets', 'icons', '*.svg')):
    chars |= set(open(f, encoding='utf-8').read())
# 英数字・記号・ひらがな・カタカナ・全角英数はすべて入れておく
chars |= {chr(c) for c in range(0x20, 0x7f)} | {chr(c) for c in range(0x3000, 0x3100)} | {chr(c) for c in range(0xff01, 0xff5f)} | set('×÷±°・…―─‐～←↑→↓')
chars = {c for c in chars if ord(c) >= 0x20}
txt = os.path.join(WORK, 'chars.txt')
open(txt, 'w', encoding='utf-8').write(''.join(sorted(chars)))
for w in ['Regular', 'Bold', 'Black']:
    src = os.path.join(WORK, 'MPLUSRounded1c-%s.ttf' % w)
    if not os.path.exists(src):
        subprocess.run(['curl', '-sfL', '-o', src, URL % w], check=True)
    out = os.path.join(OUT, 'MPLUSRounded1c-%s.subset.woff2' % w)
    # ヒンティングは外す。Windows の Chrome・Edge では、もとのヒンティングと gasp（版0・値2）のせいで、
    # 縦方向のなめらかさ（アンチエイリアス）が効かずに字がギザギザになるため
    subprocess.run(['pyftsubset', src, '--text-file=' + txt, '--flavor=woff2', '--layout-features=*', '--no-hinting',
                    '--output-file=' + out], check=True)
    # gasp を「どの大きさでもなめらかに」（版1・値15：グリッド合わせ・グレー・左右対称のグリッド合わせ・左右対称のなめらかさ）
    from fontTools.ttLib import TTFont, newTable
    f = TTFont(out); g = newTable('gasp'); g.version = 1; g.gaspRange = {65535: 0x0F}; f['gasp'] = g; f.flavor = 'woff2'; f.save(out)
print(len(chars), 'chars')
