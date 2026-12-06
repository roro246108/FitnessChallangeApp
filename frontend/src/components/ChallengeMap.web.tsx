import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ChallengeMapProps, MapCoordinate } from './ChallengeMap.types';
import { loadGoogleMaps, type GoogleLatLng, type GoogleMapInstance, type GoogleMarkerInstance } from '../integrations/google/maps/webMapsLoader';

const toLatLng = ({ latitude, longitude }: MapCoordinate): GoogleLatLng => ({ lat: latitude, lng: longitude });

export default function ChallengeMap({ challengeTitle, challengeLocation, userLocation, liveLocations = [] }: ChallengeMapProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<GoogleMapInstance | null>(null);
  const challengeMarker = useRef<GoogleMarkerInstance | null>(null);
  const userMarker = useRef<GoogleMarkerInstance | null>(null);
  const liveMarkers = useRef(new Map<string, GoogleMarkerInstance>());
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  const center = challengeLocation ?? userLocation ?? liveLocations[0]?.coordinate ?? null;

  useEffect(() => {
    let active = true;
    if (!center) return;
    if (!apiKey) {
      void Promise.resolve().then(() => { if (active) setError('Google Maps is not configured for Web. Add a restricted Web Maps API key and reload.'); });
      return () => { active = false; };
    }
    void loadGoogleMaps(apiKey).then((google) => {
      if (!active || !container.current) return;
      map.current = new google.maps.Map(container.current, {
        center: toLatLng(center),
        zoom: 15,
        gestureHandling: 'greedy',
        mapTypeControl: false,
        fullscreenControl: false,
      });
      setLoaded(true);
      setError('');
    }).catch((reason: unknown) => {
      console.warn('Web Google Maps load failed:', reason);
      if (active) setError(reason instanceof Error ? reason.message : 'Google Maps is unavailable. Try again.');
    });
    return () => { active = false; };
    // Map initialization is keyed to the API key and only needs to happen once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, !!center, retryCount]);

  useEffect(() => {
    if (!loaded || !map.current || !window.google) return;
    const google = window.google;
    const mapInstance = map.current;
    const syncMarker = (
      markerRef: React.MutableRefObject<GoogleMarkerInstance | null>,
      coordinate: MapCoordinate | null | undefined,
      title: string,
      label?: string,
    ) => {
      if (!coordinate) { markerRef.current?.setMap(null); markerRef.current = null; return; }
      const position = toLatLng(coordinate);
      if (markerRef.current) markerRef.current.setPosition(position);
      else markerRef.current = new google.maps.Marker({ map: mapInstance, position, title, ...(label ? { label } : {}) });
    };
    syncMarker(challengeMarker, challengeLocation, challengeLocation?.label ?? challengeTitle, 'C');
    syncMarker(userMarker, userLocation, 'Your current location', 'You');
    if (challengeLocation && userLocation) {
      const bounds = new google.maps.LatLngBounds();
      bounds.extend(toLatLng(challengeLocation));
      bounds.extend(toLatLng(userLocation));
      mapInstance.fitBounds(bounds);
    } else if (center) {
      mapInstance.setCenter(toLatLng(center));
      mapInstance.setZoom(15);
    }
  }, [loaded, challengeLocation, userLocation, challengeTitle, center]);

  useEffect(() => {
    if (!loaded || !map.current || !window.google) return;
    const google = window.google;
    const wanted = new Set(liveLocations.map((item) => item.userId));
    for (const [userId, marker] of liveMarkers.current) {
      if (!wanted.has(userId)) { marker.setMap(null); liveMarkers.current.delete(userId); }
    }
    for (const item of liveLocations) {
      const position = toLatLng(item.coordinate);
      const marker = liveMarkers.current.get(item.userId);
      if (marker) marker.setPosition(position);
      else liveMarkers.current.set(item.userId, new google.maps.Marker({
        map: map.current, position, title: `Live participant, updated ${new Date(item.updatedAt).toLocaleTimeString()}`,
        label: 'L',
      }));
    }
  }, [loaded, liveLocations]);

  if (!center) {
    return <View style={styles.message}><Text style={styles.messageText}>A map will appear when challenge coordinates or your current location are available.</Text></View>;
  }
  return (
    <View style={styles.frame}>
      <div ref={container} role="application" aria-label={`${challengeTitle} Google Map`} style={styles.mapElement} />
      {error ? <View style={styles.overlay}><Text style={styles.error}>{error}</Text>{apiKey && <Pressable onPress={() => { setError(''); setLoaded(false); setRetryCount((count) => count + 1); }} style={styles.retry}><Text style={styles.retryText}>Retry map</Text></Pressable>}</View> : !loaded ? <View style={styles.overlay}><ActivityIndicator color="#6C4DFF" /><Text style={styles.overlayText}>Loading Google Maps…</Text></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 220, width: '100%', borderRadius: 14, overflow: 'hidden', marginTop: 12, backgroundColor: '#EEEAF8', position: 'relative' },
  mapElement: { height: '100%', width: '100%', borderRadius: 14 },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, backgroundColor: 'rgba(248,246,255,0.94)' },
  overlayText: { color: '#35265B', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  error: { color: '#983D3D', fontSize: 12, fontWeight: '700', textAlign: 'center', lineHeight: 18 },
  retry: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 12, backgroundColor: '#6C4DFF' },
  retryText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  message: { minHeight: 86, marginTop: 12, padding: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EFF9' },
  messageText: { color: '#615A70', textAlign: 'center', fontSize: 12, lineHeight: 18 },
});
