import { ENGINE_VERSION } from '@ascensis/engine';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { openWebPage } from '@/lib/openWebPage';
import { api, API_URL, errorMessage } from '@/api/client';
import { useApiMutation, useMe } from '@/api/hooks';
import { usePlansOnSale } from '@/components/billing/PaidGate';
import { useProOnSale } from '@/components/billing/ProPaywall';
import { Button, Card, EmptyState, Field, Icon, ListItem, Notice, Pill, Row, Screen, Section, Segmented, T, type IconName } from '@/components/ui';
import { useStaffCounts } from '@/api/staff';
import { removed, saved } from '@/lib/cycleHaptics';
import { CreatorCodeCard } from '@/components/game/CreatorCodeCard';
import { cycleOffered } from '@/components/cycle/CycleCards';
import { useAuth } from '@/stores/auth';
import { useOutbox } from '@/stores/outbox';
import { useTutorial } from '@/stores/tutorial';
import { colors, radius, setThemePreference, space, themePreference, type ThemePreference } from '@/theme';
import { getLocale, languagePreference, setLanguagePreference, t, tr, trMaybe, type LanguagePreference } from '@/lib/i18n';

/** Pages served by the API (privacy, terms, support), in the app's language. */
const webPage = (path: string) => `${API_URL}${path}${getLocale() === 'pt' ? '?lang=pt' : ''}`;

/** A setting the search can find. `where` is the screen it lives on, shown under the title. */
interface SettingEntry {
  id: string;
  title: string;
  where: string;
  icon: IconName;
  /** Other words people use for it. */
  keywords?: string;
  staff?: boolean;
  go: () => void;
}

const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Every setting a person might look for, including the ones inside the
 * sub-screens, so "units" or "cheers" lands on the right screen in one tap.
 */
