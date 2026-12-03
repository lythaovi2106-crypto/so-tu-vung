/** Lightweight, self-cleaning feedback effects for the learning feed. */
const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function layer(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null;
  let root = document.getElementById('stv-fx-layer') as HTMLDivElement | null;
  if (!root) {
    root = document.createElement('div');
    root.id = 'stv-fx-layer';
    root.setAttribute('aria-hidden', 'true');
    document.body.appendChild(root);
  }
  return root;
}

export function burstConfetti(x: number, y: number): void {
  if (reducedMotion()) return;
  const root = layer();
  if (!root) return;
  const colors = ['#58cc02', '#38bdf8', '#ffb020', '#ff6fae', '#b07cff', '#22c3b5'];
  for (let i = 0; i < 20; i++) {
    const piece = document.createElement('i');
    const angle = Math.PI * 2 * i / 20 + (Math.random() - .5) * .3;
    const distance = 34 + Math.random() * 54;
    piece.className = 'stv-confetti-piece';
    piece.style.left = `${x}px`;
    piece.style.top = `${y}px`;
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
    piece.style.setProperty('--dy', `${Math.sin(angle) * distance - 20}px`);
    piece.style.setProperty('--rot', `${Math.round(Math.random() * 540 - 270)}deg`);
    piece.style.setProperty('--delay', `${Math.random() * 70}ms`);
    root.appendChild(piece);
  }
  window.setTimeout(() => {
    root.querySelectorAll('.stv-confetti-piece').forEach(node => node.remove());
    if (!root.childElementCount) root.remove();
  }, 800);
}

export function floatXp(x: number, y: number, text = '+10 XP'): void {
  if (typeof document === 'undefined') return;
  const root = layer();
  if (!root) return;
  const label = document.createElement('span');
  label.className = 'stv-float-xp';
  label.textContent = text;
  label.style.left = `${x}px`;
  label.style.top = `${y}px`;
  root.appendChild(label);
  window.setTimeout(() => {
    label.remove();
    if (!root.childElementCount) root.remove();
  }, 850);
}
