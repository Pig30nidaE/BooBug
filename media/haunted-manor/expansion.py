"""Layered routes, tools, hazards, and effects for the side-view manor."""
import math

from PIL import Image, ImageDraw

INK = '#201b2b'
WALL = '#50394e'
WOOD = '#9f6c56'
LIGHT = '#e2a976'
SALT = '#fff0cd'
MINT = '#9ce5c8'
TEAL = '#4e998f'
EMBER = '#fa9a83'
BRASS = '#e5b369'


def plate(width, height):
    image = Image.new('RGBA', (width, height))
    return image, ImageDraw.Draw(image)


def rect(draw, x, y, width, height, color):
    draw.rectangle((x, y, x + width - 1, y + height - 1), fill=color)


def beam(draw, x, y, width, height):
    rect(draw, x, y, width, height, INK)
    rect(draw, x + 1, y + 1, width - 2, height - 2, WOOD)
    rect(draw, x + 2, y + 1, width - 4, 1, LIGHT)
    for bolt in (x + 3, x + width - 5):
        rect(draw, bolt, y + 3, 2, 2, WALL)


def wall(night):
    image, draw = plate(32, 48)
    rect(draw, 0, 0, 32, 48, '#473b53' if night else '#a67a85')
    for x in (1, 9, 17, 25):
        rect(draw, x, 0, 2, 34, '#52445e' if night else '#b5858d')
        rect(draw, x + 2, 7, 1, 3, '#625169' if night else '#c29298')
    beam(draw, 0, 33, 32, 6)
    rect(draw, 0, 39, 32, 9, WALL)
    rect(draw, 2, 42, 28, 1, WOOD)
    return image


def structure(kind):
    image, d = plate(48, 32)
    if kind == 'stairs':
        d.line((3, 30, 42, 8), fill=INK, width=6)
        d.line((4, 29, 41, 9), fill=WOOD, width=2)
        for x, y in ((0, 25), (8, 20), (16, 15), (24, 10), (32, 5)):
            beam(d, x, y, 16, 7)
    elif kind == 'rail':
        for x in (2, 23, 43):
            beam(d, x, 13, 5, 19)
        beam(d, 1, 10, 47, 6)
        beam(d, 4, 22, 42, 5)
    elif kind == 'floor-edge':
        beam(d, 0, 15, 34, 9)
        d.polygon([(25, 15), (40, 15), (36, 19), (40, 22), (34, 25), (24, 23)],
                  fill=WOOD, outline=INK)
        d.line((26, 16, 37, 16, 34, 19, 37, 22), fill=LIGHT)
        rect(d, 43, 26, 3, 2, LIGHT)
        rect(d, 37, 29, 2, 2, WOOD)
    elif kind == 'bridge-center':
        beam(d, 0, 24, 48, 8)
        for x in (11, 23, 35):
            rect(d, x, 25, 1, 6, WALL)
        d.arc((0, 8, 47, 27), 0, 176, fill=SALT, width=2)
        for x, y in ((6, 23), (17, 25), (29, 25), (41, 23)):
            d.line((x, y - 2, x, 29), fill=BRASS)
    else:
        rect(d, 19, 0, 10, 32, INK)
        rect(d, 21, 0, 6, 32, WOOD)
        rect(d, 22, 0, 1, 32, LIGHT)
        for y in (3, 16, 28):
            rect(d, 20, y, 8, 2, WALL)
        rect(d, 24, 12, 2, 2, BRASS)
    return image


def sign(kind):
    image, d = plate(36, 40)
    palette = {
        'checkpoint': (BRASS, [(11, 11), (24, 11), (20, 15), (24, 19), (11, 19)]),
        'resume': (MINT, [(11, 15), (18, 10), (18, 14), (24, 14), (24, 17),
                          (18, 17), (18, 21)]),
        'choice': (BRASS, [(10, 15), (15, 11), (15, 14), (22, 14), (22, 11),
                           (27, 15), (22, 20), (22, 17), (15, 17), (15, 20)]),
        'loop': (MINT, [(18, 9), (24, 13), (25, 19), (21, 22), (15, 22),
                        (11, 18), (11, 14), (14, 12), (15, 15), (14, 18),
                        (17, 20), (21, 19), (22, 15), (18, 13), (18, 16), (13, 11)]),
        'memorial': (EMBER, [(17, 9), (20, 9), (20, 14), (25, 14), (25, 17),
                            (20, 17), (20, 23), (17, 23), (17, 17), (12, 17), (12, 14),
                            (17, 14)]),
    }
    accent, shape = palette[kind]
    if kind == 'memorial':
        d.polygon([(6, 31), (6, 13), (11, 5), (24, 5), (29, 13), (29, 31)],
                  fill=WALL, outline=INK, width=2)
        d.line((8, 12, 12, 7, 23, 7, 27, 12), fill=LIGHT)
        rect(d, 3, 30, 30, 6, INK)
        rect(d, 6, 30, 24, 2, WOOD)
    else:
        beam(d, 16, 20, 6, 18)
        d.polygon([(5, 8), (11, 4), (25, 4), (30, 8), (30, 23), (5, 23)],
                  fill=INK)
        rect(d, 7, 8, 22, 14, WALL)
        rect(d, 8, 7, 20, 1, LIGHT)
        rect(d, 13, 37, 13, 2, INK)
    d.polygon(shape, fill=accent)
    return image


