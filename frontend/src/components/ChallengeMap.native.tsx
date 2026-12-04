import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import type { ChallengeMapProps } from './ChallengeMap.types';

export default function ChallengeMap({ challengeTitle, challengeLocation, userLocation }: ChallengeMapProps) {
  const [ready, setReady] = useState(false);
  const point = challengeLocation ?? userLocation ?? undefined;
  if (!point) {
    return <View style={styles.empty}><Text style={styles.emptyText}>A map will appear when challenge coordinates or your current location are available.</Text></View>;
  }
  const region = { latitude: point.latitude, longitude: point.longitude, latitudeDelta: 0.015, longitudeDelta: 0.015 };
  return (
    <View style={styles.frame}>
      <MapView
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        showsUserLocation={!!userLocation}
        showsMyLocationButton={!!userLocation}
        zoomEnabled
        scrollEnabled
        onMapReady={() => setReady(true)}
      >
        {challengeLocation && <Marker coordinate={challengeLocation} title={challengeLocation.label ?? challengeTitle} description="Challenge location" />}
      </MapView>
      {!ready && <View style={styles.loading}><ActivityIndicator color="#6C4DFF" /><Text style={styles.loadingText}>Loading map…</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 220, width: '100%', borderRadius: 14, overflow: 'hidden', marginTop: 12, backgroundColor: '#EEEAF8' },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(248,246,255,0.88)' },
  loadingText: { color: '#35265B', fontSize: 12, fontWeight: '700' },
  empty: { minHeight: 86, marginTop: 12, padding: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EFF9' },
  emptyText: { color: '#615A70', textAlign: 'center', fontSize: 12, lineHeight: 18 },
});
