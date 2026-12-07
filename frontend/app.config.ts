import type { ExpoConfig } from 'expo/config';

export default ({ config }: { config: ExpoConfig }): ExpoConfig => {
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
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
      },
    },
    android: {
      ...config.android,
      permissions: [
        ...(config.android?.permissions ?? []),
        'CAMERA',
        'READ_MEDIA_IMAGES',
      ],
    },
    extra: config.extra,
  };
};
