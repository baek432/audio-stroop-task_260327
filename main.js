// --- Constants and Configuration ---
const COLORS = [
    {
        id: 'black',
        name: '검정',
        hex: '#000000',
        key: 'a',
        imgText: '버튼사진/텍스트/약병_검정_글자.svg',
        imgColor: '버튼사진/텍스트/약병_검정.svg'
    },
    {
        id: 'blue',
        name: '파랑',
        hex: '#0072B2',
        key: 's',
        imgText: '버튼사진/텍스트/약병_파랑_글자.svg',
        imgColor: '버튼사진/텍스트/약병_파랑.svg'
    },
    {
        id: 'red',
        name: '빨강',
        hex: '#C00000',
        key: 'd',
        imgText: '버튼사진/텍스트/약병_빨강_글자.svg',
        imgColor: '버튼사진/텍스트/약병_빨강.svg'
    },
    {
        id: 'green',
        name: '초록',
        hex: '#009E73',
        key: 'f',
        imgText: '버튼사진/텍스트/약병_초록_글자.svg',
        imgColor: '버튼사진/텍스트/약병_초록.svg'
    }
];

const CONFIG = {
    BLOCKS: [
        {
            id: 'COLOR_NO_AUDIO',
            icon: '🔇',
            title: '색상 반응 (음성 없음)',
            desc: ''
        },
        {
            id: 'COLOR_WITH_AUDIO',
            icon: '🔊',
            title: '색상 반응 (음성 포함)',
            desc: ''
        }
    ],
    SOA: -100, // Audio 100ms before text
    TRIAL_DURATION_MS: 3000,
    FEEDBACK_MS: 500,
    TRIAL_COUNT: 60
};

// --- Helper Functions ---
function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

function generateTrials(blockId, colorCount, visualRatio, totalCount) {
    const activeColors = COLORS.slice(0, colorCount);
    let trials = [];
    const useAudio = blockId.includes('WITH_AUDIO');
    
    // Get Audio Rules from global app instance
    const ruleMatch = (window.app && window.app.selectedAudioRuleMatch) ? window.app.selectedAudioRuleMatch : 'helper';
    const ruleConflict = (window.app && window.app.selectedAudioRuleConflict) ? window.app.selectedAudioRuleConflict : 'helper';

    // 1. Calculate exact counts for Visual Congruence
    const visualCongruentCount = Math.round(totalCount * visualRatio);
    const visualIncongruentCount = totalCount - visualCongruentCount;

    // Helper: Pick a random element that is NOT in the forbidden list
    const pickOther = (forbiddenIndices) => {
        let idx;
        do {
            idx = Math.floor(Math.random() * activeColors.length);
        } while (forbiddenIndices.includes(idx));
        return idx;
    };

    // 2. Generate Visual Congruent Trials (Word == Color)
    const matchHelperCount = (ruleMatch === 'mixed') ? Math.round(visualCongruentCount * 0.75) : 
                             (ruleMatch === 'helper' ? visualCongruentCount : 0);

    for (let i = 0; i < visualCongruentCount; i++) {
        const cIdx = Math.floor(Math.random() * activeColors.length);
        const wIdx = cIdx; // Visual Congruent
        
        let aIdx;
        if (!useAudio) {
            aIdx = cIdx;
        } else {
            // Deterministic Audio Rule application
            if (i < matchHelperCount) {
                aIdx = cIdx; // Audio Match (Helper)
            } else {
                aIdx = pickOther([cIdx]); // Audio Distract
            }
        }

        trials.push({
            text: activeColors[wIdx].name,
            color: activeColors[cIdx].hex,
            audioText: activeColors[aIdx].name,
            targetKey: activeColors[cIdx].key,
            type: aIdx === cIdx ? 'con_triple' : 'con_audio_inc'
        });
    }

    // 3. Generate Visual Incongruent Trials (Word != Color)
    for (let i = 0; i < visualIncongruentCount; i++) {
        const cIdx = Math.floor(Math.random() * activeColors.length);
        const wIdx = pickOther([cIdx]); // Visual Incongruent

        let aIdx;
        if (!useAudio) {
            aIdx = cIdx;
        } else {
            if (ruleConflict === 'helper') {
                aIdx = cIdx; 
            } else if (ruleConflict === 'word_distract') {
                aIdx = wIdx; 
            } else { // full_distract
                aIdx = pickOther([cIdx, wIdx]); 
            }
        }

        trials.push({
            text: activeColors[wIdx].name,
            color: activeColors[cIdx].hex,
            audioText: activeColors[aIdx].name,
            targetKey: activeColors[cIdx].key,
            type: aIdx === cIdx ? 'inc_visual' : (aIdx === wIdx ? 'inc_audio_word' : 'inc_triple')
        });
    }

    return shuffleArray(trials);
}

