"""Modular manor rooms, readable C objects, and distinct failure silhouettes."""
from expansion import BRASS, EMBER, INK, LIGHT, MINT, SALT, TEAL, WALL, WOOD
from expansion import beam, plate, rect

PAPER = '#d8aa86'
STONE = '#777084'
BLUE = '#759bbd'
PLUM = '#765467'


def diamond(d, x, y, radius, color):
    d.polygon([(x, y-radius), (x+radius, y), (x, y+radius), (x-radius, y)],
              fill=color, outline=INK)


def inkline(d, points, color, width=2):
    d.line(points, fill=INK, width=width+2)
    d.line(points, fill=color, width=width)


def lamp(d, x, y, lit):
    inkline(d, (x+4, y+6, x+4, y+20, x-5, y+20), WOOD)
    rect(d, x-8, y+1, 13, 13, INK)
    rect(d, x-6, y+3, 9, 8, SALT if lit else STONE)
    rect(d, x-4, y+5, 5, 5, BRASS if lit else WALL)
    rect(d, x-9, y+13, 15, 3, WOOD)


def architectural(kind):
    im, d = plate(48, 48)
    if kind in ('floor-inner', 'floor-cap', 'floor-corner', 'support'):
        if kind == 'support':
            beam(d, 5, 8, 38, 7)
            beam(d, 8, 15, 7, 33)
            beam(d, 33, 15, 7, 33)
            inkline(d, (13,43,33,16), WOOD, 3)
            inkline(d, (14,16,34,43), LIGHT, 2)
        else:
            right = 41 if kind == 'floor-cap' else 48
            beam(d, 0, 30, right, 10)
            for x in range(0, right, 12):
                rect(d, x, 32, 1, 6, WALL)
            if kind == 'floor-corner':
                beam(d, 32, 7, 9, 32)
                rect(d, 36, 10, 2, 5, BRASS)
        return im
    if kind in ('trim', 'wall-corner'):
        beam(d, 0, 24, 48, 7)
        if kind == 'wall-corner':
            beam(d, 4, 2, 8, 44)
            rect(d, 7, 8, 2, 9, BRASS)
        return im
    if kind == 'window':
        d.polygon([(6,42),(6,20),(14,7),(24,3),(34,7),(42,20),(42,42)],
                  fill=INK)
        d.polygon([(9,40),(9,21),(16,10),(24,7),(32,10),(39,21),(39,40)],
                  fill=BLUE)
        d.ellipse((27,14,34,21), fill=SALT)
        d.polygon([(10,37),(18,28),(22,33),(29,25),(38,36),(38,40),(10,40)],
                  fill='#4c506c')
        beam(d, 7, 40, 35, 5)
        rect(d, 23, 9, 3, 31, WALL)
        rect(d, 9, 24, 30, 2, WALL)
        return im
    lamp(d, 26, 12, kind == 'sconce-on')
    return im


