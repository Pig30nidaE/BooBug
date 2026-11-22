// Room silhouettes keep all four door axes open. Floor inlays and landmarks
// share the atlas used for the program's characters and interactive objects.
const designs = {
  hall:      ['Jack-o’-lantern Hall', '#f8ac62', 'nave',     'aisle',     'harvestIdol',    'banner',     'emberPost'],
  water:     ['Drowned Crypt',        '#85c5b5', 'stepped',  'channel',   'sluice',         'ironFence',  'urn'],
  alchemy:   ['Witch’s Kitchen',      '#c3c98a', 'octagon',  'ring',      'cauldron',       'witchHutch', 'pumpkins'],
  ossuary:   ['Skull Chapel',         '#c3b3c6', 'cloister', 'shelves',   'skullReliquary', 'candleRing', 'grave'],
  treasury:  ['Buried Treasury',      '#d9a383', 'stepped',  'vein',      'boneCoffer',     'crystal',    'urn'],
  recursion: ['Serpent Sanctum',      '#bd9cce', 'octagon',  'ring',      'ouroboros',      'witchHutch', 'candleRing'],
  vault:     ['Sealed Mausoleum',     '#d6ac78', 'nave',     'threshold', 'boneCoffer',     'ironFence',  'grave'],
  loop:      ['Harvest Observatory',  '#b8adc9', 'octagon',  'orbit',     'lunarDial',      'candleRing', 'obelisk'],
  guard:     ['Hanged Lantern Gate',  '#e39c74', 'stepped',  'threshold', 'emberPost',      'ironFence',  'pumpkins'],
  sync:      ['Keeper’s Lock', '#89bbba', 'cloister', 'threshold', 'interlock', 'ironFence', 'emberPost'],
  study:     ['Spellbook Library',    '#c4a2bd', 'gallery',  'shelves',   'witchHutch',     'inkwell',    'candleRing'],
};
export function roomDesign(r) {
  let key = {
    interlock: 'sync',
    altar: 'hall',
    sluice: 'water',
    cauldron: 'alchemy',
    grave: 'ossuary',
    crystal: 'treasury',
    ouroboros: 'recursion',
    obelisk: 'vault',
  }[r.fixture];
  if (!key) {
    if ((r.label || r.name) === 'main') key = 'hall';
    else if (r.branches.some((b) => ['for', 'while', 'do'].includes(b.kind)))
      key = 'loop';
    else if (r.branches.length) key = 'guard';
    else key = 'study';
  }
  const [title, ink, shape, pattern, landmark, left, right] = designs[key];
  const name = r.label || r.name;
  let seed = 0;
  for (const ch of name) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  return {
    key,
    title,
    ink,
    shape,
    pattern,
    landmark,
    left,
    right,
    mirrored: key !== 'hall' && !!(seed & 1),
  };
}
export function hasFloor(shape, u, v) {
  const x = Math.abs(u - 3),
    y = Math.abs(v - 3);
  switch (shape) {
    case 'octagon':
      return x + y <= 4;
    case 'stepped':
      return x <= 1 || y <= 1 || (u < 2 && v < 2);
    case 'nave':
      return x <= 2 || v <= 3;
    case 'gallery':
      return y <= 2 || u <= 3;
    case 'cloister':
      return (u > 0 && v < 6) || u === 3 || v === 3;
    default:
      return true;
  }
}
export function inlay(pattern, u, v) {
  const x = Math.abs(u - 3),
    y = Math.abs(v - 3);
  switch (pattern) {
    case 'aisle':
      return x === 0 || (v === 2 && x < 3);
    case 'vein':
      return x < 3 && y < 3 && Math.abs(u - v) <= 1;
    case 'channel':
      return y === 1 && x <= 2;
    case 'ring':
      return x + y === 2;
    case 'orbit':
      return (
        (x === 2 && y === 0) || (y === 2 && x === 0) || (x === y && x <= 1)
      );
    case 'threshold':
      return (v === 2 || v === 4) && x <= 1;
    case 'shelves':
      return u === 2 && v >= 1 && v <= 5;
    default:
      return false;
  }
}
