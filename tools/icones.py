#!/usr/bin/env python3
"""Ícones da app em public/icones, desenhados a partir do ícone de index.html (grelha de 32). python3 tools/icones.py"""
from pathlib import Path
from PIL import Image, ImageDraw
D = Path(__file__).resolve().parent.parent / 'public/icones'; D.mkdir(exist_ok=True); S = 8 # desenha 8x maior e reduz
FUNDO, V, BASE = '#0b0d10', [(5, 25), (16, 6), (27, 25), (22, 25), (16, 15), (10, 25)], (13, 25, 19, 27)
def icone(nome, lado, escala=1, cantos=True):
    """escala: tamanho do desenho; cantos: fundo arredondado com transparência (senão o fundo enche tudo e é o sistema que recorta)."""
    n = lado * S; im = Image.new('RGBA', (n, n), (0, 0, 0, 0) if cantos else FUNDO); d = ImageDraw.Draw(im); k = n / 32
    if cantos: d.rounded_rectangle((0, 0, n - 1, n - 1), 6 * k, fill=FUNDO)
    p = lambda x, y: (n / 2 + (x - 16) * k * escala, n / 2 + (y - 16.5) * k * escala) if escala != 1 else (x * k, y * k)
    d.polygon([p(*q) for q in V], fill='#ffffff'); d.rectangle((*p(*BASE[:2]), *[c - 1 for c in p(*BASE[2:])]), fill='#e4002b')
    im = im.resize((lado, lado), Image.LANCZOS); (im if cantos else im.convert('RGB')).save(D / nome, optimize=True)
icone('icone-192.png', 192); icone('icone-512.png', 512); icone('mascara-192.png', 192, .82, False); icone('mascara-512.png', 512, .82, False); icone('apple-180.png', 180, .95, False)
