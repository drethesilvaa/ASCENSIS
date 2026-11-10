/**
 * Character appearance options.
 *
 * Appearance is stored as a set of option keys, never as free-form art. The
 * same keys drive the in-app layered portrait and the prompts of the art
 * pipeline (docs/ART_PIPELINE.md), which is what keeps a character
 * recognisable across portraits, full-body art and evolution stages.
 */

export interface AppearanceOption {
  key: string;
  name: string;
  /** Colour swatch, when the option is a colour. */
  color?: string;
  /** Phrase used when composing an art prompt. */
  prompt: string;
}

export interface Appearance {
  /** Visual presentation only; it does not affect progression or power. */
  presentation: string;
  build: string;
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  eyeColor: string;
  outfit: string;
  accentColor: string;
  sigil: string;
}

export const APPEARANCE_OPTIONS: { [K in keyof Appearance]: readonly AppearanceOption[] } = {
  presentation: [
    { key: 'masculine', name: 'Masculine', prompt: 'masculine-presenting character' },
    { key: 'feminine', name: 'Feminine', prompt: 'feminine-presenting character' },
    { key: 'androgynous', name: 'Androgynous', prompt: 'androgynous-presenting character' },
  ],
  build: [
    { key: 'lean', name: 'Lean', prompt: 'lean, wiry build' },
    { key: 'athletic', name: 'Athletic', prompt: 'athletic, balanced build' },
    { key: 'broad', name: 'Broad', prompt: 'broad-shouldered, powerful build' },
    { key: 'compact', name: 'Compact', prompt: 'compact, sturdy build' },
  ],
  skinTone: [
    { key: 'porcelain', name: 'Porcelain', color: '#F3DCCB', prompt: 'porcelain skin' },
    { key: 'fair', name: 'Fair', color: '#E8C4A8', prompt: 'fair skin' },
    { key: 'olive', name: 'Olive', color: '#CFA27E', prompt: 'olive skin' },
    { key: 'tan', name: 'Tan', color: '#B07F5C', prompt: 'tan skin' },
    { key: 'umber', name: 'Umber', color: '#8A5A3C', prompt: 'warm brown skin' },
    { key: 'deep', name: 'Deep', color: '#5C3A28', prompt: 'deep brown skin' },
  ],
  hairStyle: [
    { key: 'short', name: 'Short', prompt: 'short cropped hair' },
    { key: 'swept', name: 'Swept back', prompt: 'swept-back medium hair' },
    { key: 'long', name: 'Long', prompt: 'long flowing hair' },
    { key: 'tied', name: 'Tied', prompt: 'hair tied in a high knot' },
    { key: 'braided', name: 'Braided', prompt: 'braided hair' },
    { key: 'curls', name: 'Curls', prompt: 'short curly hair' },
    { key: 'shaved', name: 'Shaved', prompt: 'shaved head' },
  ],
  hairColor: [
    { key: 'raven', name: 'Raven', color: '#1B1B22', prompt: 'black hair' },
    { key: 'umber', name: 'Umber', color: '#4A3223', prompt: 'dark brown hair' },
    { key: 'chestnut', name: 'Chestnut', color: '#7A4A2B', prompt: 'chestnut hair' },
    { key: 'auburn', name: 'Auburn', color: '#9A4B2C', prompt: 'auburn hair' },
    { key: 'wheat', name: 'Wheat', color: '#C9A66B', prompt: 'wheat-blond hair' },
    { key: 'ash', name: 'Ash', color: '#A9A9B3', prompt: 'ash-grey hair' },
    { key: 'frost', name: 'Frost', color: '#E6EAF2', prompt: 'white hair' },
  ],
  eyeColor: [
    { key: 'slate', name: 'Slate', color: '#6C7A89', prompt: 'slate-grey eyes' },
    { key: 'amber', name: 'Amber', color: '#C98A2B', prompt: 'amber eyes' },
    { key: 'moss', name: 'Moss', color: '#5E8C5A', prompt: 'green eyes' },
    { key: 'tide', name: 'Tide', color: '#3F7CAC', prompt: 'blue eyes' },
    { key: 'umber', name: 'Umber', color: '#5A3A22', prompt: 'brown eyes' },
    { key: 'violet', name: 'Violet', color: '#7C5CBF', prompt: 'violet eyes' },
  ],
  outfit: [
    { key: 'trail', name: 'Trail', prompt: 'a lightweight technical shell jacket over a fitted base layer, cargo trousers and trail shoes, a small running vest' },
    { key: 'training', name: 'Training hall', prompt: 'a fitted training top under an open track jacket, training shorts over leggings, a lifting belt and wrist wraps' },
    { key: 'city', name: 'City', prompt: 'an oversized hoodie under a light bomber jacket, tapered joggers and clean sneakers, headphones round the neck' },
    { key: 'studio', name: 'Studio', prompt: 'a fitted knit top and a long lightweight coat, wide soft trousers and minimal shoes, a fine metal pendant' },
  ],
  accentColor: [
    { key: 'lume', name: 'Lume', color: '#9BD8E8', prompt: 'pale cyan accents' },
    { key: 'ember', name: 'Ember', color: '#F08A5D', prompt: 'ember-orange accents' },
    { key: 'gilt', name: 'Gilt', color: '#F2C94C', prompt: 'gold accents' },
    { key: 'verdant', name: 'Verdant', color: '#6FCF97', prompt: 'green accents' },
    { key: 'dusk', name: 'Dusk', color: '#A78BFA', prompt: 'violet accents' },
    { key: 'crimson', name: 'Crimson', color: '#D9534F', prompt: 'crimson accents' },
  ],
  sigil: [
    { key: 'spire', name: 'Spire', prompt: 'a mountain-spire sigil' },
    { key: 'flame', name: 'Flame', prompt: 'a single-flame sigil' },
    { key: 'wave', name: 'Wave', prompt: 'a cresting-wave sigil' },
    { key: 'wing', name: 'Wing', prompt: 'a wing sigil' },
    { key: 'star', name: 'Star', prompt: 'an eight-point star sigil' },
    { key: 'knot', name: 'Knot', prompt: 'an endless-knot sigil' },
  ],
};

