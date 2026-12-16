import { useSetWodBoard, useWodBoard } from '@/api/community';
import { Card, Row, Section, T, Toggle } from '@/components/ui';
import { formatAssessmentValue } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useUnits } from '@/lib/units';
import { space } from '@/theme';

/** Benchmark WOD bests of the members who share them. Off until you turn it on. */
export function WodBoardSection({ organisationId }: { organisationId: string }) {
  const { t } = useT();
  const units = useUnits();
  const board = useWodBoard(organisationId);
  const set = useSetWodBoard(organisationId);
  // An older API has no board: show nothing rather than an error.
  if (!board.data) return null;
  return (
    <Section title={t('a.wod.board')}>
      <Toggle label={t('a.wod.boardShare')} description={t('a.wod.boardShareNote')} value={board.data.shown} onChange={(show) => set.mutate(show, { onSuccess: () => void board.refetch() })} />
      {board.data.boards.length === 0 ? <T variant="small">{t('a.wod.boardEmpty')}</T> : null}
      {board.data.boards.map((b) => (
        <Card key={b.key} style={{ marginTop: space.sm }}>
          <T variant="heading">{b.category ? `${b.label} · ${t(`a.wod.cat.${b.category}`)}` : b.label}</T>
          {b.entries.map((e) => (
            <Row key={`${e.position}-${e.player.name}`} style={{ justifyContent: 'space-between', paddingVertical: space.xs }}>
              <T variant={e.isMe ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>{`${e.position}. ${e.player.name}`}</T>
              <T variant="bodyStrong">{formatAssessmentValue(e.value, b.unit, units)}</T>
            </Row>
          ))}
        </Card>
      ))}
    </Section>
  );
}
