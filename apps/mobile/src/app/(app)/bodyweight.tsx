import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useAddBodyweight, useBodyweight, useRemoveBodyweight } from '@/api/training';
import { Async, Button, Card, Chip, DateField, EmptyState, IconButton, Notice, NumberField, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { formatWeight, parseWeight, useUnits, weightIn } from '@/lib/units';
import { useT } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { ProHistoryNotice } from '@/components/billing/ProPaywall';

const pad = (n: number) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Bodyweight history (A8, report D12). Each lift or pull-up is scored against
 * the weight in force on its day, so cutting, bulking or pregnancy no longer
 * moves old scores with today's scale.
 */
export default function Bodyweight() {
  const units = useUnits();
  const history = useBodyweight();
  const add = useAddBodyweight();
  const remove = useRemoveBodyweight();
  const [value, setValue] = useState<number | null>(null);
  const [when, setWhen] = useState<'today' | 'other'>('today');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState<string | null>(null);
  const { t } = useT();

  const save = () => {
    if (value === null) return;
    const measuredAt = when === 'today' ? undefined : new Date(`${date}T08:00:00`).toISOString();
    add.mutate(
      { kg: parseWeight(value, units.weight), measuredAt },
      {
        onSuccess: (r) => {
          setValue(null);
          setNote(r.rescored > 0 ? t('a.bw.rescored', { count: r.rescored }) : null);
        },
      },
    );
  };

  return (
    <Screen title={t('a.bw.title')} back>
      <ProHistoryNotice />
      <Async query={history}>
        {(h) =>
          h.hidden ? (
            <EmptyState icon="eye" title={t('a.bw.hiddenTitle')} body={t('a.bw.hiddenBody')} action={t('a.prefs.title')} onAction={() => router.push('/training-preferences')} />
          ) : (
            <>
              {add.error ? <Notice tone="danger">{errorMessage(add.error)}</Notice> : null}
              {note ? <Notice tone="success">{note}</Notice> : null}
              <Card>
                <T variant="label">{t('a.bw.current')}</T>
                <T variant="title" style={{ marginTop: space.xs }}>{h.current ? formatWeight(h.current, units.weight) : t('a.bw.notSet')}</T>
                <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.bw.currentNote')}</T>
              </Card>

              <Section title={t('a.bw.logTitle')}>
                <Row gap={space.sm} style={{ marginBottom: space.md }}>
                  <Chip label={t('a.bw.today')} selected={when === 'today'} onPress={() => setWhen('today')} />
                  <Chip label={t('a.bw.otherDay')} selected={when === 'other'} onPress={() => setWhen('other')} />
                </Row>
                {when === 'other' ? <DateField label={t('a.bw.date')} value={date} onChange={setDate} /> : null}
                <NumberField label={t('a.bw.title')} unit={units.weight} value={value} onChange={setValue} />
                <Button label={t('a.common.save')} onPress={save} loading={add.isPending} disabled={value === null} />
              </Section>

              <Section title={t('a.bw.history')}>
                {h.entries.length === 0 ? (
                  <T variant="small">{t('a.bw.empty')}</T>
                ) : (
                  <Card>
                    {h.entries.map((e, i) => {
                      const prev = h.entries[i + 1];
                      const delta = prev ? weightIn(e.kg, units.weight) - weightIn(prev.kg, units.weight) : null;
                      return (
                        <Row key={e.id} style={{ paddingVertical: space.xs, justifyContent: 'space-between' }}>
                          <View style={{ flex: 1 }}>
                            <T variant="bodyStrong">{formatWeight(e.kg, units.weight)}</T>
                            <T variant="tiny">{formatDate(e.localDate)}{e.source === 'profile' ? t('a.bw.fromProfile') : ''}{delta ? ` · ${delta > 0 ? '+' : ''}${Math.round(delta * 10) / 10} ${units.weight}` : ''}</T>
                          </View>
                          <IconButton name="trash" label={t('a.bw.remove', { weight: formatWeight(e.kg, units.weight), date: formatDate(e.localDate) })} color={colors.textFaint} onPress={() => remove.mutate(e.id)} />
                        </Row>
                      );
                    })}
                  </Card>
                )}
              </Section>
            </>
          )
        }
      </Async>
    </Screen>
  );
}
