# Monolugar de F1 original, gerado por código. Uso:
#   blender -b -t 10 -P tools/blender/f1.py -- [--sem-ao] [--amostras 96] [--saida ficheiro.glb] [--blend ficheiro.blend]
# Tudo é escrito em eixos do jogo (x = esquerda, y = cima, z = frente) e só convertido para Blender (x, -z, y) no fim.
import bpy, bmesh, math, sys, os, time
import numpy as np
from collections import defaultdict

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
RAIZ = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
def arg(n, d=None): return ARGS[ARGS.index(n) + 1] if n in ARGS else d
SAIDA = arg('--saida', os.path.join(RAIZ, 'public/assets/models/f1.glb'))
MATS = {'paint': (.6, .03, .05), 'carbon': (.03, .03, .035), 'tyre': (.02, .02, .02), 'rim': (.10, .10, .11), 'disc': (.12, .11, .1), 'metal': (.55, .55, .57), 'halo': (.04, .04, .045),
        'visor': (.02, .03, .05), 'helmet': (.8, .8, .75), 'suit': (.5, .05, .06), 'glove': (.05, .05, .06), 'rainlight': (.8, .02, .02), 'display': (.02, .05, .08), 'rubber': (.03, .03, .03), 'matte': (.018, .018, .02), 'blur': (.1, .1, .1), 'ground': (.2, .2, .2)}
RODAS = {'FL': (.845, 1.8, .305), 'FR': (-.845, 1.8, .305), 'RL': (.795, -1.8, .405), 'RR': (-.795, -1.8, .405)}
R = .36

# ---------------------------------------------------------------- matemática
def cspline(xk, yk, x):
    """Spline cúbica C2 natural; yk pode ter várias dimensões. xk pode ser decrescente."""
    xk = np.asarray(xk, float); yk = np.asarray(yk, float); x = np.atleast_1d(np.asarray(x, float))
    if xk[0] > xk[-1]: xk = xk[::-1]; yk = yk[::-1]
    sh = yk.shape[1:]; Y = yk.reshape(len(xk), -1); n = len(xk); h = np.diff(xk)
    A = np.eye(n); B = np.zeros_like(Y)
    for i in range(1, n - 1):
        A[i, i - 1], A[i, i], A[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        B[i] = 6 * ((Y[i + 1] - Y[i]) / h[i] - (Y[i] - Y[i - 1]) / h[i - 1])
    M = np.linalg.solve(A, B); i = np.clip(np.searchsorted(xk, x, side='right') - 1, 0, n - 2)
    a = (xk[i + 1] - x)[:, None]; b = (x - xk[i])[:, None]; hh = h[i][:, None]
    o = M[i] * a**3 / (6 * hh) + M[i + 1] * b**3 / (6 * hh) + (Y[i] / hh - M[i] * hh / 6) * a + (Y[i + 1] / hh - M[i + 1] * hh / 6) * b
    return o.reshape((len(x),) + sh)

def bbasis(K, n, deg=3):
    us = np.linspace(0, 1, n); kn = np.concatenate([np.zeros(deg), np.linspace(0, 1, K - deg + 1), np.ones(deg)])
    B = np.zeros((n, K + deg))
    for i in range(K + deg): B[:, i] = (us >= kn[i]) & (us < kn[i + 1])
    B[us >= 1, K - 1] = 1
    for d in range(1, deg + 1):
        nb = np.zeros((n, K + deg - d))
        for i in range(K + deg - d):
            a, b = kn[i + d] - kn[i], kn[i + d + 1] - kn[i + 1]
            if a > 0: nb[:, i] += (us - kn[i]) / a * B[:, i]
            if b > 0: nb[:, i] += (kn[i + d + 1] - us) / b * B[:, i + 1]
        B = nb
    return B

def smooth(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def segs(*s):
    """Junta troços (a, b, n) sem repetir os extremos."""
    o = [];
    for k, (a, b, n) in enumerate(s): o += list(np.linspace(a, b, max(2, n + 1)))[(0 if k == 0 else 1):]
    return np.array(o)

# ---------------------------------------------------------------- malhas
PARTS = defaultdict(list); LOD = 0; QS = (1.0, .385, .17)
def N(n, lo=2): return max(lo, int(round(n * QS[LOD])))

def grid(P, wrap=False, vwrap=False):
    P = np.asarray(P, float); nv, nu = P.shape[:2]; idx = np.arange(nv * nu).reshape(nv, nu)
    if wrap: idx = np.concatenate([idx, idx[:, :1]], 1)
    if vwrap: idx = np.concatenate([idx, idx[:1]], 0)
    return P.reshape(-1, 3), np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)

def join(*vf):
    V, F, o = [], [], 0
    for v, f in vf: V.append(v); F.append(f + o); o += len(v)
    return np.concatenate(V), np.concatenate(F)

def fan(ring):
    ring = np.asarray(ring, float); n = len(ring); i = np.arange(n); j = (i + 1) % n
    return np.vstack([ring, ring.mean(0)]), np.stack([i, j, np.full(n, n), np.full(n, n)], -1)

def loft(P, c0=True, c1=True):
    P = np.asarray(P, float); vf = [grid(P, wrap=True)]
    if c0: vf.append(fan(P[0]))
    if c1: vf.append(fan(P[-1]))
    return join(*vf)

def gnormal(P):
    du = np.gradient(P, axis=1); dv = np.gradient(P, axis=0); return unit(np.cross(du, dv))

def plate(P, t):
    """Superfície em grelha → sólido fechado com espessura t (escalar ou por vértice)."""
    P = np.asarray(P, float); n = gnormal(P); t = np.broadcast_to(np.asarray(t, float), P.shape[:2])[..., None]
    A, B = P + n * t / 2, P - n * t / 2; nv, nu = P.shape[:2]
    va, fa = grid(A); vb, fb = grid(B); o = len(va); idx = np.arange(nv * nu).reshape(nv, nu)
    rim = np.concatenate([idx[0, :], idx[1:, -1], idx[-1, -2::-1], idx[-2:0:-1, 0]]); r2 = np.roll(rim, -1)
    return np.concatenate([va, vb]), np.concatenate([fa, fb[:, ::-1] + o, np.stack([r2, rim, rim + o, r2 + o], -1)])

def add(node, mat, vf, mirror=False, inside=False, keep=False):
    V, F = vf; V = np.asarray(V, float); F = np.asarray(F, int)
    if not keep:
        a, b, c, d = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]], V[F[:, 3]]; n = np.cross(c - a, d - b); ctr = (a + b + c + d) / 4
        s = np.einsum('ij,ij->', n, ctr - ctr.mean(0))
        if (s < 0) != inside: F = F[:, ::-1]
    if mirror:
        W = V * np.array([-1, 1, 1]); G = F[:, ::-1]
        if mirror is True: V, F = join((V, F), (W, G))
        else: _push(mirror, mat, W, G)
    _push(node, mat, V, F)

def _push(node, mat, V, F):
    # solda por posição (centro do carro) e retira faces degeneradas
    k = np.round(V, 5); _, ix, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); G = []
    for f in inv[F]:
        g = [int(f[i]) for i in range(4) if f[i] != f[i - 1]]
        if len(g) >= 3 and len(set(g)) == len(g): G.append(g)
    PARTS[node].append((mat, V[ix], G))

def foil(n, t, m, te=.012):
    b = np.linspace(0, np.pi, n); u = (1 + np.cos(b)) / 2
    yt = 5 * t * (.2969 * np.sqrt(u) - .126 * u - .3516 * u**2 + .2843 * u**3 - .1036 * u**4) + te * u / 2; yc = -4 * m * u * (1 - u)
    return np.concatenate([np.stack([u, yc + yt], -1), np.stack([u, yc - yt], -1)[::-1][1:]])

BACK = np.array([0, 0, -1.])
def wframe(LE, pitch):
    T = np.gradient(LE, axis=0); T[:, 2] = 0; T = unit(T); Nn = np.cross(T, BACK); c, s = np.cos(pitch)[:, None], np.sin(pitch)[:, None]
    return BACK * c + Nn * s, Nn * c - BACK * s, Nn
