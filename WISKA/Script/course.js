// WISKA/Script/course.js
const quizData = [
    {
        question: "Quel mot-clé permet de déclarer une méthode virtuelle pure en C++ ?",
        options: [
            { text: "A) virtual void Afficher();", correct: false },
            { text: "B) virtual void Afficher() = 0;", correct: true },
            { text: "C) pure void Afficher();", correct: false },
            { text: "D) abstract void Afficher();", correct: false }
        ]
    },
    {
        question: "Quel conteneur de la bibliothèque standard C++ garantit un accès direct en temps constant O(1) ?",
        options: [
            { text: "A) std::list", correct: false },
            { text: "B) std::map", correct: false },
            { text: "C) std::vector", correct: true },
            { text: "D) std::set", correct: false }
        ]
    },
    {
        question: "En programmation web, quel attribut HTML permet de lier un script en tant que module ES6 ?",
        options: [
            { text: "A) type='module'", correct: true },
            { text: "B) rel='script'", correct: false },
            { text: "C) async='true'", correct: false },
            { text: "D) mode='es6'", correct: false }
        ]
    }
];

function escapeHtml(value = '') {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function persistScore(userName, score) {
    const entry = {
        userName,
        score,
        updatedAt: new Date().toISOString()
    };

    try {
        const list = JSON.parse(localStorage.getItem('wiska_quiz_scores') || '[]');
        list.push(entry);
        localStorage.setItem('wiska_quiz_scores', JSON.stringify(list));
    } catch {
        // Ignore si localStorage est indisponible
    }

    try {
        const mod = await import('./supabase-config.js');
        if (typeof mod.saveQuizScore === 'function') {
            return await mod.saveQuizScore(userName, score);
        }
    } catch {
        // Repli local si l'export n'est pas encore présent
    }

    return { offline: true };
}

function initQuiz() {
    let currentQuestionIndex = 0;
    let totalScore = 0;

    let savedUser = localStorage.getItem('wiska_user');
    if (!savedUser) {
        const defaultUser = { name: 'Kadia' };
        localStorage.setItem('wiska_user', JSON.stringify(defaultUser));
        savedUser = JSON.stringify(defaultUser);
    }

    let userName = 'Membre Wiska';
    try {
        const userData = JSON.parse(savedUser);
        userName = userData.name || userData.username || userName;
    } catch {
        userName = 'Membre Wiska';
    }

    const submitBtn = document.getElementById('btn-submit-quiz');
    if (submitBtn) submitBtn.classList.add('hidden');

    function getQuizContainer() {
        return (
            document.getElementById('quiz-container') ||
            document.querySelector('.bg-slate-900 .space-y-4')
        );
    }

    async function loadQuestion() {
        const container = getQuizContainer();
        if (!container) return;

        if (currentQuestionIndex >= quizData.length) {
            const result = await persistScore(userName, totalScore);
            const syncNote = result?.offline
                ? '<p class="text-[11px] text-amber-300">Score enregistré en local.</p>'
                : '<p class="text-[11px] text-emerald-300">Score enregistré.</p>';

            container.innerHTML = `
                <div class="text-center space-y-3 p-6 bg-slate-800 rounded-2xl">
                    <h3 class="text-xl font-bold text-blue-400">Quiz Terminé !</h3>
                    <p class="text-sm text-slate-200">Votre score final : <span class="font-bold text-green-400">${totalScore}</span> / ${quizData.length * 10}</p>
                    ${syncNote}
                    <button id="restart-btn" type="button" class="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition cursor-pointer">Recommencer</button>
                </div>
            `;

            const restartBtn = document.getElementById('restart-btn');
            if (restartBtn) {
                restartBtn.addEventListener('click', () => {
                    currentQuestionIndex = 0;
                    totalScore = 0;
                    loadQuestion();
                });
            }
            return;
        }

        const q = quizData[currentQuestionIndex];

        container.innerHTML = `
            <div class="flex justify-between items-center text-xs text-blue-400 font-bold mb-2">
                <span>Question ${currentQuestionIndex + 1} sur ${quizData.length}</span>
                <span>Score : ${totalScore} pts</span>
            </div>
            <p class="text-xs sm:text-sm text-slate-300 font-semibold">${escapeHtml(q.question)}</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3" id="options-grid"></div>
            <div id="quiz-result" class="hidden p-3 rounded-xl text-xs text-center font-bold mt-3"></div>
            <button id="next-btn" type="button" class="hidden w-full mt-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition cursor-pointer">Question Suivante</button>
        `;

        const grid = document.getElementById('options-grid');
        if (!grid) return;

        q.options.forEach((opt) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'quiz-option p-3 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs text-left border border-slate-700 font-medium transition cursor-pointer';
            btn.textContent = opt.text;
            btn.dataset.correct = String(opt.correct);

            btn.addEventListener('click', () => handleAnswer(btn, opt.correct));
            grid.appendChild(btn);
        });
    }

    function handleAnswer(selectedBtn, isCorrect) {
        const allButtons = document.querySelectorAll('.quiz-option');
        allButtons.forEach((b) => {
            b.disabled = true;
        });

        const resultBox = document.getElementById('quiz-result');
        const nextBtn = document.getElementById('next-btn');

        if (resultBox) {
            resultBox.classList.remove('hidden', 'bg-blue-500/20', 'text-blue-400', 'bg-red-500/20', 'text-red-400');

            if (isCorrect) {
                selectedBtn.classList.add('bg-green-600/30', 'border-green-500');
                resultBox.classList.add('bg-blue-500/20', 'text-blue-400');
                resultBox.textContent = 'Bravo ! Bonne réponse.';
                totalScore += 10;
            } else {
                selectedBtn.classList.add('bg-red-600/30', 'border-red-500');
                resultBox.classList.add('bg-red-500/20', 'text-red-400');
                resultBox.textContent = 'Mauvaise réponse.';
            }
        }

        if (nextBtn) {
            nextBtn.classList.remove('hidden');
            nextBtn.onclick = () => {
                currentQuestionIndex++;
                loadQuestion();
            };
        }
    }

    loadQuestion();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initQuiz);
} else {
    initQuiz();
}