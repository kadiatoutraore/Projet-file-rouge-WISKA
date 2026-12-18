import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Remplacez ce bloc par celui copié depuis Firebase :
const firebaseConfig = {
  apiKey: "COLLEZ_VOTRE_API_KEY",
  authDomain: "wiska-app-1ddbd.firebaseapp.com",
  projectId: "wiska-app-1ddbd",
  storageBucket: "wiska-app-1ddbd.firebasestorage.app",
  messagingSenderId: "799533010215",
  appId: "1:799533010215:web:300407c2c3ee22ba05ad02"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export async function sendWiskaMessage(roomId, payload) {
  const safeRoomId = roomId || "room-general";
  const messagesRef = collection(db, "rooms", safeRoomId, "messages");
  return addDoc(messagesRef, {
    ...payload,
    createdAt: serverTimestamp()
  });
}

export function listenMessages(roomId, callback) {
  const safeRoomId = roomId || "room-general";
  const messagesQuery = query(
    collection(db, "rooms", safeRoomId, "messages"),
    orderBy("createdAt", "asc")
  );
  return onSnapshot(messagesQuery, (snapshot) => {
    const messages = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    callback(messages);
  });
}