def wing(LE, chord, pitch, t=.11, m=.05, n=9, te=.012, caps=True):
    LE = np.asarray(LE, float); S = len(LE); chord = np.broadcast_to(chord, S).astype(float); pitch = np.broadcast_to(pitch, S).astype(float); d, nr, _ = wframe(LE, pitch); f = foil(n, t, m, te)
    P = LE[:, None] + chord[:, None, None] * (f[None, :, :1] * d[:, None] + f[None, :, 1:] * nr[:, None]); return loft(P, caps and abs(LE[0][0]) > 1e-6, caps)

def tube(path, rx, ry=None, n=8, up=(0, 1, 0), caps=True, power=1.0):
    p = np.asarray(path, float); S = len(p); T = unit(np.gradient(p, axis=0)); side = np.zeros_like(T); up = np.asarray(up, float)
    s0 = np.cross(up, T[0]); s0 = s0 if np.linalg.norm(s0) > .15 else np.cross([0, 0, 1.], T[0]) if abs(T[0][2]) < .9 else np.cross([1., 0, 0], T[0]); side[0] = unit(s0)
    for i in range(1, S): side[i] = unit(side[i - 1] - T[i] * np.dot(side[i - 1], T[i])) # referencial sem torção
    u2 = np.cross(T, side); rx = np.broadcast_to(rx, S).astype(float); ry = rx if ry is None else np.broadcast_to(ry, S).astype(float); a = np.arange(n) * 2 * np.pi / n
    ca, sa = np.cos(a), np.sin(a); ca = np.sign(ca) * np.abs(ca)**power; sa = np.sign(sa) * np.abs(sa)**power
    return loft(p[:, None] + (rx[:, None] * ca)[..., None] * side[:, None] + (ry[:, None] * sa)[..., None] * u2[:, None], caps, caps)
def curve(pts, n): # caminho suave pelos pontos, parametrizado pelo comprimento
    p = np.asarray(pts, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); return cspline(s, p, np.linspace(0, s[-1], n))

def strut(a, b, chord, thick, n=6, chord2=None):
    a, b = np.asarray(a, float), np.asarray(b, float); T = unit(b - a); d = unit(BACK - T * np.dot(BACK, T)); nr = np.cross(T, d); f = foil(n, 1, 0, 0); f = np.stack([f[:, 0] - .38, f[:, 1]], -1)
    P = [q + c * f[:, :1] * d + (thick * (.8 if k else 1)) * f[:, 1:] * nr for k, (q, c) in enumerate(((a, chord), (b, chord2 or chord)))]; return loft(P)

def rev(prof, n, cx=0, cy=0, cz=0, a0=0, a1=2 * math.pi, side=1):
    p = np.asarray(prof, float); full = abs(a1 - a0 - 2 * math.pi) < 1e-6; a = a0 + np.arange(n + (0 if full else 1)) * (a1 - a0) / n
    P = np.stack([np.stack([np.full(len(a), cx + side * x), cy + r * np.cos(a), cz + r * np.sin(a)], -1) for r, x in p]); return grid(P, wrap=full)

def virado(vf, sx=1):
    v, f = vf; nx = np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]])[:, 0].sum(); return v, (f if nx * sx > 0 else f[:, ::-1])

def rbox(c, size, r=.004, M=None):
    s = np.asarray(size, float) / 2; r = min(r, s.min() * .9); vs = {}; V = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                for ax in range(3):
                    q = s - r; q = q.copy(); q[ax] = s[ax]; vs[(sx, sy, sz, ax)] = len(V); V.append(q * np.array([sx, sy, sz]))
    F = []; V = np.array(V)
    for ax in range(3):
        o = [a for a in range(3) if a != ax]
        for sg in (-1, 1):
            q = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)): k = [0, 0, 0]; k[ax] = sg; k[o[0]] = a; k[o[1]] = b; q.append(vs[(*k, ax)])
            F.append(q)
        for a in (-1, 1):
            for b in (-1, 1):
                k0 = [0, 0, 0]; k0[o[0]] = a; k0[o[1]] = b; k1 = list(k0); k0[ax] = -1; k1[ax] = 1
                F.append([vs[(*k0, o[0])], vs[(*k1, o[0])], vs[(*k1, o[1])], vs[(*k0, o[1])]])
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1): F.append([vs[(sx, sy, sz, 0)], vs[(sx, sy, sz, 1)], vs[(sx, sy, sz, 2)], vs[(sx, sy, sz, 2)]])
    F = np.array(F); a, b, cc, d = (V[F[:, i]] for i in range(4)); n = np.cross(cc - a, d - b); fl = np.einsum('ij,ij->i', n, (a + b + cc + d) / 4) < 0; F[fl] = F[fl][:, ::-1]
    if M is not None: V = V @ np.asarray(M).T
    return V + np.asarray(c, float), F

def rotx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def roty(a): c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rotz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def ellipsoid(c, r, nu, nv, M=None, f=None):
    th = np.linspace(0, np.pi, nv); ph = np.arange(nu) * 2 * np.pi / nu; D = np.stack([np.outer(np.sin(th), np.cos(ph)), np.outer(np.cos(th), np.ones(nu)), np.outer(np.sin(th), np.sin(ph))], -1)
    P = D * np.asarray(r); P = f(P, D) if f else P
    if M is not None: P = P @ np.asarray(M).T
    return grid(P + np.asarray(c), wrap=True)

# ---------------------------------------------------------------- carroçaria
# meia secção da célula, do topo (x=0) ao fundo (x=0): z → 8 pontos de controlo (x, y)
TUB = [
    (2.985, [(0, .224), (.040, .224), (.072, .219), (.086, .204), (.086, .184), (.070, .170), (.036, .164), (0, .164)]),
    (2.930, [(0, .262), (.055, .262), (.102, .254), (.120, .224), (.120, .186), (.100, .156), (.052, .144), (0, .144)]),
    (2.800, [(0, .310), (.062, .309), (.118, .298), (.140, .256), (.140, .202), (.118, .166), (.062, .150), (0, .150)]),
    (2.500, [(0, .398), (.068, .397), (.132, .383), (.158, .328), (.158, .258), (.132, .214), (.070, .196), (0, .196)]),
    (2.150, [(0, .505), (.078, .504), (.150, .488), (.180, .424), (.180, .332), (.153, .274), (.084, .250), (0, .250)]),
    (1.800, [(0, .598), (.092, .597), (.172, .580), (.208, .505), (.209, .385), (.180, .310), (.100, .282), (0, .282)]),
    (1.400, [(0, .643), (.104, .642), (.190, .625), (.232, .553), (.238, .410), (.210, .305), (.120, .266), (0, .266)]),
    (1.000, [(0, .668), (.128, .667), (.226, .651), (.272, .583), (.284, .420), (.258, .270), (.150, .200), (0, .195)]),
    (0.700, [(0, .676), (.146, .675), (.254, .665), (.303, .598), (.316, .420), (.292, .215), (.180, .120), (0, .115)]),
    (0.300, [(0, .684), (.160, .684), (.270, .672), (.322, .604), (.334, .420), (.318, .180), (.200, .080), (0, .072)]),
    (-.200, [(0, .706), (.160, .706), (.276, .690), (.326, .615), (.338, .420), (.330, .170), (.210, .070), (0, .060)]),
    (-.500, [(0, .690), (.140, .690), (.250, .665), (.300, .590), (.320, .400), (.320, .160), (.210, .070), (0, .060)]),
]
ZC, AC, WC = .255, .445, .250 # abertura do cockpit: centro, meio comprimento, meia largura
def abertura(th):
    z = ZC + AC * np.cos(th); w = WC * np.sin(th)**.72 * (1 - .13 * np.cos(th)); y = cspline([-.25, .05, .35, .70], [.708, .694, .676, .678], z); return z, w, y

