/**
 * Firebase Configuration
 * Shared across all pages
 */

const firebaseConfig = {
  apiKey: "AIzaSyDEq8aUhdBPcjYM6H6909DldXAdjhRNWbI",
  authDomain: "time-ff7ed.firebaseapp.com",
  projectId: "time-ff7ed",
  storageBucket: "time-ff7ed.appspot.com",
  messagingSenderId: "842285944784",
  appId: "1:842285944784:web:de483548153abc956033d5",
  measurementId: "G-ZR0BNWGVXJ"
};

// Initialize Firebase (only once)
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

// Make auth and db globally available (no module system, so use window)
window.auth = firebase.auth();
window.db = firebase.firestore();

// Also create aliases without window prefix for convenience
const auth = window.auth;
const db = window.db;

// Persistence is an explicit choice on this device. Existing disk caches are
// cleared before any query when the device has not been marked as trusted.
window.firebaseReady = Promise.all([
  auth.setPersistence(UserStorage.trusted()
    ? firebase.auth.Auth.Persistence.LOCAL
    : firebase.auth.Auth.Persistence.SESSION).catch(() => auth.setPersistence(firebase.auth.Auth.Persistence.NONE)),
  (UserStorage.trusted()
    ? db.enablePersistence({ synchronizeTabs: true })
    : db.clearPersistence()).catch(error => {
      console.warn('Cache locale:', error.code);
      if (!UserStorage.trusted()) {
        // A tab with an active old cache must close before disk data can be removed.
        window.privacyCacheBlocked = true;
      }
    })
]);

let previousUserId = null;
auth.onAuthStateChanged(user => {
  if (previousUserId && previousUserId !== user?.uid) UserStorage.clear(previousUserId);
  previousUserId = user?.uid || null;
});

window.signOutSafely = async function () {
  const uid = auth.currentUser?.uid;
  // Do not discard writes still waiting to be synchronized.
  let timeout;
  try {
    await Promise.race([
      db.waitForPendingWrites(),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Dati ancora da sincronizzare. Riconnettiti e riprova a uscire.')), 8000); })
    ]);
  } finally { clearTimeout(timeout); }
  await auth.signOut();
  if (uid) UserStorage.clear(uid);
  if (UserStorage.trusted()) {
    await db.terminate();
    await db.clearPersistence();
    location.reload();
  }
};
