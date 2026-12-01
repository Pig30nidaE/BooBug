import { useEffect, useId, useRef, useState } from 'react';
import {
  CHARACTER_CATALOG, CHARACTER_DEFAULTS, CHARACTER_PALETTES, CHARACTER_SKINS, CHARACTERS,
  MAX_LOOK_NAME_LENGTH, MAX_SAVED_LOOKS, sameCharacterStyle,
} from '../state/character-style.ts';
import type {
  CharacterId, CharacterPreview, CharacterStyle, WardrobeDocument,
} from '../state/character-style.ts';
import './character-wardrobe.css';

const PREVIEWS: readonly { mode: CharacterPreview; label: string }[] = [
  { mode: 'idle', label: 'Rest' }, { mode: 'walk', label: 'Walk' },
  { mode: 'run', label: 'Run' }, { mode: 'interact', label: 'Reach' },
  { mode: 'inscribe', label: 'Cast' }, { mode: 'flinch', label: 'React' },
];
const SECTIONS = ['Character', 'Outfit', 'Colors', 'Saved looks'] as const;
type Section = typeof SECTIONS[number];
interface Choice<T extends string> { value: T; label: string }
const HATS: readonly Choice<CharacterStyle['hat']>[] = [
  { value: 'wide-brim', label: 'Wide brim' }, { value: 'top-hat', label: 'Top hat' },
  { value: 'witch', label: 'Pointed hat' }, { value: 'hood', label: 'Travel hood' },
  { value: 'none', label: 'No hat' },
];
const MASKS: readonly Choice<CharacterStyle['mask']>[] = [
  { value: 'ivory-beak', label: 'Ivory beak' },
  { value: 'obsidian-beak', label: 'Obsidian beak' }, { value: 'none', label: 'No mask' },
];
const COATS: readonly Choice<CharacterStyle['coat']>[] = [
  { value: 'physician', label: 'Physician coat' }, { value: 'keeper', label: 'Keeper mantle' },
  { value: 'field-jacket', label: 'Field jacket' }, { value: 'patchwork', label: 'Patchwork coat' },
  { value: 'waistcoat', label: 'Waistcoat' }, { value: 'tailcoat', label: 'Tailcoat' },
  { value: 'apron', label: 'Work apron' }, { value: 'scholar', label: 'Scholar robe' },
  { value: 'ghost-shroud', label: 'Ghost shroud' }, { value: 'none', label: 'No coat' },
];
const PALETTES: readonly Choice<CharacterStyle['palette']>[] = [
  { value: 'ink', label: 'Midnight ink' }, { value: 'ivory', label: 'Old ivory' },
  { value: 'wine', label: 'Mulberry wine' }, { value: 'plum', label: 'Moonlit plum' },
  { value: 'moss', label: 'Garden moss' }, { value: 'ember', label: 'Hearth ember' },
];
interface Props {
  document: WardrobeDocument;
  preview: CharacterPreview;
  onChange: (style: CharacterStyle) => void;
  onPreview: (mode: CharacterPreview) => void;
  onApply: (document: WardrobeDocument) => boolean;
  onClose: () => void;
  onView?: (yaw: number, pitch: number) => void;
  onZoom?: (delta: number) => void;
  onLighting?: (mode: 'studio' | 'manor') => void;
  onScale?: (mode: 'close' | 'game') => void;
}
function hex(value: number): string { return '#' + value.toString(16).padStart(6, '0'); }
// Each outline carries the body's shape, even at saved-look thumbnail size.
const PORTRAITS: Readonly<Record<CharacterId, { outline: string; detail: string }>> = {
  'lantern-keeper': {
    outline: 'M20 37 43 9 47 38 68 40 60 46H52V56L46 62 62 75H18L34 62 28 56V45H20L12 40Z',
    detail: 'M33 51h3m8 0h3M37 59h6',
  },
  'plague-doctor': {
    outline: 'M23 37 26 17H50L55 37 67 39 62 44H53L62 54 48 60 61 74H20L34 60 27 44H18L13 39Z',
    detail: 'M48 48a4 4 0 1 0-8 0 4 4 0 0 0 8 0M47 55l9-2',
  },
  bigfoot: {
    outline: 'M10 75 11 53 18 40 24 38 24 24 30 15 40 12 50 15 56 24 56 38' +
      ' 63 40 70 53 71 75H56L54 58 49 75H31L26 58 24 75Z',
    detail: 'M28 32l8-2m8 0 8 2M31 38 40 35 49 38 47 46H33ZM22 52l4-6m28 0 4 6',
  },
  'clockwork-doll': {
    outline: 'M28 15 40 11 52 15 55 34 49 45 44 48 44 54H55L63 73H17L25 54H36V48' +
      'L30 45 25 34ZM58 36V21L64 16 69 21 64 26H73V32H64V40Z',
    detail: 'M31 29h5m8 0h5M34 39h12M35 54l5 9 5-9M27 64h5m16 0h5',
  },
  'pumpkin-scarecrow': {
    outline: 'M37 17 36 8 43 6 44 17Q61 15 63 33 63 48 46 51L45 57 67 61 72 72H8' +
      'L13 61 35 57 34 51Q17 48 17 33 19 15 37 17Z',
    detail: 'M27 28l8 8H24ZM53 28l-8 8h11ZM29 42l6-2 5 4 5-4 6 2M40 20V29',
  },
  'stitched-doll': {
    outline: 'M26 16 38 12 52 16 57 27 55 42 47 50 48 56 61 62 65 75H15L19 62' +
      ' 32 56 33 50 24 42 21 28Z',
    detail: 'M34 30a5 5 0 1 0-10 0 5 5 0 0 0 10 0M52 30a5 5 0 1 0-10 0 5 5 0 0 0 10 0' +
      'M30 42l20-2m-14-2v7m7-8v7M36 15l6 8-5 10',
  },
  'skeleton-butler': {
    outline: 'M26 18 36 12H44L54 18 58 29 54 40 49 42 48 49H44V57L60 63 65 75H15' +
      'L20 63 36 57V49H32L31 42 26 40 22 29Z',
    detail: 'M34 29a5 5 0 1 0-10 0 5 5 0 0 0 10 0M56 29a5 5 0 1 0-10 0 5 5 0 0 0 10 0' +
      'M40 33l-3 5h6ZM34 43h12m-8-3v7m5-7v7M32 61l8 5 8-5M40 66v9',
  },
  'vampire-librarian': {
    outline: 'M26 18 40 11 54 18 54 31 63 27 56 42 50 44 45 52 63 53 58 63 67 75H13' +
      'L22 63 17 53 35 52 30 44 24 42 17 27 26 31Z',
    detail: 'M28 21l8 2 4 7 4-7 8-2M30 35h6m8 0h6M34 44h12l-2 5-2-5h-4l-2 5Z' +
      'M33 57l7 12 7-12',
  },
  'werewolf-gardener': {
    outline: 'M18 10 31 20 42 17 56 8 57 30 61 40 50 46 45 53 59 57 69 74H11' +
      'L21 57 35 53 31 44 20 37Z',
    detail: 'M26 29l8 2m9-1 8-3M32 37 45 35 49 40 39 45ZM23 52l7 5m22-4-6 6',
  },
  'swamp-collector': {
    outline: 'M18 18 29 14 35 20H45L51 14 62 18 59 33 68 29 65 45 54 48 47 55' +
      ' 61 62 66 75H14L19 62 33 55 26 48 15 45 12 29 21 33Z',
    detail: 'M31 23a4 4 0 1 0-8 0 4 4 0 0 0 8 0M57 23a4 4 0 1 0-8 0 4 4 0 0 0 8 0' +
      'M27 39Q40 48 53 39M22 52l-3 6m39-6 3 6',
  },
  'ghost-keeper': {
    outline: 'M25 23Q40 5 55 23L59 42 56 58 65 75 51 70 42 77 32 70 19 75 25 58' +
      ' 21 42ZM11 40Q2 45 9 54L17 49ZM69 40Q78 45 71 54L63 49Z',
    detail: 'M34 34a3 5 0 1 0-6 0 3 5 0 0 0 6 0M52 34a3 5 0 1 0-6 0 3 5 0 0 0 6 0' +
      'M36 47q4 4 8 0',
  },
};
function Portrait({ character }: { character: CharacterId }) {
  const portrait = PORTRAITS[character];
  return <svg viewBox="0 0 80 80" aria-hidden="true" focusable="false">
    <path d={portrait.outline} />
    <path d={portrait.detail} className="portrait-detail" />
  </svg>;
}
function Choices<T extends string>({ label, value, options, onSelect }: {
  label: string; value: T; options: readonly Choice<T>[]; onSelect: (value: T) => void;
}) {
  return <fieldset className="wardrobe-choice-group">
    <legend>{label}</legend><div className="wardrobe-choices">
      {options.map(option => <button key={option.value} type="button"
        aria-pressed={value === option.value} onClick={() => onSelect(option.value)}>
        <span>{option.label}</span>
        <span aria-hidden="true">{value === option.value ? '✓' : ''}</span>
      </button>)}
    </div>
  </fieldset>;
}

