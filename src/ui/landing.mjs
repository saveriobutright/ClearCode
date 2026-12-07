import { t } from '../i18n.mjs';
import { createLandingScene } from './landing-scene.mjs';
import { loadSatoshi } from './interface.mjs';

const root = document.documentElement;
const choices = document.querySelector('#font-choices');
const carousel = choices.parentElement;
const status = document.querySelector('#font-status');
const fonts = [
  ['fraunces', 'Fraunces'],
  ['montserrat', 'Montserrat'],
  ['inter', 'Inter'],
  ['sora', 'Sora'],
  ['space-grotesk', 'Space Grotesk'],
  ['inter-tight', 'Inter Tight'],
  ['satoshi', 'Satoshi'],
];

let satoshi;
async function selectFont(button) {
  for (const choice of choices.children) choice.setAttribute('aria-pressed', String(choice === button));
  root.dataset.view = button.value;
  try { localStorage.setItem('clearcode.font', button.value); } catch {}
  status.classList.add('visually-hidden');
  status.textContent = 'Font: ' + button.textContent;
  if (button.value !== 'satoshi') return;
  satoshi ??= loadSatoshi();
  if (!await satoshi) {
    satoshi = undefined;
    if (root.dataset.view !== 'satoshi') return;
    status.textContent = t('Satoshi non disponibile da Fontshare. In uso Inter.');
    status.classList.remove('visually-hidden');
  }
}

for (const [id, name] of fonts) {
  const control = document.createElement('button');
  control.type = 'button';
  control.value = id;
  control.textContent = name;
  control.setAttribute('aria-pressed', String(id === root.dataset.view));
  control.addEventListener('click', () => selectFont(control));
  choices.append(control);
}

if (root.dataset.view === 'satoshi') selectFont(choices.querySelector('[value=satoshi]'));

function updateMask() {
  const start = choices.scrollLeft < 2;
  const end = choices.scrollLeft >= choices.scrollWidth - choices.clientWidth - 2;
  carousel.dataset.edge = start && end ? 'none' : start ? 'start' : end ? 'end' : 'middle';
}
choices.addEventListener('scroll', updateMask, { passive: true });
new ResizeObserver(updateMask).observe(choices);
updateMask();

const steps = [
  ['ClearCode', t('Capisci il codice.'), t('Trasforma una repository in una mappa 3D interattiva. Esplora la struttura del progetto e segui le operazioni fino alle righe di codice che le fanno funzionare.')],
  [t('Architettura'), t("Leggi l’architettura."), t('Ogni sfera raccoglie una parte del progetto, come interfaccia, servizi o dati. Entra in una macroarea per vedere i file e capire come sono collegati.')],
  [t('Operazioni'), t("Segui un’operazione."), t('Parti da un’azione, come fare una prenotazione. Segui le frecce dalla richiesta alla risposta e apri il codice a ogni passaggio.')],
  [t('Il tuo progetto'), t('Prova ClearCode.'), t('Apri una cartella locale, importa una repository pubblica da GitHub oppure esplora la demo di prenotazione.')],
];
const landing = document.querySelector('.landing');
const scene = createLandingScene(landing.querySelector('canvas'));
const previous = document.querySelector('#tour-prev');
const next = document.querySelector('#tour-next');
const nextLabel = document.querySelector('#tour-next-label');
const copy = document.querySelector('.landing-copy');
const progress = document.querySelector('#tour-progress');
const heading = document.querySelector('#landing-title');
const description = document.querySelector('#tour-description');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const animation = globalThis.gsap;
const frame = { from: 0, to: 0, travel: 0, drop: 1, pullback: 0 };
let step = 0;
let transition;
let leaving = false;

function render() { scene.draw(frame); }
function resize() { scene.resize(); render(); }
new ResizeObserver(resize).observe(landing);
resize();

