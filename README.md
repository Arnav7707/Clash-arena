# CLASH ARENA Super Admin Android App

A completely separate mobile-first Super Admin application for CLASH ARENA, built with React, Vite, and Capacitor for Android APK generation.

## Features

- **Secure Authentication**: Email/Password and Google OAuth via Supabase Auth
- **Super Admin Role Verification**: Server-side role checking, only super admins can access
- **Dashboard Overview**: Live statistics from Supabase (players, tournaments, withdrawals)
- **Tournament Management**: Create, edit, publish tournaments
- **Player Management**: View and manage player accounts
- **Match Management**: Manage matches and room credentials
- **Withdrawal Management**: Handle winnings and withdrawal requests
- **Notifications**: Send announcements to users
- **Support Tickets**: Manage support requests
- **Audit Logs**: Track all admin activities
- **Super Admin AI Assistant**: Integrated with existing `super-admin-ai` Edge Function (OpenRouter, mistralai/mistral-7b-instruct:free only, Emergency Stop, audit logging)
- **Settings**: Account and app configuration

## Tech Stack

- React 18 + TypeScript
- Vite 6
- Tailwind CSS 4
- React Router DOM
- Supabase JS Client
- Capacitor 8 (Android)

## Setup

1. Copy environment variables:
```bash
cp .env.example .env
```

2. Edit `.env` with your Supabase credentials (use the existing project: your-project):
```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

3. Install dependencies:
```bash
npm install
```

4. Run development server:
```bash
npm run dev
```

## Build for Android APK

This app uses Capacitor to build Android APK. You need Android Studio/SDK/Gradle in your environment.

```bash
# Build web assets
npm run build

# Add Android platform (first time)
npx cap add android

# Sync web assets to Android
npx cap sync

# Open in Android Studio
npx cap open android
```

In Android Studio:
1. Sync Gradle
2. Build > Build Bundle(s) / APK(s) > Build APK(s)
3. APK will be in `android/app/build/outputs/apk/debug/`

## Security

- Uses only Supabase anon key in frontend (never service role key)
- All admin operations protected by Super Admin role verification
- RLS policies enforced on all database operations
- Session persistence with secure token refresh
- Reuses existing `super-admin-ai` Edge Function (already deployed)
- OpenRouter uses free model only with FREE_LIMIT_REACHED handling

## Notes

- This is a completely separate app from the player interface
- Uses the same Supabase project (your-project)
- Preserves all existing player website functionality
- The `super-admin-ai` Edge Function is already deployed and reused as-is

## License and ownership

This software is proprietary. All rights reserved.
Copying, modifying, or distributing this code without written permission is not allowed.

## Vulnerability reporting

See [SECURITY.md](SECURITY.md) for how to report vulnerabilities.
Do not commit secrets. Use `.env` locally and keep it gitignored.
