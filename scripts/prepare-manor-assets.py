"""Extract the models BooBug uses and keep the original license bytes."""
import hashlib
import json
import struct
import subprocess
from argparse import ArgumentParser
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

MODELS = {
    'dungeon': ('tile_large', 'wood_large_dark', 'wall', 'wall_half', 'wall_archedwindow_gated',
                'wall_doorway_sides', 'pillar_decorated', 'table_medium_tablecloth_decorated_B',
                'table_medium_decorated_A', 'shelf_large', 'chair', 'candle_lit',
                'banner_patternA_red', 'banner_patternA_blue', 'stairs_long',
                'floor_dirt_large', 'floor_tile_small_decorated', 'torch_lit',
                'chest', 'sword_shield_broken'),
    'halloween': ('arch', 'pumpkin_orange_jackolantern', 'tree_dead_large_decorated',
                  'fence', 'shrine_candles', 'coffin_decorated', 'crypt',
                  'pumpkin_yellow_jackolantern', 'plaque_candles', 'bench_decorated',
                  'lantern_standing', 'tree_pine_orange_medium'),
    'kenney': ('gravestone-cross', 'gravestone-broken', 'gravestone-round',
               'lantern-candle', 'grave', 'iron-fence', 'character-ghost'),
}


def archive_member(archive, suffix):
    matches = [name for name in archive.namelist() if name.endswith(suffix)]
    if len(matches) != 1:
        raise ValueError(f'Expected one {suffix} in {archive.filename}, got {matches}')
    return matches[0]


def pad(data, fill=b'\0'):
    return data + fill * (-len(data) % 4)


def as_glb(archive, entry, clips=None):
    data = archive.read(entry)
    directory = PurePosixPath(entry).parent
    if data[:4] == b'glTF':
        json_size = struct.unpack_from('<I', data, 12)[0]
        gltf = json.loads(data[20:20 + json_size])
        binary = data[28 + json_size:]
    else:
        gltf = json.loads(data)
        blob = gltf['buffers'][0].pop('uri')
        binary = archive.read(str(directory / blob))
    if clips is not None:
        gltf['animations'] = [a for a in gltf['animations'] if a['name'] in clips]
        if {a['name'] for a in gltf['animations']} != clips:
            raise ValueError(f'Missing animations in {entry}')
        binary = trim_animation_data(gltf, binary)
    if len(gltf['buffers']) != 1:
        raise ValueError(f'{entry} has multiple buffers')
    for image in gltf.get('images', []):
        uri = image.pop('uri', None)
        if uri is None:
            continue
        # The upstream Godot/UE export spells this shipped file differently.
        if uri == 'T_Eye_Normal_png.png':
            uri = 'T_Eye_Normal.png'
        texture = archive.read(str(directory / uri))
        if 'Superhero_Female_FullBody' in entry and max(struct.unpack_from('>II', texture, 16)) > 768:
            texture = subprocess.run([
                'ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-i', 'pipe:0',
                '-vf', 'scale=768:768:force_original_aspect_ratio=decrease', '-frames:v', '1',
                '-f', 'image2pipe', '-c:v', 'png', 'pipe:1',
            ], input=texture, capture_output=True, check=True).stdout
        binary = pad(binary)
        image['bufferView'] = len(gltf['bufferViews'])
        image.setdefault('mimeType', 'image/png')
        gltf['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary),
                                   'byteLength': len(texture)})
        binary += texture
    gltf['buffers'][0]['byteLength'] = len(binary)
    document = pad(json.dumps(gltf, separators=(',', ':')).encode(), b' ')
    binary = pad(binary)
    chunks = struct.pack('<I4s', len(document), b'JSON') + document
    chunks += struct.pack('<I4s', len(binary), b'BIN\0') + binary
    return struct.pack('<4sII', b'glTF', 2, 12 + len(chunks)) + chunks


