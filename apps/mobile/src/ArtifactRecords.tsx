import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { type RecordEditor, changeName, recordSummary, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { share } from './Save'
import { Glyph } from './icons'
import { useAppearance, useTheme } from './theme'

/** Outside the WebView, so the design cannot press Save, change the controls, or see a draft. */
export function ArtifactRecords({ editor: e }: { editor: RecordEditor }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const { entry, collection, panel, open } = e
  const listing = panel === 'list' || panel === 'history' || panel === 'backup'
  const deleting = panel === 'erase' || panel === 'remove'
  const close = () => open()
  const back = () => open(panel === 'remove' ? 'edit' : 'list')
  const input = [styles.input, { backgroundColor: theme.groupCard, color: theme.text }]
  const button = (text: string, press: () => void, mode: 'plain' | 'main' | 'danger' | 'delete' = 'plain', disabled = false) => (
    <Pressable key={text} accessibilityRole="button" disabled={disabled || e.busy} onPress={press}
      style={({ pressed }) => [styles.button, { opacity: disabled || e.busy || pressed ? 0.45 : 1,
        backgroundColor: mode === 'main' ? theme.primary : mode === 'delete' ? theme.err : theme.groupCard }]}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: mode === 'main' ? theme.onPrimary : mode === 'danger' ? theme.err : mode === 'delete' ? theme.bg : theme.accent }}>{text}</Text>
    </Pressable>
  )
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: theme.group }}>
        <View style={[styles.line, styles.head, { borderBottomColor: theme.border }]}>
          <Text accessibilityRole="header" style={{ flex: 1, color: theme.text, fontSize: 22, fontWeight: '700' }}>{e.title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={10} onPress={close} style={[styles.close, { backgroundColor: theme.bubble }]}>
            <Glyph name="x" size={16} color={theme.text} />
          </Pressable>
        </View>
        <ScrollView key={panel} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={styles.body}>
          <View style={styles.line}>
            <Glyph name="lock" size={15} color={theme.muted} />
            <Text style={{ color: theme.muted, flex: 1 }}>{e.pageTitle} · {collection.label}</Text>
          </View>
          {listing && <>
            {e.books.length > 1 && <View style={styles.line}>{e.books.map(c =>
              button(c.label, () => e.choose(c.name), c === collection ? 'main' : 'plain'))}</View>}
            <View style={styles.line}>
              {button(panel === 'list' ? t('History') : t('Records'), () => open(panel === 'list' ? 'history' : 'list'))}
              {panel !== 'backup' && button(t('Export'), () => open('export'))}
              <View style={{ flex: 1 }} />
              {panel !== 'backup' && button(t('New entry'), e.add, 'main')}
            </View>
            {panel === 'history' && e.backups.length > 0 && <View style={styles.line}>
              <Text style={{ color: theme.muted }}>{t('Backups')}</Text>
              {e.backups.map(date => button(date, () => e.recover(date), 'plain', !e.connected))}
            </View>}
            {panel === 'backup' && <Text style={{ color: theme.muted }}>{e.date} · {t('Choose an entry to review and restore.')}</Text>}
            {panel !== 'history' ? <>
              <TextInput value={e.query} onChangeText={e.search} placeholder={t('Search entries')} placeholderTextColor={theme.faint} style={input} />
              <View style={[styles.group, { backgroundColor: theme.groupCard }]}>
                {e.rows.map((r, i) => <Pressable key={r.id} accessibilityRole="button" onPress={() => panel === 'backup' ? e.restore(r) : e.edit(r)} style={[styles.item, { borderColor: theme.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
                  <Text style={{ color: theme.text, flex: 1, fontSize: 16, lineHeight: 22 }}>{recordSummary(r)}</Text>
                  <Glyph name="chevron" color={theme.faint} size={16} />
                </Pressable>)}
                {!e.rows.length && <Text style={{ color: theme.muted, padding: 18 }}>{e.query ? t('No matching entries') : t('No entries yet')}</Text>}
                {!!e.more && button(t('Show more'), e.more)}
              </View>
            </> : <>
              {e.changes.map((c, i) => <View key={i} style={[styles.group, { paddingVertical: 16, gap: 8, backgroundColor: theme.groupCard }]}>
                <Text style={{ color: theme.muted }}>{changeName(c)} · {when(c.at)}</Text>
                <Text style={{ color: theme.text, fontSize: 16 }}>{recordSummary(c.before ?? c.after!)}{c.before && c.after ? ' → ' + recordSummary(c.after) : ''}</Text>
                {!!c.before && button(t('Restore'), () => e.restore(c.before!))}
              </View>)}
              {!e.changes.length && <Text style={{ color: theme.muted }}>{t('No changes yet')}</Text>}
            </>}
            {panel === 'list' && button(t('Delete artifact'), () => open('erase'), 'danger')}
          </>}
          {panel === 'edit' && entry && collection.fields.map(f => {
            const value = entry.values[f.name] ?? ''
            return <View style={{ gap: 7 }} key={f.name}>
              <Text style={{ color: theme.muted, fontSize: 14, fontWeight: '500' }}>{f.label}{f.optional && ' · ' + t('Optional')}</Text>
              {f.type === 'boolean' ? <Switch accessibilityLabel={f.label} value={value === true} onValueChange={v => e.set(f.name, v)} />
                : f.type === 'choice' ? <View style={styles.line}>
                    {f.options?.map(o => button(o, () => e.set(f.name, o === value && f.optional ? '' : o), o === value ? 'main' : 'plain'))}
                  </View>
                : f.type === 'date' && !f.optional && Number.isFinite(Date.parse(String(value) + 'T12:00:00')) ?
                  <DateTimePicker accessibilityLabel={f.label} mode="date" display="compact" themeVariant={appearance} value={new Date(String(value) + 'T12:00:00')}
                    onValueChange={(_, d) => e.set(f.name, new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10))} />
                : <TextInput accessibilityLabel={f.label} value={String(value)} onChangeText={v => e.set(f.name, v)} maxLength={2048} style={input}
                    placeholder={f.type === 'date' ? 'YYYY-MM-DD' : f.type === 'number' ? '0.00' : f.label} placeholderTextColor={theme.faint}
                    keyboardType={f.type === 'number' ? 'numbers-and-punctuation' : 'default'} />}
            </View>
          })}
          {panel === 'export' && <>
            <Text style={{ color: theme.text, fontSize: 16 }}>{t('Export all entries in this collection. The file will be unencrypted.')}</Text>
            {(['csv', 'json'] as const).map(f => button(f.toUpperCase(), () => void share([e.file(f)])))}
          </>}
          {panel === 'erase' && <Text style={{ color: theme.text, fontSize: 17, lineHeight: 24 }}>{t('This permanently deletes the artifact, all its entries, history and local backups.')}</Text>}
          {!!e.removing && <Text style={{ color: theme.text, fontSize: 17 }}>{recordSummary(e.removing)}</Text>}
          {!!e.error && <Text accessibilityRole="alert" style={{ color: theme.err }}>{e.error}</Text>}
          {panel === 'edit' && button(t('Save entry'), e.save, 'main', !e.ready)}
          {panel === 'edit' && !entry?.restoring && !!entry?.id && button(t('Delete'), () => open('remove'), 'danger')}
          {deleting && button(t('Delete'), e.save, 'delete', !e.connected || !!e.error)}
          {(deleting || panel === 'export') && button(panel === 'export' ? t('Back') : t('Cancel'), back)}
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  head: { padding: 20, borderBottomWidth: StyleSheet.hairlineWidth },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 20, gap: 18, paddingBottom: 52 },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 9 },
  input: { paddingHorizontal: 15, paddingVertical: 14, fontSize: 17, borderRadius: 13 },
  button: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  group: { paddingHorizontal: 16, borderRadius: 16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 16 },
})