function settingsIndex(actions: { theme: () => void; email: () => void; password: () => void; signOut: () => void; deleteAccount: () => void; tutorial: () => void }): SettingEntry[] {
  const go = (path: Parameters<typeof router.push>[0]) => () => router.push(path);
  const web = (path: string) => () => void openWebPage(webPage(path));
  const health = Platform.OS === 'android' ? 'Health Connect' : 'Apple Health';
  return [
    { id: 'profile', title: 'Profile and disciplines', where: 'You', icon: 'helm', keywords: 'name character photo picture avatar birth year age height bodyweight weight sex experience sports disciplines email', go: go('/profile/edit') },
    { id: 'training', title: 'Training preferences', where: 'You', icon: 'ruler', keywords: 'rest days', go: go('/training-preferences') },
    { id: 'units', title: 'Units', where: 'Training preferences', icon: 'ruler', keywords: 'metric imperial kg lb kilograms pounds km miles metres yards pool length distance weight', go: go('/training-preferences') },
    { id: 'sleep', title: 'Sleep target', where: 'Training preferences', icon: 'moon', keywords: 'hours night shift work', go: go('/training-preferences') },
    { id: 'bodyweight', title: 'Hide bodyweight views', where: 'Training preferences', icon: 'ruler', keywords: 'weight scale weigh-in history', go: go('/training-preferences') },
    { id: 'cycle', title: 'Cycle tracking', where: 'Training preferences', icon: 'leaf', keywords: 'cycle period menstruation pms symptoms cramps ciclo menstruação', go: go('/training-preferences') },
    { id: 'pause', title: 'Pause', where: 'Training preferences', icon: 'anchor', keywords: 'time out injury illness pregnancy postpartum holiday break hold progress', go: go('/pause') },
    { id: 'adaptive', title: 'Adaptive athlete', where: 'Training preferences', icon: 'ruler', keywords: 'wheelchair seated para disability handcycling boccia', go: go('/training-preferences') },
    { id: 'age', title: 'Age grading', where: 'Training preferences', icon: 'ruler', keywords: 'age masters veteran older', go: go('/training-preferences') },
    { id: 'troubleshoot', title: 'Something not working?', where: 'Help', icon: 'warning', keywords: 'troubleshoot problem help bug missing workout activity not showing sync broken permissions support contact version', go: go('/settings/troubleshoot') },
    { id: 'health', title: 'Health data', where: 'You', icon: 'link', keywords: `${health} ${Platform.OS === 'ios' ? 'apple watch iphone' : 'google fit samsung xiaomi huawei amazfit pixel oneplus polar phone'} watch garmin sync import steps sleep heart routes`, go: go('/settings/integrations') },
    { id: 'notifications', title: 'Notifications', where: 'You', icon: 'bell', keywords: 'push alerts inbox reminders sound quests challenges rivalries milestones achievements', go: go('/settings/notifications') },
    { id: 'cheers', title: 'Cheer notifications', where: 'Notifications', icon: 'bell', keywords: 'guild cheer', go: go('/settings/notifications') },
    { id: 'reminders', title: 'Reminders', where: 'Notifications', icon: 'bell', keywords: 'nudge daily reminder', go: go('/settings/notifications') },
    { id: 'privacy', title: 'Privacy', where: 'You', icon: 'lock', keywords: 'visibility search public private hide', go: go('/settings/privacy') },
    { id: 'leaderboards', title: 'Appear on leaderboards and in search', where: 'Privacy', icon: 'lock', keywords: 'ranking visible hidden find me', go: go('/settings/privacy') },
    { id: 'sharing', title: 'What friends can see', where: 'Privacy', icon: 'lock', keywords: 'share recent activities personal records achievements evolutions journey summary route maps event photos age bracket', go: go('/settings/privacy') },
    { id: 'guild-feed', title: 'Show my workouts to my guilds', where: 'Privacy', icon: 'lock', keywords: 'guild feed kudos', go: go('/settings/privacy') },
    { id: 'guild-cheers', title: 'Let guild mates cheer me on', where: 'Privacy', icon: 'lock', keywords: 'guild cheers', go: go('/settings/privacy') },
    { id: 'analytics', title: 'Share usage analytics', where: 'Privacy', icon: 'lock', keywords: 'tracking telemetry', go: go('/settings/privacy') },
    { id: 'blocked', title: 'Blocked and muted', where: 'Privacy', icon: 'lock', keywords: 'block mute unblock unmute people', go: go('/settings/blocked') },
    { id: 'reviews', title: 'Result reviews', where: 'You', icon: 'flag', keywords: 'held proof verification video evidence', go: go('/reviews') },
    { id: 'import', title: 'Import workout history', where: 'You', icon: 'refresh', keywords: 'fitnotes hevy strong csv transfer', go: go('/settings/import') },
    { id: 'data', title: 'Your data', where: 'You', icon: 'scroll', keywords: 'export download backup gdpr copy', go: go('/settings/data') },
    { id: 'plans', title: 'Plans', where: 'You', icon: 'star', keywords: 'subscription billing payment coach organisations purchase restore upgrade pro lifetime', go: go('/plans') },
    { id: 'creator', title: 'Creator code', where: 'You', icon: 'star', keywords: 'influencer referral code club', go: go('/organisations') },
    { id: 'language', title: 'App language', where: 'Appearance', icon: 'info', keywords: 'language idioma língua portuguese português english inglês', go: actions.theme },
    { id: 'theme', title: 'Theme', where: 'Appearance', icon: 'sun', keywords: 'dark mode light mode appearance colours system', go: actions.theme },
    { id: 'tutorial', title: 'App introduction', where: 'Help', icon: 'info', keywords: 'tutorial tour how to start', go: actions.tutorial },
    { id: 'guide', title: 'How Ascensis works', where: 'Help', icon: 'scroll', keywords: 'guide tutorial explain power confidence xp quests pause', go: go('/settings/guide') },
    { id: 'support', title: 'Help and support', where: 'Help', icon: 'info', keywords: 'contact faq questions problem bug email', go: web('/support') },
    { id: 'privacy-policy', title: 'Privacy policy', where: 'Help', icon: 'scroll', keywords: 'legal', go: web('/privacy') },
    { id: 'terms', title: 'Terms of use', where: 'Help', icon: 'scroll', keywords: 'legal conditions rules', go: web('/terms') },
    { id: 'email', title: 'Change email', where: 'Account', icon: 'mail', keywords: 'login security address account', go: actions.email },
    { id: 'password', title: 'Change password', where: 'Account', icon: 'lock', keywords: 'login security', go: actions.password },
    { id: 'sign-out', title: 'Sign out', where: 'Account', icon: 'close', keywords: 'log out logout leave', go: actions.signOut },
    { id: 'delete', title: 'Delete account', where: 'Account', icon: 'trash', keywords: 'remove close erase', go: actions.deleteAccount },
    { id: 'staff-reviews', title: 'Review queue', where: 'Staff', icon: 'warning', staff: true, go: go('/staff/reviews') },
    { id: 'staff-reports', title: 'Reports', where: 'Staff', icon: 'flag', keywords: 'report harassment spam abuse moderation', staff: true, go: go('/staff/reports') },
    { id: 'staff-verification', title: 'Result verification', where: 'Staff', icon: 'check', staff: true, go: go('/staff/verification') },
    { id: 'staff-content', title: 'World content', where: 'Staff', icon: 'scroll', keywords: 'quests lore heroes realms', staff: true, go: go('/staff/content') },
    { id: 'staff-challenges', title: 'Community challenge', where: 'Staff', icon: 'trophy', staff: true, go: go('/staff/challenges') },
    { id: 'staff-features', title: 'Feature switches', where: 'Staff', icon: 'warning', keywords: 'disable coaching organisations kill switch maintenance', staff: true, go: go('/staff/features') },
    { id: 'staff-organisations', title: 'Organisations', where: 'Staff', icon: 'crest', keywords: 'delete club organisation', staff: true, go: go('/staff/organisations') },
    { id: 'staff-scheduler', title: 'Scheduler', where: 'Staff', icon: 'refresh', staff: true, go: go('/staff/scheduler') },
    { id: 'staff-subscriptions', title: 'Subscriptions', where: 'Staff', icon: 'crest', keywords: 'coach organisations paid billing subscribers', staff: true, go: go('/staff/subscriptions') },
    { id: 'staff-creators', title: 'Creators', where: 'Staff', icon: 'star', keywords: 'influencer codes', staff: true, go: go('/staff/creators') },
  ];
}

