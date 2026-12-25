#!/usr/bin/env python3
"""Gera em public/m/ as versões pequenas das texturas, do céu e da luz para telemóvel, e a lista src/core/leves.js.
    python3 tools/ficheiros_movel.py [filtro]      (precisa de Pillow, numpy e opencv; o carro é à parte: tools/modelo_movel.mjs)
Correr outra vez se mudar alguma coisa em public/assets. A qualidade de cada ficheiro é a menor que cumpre a PSNR pedida, medida depois de descodificar.
Mapas de dados (normais, rugosidade) não podem ir a cores: o WebP guarda a cor a metade da resolução e mistura os canais (18 dB no asfalto). Vão
os canais empilhados, uns por cima dos outros, numa imagem cinzenta; src/core/assets.js volta a juntá-los."""
import io, json, re, sys
from pathlib import Path
import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent; PUB = RAIZ / 'public'; LISTA = RAIZ / 'src/core/leves.js'
filtro = sys.argv[1] if len(sys.argv) > 1 else ''

def para_linear(a): a = a / 255; return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def para_srgb(a): return 255 * np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - .055)
def reduz(a, k): h, w = a.shape[:2]; return a.reshape(h // k, k, w // k, k, -1).mean((1, 3)) # média exata, como o nível seguinte de mipmap: continua a repetir sem costura
def psnr(a, b): return 10 * np.log10(255 ** 2 / max(1e-9, ((a.astype(float) - b) ** 2).mean()))

def comprime(im, alvo, q0, q1, **kw):
    """Menor qualidade entre q0 e q1 que chega à PSNR alvo."""
    ref = np.asarray(im)
    def tenta(q): b = io.BytesIO(); im.save(b, quality=q, **kw); b = b.getvalue(); return b, psnr(ref, np.asarray(Image.open(io.BytesIO(b)).convert(im.mode)))
    a, z = q0, q1
    while a < z:
        m = (a + z) // 2
        if tenta(m)[1] >= alvo: z = m
        else: a = m + 1
    return (*tenta(a), a)

WEBP = dict(format='WEBP', method=6)
def cor(f, lado, alvo=32, q0=60, q1=88):
    a = np.asarray(Image.open(f).convert('RGB')).astype(float); k = a.shape[1] // lado
    return 'webp', 0, comprime(Image.fromarray(np.uint8(np.clip(np.round(para_srgb(reduz(para_linear(a), k))), 0, 255))), alvo, q0, q1, use_sharp_yuv=True, **WEBP)
def dados(f, lado, canais=3, alvo=32, q0=55, q1=85):
    a = np.asarray(Image.open(f).convert('RGB')).astype(float); a = np.uint8(np.round(reduz(a, a.shape[1] // lado)))
    return 'webp', canais if canais > 1 else 0, comprime(Image.fromarray(np.vstack([a[..., c] for c in range(canais)])).convert('RGB'), alvo, q0, q1, **WEBP)
def casca(f, lado): # lida como textura normal: JPEG com a cor inteira (4:4:4)
    a = np.asarray(Image.open(f).convert('RGB')).astype(float); return 'jpg', 0, comprime(Image.fromarray(np.uint8(np.round(reduz(a, a.shape[1] // lado)))), 32, 70, 90, format='JPEG', subsampling=0, optimize=True, progressive=True)
def ganho(f): # expoentes do céu: sem perdas
    b = io.BytesIO(); Image.open(f).convert('RGB').save(b, format='WEBP', lossless=True, quality=100, method=6); return 'webp', 0, (b.getvalue(), 99, 100)
def luz(f, lado=512, teto=18):
    """HDR só para a luz: corta o sol ao mesmo valor que loadHDR (antes de reduzir) e apaga o hemisfério de baixo, que ninguém lê."""
    import cv2
    a = np.minimum(cv2.imread(str(f), cv2.IMREAD_UNCHANGED).astype(np.float64), teto); a = reduz(a, a.shape[1] // lado).astype(np.float32); a[a.shape[0] // 2 + 4:] = 0
    return 'hdr', 0, (cv2.imencode('.hdr', a)[1].tobytes(), 99, 0)

T = 'assets/textures/'; H = 'assets/hdri/'
# Tamanhos: os que o nível de gráficos 'movel' põe na gráfica; mais do que isso era descarregar para deitar fora.
REGRAS = [ # (expressão, o que fazer)
    (T + r'road/asfalto_[ab]_[dn]\.jpg', lambda f: dados(f, 512, 2, 35.5)), # só R e G são usados (ver asf em world/road/textures.js)
    (T + r'road/asfalto_macro_d\.jpg', lambda f: dados(f, 512, 1)), #           só R
    (T + r'road/\w+_n\.jpg', lambda f: dados(f, 256, 3, 34)), (T + r'road/\w+_h\.jpg', lambda f: dados(f, 512, 1)), (T + r'road/\w+_c\.jpg', lambda f: cor(f, 512, 32, 75)),
    (T + r'structures/\w+_n\.jpg', lambda f: dados(f, 256, 3, 35, 65)), (T + r'structures/\w+_c\.jpg', lambda f: cor(f, 512, 36, 75)), # pouco contraste: com 32 dB perdia o grão
    (T + r'nature/\w+\.jpg', lambda f: casca(f, 256)),
    (H + r'\w+_ceu\.jpg', lambda f: cor(f, 4096, 42, 80, 92)), (H + r'\w+_ganho\.png', ganho), (H + r'\w+\.hdr', luz),
]
antes = dict(re.findall(r"^  '([^']+)': (\[.*?\]),", LISTA.read_text(), re.M)) if LISTA.exists() else {}
novos, tot = {}, [0, 0]
for f in sorted(PUB.glob('assets/**/*.*')):
    p = f.relative_to(PUB).as_posix(); faz = next((g for r, g in REGRAS if re.fullmatch(r, p)), None)
    if not faz: continue
    if filtro and filtro not in p:
        if p in antes: novos[p] = antes[p]
        continue
    ext, canais, (b, db, q) = faz(f); s = PUB / 'm' / Path(p).relative_to('assets').with_suffix('.' + ext); s.parent.mkdir(parents=True, exist_ok=True); s.write_bytes(b)
    novos[p] = json.dumps([s.relative_to(PUB).as_posix(), canais]).replace('"', "'"); tot[0] += f.stat().st_size; tot[1] += len(b); print(f'{p:62s} {f.stat().st_size / 1024:7.0f} -> {len(b) / 1024:5.0f} KB  q{q} {db:.1f} dB', flush=True)
for p in antes: # o que não é deste guião (o carro) fica como estava
    if p not in novos and (PUB / p).exists(): novos[p] = antes[p]
LISTA.write_text('// Gerado por tools/ficheiros_movel.py e tools/modelo_movel.mjs. original: [versão pequena, canais empilhados (0 = imagem normal)]\nexport const LEVES = {\n' + ''.join(f"  '{k}': {v},\n" for k, v in sorted(novos.items())) + '};\n')
print(f'total {tot[0] / 1048576:.1f} -> {tot[1] / 1048576:.2f} MB')
