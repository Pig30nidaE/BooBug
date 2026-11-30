import { useEffect, useRef } from 'react';
import {
  CHARACTER_PALETTES, DEFAULT_CHARACTER_STYLE, parseCharacterStyle,
} from '../state/character-style.ts';
import type { CharacterPreview, CharacterStyle } from '../state/character-style.ts';
import './character-wardrobe.css';

const STORAGE_KEY = 'boobug.character-style.v1';
const PREVIEWS: readonly { mode: CharacterPreview; label: string }[] = [
  { mode: 'idle', label: 'Rest' },
  { mode: 'walk', label: 'Walk' },
  { mode: 'run', label: 'Run' },
  { mode: 'interact', label: 'Reach' },
  { mode: 'inscribe', label: 'Cast' },
  { mode: 'flinch', label: 'React' },
];

export function readCharacterStyle(): CharacterStyle {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return parseCharacterStyle(saved);
  } catch {
    return { ...DEFAULT_CHARACTER_STYLE };
  }
}

export function saveCharacterStyle(style: CharacterStyle): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
    return true;
  } catch {
    return false;
  }
}

interface Props {
  style: CharacterStyle;
  preview: CharacterPreview;
  onChange: (style: CharacterStyle) => void;
  onPreview: (mode: CharacterPreview) => void;
  onClose: () => void;
}

export function CharacterWardrobe({ style, preview, onChange, onPreview, onClose }: Props) {
  const close = useRef<HTMLButtonElement>(null);
  const palette = CHARACTER_PALETTES[style.palette];
  useEffect(() => { close.current?.focus({ preventScroll: true }); }, []);

  return (
    <section className="character-wardrobe" role="dialog" aria-label="Character wardrobe"
      aria-describedby="character-wardrobe-help" onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}>
      <header>
        <div>
          <h2>Lantern keeper</h2>
          <p>Wardrobe</p>
        </div>
        <button ref={close} type="button" className="wardrobe-close"
          aria-label="Close wardrobe" onClick={onClose}>×</button>
      </header>
      <p id="character-wardrobe-help" className="wardrobe-help">
        Drag the scene to turn. Scroll to look closer.
      </p>
      <div className="wardrobe-fabric" aria-hidden="true">
        <span style={{ backgroundColor: '#' + palette.coat.toString(16).padStart(6, '0') }} />
        <span style={{ backgroundColor: '#' + palette.lining.toString(16).padStart(6, '0') }} />
        <span style={{ backgroundColor: '#' + palette.scarf.toString(16).padStart(6, '0') }} />
        <span style={{ backgroundColor: '#' + palette.brass.toString(16).padStart(6, '0') }} />
      </div>
      <div className="wardrobe-fields">
        <label>
          <span>Cloth palette</span>
          <select aria-label="Cloth palette" value={style.palette} onChange={event => {
            onChange(parseCharacterStyle({ ...style, palette: event.currentTarget.value }));
          }}>
            <option value="plum">Moonlit plum</option>
            <option value="moss">Garden moss</option>
            <option value="ember">Hearth ember</option>
          </select>
        </label>
        <label>
          <span>Headwear</span>
          <select aria-label="Headwear" value={style.hat} onChange={event => {
            onChange(parseCharacterStyle({ ...style, hat: event.currentTarget.value }));
          }}>
            <option value="witch">Pointed hat</option>
            <option value="hood">Travel hood</option>
            <option value="none">No hat</option>
          </select>
        </label>
      </div>
      <fieldset className="wardrobe-accessories">
        <legend>Carry along</legend>
        <label><input type="checkbox" checked={style.scarf} onChange={event => {
          onChange({ ...style, scarf: event.currentTarget.checked });
        }} />Scarf</label>
        <label><input type="checkbox" checked={style.satchel} onChange={event => {
          onChange({ ...style, satchel: event.currentTarget.checked });
        }} />Notebook satchel</label>
        <label><input type="checkbox" checked={style.lantern} onChange={event => {
          onChange({ ...style, lantern: event.currentTarget.checked });
        }} />Lantern</label>
      </fieldset>
      <fieldset className="wardrobe-motions">
        <legend>Try a motion</legend>
        <div>
          {PREVIEWS.map(({ mode, label }) => (
            <button key={mode} type="button" aria-pressed={preview === mode}
              aria-label={'Preview ' + label.toLowerCase()} onClick={() => onPreview(mode)}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <footer>
        <button type="button" onClick={() => onChange(DEFAULT_CHARACTER_STYLE)}>
          Reset outfit
        </button>
        <button type="button" className="wardrobe-done" onClick={onClose}>Done</button>
      </footer>
    </section>
  );
}