export function CharacterWardrobe({ document: applied, preview, onChange, onPreview,
  onApply, onClose, onView, onZoom, onLighting, onScale }: Props) {
  const [draft, setDraft] = useState(applied);
  const [baseline, setBaseline] = useState(applied);
  const [section, setSection] = useState<Section>('Character');
  const [lookName, setLookName] = useState('');
  const [search, setSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [lighting, setLighting] = useState<'studio' | 'manor'>('studio');
  const [scale, setScale] = useState<'close' | 'game'>('close');
  const [message, setMessage] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const favoriteFilter = useRef<HTMLButtonElement>(null);
  const helpId = useId();
  const style = draft.active;
  const character = CHARACTER_CATALOG[style.character];
  const favorites = draft.favorites ?? [];
  const query = search.trim().toLocaleLowerCase();
  const visibleCharacters = CHARACTERS.filter(item =>
    (!favoritesOnly || favorites.includes(item.id)) &&
    (item.name + ' ' + item.description).toLocaleLowerCase().includes(query));
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);

  useEffect(() => {
    const root = dialog.current;
    if (!root) return;
    const inert: { element: HTMLElement; previous: boolean }[] = [];
    const hidden: { element: HTMLElement; previous: string | null }[] = [];
    let branch: HTMLElement = root;
    while (branch.parentElement && branch !== globalThis.document.body) {
      for (const sibling of branch.parentElement.children) {
        if (!(sibling instanceof HTMLElement) || sibling === branch) continue;
        if (sibling.classList.contains('manor-viewport')) {
          hidden.push({ element: sibling, previous: sibling.getAttribute('aria-hidden') });
          sibling.setAttribute('aria-hidden', 'true');
        } else {
          inert.push({ element: sibling, previous: sibling.inert });
          sibling.inert = true;
        }
      }
      branch = branch.parentElement;
    }
    const containFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !root.contains(event.target)) {
        root.focus({ preventScroll: true });
      }
    };
    close.current?.focus({ preventScroll: true });
    globalThis.document.addEventListener('focusin', containFocus);
    return () => {
      globalThis.document.removeEventListener('focusin', containFocus);
      for (const item of inert) item.element.inert = item.previous;
      for (const item of hidden) {
        if (item.previous === null) item.element.removeAttribute('aria-hidden');
        else item.element.setAttribute('aria-hidden', item.previous);
      }
    };
  }, []);

  const change = (next: CharacterStyle) => {
    setDraft(current => ({ ...current, active: next,
      outfits: { ...current.outfits, [next.character]: next } }));
    setMessage(''); onChange(next);
  };
  const chooseCharacter = (id: CharacterId) => {
    if (id !== style.character) change(draft.outfits[id]);
  };
  const toggleFavorite = (id: CharacterId) => {
    if (favoritesOnly) favoriteFilter.current?.focus({ preventScroll: true });
    setDraft(current => {
      const previous = current.favorites ?? [];
      return { ...current, favorites: previous.includes(id)
        ? previous.filter(item => item !== id) : [...previous, id] };
    });
    setMessage('Favorites updated. Apply to keep changes.');
  };
  const saveLook = () => {
    const name = lookName.trim();
    if (!name) { setMessage('Give this look a name.'); return; }
    if (draft.looks.some(look => look.name.toLowerCase() === name.toLowerCase())) {
      setMessage('That name is already in your wardrobe. Choose another name.'); return;
    }
    if (draft.looks.length >= MAX_SAVED_LOOKS) {
      setMessage('Your wardrobe is full. Remove a saved look first.'); return;
    }
    setDraft(current => ({ ...current, looks: [...current.looks,
      { id: 'look-' + crypto.randomUUID(), name, style: current.active }] }));
    setLookName(''); setMessage('Look added. Apply to keep it.');
  };

  return <section ref={dialog} className="character-wardrobe" role="dialog"
    aria-modal="true" aria-label="Character wardrobe" aria-describedby={helpId} tabIndex={-1}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]',
      )).filter(item => item.getClientRects().length > 0);
      const first = items[0]; const last = items[items.length - 1];
      if (!first || !last) { event.preventDefault(); return; }
      if (event.shiftKey && (globalThis.document.activeElement === first ||
        globalThis.document.activeElement === event.currentTarget)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (globalThis.document.activeElement === last ||
        globalThis.document.activeElement === event.currentTarget)) {
        event.preventDefault(); first.focus();
      }
    }}>
    <header className="wardrobe-header">
      <div><span className="wardrobe-heading">Wardrobe</span>
        <span className="wardrobe-subtitle">The manor collection</span></div>
      <button ref={close} type="button" className="wardrobe-close"
        aria-label="Close wardrobe" onClick={onClose}>×</button>
    </header>
    <div className="wardrobe-preview-space" aria-hidden="true" />
    <div className="wardrobe-character-caption" aria-live="polite">
      <h2>{character.name}</h2><p>{character.description}</p>
    </div>
    <div className="wardrobe-studio-controls">
      <p id={helpId}>Drag to turn. Scroll to look closer.</p>
      <div className="wardrobe-camera" aria-label="Preview camera">
        <button type="button" aria-label="Rotate left" disabled={!onView}
          onClick={() => onView?.(-0.4, 0)}>↶</button>
        <button type="button" aria-label="Rotate right" disabled={!onView}
          onClick={() => onView?.(0.4, 0)}>↷</button><span aria-hidden="true" />
        <button type="button" aria-label="Zoom out" disabled={!onZoom}
          onClick={() => onZoom?.(-0.15)}>−</button>
        <button type="button" aria-label="Zoom in" disabled={!onZoom}
          onClick={() => onZoom?.(0.15)}>+</button>
      </div>
      <div className="wardrobe-motions" aria-label="Try a motion">
        {PREVIEWS.map(({ mode, label }) => <button key={mode} type="button"
          aria-pressed={preview === mode} aria-label={'Preview ' + label.toLowerCase()}
          onClick={() => onPreview(mode)}>{label}</button>)}
      </div>
    </div>
    <div className="wardrobe-editor">
      <nav className="wardrobe-sections" aria-label="Wardrobe categories">
        {SECTIONS.map(name => <button key={name} type="button"
          aria-pressed={section === name} onClick={() => { setSection(name); setMessage(''); }}>
          {name}
        </button>)}
      </nav>
      <div className="wardrobe-preview-options" aria-label="Preview settings">
        <div role="group" aria-label="Preview lighting">
          <button type="button" aria-label="Studio light" aria-pressed={lighting === 'studio'}
            disabled={!onLighting} onClick={() => {
              setLighting('studio'); onLighting?.('studio');
            }}>Studio light</button>
          <button type="button" aria-label="Manor light" aria-pressed={lighting === 'manor'}
            disabled={!onLighting} onClick={() => {
              setLighting('manor'); onLighting?.('manor');
            }}>Manor light</button>
        </div>
        <div role="group" aria-label="Preview size">
          <button type="button" aria-label="Close view" aria-pressed={scale === 'close'}
            disabled={!onScale} onClick={() => {
              setScale('close'); onScale?.('close');
            }}>Close view</button>
          <button type="button" aria-label="Game scale" aria-pressed={scale === 'game'}
            disabled={!onScale} onClick={() => {
              setScale('game'); onScale?.('game');
            }}>Game scale</button>
        </div>
      </div>
      <div className="wardrobe-content">
        {section === 'Character' && <>
          <h3>Choose your character</h3>
          <p className="wardrobe-note">Each character keeps its last outfit.</p>
          <div className="wardrobe-catalog-tools">
            <label htmlFor={helpId + '-search'}>Find a character</label>
            <div><input id={helpId + '-search'} type="search" value={search}
              placeholder="Name or story"
              onChange={event => setSearch(event.currentTarget.value)} />
              <button ref={favoriteFilter} type="button" aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly(value => !value)}>Favorites</button>
            </div>
          </div>
          <p className="wardrobe-catalog-count" role="status">
            {visibleCharacters.length} of {CHARACTERS.length} characters
          </p>
          <div className="wardrobe-characters">
            {visibleCharacters.map(item => <div key={item.id} className="wardrobe-character-card">
              <button type="button" className="wardrobe-character-select"
                aria-label={item.name} aria-pressed={style.character === item.id}
                onClick={() => chooseCharacter(item.id)}>
                <Portrait character={item.id} />
                <span><strong>{item.name}</strong><small>{item.description}</small></span>
                <span className="wardrobe-check" aria-hidden="true">
                  {style.character === item.id ? '✓' : ''}
                </span>
              </button>
              <button type="button" className="wardrobe-favorite"
                aria-label={'Favorite ' + item.name} aria-pressed={favorites.includes(item.id)}
                onClick={() => toggleFavorite(item.id)}>
                <span aria-hidden="true">{favorites.includes(item.id) ? '★' : '☆'}</span>
              </button>
            </div>)}
          </div>
          {visibleCharacters.length === 0 && <div className="wardrobe-empty">
            <p>{favoritesOnly
              ? 'No favorites match this search.' : 'No characters match this search.'}</p>
            <button type="button" onClick={() => { setSearch(''); setFavoritesOnly(false); }}>
              Show all characters
            </button>
          </div>}
          <button className="wardrobe-text-button" type="button"
            onClick={() => change({ ...CHARACTER_DEFAULTS[style.character] })}>
            Restore character outfit
          </button>
          <p className="wardrobe-note wardrobe-character-note">
            Make the outfit your own. Masks, coats and colors can be changed separately.
          </p>
        </>}
        {section === 'Outfit' && <>
          <h3>Dress for the manor</h3>
          {character.masks.length > 1 && <Choices label="Mask" value={style.mask}
            options={MASKS.filter(item => character.masks.includes(item.value))}
            onSelect={mask => change({ ...style, mask })} />}
          <Choices label="Headwear" value={style.hat}
            options={HATS.filter(item => character.hats.includes(item.value))}
            onSelect={hat => change({ ...style, hat })} />
          <Choices label="Coat" value={style.coat}
            options={COATS.filter(item => character.coats.includes(item.value))}
            onSelect={coat => change({ ...style, coat })} />
          <fieldset className="wardrobe-accessories">
            <legend>Carry along</legend>
            <label><input type="checkbox" checked={style.scarf}
              onChange={event => change({ ...style, scarf: event.currentTarget.checked })} />
              Scarf</label>
            <label><input type="checkbox" checked={style.satchel}
              onChange={event => change({ ...style, satchel: event.currentTarget.checked })} />
              Notebook satchel</label>
            <label><input type="checkbox" checked={style.lantern}
              onChange={event => change({ ...style, lantern: event.currentTarget.checked })} />
              Lantern</label>
          </fieldset>
        </>}
        {section === 'Colors' && <>
          <h3>Cloth &amp; skin</h3>
          <fieldset className="wardrobe-choice-group">
            <legend>Cloth palette</legend>
            <div className="wardrobe-palettes">
              {PALETTES.map(item => {
                const colors = CHARACTER_PALETTES[item.value];
                return <button key={item.value} type="button"
                  aria-pressed={style.palette === item.value}
                  aria-label={'Cloth palette: ' + item.label}
                  onClick={() => change({ ...style, palette: item.value })}>
                  <span className="wardrobe-swatch" aria-hidden="true">
                    {[colors.coat, colors.lining, colors.scarf, colors.brass].map((color, index) =>
                      <i key={index} style={{ backgroundColor: hex(color) }} />)}
                  </span><span>{item.label}</span>
                  <span aria-hidden="true">{style.palette === item.value ? '✓' : ''}</span>
                </button>;
              })}
            </div>
          </fieldset>
          <fieldset className="wardrobe-choice-group">
            <legend>Body skin</legend>
            <div className="wardrobe-skins">
              {character.skins.map(id => {
                const skin = CHARACTER_SKINS[id];
                return <button key={id} type="button" aria-pressed={style.skin === id}
                  aria-label={'Body skin: ' + skin.label}
                  onClick={() => change({ ...style, skin: id })}>
                  <i aria-hidden="true" style={{ backgroundColor: hex(skin.color),
                    borderColor: hex(skin.secondary) }} />
                  <span>{skin.label}</span>
                  <span aria-hidden="true">{style.skin === id ? '✓' : ''}</span>
                </button>;
              })}
            </div>
          </fieldset>
          <p className="wardrobe-note">Skin and clothing colors are independent.</p>
        </>}
        {section === 'Saved looks' && <>
          <h3>Your saved looks</h3>
          <form className="wardrobe-save-look" onSubmit={event => {
            event.preventDefault(); saveLook();
          }}>
            <label htmlFor={helpId + '-name'}>Name this look</label>
            <div><input id={helpId + '-name'} value={lookName} maxLength={MAX_LOOK_NAME_LENGTH}
              placeholder="Midnight rounds"
              onChange={event => setLookName(event.currentTarget.value)} />
              <button type="submit" disabled={draft.looks.length >= MAX_SAVED_LOOKS}>
                Save look</button>
            </div>
          </form>
          <p className="wardrobe-note">
            {draft.looks.length} of {MAX_SAVED_LOOKS} looks · Apply to keep changes.
          </p>
          {draft.looks.length === 0 && <div className="wardrobe-empty">
            <p>No saved looks yet.</p><p>Give your current outfit a name to keep it here.</p>
          </div>}
          <div className="wardrobe-looks">
            {draft.looks.map(look => <div key={look.id} className="wardrobe-look">
              <button type="button" aria-label={'Wear ' + look.name}
                aria-pressed={sameCharacterStyle(style, look.style)}
                onClick={() => change({ ...look.style })}>
                <Portrait character={look.style.character} />
                <span>{look.name}</span>
              </button>
              <button type="button" className="wardrobe-remove"
                aria-label={'Remove ' + look.name} onClick={() => {
                  setDraft(current => ({ ...current,
                    looks: current.looks.filter(item => item.id !== look.id) }));
                  setMessage('Look removed from draft. Cancel restores it.');
                }}>×</button>
            </div>)}
          </div>
        </>}
        <p className="wardrobe-message" role="status">{message}</p>
      </div>
    </div>
    <footer className="wardrobe-footer">
      <div className="wardrobe-save-state" role="status">
        {saveFailed ? 'Applied for this visit. Browser storage is unavailable.'
          : dirty ? 'Unsaved changes' : 'Your current look'}
      </div>
      <div className="wardrobe-footer-actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="wardrobe-apply" onClick={() => {
          const saved = onApply(draft);
          setBaseline(draft); setSaveFailed(!saved);
          setMessage(saved ? 'Appearance saved.' : '');
        }}>Apply</button>
      </div>
    </footer>
  </section>;
}
