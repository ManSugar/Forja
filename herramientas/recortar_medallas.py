"""
Recorta las 8 medallas de la lámina de referencia y les quita el fondo oscuro.

Uso (necesita Pillow y numpy):  python3 herramientas/recortar_medallas.py <lámina.png>
Crea assets/img/medallas/medalla-1.png … medalla-8.png (I · Chatarra … VIII · Omega), todas del
mismo tamaño y con la medalla centrada, para que se vean a la misma escala que en la lámina.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
DESTINO = RAIZ / 'assets' / 'img' / 'medallas'

# Caja de cada medalla en la lámina (1344x756), sin el texto de debajo: x0, y0, x1, y1
CAJAS = [
    (91, 112, 309, 338), (408, 113, 627, 338), (717, 110, 934, 338), (1005, 112, 1261, 338),
    (96, 425, 323, 650), (404, 425, 632, 650), (689, 427, 961, 650), (996, 412, 1271, 650),
]
LIENZO = (300, 250)     # todas iguales: así conservan su tamaño relativo


def sin_fondo(rec):
    """Alfa: 0 en el fondo (lo que conecta con el borde y se parece a su color), 1 en la medalla."""
    a = np.asarray(rec, np.float32)
    h, w = a.shape[:2]
    borde = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    fondo = np.median(borde, axis=0)
    dist = np.abs(a - fondo).sum(-1)
    # Zona exterior: relleno desde los bordes por píxeles parecidos al fondo
    marca = Image.fromarray(np.clip(dist, 0, 255).astype(np.uint8))
    lim = 255   # valor con el que se marca la zona exterior
    pintable = marca.point(lambda v: 0 if v < 60 else 200)
    for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if pintable.getpixel((x, y)) == 0:
            ImageDraw.floodfill(pintable, (x, y), lim)
    fuera = np.asarray(pintable) == lim
    # Dentro de la zona exterior el alfa sube con la diferencia al fondo (los halos de luz quedan suaves)
    suave = np.clip((dist - 18) / 70, 0, 1)
    alfa = np.where(fuera, suave, 1.0).astype(np.float32)
    # Borde limpio: suavizado de 1 px
    alfa_im = Image.fromarray((alfa * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
    alfa = np.asarray(alfa_im, np.float32) / 255
    # Quitar el velo del fondo en los píxeles semitransparentes (que no salga un halo azul oscuro)
    color = np.where(alfa[..., None] > 0.02, (a - fondo * (1 - alfa[..., None])) / np.maximum(alfa[..., None], 0.02), 0)
    return Image.fromarray(np.dstack([np.clip(color, 0, 255), alfa * 255]).astype(np.uint8), 'RGBA')


def main(lamina):
    im = Image.open(lamina).convert('RGB')
    DESTINO.mkdir(parents=True, exist_ok=True)
    for i, caja in enumerate(CAJAS, 1):
        rec = sin_fondo(im.crop(caja))
        lienzo = Image.new('RGBA', LIENZO, (0, 0, 0, 0))
        lienzo.paste(rec, ((LIENZO[0] - rec.width) // 2, (LIENZO[1] - rec.height) // 2), rec)
        lienzo.save(DESTINO / f'medalla-{i}.png', optimize=True)
        print('ok', f'assets/img/medallas/medalla-{i}.png')


if __name__ == '__main__':
    main(sys.argv[1])
