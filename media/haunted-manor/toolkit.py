"""Interface glyphs and manor tools. All silhouettes remain readable in monochrome."""
from expansion import BRASS, EMBER, INK, LIGHT, MINT, SALT, TEAL, WALL, WOOD
from expansion import beam, plate, rect
from worldkit import diamond, inkline, lamp

VIOLET = '#ba9ad2'
BLUE = '#89b6d5'

GLYPHS = {
    'start': ('..#....','..####.','..###..','..####.','..#....','..#....','#####..'),
    'breakpoint': ('.......','.......','.......','#.#.#.#','.#.#.#.','.......','.......'),
    'execution': ('.###...','.#.#...','#####..','#...#..','#.###..','#...#..','#####..'),
    'selected': ('##...##','#.....#','.......','...#...','.......','#.....#','##...##'),
    'compile-error': ('..###..','.#...#.','#..#..#','#..#..#','#.....#','.#.#.#.','..###..'),
    'visited': ('.......','......#','.....#.','#...#..','.#.#...','..#....','.......'),
    'watch': ('#######','#.....#','#..#..#','#.....#','#.###.#','##...##','#.....#'),
    'watch-triggered': ('##...##','#..#..#','#.#.#.#','#..#..#','#.....#','#..#..#','##...##'),
    'watch-add': ('#####..','#...#..','#.#.#..','#####..','.#...#.','...###.','.....#.'),
    'watch-remove': ('#####..','#...#..','#.#.#..','#####..','.#.....','...###.','.......'),
    'patch-preview': ('#####..','#...#..','#...#..','#...#..','#####..','....#..','....###'),
    'patch-applied': ('#######','#.....#','#....##','##..#.#','#.##..#','#.....#','#######'),
    'patch-rejected': ('#######','#.....#','#.#.#.#','#..#..#','#.#.#.#','#.....#','#######'),
    'patch-cancel': ('..###..','.#...#.','#....##','######.','#......','.#.....','..###..'),
    'inspect-normal': ('..###..','.#...#.','#.#...#','#..#..#','#.....#','.#...#.','..###..'),
    'inspect-warning': ('..###..','.#...#.','#..#..#','#..#..#','#..#..#','.#...#.','..###..'),
    'inspect-danger': ('..###..','.#...#.','#...#.#','#..#..#','#.....#','.#...#.','..###..'),
    'notebook': ('#.#####','###...#','#.#.#.#','###...#','#.#.#.#','###...#','#.#####'),
    'bestiary': ('###.###','#..#..#','#.###.#','#.#.#.#','#.....#','#..#..#','###.###'),
    'undiscovered': ('..###..','.#...#.','....#..','...#...','...#...','.......','...#...'),
    'tool-unlocked': ('..###..','.#.....','.#.....','#####..','#...#..','#.#.#..','#####..'),
    'tool-locked': ('..###..','.#...#.','.#...#.','#######','#.....#','#..#..#','#######'),
    'call-stack': ('..###..','.#...#.','..###..','.#####.','#.....#','.#####.','#######'),
    'thread-list': ('.#...#.','###.###','.#...#.','.......','##..##.','##..##.','.......'),
    'heap-ledger': ('#######','#.#.#.#','#######','#.#.#.#','#######','#.#.#.#','#######'),
    'stdout': ('#######','#.....#','##..#.#','#.#...#','##..#.#','#.....#','#######'),
    'play': ('.#.....','.##....','.####..','.######','.####..','.##....','.#.....'),
    'pause': ('.......','.##.##.','.##.##.','.##.##.','.##.##.','.##.##.','.......'),
    'rewind': ('..#...#','.#...##','##..###','###.###','##..###','.#...##','..#...#'),
    'tape': ('#######','#.....#','#.#.#.#','#.###.#','#.....#','#.###.#','#######'),
    'success': ('..###..','.#...#.','#....##','##..#.#','#.##..#','.#...#.','..###..'),
    'failure': ('..###..','.#...#.','#.#.#.#','#..#..#','#.#.#.#','.#...#.','..###..'),
    'record': ('.......','..###..','.#####.','.#####.','.#####.','..###..','.......'),
    'battery-full': ('..###..','#######','#.###.#','#.###.#','#.###.#','#.###.#','#######'),
    'battery-low': ('..###..','#######','#.....#','#.....#','#.....#','#.###.#','#######'),
    'stamina': ('...#...','..##...','.####..','..###..','..##...','..#....','.......'),
    'exit-code': ('..###..','.#...#.','#..#..#','#.#.#.#','#..#..#','.#...#.','..###..'),
    'detect-range': ('..###..','.#...#.','#..#..#','#.###.#','#..#..#','.#...#.','..###..'),
}

TINTS = {
    'execution': BRASS, 'breakpoint': SALT, 'start': BRASS, 'watch': VIOLET,
    'watch-triggered': VIOLET, 'compile-error': EMBER, 'patch-preview': VIOLET,
    'patch-rejected': EMBER, 'patch-applied': MINT, 'selected': MINT,
    'inspect-warning': BRASS, 'inspect-danger': EMBER, 'failure': EMBER,
    'record': EMBER, 'battery-low': EMBER, 'success': MINT, 'visited': MINT,
}