def trim_animation_data(gltf, binary):
    accessors = gltf['accessors']
    geometry = {a for mesh in gltf['meshes'] for p in mesh['primitives']
                for a in (*p['attributes'].values(), p['indices'])}
    geometry.update(skin['inverseBindMatrices'] for skin in gltf['skins'])
    samplers = [s for animation in gltf['animations'] for s in animation['samplers']]
    selected = geometry | {s[k] for s in samplers for k in ('input', 'output')}
    views = gltf['bufferViews']
    kept = {accessors[i]['bufferView'] for i in selected}
    view_map = {old: new for new, old in enumerate(sorted(kept))}
    data = bytearray()
    for old in sorted(kept):
        view = views[old]
        start = view.get('byteOffset', 0)
        view['byteOffset'] = len(data)
        data.extend(pad(binary[start:start + view['byteLength']]))
    gltf['bufferViews'] = [views[i] for i in sorted(kept)]
    accessor_map = {old: new for new, old in enumerate(sorted(selected))}
    for i in selected:
        accessors[i]['bufferView'] = view_map[accessors[i]['bufferView']]
    gltf['accessors'] = [accessors[i] for i in sorted(selected)]
    for mesh in gltf['meshes']:
        for primitive in mesh['primitives']:
            primitive['indices'] = accessor_map[primitive['indices']]
            primitive['attributes'] = {k: accessor_map[i]
                                       for k, i in primitive['attributes'].items()}
    for skin in gltf['skins']:
        skin['inverseBindMatrices'] = accessor_map[skin['inverseBindMatrices']]
    for sampler in samplers:
        for name in ('input', 'output'):
            sampler[name] = accessor_map[sampler[name]]
    return data


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('incoming', type=Path)
    parser.add_argument('packs', nargs='*')
    args = parser.parse_args()
    output = Path('public/assets/manor-3d')
    output.mkdir(parents=True, exist_ok=True)
    notices = output / 'licenses'
    notices.mkdir(exist_ok=True)
    clips = {'ual1': {'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Interact',
                      'Spell_Simple_Shoot', 'Spell_Simple_Exit', 'PickUp_Table', 'Hit_Chest'},
             'ual2': {'Idle_Lantern_Loop', 'Walk_Carry_Loop', 'Idle_Rail_Call',
                      'Chest_Open', 'Hit_Knockback', 'OverhandThrow', 'Yes', 'Idle_No_Loop',
                      'Idle_FoldArms_Loop'}}
    keys = (*MODELS, *clips, 'character')
    if unknown := set(args.packs).difference(keys):
        parser.error(f'Unknown packs: {", ".join(sorted(unknown))}')
    for key in args.packs or keys:
        path = args.incoming / f'{key}.zip'
        with ZipFile(path) as archive:
            license_suffix = 'License_Standard.txt' if key == 'character' else 'License.txt'
            license_entry = archive_member(archive, license_suffix)
            license_bytes = archive.read(license_entry)
            if b'CC0' not in license_bytes:
                raise ValueError(f'No CC0 notice in {path}')
            (notices / f'{key}.txt').write_bytes(license_bytes)
            if key in MODELS:
                folder = output / key
                folder.mkdir(exist_ok=True)
                for model in MODELS[key]:
                    actual = f'floor_{model}' if model in ('tile_large', 'wood_large_dark') else model
                    extension = 'glb' if key == 'kenney' else 'gltf'
                    format_dir = 'GLB format' if key == 'kenney' else 'gltf'
                    entry = archive_member(archive, f'/{format_dir}/{actual}.{extension}')
                    (folder / f'{model}.glb').write_bytes(as_glb(archive, entry))
            elif key == 'character':
                entry = archive_member(archive, '/Godot - UE/Superhero_Female_FullBody.gltf')
                (output / 'character.glb').write_bytes(as_glb(archive, entry))
            else:
                prefix = 'UAL2' if key == 'ual2' else 'UAL'
                candidates = [n for n in archive.namelist()
                              if n.endswith('Standard.glb') and 'Unreal-Godot/' in n]
                if len(candidates) != 1:
                    raise ValueError(f'Unexpected {prefix} standard export {candidates}')
                (output / f'{key}.glb').write_bytes(as_glb(archive, candidates[0], clips[key]))
            print(f'{key} {hashlib.sha256(path.read_bytes()).hexdigest()} {license_entry}')


if __name__ == '__main__':
    main()
