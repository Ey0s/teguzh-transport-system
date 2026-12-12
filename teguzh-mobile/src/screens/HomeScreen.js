import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowDownUp,
  ArrowRight,
  BusFront,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  MapPin,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  X,
  Zap,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { getPopularRoutes, getRouteSuggestions, searchTrips } from '../services/passenger';
import { colors } from '../theme/colors';

// ─── utilities ───────────────────────────────────────────────────────────────

function localDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDate(str) {
  // Parse YYYY-MM-DD without timezone shift
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatDisplayDate(str, lang) {
  const d = parseLocalDate(str);
  const locale = lang === 'am' ? 'am-ET' : lang === 'om' ? 'om-ET' : 'en';
  return d.toLocaleDateString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatTime(value) {
  if (!value) return '—';
  return String(value).slice(0, 5);
}

function formatDuration(minutes, t) {
  const n = Number(minutes);
  if (!Number.isFinite(n) || n <= 0) return null;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h}${t('hrs')} ${m}${t('minutes')}` : `${h}${t('hrs')}`;
}

function formatPrice(value) {
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toLocaleString()} ETB` : '—';
}

const QUICK_DESTINATIONS = ['Hawassa', 'Bahir Dar', 'Adama', 'Gondar', 'Dire Dawa'];

// ─── Calendar component ───────────────────────────────────────────────────────

function CalendarPicker({ value, onSelect, onClose }) {
  const { t, lang } = useLang();
  const today = localDate(new Date());
  const initial = parseLocalDate(value || today);
  const [viewYear, setViewYear]   = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  const days = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const last  = new Date(viewYear, viewMonth + 1, 0);
    const cells = [];
    // Leading blanks
    for (let i = 0; i < first.getDay(); i++) cells.push(null);
    for (let d = 1; d <= last.getDate(); d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const goBack = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  };
  const goFwd = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  };

  const isDisabled = (d) => {
    if (!d) return true;
    return localDate(new Date(viewYear, viewMonth, d)) < today;
  };
  const isSelected = (d) => {
    if (!d) return false;
    return localDate(new Date(viewYear, viewMonth, d)) === value;
  };
  const isToday = (d) => {
    if (!d) return false;
    return localDate(new Date(viewYear, viewMonth, d)) === today;
  };
  const locale = lang === 'am' ? 'am-ET' : lang === 'om' ? 'om-ET' : 'en';
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const dayLabels = Array.from({ length: 7 }, (_, index) => (
    new Date(2024, 0, 7 + index).toLocaleDateString(locale, { weekday: 'short' }).slice(0, 2)
  ));

  return (
    <View style={cal.container}>
      {/* header */}
      <View style={cal.header}>
        <TouchableOpacity style={cal.navBtn} onPress={goBack}>
          <ChevronLeft size={18} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={cal.monthLabel}>
          {monthLabel}
        </Text>
        <TouchableOpacity style={cal.navBtn} onPress={goFwd}>
          <ChevronRight size={18} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* day letters */}
      <View style={cal.dayRow}>
        {dayLabels.map(l => (
          <Text key={l} style={cal.dayLetter}>{l}</Text>
        ))}
      </View>

      {/* grid */}
      <View style={cal.grid}>
        {days.map((d, i) => {
          const disabled = isDisabled(d);
          const selected = isSelected(d);
          const isTod    = isToday(d);
          return (
            <TouchableOpacity
              key={i}
              style={[
                cal.cell,
                selected && cal.cellSelected,
                isTod && !selected && cal.cellToday,
                disabled && cal.cellDisabled,
              ]}
              onPress={() => {
                if (!d || disabled) return;
                onSelect(localDate(new Date(viewYear, viewMonth, d)));
              }}
              activeOpacity={disabled ? 1 : 0.7}
            >
              <Text style={[
                cal.cellText,
                selected && cal.cellTextSelected,
                isTod && !selected && cal.cellTextToday,
                disabled && cal.cellTextDisabled,
              ]}>
                {d ?? ''}
              </Text>
              {isTod && !selected && <View style={cal.todayDot} />}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* confirm */}
      <TouchableOpacity style={cal.confirmBtn} onPress={onClose}>
        <Check size={15} color={colors.textInverse} />
        <Text style={cal.confirmText}>{t('confirmDate')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const cal = StyleSheet.create({
  container: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  navBtn: {
    width: 36, height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgCardHover,
  },
  monthLabel: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  dayRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  dayLetter: {
    flex: 1,
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    marginVertical: 1,
    position: 'relative',
  },
  cellSelected: {
    backgroundColor: colors.primary,
  },
  cellToday: {
    backgroundColor: 'rgba(13,148,136,0.12)',
  },
  cellDisabled: {
    opacity: 0.3,
  },
  cellText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  cellTextSelected: {
    color: '#fff',
    fontWeight: '700',
  },
  cellTextToday: {
    color: colors.primaryLight,
    fontWeight: '700',
  },
  cellTextDisabled: {
    color: colors.textMuted,
  },
  todayDot: {
    position: 'absolute',
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primaryLight,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 16,
  },
  confirmText: {
    color: colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});

// ─── Trip card ────────────────────────────────────────────────────────────────

function TripCard({ trip, fadeIn, onSelect, t }) {
  const dur = formatDuration(trip.estimated_duration, t);

  return (
    <Animated.View style={[styles.tripCard, fadeIn && { opacity: fadeIn }]}>
      {/* top bar: company + seats badge */}
      <View style={styles.tcTop}>
        <View style={styles.tcCompanyRow}>
          <LinearGradient
            colors={['rgba(13,148,136,0.25)', 'rgba(13,148,136,0.08)']}
            style={styles.tcBusIcon}
          >
            <BusFront size={16} color={colors.primaryLight} />
          </LinearGradient>
          <Text style={styles.tcCompany} numberOfLines={1}>
            {trip.company_name || 'Intercity Express'}
          </Text>
        </View>
        {trip.available_seats > 0 && (
          <View style={styles.tcSeatsBadge}>
            <Zap size={9} color={colors.success} />
            <Text style={styles.tcSeatsText}>{trip.available_seats} {t('seatsLeft')}</Text>
          </View>
        )}
      </View>

      {/* route */}
      <View style={styles.tcRoute}>
        <View style={styles.tcStop}>
          <Text style={styles.tcTime}>{formatTime(trip.departure_time)}</Text>
          <Text style={styles.tcCity} numberOfLines={1}>{trip.origin}</Text>
        </View>

        <View style={styles.tcMiddle}>
          {dur ? <Text style={styles.tcDur}>{dur}</Text> : null}
          <View style={styles.tcLine}>
            <View style={styles.tcLineDot} />
            <View style={styles.tcLineDash} />
            <View style={[styles.tcLineDot, { backgroundColor: colors.accent }]} />
          </View>
          <Text style={styles.tcBusType}>{trip.bus_type || 'Coach'}</Text>
        </View>

        <View style={[styles.tcStop, { alignItems: 'flex-end' }]}>
          <Text style={styles.tcTime}>{formatTime(trip.arrival_time)}</Text>
          <Text style={styles.tcCity} numberOfLines={1}>{trip.destination}</Text>
        </View>
      </View>

      {/* footer: price */}
      <View style={styles.tcFooter}>
        <Text style={styles.tcPriceLabel}>{t('perPerson')}</Text>
        <Text style={styles.tcPrice}>{formatPrice(trip.price)}</Text>
      </View>
      <TouchableOpacity style={styles.bookTripButton} onPress={onSelect} accessibilityRole="button">
        <Text style={styles.bookTripText}>{t('chooseSeats')}</Text>
        <ArrowRight size={15} color={colors.textInverse} />
      </TouchableOpacity>
    </Animated.View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function HomeScreen({ onLoginPress, onAccountPress, onTripPress }) {
  const { t, lang, toggleLang } = useLang();
  const { user, logout }        = useAuth();

  const today    = useMemo(() => localDate(new Date()), []);
  const tomorrow = useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() + 1); return localDate(d);
  }, []);

  const [origin,      setOrigin]      = useState('Addis Ababa');
  const [destination, setDestination] = useState('Hawassa');
  const [travelDate,  setTravelDate]  = useState(tomorrow);
  const [passengers,  setPassengers]  = useState(1);
  const [showCal,     setShowCal]     = useState(false);
  const [activeSuggestionField, setActiveSuggestionField] = useState('');
  const [routeSuggestions, setRouteSuggestions] = useState([]);
  const [suggestionError, setSuggestionError] = useState('');

  const [popularRoutes,  setPopularRoutes]  = useState([]);
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularError,   setPopularError]   = useState(false);

  const [trips,       setTrips]       = useState([]);
  const [searching,   setSearching]   = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  // Fade-in animation for trip results
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const triggerFade = useCallback(() => {
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, { toValue: 1, duration: 350, useNativeDriver: true }).start();
  }, [fadeAnim]);

  // origin input focus glow
  const originFocus = useRef(new Animated.Value(0)).current;
  const destFocus   = useRef(new Animated.Value(0)).current;
  const animFocus = (anim, into) =>
    Animated.timing(anim, { toValue: into ? 1 : 0, duration: 180, useNativeDriver: false }).start();

  const loadPopularRoutes = useCallback(async () => {
    setPopularLoading(true); setPopularError(false);
    try { setPopularRoutes(await getPopularRoutes()); }
    catch { setPopularError(true); }
    finally { setPopularLoading(false); }
  }, []);
  useEffect(() => { loadPopularRoutes(); }, [loadPopularRoutes]);

  useEffect(() => {
    const query = (activeSuggestionField === 'origin' ? origin : destination).trim();
    if (!activeSuggestionField || query.length < 2) {
      setRouteSuggestions([]);
      setSuggestionError('');
      return undefined;
    }

    let active = true;
    const timeout = setTimeout(async () => {
      setSuggestionError('');
      try {
        const suggestions = await getRouteSuggestions(query);
        if (active) setRouteSuggestions(suggestions);
      } catch (error) {
        if (active) {
          setRouteSuggestions([]);
          setSuggestionError(error.message || t('citySuggestionsFailed'));
        }
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [activeSuggestionField, origin, destination, t]);

  const handleSearch = async () => {
    const o = origin.trim(), d = destination.trim();
    if (!o || !d) {
      Alert.alert(t('addRouteTitle'), t('addRouteMessage'));
      return;
    }
    if (o.toLowerCase() === d.toLowerCase()) {
      Alert.alert(t('sameCityTitle'), t('sameCityMessage'));
      return;
    }
    setSearching(true); setSearchError(''); setHasSearched(true);
    try {
      const results = await searchTrips({ origin: o, destination: d, date: travelDate });
      setTrips(results);
      triggerFade();
    } catch (err) {
      setTrips([]);
      setSearchError(err.message || t('couldNotLoadTrips'));
    } finally {
      setSearching(false);
    }
  };

  const handleAccountPress = () => {
    if (!user) { onLoginPress(); return; }
    if (onAccountPress) { onAccountPress(); return; }
    Alert.alert(user.full_name || t('yourAccount'), user.phone || user.email || t('signedIn'), [
      { text: t('close'), style: 'cancel' },
      { text: t('signOut'), style: 'destructive', onPress: logout },
    ]);
  };

  const firstName = user?.full_name?.trim().split(/\s+/)[0];
  const avatarLetter = (firstName || 'T').charAt(0).toUpperCase();

  const originBorder = originFocus.interpolate({ inputRange: [0,1], outputRange: [colors.border, colors.primary] });
  const destBorder   = destFocus.interpolate({ inputRange: [0,1], outputRange: [colors.border, colors.accent] });

  const isDateToday    = travelDate === today;
  const isDateTomorrow = travelDate === tomorrow;
  const dateLabel = isDateToday ? t('today') : isDateTomorrow ? t('tomorrow') : formatDisplayDate(travelDate, lang);

  return (
    <SafeAreaView style={styles.safe} edges={['top','left','right']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── header ────────────────────────────────────────────────────── */}
        <View style={styles.header}>
          <View style={styles.brand}>
            <LinearGradient colors={[colors.accent, '#D97706']} style={styles.brandIcon}>
              <BusFront size={18} color="#fff" />
            </LinearGradient>
            <View>
              <Text style={styles.brandName}>teguzh</Text>
              <Text style={styles.brandSub}>{t('brandSub')}</Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            <TouchableOpacity style={styles.langPill} onPress={toggleLang} accessibilityRole="button" accessibilityLabel={t('switchLanguage')}>
              <Text style={styles.langText}>{lang === 'en' ? 'አማ' : lang === 'am' ? 'ORO' : 'EN'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.avatar} onPress={handleAccountPress}>
              {user
                ? <Text style={styles.avatarLetter}>{avatarLetter}</Text>
                : <UserRound size={17} color={colors.textSecondary} />
              }
            </TouchableOpacity>
          </View>
        </View>

        {/* ── hero ──────────────────────────────────────────────────────── */}
        <LinearGradient
          colors={['#175F4D', '#104A3D']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <LinearGradient
            colors={['rgba(255,255,255,0.1)', 'transparent']}
            style={styles.heroGlow}
            pointerEvents="none"
          />
          <View style={styles.heroBadge}>
            <View style={styles.livePulse} />
            <Text style={styles.badgeText}>{t('liveBookings')}</Text>
          </View>
          <Text style={styles.heroGreeting}>
            {firstName ? `${t('goodDay')}, ${firstName}` : t('welcomeGuest')}
          </Text>
          <Text style={styles.heroHead}>
            {t('heroLineOne')}{'\n'}
            <Text style={styles.heroAccent}>{t('heroLineTwo')}</Text>
          </Text>
          <Text style={styles.heroSub}>
            {t('heroDescription')}
          </Text>

          {/* stat pills */}
          <View style={styles.statRow}>
            {[['100+', t('dailyTripsShort')], ['25+', t('citiesShort')], ['99%', t('onTimeShort')]].map(([val, lab]) => (
              <View key={lab} style={styles.statPill}>
                <Text style={styles.statVal}>{val}</Text>
                <Text style={styles.statLab}>{lab}</Text>
              </View>
            ))}
          </View>
        </LinearGradient>

        {/* ── search card ───────────────────────────────────────────────── */}
        <View style={styles.card}>
          {/* card eyebrow */}
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{t('findBus')}</Text>
            <View style={styles.cardIconWrap}>
              <Search size={15} color={colors.primaryLight} />
            </View>
          </View>

          {/* route inputs */}
          <View style={styles.routeBlock}>
            <View style={styles.routeInputs}>
              {/* from */}
              <Animated.View style={[styles.routeField, { borderColor: originBorder }]}>
                <MapPin size={15} color={colors.primaryLight} />
                <View style={styles.fieldInner}>
                  <Text style={styles.fieldLabel}>{t('from')}</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={origin}
                    onChangeText={(value) => { setOrigin(value); setActiveSuggestionField('origin'); }}
                    placeholder={t('departureCity')}
                    placeholderTextColor={colors.textMuted}
                    returnKeyType="next"
                    onFocus={() => { animFocus(originFocus, true); setActiveSuggestionField('origin'); }}
                    onBlur={() => animFocus(originFocus, false)}
                  />
                </View>
              </Animated.View>

              {/* connector line */}
              <View style={styles.connectorLine} />

              {/* to */}
              <Animated.View style={[styles.routeField, { borderColor: destBorder }]}>
                <MapPin size={15} color={colors.accent} />
                <View style={styles.fieldInner}>
                  <Text style={styles.fieldLabel}>{t('to')}</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={destination}
                    onChangeText={(value) => { setDestination(value); setActiveSuggestionField('destination'); }}
                    placeholder={t('destinationCity')}
                    placeholderTextColor={colors.textMuted}
                    returnKeyType="search"
                    onSubmitEditing={handleSearch}
                    onFocus={() => { animFocus(destFocus, true); setActiveSuggestionField('destination'); }}
                    onBlur={() => animFocus(destFocus, false)}
                  />
                </View>
              </Animated.View>
            </View>

            <TouchableOpacity style={styles.swapBtn} onPress={() => { setOrigin(destination); setDestination(origin); }}>
              <ArrowDownUp size={16} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {routeSuggestions.length > 0 ? (
            <View style={styles.suggestionList}>
              {routeSuggestions.map((city) => (
                <TouchableOpacity
                  key={city}
                  style={styles.suggestionItem}
                  onPress={() => {
                    if (activeSuggestionField === 'origin') setOrigin(city);
                    else setDestination(city);
                    setActiveSuggestionField('');
                    setRouteSuggestions([]);
                  }}
                  accessibilityRole="button"
                >
                  <MapPin size={13} color={colors.primaryLight} />
                  <Text style={styles.suggestionText}>{city}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : suggestionError ? (
            <Text style={styles.suggestionError}>{suggestionError}</Text>
          ) : null}

          {/* date + passengers row */}
          <View style={styles.optRow}>
            <TouchableOpacity style={styles.optBtn} onPress={() => setShowCal(true)}>
              <CalendarDays size={15} color={colors.accent} />
              <View style={styles.optInner}>
                <Text style={styles.optLabel}>{t('date')}</Text>
                <Text style={styles.optValue}>{dateLabel}</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.optSep} />

            <View style={styles.optBtn}>
              <Users size={15} color={colors.accent} />
              <View style={styles.optInner}>
                <Text style={styles.optLabel}>{t('passengers')}</Text>
                <Text style={styles.optValue}>{passengers} {passengers === 1 ? t('person') : t('people')}</Text>
              </View>
              <View style={styles.stepper}>
                <TouchableOpacity style={styles.stepBtn} onPress={() => setPassengers(p => Math.max(1, p-1))}>
                  <Text style={styles.stepTxt}>−</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.stepBtn} onPress={() => setPassengers(p => Math.min(8, p+1))}>
                  <Text style={styles.stepTxt}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* quick date chips */}
          <View style={styles.chipRow}>
            {[[t('today'), today], [t('tomorrow'), tomorrow]].map(([label, val]) => (
              <TouchableOpacity
                key={label}
                style={[styles.chip, travelDate === val && styles.chipActive]}
                onPress={() => setTravelDate(val)}
              >
                {travelDate === val && <Check size={11} color={colors.primaryLight} />}
                <Text style={[styles.chipText, travelDate === val && styles.chipTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.chip, !isDateToday && !isDateTomorrow && styles.chipActive]}
              onPress={() => setShowCal(true)}
            >
              <CalendarDays size={11} color={!isDateToday && !isDateTomorrow ? colors.primaryLight : colors.textMuted} />
              <Text style={[styles.chipText, !isDateToday && !isDateTomorrow && styles.chipTextActive]}>
                {!isDateToday && !isDateTomorrow ? formatDisplayDate(travelDate, lang) : t('pickDate')}
              </Text>
            </TouchableOpacity>
          </View>

          {/* search button */}
          <TouchableOpacity
            style={[styles.searchBtn, searching && { opacity: 0.65 }]}
            onPress={handleSearch}
            disabled={searching}
            activeOpacity={0.85}
          >
            <LinearGradient colors={[colors.primary, colors.primaryDark]} style={styles.searchGrad}>
              {searching
                ? <ActivityIndicator color="#fff" size="small" />
                : <>
                    <Search size={17} color="#fff" />
                    <Text style={styles.searchBtnText}>{t('searchBusesAction')}</Text>
                    <ChevronRight size={17} color="rgba(255,255,255,0.6)" />
                  </>
              }
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* ── quick destinations ────────────────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{t('popularDestinations')}</Text>
            <MapPin size={15} color={colors.accent} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.destList}>
            {QUICK_DESTINATIONS.map(city => (
              <TouchableOpacity
                key={city}
                style={[styles.destChip, destination === city && styles.destChipActive]}
                onPress={() => setDestination(city)}
              >
                <Text style={[styles.destText, destination === city && styles.destTextActive]}>{city}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* ── results ───────────────────────────────────────────────────── */}
        {hasSearched && (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <View>
                <Text style={styles.sectionTitle}>{t('availableBuses')}</Text>
                <Text style={styles.sectionSub}>{origin} → {destination} · {formatDisplayDate(travelDate, lang)}</Text>
              </View>
              {trips.length > 0 && (
                <View style={styles.countBadge}>
                  <Text style={styles.countText}>{trips.length}</Text>
                </View>
              )}
            </View>

            {searching ? (
              <View style={styles.stateBox}>
                <ActivityIndicator color={colors.primaryLight} />
                <Text style={styles.stateText}>{t('searchingTrips')}</Text>
              </View>
            ) : searchError ? (
              <View style={styles.stateBox}>
                <CircleAlert size={22} color={colors.danger} />
                <Text style={styles.stateText}>{searchError}</Text>
                <TouchableOpacity onPress={handleSearch}>
                  <Text style={styles.retryText}>{t('tryAgain')}</Text>
                </TouchableOpacity>
              </View>
            ) : trips.length ? (
              trips.map((trip, i) => (
                <TripCard
                  key={trip.id || `${trip.departure_time}-${i}`}
                  trip={trip}
                  fadeIn={fadeAnim}
                  t={t}
                  onSelect={() => onTripPress?.(trip.id)}
                />
              ))
            ) : (
              <View style={styles.stateBox}>
                <View style={styles.emptyIconBox}>
                  <BusFront size={22} color={colors.textMuted} />
                </View>
                <Text style={styles.emptyTitle}>{t('noTripsOnDay')}</Text>
                <Text style={styles.stateText}>{t('tryAnotherDate')}</Text>
              </View>
            )}
          </View>
        )}

        {/* ── popular routes ────────────────────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{t('popularRoutes')}</Text>
            <ArrowRight size={15} color={colors.accent} />
          </View>

          {popularLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primaryLight} />
              <Text style={styles.stateText}>{t('popularRoutesLoading')}</Text>
            </View>
          ) : popularError ? (
            <TouchableOpacity style={styles.retryCard} onPress={loadPopularRoutes}>
              <Text style={styles.stateText}>{t('couldNotLoadRoutes')}</Text>
              <Text style={styles.retryText}>{t('retry')}</Text>
            </TouchableOpacity>
          ) : popularRoutes.slice(0, 5).map((route, i) => (
            <TouchableOpacity
              key={route.id || `${route.origin}-${i}`}
              style={styles.routeRow}
              onPress={() => { setOrigin(route.origin || ''); setDestination(route.destination || ''); }}
              activeOpacity={0.75}
            >
              <View style={styles.routeRowIcon}>
                <BusFront size={16} color={colors.primaryLight} />
              </View>
              <View style={styles.routeRowBody}>
                <Text style={styles.routeRowName} numberOfLines={1}>
                  {route.origin}
                  <Text style={styles.routeArrow}> → </Text>
                  {route.destination}
                </Text>
                {(route.duration || route.estimated_duration) ? (
                  <View style={styles.routeRowMeta}>
                    <Clock3 size={11} color={colors.textMuted} />
                    <Text style={styles.routeMetaText}>{formatDuration(route.duration || route.estimated_duration, t)}</Text>
                  </View>
                ) : null}
              </View>
              {route.price ? (
                <View style={styles.routeRowPrice}>
                  <Text style={styles.routeFrom}>{t('fromPrice')}</Text>
                  <Text style={styles.routePrice}>{formatPrice(route.price)}</Text>
                </View>
              ) : (
                <ChevronRight size={16} color={colors.textMuted} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        {/* ── trust row ─────────────────────────────────────────────────── */}
        <View style={styles.trustRow}>
          <View style={styles.trustIcon}>
            <ShieldCheck size={16} color={colors.primaryLight} />
          </View>
          <View style={styles.trustCopy}>
            <Text style={styles.trustTitle}>{t('trustTitle')}</Text>
            <Text style={styles.trustSub}>{t('trustMessage')}</Text>
          </View>
        </View>

        {/* ── footer ────────────────────────────────────────────────────── */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>{t('appRoad')}</Text>
        </View>
      </ScrollView>

      {/* ── calendar modal ────────────────────────────────────────────── */}
      <Modal
        visible={showCal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCal(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowCal(false)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>{t('selectTravelDate')}</Text>
              <TouchableOpacity
                style={styles.modalClose}
                onPress={() => setShowCal(false)}
              >
                <X size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <CalendarPicker
              value={travelDate}
              onSelect={(d) => setTravelDate(d)}
              onClose={() => setShowCal(false)}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

// ─── styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bgDark },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 42 },

  // Header
  header: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  brandIcon: {
    width: 42, height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: { color: colors.textPrimary, fontSize: 17, fontWeight: '900', letterSpacing: 0.1 },
  brandSub:  { color: colors.textMuted, fontSize: 8, fontWeight: '700', letterSpacing: 0.7, marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  langPill: {
    height: 36, paddingHorizontal: 12,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgCard,
    borderRadius: 12, borderWidth: 1, borderColor: colors.border,
  },
  langText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  avatar: {
    width: 38, height: 38,
    borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgCardHover,
    borderWidth: 1, borderColor: colors.border,
  },
  avatarLetter: { color: colors.primaryLight, fontSize: 14, fontWeight: '800' },

  // Hero
  hero: {
    padding: 21,
    paddingBottom: 18,
    marginTop: 12,
    borderRadius: 25,
    position: 'relative',
    overflow: 'hidden',
  },
  heroGlow: {
    position: 'absolute',
    top: -45, right: -35, width: 230, height: 230,
    borderRadius: 120,
  },
  heroBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    alignSelf: 'flex-start',
    paddingVertical: 5, paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
    marginBottom: 13,
  },
  livePulse: {
    width: 6, height: 6, borderRadius: 3,
    backgroundColor: '#76D7A7',
  },
  badgeText: { color: '#D8F4E7', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  heroGreeting: { color: 'rgba(255,255,255,0.72)', fontSize: 13, marginBottom: 6 },
  heroHead: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', letterSpacing: -0.7, lineHeight: 36 },
  heroAccent: { color: '#F6C36D' },
  heroSub: { color: 'rgba(255,255,255,0.76)', fontSize: 12, lineHeight: 18, marginTop: 8, maxWidth: 280 },
  statRow: { flexDirection: 'row', gap: 8, marginTop: 17 },
  statPill: {
    flex: 1, paddingVertical: 9,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  statVal: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  statLab: { color: 'rgba(255,255,255,0.68)', fontSize: 9, marginTop: 2 },

  // Search card
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 22,
    borderWidth: 1, borderColor: colors.border,
    padding: 18,
    marginTop: 16,
    shadowColor: '#17372D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 18,
    elevation: 3,
  },
  cardHead: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 16,
  },
  cardTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: '800' },
  cardIconWrap: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primaryGlow,
  },
  routeBlock: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  routeInputs: { flex: 1, gap: 0 },
  routeField: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 13, paddingVertical: 10,
    backgroundColor: colors.bgInput,
    borderRadius: 14, borderWidth: 1.2,
  },
  suggestionList: {
    marginTop: -7,
    marginBottom: 13,
    overflow: 'hidden',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCardHover,
  },
  suggestionItem: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  suggestionText: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  suggestionError: { color: colors.danger, fontSize: 10, marginTop: -6, marginBottom: 12 },
  connectorLine: { height: 1, backgroundColor: colors.border, marginVertical: 0 },
  fieldInner: { flex: 1 },
  fieldLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '700', marginBottom: 2 },
  fieldInput: {
    color: colors.textPrimary,
    fontSize: 14, fontWeight: '600',
    padding: 0,
    height: 22,
  },
  swapBtn: {
    width: 40, height: 40, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgCardHover,
    borderWidth: 1, borderColor: colors.border,
  },
  optRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.bgInput,
    borderRadius: 14, borderWidth: 1, borderColor: colors.border,
    overflow: 'hidden', marginBottom: 12,
  },
  optBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9,
    padding: 11,
  },
  optSep: { width: 1, height: 32, backgroundColor: colors.border },
  optInner: { flex: 1 },
  optLabel: { color: colors.textMuted, fontSize: 9, fontWeight: '700', marginBottom: 2 },
  optValue: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  stepper: { flexDirection: 'row', gap: 2 },
  stepBtn: {
    width: 26, height: 26, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgCard,
    borderWidth: 1, borderColor: colors.border,
  },
  stepTxt: { color: colors.textPrimary, fontSize: 15, fontWeight: '700', lineHeight: 18 },
  chipRow: { flexDirection: 'row', gap: 7, marginBottom: 14 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 7, paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.bgCardHover,
    borderWidth: 1, borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: 'rgba(22,129,102,0.09)',
    borderColor: colors.primary,
  },
  chipText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: colors.primaryLight },
  searchBtn: { borderRadius: 14, overflow: 'hidden' },
  searchGrad: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 9, paddingVertical: 15,
  },
  searchBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  // Sections
  section: { marginTop: 28 },
  sectionHead: {
    flexDirection: 'row', alignItems: 'flex-start',
    justifyContent: 'space-between', marginBottom: 12,
  },
  sectionTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: '700' },
  sectionSub:   { color: colors.textMuted, fontSize: 11, marginTop: 2 },

  // Quick destinations
  destList: { gap: 8, paddingBottom: 2 },
  destChip: {
    paddingVertical: 8, paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.bgCard,
    borderWidth: 1, borderColor: colors.border,
  },
  destChipActive: { backgroundColor: 'rgba(13,148,136,0.14)', borderColor: colors.primary },
  destText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  destTextActive: { color: colors.primaryLight },

  // Count badge
  countBadge: {
    width: 26, height: 26,
    borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(20,184,166,0.14)',
  },
  countText: { color: colors.primaryLight, fontSize: 12, fontWeight: '800' },

  // State cards
  stateBox: {
    minHeight: 100,
    alignItems: 'center', justifyContent: 'center',
    gap: 8, padding: 20,
    borderRadius: 16,
    backgroundColor: colors.bgCard,
    borderWidth: 1, borderColor: colors.border,
  },
  stateText:  { color: colors.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  retryText:  { color: colors.primaryLight, fontSize: 12, fontWeight: '700' },
  emptyIconBox: {
    width: 42, height: 42, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgCardHover,
  },
  emptyTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 60 },
  retryCard: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14, borderRadius: 14,
    backgroundColor: colors.bgCard,
    borderWidth: 1, borderColor: colors.border,
  },

  // Trip card
  tripCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    borderWidth: 1, borderColor: colors.border,
    padding: 14,
    marginBottom: 10,
    shadowColor: '#17372D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  tcTop: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 14,
  },
  tcCompanyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  tcBusIcon: {
    width: 28, height: 28, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
  },
  tcCompany: { color: colors.textSecondary, fontSize: 12, fontWeight: '700', flex: 1 },
  tcSeatsBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(16,185,129,0.12)',
    paddingVertical: 3, paddingHorizontal: 7,
    borderRadius: 7, borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)',
  },
  tcSeatsText: { color: colors.success, fontSize: 10, fontWeight: '700' },
  tcRoute: {
    flexDirection: 'row', alignItems: 'center',
    marginBottom: 12,
  },
  tcStop: { flex: 1 },
  tcMiddle: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  tcDur:   { color: colors.textMuted, fontSize: 10, marginBottom: 5 },
  tcLine:  { flexDirection: 'row', alignItems: 'center', width: '100%' },
  tcLineDot: {
    width: 7, height: 7, borderRadius: 4,
    backgroundColor: colors.primaryLight,
  },
  tcLineDash: { flex: 1, height: 1, backgroundColor: colors.border },
  tcBusType: { color: colors.textMuted, fontSize: 10, marginTop: 5 },
  tcTime: { color: colors.textPrimary, fontSize: 20, fontWeight: '800' },
  tcCity: { color: colors.textSecondary, fontSize: 11, marginTop: 3 },
  tcFooter: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'flex-end', gap: 6,
    paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border,
  },
  tcPriceLabel: { color: colors.textMuted, fontSize: 10 },
  tcPrice: { color: colors.accentLight, fontSize: 15, fontWeight: '800' },
  bookTripButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 12,
    borderRadius: 11,
    backgroundColor: colors.primaryLight,
  },
  bookTripText: { color: colors.textInverse, fontSize: 12, fontWeight: '800' },

  // Popular routes
  routeRow: {
    flexDirection: 'row', alignItems: 'center',
    gap: 11, paddingVertical: 12, paddingHorizontal: 12,
    marginBottom: 8,
    backgroundColor: colors.bgCard,
    borderRadius: 14, borderWidth: 1, borderColor: colors.border,
  },
  routeRowIcon: {
    width: 36, height: 36, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primaryGlow,
  },
  routeRowBody: { flex: 1 },
  routeRowName: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  routeArrow:   { color: colors.textMuted, fontWeight: '400' },
  routeRowMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  routeMetaText:{ color: colors.textMuted, fontSize: 10 },
  routeRowPrice:{ alignItems: 'flex-end' },
  routeFrom:    { color: colors.textMuted, fontSize: 9 },
  routePrice:   { color: colors.accentLight, fontSize: 12, fontWeight: '800' },

  // Trust
  trustRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, marginTop: 20,
    borderRadius: 14,
    backgroundColor: 'rgba(22,129,102,0.06)',
    borderWidth: 1, borderColor: 'rgba(22,129,102,0.12)',
  },
  trustIcon: {
    width: 34, height: 34, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primaryGlow,
  },
  trustCopy: { flex: 1 },
  trustTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  trustSub:   { color: colors.textMuted, fontSize: 10, lineHeight: 15, marginTop: 2 },

  // Footer
  footer: { alignItems: 'center', marginTop: 28 },
  footerText: { color: colors.textMuted, fontSize: 10 },

  // Calendar modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(16,35,28,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.bgDark,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderTopWidth: 1, borderColor: colors.borderLight,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  modalHandle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center', marginBottom: 16,
  },
  modalHeaderRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 16,
  },
  modalTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  modalClose: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgCard,
  },
});
