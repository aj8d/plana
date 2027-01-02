// Opt in to the emulator only in the dedicated local Vite mode. No real
// project settings are used in that mode, even if .env.local exists.
export const emulateAuth = import.meta.env.DEV && import.meta.env.MODE === 'auth-emulator';
export const firebaseConfig = emulateAuth ? {
  apiKey: 'demo-plana-local', authDomain: 'demo-plana.firebaseapp.com',
  projectId: 'demo-plana', appId: '1:123456789:web:demo-plana',
} : {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Only a completely unconfigured prototype uses the previous local planner.
// A partial configuration or a failed SDK load must not open that planner.
export const authEnabled = Object.values(firebaseConfig).some(Boolean);

export async function loadAuth() {
  if (!authEnabled) return null;
  try {
    const client = await import('./client');
    await client.auth.authStateReady();
    return client;
  } catch {
    return null;
  }
}
