#!/usr/bin/env python3
"""Gera em public/p/ as versões comprimidas das texturas, do céu e da luz para o computador, e a lista src/core/fortes.js.
    nice -n 10 python3 tools/ficheiros_pc.py [filtro]      (precisa de Pillow com AVIF, numpy e opencv; correr antes tools/ficheiros_movel.py)
BASE é o que uma corrida precisa para a pista aparecer (reaproveita os pequenos de public/m); NITIDOS são as texturas da estrada no tamanho certo, que chegam depois.
Correr outra vez se mudar alguma coisa em public/assets ou public/m. O filtro é um pedaço do caminho e só refaz esses ficheiros; a lista faz-se sempre pelo que está no disco.
A qualidade de cada ficheiro é a menor que cumpre a PSNR pedida, medida depois de descodificar. Mapas de dados: canais empilhados numa imagem cinzenta, como em ficheiros_movel.py."""
import gzip, io, re, sys
from multiprocessing import Pool
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent; PUB = RAIZ / 'public'; LISTA = RAIZ / 'src/core/fortes.js'
PROCESSOS = 4 # um fio cada um: o portátil aquece
FOLGA, TETO = 6, 42 # dados: cada canal fica FOLGA dB acima de uma imagem lisa, ou com TETO dB (erro de 2 em 255). Só com a PSNR do conjunto, os canais de pouco contraste perdiam o grão todo

