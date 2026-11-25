"""Pixel motion for edits, hazards, time reconstruction, and the crew."""
import math
from PIL import Image

from expansion import BRASS, EMBER, INK, LIGHT, MINT, SALT, TEAL, WALL, WOOD
from expansion import beam, plate, rect
from worldkit import diamond, inkline

VIOLET = '#ba9ad2'
BLUE = '#89b6d5'
FX_ANCHOR = (48, 43)


def place(im, frames, key, x, y):
    layer = frames[key]
    im.alpha_composite(layer, (round(x-layer.width/2), round(y-layer.height)))


def fragments(d, frame, color, count=10, heavy=False):
    for n in range(count):
        turn = 0.81+n*2.4
        vx = math.cos(turn)
        vy = math.sin(turn)
        x = 48 + round(vx*(5+frame*(2+n%4)))
        y = 40 + round(vy*(6+frame*2) + frame*frame*(0.48 if heavy else 0.14))
        length = 2+(n%3)
        d.line((x,y,x+round(vx*length),y-2),fill=color,width=1+n%2)


def effect(kind, frame, frames):
    im,d = plate(96,72)
    if kind in ('nail','pry','lift','replace','build-room','remove-room'):
        if kind in ('build-room','remove-room'):
            heights = (7,16,24,31,38,42)
            height = heights[frame if kind=='build-room' else 5-frame]
            for x in (24,68):
                beam(d,x,49-height,6,height)
            beam(d,24,49-height,50,6)
            if height>24:
                inkline(d,(30,49,48,50-height,68,49),WOOD)
        elif kind in ('pry','lift'):
            x,y = (36+frame*2,43-frame*5)
            if kind=='pry':
                inkline(d,(13,46,35,40,39,29-frame*2),MINT,3)
            place(im,frames,'tile/wood',x+10,y+7)
        elif kind=='replace':
            place(im,frames,'tile/wood',26-frame*3,43-frame*3)
            place(im,frames,'tile/new',71-frame*5,23+frame*4)
        else:
            rect(d,43,31+frame*2,4,14-frame,INK)
            rect(d,44,33+frame*2,2,10-frame,SALT)
            rect(d,41,31+frame*2,8,2,LIGHT)
        if frame>=1:
            fragments(d,frame-1,BRASS,heavy=True)
        return im
    if kind in ('seal-apply','seal-cancel','seal-reject','runtime-cleanse','reconstruct'):
        if kind=='reconstruct':
            spread = (46,37,24,13,24,40)[frame]
            for x in range(8,89,13):
                shift = (x%4-2)*spread//4
                rect(d,x+shift,24+frame,8,25-frame,LIGHT if x%3 else VIOLET)
                rect(d,x+shift,24+frame,8,2,SALT)
            d.arc((4+frame,25,91-frame,61),13,166,fill=MINT,width=2)
        elif kind=='runtime-cleanse':
            for i in range(3):
                radius = 8+frame*4+i*6
                d.arc((48-radius,36-radius//2,48+radius,36+radius//2),
                      i*41,180+i*60,fill=VIOLET,width=2)
        else:
            variant = {'seal-apply':'applied','seal-cancel':'removed','seal-reject':'rejected'}[kind]
            x = 48+frame*5 if kind=='seal-cancel' else 48
            y = 57-frame*4 if kind=='seal-cancel' else 53+min(4,frame)
            place(im,frames,'seal/'+variant,x,y)
        if frame>=1:
            fragments(d,frame-1,EMBER if kind=='seal-reject' else VIOLET,count=8)
        return im
    if kind in ('rope-bind','rope-unbind','route-switch','return-value'):
        if kind.startswith('rope'):
            y = 18+(frame*4 if kind=='rope-bind' else (5-frame)*4)
            inkline(d,(4,18,22,17,44,y-3,58,y+3,80,y+3),BRASS)
            d.ellipse((77,y-1,86,y+7),outline=SALT,width=2)
        elif kind=='route-switch':
            if frame<3:
                inkline(d,(16,45,43,36,74,22),STONE_COLOR,3)
                inkline(d,(43,36,75,55),MINT,3)
                d.polygon([(75,50),(84,57),(73,60)],fill=MINT)
            else:
                inkline(d,(16,45,43,36,74,22),MINT,3)
                inkline(d,(43,36,75,55),STONE_COLOR,3)
                d.polygon([(75,16),(86,20),(78,27)],fill=MINT)
        else:
            x = 22+frame*10
            y = 46-round(math.sin(frame/5*math.pi)*16)
            diamond(d,x,y,7,MINT)
            rect(d,x-2,y-2,4,2,SALT)
        return im
    if kind in ('puddle-splash','electric','petrify','deadlock','watch-ring','tape-scrub'):
        if kind=='puddle-splash':
            width=12+frame*6
            d.ellipse((48-width,38,48+width,46+frame),outline=TEAL,width=2)
            fragments(d,frame,BLUE,count=12)
        elif kind=='electric':
            x=27+frame*5
            inkline(d,(x,13,x+8,25,x+3,29,x+14,44),BRASS,3)
            fragments(d,frame,SALT,count=9)
        elif kind=='petrify':
            im.alpha_composite(frames['hazard/assert-curse'],(12,13))
            rect(d,29,23+frame*3,38,2,STONE_COLOR)
            fragments(d,frame,STONE_COLOR,count=8,heavy=True)
        elif kind=='deadlock':
            x=8+frame*6
            beam(d,x,23,14,24)
            beam(d,88-x-14,23,14,24)
            if frame>=3:
                rect(d,44,33,8,10,EMBER)
                d.arc((43,26,52,35),180,360,fill=BRASS,width=2)
        elif kind=='watch-ring':
            for n in range(3):
                radius=7+frame*4+n*6
                d.arc((48-radius,34-radius//2,48+radius,34+radius//2),
                      22+n*60,240+n*30,fill=VIOLET,width=2)
            diamond(d,48,34,4,SALT)
        else:
            for row in (20,28,36,44):
                x=5+((row+frame*13)%38)
                rect(d,x,row,95-x-(row%7),2,BLUE if row%3 else LIGHT)
            for x in (25,44):
                d.polygon([(x,28),(x-12,35),(x,42)],fill=SALT)
        return im
    raise ValueError(kind)


STONE_COLOR = '#877d91'

EFFECTS = {
    'edit-motion': ('nail','pry','lift','replace','build-room','remove-room','seal-apply',
                    'seal-cancel','seal-reject','reconstruct'),
    'runtime-motion': ('runtime-cleanse','rope-bind','rope-unbind','route-switch','return-value',
                       'puddle-splash','electric','petrify','deadlock','watch-ring','tape-scrub'),
}

CUES = {
    'installPlank': {'actor':'work','effect':'nail','end':'tile/new','contactMs':170},
    'replacePlank': {'actor':'work','effect':'replace','end':'tile/fixed','contactMs':170},
    'removePlank': {'actor':'remove','effect':'pry','contactMs':165},
    'assembleFunction': {'actor':'work','effect':'build-room','end':'room/active','contactMs':170},
    'removeFunction': {'actor':'remove','effect':'remove-room','contactMs':165},
    'confirmPatch': {'actor':'seal','effect':'seal-apply','end':'seal/applied','contactMs':145},
    'cancelPatch': {'actor':'seal','effect':'seal-cancel','contactMs':145},
    'rejectPatch': {'effect':'seal-reject','end':'seal/rejected'},
    'resumeAfterPatch': {'effect':'reconstruct','end':'prop/resume'},
    'cleanseRuntime': {'actor':'seal','effect':'runtime-cleanse','contactMs':145},
    'bindPointer': {'effect':'rope-bind','end':'pointer/rope-target'},
    'releasePointer': {'effect':'rope-unbind','end':'pointer/rope-frayed'},
    'selectBranch': {'effect':'route-switch','end':'door/decision'},
    'returnFromCall': {'actor':'explorer-door','effect':'return-value','contactMs':105},
    'puddleFall': {'actor':'explorer-fall','effect':'puddle-splash','contactMs':65},
    'writeReadonly': {'actor':'explorer-recoil','effect':'electric','contactMs':65},
    'assertFailed': {'actor':'explorer-recoil','effect':'petrify','contactMs':65},
    'threadsDeadlocked': {'effect':'deadlock','end':'hazard/deadlock'},
    'watchChanged': {'effect':'watch-ring','end':'ui/watch-triggered'},
    'showRecording': {'effect':'tape-scrub','end':'ui/tape'},
}


def add_effects(sprites, clips):
    for names in EFFECTS.values():
        for name in names:
            keys = []
            for frame in range(6):
                key = f'fx/{name}/{frame}'
                sprites[key] = effect(name, frame, sprites)
                keys.append(key)
            clips[name] = dict(frames=keys, durationMs=[55,65,65,80,95,120], loop=False)


def add_cast(sprites, clips, torch_tips, ghost, tip, idle, walk):
    """Keep the original foot pivot and helmet shape for all new poses."""
    carry = [
        ((1,0,8,2,-6,6,20,False),False),
        ((1,1,7,3,-3,4,22,False),False),
        ((0,0,7,3,4,-4,22,False),False),
        ((1,1,8,2,6,-6,20,False),False),
    ]
    remove = [
        ((2,0,8,4,-5,5,45,False),False),
        ((3,3,11,5,-6,6,48,False),False),
        ((2,1,10,4,-6,6,28,False),False),
        ((-3,2,6,2,-7,5,-16,True),False),
        (idle,False),
    ]
    seal = [
        (idle,False),
        ((1,0,8,-2,-5,5,-15,False),False),
        ((2,0,11,-2,-5,5,-10,False),False),
        ((1,1,7,1,-5,5,14,False),False),
        (idle,False),
    ]
    door = [
        (idle,False),
        ((2,1,9,1,-4,6,10,False),False),
        ((4,1,10,1,-5,7,0,False),False),
        ((2,0,7,3,-3,6,21,False),False),
    ]
    recoil = [
        (idle,False),
        ((-3,-2,5,-4,-8,8,-30,False),True),
        ((-3,4,3,3,-7,6,32,True),False),
        (idle,False),
    ]
    backstep = [
        ((-3,5,3,5,-7,5,28,False),False),
        ((-2,-3,7,-3,-9,7,-29,False),True),
        ((-1,0,6,-3,-8,6,-14,False),True),
        ((-3,4,4,5,-7,6,33,True),False),
        (idle,False),
    ]
    sequences = (
        ('carry',carry,[85]*4,'plank',True),
        ('remove',remove,[75,90,55,100,120],'pry',False),
        ('seal',seal,[65,80,70,90,115],'seal',False),
        ('explorer-door',door,[50,55,80,145],'torch',False),
        ('explorer-recoil',recoil,[65,80,110,130],'torch',False),
        ('explorer-backstep',backstep,[75,95,125,85,130],'torch',False),
        ('crew-wait',[(idle,False)],[250],'torch',True),
        ('crew-walk',[(pose,False) for pose in walk],[75]*len(walk),'torch',True),
        ('crew-possessed',[(idle,False),((0,2,6,2,-6,6,15,True),False)],
         [145,230],'torch',False),
    )
    for name, poses, timings, tool, loop in sequences:
        keys = []
        for i,(pose,air) in enumerate(poses):
            key = f'cast/{name}/{i}'
            uniform = 'crew' if name.startswith('crew-') else None
            if name=='crew-possessed':
                uniform = 'possessed'
            sprites[key] = ghost(pose,air,torch=tool=='torch',held=tool,tunic=uniform)
            if tool=='torch':
                x,y = tip(pose)
                torch_tips[key] = [x+4,y]
            keys.append(key)
        clips[name] = dict(frames=keys, durationMs=timings, loop=loop)