def doorway(kind):
    image, d = plate(60, 64)
    d.polygon([(3, 61), (3, 21), (10, 11), (20, 4), (39, 4), (49, 11),
               (56, 21), (56, 61)], fill=WOOD, outline=INK, width=3)
    accent = MINT if kind == 'exit' else EMBER
    d.polygon([(9, 59), (9, 24), (23, 9), (36, 9), (50, 24), (50, 59)],
              fill='#23343d' if kind == 'exit' else WALL, outline=accent)
    if kind == 'exit':
        d.polygon([(24, 21), (35, 21), (43, 34), (43, 57), (16, 57), (16, 34)],
                  fill='#446665')
        d.polygon([(19, 62), (40, 62), (37, 48), (22, 48)], fill='#94b895')
        d.polygon([(23, 36), (31, 36), (31, 31), (39, 39), (31, 47),
                   (31, 42), (23, 42)], fill=SALT)
    else:
        for y in (30, 36):
            d.line((10, y, 25, y + 7, 47, y - 3), fill=INK, width=4)
            d.line((10, y - 1, 25, y + 6, 47, y - 4), fill=LIGHT, width=2)
        d.arc((22, 32, 36, 48), 178, 356, fill=BRASS, width=3)
        rect(d, 21, 40, 17, 12, INK)
        rect(d, 23, 41, 13, 9, BRASS)
        rect(d, 29, 43, 2, 5, WALL)
    beam(d, 2, 59, 56, 4)
    return image


def tool(kind):
    image, d = plate(38, 38)
    if kind == 'detector':
        d.line((20, 13, 25, 4), fill=INK, width=4)
        d.line((20, 13, 25, 4), fill=LIGHT, width=2)
        rect(d, 23, 3, 5, 4, EMBER)
        d.polygon([(9, 13), (24, 10), (29, 29), (26, 35), (11, 36), (7, 30)],
                  fill=WALL, outline=INK, width=2)
        d.arc((11, 14, 25, 25), 180, 360, fill=MINT, width=2)
        d.line((18, 21, 22, 16), fill=SALT)
        rect(d, 13, 27, 4, 3, EMBER)
        rect(d, 19, 27, 4, 3, MINT)
    elif kind == 'chisel':
        d.polygon([(8, 26), (22, 12), (27, 13), (31, 8), (35, 11), (14, 33),
                   (8, 33)], fill=INK)
        d.line((10, 29, 23, 17), fill=WOOD, width=5)
        d.line((25, 16, 33, 9), fill=MINT, width=3)
        d.line((11, 27, 20, 18), fill=LIGHT)
    elif kind == 'reel':
        for offset in (0, 3):
            d.ellipse((8 + offset, 8, 30 + offset, 30), fill=INK, outline=BRASS, width=2)
        for inset in (2, 5, 8):
            d.ellipse((11 + inset, 8 + inset, 32 - inset, 30 - inset), outline=WOOD)
        d.line((27, 23, 34, 31, 28, 35, 20, 33), fill=SALT, width=2)
    else:
        d.polygon([(4, 25), (25, 8), (35, 11), (29, 20), (26, 18), (23, 23),
                   (19, 22), (15, 26), (12, 25), (9, 30)], fill=MINT, outline=INK)
        d.polygon([(3, 22), (10, 20), (16, 27), (10, 34), (4, 31)],
                  fill=WOOD, outline=INK, width=2)
        d.line((7, 25, 11, 28, 9, 30), fill=LIGHT)
    return image