def tub():
    zk = [s[0] for s in TUB]; C = np.array([s[1] for s in TUB]); th = np.linspace(0, np.pi, N(42, 7))
    zf = segs((2.985, 2.93, N(3, 1)), (2.93, 2.80, N(4, 1)), (2.80, ZC + AC, N(30, 5))); zr = np.linspace(ZC - AC, -.5, N(5, 2))[1:]
    zo, wo, yo = abertura(th); zs = np.concatenate([zf[:-1], zo, zr]); Ci = cspline(zk, C, zs); i0 = len(zf) - 1
    for k in range(len(th)):
        c = Ci[i0 + k]; w = max(wo[k], 0); f = float(smooth(0, .2, w)); b = c[2].copy(); c[0] = (w, c[0, 1] * (1 - f) + yo[k] * f); r1 = c[1, 0] / b[0]; c[1, 0] = w + (b[0] - w) * r1; c[1, 1] = c[1, 1] * (1 - f) + (yo[k] + .003) * f; c[2] -= np.array([.016, .002]) * f
    B = bbasis(8, N(28, 7)); P2 = np.einsum('ij,kjd->kid', B, Ci); P = np.concatenate([P2, np.broadcast_to(zs[:, None, None], P2.shape[:2] + (1,))], -1)
    P[zs > ZC + AC, 0, 0] = 0; P[zs < ZC - AC, 0, 0] = 0; P[:, -1, 0] = 0
    v, f = grid(P); tip = P[0]; add('chassis', 'paint', join((v, f), (np.vstack([tip, [0, .2, 2.992]]), np.array([[i, i + 1, len(tip), len(tip)] for i in range(len(tip) - 1)]))), mirror=True)
    # forro do cockpit
    E = np.stack([wo, yo, zo], -1); ins = np.stack([np.zeros_like(wo), np.zeros_like(wo), ZC - zo], -1); rows = [E]
    for (k, dy, dz) in ((.985, .004, .015), (.955, -.004, .035), (.93, -.05, .05), (.90, -.22, .07), (.72, -.42, .10), (0, -.46, .12)): rows.append(np.stack([wo * k, yo + dy, zo + ins[:, 2] * dz], -1))
    L = np.stack(rows, 1); add('chassis', 'matte', grid(L), mirror=True, inside=True)

# meia secção da tampa do motor, do topo à base
CAPA = [
    (-.190, [(0, .957), (.052, .957), (.112, .945), (.130, .885), (.124, .815), (.134, .750), (.200, .700), (.315, .655)]),
    (-.450, [(0, .934), (.047, .934), (.104, .919), (.126, .850), (.138, .770), (.176, .700), (.255, .640), (.360, .580)]),
    (-.800, [(0, .872), (.038, .871), (.086, .855), (.116, .785), (.148, .705), (.200, .628), (.285, .555), (.385, .480)]),
    (-1.200, [(0, .772), (.030, .771), (.068, .756), (.100, .690), (.136, .612), (.186, .530), (.255, .445), (.330, .350)]),
    (-1.600, [(0, .668), (.026, .667), (.058, .654), (.086, .598), (.114, .528), (.148, .448), (.186, .355), (.230, .260)]),
    (-1.900, [(0, .598), (.026, .597), (.056, .586), (.078, .540), (.092, .480), (.106, .415), (.122, .340), (.140, .270)]),
    (-2.040, [(0, .572), (.028, .571), (.056, .560), (.073, .520), (.080, .475), (.086, .425), (.092, .370), (.100, .320)]),
]
def capa():
    zk = [s[0] for s in CAPA]; C = np.array([s[1] for s in CAPA]); zs = segs((-.19, -.5, N(8, 2)), (-.5, -2.04, N(26, 5))); nu = N(25, 7)
    P2 = np.einsum('ij,kjd->kid', bbasis(8, nu), cspline(zk, C, zs)); P = np.concatenate([P2, np.broadcast_to(zs[:, None, None], P2.shape[:2] + (1,))], -1)
    P[..., 2] += (P[..., 1] - .9) * .22 * (1 - smooth(-.19, -.6, zs))[:, None] * -1 * -1 # lábio superior avançado
    P[:, 0, 0] = 0; add('chassis', 'paint', grid(P), mirror=True)
    # rebordo arredondado + entrada de ar
    S = P[0]; a = np.linspace(np.pi / 2, -np.pi / 2, nu); ov = np.stack([.103 * np.cos(a) * (1 + .10 * np.sin(a)), .874 + .064 * np.sin(a), np.zeros(nu)], -1); zf = lambda y: -.19 + (y - .9) * .22
    w = np.linspace(0, 1, nu)**.9; rows = [S]
    for t, dz in ((.06, .010), (.35, .016), (.8, .014), (1, .004)): q = S * (1 - t) + ov * t; q[:, 2] = zf(q[:, 1]) + dz; rows.append(q)
    for k, dz in ((.95, -.02), (.90, -.12), (.86, -.28)): q = ov.copy(); q[:, 0] *= k; q[:, 1] = .874 + (q[:, 1] - .874) * k; q[:, 2] = zf(q[:, 1]) + dz; rows.append(q)
    rr = np.stack(rows); rr[:, 0, 0] = 0; rr[1:, -1, 0] = 0; add('chassis', 'paint', grid(rr[:5]), mirror=True, keep=True); PARTS['chassis'].pop(); add('chassis', 'paint', _face(rr[:5]), mirror=True, keep=True)
    add('chassis', 'matte', _face(rr[4:]), mirror=True, keep=True); e = rr[-1]; add('chassis', 'matte', (np.vstack([e, [0, .874, e[:, 2].mean()]]), np.array([[i + 1, i, nu, nu] for i in range(nu - 1)])), mirror=True, keep=True)
    if LOD < 2: add('chassis', 'carbon', rbox((0, .874, -.24), (.007, .118, .06), .002)); add('chassis', 'carbon', rbox((0, .862, -.25), (.190, .006, .05), .002))
    e = P[-1].copy(); e[:, 2] += .012; e = np.concatenate([e, (e * [-1, 1, 1])[::-1][:-1]]); add('chassis', 'matte', _back(fan(e)), keep=True)
    # barbatana
    zb = np.linspace(-.72, -2.05, N(16, 4)); top = cspline([-.72, -1.1, -1.6, -2.05], [.886, .838, .765, .700], zb); base = cspline(zk, C[:, 0, 1], zb) - .02; vv = np.linspace(0, 1, 3)
    F = np.stack([np.stack([np.zeros_like(zb), base * (1 - t) + top * t, zb - .03 * t], -1) for t in vv], 1); add('chassis', 'paint', plate(F, np.array([.012, .008, .003])[None, :]))
def _face(rows): # faces viradas para a frente (+z) numa meia coroa x >= 0
    v, f = grid(rows); a, b, c, d = (v[f[:, i]] for i in range(4)); n = np.cross(c - a, d - b).sum(0); return v, (f if n[2] > 0 else f[:, ::-1])

# secção do sidepod: topo interior → ombro → lábio → undercut → chão
POD = [
    (.400, [(.20, .600), (.350, .606), (.510, .603), (.645, .590), (.700, .535), (.690, .440), (.600, .392), (.470, .372), (.370, .330), (.300, .260)]),
    (.180, [(.18, .618), (.350, .622), (.530, .617), (.685, .600), (.738, .530), (.722, .420), (.610, .350), (.465, .290), (.395, .150), (.400, .045)]),
    (-.200, [(.17, .618), (.335, .612), (.535, .602), (.700, .580), (.750, .500), (.728, .390), (.620, .300), (.490, .220), (.435, .110), (.460, .045)]),
    (-.600, [(.14, .600), (.310, .568), (.510, .538), (.680, .502), (.728, .425), (.706, .318), (.625, .222), (.535, .150), (.505, .088), (.535, .045)]),
    (-1.000, [(.12, .530), (.270, .474), (.450, .420), (.605, .366), (.655, .295), (.645, .210), (.605, .142), (.572, .100), (.565, .070), (.590, .045)]),
    (-1.350, [(.10, .430), (.210, .365), (.345, .292), (.470, .226), (.522, .172), (.532, .124), (.530, .092), (.530, .070), (.535, .055), (.550, .045)]),
    (-1.700, [(.07, .340), (.140, .285), (.225, .215), (.310, .160), (.360, .125), (.380, .105), (.390, .090), (.395, .080), (.400, .070), (.410, .060)]),
]
def pod_surf(zs, nu):
    zk = [s[0] for s in POD]; C = np.array([s[1] for s in POD]); P2 = np.einsum('ij,kjd->kid', bbasis(10, nu), cspline(zk, C, zs)); P = np.concatenate([P2, np.broadcast_to(np.asarray(zs)[:, None, None], P2.shape[:2] + (1,))], -1)
    k = (1 - smooth(.40, -.25, zs))[:, None]; P[..., 2] += k * (-.26 * np.clip(P[..., 0] - .32, 0, 1) + .34 * (P[..., 1] - .5)); return P
