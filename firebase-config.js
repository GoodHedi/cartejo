// Base partagée de la carte (Firebase Firestore, gratuit).
// Remplace null par l'objet firebaseConfig donné par la console Firebase :
// Paramètres du projet > Vos applications > Application Web. Exemple :
// window.FIREBASE_CONFIG = { apiKey: "...", authDomain: "...", projectId: "...", storageBucket: "...", messagingSenderId: "...", appId: "..." };
// Tant que c'est null, chaque navigateur garde ses propres captures (pas de partage).
window.FIREBASE_CONFIG = null;
