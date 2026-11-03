import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.clasharena.superadmin",
  appName: "Clash Arena Super Admin",
  webDir: "dist",
  // androidScheme must be http or https: the WebView origin needs a real web
  // origin for localStorage/IndexedDB and Supabase session persistence.
  // The clashadmin:// scheme is registered as an OS deep link in
  // android/app/src/main/AndroidManifest.xml instead.
  server: {
    androidScheme: "https",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#05060f",
      showSpinner: false,
    },
  },
};

export default config;
