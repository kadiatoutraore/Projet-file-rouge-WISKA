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

// Remplacez apiKey par la vraie clé Web du projet Firebase `wiska-app-1ddbd`
const firebaseConfig = {
  apiKey: "$key = (Get-Clipboard -Raw).Trim() -replace '[\r\n]', ''$key.Length",
  authDomain: "wiska-app-1ddbd.firebaseapp.com",
  projectId: "wiska-app-1ddbd",
  storageBucket: "wiska-app-1ddbd.firebasestorage.app",
  messagingSenderId: "799533010215",
  appId: "1:799533010215:web:300407c2c3ee22ba05ad02"
};

const hasValidApiKey =
  typeof firebaseConfig.apiKey === "string" &&
  firebaseConfig.apiKey.trim() !== "" &&
  !firebaseConfig.apiKey.includes("$key = (Get-Clipboard -Raw).Trim() -replace '[\r\n]', ''$key.Length");

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

function storageKey(roomId) {
  return `wiska_messages_${roomId}`;
}

function readLocalMessages(roomId) {
  try {
    const raw = localStorage.getItem(storageKey(roomId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalMessages(roomId, messages) {
  try {
    localStorage.setItem(storageKey(roomId), JSON.stringify(messages));
  } catch {
    // Ignore si quota localStorage atteint
  }
}

function notifyLocalListeners(roomId) {
  window.dispatchEvent(new CustomEvent("wiska-local-messages", { detail: { roomId } }));
}

function saveOfflineMessage(roomId, record) {
  const localList = readLocalMessages(roomId);
  localList.push({
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...record,
    _offline: true
  });
  writeLocalMessages(roomId, localList);
  notifyLocalListeners(roomId);
}

/**
 * Envoie un message dans Firestore (`rooms/{roomId}/messages`),
 * avec repli local en cas d'erreur réseau ou de clé manquante.
 */
export async function sendWiskaMessage(roomId, payload = {}) {
  const safeRoomId = String(roomId || "room-general").trim() || "room-general";
  const record = {
    sender_name: payload.sender_name || "Anonyme",
    sender_avatar: payload.sender_avatar || "",
    text: payload.text || "",
    is_file: Boolean(payload.is_file),
    created_at: new Date().toISOString()
  };

  if (!hasValidApiKey) {
    const err = new Error("apiKey Firebase manquante");
    saveOfflineMessage(safeRoomId, record);
    return { offline: true, error: err };
  }

  try {
    const messagesRef = collection(db, "rooms", safeRoomId, "messages");
    return await addDoc(messagesRef, { ...record, createdAt: serverTimestamp() });
  } catch (err) {
    saveOfflineMessage(safeRoomId, record);
    return { offline: true, error: err };
  }
}

/**
 * Rejoue les messages locaux (`_offline: true`) vers Firestore.
 */
export async function syncLocalMessagesToFirestore(roomId) {
  const safeRoomId = String(roomId || "room-general").trim() || "room-general";
  const localList = readLocalMessages(safeRoomId);
  const pending = localList.filter((m) => m._offline);

  if (!hasValidApiKey || pending.length === 0) {
    return { synced: 0, remaining: pending.length };
  }

  const messagesRef = collection(db, "rooms", safeRoomId, "messages");
  const remaining = [];
  let synced = 0;

  for (const msg of localList) {
    if (!msg._offline) continue;
    try {
      await addDoc(messagesRef, {
        sender_name: msg.sender_name || "Anonyme",
        sender_avatar: msg.sender_avatar || "",
        text: msg.text || "",
        is_file: Boolean(msg.is_file),
        created_at: msg.created_at || new Date().toISOString(),
        createdAt: serverTimestamp()
      });
      synced += 1;
    } catch {
      remaining.push(msg);
    }
  }

  writeLocalMessages(safeRoomId, remaining);
  notifyLocalListeners(safeRoomId);
  return { synced, remaining: remaining.length };
}

/**
 * Écoute les messages Firestore en temps réel et fusionne les messages locaux.
 */
export function listenMessages(roomId, callback, onError) {
  const safeRoomId = String(roomId || "room-general").trim() || "room-general";
  let remoteMessages = [];
  let remoteError = !hasValidApiKey ? new Error("apiKey Firebase manquante") : null;

  const emitMerged = () => {
    const merged = [...remoteMessages, ...readLocalMessages(safeRoomId)];
    if (typeof callback === "function") {
      callback(merged, { offline: Boolean(remoteError), error: remoteError });
    }
  };

  emitMerged();

  const onLocalEvent = (event) => {
    if (event.detail?.roomId === safeRoomId) {
      emitMerged();
    }
  };
  window.addEventListener("wiska-local-messages", onLocalEvent);

  if (!hasValidApiKey) {
    if (typeof onError === "function") onError(remoteError);
    return () => window.removeEventListener("wiska-local-messages", onLocalEvent);
  }

  const messagesQuery = query(
    collection(db, "rooms", safeRoomId, "messages"),
    orderBy("createdAt", "asc")
  );

  const unsubscribeFirestore = onSnapshot(
    messagesQuery,
    (snapshot) => {
      remoteError = null;
      remoteMessages = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      syncLocalMessagesToFirestore(safeRoomId).catch(() => {});
      emitMerged();
    },
    (error) => {
      remoteError = error;
      emitMerged();
      if (typeof onError === "function") onError(error);
    }
  );

  return () => {
    window.removeEventListener("wiska-local-messages", onLocalEvent);
    unsubscribeFirestore();
  };
}

export function retryFirestoreConnection(roomId = "room-general") {
  notifyLocalListeners(roomId);
  return syncLocalMessagesToFirestore(roomId);
}