def sidepod():
    zs = segs((.40, .36, N(2, 1)), (.36, -.2, N(12, 3)), (-.2, -1.7, N(26, 5))); nu = N(34, 9); P = pod_surf(zs, nu); add('chassis', 'paint', grid(P), mirror=True); add('chassis', 'carbon', _back(fan(P[-1])), mirror=True, keep=True)
    S = P[0]; T = unit(np.gradient(S[:, :2], axis=0)); nn = np.stack([T[:, 1], -T[:, 0]], -1); c = S[:, :2].mean(0); nn *= np.sign(np.einsum('ij,ij->i', nn, c - S[:, :2]).mean())
    rows = [S]
    for o, dz in ((.004, .008), (.011, .009), (.017, .0), (.024, -.05), (.03, -.25)): rows.append(np.concatenate([S[:, :2] + nn * o, S[:, 2:] + dz], -1))
    rr = np.stack(rows); add('chassis', 'paint', _face(rr[:4]), mirror=True, keep=True); add('chassis', 'matte', grid(rr[3:]), mirror=True, inside=True); add('chassis', 'matte', fan(rr[-1]), mirror=True)
    if LOD == 0: # guelras no topo + barra divisória na entrada
        for i in range(7):
            z = -.36 - i * .062; q = pod_surf(np.array([z, z - .012, z - .034]), 60)[:, 10:22]; n = gnormal(q); n *= np.sign(n[..., 1:2]); h = np.array([.0015, .009, .0015])[:, None, None]; add('chassis', 'matte' if i % 1 else 'carbon', grid(q + n * h), mirror=True, keep=False)
        add('chassis', 'carbon', strut((.31, .50, .37), (.70, .505, .27), .05, .012), mirror=True)

# ---------------------------------------------------------------- fundo e difusor
def borda(z): return cspline([1.0, .95, .85, .70, .50, .25, 0, -.6, -1.0, -1.22, -1.36, -1.46, -1.6], [.36, .46, .585, .69, .765, .795, .80, .80, .79, .745, .64, .565, .545], z)
def fundo():
    zs = segs((1.0, .4, N(12, 4)), (.4, -1.15, N(10, 3)), (-1.15, -1.6, N(9, 3))); u = np.linspace(0, 1, N(13, 4)); e = borda(zs); x = .14 + (e[:, None] - .14) * u
    y = .046 + .175 * smooth(.38, 1.0, zs)[:, None] * (1 - .45 * u**2); P = np.stack([x, y, np.broadcast_to(zs[:, None], x.shape)], -1); add('chassis', 'carbon', plate(P, .014), mirror=True)
    add('chassis', 'matte', rbox((0, .036, -.35), (.29, .014, 2.6), .004))
    if LOD == 2: return
    for x0, x1, h in ((.36, .43, .2), (.47, .57, .19), (.565, .69, .17)): # aletas sob a entrada do fundo
        s = np.linspace(0, 1, N(8, 3)); xx = x0 + (x1 - x0) * s**1.5; zz = .925 - .52 * s - (x0 - .36) * .55; yt = .046 + .175 * smooth(.38, 1.0, zz) * (1 - .45 * (xx / np.maximum(borda(zz), xx))**2); P = np.stack([np.stack([xx, .045 + .03 * (1 - s)**2 + (yt - .045 - .03 * (1 - s)**2) * t, zz - .05 * (1 - t)], -1) for t in (0, .5, 1)], 1); add('chassis', 'carbon', plate(P, .006), mirror=True)
    # asa da borda do fundo e aletas pequenas
    zz = segs((.30, -1.02, N(20, 5))); s = (.30 - zz) / 1.32; w = .062 * np.sin(np.pi * np.clip(s, .02, .98))**.4; P = np.stack([np.stack([borda(zz) - .012 - w * (1 - t), .058 + .034 * np.sin(np.pi * s)**.6 * (1 - t)**1.3 + .004, zz], -1) for t in np.linspace(0, 1, 4)], 1); add('chassis', 'carbon', plate(P, .006), mirror=True)
    if LOD == 0:
        for z in (.12, -.18, -.48, -.78): add('chassis', 'carbon', rbox((.742, .072, z), (.004, .045, .07), .001, roty(.12)), mirror=True)
        s = np.linspace(0, 1, 9); P = np.stack([np.stack([.70 + .075 * s**1.4, np.interp(s, [0, 1], [.13, .06]) * t + .052 * (1 - t), .74 - .62 * s], -1) for t in (0, .5, 1)], 1); add('chassis', 'carbon', plate(P, .006), mirror=True)

def difusor():
    zs = segs((-1.42, -2.16, N(14, 4))); s = (-1.42 - zs) / .74; h = .046 + .272 * (s**1.35 * (1.25 - .25 * s)); nu = N(20, 7); B = bbasis(7, nu); Pt = []
    for z, hh, t in zip(zs, h, s):
        w = .535 - .012 * t; r = .13 * t + .01; c = np.array([(0, hh * .97), (.18, hh * .98), (w - r * 1.5, hh), (w - r * .25, hh * .99), (w, max(hh - r * .6, .05)), (w + .002, .06 + .04 * t), (w + .002, .05)]); q = B @ c; Pt.append(np.concatenate([q, np.full((nu, 1), z)], -1))
    P = np.array(Pt); P[:, 0, 0] = 0; add('chassis', 'carbon', plate(P, .010), mirror=True)
    e = P[-1]; g = np.stack([e + [0, 0, .004], e + [0, .016, -.004]]); n = unit(np.stack([-np.gradient(e[:, 1]), np.gradient(e[:, 0]), np.zeros(nu)], -1)); g = np.stack([e + n * .002, e + n * .022 + [0, 0, -.008]]); add('chassis', 'carbon', plate(g, .005), mirror=True)
    for x, zz, k in ((.16, -1.62, 1), (.33, -1.58, 1.0)):
        z2 = np.linspace(zz, -2.13, N(8, 3)); s2 = (-1.42 - z2) / .74; hh = .046 + .272 * (s2**1.35 * (1.25 - .25 * s2)); xx = x + .035 * (z2 - zz) / (-2.13 - zz) * k; lo = np.maximum(.05, hh - .135 * np.sin(np.pi * np.clip((s2 - s2[0]) / (1.12 - s2[0]), .1, 1) * .62)); q = np.stack([np.stack([xx, lo * (1 - t) + hh * t, z2], -1) for t in (0, .5, 1)], 1); add('chassis', 'carbon', plate(q, .007), mirror=True)
    # caixa de velocidades / estrutura de impacto
    zz = np.array([-1.35, -1.7, -1.95, -2.10, -2.30, -2.42, -2.435]); w = [.20, .135, .095, .062, .050, .044, .036]; yc = [.24, .27, .32, .365, .385, .39, .39]; hh = [.17, .16, .13, .075, .058, .052, .044]; a = np.arange(N(16, 6)) * 2 * np.pi / N(16, 6); sq = lambda v: np.sign(v) * np.abs(v)**.55
    add('chassis', 'carbon', loft(np.stack([np.stack([W * sq(np.cos(a)), Y + H * sq(np.sin(a)), np.full(len(a), Z)], -1) for Z, W, Y, H in zip(zz, w, yc, hh)])))
    add('chassis', 'rainlight', rbox((0, .392, -2.438), (.050, .072, .014), .004))
    # escape
    n = N(20, 8); add('chassis', 'metal', rev_z([(.052, -1.90), (.056, -2.10), (.058, -2.128), (.053, -2.130), (.049, -2.10), (.046, -1.95)], n, 0, .505)); add('chassis', 'matte', fan(np.stack([.046 * np.cos(np.arange(n) * 2 * np.pi / n), .505 + .046 * np.sin(np.arange(n) * 2 * np.pi / n), np.full(n, -1.96)], -1)), keep=True)
def rev_z(prof, n, cx, cy):
    a = np.arange(n) * 2 * np.pi / n; return grid(np.stack([np.stack([cx + r * np.cos(a), cy + r * np.sin(a), np.full(n, z)], -1) for r, z in prof]), wrap=True)

