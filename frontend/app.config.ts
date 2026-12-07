import type { ExpoConfig } from 'expo/config';

export default ({ config }: { config: ExpoConfig }): ExpoConfig => {
  const fallbackMapsKey = process.env.GOOGLE_MAPS_API_KEY;
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY || fallbackMapsKey;
  const iosMapsKey = process.env.GOOGLE_MAPS_IOS_API_KEY || fallbackMapsKey;

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      [
        'expo-location',
        {
          isAndroidBackgroundLocationEnabled: true,
          isAndroidForegroundServiceEnabled: true,
          isIosBackgroundLocationEnabled: true,
          locationWhenInUsePermission:
            'Allow Fitness Challenge to use your location while you use live challenge sharing.',
          locationAlwaysAndWhenInUsePermission:
            'Allow Fitness Challenge to update your location during an active live sharing session, even when the app is in the background.',
        },
      ],
      [
        'react-native-maps',
        {
          ...(androidMapsKey
            ? { androidGoogleMapsApiKey: androidMapsKey }
            : {}),
          ...(iosMapsKey ? { iosGoogleMapsApiKey: iosMapsKey } : {}),
        },
      ],
      [
        'expo-image-picker',
        {
          cameraPermission:
            'Allow Fitness Challenge to capture workout evidence photos.',
          photosPermission:
            'Allow Fitness Challenge to select workout evidence photos.',
          microphonePermission: false,
        },
      ],
      [
        'expo-sensors',
        {
          motionPermission:
            'Allow Fitness Challenge to read your step count for your goals and activity.',
        },
      ],
    ],
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        NSLocationWhenInUseUsageDescription: 'Allow Fitness Challenge to use your location while you use live challenge sharing.',
        NSLocationAlwaysAndWhenInUseUsageDescription: 'Allow Fitness Challenge to update your location during an active live sharing session, even when the app is in the background.',
      },
    },
    android: {
      ...config.android,
      permissions: [
        ...(config.android?.permissions ?? []),
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'ACCESS_BACKGROUND_LOCATION',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_LOCATION',
        'CAMERA',
        'READ_MEDIA_IMAGES',
      ],
    },
    extra: {
      ...config.extra,
      moveWellMaps: {
        androidApiKeyConfigured: Boolean(androidMapsKey),
        iosApiKeyConfigured: Boolean(iosMapsKey),
      },
    },
  };
};
