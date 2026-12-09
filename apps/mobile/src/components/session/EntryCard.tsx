import { getActivityType } from '@ascensis/engine';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { activityIcon, DurationField, Icon, IconButton, NumberField, Row, T, Text } from '@/components/ui';
import { formatClock } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { MetricGrid, SessionCard, ValueSheet } from './SessionKit';

/**
 * One session in a sheet of several (Log the week, the legs of a brick): the sport and when
 * it happened on one line that opens a sheet, then the time and distance as tappable tiles,
 * in the same thin-line grid the log-by-hand screen uses.
 */
export function EntryCard({
  typeKey,
  badge,
  line,
  sheetTitle,
  sheet,
  durationSec,
  onDuration,
  showSeconds = false,
  distance,
  distanceUnit,
  onDistance,
  onRemove,
  removeLabel,
  error,
  hideDurationGrid = false,
  children,
}: {
  typeKey: string;
  /** A number in place of the sport icon (the brick's leg order). */
  badge?: number;
  /** Under the sport name: "YESTERDAY · EVENING". */
  line: string;
  sheetTitle: string;
  /** What the sport line opens: the sport, day and time chips. */
  sheet: ReactNode;
  durationSec: number | null;
  onDuration: (v: number | null) => void;
  showSeconds?: boolean;
  /** Left out when the sport has no distance. */
  distance?: number | null;
  distanceUnit?: string;
  onDistance?: (v: number | null) => void;
  onRemove?: () => void;
  removeLabel?: string;
  error?: boolean;
  /** Skip the built-in time/distance grid: the caller renders its own fields (e.g. the full per-type editor) in `children`. */
  hideDurationGrid?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState<'edit' | 'distance' | null>(null);
  const name = tr(getActivityType(typeKey)?.name ?? typeKey);
  const hasDistance = onDistance !== undefined;
  return (
    <SessionCard style={error ? { borderWidth: 1, borderColor: colors.danger } : undefined}>
      <Row gap={space.md}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${line}`}
          accessibilityHint={tr('Change the sport or the time')}
          onPress={() => setOpen('edit')}
          style={({ pressed }) => [styles.head, pressed ? { opacity: 0.7 } : null]}>
          <View style={styles.dot}>
            {badge !== undefined ? <Text style={styles.badge}>{badge}</Text> : <Icon name={activityIcon(typeKey)} size={20} color={colors.gold} />}
          </View>
          <View style={{ flex: 1 }}>
            <Row gap={6}>
              {badge !== undefined ? <Icon name={activityIcon(typeKey)} size={16} color={colors.gold} /> : null}
              <T variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>
            </Row>
            <Row gap={4} style={{ marginTop: 2 }}>
              <Text style={styles.line} numberOfLines={1}>{line.toUpperCase()}</Text>
              <Icon name="chevronDown" size={12} color={colors.lume} />
            </Row>
          </View>
        </Pressable>
        {onRemove ? <IconButton name="trash" label={removeLabel ?? tr('Remove')} onPress={onRemove} /> : null}
      </Row>

      {!hideDurationGrid ? (
        <DurationField
          label={tr('Duration')}
          seconds={durationSec}
          onChange={onDuration}
          showSeconds={showSeconds}
          trigger={(openTime) => (
            <View style={{ marginTop: space.md, marginHorizontal: -space.sm }}>
              <MetricGrid
                items={[
                  { key: 'time', label: tr('TIME'), value: durationSec ? formatClock(durationSec) : '—', onPress: openTime, tone: durationSec ? colors.text : undefined },
                  ...(hasDistance ? [{ key: 'distance', label: tr('DISTANCE'), value: distance ? String(distance) : '—', unit: distance ? distanceUnit : undefined, onPress: () => setOpen('distance') }] : []),
                ]}
              />
            </View>
          )}
        />
      ) : null}
      {!hideDurationGrid && !durationSec ? <T variant="tiny" color={colors.gold} style={{ marginTop: space.sm }}>{tr('Tap the time to set it.')}</T> : null}
      {children}

      <ValueSheet visible={open === 'edit'} title={sheetTitle} onClose={() => setOpen(null)}>{sheet}</ValueSheet>
      {hasDistance ? (
        <ValueSheet visible={open === 'distance'} title={tr('Distance')} onClose={() => setOpen(null)}>
          <NumberField label={tr('Distance (optional)')} unit={distanceUnit} value={distance ?? null} onChange={onDistance} />
        </ValueSheet>
      ) : null}
    </SessionCard>
  );
}

/** A caps label over a wrapping row of chips, inside an entry's sheet. */
export function SheetGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" color={colors.lume} style={{ marginBottom: space.sm }}>{label.toUpperCase()}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>{children}</View>
    </View>
  );
}

/** The footer of a sheet of entries: what is still missing, then the button. */
export function EntryFooter({ missing, children }: { missing?: string | null; children: ReactNode }) {
  return (
    <View>
      {missing ? <T variant="small" color={colors.textMuted} center style={{ marginBottom: space.sm }}>{missing}</T> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  dot: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lumeSoft },
  badge: { fontSize: 18, fontWeight: '300', color: colors.gold, fontVariant: ['tabular-nums'] },
  line: { fontSize: 11, fontWeight: '600', letterSpacing: 1.5, color: colors.lume, flexShrink: 1 },
});