# ---------------------------------------------------------------- asas
def asa_dianteira():
    x = [0, .10, .22, .36, .50, .65, .785, .872, .920, .944, .953]; y = [.150, .140, .114, .090, .080, .081, .090, .105, .134, .180, .232]; z = [2.985, 2.977, 2.955, 2.925, 2.895, 2.866, 2.840, 2.822, 2.810, 2.800, 2.790]
    p = np.array([x, y, z]).T; s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))]); L = s[-1]; ns = N(30, 7); S = np.linspace(0, L, ns); LE = cspline(s, p, S); f = S / L
    ch = cspline([0, .3, .7, 1], [.175, .19, .18, .11], f); pit = np.radians(cspline([0, .4, .8, 1], [4, 8, 9, 6], f)); nf = N(9, 4)
    specs = [(.118, .118, .110, .070, 19), (.104, .108, .098, .060, 31), (.092, .100, .088, .050, 42)]
    add('chassis', 'carbon', wing(LE, ch, pit, .085, .045, nf, .014, True), mirror=True); d, nr, Nn = wframe(LE, pit); TE = LE + d * ch[:, None]
    i0 = int(np.searchsorted(LE[:, 0], .085)); 
    for k, (c0, c1, c2, c3, pp) in enumerate(specs):
        cc = cspline([0, .35, .75, 1], [c0, c1, c2, c3], f); pt = np.radians(cspline([0, .45, .85, 1], [pp * .92, pp, pp * .86, pp * .45], f)); LE2 = TE + Nn * (.013 + .001 * k) - BACK * .017
        add('chassis', 'paint' if k else 'carbon', wing(LE2[i0:], cc[i0:], pt[i0:], .10, .07, nf, .016), mirror=True); d2, _, _ = wframe(LE2, pt); TE = LE2 + d2 * cc[:, None]
    # placa lateral curva (outwash)
    v = np.linspace(0, 1, N(12, 4)); u = np.linspace(0, 1, N(14, 4)); yy = .066 + (.335 - .066) * v; xb = cspline([0, .12, .35, .7, 1], [.950, .974, .985, .984, .972], v); zf = cspline([0, .15, .45, 1], [2.800, 2.835, 2.80, 2.655], v); zr = cspline([0, .3, 1], [2.47, 2.440, 2.435], v)
    P = np.stack([np.stack([xb - .040 * (1 - t)**2.2 * (.4 + .6 * v) + .006 * t, yy + .0 * t, zf + (zr - zf) * t], -1) for t in u], 1); tt = .010 * np.sin(np.pi * np.clip(u, .05, .97))**.5 + .002; add('chassis', 'paint', plate(P, tt[None, :]), mirror=True)
    if LOD < 2: # patim inferior e aleta
        P = np.stack([np.stack([np.full(6, .915 + .06 * t) + .02 * np.linspace(0, 1, 6), .066 - .012 * np.sin(np.pi * t) * np.ones(6), np.linspace(2.80, 2.46, 6)], -1) for t in np.linspace(0, 1, 4)], 1); add('chassis', 'carbon', plate(P, .006), mirror=True)

TRAS_Z = -2.135
def asa_traseira():
    x = np.array([0, .12, .25, .36, .43, .490]); y = np.array([.792, .797, .812, .828, .836, .842]); ns = N(18, 5); X = np.linspace(0, .490, ns); LE = np.stack([X, cspline(x, y, X), TRAS_Z + .0 * X], -1); ch = cspline([0, .25, .49], [.262, .256, .238], X); pit = np.radians(cspline([0, .25, .49], [13, 11, 8], X)); nf = N(10, 4)
    add('chassis', 'carbon', wing(LE, ch, pit, .105, .07, nf, .012), mirror=True); d, nr, Nn = wframe(LE, pit); TE = LE + d * ch[:, None]
    F = TE + Nn * .016 - BACK * .018; m = X <= .4705; F = F[m]; cf = cspline([0, .25, .49], [.142, .138, .130], X)[m]; pf = np.radians(cspline([0, .25, .49], [40, 37, 33], X))[m]
    add('drs_flap', 'paint', wing(F, cf, pf, .11, .06, nf, .014), mirror=True); d2, _, _ = wframe(F, pf); global CHARNEIRA; CHARNEIRA = tuple((F + d2 * cf[:, None])[0] * [0, 1, 1] + [0, .002, .012])
    # placas laterais arredondadas até ao difusor
    K = [(.440, .962, -2.23, -2.490), (.474, .958, -2.19, -2.497), (.496, .938, -2.15, -2.500), (.5045, .890, -2.125, -2.500), (.505, .780, -2.13, -2.500), (.500, .660, -2.225, -2.488), (.488, .540, -2.255, -2.455), (.476, .440, -2.18, -2.405), (.482, .340, -2.05, -2.315), (.505, .245, -1.95, -2.215)]
    K = np.array(K); Kp = curve(K, N(30, 9)); u = np.linspace(0, 1, N(8, 3)); P = np.stack([np.stack([Kp[:, 0], Kp[:, 1], Kp[:, 2] + (Kp[:, 3] - Kp[:, 2]) * t], -1) for t in u], 1); tt = .011 * np.sin(np.pi * np.clip(u, .06, .95))**.6 + .002; add('chassis', 'paint', plate(P, tt[None, :]), mirror=True)
    if LOD < 2: # luz de chuva nas placas
        q = Kp[(Kp[:, 1] < .86) & (Kp[:, 1] > .62)]; P = np.stack([np.stack([q[:, 0] + dx, q[:, 1], q[:, 3] - .002], -1) for dx in (-.004, .004)], 1); add('chassis', 'rainlight', plate(P, .006), mirror=True)
    # beam wing em dois elementos
    for (yy, zz, c, p) in ((.405, -2.10, .15, 14), (.452, -2.215, .13, 32)):
        X2 = np.linspace(0, .471, N(14, 4)); L2 = np.stack([X2, yy + .018 * np.sin(np.pi * X2 / .5)**2 - .012 * (X2 / .48)**4, zz - .02 * (X2 / .48)], -1); add('chassis', 'carbon', wing(L2, c, math.radians(p), .11, .08, N(8, 4)), mirror=True)
    # pilares pescoço de cisne + atuador
    for sx in (1,):
        p = curve([(.062, .40, -2.24), (.062, .55, -2.185), (.062, .70, -2.12), (.062, .825, -2.085), (.062, .872, -2.135), (.062, .862, -2.215)], N(18, 7)); T = unit(np.gradient(p, axis=0)); q = np.cross(T, [1, 0, 0]); w = np.interp(np.linspace(0, 1, len(p)), [0, .5, .8, 1], [.055, .032, .026, .020]); P = np.stack([p + q * (w * k)[:, None] for k in (-1, -.4, .4, 1)], 1); add('chassis', 'carbon', plate(P, np.array([.003, .012, .012, .003])[None, :]), mirror=True)
    if LOD < 2: p = np.array([(0, .858, -2.16), (0, .868, -2.18), (0, .876, -2.24), (0, .888, -2.33), (0, .905, -2.38), (0, .91, -2.39)]); add('chassis', 'carbon', tube(p, [.004, .014, .019, .018, .012, .004], [.004, .016, .022, .020, .012, .003], N(10, 6)))

# ---------------------------------------------------------------- halo, capacete, piloto, volante
def halo():
    pts = [(0, .838, .742), (.045, .842, .715), (.120, .848, .615), (.196, .852, .470), (.250, .850, .290), (.281, .842, .100), (.287, .822, -.070), (.284, .782, -.195), (.279, .715, -.290), (.272, .640, -.365)]
    p = curve(pts, N(26, 9)); p[0, 0] = 0; r = np.interp(np.linspace(0, 1, len(p)), [0, .1, .75, .9, 1], [.0225, .0215, .0235, .030, .042]); add('chassis', 'halo', tube(p, r * 1.05, r * .82, N(12, 5), caps=False), mirror=True)
    q = curve([(0, .650, .785), (0, .720, .766), (0, .790, .750), (0, .838, .735)], N(8, 3)); n = N(12, 6); a = np.arange(n) * 2 * np.pi / n; sec = np.stack([np.cos(a) * .0115, np.sin(a) * .036], -1); s = np.array([1.5, 1.0, 1.0, 1.15]); ss = np.interp(np.linspace(0, 1, len(q)), [0, .3, .7, 1], s)
    add('chassis', 'halo', loft(np.stack([np.stack([c[0] + sec[:, 0] * k, np.full(n, c[1]), c[2] + sec[:, 1] * k], -1) for c, k in zip(q, ss)])))
    if LOD == 0: # aletas do halo
        for k in (0,): add('chassis', 'halo', wing(np.stack([np.linspace(.165, .262, 6), np.linspace(.871, .869, 6), np.linspace(.53, .24, 6)], -1), .035, .15, .12, .03, 5), mirror=True)