function showCopy() {
  const [chapter, title, body] = steps[step];
  progress.textContent = `${chapter} · 0${step + 1} / 04`;
  heading.textContent = title;
  description.textContent = body;
  nextLabel.textContent = step === 0 ? t('Scopri di più') : t('Avanti');
  next.toggleAttribute('data-celebrate', step === 0);
  if (step === 0 && document.activeElement === previous) next.focus({ preventScroll: true });
  previous.hidden = step === 0;
}

function setBusy(busy) {
  previous.setAttribute('aria-disabled', String(busy));
  next.setAttribute('aria-disabled', String(busy));
}

function showOverview() {
  landing.dataset.phase = 'overview';
  nextLabel.textContent = t('Iniziamo');
  next.setAttribute('data-celebrate', '');
  setBusy(false);
}

function showStep(index) {
  if (leaving || next.getAttribute('aria-disabled') === 'true' || index < 0 || index >= steps.length) return;
  const last = index === steps.length - 1;
  const from = step;
  step = index;
  transition?.kill();
  if (!animation || reduceMotion.matches) {
    Object.assign(frame, { from: step, to: step, travel: 0, drop: 1, pullback: Number(last) });
    landing.dataset.phase = 'stop';
    showCopy();
    setBusy(false);
    if (last) showOverview();
    render();
    return;
  }

  setBusy(true);
  transition = animation.timeline({ onUpdate: render, onComplete: () => setBusy(false) });
  transition.to(copy, { opacity: 0, duration: .15 }, 0);
  if (frame.pullback) transition.to(frame, { pullback: 0, duration: .58, ease: 'power2.inOut' }, 0);
  transition.call(() => {
    Object.assign(frame, { from, to: step, travel: 0, drop: 1 });
    landing.dataset.phase = 'flight';
  });
  transition.to(frame, { travel: 1, duration: 1.28, ease: 'sine.inOut' });
  transition.call(() => {
    Object.assign(frame, { from: step, to: step, travel: 0 });
    landing.dataset.phase = 'stop';
    showCopy();
  });
  transition.to(copy, { opacity: 1, duration: .26, clearProps: 'opacity' });
  if (last) {
    transition.to(frame, { pullback: 1, duration: .95, ease: 'power2.inOut',
      onStart: () => { landing.dataset.phase = 'pullback'; }, onComplete: showOverview,
    }, '+=.65');
  }
}

function goToWorkspace() {
  if (leaving) return;
  leaving = true;
  if (!animation || reduceMotion.matches) {
    location.assign('/workspace');
    return;
  }
  setBusy(true);
  landing.dataset.phase = 'leaving';
  transition = animation.timeline({ onComplete: () => location.assign('/workspace') });
  transition.to(copy, { y: 30, opacity: 0, duration: .28 }, 0);
  transition.to(landing.querySelector('canvas'), { scale: 1.16, opacity: 0, duration: .42, ease: 'power2.in' }, 0);
}

if (animation && !reduceMotion.matches) {
  setBusy(true);
  frame.drop = 0;
  render();
  transition = animation.timeline({ onUpdate: render, onComplete: () => setBusy(false) });
  transition.fromTo(copy, { opacity: 0 }, { opacity: 1, duration: .35, clearProps: 'opacity' }, .3);
  transition.to(frame, { drop: 1, duration: .74, ease: 'power3.out' }, 0);
}
reduceMotion.addEventListener('change', () => {
  if (reduceMotion.matches) transition?.progress(1);
});

previous.addEventListener('click', () => showStep(step - 1));
function advance() {
  if (next.getAttribute('aria-disabled') === 'true') return;
  if (step === steps.length - 1) goToWorkspace();
  else showStep(step + 1);
}
next.addEventListener('click', advance);
landing.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'ArrowRight') advance();
  else showStep(step - 1);
});
window.addEventListener('pageshow', event => {
  if (!event.persisted || !leaving) return;
  leaving = false;
  copy.removeAttribute('style');
  landing.querySelector('canvas').removeAttribute('style');
  showOverview();
});
