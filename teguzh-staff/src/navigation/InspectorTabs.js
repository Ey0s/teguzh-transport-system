import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { useLang } from '../context/LanguageContext';
import { BoardingLogProvider } from '../context/BoardingLogContext';

import ScanScreen              from '../screens/inspector/ScanScreen';
import ManifestScreen          from '../screens/driver/ManifestScreen';
import BoardingLogScreen       from '../screens/inspector/BoardingLogScreen';
import InspectorSupportScreen  from '../screens/inspector/InspectorSupportScreen';
import InspectorProfileScreen  from '../screens/inspector/InspectorProfileScreen';

const Tab = createBottomTabNavigator();

const TAB_BAR_STYLE = {
  backgroundColor:  colors.bgCard,
  borderTopColor:   colors.border,
  borderTopWidth:   1,
  paddingBottom:    6,
  paddingTop:       6,
  height:           62,
};

// BoardingLogProvider wraps inspector tabs so scan results persist across tab switches
export default function InspectorTabs() {
  const { t } = useLang();

  return (
    <BoardingLogProvider>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarStyle: TAB_BAR_STYLE,
          tabBarActiveTintColor:   colors.accent,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600', marginTop: 2 },
          tabBarIcon: ({ focused, color, size }) => {
            const icons = {
              Scan:              focused ? 'qr-code'          : 'qr-code-outline',
              InspectorManifest: focused ? 'people'            : 'people-outline',
              BoardingLog:       focused ? 'list'             : 'list-outline',
              InspectorSupport:  focused ? 'headset'          : 'headset-outline',
              InspectorProfile:  focused ? 'person-circle'    : 'person-circle-outline',
            };
            return <Ionicons name={icons[route.name]} size={size} color={color} />;
          },
        })}
      >
        <Tab.Screen name="Scan"             component={ScanScreen}             options={{ tabBarLabel: t('tabScan') }} />
        <Tab.Screen name="InspectorManifest" component={ManifestScreen}         options={{ tabBarLabel: t('tabPassengers') }} />
        <Tab.Screen name="BoardingLog"      component={BoardingLogScreen}      options={{ tabBarLabel: t('tabLog') }} />
        <Tab.Screen name="InspectorSupport" component={InspectorSupportScreen} options={{ tabBarLabel: t('tabSupport') }} />
        <Tab.Screen name="InspectorProfile" component={InspectorProfileScreen} options={{ tabBarLabel: t('tabProfile') }} />
      </Tab.Navigator>
    </BoardingLogProvider>
  );
}
