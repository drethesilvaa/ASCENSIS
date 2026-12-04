import { APPEARANCE_OPTIONS, GUILD_FOCUS, MAX_GUILD_FOCUS } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import type { GuildEmblem as EmblemValue, GuildRole, GuildSummary } from '@/api/types';
import { photoUri } from '@/components/art/Avatar';
import { accentColor, Emblem } from '@/components/art/Crest';
import { LEAGUE_ART } from '@/components/art/leagueArt';
import { Card, Chip, Icon, Pill, Row, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

// ───────────────────────── Emblem with its banner frame ─────────────────────────

/**
 * A guild's emblem inside the banner frame it unlocked. Frames only add rings
 * and small marks outside the emblem, so every size keeps the same footprint
 * (the outer box is always `size`). An uploaded guild photo takes the sigil's
 * place inside the frame; if it fails to load, the sigil shows instead.
 */
export function GuildEmblem({ emblem, photoUrl, frame = 'plain', size = 48 }: { emblem: EmblemValue; photoUrl?: string | null; frame?: string; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const c = accentColor(emblem.color);
  const showPhoto = !!photoUrl && failed !== photoUrl;
  const inner = frame === 'plain' ? size : Math.round(size * 0.8);
  const ring = (inset: number, style: 'solid' | 'dashed' = 'solid', color = c, width = 1.5) => (
    <View pointerEvents="none" style={{ position: 'absolute', top: inset, left: inset, right: inset, bottom: inset, borderRadius: size, borderWidth: width, borderColor: color, borderStyle: style }} />
  );
  const mark = Math.max(10, Math.round(size * 0.22));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {frame === 'ring' ? ring(0) : null}
      {frame === 'double' ? <>{ring(0)}{ring(size * 0.05, 'solid', c, 1)}</> : null}
      {frame === 'notched' ? ring(0, 'dashed', c, 2) : null}
      {frame === 'laurel' || frame === 'crown' ? ring(0, 'solid', colors.gold, 2) : null}
      {showPhoto ? (
        <Image source={{ uri: photoUri(photoUrl) }} onError={() => setFailed(photoUrl)} resizeMode="cover"
          style={{ width: inner, height: inner, borderRadius: inner / 2, borderWidth: 2, borderColor: c, backgroundColor: colors.surfaceRaised }} />
      ) : (
        <Emblem sigil={emblem.sigil} color={emblem.color} size={inner} />
      )}
      {frame === 'laurel' ? (
        <>
          <View style={{ position: 'absolute', left: -mark * 0.15, bottom: size * 0.08, transform: [{ rotate: '-35deg' }] }}><Icon name="leaf" size={mark} color={colors.gold} /></View>
          <View style={{ position: 'absolute', right: -mark * 0.15, bottom: size * 0.08, transform: [{ rotate: '35deg' }, { scaleX: -1 }] }}><Icon name="leaf" size={mark} color={colors.gold} /></View>
        </>
      ) : null}
      {frame === 'crown' ? (
        <View style={{ position: 'absolute', top: -mark * 0.45, backgroundColor: colors.bg, borderRadius: mark }}><Icon name="star" size={mark} color={colors.gold} /></View>
      ) : null}
    </View>
  );
}

// ───────────────────────── Pickers ─────────────────────────

/** Sigil and colour, with a live preview supplied by the screen. */
export function EmblemPicker({ sigil, color, onSigil, onColor }: { sigil: string; color: string; onSigil: (k: string) => void; onColor: (k: string) => void }) {
  return (
    <>
      <T variant="label" style={{ marginBottom: space.sm }}>Sigil</T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.md }}>
        {APPEARANCE_OPTIONS.sigil.map((s) => (
          <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={trMaybe(`Sigil: ${s.name}`)} accessibilityState={{ selected: sigil === s.key }} onPress={() => onSigil(s.key)} hitSlop={4}
            style={{ borderRadius: 26, borderWidth: 2, borderColor: sigil === s.key ? colors.text : 'transparent', padding: 2 }}>
            <Emblem sigil={s.key} color={color} size={44} />
          </Pressable>
        ))}
      </Row>
      <T variant="label" style={{ marginBottom: space.sm }}>Colour</T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.lg }}>
        {APPEARANCE_OPTIONS.accentColor.map((c) => (
          <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={trMaybe(`Colour: ${c.name}`)} accessibilityState={{ selected: color === c.key }} onPress={() => onColor(c.key)}
            style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: color === c.key ? colors.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.color }} />
          </Pressable>
        ))}
      </Row>
    </>
  );
}

export const focusName = (key: string): string => GUILD_FOCUS.find((f) => f.key === key)?.name ?? key;

/** Up to three things the guild trains for. */
export function FocusPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const full = value.length >= MAX_GUILD_FOCUS;
  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.xs }}>What you train for</T>
      <T variant="tiny" style={{ marginBottom: space.sm }}>Pick up to {MAX_GUILD_FOCUS}. Athletes who train the same thing see your guild first.</T>
      <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
        {GUILD_FOCUS.map((f) => {
          const on = value.includes(f.key);
          return <Chip key={f.key} label={f.name} selected={on} onPress={() => onChange(on ? value.filter((k) => k !== f.key) : full ? value : [...value, f.key])} />;
        })}
      </Row>
    </View>
  );
}

