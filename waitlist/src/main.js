import { reducedMotion } from './stage.js';
import { mountForm } from './waitlist.js';

mountForm(document.getElementById('join'));

const stage = document.getElementById('stage');
const cases = document.getElementById('cases');
const heard = document.getElementById('heard');
cases.addEventListener('input', () => {
  heard.textContent = `“Can you do ${cases.value} cases?”`;
});
const start = async () => {
  const { mountPallet } = await import('./pallet-scene.js');
  mountPallet(stage, cases, reducedMotion());
};
if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 800 });
else setTimeout(start, 200);
