// WISKA/Script/chat.js - Version Temps Réel Firestore + Repli Local + Gestion Dynamique des Contacts
import { sendWiskaMessage, listenMessages } from './supabase-config.js';

function escapeHtml(value = '') {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatTime(value) {
    let date;
    if (value && typeof value.toDate === 'function') {
        date = value.toDate();
    } else if (value) {
        date = new Date(value);
    } else {
        date = new Date();
    }
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

document.addEventListener('DOMContentLoaded', () => {
    const loginUrl = window.location.pathname.includes('/WISKA/')
        ? 'index.html'
        : './WISKA/index.html';

    // 1. Vérification de l'utilisateur connecté
    const savedUser = localStorage.getItem('wiska_user');
    if (!savedUser) {
        window.location.href = loginUrl;
        return;
    }

    let currentUser;
    try {
        currentUser = JSON.parse(savedUser);
    } catch {
        localStorage.removeItem('wiska_user');
        window.location.href = loginUrl;
        return;
    }

    const defaultAvatar =
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150';

    // Injection des infos utilisateur dans le header
    const nameElem = document.getElementById('current-user-name');
    const avatarElem = document.getElementById('current-user-avatar');
    const settingsInput = document.getElementById('settings-username');

    if (nameElem) nameElem.innerText = currentUser.name || 'Utilisateur';
    if (avatarElem) avatarElem.src = currentUser.avatar || defaultAvatar;
    if (settingsInput) settingsInput.value = currentUser.name || '';

    // 2. Gestion des Onglets (Discussions / Contacts / Paramètres)
    const btnDisc = document.getElementById('tab-btn-discussions');
    const btnCont = document.getElementById('tab-btn-contacts');
    const btnSett = document.getElementById('tab-btn-settings');

    const viewDisc = document.getElementById('side-view-discussions');
    const viewCont = document.getElementById('side-view-contacts');
    const viewSett = document.getElementById('side-view-settings');

    function switchTab(tabName) {
        if (viewDisc) viewDisc.classList.toggle('hidden', tabName !== 'discussions');
        if (viewCont) viewCont.classList.toggle('hidden', tabName !== 'contacts');
        if (viewSett) viewSett.classList.toggle('hidden', tabName !== 'settings');

        const activeClass =
            'flex-1 py-3 text-center border-b-2 border-blue-500 text-blue-400 font-bold cursor-pointer';
        const idleClass =
            'flex-1 py-3 text-center text-slate-400 hover:text-slate-200 cursor-pointer';

        if (btnDisc) btnDisc.className = tabName === 'discussions' ? activeClass : idleClass;
        if (btnCont) btnCont.className = tabName === 'contacts' ? activeClass : idleClass;
        if (btnSett) btnSett.className = tabName === 'settings' ? activeClass : idleClass;
    }

    if (btnDisc) btnDisc.addEventListener('click', () => switchTab('discussions'));
    if (btnCont) btnCont.addEventListener('click', () => switchTab('contacts'));
    if (btnSett) btnSett.addEventListener('click', () => switchTab('settings'));

    // 3. Gestion dynamique des contacts et salons
    let activeTargetId = 'room-general';
    let activeTargetName = '# Général';
    let unsubscribeMessages = null;
    let isSending = false;

    const defaultContacts = [
        {
            id: 'contact-ousmane',
            name: 'Ousmane Camara',
            status: '● En ligne',
            avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150'
        },
        {
            id: 'contact-suzie',
            name: 'Suzie Valentin',
            status: '● En ligne',
            avatar: defaultAvatar
        }
    ];

    if (!localStorage.getItem('wiska_contacts')) {
        localStorage.setItem('wiska_contacts', JSON.stringify(defaultContacts));
    }

    function renderContactsList() {
        const container = document.getElementById('contacts-list-container');
        if (!container) return;

        const contacts = JSON.parse(localStorage.getItem('wiska_contacts') || '[]');
        container.innerHTML = '';

        contacts.forEach((contact) => {
            const div = document.createElement('div');
            div.className =
                'chat-target-item p-3 hover:bg-slate-800/80 cursor-pointer flex items-center space-x-3';
            div.dataset.targetId = contact.id;
            div.dataset.targetName = contact.name;
            div.dataset.targetStatus = contact.status || '● Hors ligne';
            div.dataset.targetAvatar = contact.avatar || defaultAvatar;

            const img = document.createElement('img');
            img.src = contact.avatar || defaultAvatar;
            img.className = 'w-10 h-10 rounded-full object-cover';

            const info = document.createElement('div');
            info.className = 'flex-1 min-w-0';

            const title = document.createElement('h4');
            title.className = 'font-bold text-xs sm:text-sm truncate';
            title.textContent = contact.name;

            const status = document.createElement('p');
            status.className = 'text-[11px] text-blue-400';
            status.textContent = contact.status || '● Hors ligne';

            info.appendChild(title);
            info.appendChild(status);
            div.appendChild(img);
            div.appendChild(info);
            container.appendChild(div);
        });

        attachTargetListeners();
    }

    function attachTargetListeners() {
        document.querySelectorAll('.chat-target-item').forEach((item) => {
            item.onclick = () => {
                document.querySelectorAll('.chat-target-item').forEach((el) => {
                    el.classList.remove('bg-slate-800/50', 'border-l-4', 'border-blue-500');
                });
                item.classList.add('bg-slate-800/50', 'border-l-4', 'border-blue-500');

                activeTargetId = item.dataset.targetId || 'room-general';
                activeTargetName = item.dataset.targetName || '# Général';

                const nameEl = document.getElementById('active-chat-name');
                const statusEl = document.getElementById('active-chat-status');
                const avatarEl = document.getElementById('active-chat-avatar');

                if (nameEl) nameEl.innerText = activeTargetName;
                if (statusEl) statusEl.innerText = item.dataset.targetStatus || '● En ligne';
                if (avatarEl && item.dataset.targetAvatar) avatarEl.src = item.dataset.targetAvatar;

                loadActiveChatMessages();
            };
        });
    }

    // Modal pour créer un contact
    const btnOpenContactModal = document.getElementById('btn-open-create-contact');
    const btnCancelContact = document.getElementById('btn-cancel-contact');
    const btnSaveContact = document.getElementById('btn-save-contact');
    const modalContact = document.getElementById('modal-create-contact');
    const inputContactName = document.getElementById('new-contact-name');

    if (btnOpenContactModal && modalContact) {
        btnOpenContactModal.addEventListener('click', () => {
            modalContact.classList.remove('hidden');
        });
    }

    if (btnCancelContact && modalContact) {
        btnCancelContact.addEventListener('click', () => {
            modalContact.classList.add('hidden');
            if (inputContactName) inputContactName.value = '';
        });
    }

    if (btnSaveContact && inputContactName) {
        btnSaveContact.addEventListener('click', () => {
            const name = inputContactName.value.trim();
            if (!name) return;

            const contacts = JSON.parse(localStorage.getItem('wiska_contacts') || '[]');
            const newContact = {
                id: 'contact-' + Date.now(),
                name,
                status: '● En ligne',
                avatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(name)}`
            };

            contacts.push(newContact);
            localStorage.setItem('wiska_contacts', JSON.stringify(contacts));

            if (modalContact) modalContact.classList.add('hidden');
            inputContactName.value = '';

            renderContactsList();
        });
    }

    // 4. Envoi et affichage des messages
    const sendBtn = document.getElementById('btn-send-message');
    const textInput = document.getElementById('message-text-input');

    function showStatusBanner(message, isError = false) {
        const messagesBox = document.getElementById('messages-box');
        if (!messagesBox) return;

        const existing = messagesBox.querySelector('[data-status-banner="true"]');
        if (existing) existing.remove();

        const banner = document.createElement('div');
        banner.dataset.statusBanner = 'true';
        banner.className = isError
            ? 'p-2.5 bg-amber-500/15 border border-amber-500/40 text-amber-200 rounded-xl text-xs text-center'
            : 'p-3 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-xl text-xs text-center';
        banner.textContent = message;
        messagesBox.prepend(banner);
    }

    async function handleSend() {
        if (!textInput || isSending) return;
        const text = textInput.value.trim();
        if (!text) return;

        isSending = true;
        if (sendBtn) sendBtn.disabled = true;

        const targetAtSend = activeTargetId;
        textInput.value = '';

        try {
            const res = await sendWiskaMessage(targetAtSend, {
                sender_name: currentUser.name || 'Utilisateur',
                sender_avatar: currentUser.avatar || defaultAvatar,
                text,
                is_file: false
            });
            if (res?.offline) {
                showStatusBanner('Mode local actif : message enregistré en local (Firestore inaccessible).', true);
            }
        } catch (err) {
            console.error('[Wiska] Erreur envoi message:', err);
            textInput.value = text;
            showStatusBanner(`Envoi impossible : ${err?.message || 'erreur inconnue'}`, true);
        } finally {
            isSending = false;
            if (sendBtn) sendBtn.disabled = false;
            textInput.focus();
        }
    }

    function normalizeMessage(raw) {
        const sender = raw.sender_name || raw.sender || 'Utilisateur';
        return {
            id: raw.id || `${sender}-${raw.createdAt?.seconds || Date.now()}`,
            text: raw.text || '',
            sender,
            avatar: raw.sender_avatar || raw.avatar || defaultAvatar,
            time: formatTime(raw.createdAt || raw.created_at),
            isSelf: sender === (currentUser.name || 'Utilisateur'),
            offline: Boolean(raw._offline)
        };
    }

    function renderMessages(rawMessages = [], meta = {}) {
        const messagesBox = document.getElementById('messages-box');
        if (!messagesBox) return;

        const formattedMessages = Array.isArray(rawMessages)
            ? rawMessages.map(normalizeMessage)
            : [];

        messagesBox.innerHTML = `
            <div class="p-3 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-xl text-xs text-center">
                Conversation avec <b>${escapeHtml(activeTargetName)}</b>
            </div>
        `;

        if (meta.offline) {
            showStatusBanner('Firestore indisponible (réseau/clé) : affichage des messages locaux.', true);
        }

        if (formattedMessages.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'text-xs text-slate-500 text-center py-4';
            empty.textContent = 'Aucun message pour le moment.';
            messagesBox.appendChild(empty);
            return;
        }

        formattedMessages.forEach((msg) => {
            const div = document.createElement('div');
            div.className = `flex items-start space-x-2.5 ${msg.isSelf ? 'justify-end' : ''}`;

            const safeText = escapeHtml(msg.text);
            const safeSender = escapeHtml(msg.sender);
            const safeTime = escapeHtml(msg.time);
            const safeAvatar = escapeHtml(msg.avatar);
            const suffix = msg.offline ? ' · local' : '';

            div.innerHTML = msg.isSelf
                ? `
                <div class="bg-blue-600 text-white p-3 rounded-2xl shadow-md max-w-md text-xs">
                    <p>${safeText}</p>
                    <span class="text-[9px] text-blue-200 mt-1 block text-right">${escapeHtml(safeTime + suffix)}</span>
                </div>
                <img src="${safeAvatar}" class="w-7 h-7 rounded-full object-cover">
            `
                : `
                <img src="${safeAvatar}" class="w-7 h-7 rounded-full object-cover">
                <div class="bg-slate-900 border border-slate-800 p-3 rounded-2xl shadow-md max-w-md text-xs">
                    <span class="font-bold text-blue-400 text-[11px] block mb-0.5">${safeSender}</span>
                    <p class="text-slate-200">${safeText}</p>
                    <span class="text-[9px] text-slate-500 mt-1 block">${escapeHtml(safeTime + suffix)}</span>
                </div>
            `;
            messagesBox.appendChild(div);
        });

        messagesBox.scrollTop = messagesBox.scrollHeight;
    }

    function loadActiveChatMessages() {
        if (typeof unsubscribeMessages === 'function') {
            unsubscribeMessages();
            unsubscribeMessages = null;
        }

        renderMessages([]);

        const currentRoomId = activeTargetId;
        const unsub = listenMessages(
            currentRoomId,
            (messages, meta) => {
                if (currentRoomId !== activeTargetId) return;
                renderMessages(messages, meta);
            },
            () => {
                if (currentRoomId !== activeTargetId) return;
                showStatusBanner('Firestore indisponible : repli local activé.', true);
            }
        );

        if (typeof unsub === 'function') {
            unsubscribeMessages = unsub;
        }
    }

    if (sendBtn) sendBtn.addEventListener('click', handleSend);
    if (textInput) {
        textInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
            }
        });
    }

    // 5. Paramètres et Déconnexion
    const saveSettingsBtn = document.getElementById('btn-save-settings');
    if (saveSettingsBtn && settingsInput) {
        saveSettingsBtn.addEventListener('click', () => {
            const newName = settingsInput.value.trim();
            if (newName) {
                currentUser.name = newName;
                localStorage.setItem('wiska_user', JSON.stringify(currentUser));
                if (nameElem) nameElem.innerText = newName;
                alert('Pseudo mis à jour avec succès !');
            }
        });
    }

    const logoutBtn = document.getElementById('btn-logout');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            if (typeof unsubscribeMessages === 'function') {
                unsubscribeMessages();
            }
            localStorage.removeItem('wiska_user');
            window.location.href = loginUrl;
        });
    }

    // Initialisation au chargement
    renderContactsList();
    attachTargetListeners();
    loadActiveChatMessages();
});