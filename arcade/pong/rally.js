'use strict';

const canvas = document.querySelector('canvas');
const court = canvas.getContext('2d');
const width = canvas.width;
const height = canvas.height;
const paddleWidth = 12;
const paddleHeight = 82;
const radius = 7;
const winningScore = 7;
const paddleSpeed = 450;
const initialBallSpeed = 355;
const paddles = [
  { x: 25, y: 0, score: 0, color: '#80f3ce', display: document.querySelector('#left-score') },
  { x: width - 25 - paddleWidth, y: 0, score: 0, color: '#ffaf92', display: document.querySelector('#right-score') },
];
const ball = { x: 0, y: 0, vx: 0, vy: 0 };
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const start = document.querySelector('#start');
const pause = document.querySelector('#pause');
const status = document.querySelector('#status');
const overlay = document.querySelector('.overlay');
const keys = new Set();
const pointers = new Map();
const movementKeys = new Set(['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown']);

let mode = 'solo';
let state = 'ready';
let serveDelay = 0;
let computerOffset = 0;
let previousTime = 0;

const clamp = (number, min, max) => Math.min(max, Math.max(min, number));
const opponentName = () => mode === 'solo' ? 'Computer' : 'Player 2';
const modeName = () => mode === 'solo' ? 'Solo' : 'Two-player';

function setState(next, message, actionLabel) {
  state = next;
  status.textContent = message;
  overlay.hidden = next === 'playing';
  pause.disabled = next !== 'playing';
  start.textContent = actionLabel || 'Start match';
}

function serve(direction) {
  ball.x = width / 2;
  ball.y = height / 2;
  const angle = (0.18 + Math.random() * 0.19) * (Math.random() < 0.5 ? -1 : 1);
  ball.vx = direction * initialBallSpeed * Math.cos(angle);
  ball.vy = initialBallSpeed * Math.sin(angle);
  computerOffset = (Math.random() - 0.5) * 55;
  serveDelay = 0.75;
}

function resetMatch() {
  for (const paddle of paddles) {
    paddle.score = 0;
    paddle.display.textContent = '0';
    paddle.y = (height - paddleHeight) / 2;
  }
  keys.clear();
  pointers.clear();
  serve(Math.random() < 0.5 ? -1 : 1);
}

function pauseMatch() {
  if (state !== 'playing') return;
  keys.clear();
  pointers.clear();
  setState('paused', 'Match paused.', 'Resume');
  start.focus({ preventScroll: true });
}

function movePaddle(index, seconds) {
  const paddle = paddles[index];
  const center = paddle.y + paddleHeight / 2;
  const pointer = [...pointers.values()].find((input) => input.index === index);
  let move;

  if (pointer) {
    move = pointer.y - center;
  } else if (index === 1 && mode === 'solo') {
    const target = ball.vx > 0 ? ball.y + computerOffset : height / 2;
    move = clamp(target - center, -255 * seconds, 255 * seconds);
  } else {
    const [up, down] = index === 0 ? ['KeyW', 'KeyS'] : ['ArrowUp', 'ArrowDown'];
    move = (Number(keys.has(down)) - Number(keys.has(up))) * paddleSpeed * seconds;
  }

  paddle.y = clamp(paddle.y + move, 0, height - paddleHeight);
}

function scorePoint(index) {
  const paddle = paddles[index];
  const name = index === 0 ? 'Player 1' : opponentName();
  paddle.score += 1;
  paddle.display.textContent = paddle.score;
  if (paddle.score === winningScore) {
    setState('finished', `${name} wins ${paddle.score}–${paddles[1 - index].score}!`, 'Play again');
    start.focus({ preventScroll: true });
    return;
  }
  status.textContent = `${name} scores. ${paddles[0].score}–${paddles[1].score}.`;
  serve(index === 0 ? 1 : -1);
}