HEL = (0, .742, .100)
def capacete():
    nu, nv = N(36, 10), N(24, 7)
    def f(P, D): # queixo projetado e nuca descaída
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; lo = np.clip(-D[..., 1], 0, 1); fr = np.clip(D[..., 2], 0, 1); return np.stack([x * (1 - .20 * lo**1.5) * (1 - .06 * fr**2), y - .012 * lo, z * (1 - .16 * lo) + .026 * lo**.8 * fr], -1)
    add('helmet', 'helmet', ellipsoid(HEL, (.124, .132, .150), nu, nv, f=f))
    a = np.linspace(-1.30, 1.30, N(20, 7)); b = np.linspace(-.24, .42, N(8, 3)); D = np.stack([np.outer(np.cos(b), np.sin(a)), np.outer(np.sin(b), np.ones_like(a)), np.outer(np.cos(b), np.cos(a))], -1); P = f(D * np.array([.124, .132, .150]) * 1.022, D); add('helmet', 'visor', plate(P + np.array(HEL), .004))
    if LOD < 2: add('helmet', 'helmet', plate(np.stack([np.stack([.05 * np.sin(np.linspace(-1, 1, 7)) * k, np.full(7, HEL[1] + .134 + .008 * (1 - k)), HEL[2] - .06 - .05 * (1 - k) + .01 * np.cos(np.linspace(-1, 1, 7))], -1) for k in (1, .8)], 0), .004))

VOL, INC = (0, .566, .605), math.radians(-24)
def volante_M(): return rotx(-INC) # face virada para o piloto (-z) e ligeiramente para cima
def volante():
    if LOD: return
    M = volante_M(); c = np.array(VOL); g = lambda p: np.asarray(p) @ M.T + c
    # corpo: contorno achatado com cantos cortados
    a = np.linspace(0, 2 * np.pi, 41)[:-1]; o = np.stack([.112 * np.sign(np.cos(a)) * np.abs(np.cos(a))**.55, .066 * np.sign(np.sin(a)) * np.abs(np.sin(a))**.6 + .004 * np.cos(2 * a)], -1); rows = [np.concatenate([o * k, np.full((40, 1), z)], -1) for k, z in ((.0, -.016), (.93, -.016), (1, -.010), (1, .012), (.9, .02), (0, .024))]; add('steering_wheel', 'carbon', (lambda vf: (g(vf[0]), vf[1]))(grid(np.stack(rows), wrap=True)))
    for sx in (1, -1): # punhos
        p = np.array([(.098, .070, .004), (.122, .062, -.004), (.136, .035, -.010), (.139, 0, -.011), (.134, -.035, -.008), (.118, -.066, .002), (.092, -.074, .006)]) * [sx, 1, 1]; add('steering_wheel', 'rubber', (lambda vf: (g(vf[0]), vf[1]))(tube(curve(p, 14), .0165, .0135, 10, up=(0, 0, 1))))
        for y, r in ((.030, .0055), (.012, .0055), (-.006, .0055)): add('steering_wheel', 'paint' if y > .02 else 'metal', (lambda vf: (g(vf[0]), vf[1]))(rev_z([(0, -.024), (r * .8, -.024), (r, -.021), (r, -.014)], 10, sx * .088, y)))
        add('steering_wheel', 'metal', (lambda vf: (g(vf[0]), vf[1]))(rev_z([(0, -.030), (.010, -.030), (.0115, -.026), (.0125, -.014)], 14, sx * .045, -.046)))
        P = np.stack([np.stack([np.linspace(.060, .125, 5) * sx, np.full(5, y), np.linspace(.030, .040, 5)], -1) for y in (.045, .0, -.03)]); add('steering_wheel', 'carbon', (lambda vf: (g(vf[0]), vf[1]))(plate(P, .003)))
    add('steering_wheel', 'metal', (lambda vf: (g(vf[0]), vf[1]))(rev_z([(0, -.030), (.012, -.030), (.0135, -.026), (.0145, -.014)], 14, 0, -.050)))
    # ecrã com UV 0..1 (u para a direita do piloto, v para cima)
    w, h = .058, .034; V = g(np.array([(w, -h + .008, -.0185), (-w, -h + .008, -.0185), (-w, h + .008, -.0185), (w, h + .008, -.0185)])); add('steering_wheel', 'display', (V, np.array([[0, 1, 2, 3]])), keep=True)
    add('steering_wheel', 'matte', (lambda vf: (g(vf[0]), vf[1]))(rbox((0, .008, -.0125), (w * 2 + .012, h * 2 + .010, .010), .003)))
    add('steering_wheel', 'carbon', tube(np.array([g((0, 0, .02)), g((0, 0, .16))]), .02, n=10))
    for sx in (1, -1): # luvas: palma, dedos, polegar e punho
        W = lambda p: g(np.asarray(p) * [sx, 1, 1]); v, f = ellipsoid((.160, -.006, -.020), (.021, .046, .030), 16, 12, M=rotz(-.10)); add('steering_wheel', 'glove', (W(v), f))
        for j in range(4): y = .033 - .021 * j; r = (.0112, .0118, .0115, .0102)[j]; add('steering_wheel', 'glove', tube(curve(np.array([W((.163, y, -.030)), W((.174, y - .001, -.008)), W((.168, y - .002, .016)), W((.146, y - .003, .026)), W((.124, y - .004, .014))]), 10), r * np.array([.75, .98, 1.05, 1, .98, 1.0, .96, .94, .85, .55]), n=9))
        add('steering_wheel', 'glove', tube(curve(np.array([W((.156, .010, -.036)), W((.146, .034, -.038)), W((.128, .050, -.030)), W((.112, .055, -.022))]), 9), [.013, .0145, .0145, .0135, .0125, .012, .0115, .010, .006], n=9))
        add('steering_wheel', 'glove', tube(curve(np.array([W((.158, -.030, -.026)), W((.152, -.056, -.040)), W((.146, -.082, -.062))]), 8), [.022, .025, .026, .026, .0275, .030, .0315, .031], [.027, .028, .028, .0275, .0285, .0305, .0315, .031], n=14))

def piloto():
    zs = np.array([.62, .59, .52, .42, .32]); n = N(20, 8); a = np.arange(n) * 2 * np.pi / n; sq = lambda v, p=.8: np.sign(v) * np.abs(v)**p
    add('driver', 'suit', loft(np.stack([np.stack([w * sq(np.cos(a)), np.full(n, y) - .05 * np.abs(np.cos(a))**2 * (y > .5), z + d * sq(np.sin(a))], -1) for y, w, d, z in ((.665, .055, .055, .07), (.635, .10, .075, .06), (.600, .195, .095, .05), (.52, .215, .115, .05), (.38, .20, .12, .08), (.26, .18, .12, .12))])))
    if LOD == 2: return
    for sx in (1, -1): # HANS
        add('driver', 'matte', tube(curve(np.array([(sx * .05, .655, -.045), (sx * .085, .650, .01), (sx * .095, .610, .11), (sx * .092, .54, .17)]), N(10, 4)), .022, .010, N(8, 5)))
    M = volante_M(); c = np.array(VOL)
    for sx in (1, -1):
        pulso = np.array([sx * .147, -.078, -.058]) @ M.T + c
        add('driver_arms', 'suit', tube(curve(np.array([(sx * .185, .575, .07), (sx * .235, .512, .17), (sx * .243, .452, .31), (sx * .205, .455, .43), pulso]), N(16, 6)), np.interp(np.linspace(0, 1, N(16, 6)), [0, .5, .8, 1], [.060, .050, .040, .032]), n=N(12, 6)))
    # encosto em U
    p = curve([(.236, .690, .300), (.238, .704, .180), (.232, .714, .040), (.205, .722, -.075), (.130, .726, -.150), (0, .728, -.172)], N(16, 6)); p[-1, 0] = 0; add('chassis', 'matte', tube(p, np.interp(np.linspace(0, 1, len(p)), [0, .3, 1], [.012, .030, .045]), np.interp(np.linspace(0, 1, len(p)), [0, .3, 1], [.010, .032, .034]), N(12, 6), power=.7, caps=False), mirror=True)

