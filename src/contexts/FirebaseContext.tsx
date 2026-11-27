/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firebase Authentication & Firestore Context Provider
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

async function syncUserProfile(firebaseUser: User) {
  const safeDisplayName = (firebaseUser.displayName || 'Fiduciary User').slice(0, 120);
  const publicRef = doc(db, 'users', firebaseUser.uid);
  const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'contact');

  try {
    const existingPublic = await getDoc(publicRef);
    if (!existingPublic.exists()) {
      const payload: Record<string, unknown> = {
        uid: firebaseUser.uid,
        displayName: safeDisplayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (firebaseUser.photoURL && firebaseUser.photoURL.length <= 500) {
        payload.photoURL = firebaseUser.photoURL;
      }
      await setDoc(publicRef, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        displayName: safeDisplayName,
        updatedAt: serverTimestamp()
      };
      if (firebaseUser.photoURL && firebaseUser.photoURL.length <= 500) {
        updatePayload.photoURL = firebaseUser.photoURL;
      }
      await updateDoc(publicRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }

  if (firebaseUser.email) {
    try {
      const existingPrivate = await getDoc(privateRef);
      if (!existingPrivate.exists()) {
        await setDoc(privateRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email.slice(0, 254),
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(privateRef, {
          email: firebaseUser.email.slice(0, 254),
          updatedAt: serverTimestamp()
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}/private/contact`);
    }
  }

  try {
    const idToken = await firebaseUser.getIdToken();
    await fetch('/api/me', {
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    });
  } catch (err) {
    console.error('Failed to synchronize user with backend:', err);
  }
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (currentUser && currentUser.emailVerified) {
        try {
          await syncUserProfile(currentUser);
        } catch (err) {
          console.error('Failed to sync user profile:', err);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Google Sign-In failed.';
      setAuthError(msg);
      console.error('Google Sign-In error:', error);
    } finally {
      setIsSigningIn(false);
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign out failed.';
      setAuthError(msg);
    }
  };

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isSigningIn,
        authError,
        signInWithGoogle,
        signOutUser
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used within a FirebaseProvider');
  }
  return ctx;
}
