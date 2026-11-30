import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';

const STATUS_MAP = {
  SCHEDULED:   { bg: 'rgba(59,130,246,0.15)',  text: colors.info,    label: 'SCHEDULED'  },
  EN_ROUTE:    { bg: 'rgba(13,148,136,0.18)',   text: colors.primary, label: 'EN ROUTE'   },
  COMPLETED:   { bg: 'rgba(16,185,129,0.15)',   text: colors.success, label: 'COMPLETED'  },
  CANCELLED:   { bg: 'rgba(239,68,68,0.15)',    text: colors.danger,  label: 'CANCELLED'  },
  DELAYED:     { bg: 'rgba(245,158,11,0.18)',   text: colors.accent,  label: 'DELAYED'    },
  AVAILABLE:   { bg: 'rgba(16,185,129,0.15)',   text: colors.success, label: 'AVAILABLE'  },
  ON_TRIP:     { bg: 'rgba(13,148,136,0.18)',   text: colors.primary, label: 'ON TRIP'    },
  SUSPENDED:   { bg: 'rgba(239,68,68,0.15)',    text: colors.danger,  label: 'SUSPENDED'  },
  ACTIVE:      { bg: 'rgba(16,185,129,0.15)',   text: colors.success, label: 'ACTIVE'     },
  INACTIVE:    { bg: 'rgba(100,116,139,0.18)',  text: colors.textMuted, label: 'INACTIVE' },
  USED:        { bg: 'rgba(16,185,129,0.15)',   text: colors.success, label: 'BOARDED'    },
  PENDING:     { bg: 'rgba(59,130,246,0.15)',   text: colors.info,    label: 'PENDING'    },
  OPEN:        { bg: 'rgba(245,158,11,0.18)',   text: colors.accent,  label: 'OPEN'       },
  RESOLVED:    { bg: 'rgba(16,185,129,0.15)',   text: colors.success, label: 'RESOLVED'   },
  ERROR:       { bg: 'rgba(239,68,68,0.15)',    text: colors.danger,  label: 'ERROR'      },
};

export default function StatusBadge({ status, overrideLabel, size = 'sm' }) {
  const cfg = STATUS_MAP[status?.toUpperCase()] ?? {
    bg: 'rgba(100,116,139,0.18)',
    text: colors.textMuted,
    label: status ?? '—',
  };

  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg }]}>
      <Text style={[styles.text, { color: cfg.text }, size === 'md' && styles.textMd]}>
        {overrideLabel ?? cfg.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  textMd: { fontSize: 13 },
});
