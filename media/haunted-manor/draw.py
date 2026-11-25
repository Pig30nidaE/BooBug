"""BooBug Manor. Side-view pixel art for a caretaker and a haunted C program."""
import argparse
import base64
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw
from expansion import add_assets
from motionkit import CUES, EFFECTS, add_cast, add_effects
from soundkit import write_sounds
from toolkit import add_tools
from worldkit import add_world

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT.parents[1] / 'public' / 'assets' / ROOT.name
INK = '#171722'
IRON = '#282637'
STEEL = '#41394e'
RIM = '#64515e'
ASH = '#8f7074'
CREAM = '#ffdfac'
GOLD = '#e9a04d'
RUST = '#a65340'
MINT = '#90eed0'
TEAL = '#479a8f'


def box(d, x, y, w, h, color):
    d.rectangle((x, y, x + w - 1, y + h - 1), fill=color)


def canvas(w, h):
    image = Image.new('RGBA', (w, h))
    return image, ImageDraw.Draw(image)


def face(x, y, path, color, d):
    d.polygon([(x + a, y + b) for a, b in path], fill=color)


def platform(d, x, y, w=24, kind='wood'):
    top, front, groove = {
        'wood': ('#db9e68', '#936250', '#664151'),
        'new': ('#ffe0a0', '#c98c58', '#945447'),
        'fixed': ('#f6c476', '#ae754a', '#74445a'),
    }[kind]
    box(d, x, y, w, 11, INK)
    box(d, x + 1, y + 1, w - 2, 2, top)
    box(d, x + 1, y + 3, w - 2, 6, front)
    for dx in range(3, w - 2, 13):
        box(d, x + dx, y + 6, 5, 1, groove)
        box(d, x + dx + 1, y + 3, 1, 1, CREAM)


def wood(d, x, y, w, h):
    box(d, x, y, w, h, '#342638')
    box(d, x + 1, y + 1, w - 2, h - 2, '#6b4b4d')
    if w > h:
        box(d, x + 2, y + 1, w - 4, 1, '#ac785e')
    else:
        box(d, x + 1, y + 2, 1, h - 4, '#ac785e')