def reduz(a, k): h, w = a.shape[:2]; return a.reshape(h // k, k, w // k, k, -1).mean((1, 3)) # média exata, como o nível seguinte de mipmap: continua a repetir sem costura
def psnr(a, b): return 10 * np.log10(255 ** 2 / max(1e-9, ((a.astype(float) - b) ** 2).mean()))

def liso(a): return 10 * np.log10(255 ** 2 / max(1e-9, a.astype(float).var())) # PSNR de uma imagem toda da cor média
def comprime(im, alvo, q0=30, q1=98, canais=0, ref=None, **kw):
    """Menor qualidade entre q0 e q1 que chega à PSNR alvo: (bytes, PSNR, qualidade). canais: quantos vão empilhados; cada um tem também de guardar o seu grão."""
    ref = np.asarray(im) if ref is None else ref; partes = np.split(ref[..., 0], canais) if canais else []; minimo = [min(liso(c) + FOLGA, TETO) for c in partes]
    def tenta(q):
        b = io.BytesIO(); im.save(b, quality=q, **kw); b = b.getvalue(); d = np.asarray(Image.open(io.BytesIO(b)).convert(im.mode)); db = psnr(ref, d)
        return b, db, db >= alvo and all(psnr(c, e) >= m for c, e, m in zip(partes, np.split(d[..., 0], canais) if canais else [], minimo))
    a, z, feitos = q0, q1, {}
    while a < z:
        m = (a + z) // 2; feitos[m] = tenta(m)
        if feitos[m][2]: z = m
        else: a = m + 1
    b, db, bom = feitos.get(a) or tenta(a); return b, db, a, bom

AVIF = dict(format='AVIF', speed=6, max_threads=1) # com speed 4 demora sete vezes mais e o ficheiro fica quase igual
WEBP = dict(format='WEBP', method=6)
def le(f, lado): a = np.asarray(Image.open(f).convert('RGB')); k = a.shape[1] // lado; return a if k == 1 else np.uint8(np.round(reduz(a.astype(float), k)))
def dados(f, lado, canais, alvo, q0=30, q1=98, webp=False):
    a = le(f, lado); im = Image.fromarray(np.vstack([a[..., c] for c in range(canais)])).convert('RGB'); r = 'avif', comprime(im, alvo, q0, q1, canais, subsampling='4:0:0', **AVIF)
    if webp: w = 'webp', comprime(im, r[1][1] - .1, q0, 100, canais, **WEBP); r = w if w[1][3] and len(w[1][0]) < len(r[1][0]) else r
    return r
def cor(f, lado, alvo, q0=60, q1=98):
    a = le(f, lado); b = np.minimum(a, 254); b[..., 0::2] += 1; b[..., 1] = a[..., 1] # a passagem para YUV arredonda a cor sempre para baixo e tudo puxava para o verde: +1 no vermelho e no azul compensa
    return 'avif', comprime(Image.fromarray(b), alvo, q0, q1, ref=a, subsampling='4:4:4', **AVIF)
def luz(f, lado=1024, teto=18):
    """HDR só para a luz, como em ficheiros_movel.py mas maior: corta o sol antes de reduzir e apaga o hemisfério de baixo, que ninguém lê."""
    a = np.minimum(cv2.imread(str(f), cv2.IMREAD_UNCHANGED).astype(np.float64), teto); a = reduz(a, a.shape[1] // lado).astype(np.float32); a[a.shape[0] // 2 + 4:] = 0
    return 'hdr.gz', (gzip.compress(cv2.imencode('.hdr', a)[1].tobytes(), 9, mtime=0), 99, 0, True)

T = 'assets/textures/'; H = 'assets/hdri/'
# (expressão, lado, canais empilhados, sufixo, o que fazer). Lado 0: faz parte de BASE; os outros são NITIDOS desse tamanho.
REGRAS = [
    (T + r'road/asfalto_[ab]_[dn]\.jpg', 2048, 2, '', lambda f: dados(f, 2048, 2, 36.5, 44, 86)), # só R e G são usados (ver asf em world/road/textures.js)
    (T + r'road/asfalto_[ab]_[dn]\.jpg', 1024, 2, '_1k', lambda f: dados(f, 1024, 2, 36.5, 44, 86)), # dois jogadores
    (T + r'road/(relva|relva_brava|gravilha|rocha|betao)_n\.jpg', 1024, 3, '', lambda f: dados(f, 1024, 3, 36.5)),
    (T + r'road/\w+_h\.jpg', 1024, 0, '', lambda f: dados(f, 1024, 1, 36.5)), (T + r'road/\w+_c\.jpg', 1024, 0, '', lambda f: cor(f, 1024, 35)), # mínimo 60: abaixo disso a terra e a encosta mudavam de tom
    (T + r'road/asfalto_macro_d\.jpg', 0, 0, '', lambda f: dados(f, 1024, 1, 35.5)), # só R
    (T + r'structures/\w+_n\.jpg', 0, 3, '', lambda f: dados(f, 512, 3, 35, 64, webp=True)), # mínimo 64: abaixo disso o betão perdia as juntas e os furos
    (T + r'nature/\w+\.jpg', 0, 0, '', lambda f: cor(f, 512, 36)), # lida como textura normal
    # com 40 a 43 dB (qualidade 40 a 72) viam-se blocos e degraus no azul liso: 80 já guarda o grão que os esconde
    (H + r'\w+_ceu\.jpg', 0, 0, '', lambda f: cor(f, 8192, 40.5, 80, 95)), (H + r'\w+\.hdr', 0, 0, '', luz),
]
# O que BASE reaproveita de public/m, tal como está em leves.js
REUSO = [T + r'road/(?!asfalto_macro)\w+\.jpg', T + r'structures/\w+_c\.jpg', H + r'\w+_ganho\.png', r'assets/models/f1\.glb']

def destino(p, suf): return PUB / 'p' / Path(p).relative_to('assets').with_suffix('').with_name(Path(p).stem + suf)
def trabalho(t):
    p, i = t; _, lado, _, suf, faz = REGRAS[i]; ext, (b, db, q, bom) = faz(PUB / p); d = destino(p, suf); d.parent.mkdir(parents=True, exist_ok=True)
    for v in d.parent.glob(d.name + '.*'): v.unlink() # a extensão pode ter mudado
    s = d.with_name(d.name + '.' + ext); s.write_bytes(b); return p, lado, s.relative_to(PUB).as_posix(), len(b), db, q, bom

def lista():
    """Escreve fortes.js com o que existe em public/p e public/m."""
    leves = {k: (f, int(n)) for k, f, n in re.findall(r"^  '([^']+)': \['([^']+)', (\d+)\],", (RAIZ / 'src/core/leves.js').read_text(), re.M)}; base, nit, falta = {}, {}, []
    for p, v in leves.items():
        if any(re.fullmatch(r, p) for r in REUSO): base[p] = v
    for p in todos:
        for r, lado, canais, suf, _ in REGRAS:
            if not re.fullmatch(r, p): continue
            d = destino(p, suf); s = next(iter(sorted(d.parent.glob(d.name + '.*'))), None)
            if not s: falta.append(d.relative_to(PUB).as_posix()); continue
            v = (s.relative_to(PUB).as_posix(), canais)
            if lado: nit.setdefault(p, {})[lado] = v
            else: base[p] = v
    for p in base: # o ganho do céu tem de ser igual ao original, píxel a píxel
        if p.endswith('_ganho.png') and not np.array_equal(np.asarray(Image.open(PUB / p).convert('RGB')), np.asarray(Image.open(PUB / base[p][0]).convert('RGB'))): sys.exit(f'{base[p][0]} não é igual a {p}')
    um = lambda v: f"['{v[0]}', {v[1]}]"
    LISTA.write_text('// Gerado por tools/ficheiros_pc.py. original: [versão para o computador, canais empilhados (0 = imagem normal)]\n// BASE: o que uma corrida precisa para a pista aparecer. NITIDOS: as texturas da estrada por tamanho, que chegam depois.\nexport const BASE = {\n'
        + ''.join(f"  '{k}': {um(v)},\n" for k, v in sorted(base.items())) + '};\nexport const NITIDOS = {\n' + ''.join(f"  '{k}': {{ {', '.join(f'{n}: {um(x)}' for n, x in sorted(v.items(), reverse=True))} }},\n" for k, v in sorted(nit.items())) + '};\n')
    print(f'fortes.js: {len(base)} em BASE, {len(nit)} em NITIDOS' + (f'; por fazer: {len(falta)} ({", ".join(falta[:4])}...)' if falta else ''))

todos = sorted(f.relative_to(PUB).as_posix() for f in PUB.glob('assets/**/*.*'))
if __name__ == '__main__':
    filtro = sys.argv[1] if len(sys.argv) > 1 else ''
    fila = [(p, i) for p in todos if filtro in p for i, r in enumerate(REGRAS) if re.fullmatch(r[0], p)]
    with Pool(min(PROCESSOS, max(1, len(fila)))) as pool:
        for p, lado, s, n, db, q, bom in pool.imap(trabalho, fila, 1): print(f'{s:62s} {(PUB / p).stat().st_size / 1024:7.0f} -> {n / 1024:5.0f} KB  q{q} {db:.1f} dB{"" if bom else "  NÃO CHEGA AO PEDIDO"}', flush=True)
    lista()