export const DEFAULT_APPEARANCE: Appearance = {
  presentation: 'masculine',
  build: 'athletic',
  skinTone: 'olive',
  hairStyle: 'short',
  hairColor: 'umber',
  eyeColor: 'slate',
  outfit: 'city',
  accentColor: 'lume',
  sigil: 'spire',
};

/**
 * Outfit keys retired when the art direction became contemporary
 * (docs/ART_PIPELINE.md). Stored characters were migrated; this mapping
 * covers anything still cached on a device.
 */
export const LEGACY_OUTFITS: Readonly<Record<string, string>> = {
  wayfarer: 'trail',
  warden: 'training',
  courier: 'city',
  adept: 'studio',
};

/** Replaces retired option keys with their current equivalents. */
export function normalizeAppearance<T extends Partial<Record<keyof Appearance, unknown>>>(appearance: T): T {
  const outfit = appearance.outfit;
  const next = typeof outfit === 'string' && LEGACY_OUTFITS[outfit] ? { ...appearance, outfit: LEGACY_OUTFITS[outfit] } : appearance;
  return next.presentation ? next : { ...next, presentation: DEFAULT_APPEARANCE.presentation };
}

/** Returns the names of invalid fields (empty when the appearance is valid). */
export function invalidAppearanceFields(appearance: Partial<Record<keyof Appearance, unknown>>): string[] {
  return (Object.keys(APPEARANCE_OPTIONS) as (keyof Appearance)[]).filter(
    (field) => !APPEARANCE_OPTIONS[field].some((o) => o.key === appearance[field]),
  );
}

export function appearanceOption(field: keyof Appearance, key: string): AppearanceOption | undefined {
  return APPEARANCE_OPTIONS[field].find((o) => o.key === key);
}