def furnishing(kind):
    im, d = plate(64, 48)
    if kind in ('workbench', 'argument-rack', 'global-rack', 'return-stand',
                'basement-rack', 'freight-lift', 'recursion-landing'):
        if kind == 'workbench':
            beam(d, 5, 24, 54, 10)
            for x in (8, 48):
                beam(d, x, 34, 7, 12)
            beam(d, 15, 37, 34, 6)
            rect(d, 15, 19, 13, 5, WALL)
            diamond(d, 43, 21, 4, MINT)
        elif kind == 'return-stand':
            beam(d, 12, 25, 40, 8)
            beam(d, 27, 32, 10, 14)
            beam(d, 18, 43, 28, 5)
            diamond(d, 32, 16, 7, MINT)
        elif kind == 'freight-lift':
            for x in (9, 47):
                beam(d, x, 2, 8, 46)
            beam(d, 9, 2, 46, 8)
            for x in (23, 39):
                inkline(d, (x,10,x,37), PAPER)
            beam(d, 14, 36, 36, 10)
            d.ellipse((26,3,37,13), fill=INK, outline=BRASS, width=2)
        elif kind == 'recursion-landing':
            for n in range(3):
                x, y = 4 + n*12, 33 - n*11
                beam(d, x, y, 30, 8)
                inkline(d, (x+5,y+8,x+5,46), WOOD)
                rect(d, x+7, y+2, 4+n*2, 2, MINT)
        else:
            for x in (7, 50):
                beam(d, x, 6, 7, 40)
            for y in (8, 25, 42):
                beam(d, 7, y, 50, 5)
            for n, x in enumerate((16, 28, 40)):
                tint = (BRASS, MINT, EMBER)[n]
                if kind == 'argument-rack':
                    diamond(d, x+3, 20, 4, tint)
                elif kind == 'global-rack':
                    rect(d, x, 28, 8, 12, PLUM)
                    rect(d, x+1, 30, 6, 3, tint)
                else:
                    beam(d, x, 34-n*2, 11, 7)
        return im
    if kind == 'painting':
        beam(d, 17, 7, 30, 34)
        rect(d, 21, 12, 22, 24, '#394255')
        d.ellipse((32, 15, 39, 22), fill=SALT)
        d.polygon([(21,33),(29,22),(36,32),(41,25),(42,36),(21,36)], fill=TEAL)
    elif kind == 'rug':
        d.ellipse((3,27,60,44), fill=INK, outline=PAPER, width=2)
        d.ellipse((8,29,55,42), fill=PLUM, outline=EMBER)
        diamond(d, 32, 35, 6, PAPER)
    elif kind == 'candelabrum':
        inkline(d, (32,13,32,40,22,44,43,44), WOOD)
        inkline(d, (20,17,22,25,32,29,42,25,44,17), BRASS)
        for x, y in ((20,12),(32,8),(44,12)):
            rect(d,x-2,y+4,5,8,PAPER)
            diamond(d,x,y,4,SALT)
    elif kind == 'plant':
        d.polygon([(19,31),(45,31),(42,45),(23,45)], fill=WOOD, outline=INK, width=2)
        inkline(d,(32,31,30,17,33,7),TEAL)
        for x,y in ((23,14),(40,20),(20,24),(34,10)):
            d.ellipse((x-6,y-3,x+6,y+3),fill=TEAL,outline=MINT)
    else:
        beam(d,12,12,40,21)
        rect(d,17,17,30,11,WALL)
        for x in (20,26,32,38):
            rect(d,x,21,3,2,PAPER)
    return im


def room_door(kind):
    im, d = plate(60, 64)
    shell = [(4,60),(4,22),(11,12),(20,4),(39,4),(49,12),(55,22),(55,60)]
    inner = [(10,58),(10,24),(23,10),(36,10),(49,24),(49,58)]
    accents = {
        'call': MINT, 'return': BLUE, 'sealed': STONE, 'lit': BRASS,
        'visited': PAPER, 'failed-exit': EMBER, 'hidden': WALL, 'decision': BRASS,
    }
    color = accents[kind]
    d.polygon(shell,fill=WOOD,outline=INK,width=2)
    d.polygon(inner,fill='#2b2638',outline=color,width=2)
    if kind in ('sealed','hidden'):
        rect(d,15,26,31,29,WALL)
        for x in (19,27,35,43):
            rect(d,x,29,1,25,INK)
        if kind == 'sealed':
            inkline(d,(14,45,45,29),STONE,4)
            rect(d,33,42,5,7,BRASS)
        else:
            d.line((17,34,43,34),fill=PLUM)
            d.line((17,43,43,43),fill=PLUM)
    elif kind in ('lit','visited'):
        lamp(d,31,21,kind=='lit')
        rect(d,18,47,24,9,BRASS if kind=='lit' else PLUM)
    elif kind in ('failed-exit','decision'):
        if kind=='failed-exit':
            d.polygon([(19,28),(40,23),(43,49),(21,50)],fill='#673746')
            inkline(d,(23,30,38,44),EMBER,3)
            inkline(d,(38,30,23,44),EMBER,3)
        else:
            inkline(d,(30,47,30,37,20,27),BRASS,3)
            inkline(d,(30,37,40,27),MINT,3)
    else:
        arrow = [(19,33),(32,33),(32,28),(42,37),(32,46),(32,41),(19,41)]
        if kind=='return':
            arrow = [(60-x,y) for x,y in arrow]
        d.polygon(arrow,fill=color,outline=INK)
    beam(d,3,59,54,5)
    return im


