import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, getAuth, GoogleAuthProvider, isSignInWithEmailLink, sendSignInLinkToEmail,
  signInWithCredential, signInWithEmailLink, signInWithPopup, signOut,
} from 'firebase/auth';
import { emulateAuth, firebaseConfig } from './config';

if (!Object.values(firebaseConfig).every(Boolean)) {
  throw new Error('FirebaseのWebアプリ設定を .env.local に入力してください。');
}
export const auth = getAuth(initializeApp(firebaseConfig));
const emulatorOrigin = 'http://127.0.0.1:9099';
if (emulateAuth) connectAuthEmulator(auth, emulatorOrigin);

const pendingKey = 'plana.emailLink.' + auth.app.options.projectId;

export function google() {
  if (emulateAuth && auth.emulatorConfig) {
    // Firebase's Auth emulator accepts test claims. Its regular popup would
    // still require Google's external scripts before showing the test UI.
    const testAccount = { sub: 'plana-google-demo', email: 'google@example.test', email_verified: true };
    return signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify(testAccount)));
  }
  return signInWithPopup(auth, new GoogleAuthProvider());
}

// Only the local emulator exposes test mail. Match the exact continuation
// URL so resends and other tabs cannot surface an unrelated link.
async function testMail(email: string, callback: string) {
  const endpoint = emulatorOrigin + '/emulator/v1/projects/demo-plana/oobCodes';
  const response = await fetch(endpoint, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000) });
  if (!response.ok) return;
  const { oobCodes } = await response.json();
  for (const entry of oobCodes) {
    if (entry.requestType !== 'EMAIL_SIGNIN' || entry.email.toLowerCase() !== email.toLowerCase()) continue;
    const link = new URL(entry.oobLink);
    if (link.origin === emulatorOrigin && link.pathname === '/emulator/action'
      && link.searchParams.get('mode') === 'signIn' && link.searchParams.get('continueUrl') === callback) {
      return link.href;
    }
  }
}

export async function sendLink(email: string) {
  // Never pass the destination address in the URL. On another device the
  // person must supply the address again before Firebase can redeem the link.
  const url = new URL(location.pathname, location.origin);
  if (emulateAuth) url.searchParams.set('request', crypto.randomUUID());
  await sendSignInLinkToEmail(auth, email, { url: url.href, handleCodeInApp: true });
  try { localStorage.setItem(pendingKey, email); } catch { /* Re-enter on return. */ }
  if (emulateAuth && auth.emulatorConfig) {
    return testMail(email, url.href).catch(() => undefined);
  }
}

export function pendingEmail() {
  try { return localStorage.getItem(pendingKey) ?? ''; } catch { return ''; }
}

export function isEmailLink(url: string) {
  return isSignInWithEmailLink(auth, url);
}

export async function completeLink(email: string, url: string) {
  await signInWithEmailLink(auth, email, url);
  try { localStorage.removeItem(pendingKey); } catch { /* Storage is optional. */ }
}

export async function logout() {
  await signOut(auth);
}
