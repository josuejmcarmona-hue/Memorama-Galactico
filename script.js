/* ============================
   REFERENCIAS DOM
   ============================ */
const startScreen    = document.getElementById('start-screen');
const gameScreen     = document.getElementById('game-screen');
const board          = document.getElementById('game-board');
const resetButton    = document.getElementById('reset-button');
const shareButton    = document.getElementById('share-button');
const homeButton     = document.getElementById('home-button');
const startButton    = document.getElementById('start-button');
const colorInput     = document.getElementById('card-color');
const presetButtons  = document.querySelectorAll('.preset');
const diffButtons    = document.querySelectorAll('.diff-btn');
const themeColorMeta = document.getElementById('theme-color-meta');
const movesEl        = document.getElementById('moves');
const timerEl        = document.getElementById('timer');
const winModal       = document.getElementById('win-modal');
const winMovesEl     = document.getElementById('win-moves');
const winTimeEl      = document.getElementById('win-time');
const modalShare     = document.getElementById('modal-share');
const modalReset     = document.getElementById('modal-reset');

/* ============================
   CONFIGURACIÓN
   ============================ */
const SYMBOLS = ['⚔️','🚀','🛸','⭐','🪐','🤖','👽','🌌','☄️','🌠','🛰️','🌙'];

const DIFFICULTIES = {
  easy:   { pairs: 4,  cols: 4, class: 'easy'   },
  medium: { pairs: 8,  cols: 4, class: 'medium' },
  hard:   { pairs: 10, cols: 5, class: 'hard'   }
};

let currentDifficulty = 'medium';

/* ============================
   ESTADO DEL JUEGO
   ============================ */
let cards = [];
let flippedCards = [];
let matchedPairs = 0;
let totalPairs = 8;
let moves = 0;
let lockBoard = false;
let timerInterval = null;
let secondsElapsed = 0;
let gameStarted = false;
let pendingTimeouts = [];

/* ============================
   AUDIO (reutilizamos AudioContext)
   ============================ */
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function playTone({ freq = 400, type = 'sine', duration = 0.15, volume = 0.15, endFreq = null }) {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) { /* silencioso */ }
}

// 🔊 Sonidos
const sounds = {
  flip:    () => playTone({ freq: 320, type: 'triangle', duration: 0.12, volume: 0.12 }),
  match:   () => { playTone({ freq: 660, type: 'sine', duration: 0.15, volume: 0.15 });
                   setTimeout(() => playTone({ freq: 880, type: 'sine', duration: 0.2, volume: 0.15 }), 100); },
  wrong:   () => playTone({ freq: 200, type: 'sawtooth', duration: 0.25, volume: 0.12, endFreq: 80 }),
  victory: () => {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => setTimeout(() =>
      playTone({ freq: f, type: 'sine', duration: 0.3, volume: 0.18 }), i * 160));
  }
};

/* ============================
   COLOR PERSONALIZADO
   ============================ */
function setCardColor(color) {
  document.documentElement.style.setProperty('--card-color', color);
  colorInput.value = color;
  themeColorMeta.setAttribute('content', color);
  localStorage.setItem('cardColor', color);
}
function loadSavedColor() {
  setCardColor(localStorage.getItem('cardColor') || '#2E86DE');
}
colorInput.addEventListener('input', (e) => setCardColor(e.target.value));
presetButtons.forEach(btn => btn.addEventListener('click', () => setCardColor(btn.dataset.color)));

/* ============================
   DIFICULTAD
   ============================ */
diffButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    diffButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentDifficulty = btn.dataset.diff;
  });
});

/* ============================
   TIEMPO / HUD
   ============================ */
function formatTime(s) {
  const m = Math.floor(s / 60).toString().padStart(2, '0');
  const sec = (s % 60).toString().padStart(2, '0');
  return `${m}:${sec}`;
}
function startTimer() {
  secondsElapsed = 0;
  timerEl.textContent = '00:00';
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    secondsElapsed++;
    timerEl.textContent = formatTime(secondsElapsed);
  }, 1000);
}
function stopTimer() { clearInterval(timerInterval); }

function updateMoves() { movesEl.textContent = moves; }

/* ============================
   LÓGICA DEL JUEGO
   ============================ */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function clearPendingTimeouts() {
  pendingTimeouts.forEach(t => clearTimeout(t));
  pendingTimeouts = [];
}

