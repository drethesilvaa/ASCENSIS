import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useFriends, useReact } from '@/api/hooks';
import type { ReactionSummary } from '@/api/types';
import { ProfilePhoto } from '@/components/art/Avatar';
import { Chip, Icon, Row, T, Text } from '@/components/ui';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/** The reactions a friend can give. The first one is plain kudos. Keep in step with the API. */
export const REACTION_EMOJI = ['👏', '🔥', '💪', '❤️', '🙌', '😮'] as const;
const KUDOS = REACTION_EMOJI[0];

/**
 * The mascot sticker drawn for each reaction. The API still stores the emoji,
 * so older app builds keep showing it; an emoji without a sticker falls back
 * to text. 192px WebP, about 8 KB each.
 */
const STICKERS: Record<string, number> = {
  '👏': require('../../../assets/stickers/reactions/clap.webp'),
  '🔥': require('../../../assets/stickers/reactions/fire.webp'),
  '💪': require('../../../assets/stickers/reactions/flex.webp'),
  '❤️': require('../../../assets/stickers/reactions/heart.webp'),
  '🙌': require('../../../assets/stickers/reactions/cheer.webp'),
  '😮': require('../../../assets/stickers/reactions/wow.webp'),
};

function Reaction({ emoji, size = 22 }: { emoji: string; size?: number }) {
  const sticker = STICKERS[emoji];
  if (!sticker) return <Emoji size={Math.round(size * 0.78)}>{emoji}</Emoji>;
  return <Image source={sticker} style={{ width: size, height: size }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />;
}

/**
 * Emoji need their own line box: the body text style's fixed line height is
 * shorter than the glyph and clips its top on iOS.
 */
function Emoji({ children, size = 17 }: { children: string; size?: number }) {
  return (
    <Text allowFontScaling={false} style={{ fontSize: size, lineHeight: Math.round(size * 1.35), textAlign: 'center', includeFontPadding: false }}>
      {children}
    </Text>
  );
}

const EMPTY: ReactionSummary = { total: 0, counts: [], mine: null };

/** "🔥👏 3", the most used emoji and how many friends reacted. */
export function ReactionCount({ reactions, onPress }: { reactions: ReactionSummary; onPress?: () => void }) {
  if (reactions.total === 0) return null;
  const label = `${reactions.total} ${reactions.total === 1 ? 'reaction' : 'reactions'}`;
  return (
    <Pressable accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={trMaybe(label)} disabled={!onPress} onPress={onPress} hitSlop={8}>
      <Row gap={space.xs}>
        <Row>
          {reactions.counts.slice(0, 3).map((c, i) => (
            <View key={c.emoji} style={{ marginLeft: i === 0 ? 0 : -6, zIndex: 3 - i }}>
              <Reaction emoji={c.emoji} size={22} />
            </View>
          ))}
        </Row>
        <T variant="small" color={colors.textMuted}>{reactions.total}</T>
      </Row>
    </Pressable>
  );
}

/**
 * Kudos under a friend's session: one tap for 👏, or open the tray for
 * another emoji. Tapping your own reaction again takes it back.
 */
export function KudosBar({ activityId, reactions, canReact, onShowWho }: { activityId: string; reactions?: ReactionSummary; canReact: boolean; onShowWho?: () => void }) {
  // The server's answer to our last tap, until fresh profile data arrives.
  const [local, setLocal] = useState<{ from: ReactionSummary | undefined; value: ReactionSummary } | null>(null);
  const [tray, setTray] = useState(false);
  const react = useReact();
  const summary = local && local.from === reactions ? local.value : reactions ?? EMPTY;
  const setSummary = (value: ReactionSummary) => setLocal({ from: reactions, value });

  const send = (emoji: string | null) => {
    setTray(false);
    react.mutate({ id: activityId, emoji }, { onSuccess: (data) => setSummary(data.reactions) });
  };

  if (!canReact) {
    return summary.total > 0 ? <View style={{ marginTop: space.sm }}><ReactionCount reactions={summary} onPress={onShowWho} /></View> : null;
  }

  const mine = summary.mine;
  return (
    <View style={{ marginTop: space.sm }}>
      <Row gap={space.sm}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={trMaybe(mine ? `Remove your ${mine} reaction` : 'Give kudos')}
          accessibilityState={{ selected: !!mine }}
          disabled={react.isPending}
          onPress={() => send(mine ? null : KUDOS)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: mine ? colors.goldSoft : colors.surfaceRaised, opacity: pressed ? 0.7 : 1 })}
        >
          <Reaction emoji={mine ?? KUDOS} size={24} />
          <T variant="small" color={mine ? colors.gold : colors.text}>{mine ? 'Sent' : 'Kudos'}</T>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={trMaybe('Choose a reaction')}
          accessibilityState={{ expanded: tray }}
          onPress={() => setTray((v) => !v)}
          hitSlop={6}
          style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised, opacity: pressed ? 0.7 : 1 })}
        >
          <Icon name={tray ? 'close' : 'plus'} size={16} color={colors.textMuted} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <ReactionCount reactions={summary} />
      </Row>
      {tray ? (
        <Row gap={space.xs} style={{ marginTop: space.sm, alignSelf: 'flex-start', padding: space.xs, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised }}>
          {REACTION_EMOJI.map((emoji) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={trMaybe(`React ${emoji}`)}
              accessibilityState={{ selected: mine === emoji }}
              onPress={() => send(mine === emoji ? null : emoji)}
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: mine === emoji ? colors.goldSoft : 'transparent', transform: [{ scale: pressed ? 1.2 : 1 }] })}
            >
              <Reaction emoji={emoji} size={40} />
            </Pressable>
          ))}
        </Row>
      ) : null}
      {react.error ? <T variant="tiny" color={colors.danger} style={{ marginTop: space.xs }}>{errorMessage(react.error)}</T> : null}
    </View>
  );
}

