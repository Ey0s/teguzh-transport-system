import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';

/**
 * variant: 'primary' | 'accent' | 'danger' | 'ghost' | 'outline'
 * size:    'sm' | 'md' | 'lg'
 */
export default function Button({
  label,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  size = 'md',
  icon = null,
  style,
  labelStyle,
}) {
  const isDisabled = disabled || loading;

  const containerStyle = [
    styles.base,
    styles[`size_${size}`],
    styles[`variant_${variant}`],
    isDisabled && styles.disabled,
    style,
  ];

  const textStyle = [
    styles.label,
    styles[`labelSize_${size}`],
    styles[`labelVariant_${variant}`],
    isDisabled && styles.labelDisabled,
    labelStyle,
  ];

  return (
    <TouchableOpacity
      style={containerStyle}
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.78}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === 'ghost' || variant === 'outline' ? colors.primary : '#fff'}
          size={size === 'sm' ? 'small' : 'small'}
        />
      ) : (
        <View style={styles.inner}>
          {icon}
          <Text style={textStyle}>{label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  // Sizes
  size_sm: { paddingVertical: 8,  paddingHorizontal: 16 },
  size_md: { paddingVertical: 14, paddingHorizontal: 24 },
  size_lg: { paddingVertical: 17, paddingHorizontal: 28 },

  // Variants
  variant_primary: { backgroundColor: colors.primary },
  variant_accent:  { backgroundColor: colors.accent },
  variant_danger:  { backgroundColor: colors.danger },
  variant_ghost:   { backgroundColor: 'transparent' },
  variant_outline: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.primary,
  },

  disabled: { opacity: 0.45 },

  // Labels
  label: { fontWeight: '700', letterSpacing: 0.2 },
  labelSize_sm: { fontSize: 13 },
  labelSize_md: { fontSize: 15 },
  labelSize_lg: { fontSize: 17 },

  labelVariant_primary: { color: '#fff' },
  labelVariant_accent:  { color: colors.textInverse },
  labelVariant_danger:  { color: '#fff' },
  labelVariant_ghost:   { color: colors.primary },
  labelVariant_outline: { color: colors.primary },
  labelDisabled: { opacity: 0.7 },
});
