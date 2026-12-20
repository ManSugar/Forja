"""
Genera las capas de paisaje que se ven a través de la cristalera del gimnasio.

El gimnasio (assets/img/fondo-gimnasio.jpg, con Nueva York) NO se toca nunca. Cada paisaje es una
capa WebP transparente del mismo tamaño (assets/img/paisajes/ventana-<nombre>.webp) que solo cubre la
cristalera y se pone encima del fondo original. Se respetan los montantes, el banderín,
las plantas, los altillos con sus barandillas y los focos de luz. La capa mide lo mismo que el
fondo (1702x924), así que el personaje sigue cayendo en la plataforma sin tocar holograma.js.

Uso (necesita Pillow y numpy):  python3 herramientas/componer_paisajes.py
Para añadir un paisaje: pon su foto en assets/img/paisajes/ y añade una línea a PAISAJES.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
IMG = RAIZ / 'assets' / 'img'

# nombre de archivo -> (foto del paisaje, encuadre vertical 0 = arriba, 1 = abajo, zoom extra)
PAISAJES = {
    'cudillero': ('paisajes/cudillero.jpg', 0.55, 1.00),
    'valladolid': ('paisajes/valladolid.jpg', 0.45, 1.00),
    'viena': ('paisajes/viena.jpg', 0.50, 1.00),
}

# ---------- Geometría de la cristalera (píxeles de fondo-gimnasio.jpg) ----------
CRISTAL = (357, 172, 1350, 609)           # caja interior del marco: x0, y0, x1, y1
MONTANTES_V = [(424, 435), (583, 591), (735, 741), (961, 967), (1112, 1120), (1269, 1279)]
MONTANTES_H = [(251, 259), (409, 416)]
BANDERIN = [(762, 140), (943, 140), (943, 337), (853, 398), (762, 337)]
ALTILLO_IZQ = [(340, 339), (464, 387), (464, 423), (443, 423), (443, 612), (340, 612)]
ALTILLO_DCH = [(1245, 393), (1362, 347), (1362, 612), (1262, 612), (1262, 423), (1245, 423)]
BARANDILLA_IZQ = [(340, 284), (462, 352), (462, 392), (340, 345)]
BARANDILLA_DCH = [(1247, 356), (1362, 288), (1362, 350), (1247, 396)]
# Zonas con cosas del gimnasio delante del cristal (plantas, macetas, mancuernas): se recortan por color
OBJETOS = [(326, 246, 414, 350), (1292, 250, 1380, 360), (428, 420, 524, 614), (1216, 420, 1322, 614)]
FOCOS = [(460, 362), (1249, 366)]          # destellos azules al final de cada altillo


def poligono(tam, puntos):
    m = Image.new('L', tam, 0)
    ImageDraw.Draw(m).polygon(puntos, fill=255)
    return np.asarray(m, dtype=np.float32) / 255


def desenfocar(a, r):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255


def mascara_cristal(orig):
    """1 donde se ve el exterior a través del cristal, 0 donde hay gimnasio."""
    h, w = orig.shape[:2]
    m = np.zeros((h, w), np.float32)
    x0, y0, x1, y1 = CRISTAL
    m[y0:y1, x0:x1] = 1
    for a, b in MONTANTES_V:
        m[:, a:b + 1] = 0
    for a, b in MONTANTES_H:
        m[a:b + 1, :] = 0
    tapa = np.maximum.reduce([poligono((w, h), p) for p in (BANDERIN, ALTILLO_IZQ, ALTILLO_DCH)])
    m *= 1 - tapa

    # Objetos delante del cristal: el cristal es claramente azul; hojas, macetas y mancuernas no
    r, g, b = (orig[..., i] for i in range(3))
    lum = (r + g + b) / 3
    sat = orig.max(-1) - orig.min(-1)
    planta = np.zeros((h, w), np.float32)
    for (a0, b0, a1, b1) in OBJETOS:
        zona = np.zeros((h, w), bool)
        zona[b0:b1, a0:a1] = True
        no_azul = (b - np.maximum(r, g)) < 14 / 255
        maceta = (sat < 0.12) & (lum > 0.30)
        planta[zona & (no_azul | maceta)] = 1
    # quitar motas sueltas, rellenar huecos entre hojas y ensanchar un poco el borde
    pim = Image.fromarray((planta * 255).astype(np.uint8))
    pim = pim.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))   # cerrar huecos
    pim = pim.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5))   # quitar motas y ensanchar
    m *= 1 - np.asarray(pim, np.float32) / 255

    # borde suave de 1 px para que no se vean dientes
    return desenfocar(m, 0.8) * (m > 0) + 0 * m


def encajar(paisaje, focoY, zoom):
    x0, y0, x1, y1 = CRISTAL
    W, H = x1 - x0, y1 - y0
    s = max(W / paisaje.width, H / paisaje.height) * zoom
    p = paisaje.resize((round(paisaje.width * s), round(paisaje.height * s)), Image.LANCZOS)
    ox = (p.width - W) // 2
    oy = round((p.height - H) * focoY)
    return np.asarray(p.crop((ox, oy, ox + W, oy + H)), np.float32) / 255


def ambientar(p):
    """Integra el paisaje en el gimnasio: algo más oscuro y frío, como visto a través de un cristal de noche."""
    lum = p.mean(-1, keepdims=True)
    p = p * 0.78 + lum * 0.10                     # baja un poco la saturación
    p = p * np.array([0.80, 0.86, 1.0]) * 0.80    # tono frío y más oscuro, a juego con las luces azules
    p = p + np.array([0.008, 0.016, 0.040])       # velo azulado del vidrio
    return np.clip(p, 0, 1)


def componer(orig, mascara, paisaje, focoY, zoom):
    h, w = orig.shape[:2]
    x0, y0, x1, y1 = CRISTAL
    fuera = orig.copy()
    fuera[y0:y1, x0:x1] = ambientar(encajar(paisaje, focoY, zoom))

    # sombra suave junto a los marcos, para dar profundidad
    sombra = 0.55 + 0.45 * desenfocar(mascara, 6)
    fuera = fuera * sombra[..., None]

    res = orig * (1 - mascara[..., None]) + fuera * mascara[..., None]

    # Barandillas de cristal: se ve el paisaje detrás, pero se mantienen los barrotes y el pasamanos
    lum = orig.mean(-1)
    detalle = np.clip((lum + 0.01) / (desenfocar(lum, 8) + 0.01), 0.25, 2.2)
    for p in (BARANDILLA_IZQ, BARANDILLA_DCH):
        zona = poligono((w, h), p) * mascara
        res = res * (1 - zona[..., None]) + (res * detalle[..., None]) * zona[..., None]

    # Focos azules del gimnasio por encima del paisaje (modo "trama")
    yy, xx = np.mgrid[0:h, 0:w]
    for cx, cy in FOCOS:
        peso = np.clip(1 - np.hypot(xx - cx, yy - cy) / 110, 0, 1) ** 1.5 * mascara
        luz = np.clip(orig - 0.12, 0, 1) * peso[..., None] * 1.3
        res = 1 - (1 - res) * (1 - np.clip(luz, 0, 1))
    return np.clip(res, 0, 1)


def main():
    orig = np.asarray(Image.open(IMG / 'fondo-gimnasio.jpg').convert('RGB'), np.float32) / 255
    mascara = mascara_cristal(orig)
    # Silueta del cristal: el personaje que corre "fuera" se recorta con ella (sirve para todos los paisajes)
    silueta = np.dstack([np.ones_like(mascara)] * 3 + [mascara])
    Image.fromarray((silueta * 255 + 0.5).astype(np.uint8)).save(IMG / 'paisajes' / 'cristal-mascara.png', optimize=True)
    print('ok', 'assets/img/paisajes/cristal-mascara.png')
    # La misma silueta incrustada en un CSS: una máscara CSS con url() a un archivo falla al abrir la web
    # como archivo local (file://) y el navegador ocultaría todo el lienzo 3D; incrustada funciona siempre
    import base64
    datos = base64.b64encode((IMG / 'paisajes' / 'cristal-mascara.png').read_bytes()).decode()
    (RAIZ / 'css' / 'cristal-mascara.css').write_text(
        '/* Generado por herramientas/componer_paisajes.py: silueta del cristal (ver .escenario.exterior en styles.css) */\n'
        f'.escenario.exterior #holo {{\n  -webkit-mask-image: url("data:image/png;base64,{datos}");\n'
        f'  mask-image: url("data:image/png;base64,{datos}");\n}}\n')
    print('ok', 'css/cristal-mascara.css')
    for nombre, (foto, focoY, zoom) in PAISAJES.items():
        paisaje = Image.open(IMG / foto).convert('RGB')
        res = componer(orig, mascara, paisaje, focoY, zoom)
        # Capa transparente: solo el cristal. Donde no hay cristal (marcos, banderín, plantas, altillos)
        # es transparente y se ve el gimnasio original. res = orig·(1-m) + capa·m  ->  capa = ...
        m = mascara[..., None]
        color = np.where(m > 0, (res - orig * (1 - m)) / np.maximum(m, 1e-4), 0)
        capa = np.dstack([np.clip(color, 0, 1), mascara])
        destino = IMG / 'paisajes' / f'ventana-{nombre}.webp'
        Image.fromarray((capa * 255 + 0.5).astype(np.uint8)).save(destino, quality=90, alpha_quality=100, method=6)
        print('ok', destino.relative_to(RAIZ))


if __name__ == '__main__':
    main()
