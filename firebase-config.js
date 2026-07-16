// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBM6ZsQ9fcLtKrXva5YX1vTGLBYirflhfI",
  authDomain: "msamo-attorneys-apps.firebaseapp.com",
  projectId: "msamo-attorneys-apps",
  storageBucket: "msamo-attorneys-apps.firebasestorage.app",
  messagingSenderId: "536195598150",
  appId: "1:536195598150:web:e2ea08e3e4d164b6bd4747"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Global helpers
window.auth = firebase.auth();
window.db = firebase.firestore();