function advance(seconds) {
  movePaddle(0, seconds);
  movePaddle(1, seconds);
  if (serveDelay > 0) {
    serveDelay -= seconds;
    return;
  }

  const oldX = ball.x;
  ball.x += ball.vx * seconds;
  ball.y += ball.vy * seconds;
  if (ball.y < radius || ball.y > height - radius) {
    const wall = ball.y < radius ? radius : height - radius;
    ball.y = 2 * wall - ball.y;
    ball.vy *= -1;
  }

  const goingLeft = ball.vx < 0;
  const paddle = paddles[goingLeft ? 0 : 1];
  const face = goingLeft ? paddle.x + paddleWidth + radius : paddle.x - radius;
  const crossedFace = goingLeft ? oldX >= face && ball.x <= face : oldX <= face && ball.x >= face;
  if (crossedFace && ball.y + radius >= paddle.y && ball.y - radius <= paddle.y + paddleHeight) {
    const offset = clamp((ball.y - paddle.y) / paddleHeight * 2 - 1, -1, 1);
    const angle = offset * 1.05;
    const speed = Math.min(780, Math.hypot(ball.vx, ball.vy) * 1.07);
    ball.x = face;
    ball.vx = (goingLeft ? 1 : -1) * speed * Math.cos(angle);
    ball.vy = speed * Math.sin(angle);
  }
  if (ball.x < -radius) scorePoint(1);
  if (ball.x > width + radius) scorePoint(0);
}

function draw() {
  const background = court.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#172d38');
  background.addColorStop(1, '#281e37');
  court.fillStyle = background;
  court.fillRect(0, 0, width, height);

  court.strokeStyle = '#777caa66';
  court.lineWidth = 2;
  court.strokeRect(12, 12, width - 24, height - 24);
  court.beginPath();
  court.moveTo(width / 2, 12);
  court.lineTo(width / 2, height - 12);
  court.stroke();
  court.beginPath();
  court.arc(width / 2, height / 2, 66, 0, Math.PI * 2);
  court.stroke();

  for (const paddle of paddles) {
    court.fillStyle = paddle.color;
    court.fillRect(paddle.x, paddle.y, paddleWidth, paddleHeight);
  }
  court.fillStyle = '#fff8db';
  court.beginPath();
  court.arc(ball.x, ball.y, radius, 0, Math.PI * 2);
  court.fill();
}

function frame(time) {
  if (state === 'playing' && previousTime) {
    const seconds = Math.min((time - previousTime) / 1000, 0.05);
    const steps = Math.ceil(seconds * 240);
    for (let step = 0; step < steps && state === 'playing'; step += 1) {
      advance(seconds / steps);
    }
    draw();
  }
  previousTime = time;
  requestAnimationFrame(frame);
}

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    if (mode === button.dataset.mode) return;
    mode = button.dataset.mode;
    for (const option of modeButtons) option.setAttribute('aria-pressed', String(option === button));
    document.querySelector('#opponent').textContent = opponentName();
    document.querySelector('#duo-controls').hidden = mode === 'solo';
    resetMatch();
    setState('ready', `${modeName()} match ready.`);
    draw();
  });
}

start.addEventListener('click', () => {
  const resuming = state === 'paused';
  if (!resuming) resetMatch();
  setState('playing', resuming ? 'Match resumed.' : 'Match started.');
  pause.focus({ preventScroll: true });
});
pause.addEventListener('click', pauseMatch);
window.addEventListener('blur', pauseMatch);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseMatch();
});

window.addEventListener('keydown', (event) => {
  if (state !== 'playing') return;
  if (event.code === 'Escape') pauseMatch();
  if (!movementKeys.has(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

function pointerPosition(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) * width / bounds.width,
    y: (event.clientY - bounds.top) * height / bounds.height,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  if (state !== 'playing' || event.button !== 0) return;
  const { x, y } = pointerPosition(event);
  const index = mode === 'solo' || x < width / 2 ? 0 : 1;
  if ([...pointers.values()].some((input) => input.index === index)) return;
  pointers.set(event.pointerId, { index, y });
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointermove', (event) => {
  const input = pointers.get(event.pointerId);
  if (input) input.y = pointerPosition(event).y;
});

for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(event, (input) => pointers.delete(input.pointerId));
}

resetMatch();
draw();
requestAnimationFrame(frame);
