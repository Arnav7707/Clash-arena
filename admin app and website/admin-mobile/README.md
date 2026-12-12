# CLASH ARENA Super Admin (Android)

Mobile Super Admin app for CLASH ARENA. React 18 + Vite 6 + TypeScript + Capacitor 8,
built as a debug APK in the cloud with Codemagic.

This folder is **self-contained**: every mobile file lives under `admin-mobile/`, so it
cannot collide with the player website.

## Repository layout

```
/
├── codemagic.yaml              <-- Codemagic config (repository ROOT only)
└── admin-mobile/
    ├── package.json
    ├── package-lock.json
    ├── index.html
    ├── vite.config.ts
    ├── tsconfig.json
    ├── tsconfig.app.json
    ├── tsconfig.node.json
    ├── capacitor.config.ts
    ├── .env.example
    ├── .gitignore
    ├── public/
    ├── src/
    │   ├── main.tsx
    │   ├── App.tsx
    │   ├── lib/supabase.ts
    │   ├── auth/AdminAuthContext.tsx
    │   ├── auth/LoginPage.tsx
    │   ├── components/DashboardLayout.tsx
    │   ├── pages/*.tsx
    │   └── styles/index.css
    └── android/                <-- real Capacitor Android project (committed)
        ├── build.gradle
        ├── variables.gradle
        ├── gradle/wrapper/…
        └── app/
            ├── build.gradle
            └── src/main/AndroidManifest.xml
```

## Features

- **Auth**: Email/password, Google OAuth, GitHub OAuth (no phone/OTP).
- **Super Admin gate**: `is_super_admin()` RPC first, `profiles.role` fallback; non-admins see Access Denied.
- **Screens**: Overview, Tournaments, Players, Matches, Withdrawals, Notifications, Support, Audit, AI Assistant, Settings.
- **AI Assistant**: calls the already-deployed `super-admin-ai` Edge Function
  (`mistralai/mistral-7b-instruct:free` only, Emergency Stop, audit logging,
  `FREE_LIMIT_REACHED` handled). No paid model is ever used.
- **Supabase project**: `your-project` (anon key only, never service-role).

## Local development

```bash
cd admin-mobile
cp .env.example .env        # then paste your anon key
npm ci
npm run dev                 # http://localhost:5174
```

## Building the Android project

```bash
cd admin-mobile
npm ci
npm run build               # tsc -b && vite build -> dist/
npx cap sync android        # copies dist/ into android/app/src/main/assets/public
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

`npx cap sync android` is required after every web build. Do **not** run `npx cap add android`
again — the `android/` project already exists and re-adding it would overwrite the
custom deep-link intent filter described below.

## Codemagic (cloud APK, no signing needed)

1. `codemagic.yaml` must sit at the **repository root**, next to `admin-mobile/`.
2. In Codemagic, connect `Arnav7707/Clash-arena` and select the `android-debug` workflow.
3. Create an environment variable group named **`supabase_env`** containing:
   - `VITE_SUPABASE_URL` = `https://your-project.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = your anon key (mark as secret)
4. Start the build and download `app-debug.apk` from the Artifacts section.

The workflow runs `npm ci` → `npm run build` → `npx cap sync android` →
`./gradlew assembleDebug` with `working_directory: admin-mobile`, Node 22 and JDK 21
(Capacitor 8 requires Node 22; AGP 8.13 requires JDK 17+).

## Auth deep links (one-time Supabase dashboard setting)

The Android app registers the `clashadmin://` scheme:

- `AndroidManifest.xml` → intent filter `scheme="clashadmin" host="auth"`
- `capacitor.config.ts` → `server.androidScheme` stays `https` (the WebView origin must be a
  real web origin for session storage; `clashadmin` is only the OS-level deep link)
- `AdminAuthContext` → handles both `clashadmin://auth/callback?code=…` (PKCE) and
  `clashadmin://auth/callback#access_token=…` (implicit)

In Supabase → Authentication → URL Configuration → Redirect URLs, add:

```
clashadmin://auth/callback
```

No Supabase project changes, migrations or Edge Function redeploys are required.

## Security notes

- Only the anon key is bundled; no service-role key exists in the client.
- Super Admin status is verified through the database, not by client-side routing alone.
- RLS policies stay in force for every query.
- `.env` is gitignored; only `.env.example` with placeholders is committed.

## License and ownership

This software is proprietary. All rights reserved.
Copying, modifying, or distributing this code without written permission is not allowed.

See SECURITY.md in the repository root for vulnerability reporting.
