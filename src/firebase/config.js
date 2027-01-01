import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

/**
 * Paste your Firebase project web app configuration below to connect
 * Campus Reserve to live Firebase Auth and Cloud Firestore.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyBLJbZeHwmAcHj-Uuz1-VChlTh8RyaZhtw',
  authDomain: 'campus-reserve-a835f.firebaseapp.com',
  projectId: 'campus-reserve-a835f',
  storageBucket: 'campus-reserve-a835f.firebasestorage.app',
  messagingSenderId: '951098179104',
  appId: '1:951098179104:web:87cf010cd3a02658618645',
};

export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  Boolean(firebaseConfig.projectId) &&
  !firebaseConfig.apiKey.startsWith('YOUR_') &&
  !firebaseConfig.projectId.startsWith('YOUR_');

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
