import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LanguageProvider } from './src/context/LanguageContext';
import { useLang } from './src/context/LanguageContext';
import LoginScreen from './src/screens/LoginScreen';
import MainTabs from './src/navigation/MainTabs';
import TripDetailsScreen from './src/screens/TripDetailsScreen';
import BookingDetailsScreen from './src/screens/BookingDetailsScreen';
import TicketDetailsScreen from './src/screens/TicketDetailsScreen';
import TrackingScreen from './src/screens/TrackingScreen';
import SupportScreen from './src/screens/SupportScreen';
import FeedbackScreen from './src/screens/FeedbackScreen';
import { confirmPayment } from './src/services/passenger';
import { colors } from './src/theme/colors';

const Stack = createNativeStackNavigator();

function PassengerApp() {
  const { loading } = useAuth();
  const { t } = useLang();
  const translate = useRef(t);

  useEffect(() => {
    translate.current = t;
  }, [t]);

  useEffect(() => {
    let active = true;
    const handlePaymentReturn = async (event) => {
      const url = event?.url || '';
      const match = url.match(/[?&](?:tx_ref|trx_ref)=([^&]+)/);
      if (!match) return;
      try {
        const result = await confirmPayment(decodeURIComponent(match[1]));
        if (active) {
          const paymentStatus = String(result?.payment_status || '').toUpperCase();
          const message = paymentStatus === 'COMPLETED'
            ? translate.current('paymentReturnConfirmed')
            : paymentStatus === 'FAILED'
              ? translate.current('paymentReturnFailed')
              : translate.current('paymentReturnPending');
          Alert.alert(translate.current('paymentStatusTitle'), message);
        }
      } catch (error) {
        if (active) Alert.alert(translate.current('paymentStatusTitle'), translate.current('couldNotConfirmPayment'));
      }
    };

    Linking.getInitialURL().then((url) => {
      if (url) handlePaymentReturn({ url });
    }).catch((error) => console.warn('Unable to read the initial payment URL.', error));
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primaryLight} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bgDark } }}>
        <Stack.Screen name="MainTabs" component={MainTabs} />
        <Stack.Screen name="Login">
          {(props) => <LoginScreen {...props} onBack={() => props.navigation.goBack()} />}
        </Stack.Screen>
        <Stack.Screen name="TripDetails" component={TripDetailsScreen} />
        <Stack.Screen name="BookingDetails" component={BookingDetailsScreen} />
        <Stack.Screen name="TicketDetails" component={TicketDetailsScreen} />
        <Stack.Screen name="Tracking" component={TrackingScreen} />
        <Stack.Screen name="Support" component={SupportScreen} />
        <Stack.Screen name="Feedback" component={FeedbackScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <PassengerApp />
        </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgDark,
  },
});
