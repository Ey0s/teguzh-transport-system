import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Alert, Animated, Vibration, Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';
import { useLang } from '../../context/LanguageContext';
import { verifyTicket } from '../../services/ticketService';
import { useBoardingLog } from '../../context/BoardingLogContext';
import Button from '../../components/Button';

const SCAN_COOLDOWN_MS = 2500;

// Maps HTTP error status / message patterns to display states
function classifyScanError(error) {
  const status  = error?.status;
  const message = (error?.message ?? '').toLowerCase();
  if (status === 410 || message.includes('already used') || message.includes('already consumed'))
    return { key: 'scanAlreadyUsed', color: colors.warning, icon: 'alert-circle' };
  if (status === 400 && message.includes('cancelled'))
    return { key: 'scanCancelled', color: colors.danger, icon: 'close-circle' };
  if (status === 400 && message.includes('expired'))
    return { key: 'scanExpired', color: colors.danger, icon: 'time' };
  if (status === 404)
    return { key: 'scanInvalid', color: colors.danger, icon: 'qr-code' };
  return { key: 'scanError', color: colors.danger, icon: 'warning' };
}

export default function ScanScreen() {
  const { t } = useLang();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const { addEntry, addError } = useBoardingLog();

  const [scanning, setScanning]     = useState(true);
  const [processing, setProcessing] = useState(false);
  const [result, setResult]         = useState(null); // null | { success: true, ticket } | { success: false, ...classifyScanError }
  const lastScanRef = useRef(0);
  const pulseAnim   = useRef(new Animated.Value(1)).current;

  // Pulse animation for the scan frame
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.04, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1.00, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const resetScan = useCallback(() => {
    setResult(null);
    setScanning(true);
  }, []);

  const handleBarCodeScanned = useCallback(async ({ data: qrData }) => {
    if (!scanning || processing) return;
    const now = Date.now();
    if (now - lastScanRef.current < SCAN_COOLDOWN_MS) return;
    lastScanRef.current = now;

    setScanning(false);
    setProcessing(true);

    try {
      const scanResult = await verifyTicket(qrData);
      Vibration.vibrate(Platform.OS === 'android' ? [0, 80] : 80);
      addEntry(scanResult);
      setResult({ success: true, ticket: scanResult.ticket, message: scanResult.message });
    } catch (error) {
      Vibration.vibrate(Platform.OS === 'android' ? [0, 40, 60, 40] : [40, 60, 40]);
      const classification = classifyScanError(error);
      addError(qrData, error.message);
      setResult({ success: false, qrData, error, ...classification });
    } finally {
      setProcessing(false);
    }
  }, [scanning, processing, addEntry, addError]);

  // ── Permission gate ────────────────────────────────────────────────────
  if (!permission) return <View style={styles.container} />;

  if (!permission.granted) {
    return (
      <View style={[styles.container, styles.permContainer, { paddingBottom: insets.bottom + 16 }]}>
        <Ionicons name="camera-outline" size={64} color={colors.textMuted} style={{ marginBottom: 16 }} />
        <Text style={styles.permTitle}>{t('cameraPermission')}</Text>
        <Text style={styles.permSub}>The camera is needed to scan passenger QR codes.</Text>
        <Button
          label={t('grantPermission')}
          onPress={requestPermission}
          style={{ marginTop: 24, paddingHorizontal: 32 }}
        />
      </View>
    );
  }

  // ── Result overlay ─────────────────────────────────────────────────────
  if (result) {
    return (
      <View style={[styles.container, styles.resultContainer, { paddingBottom: insets.bottom + 24 }]}>
        <View style={[
          styles.resultIcon,
          { backgroundColor: result.success ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.12)' },
        ]}>
          <Ionicons
            name={result.success ? 'checkmark-circle' : (result.icon ?? 'warning')}
            size={72}
            color={result.success ? colors.success : (result.color ?? colors.danger)}
          />
        </View>

        <Text style={[styles.resultTitle, { color: result.success ? colors.success : (result.color ?? colors.danger) }]}>
          {result.success ? t('scanSuccess') : t(result.key ?? 'scanError')}
        </Text>

        {result.success && result.ticket && (
          <View style={styles.ticketCard}>
            <TicketRow icon="person-outline"  label={t('passengerName')} value={result.ticket.passenger_name} />
            <TicketRow icon="bookmark-outline" label={t('seatNumber')}    value={String(result.ticket.seat_number ?? '—')} />
            <TicketRow icon="location-outline" label="Boarding city" value={result.ticket.boarding_city ?? '—'} />
            <TicketRow icon="time-outline"     label={t('boardedAt')}     value={new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} />
          </View>
        )}

        {!result.success && result.error?.message && (
          <Text style={styles.errorMsg} numberOfLines={3}>{result.error.message}</Text>
        )}

        <TouchableOpacity style={styles.scanAgainBtn} onPress={resetScan} activeOpacity={0.8}>
          <Ionicons name="scan-outline" size={18} color={colors.accent} />
          <Text style={styles.scanAgainLabel}>{t('tapToScanAgain')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Camera view ────────────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanning && !processing ? handleBarCodeScanned : undefined}
      />

      {/* Dark vignette overlay */}
      <View style={styles.overlay} pointerEvents="none">
        <LinearGradient
          colors={['rgba(7,13,24,0.75)', 'transparent', 'transparent', 'rgba(7,13,24,0.85)']}
          style={StyleSheet.absoluteFill}
          locations={[0, 0.3, 0.65, 1]}
        />
      </View>

      {/* Header */}
      <View style={[styles.camHeader, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.camTitle}>{t('scanTitle')}</Text>
        <Text style={styles.camSub}>{t('scanInstruction')}</Text>
      </View>

      {/* Scan frame */}
      <View style={styles.frameWrap} pointerEvents="none">
        <Animated.View style={[styles.frame, { transform: [{ scale: pulseAnim }] }]}>
          <Corner pos="tl" />
          <Corner pos="tr" />
          <Corner pos="bl" />
          <Corner pos="br" />
          {processing && (
            <View style={styles.processingOverlay}>
              <Ionicons name="scan-circle-outline" size={48} color={colors.primary} />
            </View>
          )}
        </Animated.View>
      </View>

      {/* Footer */}
      <View style={[styles.camFooter, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.statusPill}>
          <View style={[styles.statusDot, { backgroundColor: processing ? colors.accent : colors.success }]} />
          <Text style={styles.statusPillText}>
            {processing ? 'Processing…' : 'Ready to scan'}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Corner({ pos }) {
  const posStyle = {
    tl: { top: -1,    left: -1,    borderTopWidth: 3,    borderLeftWidth: 3,   borderTopLeftRadius: 12 },
    tr: { top: -1,    right: -1,   borderTopWidth: 3,    borderRightWidth: 3,  borderTopRightRadius: 12 },
    bl: { bottom: -1, left: -1,    borderBottomWidth: 3, borderLeftWidth: 3,   borderBottomLeftRadius: 12 },
    br: { bottom: -1, right: -1,   borderBottomWidth: 3, borderRightWidth: 3,  borderBottomRightRadius: 12 },
  }[pos];
  return <View style={[styles.corner, posStyle, { borderColor: colors.accent }]} />;
}

function TicketRow({ icon, label, value }) {
  return (
    <View style={styles.ticketRow}>
      <Ionicons name={icon} size={15} color={colors.textMuted} />
      <Text style={styles.ticketLabel}>{label}</Text>
      <Text style={styles.ticketValue}>{value ?? '—'}</Text>
    </View>
  );
}

const FRAME_SIZE = 240;
const styles = StyleSheet.create({
  container:   { flex: 1, backgroundColor: '#000' },
  overlay:     { ...StyleSheet.absoluteFillObject },

  // Permission
  permContainer: {
    backgroundColor: colors.bgDark,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  permTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, textAlign: 'center', marginBottom: 8 },
  permSub:   { fontSize: 14, color: colors.textMuted, textAlign: 'center', lineHeight: 20 },

  // Camera overlays
  camHeader: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  camTitle: { fontSize: 22, fontWeight: '800', color: '#fff', letterSpacing: -0.3 },
  camSub:   { fontSize: 13, color: 'rgba(255,255,255,0.6)', marginTop: 4 },

  frameWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  frame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
  },
  processingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(7,13,24,0.45)',
    borderRadius: 4,
  },

  camFooter: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(15,23,42,0.75)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  statusDot:      { width: 8, height: 8, borderRadius: 4 },
  statusPillText: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600' },

  // Result overlay
  resultContainer: {
    backgroundColor: colors.bgDark,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 16,
  },
  resultIcon: {
    width: 120, height: 120, borderRadius: 60,
    justifyContent: 'center', alignItems: 'center',
    marginBottom: 4,
  },
  resultTitle: { fontSize: 22, fontWeight: '800', textAlign: 'center' },

  ticketCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 16,
    width: '100%',
    gap: 0,
  },
  ticketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  ticketLabel: { flex: 1, fontSize: 13, color: colors.textMuted },
  ticketValue: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },

  errorMsg: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 8,
    lineHeight: 19,
  },

  scanAgainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
    paddingVertical: 13,
    paddingHorizontal: 24,
    marginTop: 8,
  },
  scanAgainLabel: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
