import React, { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import type { ChallengeMapProps } from './ChallengeMap.types';

export default function ChallengeMap({ challengeTitle, challengeLocation, userLocation, liveLocations = [] }: ChallengeMapProps) {
  const mapsConfig = Constants.expoConfig?.extra?.moveWellMaps;
  const mapsKeyConfigured = Platform.OS === 'android'
    ? mapsConfig?.androidApiKeyConfigured
    : mapsConfig?.iosApiKeyConfigured;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!mapsKeyConfigured) return;
    const timer = setTimeout(() => { if (!ready) setFailed(true); }, 12000);
    return () => clearTimeout(timer);
  }, [attempt, mapsKeyConfigured, ready]);
  const point = challengeLocation ?? userLocation ?? liveLocations[0]?.coordinate;
  if (!point) return <View style={styles.empty}><Text style={styles.emptyText}>A map will appear when challenge coordinates or your current location are available.</Text></View>;
  if (!mapsKeyConfigured) {
    const requiredKey = Platform.OS === 'android'
      ? 'GOOGLE_MAPS_ANDROID_API_KEY'
      : 'GOOGLE_MAPS_IOS_API_KEY';
    return <View style={styles.configurationError}><Text style={styles.failedText}>Google Maps is not configured for this {Platform.OS} build. Set {requiredKey} and rebuild the native app.</Text></View>;
  }
  const region = { latitude: point.latitude, longitude: point.longitude, latitudeDelta: 0.015, longitudeDelta: 0.015 };
  return (
    <View style={styles.frame}>
      <MapView key={attempt} provider={PROVIDER_GOOGLE} style={StyleSheet.absoluteFill} initialRegion={region} showsUserLocation={!!userLocation} showsMyLocationButton={!!userLocation} zoomEnabled scrollEnabled onMapReady={() => setReady(true)}>
        {challengeLocation && <Marker coordinate={challengeLocation} title={challengeLocation.label ?? challengeTitle} description="Challenge location" />}
        {liveLocations.map((item) => <Marker key={item.userId} coordinate={item.coordinate} title="Live participant" description={`Updated ${new Date(item.updatedAt).toLocaleTimeString()}`} pinColor="#18A874" />)}
      </MapView>
      {!ready && !failed && <View style={styles.loading}><ActivityIndicator color="#6C4DFF" /><Text style={styles.loadingText}>Loading map...</Text></View>}
      {failed && <View style={styles.failed}><Text style={styles.failedText}>The map could not load. You can still use the challenge details.</Text><TouchableOpacity onPress={() => { setReady(false); setFailed(false); setAttempt((value) => value + 1); }}><Text style={styles.retry}>Retry map</Text></TouchableOpacity></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 220, width: '100%', borderRadius: 14, overflow: 'hidden', marginTop: 12, backgroundColor: '#EEEAF8' },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(248,246,255,0.88)' },
  loadingText: { color: '#35265B', fontSize: 12, fontWeight: '700' },
  failed: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20, backgroundColor: 'rgba(248,246,255,0.96)' },
  configurationError: { minHeight: 86, marginTop: 12, padding: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EFF9' },
  failedText: { color: '#35265B', fontSize: 12, textAlign: 'center' },
  retry: { color: '#6C4DFF', fontSize: 13, fontWeight: '800', padding: 8 },
  empty: { minHeight: 86, marginTop: 12, padding: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EFF9' },
  emptyText: { color: '#615A70', textAlign: 'center', fontSize: 12, lineHeight: 18 },
});