/**
 * "Trained with" on a new log: pick friends who were there. Each is asked
 * whether to add the session to their own log.
 */
export function TagFriendsPicker({ selected, onChange, max = 10 }: { selected: string[]; onChange: (ids: string[]) => void; max?: number }) {
  const friends = useFriends();
  const list = friends.data?.friends ?? [];
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length >= max ? selected : [...selected, id]);

  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.sm }}>Trained with</T>
      {friends.isLoading ? null : list.length === 0 ? (
        <Row gap={space.sm}>
          <T variant="small" style={{ flex: 1 }}>Add friends to tag them in a workout.</T>
          <Chip label="Find friends" icon="users" onPress={() => router.push('/friends')} />
        </Row>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
            {list.map(({ player }) => {
              const on = selected.includes(player.userId);
              return (
                <Pressable
                  key={player.userId}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={trMaybe(`Tag ${player.name}`)}
                  onPress={() => toggle(player.userId)}
                  style={({ pressed }) => ({ alignItems: 'center', width: 64, opacity: pressed ? 0.7 : 1 })}
                >
                  <View style={{ width: 52, height: 52, borderRadius: 26, overflow: 'hidden', borderWidth: 2, borderColor: on ? colors.gold : 'transparent', backgroundColor: colors.surfaceRaised }}>
                    <ProfilePhoto photoUrl={player.photoUrl} width={48} height={48} label={player.name} />
                  </View>
                  {on ? (
                    <View style={{ position: 'absolute', top: 34, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="check" size={12} color={colors.textInverse} strokeWidth={2.4} />
                    </View>
                  ) : null}
                  <T variant="tiny" color={on ? colors.text : colors.textMuted} numberOfLines={1} center style={{ marginTop: space.xs }}>{player.name}</T>
                </Pressable>
              );
            })}
          </ScrollView>
          {selected.length > 0 ? (
            <T variant="tiny" style={{ marginTop: space.sm }}>
              {selected.length === 1 ? 'They' : `All ${selected.length}`} will be asked whether to add it to their own log. Your notes and heart rate are not shared.
            </T>
          ) : null}
        </>
      )}
    </View>
  );
}