def door(d, x, y, closed):
    frame = [(0, 60), (0, 16), (6, 6), (14, 0), (35, 0), (44, 6),
             (50, 16), (50, 60)]
    face(x, y, frame, INK, d)
    face(x + 2, y + 2, [(a * 46 // 50, b * 56 // 60) for a, b in frame], '#94614f', d)
    face(x + 5, y + 6, [(a * 40 // 50, b * 52 // 60) for a, b in frame], '#252336', d)
    if closed:
        face(x + 7, y + 8, [(a * 36 // 50, b * 48 // 60) for a, b in frame], '#594154', d)
        for dx in (11, 19, 29, 37):
            box(d, x + dx, y + 21, 1, 33, '#352a40')
        d.line((x + 7, y + 44, x + 42, y + 27), fill='#be8e68', width=5)
        box(d, x + 34, y + 46, 4, 4, GOLD)
    else:
        face(x + 7, y + 10, [(0, 0), (10, 5), (10, 39), (0, 47)], '#895b4d', d)
        d.line((x + 20, y + 55, x + 34, y + 41), fill='#655265')
        d.line((x + 25, y + 55, x + 36, y + 44), fill='#655265')
    box(d, x + 3, y + 57, 45, 2, '#c18a62')


def chamber(state):
    image, d = canvas(94, 76)
    wood(d, 1, 14, 92, 61)
    box(d, 5, 16, 84, 53, '#403049' if state == 'dormant' else '#67485e')
    for x in range(6, 87, 8):
        box(d, x, 16, 1, 52, '#4f3b50' if state == 'dormant' else '#805a66')
    face(0, 0, [(0, 16), (15, 10), (46, 0), (78, 10), (93, 16)], '#70454e', d)
    d.line((0, 15, 46, 0, 93, 15), fill='#b37a60', width=2)
    door(d, 22, 12, state == 'dormant')
    platform(d, 1, 72, 92)
    return image


def add_passage(sprites, clips):
    keys = []
    for index, width in enumerate((34, 28, 21, 13, 6)):
        leaf, d = canvas(51, 61)
        # The hinge stays on the left edge as the oak panel turns inward.
        outline = [(0, 47), (0, 12), (8, 2), (20, 0), (29, 5), (34, 12), (34, 47)]
        points = [(8 + (x * width + 17) // 34, 9 + y) for x, y in outline]
        d.polygon(points, fill='#79504c', outline=INK)
        d.line((9, 23, 9, 54), fill='#b47a57')
        for offset in range(6, width - 3, 7):
            d.line((8 + offset, 25, 8 + offset, 54), fill='#573946')
        if width >= 13:
            d.line((11, 42, 6 + width, 33), fill='#ae7858', width=3)
            box(d, 4 + width, 40, 3, 2, GOLD)
        key = f'door/passage/{index}'
        sprites[key] = leaf
        keys.append(key)
    clips['passage-open'] = dict(frames=keys, durationMs=[45, 45, 40, 40, 35], loop=False)

    frame = sprites['door/active']
    trim, _ = canvas(*frame.size)
    for left, right in ((0, 7), (45, 51)):
        trim.paste(frame.crop((left, 0, right, frame.height)), (left, 0))
    sprites['door/passage-jamb'] = trim


def object_sprite(state):
    image, d = canvas(48, 28)
    if state in ('null', 'puddle', 'released'):
        color = {'null': '#131522', 'puddle': '#395653', 'released': '#715464'}[state]
        d.ellipse((2, 12, 45, 22), fill='#302733', outline='#987061')
        d.ellipse((4, 13, 43, 21), fill=color)
        if state == 'null':
            d.line((4, 17, 10, 21, 35, 21, 42, 17), fill='#0c0d16', width=2)
        elif state == 'puddle':
            d.arc((9, 13, 35, 21), 185, 340, fill='#86b8a2')
            box(d, 37, 15, 2, 1, MINT)
        else:
            for x in range(7, 41, 6):
                box(d, x, 16, 3, 1, '#ce9f8b')
        return image
    if state in ('allocated', 'unlinked'):
        for i, x in enumerate((5, 10, 2) if state == 'unlinked' else (4, 12)):
            platform(d, x, 16 - i * 5, 34)
        if state == 'allocated':
            d.arc((13, 4, 25, 20), 165, 360, fill=CREAM, width=2)
            d.line((13, 12, 8, 19, 0, 21), fill=GOLD, width=2)
        else:
            d.line((38, 9, 42, 2, 46, 8, 46, 12, 38, 12, 38, 9), fill=GOLD)
            box(d, 42, 6, 1, 3, CREAM)
            box(d, 42, 10, 1, 1, CREAM)
        return image
    if state == 'rope':
        d.line((1, 3, 7, 2, 14, 4, 21, 11, 29, 17, 38, 20, 46, 19),
               fill='#623f47', width=3)
        d.line((1, 2, 7, 1, 14, 3, 21, 10, 29, 16, 38, 19, 46, 18),
               fill='#e0b784', width=1)
        return image
    if state == 'salt':
        for i in range(24):
            box(d, i * 2, 19 + (i * 3 % 4), 2, 1, CREAM if i % 4 else '#a9d4ca')
        return image
    if state in ('note', 'talisman', 'ribbon'):
        color = {'note': CREAM, 'talisman': GOLD, 'ribbon': '#f17f84'}[state]
        face(16, 1, [(0, 2), (13, 0), (16, 19), (9, 17), (6, 21), (1, 19)], INK, d)
        face(17, 2, [(0, 2), (11, 0), (14, 16), (8, 15), (5, 18), (1, 16)], color, d)
        d.line((21, 6, 24, 9, 20, 12, 26, 13), fill=RUST, width=1)
        return image
    return image


def add_execution_art(sprites, clips):
    allocated = sprites['memory/allocated']
    released = sprites['memory/released']
    for action, timings in (
        ('lift', [55, 70, 85, 95, 110]),
        ('clear', [55, 80, 70, 105, 110]),
    ):
        keys = []
        for stage in range(len(timings)):
            image, d = canvas(48, 46)
            if action == 'lift':
                if stage < 3:
                    box(d, 3, 38, 42, 2, '#493448')
                y = (31, 25, 18, 16, 18)[stage]
                image.alpha_composite(allocated.crop((0, 0, 48, min(28, 46 - y))), (0, y))
                if stage == 2:
                    for x in (7, 18, 39):
                        box(d, x, 38 + x % 3, 2, 1, GOLD)
            elif stage < 4:
                lift = (0, 0, 6, 15)[stage]
                if lift:
                    image.paste(released, (0, 18))
                    lifted = Image.new('RGBA', image.size)
                    lifted.paste(allocated, (0, 18 - lift))
                    image.alpha_composite(lifted)
                else:
                    image.paste(allocated, (0, 18))
                if stage:
                    x, y = (25, 24) if stage == 1 else (23, 29 - lift)
                    face(x, y, [(0, 0), (4, -1), (9, -8), (15, -8), (14, -3),
                                (9, 3), (4, 7), (0, 6), (-2, 4)], INK, d)
                    face(x, y, [(0, 1), (5, 0), (9, -5), (13, -6), (11, -2),
                                (6, 3), (3, 5), (0, 4)], CREAM, d)
                    box(d, x + 8, y - 5, 4, 2, TEAL)
            else:
                image.paste(released, (0, 18))
            key = f'fx/memory-{action}/{stage}'
            sprites[key] = image
            keys.append(key)
        clips[f'memory-{action}'] = dict(frames=keys, durationMs=timings, loop=False)

    for kind, timings in (
        ('exit-light', [70, 85, 100, 125]),
        ('exit-lock', [65, 80, 85, 110]),
        ('fault-impact', [65, 80, 110, 130]),
    ):
        keys = []
        for stage in range(len(timings)):
            image, d = canvas(76, 51)
            alpha = (205, 162, 104, 42)[stage]
            if kind == 'exit-light':
                spread = (11, 17, 23, 27)[stage]
                face(38, 34, [(-8, -13), (7, -13), (spread, 5), (-spread, 5)],
                     (190, 240, 181, alpha // 2), d)
                face(38, 34, [(-6, -10), (6, -10), (spread - 5, 3), (5 - spread, 3)],
                     (255, 236, 178, alpha // 2), d)
            elif kind == 'exit-lock':
                for side in (-1, 1):
                    reach = 8 + stage * 2
                    x = 38 + side * reach
                    d.line((x, 34, x + side * 4, 32), fill=(255, 189, 108, alpha), width=2)
                if stage < 2:
                    d.arc((31, 26, 44, 39), 15, 168, fill=(255, 220, 159, alpha), width=2)
            else:
                for i, (dx, dy) in enumerate(((-9, -4), (-4, -8), (3, -10), (9, -5))):
                    x, y = 38 + dx + dx * stage // 4, 34 + dy - stage * 2
                    d.line((x, y, x + (-2 if i < 2 else 2), y - 3),
                           fill=(255, 169, 129, alpha), width=2 if stage == 0 else 1)
                if stage == 0:
                    face(38, 34, [(0, -6), (2, -2), (6, 0), (2, 2), (0, 5), (-2, 2),
                                  (-6, 0), (-2, -2)], CREAM, d)
            key = f'fx/{kind}/{stage}'
            sprites[key] = image
            keys.append(key)
        clips[kind] = dict(frames=keys, durationMs=timings, loop=False)


def window(d, x, y, night):
    face(x, y, [(0, 49), (0, 14), (9, 4), (20, 0), (31, 4), (40, 14),
                (40, 49)], '#312638', d)
    face(x + 3, y + 4, [(0, 42), (0, 11), (9, 3), (17, 0), (25, 3), (34, 11),
                        (34, 42)], '#626387' if night else '#eaba8a', d)
    d.ellipse((x + 23, y + 11, x + 31, y + 19), fill='#e9d4b6' if night else '#fff1bf')
    face(x + 4, y + 28, [(0, 10), (8, 3), (14, 6), (24, 0), (32, 6),
                         (32, 16), (0, 16)], '#4f5472' if night else '#c38779', d)
    wood(d, x + 19, y + 5, 3, 43)
    wood(d, x, y + 25, 40, 3)
    wood(d, x - 4, y + 47, 48, 5)


def map_layers():
    w, h = 400, 224
    layers = []
    for night in (False, True):
        back, d = canvas(w, h)
        rng = random.Random(46)
        wall = '#39344c' if night else '#a07782'
        line = '#443b53' if night else '#ad8189'
        panel = '#3e354a' if night else '#735365'
        box(d, 0, 0, w, h, wall)
        for x in range(0, w, 9):
            box(d, x, 6, 2, 151, line)
            for y in range(7, 140, 18):
                if rng.random() < .5:
                    box(d, x + 3, y, 1, 2, line)
        box(d, 0, 102, w, 57, panel)
        wood(d, 0, 99, w, 4)
        for x in range(6, w, 27):
            box(d, x, 109, 20, 31, '#4a3b50' if night else '#875e6d')
            box(d, x + 1, 110, 18, 28, panel)
        for x, y in ((44, 34), (117, 44), (206, 34), (343, 37)):
            window(d, x, y, night)
        box(d, 0, 149, w, 75, '#2a2739' if night else '#50405a')
        for y in range(155, 221, 12):
            for x in range(-11 if y % 24 < 12 else 0, w, 24):
                box(d, x, y, 22, 10, '#363045' if night else '#634d62')
        face(0, 205, [(0, 0), (108, 0), (120, -11), (163, -11), (176, 0),
                      (275, 0), (289, -13), (336, -13), (349, 0), (400, 0),
                      (400, 19), (0, 19)], '#262335' if night else '#413347', d)
        layers.append(back)
    front, d = canvas(w, h)
    for x in (12, 99, 166, 276, 324, 382):
        wood(d, x, 4, 6, 142)
        box(d, x + 2, 18, 2, 4, '#c28a68')
    wood(d, 0, 4, w, 9)
    wood(d, 0, 19, w, 3)
    for x, y, span in ((13, 144, 97), (166, 144, 112), (327, 144, 64), (0, 208, 400)):
        for dx in range(0, span, 24):
            if span - dx >= 9:
                platform(d, x + dx, y, min(24, span - dx))
        if y < 208:
            for dx in (7, span - 13):
                wood(d, x + dx, y + 11, 5, 44)
            d.line((x + 10, y + 40, x + span - 13, y + 13), fill='#8c5f57', width=2)
            d.line((x + 10, y + 14, x + span - 13, y + 41), fill='#6b4b4d', width=2)
    return *layers, front


# Body tilt, crouch, front hand x/y, back foot x, front foot x, wrist angle, blink.
POSES = {
    'idle': [(0, 0, 4, 4, -5, 4, 27, False), (0, 1, 4, 3, -5, 4, 24, False),
             (0, 0, 4, 4, -5, 4, 27, True)],
    'walk': [(1, 0, 5, 4, -7, 7, 26, False), (1, 2, 5, 3, -4, 4, 21, False),
             (0, 0, 4, 3, 2, -2, 24, False), (1, 0, 4, 4, 7, -7, 27, False),
             (1, 2, 5, 4, 4, -4, 30, False), (0, 0, 5, 3, -2, 2, 27, False)],
    'work': [(-3, 2, 0, -3, -6, 5, -125, False),
             (-2, 0, 2, -8, -6, 5, -92, False),
             (2, 1, 11, 1, -6, 6, 7, False),
             (4, 3, 12, 5, -7, 7, 29, True),
             (1, 1, 6, 4, -6, 6, 30, False)],
    'jump': [(-2, 5, 0, 5, -6, 6, 28, False),
             (2, -3, 7, -4, -8, 7, -32, False),
             (3, -1, 9, 0, -9, 6, -12, False),
             (2, 1, 8, 4, -6, 7, 24, False),
             (2, 5, 6, 6, -8, 7, 38, True),
             (0, 1, 4, 4, -5, 4, 27, False)],
}


def tool_tip(pose):
    lean, crouch, hand_x, hand_y, _, _, angle, _ = pose
    angle = math.radians(angle)
    return (22 + lean + hand_x + round(9 * math.cos(angle)),
            25 + crouch + hand_y + round(9 * math.sin(angle)))


def ghost(pose, airborne=False, torch=False, detector=False, held=None, tunic=None):
    lean, crouch, hand_x, hand_y, back_foot, front_foot, _, blink = pose
    image, d = canvas(50, 48)
    x, y = 22 + lean, 25 + crouch
    if not airborne:
        d.ellipse((11, 40, 34, 45), fill='#181622')
    for offset, heel in ((-4, back_foot), (4, front_foot)):
        end = (22 + heel, 41 - (5 if airborne and offset < 0 else 0))
        d.line((x + offset, y + 8, end[0], end[1]), fill=INK, width=5)
        box(d, end[0] - 2, end[1] - 2, 7, 4, INK)
        box(d, end[0] - 1, end[1] - 2, 5, 2, RUST if offset < 0 else GOLD)
    face(x, y, [(-5, -1), (-9, 1), (-12, 5), (-13, 2), (-9, -2), (-5, -4)], TEAL, d)
    face(x, y, [(-8, -4), (6, -4), (9, 1), (7, 9), (4, 12), (-6, 11),
                (-10, 13), (-9, 7), (-11, 4)], INK, d)
    coat = {'crew': '#90bcd2', 'possessed': '#c6b2ef'}.get(tunic, '#df9fbd')
    face(x, y, [(-7, -3), (5, -3), (7, 1), (5, 8), (-4, 10), (-8, 11),
                (-7, 6), (-9, 4)], coat, d)
    box(d, x - 6, y + 2, 13, 2, TEAL)
    box(d, x + 3, y + 2, 3, 2, MINT)
    face(x, y, [(-9, -9), (-5, -12), (4, -12), (9, -7), (9, -1), (6, 2),
                (-5, 2), (-9, -2)], INK, d)
    face(x, y, [(-7, -9), (4, -10), (7, -6), (7, -1), (-5, 0), (-7, -3)], '#ffd8df', d)
    face(x, y, [(-12, -8), (-11, -12), (-7, -16), (3, -17), (8, -14),
                (10, -9), (14, -8), (13, -5), (-12, -6)], INK, d)
    face(x, y, [(-10, -8), (-9, -12), (-6, -15), (3, -16), (7, -13),
                (8, -9), (12, -8), (12, -7)], GOLD, d)
    box(d, x - 6, y - 14, 7, 2, CREAM)
    box(d, x + 3, y - 13, 3, 4, RUST)
    box(d, x - 8, y - 9, 15, 1, CREAM)
    if tunic:
        box(d, x - 4, y - 13, 3, 2, coat)
        box(d, x + 9, y + 5, 2, 2, coat)
        if tunic == 'possessed':
            d.arc((x - 14, y - 19, x + 15, y - 15), 195, 345, fill=MINT, width=2)
    for eye in (1, 5):
        box(d, x + eye, y - 5, 2, 1 if blink else 3, IRON)
    hx, hy = x + hand_x, y + hand_y
    d.line((x + 1, y + 3, hx, hy), fill=INK, width=5)
    d.line((x + 1, y + 2, hx, hy - 1), fill='#edb4cb', width=2)
    tx, ty = tool_tip(pose)
    d.line((hx, hy, tx, ty), fill=INK, width=3)
    d.line((hx, hy, tx, ty), fill=GOLD)
    d.line((tx - 3, ty + 1, tx + 2, ty - 2), fill=INK, width=4)
    if held == 'plank':
        platform(d, tx - 13, ty - 5, 20)
    elif held == 'seal':
        face(tx, ty, [(-3, -6), (3, -7), (3, 4), (0, 6), (-3, 4)], GOLD, d)
        box(d, tx - 1, ty - 4, 2, 4, RUST)
    elif held == 'pry':
        d.line((hx, hy, tx, ty, tx + 4, ty + 2), fill=MINT, width=2)
    elif detector:
        box(d, tx - 3, ty - 5, 8, 9, INK)
        box(d, tx - 2, ty - 4, 6, 6, TEAL)
        d.line((tx, ty, tx + 2, ty - 3), fill=CREAM)
        box(d, tx + 2, ty - 7, 2, 3, GOLD)
    elif torch:
        box(d, tx - 3, ty - 2, 7, 4, CREAM)
        box(d, tx + 3, ty - 1, 2, 2, GOLD)
    else:
        d.line((tx - 3, ty, tx + 2, ty - 2), fill=MINT, width=2)
    box(d, hx - 1, hy - 1, 3, 3, '#ffd8df')
    return image


def effect(kind, stage):
    image, d = canvas(72, 52)
    color = {'stamp': MINT, 'dust': '#bd8a82', 'build': GOLD, 'release': MINT}[kind]
    ox, oy = 35, 35
    if stage == 0 and kind != 'dust':
        d.line((ox - 13, oy, ox + 13, oy), fill=CREAM)
        d.line((ox, oy - 9, ox, oy + 5), fill=color, width=2)
    for i in range(9):
        direction = -1 if i % 2 else 1
        x = ox + direction * (4 + i * 2 + stage * 4)
        y = oy - (i % 3) * (3 + stage * 2) - stage
        size = max(1, 3 - stage)
        d.line((x, y, x + direction * size, y - size), fill=color, width=size)
        if i % 3 == 0:
            box(d, x, y, 1, 1, CREAM)
    if stage < 3:
        for x in (-14, 5, 17):
            box(d, ox + x - stage, oy + stage * 2, 5 + stage, 1, color)
    return image


def add_character_actions(sprites, clips, torch_tips):
    run = [
        ((3, 1, 9, 2, -10, 8, 12, False), False),
        ((4, -2, 7, 1, -7, 3, 6, False), True),
        ((4, -1, 7, 3, -1, -5, 11, False), True),
        ((3, 1, 8, 4, 8, -10, 19, False), False),
        ((4, -2, 9, 3, 3, -7, 13, False), True),
        ((4, -1, 7, 1, -5, -1, 7, False), True),
    ]
    brake = [
        ((4, 0, 9, 1, -8, 8, 16, False), False),
        ((-2, 4, 7, 3, -7, 10, 24, True), False),
        ((-3, 3, 4, 4, -6, 7, 31, False), False),
        (POSES['idle'][0], False),
    ]
    fall = [
        ((3, 0, 9, 1, -8, 5, 20, False), False),
        ((-1, -2, 7, -4, -7, 3, -26, False), True),
        ((0, 2, 8, -4, -3, 6, -34, False), True),
        ((1, 5, 8, -2, -3, 6, -28, True), True),
    ]
    inspect = [
        ((0, 0, 4, 4, -5, 4, 28, False), False),
        ((1, 1, 7, 1, -5, 4, 11, False), False),
        ((2, 2, 8, -2, -5, 4, 4, False), False),
        ((1, 1, 7, 0, -5, 4, 9, False), False),
        (POSES['idle'][0], False),
    ]
    sequences = (
        ('run', run, [50, 48, 50, 50, 48, 50]),
        ('brake', brake, [55, 80, 95, 135]),
        ('fall', fall, [65, 80, 95, 155]),
        ('inspect', inspect, [65, 70, 125, 85, 115]),
    )
    for name, poses, timings in sequences:
        keys = [f'explorer/{name}/{i}' for i in range(len(poses))]
        for key, (pose, airborne) in zip(keys, poses, strict=True):
            has_torch = name != 'inspect'
            sprites[key] = ghost(pose, airborne, torch=has_torch, detector=not has_torch)
            if has_torch:
                tx, ty = tool_tip(pose)
                torch_tips[key] = [tx + 4, ty]
        clips[f'explorer-{name}'] = dict(frames=keys, durationMs=timings, loop=name == 'run')


def output(preview_path):
    day, night, front = map_layers()
    sprites = {'map/day': day, 'map/night': night, 'map/structure': front}
    for kind in ('wood', 'new', 'fixed'):
        image, d = canvas(24, 12)
        platform(d, 0, 0, kind=kind)
        sprites[f'tile/{kind}'] = image
    for state in ('active', 'dormant'):
        sprites[f'room/{state}'] = chamber(state)
        image, d = canvas(51, 61)
        door(d, 0, 0, state == 'dormant')
        sprites[f'door/{state}'] = image
    for state in ('null', 'puddle', 'released', 'allocated', 'unlinked', 'rope'):
        sprites[f'memory/{state}'] = object_sprite(state)
    for state in ('salt', 'note', 'talisman', 'ribbon'):
        sprites[f'prop/{state}'] = object_sprite(state)
    beam, d = canvas(105, 78)
    for i in range(5):
        face(0, 39, [(0, 0), (104, -38 + 6 * i), (104, 37 - 6 * i)],
             (255, 220, 148, 12 + i * 8), d)
    sprites['light/torch'] = beam
    durations = {'idle': [550, 540, 110], 'walk': [75] * 6, 'work': [80, 90, 45, 75, 145],
                 'jump': [90, 80, 145, 90, 75, 130]}
    clips = {}
    for name, poses in POSES.items():
        keys = [f'ghost/{name}/{i}' for i in range(len(poses))]
        for i, key in enumerate(keys):
            sprites[key] = ghost(poses[i], name == 'jump' and i in (1, 2, 3))
        clips[name] = dict(frames=keys, durationMs=durations[name], loop=name in ('idle', 'walk'))
    torch_tips = {}
    for name in ('idle', 'walk', 'jump'):
        keys = [f'explorer/{name}/{i}' for i in range(len(POSES[name]))]
        for i, key in enumerate(keys):
            pose = POSES[name][i]
            sprites[key] = ghost(pose, name == 'jump' and i in (1, 2, 3), True)
            tx, ty = tool_tip(pose)
            torch_tips[key] = [tx + 4, ty]
        clips[f'explorer-{name}'] = dict(frames=keys, durationMs=durations[name],
                                         loop=name in ('idle', 'walk'))
    for name in ('stamp', 'dust', 'build', 'release'):
        keys = [f'fx/{name}/{i}' for i in range(4)]
        for i, key in enumerate(keys):
            sprites[key] = effect(name, i)
        clips[name] = dict(frames=keys, durationMs=[45, 55, 70, 90], loop=False)
    add_assets(sprites, clips)
    add_character_actions(sprites, clips, torch_tips)
    legacy_count = len(sprites)
    groups = add_world(sprites)
    groups.update(add_tools(sprites))
    add_effects(sprites, clips)
    before_cast = set(clips)
    add_cast(sprites, clips, torch_tips, ghost, tool_tip, POSES['idle'][0], POSES['walk'])
    groups.update(EFFECTS)
    groups['cast-motion'] = [key for key in clips if key not in before_cast]
    add_passage(sprites, clips)
    before_execution = set(clips)
    add_execution_art(sprites, clips)
    groups['execution-motion'] = [key for key in clips if key not in before_execution]
    daylight, draw = canvas(48, 52)
    window(draw, 4, 0, night=False)
    sprites['tile/window-day'] = daylight
    groups['scenery'].append('tile/window-day')
    atlas = Image.new('RGBA', (2048, 2048))
    rows = {}
    x = y = 2
    row_height = 0
    for i, (name, image) in enumerate(sprites.items()):
        width = 1024 if i < legacy_count else atlas.width
        if i == legacy_count or x + image.width + 2 > width:
            x, y, row_height = 2, y + row_height + 4, 0
        assert y + image.height + 2 <= atlas.height, name
        assert image.getbbox(), name
        atlas.paste(image, (x, y))
        w, h = image.size
        rows[name] = dict(frame=dict(x=x, y=y, w=w, h=h), rotated=False,
                          trimmed=False, spriteSourceSize=dict(x=0, y=0, w=w, h=h),
                          sourceSize=dict(w=w, h=h))
        x += w + 4
        row_height = max(row_height, h)
    atlas = atlas.crop((0, 0, atlas.width, y + row_height + 2))
    PUBLIC.mkdir(parents=True, exist_ok=True)
    image_path = PUBLIC / 'manor.png'
    atlas.save(image_path, optimize=True)
    data = dict(frames=rows, meta=dict(image='manor.png', format='RGBA8888',
                                     size=dict(w=atlas.width, h=atlas.height), scale='1'))
    lines = ',\n'.join(f'    {json.dumps(k)}: {json.dumps(v)}' for k, v in rows.items())
    (PUBLIC / 'manor.json').write_text(
        '{\n  "frames": {\n' + lines + '\n  },\n  "meta": '
        + json.dumps(data['meta']) + '\n}\n', encoding='utf-8',
    )
    motion = dict(
        size=[400, 224], anchors={'ghost': [22, 42], 'fx': [35, 35],
                                  'room': [0, 72], 'memory': [0, 21], 'torch': [0, 39],
                                  'expansionFx': [43, 33], 'marker': [18, 38],
                                  'kitFx': [48, 43], 'ui': [11, 11], 'door': [30, 62]},
        facing='right', flipX=True, clips=clips, torchTips=torch_tips,
        editContactMs=170, fxLifeMs=260, jumpLandMs=405,
        actions={
            'addLine': dict(actor='work', effect='stamp', end='tile/new'),
            'replaceLine': dict(actor='work', effect='stamp', end='tile/fixed'),
            'removeLine': dict(actor='work', effect='dust', end=None),
            'addFunction': dict(actor='work', effect='build', end='room/active'),
            'skipLine': dict(actor='jump', effect='dust', end=None),
            'freeAllocation': dict(actor='work', effect='release', end='memory/released'),
        },
        states={'functionUncalled': 'room/dormant',
                'allocationOutstanding': 'memory/allocated', 'leak': 'memory/unlinked',
                'null': 'memory/null', 'uninitialized': 'memory/puddle',
                'released': 'memory/released', 'arrayBounds': 'memory/array-end',
                'danglingPointer': 'memory/loose-rope', 'useAfterFree': 'memory/sunk-plank',
                'basementOverflow': 'memory/overflow', 'lockedDoor': 'door/locked',
                'programExit': 'door/exit', 'breakpointMarker': 'prop/checkpoint',
                'resumeMarker': 'prop/resume', 'faultMarker': 'prop/memorial'},
        cues={
            'stopAtBreakpoint': dict(actor='explorer-brake', effect='dust', contactMs=55),
            'inspectValue': dict(actor='explorer-inspect', effect='scan', contactMs=135),
            'trapFall': dict(actor='explorer-fall', effect='collapse', contactMs=65),
            'allocationCreated': dict(effect='allocate', end='memory/allocated'),
            'patchRebuild': dict(effect='rebuild', end='prop/resume'),
            **CUES,
        },
        gallery=groups,
    )
    sound = write_sounds(PUBLIC / 'audio')
    motion['sound'] = sound
    motion['soundCues'] = {
        'installPlank': 'hammer', 'replacePlank': 'hammer', 'removePlank': 'pry',
        'assembleFunction': 'build-room', 'removeFunction': 'saw', 'confirmPatch': 'seal-paper',
        'cancelPatch': 'seal-cancel', 'rejectPatch': 'seal-reject', 'resumeAfterPatch': 'reconstruct',
        'cleanseRuntime': 'cleanup', 'inspectValue': 'detector-normal',
        'stopAtBreakpoint': 'skid', 'trapFall': 'drop', 'allocationCreated': 'lift',
        'puddleFall': 'splash', 'writeReadonly': 'spark', 'assertFailed': 'collapse',
        'threadsDeadlocked': 'lock', 'watchChanged': 'watch-bell', 'showRecording': 'tape-rewind',
    }
    (PUBLIC / 'motion.json').write_text(json.dumps(motion, indent=2) + '\n', encoding='utf-8')
    if preview_path:
        template = (ROOT / 'preview.template').read_text(encoding='utf-8')
        encoded = base64.b64encode(image_path.read_bytes()).decode('ascii')
        preview_path.parent.mkdir(parents=True, exist_ok=True)
        preview = template.replace(
            '/* MANOR_DATA */', 'const [atlas, motion] = ' + json.dumps([data, motion]) + ';',
        ).replace('/* MANOR_TEXTURE */', json.dumps('data:image/png;base64,' + encoded))
        audio = {
            name: 'data:audio/wav;base64,'
            + base64.b64encode((PUBLIC / item['file']).read_bytes()).decode('ascii')
            for name, item in sound.items()
        }
        preview = preview.replace('/* MANOR_AUDIO */', json.dumps(audio))
        preview_path.write_text(preview, encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--preview', type=Path, help='Optional standalone art preview HTML.')
    output(parser.parse_args().preview)