/** Every word typed must appear somewhere in the entry; titles that start with the query come first. */
function searchSettings(entries: SettingEntry[], query: string): SettingEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return entries
    .map((e) => {
      // Search both the English and the translated words, so either language finds the setting.
      const title = fold(tr(e.title));
      const haystack = `${title} ${fold(e.title)} ${fold(tr(e.where))} ${fold(e.where)} ${fold(tr(e.keywords ?? ''))} ${fold(e.keywords ?? '')}`;
      if (!words.every((w) => haystack.includes(w))) return null;
      const score = title.startsWith(words[0]!) ? 0 : words.every((w) => title.includes(w)) ? 1 : 2;
      return { e, score };
    })
    .filter((r): r is { e: SettingEntry; score: number } => r !== null)
    .sort((a, b) => a.score - b.score)
    .map((r) => r.e);
}

export default function Settings() {
  const me = useMe();
  const signOut = useAuth((s) => s.signOut);
  const outbox = useOutbox();
  const proOnSale = useProOnSale();
  const professionalOnSale = usePlansOnSale();
  const plansOnSale = professionalOnSale || proOnSale;
  const showTutorial = useTutorial((s) => s.show);
  const changePassword = useApiMutation<{ currentPassword: string; newPassword: string }>((body) => ({ path: '/auth/change-password', method: 'POST', body }));

  const [theme, setTheme] = useState<ThemePreference>(themePreference);
  const [language, setLanguage] = useState<LanguagePreference>(languagePreference);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [query, setQuery] = useState('');
  const [emailing, setEmailing] = useState(false);

  const index = useMemo(() => settingsIndex({
    // Settings on this screen open in place once the search is cleared.
    theme: () => setQuery(''),
    email: () => { setQuery(''); setChanging(false); setEmailing(true); },
    password: () => { setQuery(''); setEmailing(false); setChanging(true); },
    signOut: () => void signOut(),
    deleteAccount: () => { setQuery(''); setDeleting(true); },
    tutorial: showTutorial,
  }), [signOut, showTutorial]);
  const staffCounts = useStaffCounts(me.data?.role === 'ADMIN');
  const searching = query.trim().length > 0;
  const results = searchSettings(index.filter((e) => (!e.staff || me.data?.role === 'ADMIN') && (e.id !== 'plans' || plansOnSale) && (e.id !== 'cycle' || cycleOffered(me.data?.profile.sex))), query);

  const deleteAccount = async () => {
    setDeleteError(null);
    try {
      await api('/me', { method: 'DELETE', body: { password } });
      await signOut();
    } catch (e) {
      setDeleteError(errorMessage(e));
    }
  };

  return (
    <Screen title="Settings" back>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingHorizontal: space.md, marginBottom: space.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.surfaceRaised }}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={trMaybe('Search settings')}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.gold}
          accessibilityLabel={trMaybe('Search settings')}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          onSubmitEditing={() => { const first = results[0]; if (first && first.id !== 'sign-out' && first.id !== 'delete') first.go(); }}
          clearButtonMode="never"
          style={{ flex: 1, color: colors.text, fontSize: 16, paddingVertical: space.sm, textAlignVertical: 'center' }}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel={trMaybe('Clear search')} hitSlop={12}>
            <Icon name="close" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {searching ? (
        results.length ? (
          <Card style={{ paddingVertical: space.xs }}>
            {results.map((e) => <ListItem key={e.id} icon={e.icon} title={e.title} detail={e.where} destructive={e.id === 'delete'} onPress={e.go} />)}
          </Card>
        ) : (
          <EmptyState icon="search" title="No setting matches" body={`Nothing found for “${query.trim()}”. Try another word, like “units”, “dark mode” or “export”.`} />
        )
      ) : (
      <>
      <Section title="You" style={{ marginTop: 0 }}>
        <Card style={{ paddingVertical: space.xs }}>
          <ListItem icon="helm" title="Profile and disciplines" detail={me.data ? `${me.data.profile.displayName} · ${me.data.email}` : undefined} onPress={() => router.push('/profile/edit')} />
          <ListItem icon="ruler" title="Training preferences" detail="Units, rest days and pauses" onPress={() => router.push('/training-preferences')} />
          <ListItem icon="link" title="Health data" detail={Platform.OS === 'ios' ? 'Apple Health' : Platform.OS === 'android' ? 'Health Connect' : 'Apple Health and Health Connect'} onPress={() => router.push('/settings/integrations')} />
          <ListItem icon="bell" title="Notifications" detail="Push alerts and in-app updates" onPress={() => router.push('/settings/notifications')} />
          <ListItem icon="lock" title="Privacy" detail="Visibility and search settings" onPress={() => router.push('/settings/privacy')} />
          <ListItem icon="flag" title="Result reviews" detail="Held results and the proof you sent" onPress={() => router.push('/reviews')} />
          <ListItem icon="refresh" title="Import workout history" detail="From FitNotes, Hevy or Strong" onPress={() => router.push('/settings/import')} />
          <ListItem icon="scroll" title="Your data" detail="Import or export your Ascensis data" onPress={() => router.push('/settings/data')} />
          {proOnSale ? <ListItem icon="star" title={t('pro.card.title')} detail={t('pro.settings.detail')} onPress={() => router.push('/pro')} /> : null}
          {plansOnSale ? <ListItem icon="star" title="Plans" detail={proOnSale && professionalOnSale ? 'Pro, Coach and Organisations' : proOnSale ? 'Ascensis Pro' : 'Coach and Organisations subscriptions'} onPress={() => router.push('/plans')} /> : null}
        </Card>
        <CreatorCodeCard />
      </Section>

      {me.data?.role === 'ADMIN' ? (
        <Section title="Staff">
          <Card style={{ paddingVertical: space.xs }}>
            <ListItem icon="warning" title="Review queue" detail="Review requests, proof and coach checks" right={<Waiting count={staffCounts.data?.reviews} />} onPress={() => router.push('/staff/reviews')} />
            <ListItem icon="check" title="Result verification" detail="Flagged results, activities and milestones" right={<Waiting count={staffCounts.data?.verification} />} onPress={() => router.push('/staff/verification')} />
            <ListItem icon="flag" title="Reports" detail="Users reported by other users" right={<Waiting count={staffCounts.data?.reports} />} onPress={() => router.push('/staff/reports')} />
            <ListItem icon="scroll" title="World content" detail="Quests, lore, heroes and realms" onPress={() => router.push('/staff/content')} />
            <ListItem icon="trophy" title="Community challenge" detail="Create an event open to everyone" onPress={() => router.push('/staff/challenges')} />
            <ListItem icon="warning" title="Feature switches" detail="Pause Coaching, Organisations and more for everyone" onPress={() => router.push('/staff/features')} />
            <ListItem icon="crest" title="Organisations" detail="Review and delete clubs and organisations" onPress={() => router.push('/staff/organisations')} />
            <ListItem icon="refresh" title="Scheduler" detail="Refresh all progression now" onPress={() => router.push('/staff/scheduler')} />
            <ListItem icon="crest" title="Subscriptions" detail="Who pays for Coach and Organisations" onPress={() => router.push('/staff/subscriptions')} />
            <ListItem icon="star" title="Creators" detail="Influencer codes, results and report links" onPress={() => router.push('/staff/creators')} />
          </Card>
        </Section>
      ) : null}

      <Section title="Help">
        <Card style={{ paddingVertical: space.xs }}>
          <ListItem icon="info" title="App introduction" detail="See the first steps again" onPress={showTutorial} />
          <ListItem icon="scroll" title="How Ascensis works" detail="The full guide: your numbers, quests, tests and more" onPress={() => router.push('/settings/guide')} />
          <ListItem icon="warning" title="Something not working?" detail="Missing workouts, sync and permissions" onPress={() => router.push('/settings/troubleshoot')} />
          <ListItem icon="info" title="Help and support" detail="Common questions and how to contact us" onPress={() => void openWebPage(webPage('/support'))} />
          <ListItem icon="scroll" title="Privacy policy" detail="What we collect and why" onPress={() => void openWebPage(webPage('/privacy'))} />
          <ListItem icon="scroll" title="Terms of use" detail="The rules for using Ascensis" onPress={() => void openWebPage(webPage('/terms'))} />
        </Card>
      </Section>

      <Section title="Appearance">
        <Card style={{ marginBottom: space.md }}>
          <T variant="heading" style={{ marginBottom: space.sm }}>App language</T>
          <Segmented<LanguagePreference>
            value={language}
            onChange={(value) => {
              setLanguage(value);
              void setLanguagePreference(value);
            }}
            options={[{ value: 'system', label: 'Phone' }, { value: 'en', label: 'English' }, { value: 'pt', label: 'Português' }]}
          />
          <T variant="tiny" style={{ marginTop: space.sm }}>Phone uses your phone’s language: Portuguese when it is set to Portuguese, English otherwise. The app restarts in the language you choose.</T>
        </Card>
        <Card>
          <T variant="heading" style={{ marginBottom: space.sm }}>Theme</T>
          <Segmented<ThemePreference>
            value={theme}
            onChange={(value) => {
              setTheme(value);
              void setThemePreference(value);
            }}
            options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
          />
          <T variant="tiny" style={{ marginTop: space.sm }}>System follows your phone’s light or dark mode. The app redraws itself when the theme changes.</T>
        </Card>
      </Section>

      {outbox.items.length > 0 ? (
        <Section title="Waiting to sync">
          <Card>
            <T variant="small" style={{ marginBottom: space.sm }}>{outbox.items.length} {outbox.items.length === 1 ? 'change' : 'changes'} saved offline{outbox.items.some((i) => i.label) ? `: ${[...new Set(outbox.items.map((i) => i.label ?? 'New activity'))].join(', ')}` : ''}.</T>
            {outbox.items.filter((i) => i.rejection).map((i) => (
              <Notice key={i.localId} tone="danger" title={`Could not be recorded: ${i.label ?? String(i.body?.typeKey ?? "an activity")}`}>
                <View>
                  <T variant="small" color={colors.text}>{i.rejection}</T>
                  <Button label="Discard" variant="ghost" small onPress={() => void outbox.remove(i.localId)} style={{ alignSelf: 'flex-start' }} />
                </View>
              </Notice>
            ))}
            <Button label="Send now" variant="secondary" small loading={outbox.flushing} onPress={() => void outbox.flush()} style={{ alignSelf: 'flex-start' }} />
          </Card>
        </Section>
      ) : null}

      <Section title="Account">
        <Card>
          {emailing ? (
            <ChangeEmail current={me.data?.email} onClose={() => setEmailing(false)} />
          ) : changing ? (
            <>
              {changePassword.error ? <Notice tone="danger">{errorMessage(changePassword.error)}</Notice> : null}
              <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
              <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint="At least 10 characters. Other devices are signed out." />
              <Row>
                <Button label="Cancel" variant="ghost" onPress={() => setChanging(false)} style={{ flex: 1 }} />
                <Button label="Change" loading={changePassword.isPending} disabled={!current || next.length < 10} onPress={() => changePassword.mutate({ currentPassword: current, newPassword: next }, { onSuccess: () => void signOut() })} style={{ flex: 1 }} />
              </Row>
            </>
          ) : (
            <>
              <ListItem icon="mail" title="Change email" onPress={() => setEmailing(true)} />
              <ListItem icon="lock" title="Change password" onPress={() => setChanging(true)} />
              <ListItem icon="close" title="Sign out" onPress={() => void signOut()} />
            </>
          )}
        </Card>

        <Card style={{ marginTop: space.md }} accent={deleting ? colors.danger : undefined}>
          {deleting ? (
            <>
              <T variant="heading" color={colors.danger}>Delete account</T>
              <T variant="small" style={{ marginVertical: space.sm }}>This permanently deletes your account, your character and every activity, result and record attached to it. It cannot be undone. Export your data first if you want a copy.</T>
              {deleteError ? <Notice tone="danger">{deleteError}</Notice> : null}
              <Field label="Confirm with your password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
              <Row>
                <Button label="Cancel" variant="ghost" onPress={() => { setDeleting(false); setPassword(''); }} style={{ flex: 1 }} />
                <Button label="Delete everything" variant="danger" disabled={!password} onPress={() => void deleteAccount()} style={{ flex: 1 }} />
              </Row>
            </>
          ) : (
            <ListItem icon="trash" title="Delete account" destructive onPress={() => setDeleting(true)} />
          )}
        </Card>
      </Section>

      </>
      )}

      <T variant="tiny" center style={{ marginTop: space.xl }}>Ascensis · rules v{ENGINE_VERSION}</T>
      <T variant="tiny" center>{API_URL}</T>
    </Screen>
  );
}

