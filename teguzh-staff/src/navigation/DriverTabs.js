import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { useLang } from '../context/LanguageContext';

import DriverHomeScreen    from '../screens/driver/DriverHomeScreen';
import ManifestScreen      from '../screens/driver/ManifestScreen';
import TelemetryScreen     from '../screens/driver/TelemetryScreen';
import DriverProfileScreen from '../screens/driver/DriverProfileScreen';

const Tab = createBottomTabNavigator();

const TAB_BAR_STYLE = {
  backgroundColor:  colors.bgCard,
  borderTopColor:   colors.border,
  borderTopWidth:   1,
  paddingBottom:    6,
  paddingTop:       6,
  height:           62,
};

export default function DriverTabs() {
  const { t } = useLang();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: TAB_BAR_STYLE,
        tabBarActiveTintColor:   colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', marginTop: 2 },
        tabBarIcon: ({ focused, color, size }) => {
          const icons = {
            DriverHome: focused ? 'home'        : 'home-outline',
            Manifest:   focused ? 'people'      : 'people-outline',
            Telemetry:  focused ? 'speedometer' : 'speedometer-outline',
            DriverProfile: focused ? 'person-circle' : 'person-circle-outline',
          };
          return <Ionicons name={icons[route.name]} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="DriverHome"    component={DriverHomeScreen}    options={{ tabBarLabel: t('tabHome') }} />
      <Tab.Screen name="Manifest"      component={ManifestScreen}      options={{ tabBarLabel: t('tabManifest') }} />
      <Tab.Screen name="Telemetry"     component={TelemetryScreen}     options={{ tabBarLabel: t('tabTelemetry') }} />
      <Tab.Screen name="DriverProfile" component={DriverProfileScreen} options={{ tabBarLabel: t('tabProfile') }} />
    </Tab.Navigator>
  );
}
