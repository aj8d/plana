import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

//jjjjjjjjjjj

const { apiKey, authDomain, projectId, appId } = firebaseConfig;
if (!apiKey || !authDomain || !projectId || !appId) {
  throw new Error("FirebaseのWebアプリ設定を .env.local に入力してください。");
}

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

export function getFirebaseServices() {
  return { auth, db, projectId };
}
