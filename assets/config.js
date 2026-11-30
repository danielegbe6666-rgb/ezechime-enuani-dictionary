// Site-wide settings. Firebase web config is public by design: security comes from
// the rules in firestore.rules, never from hiding these values.
export const firebaseConfig = {
  apiKey: "AIzaSyDfh24WowmGpwCcrAwhPkNn4Ae0loXggMk",
  authDomain: "ezechime-dictionary.firebaseapp.com",
  projectId: "ezechime-dictionary",
  storageBucket: "ezechime-dictionary.firebasestorage.app",
  messagingSenderId: "431576744934",
  appId: "1:431576744934:web:3b8c4f4200061471424c27",
  measurementId: "G-B8WMBS8RFJ"
};

// The founding administrator. Must match OWNER_EMAIL in firestore.rules.
export const OWNER_EMAIL = "danielegbe6666@gmail.com";

export const SITE = {
  name: "Ezechime Énuani Dictionary",
  shortName: "Énuani Dictionary",
  url: "https://ezechime-enuani-dictionary.vercel.app",
  compiler: "Ndudi Daniel Egbe (Alex)",
  compilerCitation: "Egbe, N. D.",
  place: "Onicha-Ugbo, Aniocha North, Delta State, Nigeria",
  variety: "Ezechime",
  languageTag: "ig-x-ezechime",
  licence: "CC BY-NC 4.0",
  licenceUrl: "https://creativecommons.org/licenses/by-nc/4.0/",
  founded: 2026
};