/** Common choices first; anything else can be typed as a two-letter code. */
export const COUNTRIES: readonly { code: string; name: string }[] = [
  { code: 'PT', name: 'Portugal' }, { code: 'ES', name: 'Spain' }, { code: 'FR', name: 'France' }, { code: 'GB', name: 'United Kingdom' }, { code: 'IE', name: 'Ireland' },
  { code: 'DE', name: 'Germany' }, { code: 'IT', name: 'Italy' }, { code: 'NL', name: 'Netherlands' }, { code: 'BE', name: 'Belgium' }, { code: 'CH', name: 'Switzerland' },
  { code: 'US', name: 'United States' }, { code: 'CA', name: 'Canada' }, { code: 'BR', name: 'Brazil' }, { code: 'AU', name: 'Australia' },
];
export const LANGUAGES: readonly { code: string; name: string }[] = [
  { code: 'en', name: 'English' }, { code: 'pt', name: 'Portuguese' }, { code: 'es', name: 'Spanish' }, { code: 'fr', name: 'French' }, { code: 'de', name: 'German' }, { code: 'it', name: 'Italian' }, { code: 'nl', name: 'Dutch' },
];
export const countryName = (code: string | null | undefined) => (code ? (COUNTRIES.find((c) => c.code === code)?.name ?? code) : null);
export const languageName = (code: string | null | undefined) => (code ? (LANGUAGES.find((c) => c.code === code)?.name ?? code) : null);

export function ChoiceChips({ label, options, value, onChange }: { label: string; options: readonly { code: string; name: string }[]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.sm }}>{label}</T>
      <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
        <Chip label="Any" selected={value === null} onPress={() => onChange(null)} />
        {options.map((o) => <Chip key={o.code} label={o.name} selected={value === o.code} onPress={() => onChange(value === o.code ? null : o.code)} />)}
      </Row>
    </View>
  );
}

// ───────────────────────── Labels ─────────────────────────

export const roleLabel = (role: GuildRole | string): string => (role === 'leader' ? 'Leader' : role === 'officer' ? 'Officer' : 'Member');

/** How a goal's numbers read: "12 sessions", "45 km", "3 h 20 min", "30 days". */
export function goalAmount(unit: string | undefined, n: number): string {
  const v = Math.round(n * 10) / 10;
  switch (unit) {
    case 'distance_km': return `${formatNumber(v)} km`;
    case 'activity_minutes': return v >= 120 ? `${Math.floor(v / 60)} h ${Math.round(v % 60)} min` : `${Math.round(v)} min`;
    case 'active_days': return `${Math.round(v)} active day${Math.round(v) === 1 ? '' : 's'}`;
    default: return `${Math.round(v)} session${Math.round(v) === 1 ? '' : 's'}`;
  }
}

export const LEAGUE_COLOR: Record<string, string> = { bronze: '#A0703F', silver: '#8A939B', gold: '#C9A13B', platinum: '#5E9A9E', diamond: '#6F86C9' };

export function LeaguePill({ league }: { league?: { key: string; name: string } }) {
  if (!league) return null;
  return <Pill label={league.name} color={LEAGUE_COLOR[league.key] ?? colors.textMuted} icon="trophy" art={LEAGUE_ART[league.key] ? <LeagueCrest leagueKey={league.key} size={18} /> : undefined} />;
}

/** The league's shield. Decorative: the league name is always written beside it. */
export function LeagueCrest({ leagueKey, size }: { leagueKey: string; size: number }) {
  const source = LEAGUE_ART[leagueKey];
  return source ? <Image source={source} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors /> : null;
}

// ───────────────────────── Directory row ─────────────────────────

/** A guild in a list: framed emblem, name and tag, and the few facts that help someone choose. */
export function GuildListCard({ g, position, right, detail }: { g: GuildSummary; position?: number; right?: React.ReactNode; detail?: string }) {
  const cap = g.memberLimit ?? 50;
  const facts = [
    `Level ${g.level}`,
    `${g.members}/${cap} members`,
    g.sessionsPerMemberWeek !== undefined && g.sessionsPerMemberWeek > 0 ? `${g.sessionsPerMemberWeek}× a week each` : null,
  ].filter(Boolean).join(' · ');
  return (
    <Card onPress={() => router.push(`/guilds/${g.id}`)} style={{ marginBottom: space.sm }} label={`${g.name}, ${facts}`}>
      <Row align="flex-start">
        {position !== undefined ? <T variant="numberSmall" color={position <= 3 ? colors.gold : colors.textMuted} style={{ width: 28, textAlign: 'center', marginTop: space.sm }}>{position}</T> : null}
        <GuildEmblem emblem={g.emblem} photoUrl={g.photoUrl} frame={g.frame} size={44} />
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>{g.name} <T variant="small" color={colors.lume}>[{g.tag}]</T></T>
          <T variant="tiny" numberOfLines={1}>{detail ?? facts}</T>
          {g.reason || g.focus?.length || g.country || !g.isOpen || g.full ? (
            <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.xs }}>
              {g.reason ? <Pill label={g.reason} color={colors.success} icon="sparkle" /> : null}
              {(g.focus ?? []).slice(0, 2).map((f) => <Pill key={f} label={focusName(f)} color={colors.lume} />)}
              {g.country ? <Pill label={countryName(g.country)!} color={colors.textMuted} icon="compass" /> : null}
              {!g.isOpen ? <Pill label="Invite only" color={colors.textMuted} icon="lock" /> : null}
              {g.full ? <Pill label="Full" color={colors.warning} /> : null}
            </Row>
          ) : null}
        </View>
        {right ?? <Icon name="chevronRight" size={16} color={colors.textFaint} />}
      </Row>
    </Card>
  );
}
