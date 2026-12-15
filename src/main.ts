import './style.css';
import { Game } from './core/game';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
const minimap = document.getElementById('minimap') as HTMLCanvasElement | null;
if (!canvas || !minimap) throw new Error('Game canvas is missing');

const game = new Game(canvas, minimap);

function fit(): void {
  game.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}

window.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => window.setTimeout(fit, 120));
fit();

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  game.update(dt);
  game.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for debugging and automated checks.
(window as unknown as { __IRONFIELD__: unknown }).__IRONFIELD__ = { game, version: 1 };
