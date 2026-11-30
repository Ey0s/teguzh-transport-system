import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import LoadingScreen  from '../components/LoadingScreen';
import LoginScreen    from '../screens/LoginScreen';
import DriverTabs     from './DriverTabs';
import InspectorTabs  from './InspectorTabs';

const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  const { user, loading } = useAuth();

  if (loading) return <LoadingScreen />;

  const role = user?.role?.toUpperCase();

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
        {!user ? (
          <Stack.Screen name="Login" component={LoginScreen} />
        ) : role === 'DRIVER' ? (
          <Stack.Screen name="DriverApp" component={DriverTabs} />
        ) : (
          // INSPECTOR (and any other authorized future role)
          <Stack.Screen name="InspectorApp" component={InspectorTabs} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
