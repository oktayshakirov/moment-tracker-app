import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { ThemeProvider, useAppTheme } from "@/shared/theme/ThemeContext";
import { AppDataProvider } from "./database/AppDataProvider";
import { RootNavigator } from "./navigation/RootNavigator";
import { WidgetConfigureShell } from "@/widgets/WidgetConfigureShell";
import { useWidgetConfigureLaunch } from "@/widgets/useWidgetConfigureLaunch";
import { ConsentDialog } from "@/shared/ads/ConsentDialog";
import { ProProvider, usePro } from "./pro/ProContext";

function AppBody() {
  const configure = useWidgetConfigureLaunch();

  if (Platform.OS === "android" && configure.active) {
    return (
      <WidgetConfigureShell
        widgetId={configure.widgetId}
        onDismiss={configure.dismiss}
      />
    );
  }

  return <RootNavigator />;
}

function AppContent() {
  const [AdBannerComponent, setAdBannerComponent] =
    useState<React.ComponentType<{ isPro?: boolean }> | null>(null);
  const [consentCompleted, setConsentCompleted] = useState(false);
  const { isPro } = usePro();

  useEffect(() => {
    if (Constants.appOwnership === "expo") return;
    (async () => {
      try {
        const { default: mobileAds } = await import(
          "react-native-google-mobile-ads"
        );
        await mobileAds().initialize();
        const { AdBanner } = await import("@/shared/ads/BannerAd");
        setAdBannerComponent(() => AdBanner);
      } catch {
        // Native module not available (e.g. Expo Go).
      }
    })();
  }, []);

  return (
    <AppDataProvider>
      <StatusBar style="light" />
      <AppBody />
      {AdBannerComponent && (
        <AdBannerComponent
          key={consentCompleted ? "with-consent" : "pending"}
          isPro={isPro}
        />
      )}
      <ConsentDialog onConsentCompleted={() => setConsentCompleted(true)} />
    </AppDataProvider>
  );
}

/** Without a colour here the area under the banner stays white on Android. */
function ThemedRoot({ children }: { children: React.ReactNode }) {
  const theme = useAppTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>{children}</View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ThemedRoot>
            <ProProvider>
              <AppContent />
            </ProProvider>
          </ThemedRoot>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
