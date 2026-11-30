import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, Alert, Modal, KeyboardAvoidingView,
  Platform, ScrollView, RefreshControl, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { useLang } from '../../context/LanguageContext';
import { getSupportRequests, createSupportRequest } from '../../services/supportService';
import Header      from '../../components/Header';
import Card        from '../../components/Card';
import StatusBadge from '../../components/StatusBadge';
import Button      from '../../components/Button';
import EmptyState  from '../../components/EmptyState';
import LoadingScreen from '../../components/LoadingScreen';

export default function InspectorSupportScreen() {
  const { t } = useLang();

  const [requests, setRequests]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]           = useState(null);
  const [showModal, setShowModal]   = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const result = await getSupportRequests();
      const list   = Array.isArray(result) ? result : result?.data ?? [];
      setRequests(list);
    } catch (err) {
      setError(err.message || t('error'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingScreen message={t('loading')} />;

  return (
    <View style={styles.container}>
      <Header
        title={t('supportTitle')}
        subtitle={t('supportSubtitle')}
        right={
          <TouchableOpacity style={styles.addBtn} onPress={() => setShowModal(true)}>
            <Ionicons name="add" size={18} color={colors.accent} />
            <Text style={styles.addLabel}>{t('newRequest')}</Text>
          </TouchableOpacity>
        }
      />

      {error ? (
        <EmptyState icon="wifi-outline" title={t('error')} subtitle={error} action={load} actionLabel={t('retry')} />
      ) : requests.length === 0 ? (
        <EmptyState icon="headset-outline" title={t('noRequests')} action={() => setShowModal(true)} actionLabel={t('newRequest')} />
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <SupportCard item={item} t={t} />
          )}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); load(true); }}
              tintColor={colors.accent}
            />
          }
        />
      )}

      <NewRequestModal
        visible={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={load}
        t={t}
      />
    </View>
  );
}

function SupportCard({ item, t, onResolve }) {
  const isOpen = item.status?.toUpperCase() === 'OPEN';
  return (
    <Card style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.cardTitleRow}>
          <Text style={styles.subject} numberOfLines={2}>{item.subject}</Text>
          <StatusBadge status={item.status?.toUpperCase()} />
        </View>
        {!!item.description && (
          <Text style={styles.desc} numberOfLines={3}>{item.description}</Text>
        )}
      </View>
      <View style={styles.cardBottom}>
        <Text style={styles.meta}>
          {t('createdAt')}: {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}
        </Text>
        {isOpen && onResolve && (
          <TouchableOpacity style={styles.resolveBtn} onPress={() => onResolve(item.id)}>
            <Ionicons name="checkmark-done-outline" size={14} color={colors.success} />
            <Text style={styles.resolveLabel}>{t('markResolved')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </Card>
  );
}

function NewRequestModal({ visible, onClose, onSubmit, t }) {
  const [subject, setSubject]       = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!subject.trim() || !description.trim()) {
      Alert.alert(t('error'), 'Please fill in subject and description.');
      return;
    }
    setSubmitting(true);
    try {
      await createSupportRequest(subject.trim(), description.trim());
      Alert.alert('✓', t('requestSubmitted'));
      setSubject('');
      setDescription('');
      onClose();
      await onSubmit(true);
    } catch (err) {
      Alert.alert(t('error'), err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modal}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{t('newRequest')}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Ionicons name="close" size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('subject')}</Text>
            <TextInput
              style={styles.textInput}
              placeholder={t('subjectPlaceholder')}
              placeholderTextColor={colors.textMuted}
              value={subject}
              onChangeText={setSubject}
              returnKeyType="next"
              maxLength={150}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('description')}</Text>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              placeholder={t('descPlaceholder')}
              placeholderTextColor={colors.textMuted}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
            />
          </View>
          <Button
            label={submitting ? t('submitting') : t('submitRequest')}
            onPress={handleSubmit}
            loading={submitting}
            variant="accent"
            size="lg"
            style={{ marginTop: 8 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgDark },

  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
  },
  addLabel: { color: colors.accent, fontSize: 12, fontWeight: '700' },

  list: { padding: 16, paddingBottom: 32 },

  card: { gap: 0, overflow: 'hidden' },
  cardTop: { padding: 14, gap: 8 },
  cardTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  subject: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.textPrimary, lineHeight: 20 },
  desc:    { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  cardBottom: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  meta: { fontSize: 11, color: colors.textMuted },
  resolveBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(16,185,129,0.10)',
    borderRadius: 7,
    paddingVertical: 4, paddingHorizontal: 8,
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)',
  },
  resolveLabel: { color: colors.success, fontSize: 11, fontWeight: '700' },

  // Modal
  modal: { flex: 1, backgroundColor: colors.bgDark },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  modalBody:  { padding: 20, gap: 16, paddingBottom: 40 },
  field:      { gap: 8 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  textInput: {
    backgroundColor: colors.bgInput,
    borderRadius: 12, borderWidth: 1, borderColor: colors.border,
    color: colors.textPrimary, fontSize: 14,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  textArea: { minHeight: 110, paddingTop: 12 },
});