// --- Audio System ---
class AudioSystem {
    constructor() {
        this.synth = window.speechSynthesis;
        this.voice = null;
        this.init();
    }
    init() {
        const loadVoices = () => {
            const voices = this.synth.getVoices();
            this.voice = voices.find(v => v.lang === 'ko-KR' || v.lang.includes('ko')) || voices[0];
        };
        if (this.synth.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = loadVoices;
        }
        loadVoices();
    }
    speak(text) {
        return new Promise((resolve) => {
            if (!this.synth) {
                resolve();
                return;
            }
            this.synth.cancel();

            const utterance = new SpeechSynthesisUtterance(text);
            utterance.voice = this.voice;
            utterance.rate = 1.2;

            let resolved = false;
            const finish = () => {
                if (!resolved) {
                    resolved = true;
                    resolve();
                }
            };

            utterance.onstart = finish;
            setTimeout(finish, 150);
            this.synth.speak(utterance);
        });
    }
}
const audioSystem = new AudioSystem();

// --- Main App Logic ---
class StroopApp {
    constructor() {
        this.currentBlockIdx = 0;
        this.selectedButtonType = 'text'; // 'text' or 'color'
        this.selectedColorCount = 4;
        this.selectedTrialCount = 60;
        this.selectedAudioRuleMatch = 'helper'; // helper, distract
        this.selectedAudioRuleConflict = 'helper'; // helper, word_distract, full_distract
        this.trials = [];
        this.currentTrialIdx = 0;
        this.state = 'START'; // START, BUTTON_MENU, AUDIO_MENU, RATIO_MENU, AUDIO_MATCH_RULE_MENU, AUDIO_CONFLICT_RULE_MENU, COLOR_COUNT_MENU, TRIAL_COUNT_MENU, INSTRUCTIONS, TASK, FEEDBACK, RESULTS
        this.results = [];
        this.startTime = 0;
        this.canRespond = false;

        this.el = {
            content: document.getElementById('screen-content')
        };
        window.app = this; // Make app globally accessible for trial generation
        this.init();
    }
    init() {
        this.render();
    }
    setState(newState) {
        this.state = newState;
        this.render();
    }
    render() {
        this.el.content.innerHTML = '';
        const container = document.createElement('div');
        container.className = this.state === 'TASK' ? 'instant' : 'fade-in';

        switch (this.state) {
            case 'START':
                container.innerHTML = `
                    <h1>Visual Audio Stroop Task</h1>
                    <p class="description">인지 조절 능력을 측정하는 검사입니다.<br>최대한 빠르고 정확하게 응답해 주세요.</p>
                    <button class="primary" id="btn-start">검사 시작하기</button>
                `;
                setTimeout(() => {
                    const btn = document.getElementById('btn-start');
                    if (btn) btn.onclick = () => this.setState('BUTTON_MENU');
                }, 0);
                break;

            case 'BUTTON_MENU':
                container.innerHTML = `
                    <h1>1. 버튼 유형 선택</h1>
                    <p class="description">응답 시 사용할 버튼의 형태를 선택해 주세요.</p>
                    <div class="menu-grid">
                        <div class="menu-card" data-type="text">
                            <div class="icon">🔤</div>
                            <h3>텍스트형 버튼</h3>
                            <p>글자만 적힌 버튼입니다.</p>
                            <div class="button-preview">
                                <img src="버튼사진/텍스트/약병_파랑_글자.svg" style="width: 60px;">
                            </div>
                        </div>
                        <div class="menu-card" data-type="color">
                            <div class="icon">🎨</div>
                            <h3>색상형 버튼</h3>
                            <p>색깔만 있는 버튼입니다.</p>
                            <div class="button-preview">
                                <img src="버튼사진/텍스트/약병_파랑.svg" style="width: 60px;">
                            </div>
                        </div>
                    </div>
                    <button class="primary" style="margin-top: 2rem; background: #475569;" id="btn-back">뒤로 가기</button>
                `;
                setTimeout(() => {
                    const cards = document.querySelectorAll('.menu-card');
                    cards.forEach(card => {
                        card.onclick = () => {
                            this.selectedButtonType = card.dataset.type;
                            this.setState('AUDIO_MENU');
                        };
                    });
                    document.getElementById('btn-back').onclick = () => this.setState('START');
                }, 0);
                break;

            case 'AUDIO_MENU':
                container.innerHTML = `
                    <h1>2. 검사 모드 선택</h1>
                    <p class="description">글자 색에 해당하는 버튼을 누르세요.</p>
                    <div class="menu-grid">
                        ${CONFIG.BLOCKS.map((block, idx) => `
                            <div class="menu-card" data-idx="${idx}">
                                <div class="icon">${block.icon}</div>
                                <h3>${block.title}</h3>
                                <p>${block.desc}</p>
                            </div>
                        `).join('')}
                    </div>
                    <button class="primary" style="margin-top: 2rem; background: #475569;" id="btn-back">뒤로 가기</button>
                `;
                setTimeout(() => {
                    const cards = document.querySelectorAll('.menu-card');
                    cards.forEach(card => {
                        card.onclick = () => {
                            this.currentBlockIdx = parseInt(card.dataset.idx);
                            this.setState('COLOR_COUNT_MENU');
                        };
                    });
                    document.getElementById('btn-back').onclick = () => this.setState('BUTTON_MENU');
                }, 0);
                break;

            case 'COLOR_COUNT_MENU':
                container.innerHTML = `
                    <h1>3. 자극 색상 수 선택</h1>
                    <p class="description">검사에 사용될 색깔의 개수를 선택해 주세요. (검정, 파랑, 빨강, 초록)</p>
                    <div class="menu-grid" style="grid-template-columns: repeat(2, 1fr);">
                        ${[3, 4].map(count => `
                            <div class="menu-card" data-count="${count}">
                                <div class="icon">${count}</div>
                                <h3>색 ${count}개</h3>
                                <div class="color-preview-chips" style="display: flex; gap: 4px; margin-top: 10px;">
                                    ${COLORS.slice(0, count).map(c => `
                                        <div style="width: 15px; height: 15px; border-radius: 50%; background: ${c.hex}; border: 1px solid rgba(0,0,0,0.1);"></div>
                                    `).join('')}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                    <button class="primary" style="margin-top: 2rem; background: #475569;" id="btn-back">뒤로 가기</button>
                `;
                setTimeout(() => {
                    const cards = document.querySelectorAll('.menu-card');
                    cards.forEach(card => {
                        card.onclick = () => {
                            this.selectedColorCount = parseInt(card.dataset.count);
                            this.setState('RATIO_MENU');
                        };
                    });
                    document.getElementById('btn-back').onclick = () => this.setState('AUDIO_MENU');
                }, 0);
                break;

            case 'RATIO_MENU':
                container.innerHTML = `
                    <h1>4. 일치 비율(함정 빈도) 선택</h1>
                    <p class="description">전체 시행 중 '정답과 글자가 일치하는' 자극의 비율을 선택하세요.</p>
                    <div class="menu-grid" style="grid-template-columns: repeat(2, 1fr);">
                        <div class="menu-card" data-ratio="0.0">
                            <div class="icon">🔵</div>
                            <h3>일치 0%</h3>
                            <p>전체 함정 (쉬움)</p>
                        </div>
                        <div class="menu-card" data-ratio="0.75">
                            <div class="icon">🟠</div>
                            <h3>일치 75%</h3>
                            <p>가끔 함정 (표준)</p>
                        </div>
                    </div>
                    <button class="primary" style="margin-top: 2rem; background: #475569;" id="btn-back">뒤로 가기</button>
                `;
                setTimeout(() => {
                    const cards = document.querySelectorAll('.menu-card');
                    cards.forEach(card => {
                        card.onclick = () => {
                            this.selectedRatio = parseFloat(card.dataset.ratio);
                            const useAudio = CONFIG.BLOCKS[this.currentBlockIdx].id.includes('WITH_AUDIO');
                            if (useAudio) {
                                if (this.selectedRatio > 0) {
                                    this.setState('AUDIO_MATCH_RULE_MENU');
                                } else {
                                    this.setState('AUDIO_CONFLICT_RULE_MENU');
                                }
                            } else {
                                this.setState('TRIAL_COUNT_MENU');
                            }
                        };
                    });
                    document.getElementById('btn-back').onclick = () => this.setState('COLOR_COUNT_MENU');
                }, 0);
                break;

            case 'AUDIO_MATCH_RULE_MENU':
                container.innerHTML = `
                    <h1>5-1. 일치 자극 시 음성 규칙</h1>
                    <p class="description">글자와 색상이 <b>일치할 때</b> 나오는 음성을 선택하세요.</p>
                    <div class="menu-grid">
                        <div class="menu-card" data-rule="helper">
                            <div class="icon">✅</div>
                            <h3>음성 일치 (Helper)</h3>
                            <p>음성이 실제 색상을 말해줍니다.</p>
                        </div>
                        <div class="menu-card" data-rule="distract">
                            <div class="icon">❌</div>
                            <h3>음성 불일치 (Distract)</h3>
                            <p>음성이 항상 다른 색상을 말해 방해합니다. (100% 불일치)</p>
                        </div>
                        <div class="menu-card" data-rule="mixed">
                            <div class="icon">⚖️</div>
                            <h3>혼합형 (75/25)</h3>
                            <p>75%는 일치하고, 25%는 다르게 나옵니다.</p>
                        </div>
                    </div>
                    <button class="primary" style="margin-top: 2rem; background: #475569;" id="btn-back">뒤로 가기</button>
                `;
                setTimeout(() => {
                    const cards = document.querySelectorAll('.menu-card');
                    cards.forEach(card => {
                        card.onclick = () => {
                            this.selectedAudioRuleMatch = card.dataset.rule;
                            if (this.selectedRatio < 1.0) {
                                this.setState('AUDIO_CONFLICT_RULE_MENU');
                            } else {
                                this.setState('TRIAL_COUNT_MENU');
                            }
                        };
                    });
                    document.getElementById('btn-back').onclick = () => this.setState('RATIO_MENU');
                }, 0);
                break;

            case 'AUDIO_CONFLICT_RULE_MENU':
                container.innerHTML = `
                    <h1>5-2. 불일치(함정) 자극 시 음성 규칙</h1>
                    <p class="description">글자와 색상이 <b>다를 때</b> 나오는 음성을 선택하세요.</p>
                    <div class="menu-grid" style="grid-template-columns: repeat(3, 1fr);">
                        <div class="menu-card" data-rule="helper">
                            <div class="icon">🎨</div>
                            <h3>색상 일치 (Helper)</h3>
                            <p>음성이 <b>실제 색상</b>을 알려줍니다.</p>
                        </div>
                        <div class="menu-card" data-rule="word_distract">
                            <div class="icon">📖</div>
                            <h3>단어 일치 (Distractor)</h3>
                            <p>음성이 <b>글자의 의미</b>를 말해 방해합니다.</p>
                        </div>
                        <div class="menu-card" data-rule="full_distract">
                            <div class="icon">🌪️</div>
                            <h3>모두 불일치 (Conflict)</h3>
                            <p>음성이 색상, 글자와 모두 다른 소리를 냅니다.</p>
                        </div>
                    </div>
                    <button class="primary" style="margin-top: 2rem; background: #475569;" id="btn-back">뒤로 가기</button>
                `;
                setTimeout(() => {
                    const cards = document.querySelectorAll('.menu-card');
                    cards.forEach(card => {
                        card.onclick = () => {
                            this.selectedAudioRuleConflict = card.dataset.rule;
                            this.setState('TRIAL_COUNT_MENU');
                        };
                    });
                    document.getElementById('btn-back').onclick = () => {
                        if (this.selectedRatio > 0) {
                            this.setState('AUDIO_MATCH_RULE_MENU');
                        } else {
                            this.setState('RATIO_MENU');
                        }
                    };
                }, 0);
                break;

            case 'TRIAL_COUNT_MENU':
                container.innerHTML = `
                    <h1>6. 시행 횟수 선택</h1>
                    <p class="description">검사를 몇 번 진행할지 선택하세요.</p>
                    <div class="menu-grid">
                        <div class="menu-card" data-count="16">
                            <div class="icon">⚡</div>
                            <h3>16회 (짧게)</h3>
                            <p>빠른 연습이나 간이 검사 시 적합합니다.</p>
                        </div>
                        <div class="menu-card" data-count="64">
                            <div class="icon">⏱️</div>
                            <h3>64회 (표준)</h3>
                            <p>모든 조건이 정규 분포로 균형 있게 나타납니다.</p>
                        </div>
                    </div>
                    <button class="primary" style="margin-top: 2rem; background: #475569;" id="btn-back">뒤로 가기</button>
                `;
                setTimeout(() => {
                    const cards = document.querySelectorAll('.menu-card');
                    cards.forEach(card => {
                        card.onclick = () => {
                            this.selectedTrialCount = parseInt(card.dataset.count);
                            this.setState('INSTRUCTIONS');
                        };
                    });
                    document.getElementById('btn-back').onclick = () => {
                        const useAudio = CONFIG.BLOCKS[this.currentBlockIdx].id.includes('WITH_AUDIO');
                        if (useAudio) {
                            if (this.selectedRatio < 1.0) {
                                this.setState('AUDIO_CONFLICT_RULE_MENU');
                            } else {
                                this.setState('AUDIO_MATCH_RULE_MENU');
                            }
                        } else {
                            this.setState('RATIO_MENU');
                        }
                    };
                }, 0);
                break;

            case 'INSTRUCTIONS':
                const block = CONFIG.BLOCKS[this.currentBlockIdx];
                const insColors = COLORS.slice(0, this.selectedColorCount);
                container.innerHTML = `
                    <h1>${block.title} 지침</h1>
                    <div class="instruction-box">
                        <p class="description">${block.desc}</p>
                        <p class="description highlight">아래의 <b>버튼을 마우스로 클릭</b>하여 최대한 빠르고 정확하게 응답하세요.</p>
                    </div>
                    <div class="response-buttons preview">
                        ${insColors.map(c => `
                            <div class="color-btn-wrapper">
                                <img src="${this.selectedButtonType === 'text' ? c.imgText : c.imgColor}" class="color-btn-img">
                            </div>
                        `).join('')}
                    </div>
                    <button class="primary" id="btn-begin">준비되었습니다</button>
                    <button class="primary secondary" id="btn-back-button" style="background: #475569;">뒤로 가기</button>
                `;
                setTimeout(() => {
                    document.getElementById('btn-begin').onclick = () => this.startBlock();
                    document.getElementById('btn-back-button').onclick = () => this.setState('TRIAL_COUNT_MENU');
                }, 0);
                break;

            case 'TASK':
                const trial = this.trials[this.currentTrialIdx];
                const taskColors = COLORS.slice(0, this.selectedColorCount);
                container.innerHTML = `
                    <div class="stimulus-container">
                        <div class="mode-indicator">
                            현재 모드: ${CONFIG.BLOCKS[this.currentBlockIdx].title} | 함정비율: ${Math.round((1 - this.selectedRatio) * 100)}% | 색상: ${this.selectedColorCount}개 | 문항: ${this.selectedTrialCount}개
                        </div>
                        <div class="audio-icon" id="audio-icon">🔊</div>
                        <div class="word-card">
                            <div class="word-display" id="word-display" style="color: transparent;">${trial.text}</div>
                        </div>
                        <div class="response-buttons" id="task-buttons">
                            ${taskColors.map(c => `
                                <div class="color-btn-wrapper" data-ans-key="${c.key}">
                                    <img src="${this.selectedButtonType === 'text' ? c.imgText : c.imgColor}" class="color-btn-img">
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;
                setTimeout(() => {
                    const btns = document.querySelectorAll('.color-btn-wrapper');
                    btns.forEach(btn => {
                        btn.onclick = () => {
                            if (this.canRespond) {
                                this.handleResponse(btn.dataset.ansKey);
                            }
                        };
                    });
                }, 0);
                break;

            case 'FEEDBACK':
                const lastResult = this.results[this.results.length - 1];
                container.innerHTML = `
                    <div class="stimulus-container">
                        <div class="feedback ${lastResult.correct ? 'good' : 'wrong'}">
                            ${lastResult.correct ? '<div class="ring"></div>' : '<div class="cross"></div>'}
                        </div>
                    </div>
                `;
                break;

            case 'RESULTS':
                const correctCount = this.results.filter(r => r.correct).length;
                const validResults = this.results.filter(r => r.correct && r.rt > 0);
                const avgRt = validResults.length > 0
                    ? Math.floor(validResults.reduce((acc, r) => acc + r.rt, 0) / validResults.length)
                    : 0;
                container.innerHTML = `
                    <h1>결과 리포트</h1>
                    <div class="description">${CONFIG.BLOCKS[this.currentBlockIdx].title}</div>
                    <div class="description">
                        버튼 유형: ${this.selectedButtonType === 'text' ? '텍스트형' : '색상형'}<br>
                        비율: 일치 ${this.selectedRatio * 100}%<br>
                        색상 수: ${this.selectedColorCount}개<br>
                        정답률: ${Math.round((correctCount / this.trials.length) * 100)}%<br>
                        평균 반응 속도: ${avgRt}ms
                    </div>
                    <button class="primary" id="btn-menu">메뉴로 돌아가기</button>
                `;
                setTimeout(() => {
                    const btn = document.getElementById('btn-menu');
                    if (btn) btn.onclick = () => this.setState('BUTTON_MENU');
                }, 0);
                break;
        }

        this.el.content.appendChild(container);

        if (this.state === 'TASK') {
            this.runTrial();
        }
    }
    startBlock() {
        const blockId = CONFIG.BLOCKS[this.currentBlockIdx].id;
        this.trials = generateTrials(blockId, this.selectedColorCount, this.selectedRatio, this.selectedTrialCount);
        this.currentTrialIdx = 0;
        this.results = [];
        this.canRespond = false; // Reset response flag
        this.setState('TASK');
    }
    async runTrial() {
        const trial = this.trials[this.currentTrialIdx];
        const audioIcon = document.getElementById('audio-icon');
        const wordDisplay = document.getElementById('word-display');
        const currentBlock = CONFIG.BLOCKS[this.currentBlockIdx];
        
        // Reset state for new trial
        this.canRespond = false;
        if (wordDisplay) wordDisplay.style.color = 'transparent';
        if (audioIcon) audioIcon.classList.remove('active');

        if (currentBlock.id === 'COLOR_WITH_AUDIO' && trial.audioText) {
            // Audio 100ms before text
            if (audioIcon) audioIcon.classList.add('active');
            audioSystem.speak(trial.audioText);
            await new Promise(r => setTimeout(r, Math.abs(CONFIG.SOA)));
            if (wordDisplay) wordDisplay.style.color = trial.color;
        } else {
            // No audio or No Audio mode
            if (wordDisplay) wordDisplay.style.color = trial.color;
        }
        
        this.startTime = performance.now();
        this.canRespond = true;

        this.trialTimeout = setTimeout(() => {
            if (this.canRespond) {
                console.log(`[TRIAL ${this.currentTrialIdx + 1}] Timeout - No response`);
                this.recordResponse(null, false);
            }
        }, CONFIG.TRIAL_DURATION_MS);
    }
    handleResponse(key) {
        if (!this.canRespond || this.state !== 'TASK') return;

        // Immediately prevent further responses
        this.canRespond = false;
        clearTimeout(this.trialTimeout);

        const trial = this.trials[this.currentTrialIdx];
        const rt = performance.now() - this.startTime;
        const correct = (key === trial.targetKey);

        // Enhanced Debugging
        const targetColorObj = COLORS.find(c => c.key === trial.targetKey);
        const inputColorObj = COLORS.find(c => c.key === key);
        console.group(`[TRIAL ${this.currentTrialIdx + 1}] Response Log`);
        console.log(`- Word Content: ${trial.text}`);
        console.log(`- Word Color: ${targetColorObj ? targetColorObj.name : 'Unknown'} (${trial.color})`);
        console.log(`- Audio Played: ${trial.audioText || 'None'}`);
        console.log(`- User Input: ${key} (${inputColorObj ? inputColorObj.name : 'Unknown'})`);
        console.log(`- Expected Key: ${trial.targetKey}`);
        console.log(`- Result: ${correct ? '✅ CORRECT' : '❌ WRONG'}`);
        console.log(`- Response Time: ${Math.round(rt)}ms`);
        console.groupEnd();

        this.recordResponse(key, correct, rt);
    }
    recordResponse(key, correct, rt = 0) {
        this.canRespond = false;
        this.results.push({ correct, rt });
        this.setState('FEEDBACK');

        setTimeout(() => {
            this.nextTrial();
        }, CONFIG.FEEDBACK_MS);
    }
    nextTrial() {
        this.currentTrialIdx++;
        if (this.currentTrialIdx < this.trials.length) {
            this.setState('TASK');
        } else {
            this.setState('RESULTS');
        }
    }
}

window.addEventListener('DOMContentLoaded', () => {
    new StroopApp();
});
