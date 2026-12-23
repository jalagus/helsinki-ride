import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { BikeProvider } from '../bike/BikeContext';

export default function RootLayout() {
  return (
    <BikeProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: '#0e1116' }, headerTintColor: '#e6edf3',
        contentStyle: { backgroundColor: '#0e1116' }, headerShadowVisible: false,
      }}>
        <Stack.Screen name="index" options={{ title: 'Helsinki Ride · bike check' }} />
      </Stack>
    </BikeProvider>
  );
}
