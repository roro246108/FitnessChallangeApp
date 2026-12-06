import type { ExpoConfig } from 'expo/config';

export default ({ config }: { config: ExpoConfig }): ExpoConfig => {
  const fallbackMapsKey = process.env.GOOGLE_MAPS_API_KEY;
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY || fallbackMapsKey;
  const iosMapsKey = process.env.GOOGLE_MAPS_IOS_API_KEY || fallbackMapsKey;
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      'expo-location',
      ['react-native-maps', { ...(androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}), ...(iosMapsKey ? { iosGoogleMapsApiKey: iosMapsKey } : {}) }],
      ['expo-image-picker', { cameraPermission: 'Allow Fitness Challenge to take workout evidence photos.', photosPermission: 'Allow Fitness Challenge to select workout evidence photos.' }],
    ],
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        NSLocationWhenInUseUsageDescription: 'Your location can be shown on the challenge map while you use the app.',
      },
    },
    android: {
      ...config.android,
      permissions: [...(config.android?.permissions ?? []), 'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'CAMERA', 'READ_MEDIA_IMAGES'],
    },
  };
};