def glyph(name, size=2):
    pattern = GLYPHS[name]
    im, d = plate(22, 22)
    for y,row in enumerate(pattern):
        for x,on in enumerate(row):
            if on=='#':
                rect(d,4+x*size,4+y*size,size,size,INK)
                rect(d,3+x*size,3+y*size,size,size,TINTS.get(name,SALT))
    return im


def paper_seal(kind):
    im,d = plate(44,46)
    tint = {'proposed':VIOLET,'applied':BRASS,'rejected':EMBER,'removed':BLUE}[kind]
    body = [(11,7),(31,3),(33,20),(31,35),(24,40),(20,37),(15,43),(12,32)]
    d.polygon(body,fill=tint,outline=INK,width=2)
    if kind=='proposed':
        for x,y in ((7,9),(35,9),(34,36),(8,35)):
            d.line((x,y,x+(3 if x<20 else -3),y),fill=SALT)
        for x,y in ((18,14),(24,11),(26,17),(22,22)):
            rect(d,x,y,2,3,INK)
    elif kind=='applied':
        inkline(d,(15,22,20,27,29,15),SALT,2)
        diamond(d,22,10,3,SALT)
    elif kind=='rejected':
        inkline(d,(16,15,28,29),INK)
        inkline(d,(29,15,17,29),INK)
        d.polygon([(27,29),(33,33),(31,38),(24,34)],fill=LIGHT)
    else:
        d.line((13,19,31,15),fill=INK,width=2)
        d.line((14,23,30,19),fill=INK,width=2)
        d.arc((17,22,35,38),35,198,fill=SALT,width=2)
    return im


def devised_tool(kind):
    im,d = plate(46,46)
    if kind in ('guard-cane','cleanup-wand'):
        inkline(d,(13,38,29,13,35,10,39,13),WOOD,4)
        inkline(d,(27,16,34,9,39,12),MINT if kind=='guard-cane' else VIOLET,3)
        if kind=='cleanup-wand':
            diamond(d,31,10,7,VIOLET)
    elif kind in ('plank-pack','stair-brace','copy-crate','position-tag'):
        if kind=='plank-pack':
            for x,y in ((7,27),(12,21),(10,15)):
                beam(d,x,y,31,8)
            inkline(d,(20,13,23,30),SALT)
        elif kind=='stair-brace':
            beam(d,12,11,27,6)
            for x in (14,32):
                beam(d,x,17,6,20)
            inkline(d,(17,34,34,17),MINT)
        elif kind=='copy-crate':
            beam(d,9,20,30,18)
            diamond(d,24,27,6,MINT)
            d.rectangle((16,11,27,20),outline=LIGHT,width=2)
        else:
            beam(d,21,20,6,20)
            d.polygon([(9,11),(33,11),(40,17),(33,23),(9,23)],fill=WOOD,outline=INK)
            inkline(d,(15,17,32,17),SALT,1)
    elif kind in ('rail-kit','key-order','loop-exit','drain-kit'):
        if kind=='rail-kit':
            for x in (8,35):
                beam(d,x,12,5,26)
            for y in (16,29):
                beam(d,8,y,32,5)
        elif kind=='key-order':
            for x,y,color in ((12,23,BRASS),(26,15,MINT)):
                d.ellipse((x,y,x+8,y+8),outline=color,width=2)
                inkline(d,(x+7,y+7,x+16,y+16,x+18,y+14),color,2)
        elif kind=='loop-exit':
            d.arc((9,11,35,37),35,311,fill=BRASS,width=3)
            d.polygon([(31,10),(39,17),(30,21)],fill=MINT)
        else:
            d.ellipse((6,23,39,36),fill=TEAL,outline=INK,width=2)
            inkline(d,(14,10,34,21,25,33),BLUE,3)
            rect(d,18,28,5,2,MINT)
    elif kind=='body-lantern':
        lamp(d,27,19,True)
        d.arc((16,10,31,23),180,359,fill=LIGHT,width=2)
        d.ellipse((8,39,36,44),outline=BRASS)
    else:
        for x,y in ((10,28),(27,20)):
            rect(d,x,y,7,12,VIOLET)
            rect(d,x+1,y-4,4,6,LIGHT)
        d.line((6,40,39,40),fill=WOOD,width=2)
    return im


def add_tools(sprites):
    ui = []
    for name in GLYPHS:
        key = f'ui/{name}'
        sprites[key] = glyph(name)
        ui.append(key)
    seals = []
    for kind in ('proposed','applied','rejected','removed'):
        key = f'seal/{kind}'
        sprites[key] = paper_seal(kind)
        seals.append(key)
    for kind in ('guard-cane','cleanup-wand','plank-pack','stair-brace','copy-crate',
                 'position-tag','rail-kit','key-order','loop-exit','drain-kit',
                 'body-lantern','reap-kit'):
        key = f'tool/{kind}'
        sprites[key] = devised_tool(kind)
        seals.append(key)
    light, d = plate(96, 70)
    for i in range(8):
        d.ellipse((i*4, i*3, 95-i*4, 69-i*3), fill=(255,203,137,9+i*4))
    sprites['light/lantern-pool'] = light
    return {'interface': ui, 'tools': [*seals,'light/lantern-pool']}
