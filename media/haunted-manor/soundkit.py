"""Original mono sound cues. The recipes are the editable source."""
import math
import random
import struct
import wave

RATE = 22050
TAU = 2 * math.pi

# onset seconds, length seconds, start/end hertz, voice, gain
SOUNDS = {
    'wood-step': [(0,.16,118,72,'wood',.30),(.03,.10,75,47,'noise',.10)],
    'night-creak': [(0,.31,186,79,'creak',.24),(.08,.12,95,62,'wood',.13)],
    'skid': [(0,.31,155,57,'noise',.28),(.08,.19,92,65,'creak',.18)],
    'jump': [(0,.18,125,273,'creak',.16),(.01,.14,127,52,'wood',.21)],
    'land': [(0,.24,120,46,'wood',.42),(.06,.15,145,80,'noise',.10)],
    'hammer': [(0,.27,180,67,'wood',.47),(.008,.14,580,335,'metal',.23)],
    'pry': [(0,.25,169,258,'creak',.26),(.21,.14,110,53,'wood',.27)],
    'saw': [(0,.22,115,90,'noise',.22),(.15,.20,92,108,'noise',.20),
            (.31,.21,110,89,'noise',.16)],
    'build-room': [(0,.25,116,67,'wood',.25),(.14,.20,142,76,'wood',.30),
                   (.27,.27,192,88,'wood',.33),(.28,.2,460,298,'metal',.12)],
    'seal-paper': [(0,.19,819,375,'noise',.17),(.08,.20,178,80,'wood',.26),
                   (.12,.28,491,706,'glass',.17)],
    'seal-cancel': [(0,.26,515,141,'noise',.20),(.12,.24,356,239,'glass',.19)],
    'seal-reject': [(0,.24,213,162,'creak',.24),(.12,.30,172,112,'wood',.24)],
    'cleanup': [(0,.35,306,392,'glass',.20),(.08,.35,456,661,'glass',.16)],
    'solid-knock': [(0,.15,220,107,'wood',.34),(.14,.19,207,101,'wood',.29)],
    'hollow-knock': [(0,.43,114,66,'sine',.34),(.025,.32,108,54,'wood',.16)],
    'door-open': [(0,.50,98,161,'creak',.26),(.38,.17,199,90,'wood',.23)],
    'door-close': [(0,.29,125,76,'wood',.45),(.04,.14,432,171,'metal',.16)],
    'lock': [(0,.12,664,481,'metal',.27),(.10,.18,420,210,'metal',.24)],
    'detector-normal': [(0,.16,736,736,'sine',.18)],
    'detector-warning': [(0,.14,510,620,'sine',.17),(.17,.16,609,663,'sine',.16)],
    'detector-danger': [(0,.12,745,582,'metal',.17),(.14,.13,748,584,'metal',.17),
                        (.28,.16,784,497,'metal',.17)],
    'watch-bell': [(0,.55,645,644,'glass',.30),(.086,.41,863,862,'glass',.19)],
    'lift': [(0,.54,95,126,'creak',.25),(.16,.35,90,127,'metal',.18),
             (.45,.22,179,64,'wood',.25)],
    'drop': [(0,.44,169,45,'sine',.26),(.22,.29,114,47,'wood',.35)],
    'collapse': [(0,.50,114,44,'noise',.34),(.07,.29,143,58,'wood',.36),
                 (.21,.28,115,49,'wood',.29),(.34,.22,99,38,'wood',.21)],
    'splash': [(0,.38,365,79,'noise',.32),(.07,.32,182,50,'sine',.24),
               (.20,.20,240,310,'sine',.11)],
    'spark': [(0,.19,658,340,'noise',.35),(.02,.29,398,178,'metal',.22)],
    'tape-click': [(0,.15,252,88,'wood',.24),(.06,.12,401,210,'metal',.12)],
    'tape-rewind': [(0,.41,127,482,'creak',.20),(.05,.31,288,595,'noise',.17),
                    (.38,.13,245,75,'wood',.20)],
    'reconstruct': [(0,.48,173,259,'glass',.17),(.10,.45,262,391,'glass',.19),
                    (.22,.49,392,523,'glass',.20),(.52,.20,208,95,'wood',.15)],
    'success': [(0,.32,392,392,'glass',.22),(.15,.36,493,494,'glass',.22),
                (.28,.55,587,588,'glass',.22)],
    'failure': [(0,.36,247,220,'sine',.23),(.19,.47,195,146,'creak',.24)],
}

AMBIENT = {
    'day-ambience': (4, ((13,.12),(79,.16),(103,.21),(151,.15))),
    'night-ambience': (5, ((11,.17),(31,.18),(76,.29),(117,.18))),
}


def voice(kind, phase, raw, smooth):
    if kind=='wood':
        return .61*math.sin(phase)+.21*math.sin(phase*2.39)+.25*smooth
    if kind=='noise':
        return .64*smooth+.22*raw+.12*math.sin(phase)
    if kind=='glass':
        return .65*math.sin(phase)+.22*math.sin(phase*2.01)+.12*math.sin(phase*3.99)
    if kind=='metal':
        return .56*math.sin(phase)+.27*math.sin(phase*2.74)+.19*math.sin(phase*5.1)
    if kind=='creak':
        return math.sin(phase+1.9*smooth)*.64+.28*math.sin(phase*3.2)
    return math.sin(phase)


def render(events):
    count = round((max(start+length for start,length,*_ in events)+.035)*RATE)
    result = [0.0]*count
    for lane,(start,length,first,last,kind,gain) in enumerate(events):
        rng = random.Random(811+lane*29)
        phase = smooth = 0.0
        extent = int(length*RATE)
        offset = int(start*RATE)
        for i in range(extent):
            u = i/extent
            raw = rng.uniform(-1,1)
            smooth += .19*(raw-smooth)
            phase += TAU*(first+(last-first)*u)/RATE
            attack = min(1,i/(.007*RATE))
            envelope = attack*(1-u)**(1.45 if kind in ('sine','glass','creak') else 2.45)
            result[offset+i] += gain*envelope*voice(kind,phase,raw,smooth)
    return result


def render_ambient(seconds, bands):
    count = RATE*seconds
    result = []
    for i in range(count):
        t = i/count*TAU
        air = sum(gain*math.sin(cycles*t+index*1.4)
                  for index,(cycles,gain) in enumerate(bands))
        result.append(air*(.059+.027*math.sin(t)))
    return result


def write_wav(path, samples):
    pcm = bytearray()
    for sample in samples:
        pcm += struct.pack('<h',round(32767*max(-1,min(1,sample))))
    with wave.open(str(path),'wb') as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes(pcm)


def write_sounds(directory):
    directory.mkdir(parents=True,exist_ok=True)
    atlas = {}
    for name,sequence in SOUNDS.items():
        samples = render(sequence)
        write_wav(directory/f'{name}.wav',samples)
        atlas[name] = dict(file=f'audio/{name}.wav', loop=False)
    for name,(seconds,bands) in AMBIENT.items():
        write_wav(directory/f'{name}.wav',render_ambient(seconds,bands))
        atlas[name] = dict(file=f'audio/{name}.wav',loop=True)
    return atlas