# ---------------------------------------------------------------- rodas e suspensão
def roda(nome, espelho):
    x, z, w = RODAS[nome]; h = w / 2; nt = N(64, 12); node, alt = 'wheel_' + nome, 'wheel_' + espelho
    prof = [(.234, -h + .020), (.246, -h + .010), (.268, -h + .003), (.295, -h), (.320, -h + .003), (.338, -h + .012), (.350, -h + .026), (.3565, -h + .046), (.359, -h + .080), (.360, -h * .3), (.360, 0)] if LOD < 2 else [(.234, -h + .015), (.300, -h), (.348, -h + .022), (.360, -h + .07)]
    if LOD == 1: prof = prof[::2] + [prof[-1]]
    prof = prof + [(r, -q) for r, q in prof[::-1] if q < -1e-9]; add(node, 'tyre', rev(prof, nt, x, R, z), mirror=alt)
    if LOD == 2:
        for q in (h, -h): add(node, 'rim', virado(rev([(0, q * .82), (.237, q * .90)], nt, x, R, z), q), mirror=alt, keep=True)
        return
    face = h - .018 # jante: cano, aba, raios e porca
    add(node, 'rim', rev([(.236, h - .020), (.238, h - .012), (.232, h - .009), (.226, h - .018), (.219, h - .040), (.216, 0), (.219, -h + .03), (.230, -h + .015), (.238, -h + .016)], nt // (2 if LOD else 1), x, R, z), mirror=alt, inside=True)
    if LOD < 2:
        nr = 10; ra = .170; raios, ba = 'spokes_' + nome, 'spokes_' + espelho
        add(node, 'rim', virado(rev([(.2345, h - .008), (.2325, h - .004), (.226, face + .008), (.212, face + .003), (.192, face - .002), (ra + .004, face - .007), (ra, face - .011), (ra - .001, face - .026)], nt, x, R, z)), mirror=alt, keep=True)
        for i in range(nr):
            for off in ((-.085, .085) if LOD == 0 else (0,)):
                a = 2 * np.pi * i / nr; r = np.linspace(.040, ra + .008, 6 if LOD == 0 else 3); s = (r - .040) / (ra - .032); an = a + off * (s**1.3) * 1.75; xx = face - .046 + .030 * s**1.5; hw = np.interp(s, [0, .3, 1], [.012, .0085, .014]) * (1 if LOD == 0 else 1.8); ring = []
                for rr, aa, xi, ww in zip(r, an, xx, hw):
                    e = np.array([0, math.cos(aa), math.sin(aa)]); t = np.array([0, -math.sin(aa), math.cos(aa)]); cc = np.array([x + xi, R, z]) + e * rr; ring.append([cc + t * ww + [-.010, 0, 0], cc + t * ww * .8 + [.003, 0, 0], cc - t * ww * .8 + [.003, 0, 0], cc - t * ww + [-.010, 0, 0]])
                add(raios, 'rim', loft(np.array(ring)), mirror=ba)
        add('blur_' + nome, 'blur', virado(rev([(.040, face - .042), (.075, face - .040), (.120, face - .030), (ra + .004, face - .016)], N(36, 14), x, R, z)), mirror='blur_' + espelho, keep=True)
        add(node, 'rim', rev([(.0, face - .036), (.034, face - .036), (.044, face - .042), (.048, face - .062), (.050, 0)], N(24, 8), x, R, z), mirror=alt)
        add(node, 'metal', rev([(0, face - .006), (.018, face - .006), (.024, face - .012), (.026, face - .034)], N(12, 6), x, R, z), mirror=alt)
        add(node, 'disc', rev([(.075, .016), (.163, .016), (.165, .013), (.165, -.013), (.163, -.016), (.075, -.016)], N(40, 12), x + h * .30, R, z), mirror=alt)
    
    # conduta de travão (vira, não roda)
    up, ua = 'upright_' + nome, 'upright_' + espelho; xi = -h; n = N(32, 9)
    add(up, 'carbon', rev([(.0, xi - .045), (.10, xi - .045), (.178, xi - .030), (.196, xi - .008), (.200, xi + .04), (.200, h * .1), (.185, h * .12)], n, x, R, z), mirror=ua)
    if LOD == 2: return
    sgn = 1; fz = z + .16; a = np.arange(N(12, 6)) * 2 * np.pi / N(12, 6); sq = lambda v: np.sign(v) * np.abs(v)**.6 # colher de ar
    sec = [np.stack([x + xi - .030 + sw * sq(np.cos(a)), R + .02 + shh * sq(np.sin(a)), np.full(len(a), zz)], -1) for zz, sw, shh in ((z + .205, .030, .085), (z + .19, .032, .088), (z + .08, .030, .10), (z - .06, .012, .06))]; inn = [np.stack([x + xi - .030 + .024 * sq(np.cos(a)), R + .02 + .078 * sq(np.sin(a)), np.full(len(a), zz)], -1) for zz in (z + .2051, z + .14)]
    add(up, 'carbon', loft(np.stack([inn[0]] + sec), False, True), mirror=ua); add(up, 'matte', loft(np.stack(inn), False, True), mirror=ua, inside=True)
    if nome == 'RL' and LOD == 0:
        for y in (.125, .275, .435, .590): xi0 = .556 if y < .33 else .522; xx = np.linspace(xi0, .600, 5); add(up, 'carbon', wing(np.stack([xx, y + .030 * ((xx - xi0) / (.600 - xi0) - 1)**2, np.full(5, -1.845)], -1), .115, .38, .09, .07, 6), mirror=ua)
    if nome == 'FL': # defletor por cima do pneu
        th = np.linspace(-.62, .78, N(12, 5)); wv = np.linspace(0, 1, 4); P = np.stack([np.stack([x - h - .012 + .062 * t + .0 * th, R + (.386 + .012 * t - .03 * (1 - t)**3) * np.cos(th), z + (.386 + .012 * t - .03 * (1 - t)**3) * np.sin(th)], -1) for t in wv], 1); add(up, 'carbon', plate(P, .005), mirror=ua)
        for t in (-.35, .45): add(up, 'carbon', strut((x - h - .012, R + .17 * math.cos(t), z + .17 * math.sin(t)), (x - h - .012, R + .362 * math.cos(t), z + .362 * math.sin(t)), .06, .008, 4), mirror=ua)

def suspensao():
    k = 6 if LOD == 0 else 4; F = lambda *a, **q: add('arms_FL', 'carbon', strut(*a, n=k, **q), mirror='arms_FR'); T = lambda *a, **q: add('arms_RL', 'carbon', strut(*a, n=k, **q), mirror='arms_RR')
    F((.165, .545, 1.99), (.675, .505, 1.815), .075, .020); F((.200, .560, 1.42), (.675, .500, 1.785), .070, .020)
    F((.140, .315, 1.97), (.675, .215, 1.815), .075, .020); F((.205, .330, 1.38), (.675, .210, 1.785), .070, .020)
    T((.110, .500, -1.42), (.575, .520, -1.785), .080, .022); T((.075, .440, -1.98), (.575, .515, -1.815), .070, .020)
    T((.200, .215, -1.40), (.575, .200, -1.785), .080, .022); T((.090, .300, -2.02), (.575, .205, -1.815), .070, .020)
    if LOD == 2: return
    F((.175, .575, 1.76), (.640, .245, 1.80), .045, .022); F((.165, .455, 2.02), (.648, .422, 1.895), .055, .018)
    T((.120, .240, -1.62), (.560, .470, -1.80), .045, .022); T((.085, .380, -2.06), (.575, .365, -1.945), .050, .016)
    add('arms_RL', 'carbon', tube(np.array([(.08, .355, -1.8), (.60, .36, -1.8)]), .030, .024, N(10, 6)), mirror='arms_RR')

# ---------------------------------------------------------------- pormenores
def pormenores():
    if LOD == 2: return
    # espelhos
    n = N(16, 8); a = np.arange(n) * 2 * np.pi / n; sq = lambda v: np.sign(v) * np.abs(v)**.62; MR = roty(-.16); c = np.array([.520, .702, .800])
    s = [(.050, .30, .30), (.044, .72, .74), (.022, .95, .96), (-.010, 1.0, 1.0), (-.030, .98, .98)]; W = lambda P: np.asarray(P) @ MR.T + c
    add('chassis', 'paint', loft(np.stack([W(np.stack([.088 * k * sq(np.cos(a)), .031 * q * sq(np.sin(a)), np.full(n, z)], -1)) for z, k, q in s]), True, False), mirror=True); m = W(np.stack([.080 * sq(np.cos(a)), .025 * sq(np.sin(a)), np.full(n, -.027)], -1)); add('chassis', 'metal', _back(fan(m)), mirror=True, keep=True)
    e = [W(np.stack([.088 * .98 * sq(np.cos(a)), .031 * .98 * sq(np.sin(a)), np.full(n, -.030)], -1)), m]; add('chassis', 'matte', _backg(np.stack(e)), mirror=True, keep=True)
    add('chassis', 'carbon', strut((.255, .640, .850), (.450, .694, .815), .045, .012), mirror=True); add('chassis', 'carbon', strut((.272, .530, .790), (.505, .676, .800), .040, .010), mirror=True)
    # câmara T
    add('chassis', 'matte', tube(np.array([(0, .968, -.215), (0, .970, -.235), (0, .972, -.29), (0, .968, -.37), (0, .962, -.41)]), [.008, .020, .023, .016, .004], [.007, .016, .018, .012, .003], N(12, 6))); add('chassis', 'matte', tube(np.array([(-.062, .974, -.285), (-.05, .974, -.285), (.05, .974, -.285), (.062, .974, -.285)]), [.012, .019, .019, .012], [.007, .0125, .0125, .007], N(10, 6), up=(0, 1, 0)))
    if LOD: return
    # câmaras do bico, antenas, pitot, luz do halo
    add('chassis', 'matte', tube(np.array([(.150, .395, 2.40), (.158, .396, 2.385), (.160, .397, 2.33), (.157, .398, 2.27), (.150, .398, 2.25)]), [.005, .016, .018, .012, .003], [.005, .014, .016, .012, .003], 10), mirror=True)
    add('chassis', 'metal', tube(np.array([(0, .655, 1.32), (0, .735, 1.315)]), [.004, .003], n=6)); add('chassis', 'metal', tube(np.array([(0, .735, 1.29), (0, .735, 1.375)]), .0035, n=6))
    for z, y, h in ((1.12, .662, .055), (1.02, .666, .035)): add('chassis', 'matte', strut((0, y - .01, z), (0, y + h, z - .015), .035, .006, 4, .018))
    add('chassis', 'matte', strut((0, .92, -.52), (0, .985, -.545), .035, .006, 4, .016))
    add('chassis', 'metal', tube(np.array([(.075, .43, -2.02), (.075, .43, -2.14)]), .016, n=10), mirror=True) # wastegate
def _back(vf): v, f = vf; a, b, c, d = (v[f[:, i]] for i in range(4)); n = np.cross(c - a, d - b).sum(0); return v, (f if n[2] < 0 else f[:, ::-1])
def _backg(P): return _back(grid(P, wrap=True))

# ---------------------------------------------------------------- montagem
def constroi(lod):
    global LOD; LOD = lod; PARTS.clear()
    tub(); capa(); sidepod(); fundo(); difusor(); asa_dianteira(); asa_traseira(); halo(); capacete(); volante(); piloto(); suspensao(); pormenores(); roda('FL', 'FR'); roda('RL', 'RR')
    pai = bpy.data.objects.new(f'LOD{lod}', None); bpy.context.collection.objects.link(pai); obs = []; suf = '' if lod == 0 else f'_{lod}'
    pivos = {'drs_flap': CHARNEIRA, 'steering_wheel': VOL}
    for k, (x, z, w) in RODAS.items(): pivos['wheel_' + k] = pivos['upright_' + k] = pivos['spokes_' + k] = pivos['blur_' + k] = (x, R, z)
    for node, ps in PARTS.items():
        me = bpy.data.meshes.new(node + suf); V, F, mi, nomes, o = [], [], [], [], 0; pv = np.array(pivos.get(node, (0, 0, 0)))
        for mat, v, f in ps:
            if mat not in nomes: nomes.append(mat)
            V.append(v - pv); F += [[i + o for i in g] for g in f]; mi += [nomes.index(mat)] * len(f); o += len(v)
        V = np.concatenate(V); me.from_pydata(np.stack([V[:, 0], -V[:, 2], V[:, 1]], -1).tolist(), [], F); me.update()
        for m in nomes: me.materials.append(material(m))
        me.polygons.foreach_set('material_index', np.array(mi, dtype=np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(F), dtype=bool)); me.set_sharp_from_angle(angle=math.radians((38, 48, 60)[lod]))
        if 'display' in nomes: # UV só para o ecrã
            uv = me.uv_layers.new(name='UVMap'); d = nomes.index('display')
            for p in me.polygons:
                if p.material_index == d:
                    for li, t in zip(p.loop_indices, [(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[li].uv = t
        ob = bpy.data.objects.new(node + suf, me); ob.location = (pv[0], -pv[2], pv[1]); ob.parent = pai; bpy.context.collection.objects.link(ob); obs.append(ob); me.validate()
        if lod == 2 and node == 'chassis': reduz(ob, .52)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs); print(f'LOD{lod}: {tris} triângulos, {len(obs)} nós'); return pai, obs

def reduz(ob, k):
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = k; dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = me; me.set_sharp_from_angle(angle=math.radians(60))

def material(n):
    m = bpy.data.materials.get(n)
    if m: return m
    m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*MATS[n], 1); b.inputs['Roughness'].default_value = {'paint': .25, 'tyre': .85, 'metal': .25, 'visor': .05, 'matte': .9, 'rubber': .8, 'suit': .8, 'glove': .8}.get(n, .4); b.inputs['Metallic'].default_value = 1 if n in ('metal', 'rim') else 0; m.use_backface_culling = True
    if n == 'paint': b.inputs['Coat Weight'].default_value = 1
    return m

def coze_ao(lods):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(arg('--amostras', '96')); sc.render.bake.target = 'VERTEX_COLORS'; sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = 1.2
    gx, gz = np.meshgrid(np.linspace(-1.45, 1.45, 23), np.linspace(-3.15, 3.55, 47)); v, f = grid(np.stack([gx, np.zeros_like(gx), gz], -1)); f = f if np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 1]])[1] > 0 else f[:, ::-1]
    ch = bpy.data.meshes.new('ground_ao'); ch.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1).tolist(), [], f.tolist()); ch.materials.append(material('ground')); chao = bpy.data.objects.new('ground_ao', ch); bpy.context.collection.objects.link(chao); chao.parent = lods[0][0]
    todos = [o for _, obs in lods for o in obs]; fora = ('blur_',)
    for k, (_, obs) in enumerate(lods):
        alvo = obs + ([chao] if k == 0 else [])
        for o in alvo: c = o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c
        for grupo in ('fixo', 'roda'): # as rodas cozem sozinhas: a oclusão não pode rodar com elas
            na_roda = lambda o: o.name.startswith(('wheel_', 'spokes_')); sel = [o for o in alvo if na_roda(o) == (grupo == 'roda') and not o.name.startswith(fora)]
            for o in todos: o.hide_render = o not in obs or o.name.startswith(fora) or (grupo == 'roda' and not na_roda(o))
            chao.hide_render = grupo == 'roda'; bpy.ops.object.select_all(action='DESELECT')
            for o in sel: o.select_set(True); bpy.context.view_layer.objects.active = o
            if sel: bpy.ops.object.bake(type='AO')
    for o in todos: o.hide_render = False

def main():
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); lods = [constroi(i) for i in range(3)]; print(f'geometria {time.time() - t0:.1f} s')
    if '--sem-ao' not in ARGS: coze_ao(lods); print(f'AO {time.time() - t0:.1f} s')
    os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
    tmp = SAIDA[:-4] + '.tmp.glb'; bpy.ops.export_scene.gltf(filepath=tmp, export_format='GLB', export_yup=True, export_apply=True, export_normals=True, export_texcoords=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_materials='EXPORT', export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False)
    os.replace(tmp, SAIDA) # troca atómica: ninguém lê um GLB a meio
    print(f'GLB {os.path.getsize(SAIDA) / 1e6:.2f} MB em {time.time() - t0:.1f} s')
    if arg('--blend'): bpy.ops.wm.save_as_mainfile(filepath=arg('--blend'))
main()
