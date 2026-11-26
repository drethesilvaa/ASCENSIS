import { useState } from 'react';
import { View } from 'react-native';
import { type PaidFeature, type StaffSubscription, useStaffSubscriptions } from '@/api/staff';
import { Async, Card, Field, Notice, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dateLocale, trMaybe } from '@/lib/i18n';

const date = (iso: string) => new Date(iso).toLocaleDateString(dateLocale());
const FEATURE_LABEL: Record<PaidFeature, string> = { coach: 'Coach', organisations: 'Organisations' };

/** One row per account, with the features it has. */
interface Subscriber { userId: string; email: string; name: string | null; rows: StaffSubscription[] }
function bySubscriber(rows: StaffSubscription[]): Subscriber[] {
  const map = new Map<string, Subscriber>();
  for (const r of rows) {
    const s = map.get(r.user.id) ?? { userId: r.user.id, email: r.user.email, name: r.user.profile?.displayName ?? null, rows: [] };
    s.rows.push(r);
    map.set(r.user.id, s);
  }
  return [...map.values()];
}

export default function StaffSubscriptions() {
  const [status, setStatus] = useState<'active' | 'all'>('active');
  const [feature, setFeature] = useState<'any' | PaidFeature>('any');
  const [search, setSearch] = useState('');
  const query = useStaffSubscriptions(status);

  return (
    <Screen title="Subscriptions" subtitle="Who has Coach and Organisations" back refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <Async query={query}>
        {(data) => {
          const q = search.trim().toLowerCase();
          const rows = data.subscriptions.filter((r) => (feature === 'any' || r.feature === feature) && (!q || r.user.email.toLowerCase().includes(q) || (r.user.profile?.displayName ?? '').toLowerCase().includes(q)));
          const subscribers = bySubscriber(rows);
          return (
            <>
              {!data.enforced ? <View style={{ marginBottom: space.lg }}><Notice tone="warning">Billing is not enforced yet, so everyone has access. This list shows only real store purchases and comped accounts.</Notice></View> : null}
              <Row gap={space.md} align="stretch">
                {(['coach', 'organisations'] as const).map((f) => (
                  <Card key={f} style={{ flex: 1 }}>
                    <T variant="tiny">{FEATURE_LABEL[f]}</T>
                    <T variant="title">{String(data.totals[f].total)}</T>
                    <T variant="tiny">{`${data.totals[f].store} paying · ${data.totals[f].comp} comped`}</T>
                  </Card>
                ))}
              </Row>

              <View style={{ height: space.lg }} />
              <Segmented value={status} onChange={setStatus} options={[{ value: 'active', label: 'Active' }, { value: 'all', label: 'Include expired' }]} />
              <View style={{ height: space.sm }} />
              <Segmented value={feature} onChange={setFeature} options={[{ value: 'any', label: 'All' }, { value: 'coach', label: 'Coach' }, { value: 'organisations', label: 'Organisations' }]} />
              <View style={{ height: space.md }} />
              <Field label="Search" value={search} onChangeText={setSearch} autoCapitalize="none" placeholder={trMaybe('Email or name')} />

              <Section title={`Accounts (${subscribers.length})`}>
                {subscribers.length ? subscribers.map((s) => (
                  <Card key={s.userId} style={{ marginBottom: space.md }}>
                    <T variant="heading">{s.name ?? s.email}</T>
                    {s.name ? <T variant="tiny">{s.email}</T> : null}
                    {s.rows.map((r) => (
                      <Row key={r.id} gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
                        <Pill label={FEATURE_LABEL[r.feature]} color={r.active ? colors.success : colors.textMuted} icon={r.active ? 'check' : undefined} />
                        <Pill label={r.source === 'store' ? 'Paying' : 'Comped'} />
                        <T variant="tiny" style={{ flex: 1 }}>
                          {[r.active ? null : 'Expired', `since ${date(r.createdAt)}`, r.expiresAt ? `${r.active ? 'renews/ends' : 'ended'} ${date(r.expiresAt)}` : 'no end date', r.source === 'comp' && r.reference ? `“${r.reference}”` : null].filter(Boolean).join(' · ')}
                        </T>
                      </Row>
                    ))}
                  </Card>
                )) : <Card><T variant="small" center>{status === 'active' ? 'No active subscriptions.' : 'No subscriptions yet.'}</T></Card>}
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
