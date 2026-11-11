# Art direction and asset pipeline

This is the single design briefing for Ascensis artwork. It is written for illustrators, designers and AI image-generation agents alike: follow it as a specification, and when it conflicts with an older note anywhere else, this document wins.

**Current direction (2026-11-10): Contemporary Fantasy Anime Character Illustration.**
Modern characters. A beautiful fantasy world. Consistent painterly anime illustration.

## Status

- **No painted character artwork ships in the app yet.** The user avatar remains either the user's own profile photo or the neutral vector fallback; generated character portraits are intentionally disabled.
- The first approved generated brand set is now registered: the Ascensis ascent mark, rank artwork sheets/crops and badge sheet under `apps/mobile/assets/brand/` and `apps/mobile/assets/art/{ranks,badges}/`. Rank artwork is used only for rank surfaces and milestone celebrations; it is not used as a user avatar.
- What ships today: an original **vector portrait** (`apps/mobile/src/components/art/Portrait.tsx`) — a backlit, featureless bust driven by the character's appearance and form, with a rim light in the form's glow colour. It is the permanent fallback of the pipeline, not a placeholder to delete. Also original **rank crests**, **guild emblems**, a 60-glyph **icon set**, an **app icon** set (`tools/make_icons.py`) and the **manifest** that lets painted art replace vector art slot by slot.
- **Code follows this direction (2026-11-10):** the appearance outfits are the four contemporary options in [Outfit options](#outfit-options) (`packages/engine/src/config/appearance.ts`), and the form trait keys in `config/races.ts` name the contemporary motifs. Characters stored with the retired medieval keys were rewritten by migration `20261110170000_contemporary_outfits`, and `normalizeAppearance` maps any retired key still cached on a device.

### How art sits in the interface

The UI is **minimal premium**: warm neutral blacks, ivory text, one champagne accent, Cormorant Garamond titles, light system numerals, surfaces separated by tone rather than borders (`apps/mobile/src/theme/index.ts`). Painted art provides the colour and atmosphere the interface deliberately leaves out. It is shown as a framed illustration inside a card, never behind text, and never with an ornamental frame baked into the image.

### Approved brand artwork integration

- `apps/mobile/src/components/art/AscensisLogo.tsx` loads the bundled SVG mark for the welcome screen, with the existing vector crest as a loading fallback.
- `apps/mobile/src/components/art/Crest.tsx` exposes `RankBadge` for larger rank surfaces. It maps the four leaderboard brackets (`foothills`, `ridges`, `heights`, `summit`) to locally bundled artwork while keeping `RankCrest` for compact lists.
- The source sheets remain in the asset tree so future badge crops can be added without changing the domain model or user profile system.
- Generated artwork never overrides `Avatar` or `ProfilePhoto`: a personal photo is always the primary user identity, and missing photos remain neutral rather than becoming an invented character.

## What Ascensis is, visually

Ascensis is a **real-life progression RPG**, not a medieval fantasy RPG. Its characters are people progressing through training, sport, lifestyle and personal development: runners, lifters, fighters, swimmers, players, people starting from nothing. The art has to look like *them*, living in a world where modern life and a quiet, beautiful magic (the Lume) coexist naturally.

Every character should read as a believable modern individual first, with their own personality, lifestyle and taste in clothes, and as someone touched by the Lume second.

## 1. Illustration style — preserve

The rendering established in the approved samples is the identity of Ascensis. **Evolve the subject matter; never change the technique.**

| Keep | Detail |
| --- | --- |
| Sophisticated 2D anime illustration | A premium, hand-illustrated character from a modern anime RPG. |
| Soft painterly digital rendering | Subtle brushwork, smooth gradients, soft cel shading; painterly texture balanced with smoother digital shading. |
| Delicate, intentional linework | Refined lines around face, hair and clothing that never overpower the painting. |
| Expressive, stylised faces | Slightly stylised anime proportions: larger, expressive, detailed eyes with soft highlights; smaller nose and mouth. |
| Hair | Detailed, flowing, stylised individual strands with natural movement. |
| Light and shadow | Soft ambient light with atmospheric depth; clean, controlled highlights; soft but defined anime shadow shapes under hair, jaw, neck and cloth folds; cool-toned shadows. |
| Colour | Muted and sophisticated: lavender, dusty blue, cream, charcoal, warm gold. Balanced saturation; vibrant colour reserved for accents — above all, the Lume. |
| Detail | Intricate where it matters (fabric, accessories, hair), without excessive realism. |

**Never:** photorealism or realistic portrait proportions; 3D rendering; generic glossy "AI anime"; flat vector; traditional hard-edged cel shading; heavy oil-painting or canvas texture; muddy brown grading; over-detailed skin; a different anime style.

**Generation setting that matters:** GPT Image 2.6 at `quality: high` (1.5 credits per image). The `low` setting reads as cheap and digital and should not be used for anything shipped.

## 2. Character design — contemporary

This is the main change from earlier drafts. **Characters wear contemporary clothes.** Fantasy appears as details on modern clothing and as the Lume, never as a costume.

**Use**

- Modern technical sportswear: running shells, compression layers, training tops, track jackets.
- Athletic and gym wear: shorts, leggings, tanks, lifting belts, taped hands, wrist wraps.
- Contemporary fashion: hoodies, bombers, overshirts, fitted knitwear, long coats.
- Functional outdoor and hiking apparel: softshells, fleece, cargo trousers, trail shoes, hiking boots.
- Modern trousers, sneakers and boots.
- Accessories: backpacks and running vests, sports watches, headphones, caps, sunglasses, water bottles, gym bags, chalk bags, rackets, boxing gloves, a belt with stripes.
- Layering that creates an interesting silhouette: an oversized jacket over fitted training wear, a tied overshirt, a slung bag strap.
- **Subtle fantasy integrated into modern clothing:** a reflective trim that glows faintly in the form's colour, a sigil printed or embroidered on a sleeve, an unusual metal clasp on a strap, a watch face with a soft inner light.

**Avoid**

- Medieval robes, tunics, togas and historical clothing.
- Traditional fantasy armour: plate, pauldrons, greaves, gauntlets, chainmail.
- Capes and cloaks used as costume (a coat moving in the wind is fine; a cape is not).
- Generic RPG adventurer outfits: leather jerkins, belts of pouches, swords and staves.
- Weapons as default props. Sport equipment is the "weapon" of this world.

**Positive / negative examples**

| ✓ Do | ✗ Don't |
| --- | --- |
| A runner in a light shell jacket and running vest, earbuds in, faint cyan light tracing the seams of her sleeves. | A runner in a tunic and leather bracers with a feathered cloak. |
| A lifter in a fitted training top and lifting belt, chalked hands, the veins of her forearms glowing warm gold. | A lifter in a granite pauldron and plate armour. |
| A grappler in a gi with a worn belt, hair tied back, a calm stare; a faint violet trail behind his hand. | A "monk" in robes with prayer beads. |
| A balanced all-rounder in an elegant tailored athletic jacket, a soft ring of light behind the head like a reflection, gold hardware. | A paladin in gilded armour with a halo. |
| An everyday beginner in a hoodie and sneakers, earphones round the neck, on a city bridge at dusk. | A peasant traveller on a dirt road. |

### Body and face

Elegant, stylised anime anatomy that is still athletic and believable. A Stoneblood looks like someone who lifts, a Galeborn like someone who runs, a Tidewoven like a swimmer or mover. Expressions are calm, composed, determined or quietly pleased; never open-mouthed battle cries. Poses are expressive and personality-driven: looking back over a shoulder, retying a shoe, catching breath, a hand raised to the light in the wrist.

### Silhouette

A character must be recognisable as a solid black shape. Use layering, bags, hair and posture to make silhouettes distinct, not armour or capes.

## 3. World and environments — contemporary fantasy

The world is **Ilvaren**: recognisably modern, with contemporary architecture, cities and everyday spaces, and fantasy that sits inside it naturally: buildings that grow out of rock spires, bridges with old carved stone under glass and steel, light that behaves a little strangely at dawn.

**Use**

- Contemporary architecture and interiors: training halls, gyms, glass-fronted studios, tiled pools, locker rooms, cafés, apartments.
- Modern cities and urban spaces: bridges, rooftops, stairways, plazas, parks, waterfronts, metro entrances.
- Beautiful natural landscapes: mountain trails, coastal paths, forests, lakes, open valleys.
- Modern outdoor spaces: running tracks, rooftop courts, skate parks, cycling roads.
- Fantasy integrated into all of the above: architecture shaped around old stone spires, floating lanterns over a track, Lume-lit fountains, a sky that holds a second, pale moon.

**Avoid:** defaulting to castles, cathedrals, medieval villages, taverns and torch-lit halls. A historical place may appear when there is a reason (an old foundry converted into a gym), but it is the exception.

**Environment by realm**

| Realm | Setting |
| --- | --- |
| The Common Realm | City bridges, parks and plazas at dawn and dusk; the everyday world everyone shares. |
| Ironhold | A converted foundry turned strength hall: brick, steel beams, chalk dust in shafts of warm light. |
| The Long Road | Mountain trails, coastal paths, long roads into hazy valleys; trailheads with modern signage. |
| The Circle | A quiet modern dojo and fight gym: mats, wood, paper-screen light, a heavy bag. |
| The High Court | Rooftop courts and stadiums above the city, evening lights, painted lines. |

Backgrounds are painterly, with soft depth and atmospheric perspective. They complement the character and never overpower them.

## 4. Fantasy elements — subtle

Fantasy complements the contemporary look; it does not dominate it.

- **The Lume** is the one magic. It appears as thin threads of light under the skin (wrists, collarbone, forearms), glowing seams and trims, a soft rim light along the silhouette, a few motes in the air, and at the highest forms a quiet aura.
- **Unusual accessories:** a clasp or charm in old metal, a sigil on a strap, a watch whose face holds a faint light.
- **Atmosphere:** haze, dust in light, mist over a trail, lantern-light.
- It is never a generic particle cloud, heavy bloom or an effect pasted on top. It belongs to the design.

## 5. Two visual expressions of one character

Every character has two expressions. **They are not two styles:** same illustration technique, same face, same person.

### Everyday Identity

Who the character is in daily life and training.

- Contemporary clothing: sportswear, gym outfits, casual fashion.
- Functional accessories: bag, bottle, watch, headphones.
- Natural lifestyle environments: the gym, the trail, the street, home.
- Little or no visible Lume. For a Human (stage 0), none at all.

**Used for:** onboarding and character creation, Human-form portraits, activity and logging illustrations, profile and social cards.

### Evolution Identity

The same person as the Lume grows in them.

- Keeps the contemporary aesthetic: still their clothes, their style.
- More distinctive details: better-made, more considered clothing; finer accessories; a signature piece of their discipline.
- Subtle magical effects, glowing markings and an aura, scaling with the form's stage (below).
- Stronger presence: more confident posture, more dramatic but still soft lighting, a more striking environment.

**Used for:** portraits from the Wakened form onward, evolution moments, rank-up celebrations, heroes.

### Escalation by stage

| Stage | Forms | Visible Lume | Clothing and presence |
| --- | --- | --- | --- |
| 0 | Human | None | Everyday clothes; ordinary, relatable. |
| 1 | Wakened | Faint threads at wrists and collarbone | Same clothes, a little more intentional; one accent piece. |
| 2 | Stoneblood, Galeborn, Tidewoven, Emberheart, Duskstrider | Markings tied to the discipline; glowing trims; soft rim light | A signature outfit for their discipline; distinctive accessories. |
| 3 | Solari, Nocturne | A quiet aura; light that seems to come from them | Refined, tailored, almost iconic; a striking environment. Still modern. |

## 6. The forms

Palettes come from `packages/engine/src/config/races.ts`. Each form's primary colour appears in clothing or accents; its glow colour is the colour of the Lume on that character.

| Form | Aspect | Palette (primary / secondary / glow) | Contemporary motifs |
| --- | --- | --- | --- |
| Human | Unlit | `#8A93A6` / `#3A4152` / `#C9D1E3` | Everyday clothes: hoodie, jacket, sneakers. No Lume. Ordinary and relatable. |
| Wakened | First Light | `#9BD8E8` / `#27475A` / `#D6F4FF` | Same everyday wardrobe; thin threads of pale light at wrists and collarbone; first sense of wonder. |
| Stoneblood | Weight | `#C9A36B` / `#3B2E22` / `#F3D9A6` | Strength and grappling: fitted training top, lifting belt, wrist wraps, chalked hands; warm-gold veins along the forearms; dense, grounded stance. |
| Galeborn | Distance | `#7FD6C2` / `#173B3A` / `#C8FFF2` | Endurance: light running shell, race vest, trail shoes, sports watch; wind lifting hair and jacket; mint light along the seams; forward lean. |
| Tidewoven | Flow | `#6FA8F0` / `#162A4D` / `#CFE3FF` | Mobility and water: swim parka over a training suit, loose flowing layers, bare feet or slides; water-line markings glowing on the skin; relaxed, fluid posture. |
| Emberheart | Burst | `#F08A5D` / `#4A1F16` / `#FFD2B8` | Power and speed: sprint kit or fight shorts, taped hands, a track jacket off one shoulder; ember-orange veins and a few drifting sparks; coiled posture. |
| Duskstrider | Edge | `#A78BFA` / `#231A47` / `#E0D4FF` | Agility and combat sports: hooded technical jacket, fitted joggers, minimal sneakers; a faint violet trail behind movement; weight on the toes. |
| Solari | Wholeness | `#F2C94C` / `#4A3A12` / `#FFF1BF` | The balanced all-rounder: elegant tailored athletic wear in cream and gold, refined hardware; a soft ring of light behind the head like a reflection; perfectly even light. |
| Nocturne | Depth | `#5C6BC0` / `#12142E` / `#C5CAFF` | The specialist: the signature kit of their single discipline (gi and belt, racket bag, boxing gloves), dark indigo with a star-scattered print or lining; the Lume shaped like their craft. |

### Classes, as visual language

Classes are personalities, not costumes. Show them through posture, accessories and how clothes are worn.

| Class | Archetype | How it reads in contemporary clothes |
| --- | --- | --- |
| Vanguard | Warrior | Front-foot, intense; sleeves pushed up, taped hands; red accent. |
| Bulwark | Guardian | Steady, broad; layered and protective (a heavy jacket over training wear); blue accent. |
| Shadeblade | Assassin | Quick, quiet; hood up, dark minimal kit; violet accent. |
| Pathfinder | Ranger | Outdoorsy, practical; vest, map-ready pockets, trail shoes; green accent. |
| Lumenweaver | Mage | Thoughtful, precise; clean, tailored athletic wear, fine jewellery-like hardware; gold accent. |
| Stillhand | Monk | Calm, centred; loose, natural fabrics, barefoot or minimal shoes; teal accent. |

### Heroes

The six heroes in `packages/engine/src/content/world.ts` are drawn by the same rules: famous athletes of Ilvaren, not knights. For example, Brannoch Ironvale ("The Unmoved", Stoneblood strength) is a powerlifter in a worn training hall, and Ysolde Fenmarrow ("The Long Road", Galeborn running) an ultrarunner on a mountain ridge at first light.

### Outfit options

The four appearance outfit options, as implemented. The `prompt` phrase is what an image prompt uses.

| Option | Name | Prompt phrase |
| --- | --- | --- |
| `trail` (was `wayfarer`) | Trail | "a lightweight technical shell jacket over a fitted base layer, cargo trousers and trail shoes, a small running vest" |
| `training` (was `warden`) | Training hall | "a fitted training top under an open track jacket, training shorts over leggings, lifting belt, wrist wraps" |
| `city` (was `courier`), default | City | "an oversized hoodie under a light bomber jacket, tapered joggers and clean sneakers, headphones round the neck" |
| `studio` (was `adept`) | Studio | "a fitted knit top and a long lightweight coat, wide soft trousers and minimal shoes, a fine metal pendant" |

## Intellectual property

Ascensis is its own universe: the world of Ilvaren, the Lume, the Concord of Summits, the ten ranks, the nine forms, the six classes and the six heroes are original to this project.

Third-party reference works inform *finish and mood only*. Do not reproduce, trace, restyle or name existing characters or their designs, proprietary names and terminology, logos, or cover and interior illustrations from any published novel, manga, manhwa or anime. **Third-party images are never generation inputs.** Ascensis's own approved artwork (see below) may be used as a reference image to keep the rendering consistent. Check every delivered asset against this rule before registering it in the manifest.

## Style references

`apps/mobile/assets/art/_reference/style/` holds the approved rendering samples (not bundled into the app):

| File | Use it for | Ignore |
| --- | --- | --- |
| `rendering_01_traveller.png` | Face, eyes, hair strands, linework, palette, painted mountain background | Medieval cloak and leather jerkin |
| `rendering_02_wakened.png` | Lume threads at wrist and collarbone; soft light; courtyard atmosphere | Robe-like tunic and sash |
| `rendering_03_emberheart.png` | Ember veins and sparks; defined soft shadows; expressive pose | Plate armour and cape |

They demonstrate **how to paint**, not **what to dress characters in**. When passing one as a reference image, say so explicitly in the prompt ("match the rendering, line and colour of the reference; ignore its clothing and setting").

## Asset slots and naming

Files live under `apps/mobile/assets/art/` and are named `<slot>/<subject>[_<variant>].<ext>`, lowercase with underscores. The slot and subject are exactly the key used in the manifest.

| Slot | Subject | Example | Format | Notes |
| --- | --- | --- | --- | --- |
| `portrait` | form key | `portrait/wakened_f.png` | PNG or WebP, opaque, 3:4 (≥ 880 × 1168) | Waist-up, painted background, eyes on the upper third. Variants `_f` / `_m`. Shown framed in cards; cropped to the face for round avatars. |
| `everyday` | presentation | `everyday/f.png` | as `portrait` | The Everyday Identity used in onboarding, logging and profile. |
| `fullbody` | form key | `fullbody/stoneblood_m.png` | PNG, transparent, 1536 × 2732 | Full figure, feet included, ground shadow only. Evolution screens. |
| `hero` | hero key | `hero/ysolde.png` | as `portrait` | Evolution Identity at the hero's form. |
| `background` | name | `background/long_road_dawn.webp` | WebP, opaque, 1290 × 2796 | Low contrast in the lower two thirds, where UI sits. |
| `quest` | quest key | `quest/weekly_rest.webp` | WebP, 1200 × 675 | Optional header illustration. |
| `equipment` | item key | `equipment/trail_vest.png` | PNG, transparent, 512 × 512 | Reserved; no equipment system yet. |
| `fx` | name | `fx/rank_up.riv` | Rive / Lottie | Reserved for milestone moments only. |

Other variants: `_side`, `_front` (reference turnarounds, not shipped), `_expr_calm` / `_expr_resolve` / `_expr_strain` (expressions), `_outfit_<key>`.

### Registering an asset

Metro requires static `require` calls, so each delivered file is added by hand to `apps/mobile/src/components/art/manifest.ts`:

```ts
const ART: Record<string, ImageSourcePropType> = {
  'portrait/wakened_f': require('@/assets/art/portrait/wakened_f.png'),
};
```

`artFor(slot, subject)` returns it; anything unregistered falls back to the vector art, so the UI never has a hole. Keep artwork out of interface components: illustrations are data in `assets/art`, selected by key. Buttons, cards and bars never embed a bitmap.

## Character consistency

Appearance is stored as **option keys**, not free text (`packages/engine/src/config/appearance.ts`): build, skin tone, hair style, hair colour, eye colour, outfit, accent colour, sigil. Each option carries a `prompt` phrase, so a character's description is assembled the same way every time. That is what keeps portraits, full-body art and evolution stages recognisably the same person.

### The reference sheet (per major character)

For each hero, and for each *base look* offered to players, produce once and keep under `assets/art/_reference/<subject>/` (not bundled):

1. Everyday Identity, full body, neutral pose
2. Everyday Identity, portrait
3. Front and side turnaround
4. Outfit reference (each outfit option)
5. Colour swatches (skin, hair, eyes, outfit base / shade / trim, accent, glow)
6. Expressions: calm, resolve, strain
7. Evolution Identity at each stage: Human → Wakened → each Attuned form → each Exalted form
8. Equipment variations, when equipment exists

All later images of that character are generated *from the sheet* (passed as a reference image), never from a fresh description alone.

### Prompt template

```
[STYLE]  Premium contemporary anime RPG character illustration, sophisticated
         semi-painterly 2D anime aesthetic. Slightly stylized anime face: larger
         expressive detailed eyes with soft highlights, smaller nose and mouth.
         Delicate intentional linework; soft digital painting with subtle brushwork,
         balanced with smooth digital shading; soft cel shading with soft, defined
         anime shadow shapes; clean controlled highlights; flowing hair in stylized
         strands. Muted lavender, dusty blue, cream, charcoal and warm gold; soft
         ambient light with atmospheric depth, cool shadows, balanced saturation.
         Original character, not based on any existing work.
[SUBJECT] {build}, {skin tone}, {hair style}, {hair colour}, {eye colour}; {personality
         and expression}; wearing {outfit prompt}, {accent colour} accents, {accessories};
         {sigil} as a small detail on a strap, sleeve or clasp.
[IDENTITY] Everyday: contemporary clothes, natural lifestyle setting, no visible magic.
         | Evolution, {form}: {contemporary motifs from the forms table}; the Lume as
         {glow colour} light integrated into skin and clothing, intensity of stage {n}.
[SHOT]   waist-up, three-quarter view, an expressive personality-driven pose, eyes on the
         upper third | full body, feet visible
[SETTING] {contemporary environment from the realm table or the form}, painterly,
         soft depth and atmospheric perspective, kept soft so the character reads first.
[AVOID]  medieval or historical clothing, fantasy armour, capes, robes, generic RPG
         adventurer outfits, weapons, castles and medieval villages; photorealism,
         3D render, generic anime, hard cel shading, oil-painting texture, muddy colour,
         heavy bloom, text, logos, watermark, border.
```

When a style reference is attached, add: *"Match the rendering, linework and colour of the reference image; ignore its clothing and setting."*

### Review checklist before registering

- **Style:** matches the style references in rendering, line, eyes and palette. Not photoreal, not 3D, not generic anime.
- **Contemporary:** no medieval clothing, armour, capes, robes or weapons; the setting is not a default castle or village.
- **Identity:** reads as the same person as the reference sheet (face, hair, palette); Everyday and Evolution versions are recognisably one person.
- **Form:** motifs present at the right stage; palette within the form's colours; the Lume integrated, not pasted on.
- **Composition:** silhouette test passes; the face survives a circular crop; nothing important in the bottom fifth.
- **Original:** no resemblance to an identifiable existing character or published illustration.
- **File:** name, dimensions and format match the slot table.

## Animation budget

Everyday interface motion is lightweight and native (Reanimated: progress bars, entrances). Cinematic treatment is reserved for five moments (level-up, rank advancement, evolution, achievement, major quest completion) and is implemented once (`components/game/Celebration.tsx`). Do not commission a unique video for individual interactions; a Rive or Lottie file per *moment type* in the `fx` slot is the ceiling.