function createBoard() {
  clearPendingTimeouts();
  board.innerHTML = '';
  const cfg = DIFFICULTIES[currentDifficulty];
  totalPairs = cfg.pairs;
  board.className = cfg.class;

  const chosen = SYMBOLS.slice(0, cfg.pairs);
  cards = shuffle([...chosen, ...chosen]);

  cards.forEach(symbol => {
    const card = document.createElement('div');
    card.classList.add('card');
    card.dataset.symbol = symbol;

    const back = document.createElement('div');
    back.classList.add('card-face', 'card-back');
    back.textContent = '✦';

    const front = document.createElement('div');
    front.classList.add('card-face', 'card-front');
    front.textContent = symbol;

    card.appendChild(back);
    card.appendChild(front);
    card.addEventListener('click', flipCard);
    board.appendChild(card);
  });

  flippedCards = [];
  matchedPairs = 0;
  moves = 0;
  lockBoard = false;
  gameStarted = false;
  updateMoves();
  timerEl.textContent = '00:00';
  stopTimer();
  shareButton.disabled = true;
  winModal.classList.add('hidden');
}

function flipCard() {
  if (lockBoard) return;
  if (this === flippedCards[0]) return;
  if (this.classList.contains('matched')) return;
  if (this.classList.contains('flipped')) return;

  // Iniciar temporizador en el primer click
  if (!gameStarted) {
    gameStarted = true;
    startTimer();
  }

  sounds.flip();
  this.classList.add('flipped');
  flippedCards.push(this);

  if (flippedCards.length === 2) {
    moves++;
    updateMoves();
    checkForMatch();
  }
}

function checkForMatch() {
  const [card1, card2] = flippedCards;
  if (card1.dataset.symbol === card2.dataset.symbol) {
    card1.classList.add('matched');
    card2.classList.add('matched');
    matchedPairs++;
    flippedCards = [];
    sounds.match();

    if (matchedPairs === totalPairs) {
      const t = setTimeout(() => winGame(), 600);
      pendingTimeouts.push(t);
    }
  } else {
    lockBoard = true;
    sounds.wrong();
    const t = setTimeout(() => {
      card1.classList.remove('flipped');
      card2.classList.remove('flipped');
      flippedCards = [];
      lockBoard = false;
    }, 1000);
    pendingTimeouts.push(t);
  }
}

/* ============================
   VICTORIA + COMPARTIR
   ============================ */
function winGame() {
  stopTimer();
  sounds.victory();
  shareButton.disabled = false;
  winMovesEl.textContent = moves;
  winTimeEl.textContent = formatTime(secondsElapsed);
  winModal.classList.remove('hidden');
}

function shareResult() {
  const text = `⭐ Memorama Galáctico ⭐\n` +
               `Jugador 1 completó el juego\n` +
               `🎯 Movimientos: ${moves}\n` +
               `⏱️ Tiempo: ${formatTime(secondsElapsed)}\n` +
               `Dificultad: ${currentDifficulty}\n` +
               `¡Que la Fuerza te acompañe! 🌌`;

  if (navigator.share) {
    navigator.share({ title: 'Memorama Galáctico', text })
      .catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      alert('📋 Resultado copiado al portapapeles:\n\n' + text);
    });
  } else {
    alert(text);
  }
}

/* ============================
   NAVEGACIÓN DE PANTALLAS
   ============================ */
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

startButton.addEventListener('click', () => {
  showScreen('game-screen');
  createBoard();
});

homeButton.addEventListener('click', () => {
  stopTimer();
  clearPendingTimeouts();
  winModal.classList.add('hidden');
  showScreen('start-screen');
});

resetButton.addEventListener('click', () => {
  createBoard();
  if (gameStarted) startTimer();
});

shareButton.addEventListener('click', shareResult);
modalShare.addEventListener('click', shareResult);
modalReset.addEventListener('click', () => {
  winModal.classList.add('hidden');
  createBoard();
});

/* ============================
   INICIALIZACIÓN
   ============================ */
loadSavedColor();
board.className = DIFFICULTIES[currentDifficulty].class;

/* Registrar Service Worker */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(r => console.log('SW registrado:', r))
      .catch(e => console.log('Fallo SW:', e));
  });
}