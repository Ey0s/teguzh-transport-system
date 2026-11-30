import React from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CircleAlert } from 'lucide-react-native';
import { colors } from '../theme/colors';

export function PassengerScreen({ children, scroll = true, contentStyle }) {
  const content = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.content, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.fill, contentStyle]}>{children}</View>
  );

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>{content}</SafeAreaView>;
}

export function PageHeader({ title, subtitle, onBack, right }) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <TouchableOpacity style={styles.backButton} onPress={onBack} accessibilityRole="button">
          <ArrowLeft size={18} color={colors.textPrimary} />
        </TouchableOpacity>
      ) : null}
      <View style={styles.headerCopy}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Panel({ children, style }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function PrimaryButton({ title, onPress, loading, disabled, secondary, style }) {
  return (
    <TouchableOpacity
      style={[
        styles.button,
        secondary && styles.secondaryButton,
        disabled && styles.disabledButton,
        style,
      ]}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator size="small" color={secondary ? colors.primaryLight : colors.textInverse} />
      ) : (
        <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

export function Field({ label, value, onChangeText, placeholder, secureTextEntry, keyboardType, multiline, autoCapitalize = 'sentences' }) {
  return (
    <View style={styles.fieldGroup}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        style={[styles.input, multiline && styles.multiline]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        autoCapitalize={autoCapitalize}
        autoCorrect={!secureTextEntry}
      />
    </View>
  );
}

export function Notice({ message, error }) {
  if (!message) return null;
  return (
    <View style={[styles.notice, error && styles.errorNotice]}>
      {error ? <CircleAlert size={16} color={colors.danger} /> : null}
      <Text style={[styles.noticeText, error && styles.errorText]}>{message}</Text>
    </View>
  );
}

export function EmptyState({ title, detail, action, onAction }) {
  return (
    <Panel style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {detail ? <Text style={styles.emptyDetail}>{detail}</Text> : null}
      {action ? <PrimaryButton title={action} onPress={onAction} secondary style={styles.emptyAction} /> : null}
    </Panel>
  );
}

export function LoadingState({ label = 'Loading…' }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color={colors.primaryLight} />
      <Text style={styles.emptyDetail}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bgDark },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 36, gap: 14 },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerCopy: { flex: 1 },
  title: { color: colors.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 3 },
  panel: {
    padding: 17,
    borderRadius: 20,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#17372D',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.035,
    shadowRadius: 14,
    elevation: 1,
  },
  button: {
    minHeight: 52,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: colors.primaryLight,
  },
  buttonText: { color: colors.textInverse, fontSize: 13, fontWeight: '800' },
  secondaryButton: { backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  secondaryButtonText: { color: colors.textPrimary },
  disabledButton: { opacity: 0.55 },
  fieldGroup: { gap: 7 },
  label: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  input: {
    minHeight: 48,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.textPrimary,
    fontSize: 14,
  },
  multiline: { minHeight: 110, paddingTop: 12 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(22,131,94,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(22,131,94,0.18)',
  },
  errorNotice: { backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.25)' },
  noticeText: { flex: 1, color: colors.success, fontSize: 12, lineHeight: 18 },
  errorText: { color: colors.danger },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 26 },
  emptyTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  emptyDetail: { color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  emptyAction: { alignSelf: 'stretch', marginTop: 6 },
  loading: { flex: 1, minHeight: 180, justifyContent: 'center', alignItems: 'center', gap: 12 },
});
