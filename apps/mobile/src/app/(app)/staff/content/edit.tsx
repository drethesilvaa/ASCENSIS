import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { type ContentKind, useRetireContent, useSaveContent, useStaffContent } from '@/api/staff';
import { Async, Button, Chip, Field, Notice, Screen, T, Toggle } from '@/components/ui';
import { contentKind, toBody, toForm, type FieldSpec } from '@/lib/staffContent';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const KEY = /^[a-z0-9_]{3,60}$/;
const multiline = { multiline: true, style: { minHeight: 96, paddingTop: space.md, textAlignVertical: 'top' as const } };
const code = { ...multiline, autoCapitalize: 'none' as const, autoCorrect: false, style: { ...multiline.style, fontFamily: 'Menlo', fontSize: 13 } };

export default function EditContent() {
  const params = useLocalSearchParams<{ kind: string; contentKey?: string }>();
  const kind = typeof params.kind === 'string' ? params.kind : undefined;
  const key = typeof params.contentKey === 'string' ? params.contentKey : undefined;
  const spec = contentKind(kind);
  const list = useStaffContent((spec?.kind ?? 'quests') as ContentKind);
  if (!spec) return <Screen title="Unknown content" back><Notice tone="danger">This kind of content does not exist.</Notice></Screen>;
  if (!key) return <Editor kind={spec.kind} />;
  return (
    <Async query={list}>
      {(data) => {
        const row = data[spec.listKey]?.find((r) => r.key === key);
        return row ? <Editor kind={spec.kind} row={row} /> : <Screen title="Not found" back><Notice tone="danger">{`No ${spec.singular} with the key ${key}.`}</Notice></Screen>;
      }}
    </Async>
  );
}

function Editor({ kind, row }: { kind: ContentKind; row?: Record<string, unknown> & { key: string; active: boolean } }) {
  const spec = contentKind(kind)!;
  const save = useSaveContent(kind);
  const retire = useRetireContent(kind);
  const [key, setKey] = useState(row?.key ?? '');
  const [form, setForm] = useState(() => toForm(spec.fields, row));
  const [local, setLocal] = useState<{ error: string; field: string } | null>(null);
  const apiError = save.error instanceof ApiError ? save.error : null;
  const set = (name: string, value: string | boolean) => setForm((f) => ({ ...f, [name]: value }));

  const submit = () => {
    setLocal(null);
    if (!KEY.test(key)) return setLocal({ error: 'The key uses 3 to 60 lowercase letters, digits and underscores.', field: 'key' });
    const parsed = toBody(spec.fields, form);
    if ('error' in parsed) return setLocal(parsed);
    save.mutate({ key, body: parsed.body }, { onSuccess: () => router.back() });
  };

  const errorFor = (name: string) => (local?.field === name ? local.error : apiError?.issueFor(name));
  const input = (f: FieldSpec) => {
    const value = form[f.name];
    if (f.type === 'bool') return <Toggle key={f.name} label={f.label} description={f.hint} value={Boolean(value)} onChange={(v) => set(f.name, v)} />;
    if (f.type === 'enum') {
      return (
        <View key={f.name} style={{ marginBottom: space.lg }}>
          <T variant="label" style={{ marginBottom: space.sm }}>{f.label}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {f.options.map((o) => <Chip key={o} label={o} selected={value === o} onPress={() => set(f.name, o)} />)}
          </View>
        </View>
      );
    }
    const extra = f.type === 'json' ? code : f.type === 'multiline' ? multiline : {};
    const hint = f.type === 'json' ? [f.hint, `Example: ${JSON.stringify(f.example)}`].filter(Boolean).join(' ') : f.hint;
    return <Field key={f.name} label={f.label} value={String(value)} onChangeText={(v) => set(f.name, v)} keyboardType={f.type === 'number' ? 'numeric' : 'default'} hint={hint} error={errorFor(f.name)} {...extra} />;
  };

  return (
    <Screen
      title={row ? `Edit ${spec.singular}` : `New ${spec.singular}`}
      subtitle={row ? row.key : undefined}
      back
      footer={<Button label={row ? 'Save changes' : `Create ${spec.singular}`} loading={save.isPending} onPress={submit} />}>
      {save.error ? (
        <Notice tone="danger" title={errorMessage(save.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : 'Nothing was saved.'}</Notice>
      ) : null}
      {row && !row.active ? <Notice tone="warning">This entry is retired. Turn on Active and save to bring it back.</Notice> : null}

      {row ? null : <Field label="Key" value={key} onChangeText={(v) => setKey(v.toLowerCase())} autoCapitalize="none" autoCorrect={false} placeholder={trMaybe('first_snow_trial')} hint="Permanent id. Lowercase letters, digits and underscores. Saving with an existing key overwrites that entry." error={errorFor('key')} />}
      {spec.fields.map(input)}

      {row?.active ? (
        <View style={{ marginTop: space.lg }}>
          {retire.error ? <Notice tone="danger">{errorMessage(retire.error)}</Notice> : null}
          <Button label={`Retire ${spec.singular}`} variant="danger" small loading={retire.isPending} onPress={() => retire.mutate(row.key, { onSuccess: () => router.back() })} style={{ alignSelf: 'flex-start' }} />
          <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>Hides it from athletes. Progress and history that refer to it are kept.</T>
        </View>
      ) : null}
    </Screen>
  );
}