def memory(kind):
    im, d = plate(76, 48)
    if kind in ('value','array','string','array-selected','array-guard','freed-alias','value-dirty'):
        slots = 1 if kind.startswith('value') else 4
        width = 28 if slots==1 else 17
        left = (76-width*slots)//2
        for i in range(slots):
            x = left + i*width
            if kind == 'freed-alias':
                d.rectangle((x,29,x+width-3,37),outline=PLUM)
                rect(d,x+3,34,3,1,STONE)
            else:
                beam(d,x,27,width-1,11)
                rect(d,x+width//2-1,31,2,2,SALT)
                if slots>1:
                    rect(d,x+width//2-1,20,2,3,BRASS)
        if kind == 'array-selected':
            d.rectangle((left+width-1,24,left+2*width-1,40),outline=MINT)
        if kind == 'array-guard':
            inkline(d,(63,29,63,13,73,13,73,38),MINT)
        if kind == 'string':
            d.ellipse((60,29,66,35),outline=MINT,width=2)
        if kind == 'freed-alias':
            inkline(d,(0,9,17,12,32,24,49,35),BRASS)
            diamond(d,50,35,4,EMBER)
        if kind == 'value-dirty':
            diamond(d,38,19,5,EMBER)
        return im
    if kind in ('record','record-open'):
        beam(d,10,18,56,24)
        for x in (28,47):
            rect(d,x,22,2,16,INK)
        if kind == 'record-open':
            for i,x in enumerate((15,33,51)):
                beam(d,x,24+i%2*7,12,11)
                rect(d,x+4,28+i%2*7,3,2,MINT if i==1 else BRASS)
        else:
            beam(d,8,16,60,8)
            rect(d,34,28,9,4,BRASS)
        return im
    if kind in ('rope-source','rope-target','rope-junction','rope-straight','rope-bend','rope-frayed'):
        if kind in ('rope-source','rope-target','rope-junction'):
            x = 37
            beam(d,x-10,29,22,9)
            d.ellipse((x-6,17,x+6,30),outline=INK,width=4)
            d.ellipse((x-5,18,x+5,29),outline=MINT if kind=='rope-target' else BRASS,width=2)
            if kind=='rope-junction':
                inkline(d,(4,7,22,9,37,23,52,9,71,7),BRASS)
        else:
            points = {
                'rope-straight':(0,24,28,25,52,25,75,24),
                'rope-bend':(0,8,23,11,39,27,57,36,75,35),
                'rope-frayed':(0,9,22,11,40,29,53,32),
            }[kind]
            inkline(d,points,BRASS)
            if kind=='rope-frayed':
                for dx,dy in ((8,-4),(9,1),(4,5)):
                    d.line((52,31,52+dx,31+dy),fill=PAPER)
        return im
    raise ValueError(kind)


def fail_state(kind):
    im, d = plate(72, 52)
    if kind in ('double-free','cracked-floor'):
        beam(d,6,29,60,13)
        inkline(d,(28,27,35,32,31,36,45,44,48,49),EMBER)
        if kind == 'double-free':
            inkline(d,(15,16,30,28),WOOD,4)
            inkline(d,(12,19,20,12),MINT,4)
            rect(d,44,17,4,3,EMBER)
    elif kind in ('stack-overflow','recursion-base'):
        for i in range(4):
            beam(d,13+i*7,39-i*9,27,8)
        if kind == 'stack-overflow':
            inkline(d,(35,9,43,15,37,20,48,27),EMBER)
            for x,y in ((62,13),(56,7),(65,20)):
                rect(d,x,y,3,3,BRASS)
        else:
            rect(d,13,39,27,2,MINT)
    elif kind in ('sealed-vitrine','copy-box'):
        beam(d,12,36,48,10)
        d.polygon([(15,36),(15,17),(22,10),(52,10),(58,17),(58,36)],
                  fill='#39455c',outline=INK,width=2)
        rect(d,24,19,24,12,PLUM)
        if kind=='sealed-vitrine':
            d.polygon([(35,14),(29,24),(35,24),(32,34),(43,22),(36,22)],fill=BRASS)
        else:
            diamond(d,37,25,6,MINT)
    elif kind in ('assert-curse','silent-error'):
        if kind=='assert-curse':
            d.polygon([(17,47),(17,20),(27,8),(44,8),(55,20),(55,47)],
                      fill=STONE,outline=INK,width=2)
            inkline(d,(28,17,38,23,32,28,47,42),EMBER)
        else:
            beam(d,13,18,46,29)
            rect(d,17,22,36,20,PAPER)
            rect(d,23,26,18,2,WALL)
            inkline(d,(31,32,40,39),EMBER)
            inkline(d,(40,32,31,39),EMBER)
    elif kind in ('house-active','house-zombie','house-crowd'):
        offsets = (2,20,38) if kind=='house-crowd' else (17,)
        for x in offsets:
            d.polygon([(x,28),(x+6,28),(x+6,20),(x+20,8),(x+32,20),
                       (x+32,46),(x,46)],fill=WALL,outline=INK,width=2)
            rect(d,x+22,36,6,9,INK)
            rect(d,x+10,29,7,6,BRASS if kind=='house-active' else STONE)
        if kind=='house-zombie':
            d.ellipse((53,33,60,40),fill=STONE)
            rect(d,54,39,5,7,STONE)
    elif kind in ('fd-open','deadlock','self-lock','wait-empty','loop-repeat'):
        beam(d,4,42,64,7)
        for x in (9,45):
            d.polygon([(x,43),(x,22),(x+9,11),(x+17,11),(x+23,22),(x+23,43)],
                      fill=WALL,outline=INK,width=2)
        if kind in ('fd-open','wait-empty'):
            for x in (11,47) if kind=='fd-open' else (11,):
                d.polygon([(x,22),(x+9,26),(x+9,40),(x,43)],fill=BRASS)
            if kind=='wait-empty':
                d.ellipse((32,16,42,26),outline=PAPER,width=2)
                inkline(d,(37,19,37,22,39,23),BRASS,1)
        elif kind=='loop-repeat':
            d.arc((21,8,49,39),50,334,fill=MINT,width=3)
            d.polygon([(47,10),(50,22),(39,18)],fill=MINT)
        else:
            inkline(d,(24,30,46,30),STONE,3)
            for x in (30,40) if kind=='deadlock' else (35,):
                d.arc((x-5,24,x+5,32),180,360,fill=EMBER,width=2)
                rect(d,x-5,29,11,8,EMBER)
                rect(d,x-1,31,2,4,INK)
    else:
        raise ValueError(kind)
    return im


GROUPS = {
    'scenery': (
        (architectural, 'tile', ('floor-inner','floor-cap','floor-corner','support','trim',
                                 'wall-corner','window','sconce-off','sconce-on')),
        (furnishing, 'room', ('workbench','argument-rack','global-rack','return-stand',
                              'basement-rack','freight-lift','recursion-landing','nameplate')),
        (furnishing, 'decor', ('painting','rug','candelabrum','plant')),
        (room_door, 'door', ('call','return','sealed','lit','visited','failed-exit','hidden','decision')),
    ),
    'values': (
        (memory, 'value', ('value','value-dirty','array','string','array-selected','array-guard',
                           'record','record-open','freed-alias')),
        (memory, 'pointer', ('rope-source','rope-target','rope-junction','rope-straight',
                             'rope-bend','rope-frayed')),
    ),
    'hazards': (
        (fail_state, 'hazard', ('double-free','cracked-floor','stack-overflow','recursion-base',
                                'sealed-vitrine','copy-box','assert-curse','silent-error',
                                'house-active','house-zombie','house-crowd','fd-open','deadlock',
                                'self-lock','wait-empty','loop-repeat')),
    ),
}


def add_world(sprites):
    groups = {}
    for group, families in GROUPS.items():
        groups[group] = []
        for draw, namespace, names in families:
            for name in names:
                key = f'{namespace}/{name}'
                sprites[key] = draw(name)
                groups[group].append(key)
    return groups
