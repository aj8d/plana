import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, getAuth, GoogleAuthProvider, isSignInWithEmailLink, sendSignInLinkToEmail,
  signInWithEmailLink, signInWithPopup, signOut,
} from 'firebase/auth';
import { emulateAuth, firebaseConfig } from './config';

if (!Object.values(firebaseConfig).every(Boolean)) {
  throw new Error('FirebaseのWebアプリ設定を .env.local に入力してください。');
}
export const auth = getAuth(initializeApp(firebaseConfig));
if (emulateAuth) connectAuthEmulator(auth, 'http://127.0.0.1:9099');

const pendingKey = 'plana.emailLink.' + auth.app.options.projectId;

export function google() {
  return signInWithPopup(auth, new GoogleAuthProvider());
}

export async function sendLink(email: string) {
  // Never pass the destination address in the URL. On another device the
  // person must supply the address again before Firebase can redeem the link.
  await sendSignInLinkToEmail(auth, email, {
    url: new URL(location.pathname, location.origin).href,
    handleCodeInApp: true,
  });
  try { localStorage.setItem(pendingKey, email); } catch { /* Re-enter on return. */ }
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
