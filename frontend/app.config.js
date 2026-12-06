module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    [
      'react-native-maps',
      {
        androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY,
        iosGoogleMapsApiKey: process.env.GOOGLE_MAPS_IOS_API_KEY,
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission: 'Allow Fitness Challenge to use your location to show challenge locations.',
      },
    ],
    [
      'expo-image-picker',
      {
        cameraPermission: 'Allow Fitness Challenge to take workout evidence photos.',
        photosPermission: 'Allow Fitness Challenge to select workout evidence photos.',
        microphonePermission: false,
      },
    ],
  ],
});