def hazard(kind):
    image, d = plate(60, 38)
    if kind == 'loose-rope':
        d.line((1, 10, 15, 10, 22, 14, 29, 29, 42, 33, 48, 29),
               fill=INK, width=4)
        d.line((1, 9, 15, 9, 23, 13, 30, 28, 42, 32, 47, 28),
               fill=BRASS, width=2)
        for x, y in ((48, 26), (50, 28), (51, 24)):
            d.line((x, y, x + 3, y - 2), fill=SALT)
    elif kind == 'array-end':
        for x in (0, 13, 26):
            beam(d, x, 18, 12, 11)
        d.line((37, 18, 47, 18, 43, 22, 47, 24, 39, 28), fill=EMBER, width=2)
        for x, y in ((48, 27), (52, 31), (57, 34)):
            rect(d, x, y, 3, 2, WOOD)
        for x in (6, 19, 32):
            rect(d, x, 13, 2, 3, SALT)
    elif kind == 'sunk-plank':
        d.ellipse((1, 23, 57, 35), fill=INK, outline=WALL, width=2)
        d.line((4, 23, 24, 22, 23, 32, 38, 30, 44, 22, 55, 23),
               fill=LIGHT, width=2)
        for x, y in ((18, 25), (28, 32), (40, 30)):
            rect(d, x, y, 4, 2, WALL)
    else:
        for x, y, width in ((2, 31, 54), (9, 24, 47), (2, 17, 37),
                            (16, 10, 38), (33, 4, 25)):
            beam(d, x, y, width, 7)
        d.polygon([(8, 4), (14, 14), (2, 14)], fill=EMBER, outline=INK)
        rect(d, 8, 7, 1, 4, INK)
        rect(d, 8, 12, 1, 1, INK)
    return image


def fx(kind, step):
    image, d = plate(88, 60)
    if kind == 'allocate':
        for i in range(3):
            y = 41 - min(17, step * 4) + i * 4
            width = 35 - i * 6
            beam(d, 44 - width // 2 + (i % 2) * 3, y, width, 7)
        for x in (16, 24, 60, 69):
            rect(d, x, 38 + (x % 3) - step * 3, 2, 4, BRASS)
    elif kind == 'rebuild':
        radius = (7, 14, 25, 34, 40, 43)[step]
        d.arc((43 - radius, 33 - radius // 2, 43 + radius, 33 + radius // 2),
              190, 347, fill=MINT, width=2)
        d.arc((43 - radius, 33 - radius // 2, 43 + radius, 33 + radius // 2),
              8, 153, fill=BRASS, width=2)
        for i in range(7):
            x = 43 + round(math.sin(i * 2.4) * radius)
            y = 34 + round(math.cos(i * 2.4) * radius / 2)
            rect(d, x, y, 2, 2, SALT)
    elif kind == 'collapse':
        for i in range(11):
            x = 43 + round(math.sin(i * 3) * (8 + 5 * step))
            y = 25 + step * (i % 3 + 1) + i % 5
            d.line((x - 1, y, x + 3, y + 2), fill=LIGHT if i % 3 else WOOD, width=2)
        for i in range(3):
            d.line((26 + i * 17, 28, 28 + i * 17, 27 - step * 2),
                   fill=EMBER, width=1)
    else:
        radius = 6 + step * 5
        d.arc((43 - radius, 32 - radius, 43 + radius, 32 + radius), 185, 335,
              fill=MINT, width=2)
        d.arc((43 - radius, 32 - radius, 43 + radius, 32 + radius), 20, 145,
              fill=TEAL, width=2)
        rect(d, 42, 31, 3, 3, SALT)
    return image


def add_assets(sprites, clips):
    """Append frame keys so the original atlas coordinates stay stable."""
    for style in ('day', 'night'):
        sprites[f'tile/wall-{style}'] = wall(style == 'night')
    for kind in ('stairs', 'rail', 'floor-edge', 'bridge-center', 'column'):
        sprites[f'tile/{kind}'] = structure(kind)
    for kind in ('checkpoint', 'resume', 'choice', 'loop', 'memorial'):
        sprites[f'prop/{kind}'] = sign(kind)
    for kind in ('locked', 'exit'):
        sprites[f'door/{kind}'] = doorway(kind)
    for kind in ('detector', 'chisel', 'reel', 'saw'):
        sprites[f'tool/{kind}'] = tool(kind)
    for kind in ('loose-rope', 'array-end', 'sunk-plank', 'overflow'):
        sprites[f'memory/{kind}'] = hazard(kind)
    for kind in ('allocate', 'rebuild', 'collapse', 'scan'):
        keys = [f'fx/{kind}/{i}' for i in range(6)]
        for i, key in enumerate(keys):
            sprites[key] = fx(kind, i)
        clips[kind] = dict(frames=keys, durationMs=[55, 55, 65, 75, 95, 135], loop=False)
