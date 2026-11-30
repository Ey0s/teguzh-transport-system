import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Bell, BusFront, TicketCheck, UserRound } from 'lucide-react-native';
import HomeScreen from '../screens/HomeScreen';
import BookingsScreen from '../screens/BookingsScreen';
import TicketsScreen from '../screens/TicketsScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import AccountScreen from '../screens/AccountScreen';
import { colors } from '../theme/colors';

const Tab = createBottomTabNavigator();

export default function MainTabs({ navigation }) {
  const rootNavigation = navigation;
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primaryLight,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          height: 72,
          paddingTop: 8,
          paddingBottom: 9,
          backgroundColor: colors.bgCard,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          elevation: 12,
          shadowColor: '#17372D',
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.05,
          shadowRadius: 12,
        },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700', marginTop: 2 },
      }}
    >
      <Tab.Screen
        name="Home"
        options={{ tabBarLabel: 'Explore', tabBarIcon: ({ color, size }) => <BusFront color={color} size={size} /> }}
      >
        {(props) => (
          <HomeScreen
            {...props}
            onLoginPress={() => rootNavigation?.navigate('Login')}
            onAccountPress={() => props.navigation.navigate('Account')}
            onTripPress={(tripId) => rootNavigation?.navigate('TripDetails', { tripId })}
          />
        )}
      </Tab.Screen>
      <Tab.Screen
        name="Bookings"
        component={BookingsScreen}
        options={{ tabBarLabel: 'My trips', tabBarIcon: ({ color, size }) => <BusFront color={color} size={size} /> }}
      />
      <Tab.Screen
        name="Tickets"
        component={TicketsScreen}
        options={{ tabBarLabel: 'Tickets', tabBarIcon: ({ color, size }) => <TicketCheck color={color} size={size} /> }}
      />
      <Tab.Screen
        name="Updates"
        component={NotificationsScreen}
        options={{ tabBarLabel: 'Updates', tabBarIcon: ({ color, size }) => <Bell color={color} size={size} /> }}
      />
      <Tab.Screen
        name="Account"
        component={AccountScreen}
        options={{ tabBarLabel: 'Account', tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} /> }}
      />
    </Tab.Navigator>
  );
}
