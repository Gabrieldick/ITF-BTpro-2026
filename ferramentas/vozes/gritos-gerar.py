# Gera os gritos do parceiro (fora, dentro, minha, sua, comemoração) com o Chatterbox Multilingual (licença MIT, pip install chatterbox-tts).
# uso: python3 -I gritos-gerar.py <pasta> m,f 2   — a pasta tem ref-m.wav e ref-f.wav (vozes sintéticas do Kokoro) e a subpasta raw/. Depois: gritos-montar.py
import sys, time, torch, os
_l = torch.load; torch.load = lambda *a, **k: _l(*a, **{**k, 'map_location': 'cpu'})
import soundfile as sf
from chatterbox.mtl_tts import ChatterboxMultilingualTTS as C
P = {'fora-0': 'Fora!', 'fora-1': 'Fora, fora!', 'fora-2': 'Fora! Fora! Fora!', 'fora-3': 'Foraaaaaa!', 'fora-4': 'Deixa! Deixa!', 'fora-5': 'Fora! Deixa!',
 'dentro-0': 'Dentro!', 'dentro-1': 'Dentro! Dentro!', 'dentro-2': 'É boa!', 'dentro-3': 'É boa, é boa!', 'dentro-4': 'Boaaaaa!',
 'minha-0': 'Minha!', 'minha-1': 'Minha, minha!', 'minha-2': 'Eu! Eu!', 'minha-3': 'Eu, eu, eu!', 'minha-4': 'Minhaaaaa!',
 'sua-0': 'Sua!', 'sua-1': 'Sua, sua!', 'sua-2': 'Sua! Sua! Sua!', 'sua-3': 'Tu! Tu!', 'sua-4': 'Tu, tu, tu!', 'sua-5': 'Suaaaaa!', 'sua-6': 'Vai, vai, vai!', 'sua-7': 'Vai! Vai!',
 'ponto-0': 'Vamossss!', 'ponto-1': 'Vamos! Vamos!', 'elogio-0': 'Monstro!', 'elogio-1': 'Joga muito!', 'ponto-2': 'Boa demais!', 'ponto-3': 'Isso aí!', 'elogio-2': 'Que bola!', 'ponto-4': 'É isso! Vamos!', 'elogio-3': 'Monstro! Joga muito!', 'ponto-5': 'Aêêê, boa!'}
if __name__ == '__main__':
    out, vs, N = sys.argv[1], sys.argv[2].split(','), int(sys.argv[3]); torch.set_num_threads(4)
    t = time.time(); m = C.from_pretrained(device=torch.device('cpu')); print('modelo', round(time.time() - t), flush=True)
    for n in range(N):
        for v in vs:
            ex = [.9, 1.3, .7][n % 3]; m.prepare_conditionals(f'{out}/ref-{v}.wav', exaggeration=ex)
            for k, tx in P.items():
                f = f'{out}/raw/{v}-{k}-{n}.wav'
                if os.path.exists(f): continue
                t = time.time(); torch.manual_seed(100 * n + 7)
                a = m.generate(tx, language_id='pt', exaggeration=ex, cfg_weight=.35, temperature=.8)
                sf.write(f, a.squeeze().numpy(), m.sr); print(os.path.basename(f), round(a.shape[-1] / m.sr, 2), 's em', round(time.time() - t), flush=True)
    print('pronto', flush=True)
