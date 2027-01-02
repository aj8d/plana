import { getFirestore } from 'firebase/firestore';
import { auth } from './auth/client';

export { auth };
export const db = getFirestore(auth.app);

export function getFirebaseServices() {
  return { auth, db, projectId: auth.app.options.projectId! };
}
