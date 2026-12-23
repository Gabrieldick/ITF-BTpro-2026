# Confere os gritos gerados (o reconhecedor de fala tem de ouvir a palavra), corta silêncios, dá peso de grito e grava em
# public/assets/voz/grito/<m|f>/ com o index.json. uso: python3 -I gritos-montar.py <pasta> <destino>   (pip install faster-whisper soundfile numpy; ffmpeg)
import sys, os, re, json, glob, subprocess, difflib, unicodedata, tempfile, ast
import numpy as np, soundfile as sf
from faster_whisper import WhisperModel
src, dst = sys.argv[1], sys.argv[2]
g = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gritos-gerar.py'), encoding='utf-8').read()
P = ast.literal_eval(re.search(r'^P = (\{.*?\})\nif', g, re.S | re.M).group(1))
W = WhisperModel('small', device='cpu', compute_type='int8')
def norm(s):
    s = unicodedata.normalize('NFD', s.lower()); s = re.sub(r'[^a-z ]', '', ''.join(c for c in s if unicodedata.category(c) != 'Mn'))
    return re.sub(r'(.)\1+', r'\1', s).strip()
def corta(a, sr):
    w = int(sr * .02); e = np.array([np.sqrt(np.mean(a[i:i + w] ** 2)) for i in range(0, len(a) - w, w)]); on = np.where(e > e.max() * .06)[0]
    return a[max(0, on[0] * w - int(.02 * sr)):min(len(a), (on[-1] + 1) * w + int(.08 * sr))]
idx = {}
for f in sorted(glob.glob(src + '/raw/*.wav')):
    v, cat, i, n = os.path.basename(f)[:-4].split('-'); k = cat + '-' + i
    if k not in P: continue
    a, sr = sf.read(f); a = corta(a, sr); d = len(a) / sr
    pad = np.concatenate([np.zeros(sr // 2), a, np.zeros(sr // 2)]); t = tempfile.mktemp(suffix='.wav'); sf.write(t, pad, sr)
    au = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', t, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout, np.float32)
    seg, _ = W.transcribe(au, language='pt', beam_size=5, condition_on_previous_text=False, initial_prompt='Gritos de jogo: fora, deixa, dentro, é boa, minha, eu, sua, tu, vai, vamos, monstro, joga muito.')
    ouvi = ' '.join(s.text for s in seg).strip(); a1, b1 = set(norm(P[k]).split()), set(norm(ouvi).split()); r = difflib.SequenceMatcher(None, norm(P[k]), norm(ouvi)).ratio()
    ok = bool(a1 & b1 or r > .7 and norm(ouvi)[:1] == norm(P[k])[:1]) and not (b1 - a1 and r < .6) and d < 2.6
    print('OK ' if ok else '-- ', v, k, n, f'{d:.2f}s', repr(P[k]), '→', repr(ouvi), round(r, 2), flush=True)
    if ok:
        os.makedirs(f'{dst}/{v}', exist_ok=True); nome = f'{k}-{n}'; sf.write(t, a, sr)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', t, '-af', 'highpass=f=120,acompressor=threshold=-22dB:ratio=4:attack=4:release=90:makeup=6,equalizer=f=2800:t=q:w=1:g=3,loudnorm=I=-14:TP=-1.5:LRA=7,afade=t=in:d=0.01', '-ar', '48000', '-ac', '1', '-c:a', 'libopus', '-b:a', '40k', f'{dst}/{v}/{nome}.ogg'], check=True)
        idx.setdefault(v, {}).setdefault(cat, []).append([nome, P[k]])
    os.unlink(t)
json.dump(idx, open(dst + '/index.json', 'w', encoding='utf-8'), ensure_ascii=False)
print({v: {c: len(x) for c, x in o.items()} for v, o in idx.items()})