/**
 * The address only changes once the link sent to the new one is confirmed, in the browser.
 * That signs every device out, so this screen just says what to do next.
 */
function ChangeEmail({ current, onClose }: { current?: string; onClose: () => void }) {
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const pending = useQuery({ queryKey: ['email-change'], queryFn: () => api<{ newEmail: string | null }>('/auth/change-email') });
  const request = useApiMutation<{ newEmail: string; currentPassword: string }, { sent: boolean }>((body) => ({ path: '/auth/change-email', method: 'POST', body }));
  const cancel = useApiMutation<void>(() => ({ path: '/auth/change-email', method: 'DELETE' }));
  const waiting = pending.data?.newEmail;
  const error = request.error ?? cancel.error;

  return (
    <>
      <T variant="heading" style={{ marginBottom: space.sm }}>Change email</T>
      {current ? <T variant="small" style={{ marginBottom: space.md }}>{`Current email: ${current}`}</T> : null}
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      {waiting ? (
        <>
          <Notice tone="success">{`Waiting for you to confirm ${waiting}. Open the link we sent there. Then sign in with the new email.`}</Notice>
          <Row>
            <Button label="Close" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Button label="Cancel change" variant="secondary" loading={cancel.isPending} onPress={() => cancel.mutate(undefined, { onSuccess: () => { removed(); request.reset(); void pending.refetch(); } })} style={{ flex: 1 }} />
          </Row>
        </>
      ) : (
        <>
          {request.data && !request.data.sent ? <Notice tone="danger">We could not send the email. Try again later.</Notice> : null}
          <Field label="New email" value={newEmail} onChangeText={setNewEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
          <Field label="Current password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" hint="We send a link to the new address. Your email changes once you open it and confirm." />
          <Row>
            <Button label="Cancel" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Button
              label="Send link"
              loading={request.isPending}
              disabled={!newEmail.includes('@') || !password}
              onPress={() => request.mutate({ newEmail: newEmail.trim(), currentPassword: password }, { onSuccess: (r) => { if (!r.sent) return; saved(); setPassword(''); void pending.refetch(); } })}
              style={{ flex: 1 }}
            />
          </Row>
        </>
      )}
    </>
  );
}

/** How many items wait in a staff queue (snoozed ones left out), beside the chevron. */
function Waiting({ count }: { count?: number }) {
  return (
    <Row gap={space.xs}>
      {count ? <Pill label={String(count)} color={colors.warning} /> : null}
      <Icon name="chevronRight" size={16} color={colors.textFaint} />
    </Row>
  );
}
