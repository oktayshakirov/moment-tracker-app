require("dotenv").config();

module.exports = {
  expo: {
    name: "Moment Tracker",
    slug: "moment-tracker",
    scheme: "momenttracker",
    version: "1.6.0",
    orientation: "portrait",
    icon: "./assets/icon.jpg",
    userInterfaceStyle: "dark",
    newArchEnabled: true,
    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#1C2127",
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.shadev.momenttracker",
      entitlements: {
        "com.apple.security.application-groups": [
          "group.com.shadev.momenttracker",
        ],
      },
      infoPlist: {
        NSPhotoLibraryUsageDescription:
          "Choose a photo as the background for your moments.",
        GADApplicationIdentifier: "ca-app-pub-5852582960793521~7118166594",
        NSUserTrackingUsageDescription:
          "This allows us to show you relevant ads and support Moment Tracker.",
        LSApplicationQueriesSchemes: ["googlegmail", "ms-outlook"],
      },
    },
    android: {
      adaptiveIcon: {
        foregroundImage: "./assets/splash-icon.png",
        backgroundColor: "#1C2127",
      },
      edgeToEdgeEnabled: true,
      predictiveBackGestureEnabled: false,
      permissions: [
        "com.google.android.gms.permission.AD_ID",
      ],
      package: "com.shadev.momenttracker",
    },
    web: {
      favicon: "./assets/icon.jpg",
    },
    extra: {
      revenueCatApiKeyIos:
        process.env.REVENUECAT_API_KEY_IOS ?? process.env.REVENUECAT_API_KEY,
      revenueCatApiKeyAndroid:
        process.env.REVENUECAT_API_KEY_ANDROID ??
        process.env.REVENUECAT_API_KEY,
    },
    plugins: [
      [
        "expo-splash-screen",
        {
          backgroundColor: "#1C2127",
          image: "./assets/splash-icon.png",
          imageWidth: 180,
          resizeMode: "contain",
        },
      ],
      "expo-sqlite",
      "expo-mail-composer",
      "@react-native-community/datetimepicker",
      [
        "expo-image-picker",
        {
          photosPermission:
            "Allow Moment Tracker to use photos for your moment backgrounds.",
          microphonePermission: false,
        },
      ],
      "expo-font",
      [
        "react-native-android-widget",
        {
          widgets: [
            {
              // Small (2x2) — mirrors the iOS systemSmall family.
              name: "Preview",
              label: "Moment Tracker",
              description: "Choose a moment to show on your home screen",
              minWidth: "110dp",
              minHeight: "110dp",
              targetCellWidth: 2,
              targetCellHeight: 2,
              resizeMode: "none",
              // 30 minutes, the shortest Android allows
              updatePeriodMillis: 1800000,
              widgetFeatures: "reconfigurable|configuration_optional",
            },
            {
              // Medium (4x2) — mirrors the iOS systemMedium family. Fixed size,
              // non-resizable, so it always lands as a full 4-wide card like iOS.
              name: "PreviewMedium",
              label: "Moment Tracker (Wide)",
              description: "Choose a moment to show on your home screen",
              minWidth: "276dp",
              minHeight: "110dp",
              targetCellWidth: 4,
              targetCellHeight: 2,
              resizeMode: "none",
              // 30 minutes, the shortest Android allows
              updatePeriodMillis: 1800000,
              widgetFeatures: "reconfigurable|configuration_optional",
            },
          ],
        },
      ],
      "expo-tracking-transparency",
      [
        "react-native-google-mobile-ads",
        {
          androidAppId: "ca-app-pub-5852582960793521~3595564418",
          iosAppId: "ca-app-pub-5852582960793521~7118166594",
        },
      ],
    ],
  },
};
