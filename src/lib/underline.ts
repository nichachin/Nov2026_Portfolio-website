/*
 * Click feedback for text links & buttons (styles/underline.css): clicking one
 * that doesn't become "current" runs its underline through once. (Nav pages and
 * Projects categories run theirs in through their current/selected state.)
 */
const RUNS = [
  '.ul',
  '.crumbs a',
  '.footer__contact a',
  '.footer__socials a',
  '.about__contact a',
  '.btn',
  '.lightbox__fit',
].join(', ');

export function installUnderlineRun() {
  document.addEventListener(
    'click',
    (e) => {
      const hit = e.target instanceof Element ? e.target.closest<HTMLElement>(RUNS) : null;
      if (!hit) return;
      // A framed button's line sits under its label; Fit's under its text.
      const line = hit.matches('.btn')
        ? hit.querySelector<HTMLElement>('.btn__label')
        : hit.matches('.lightbox__fit')
          ? hit.querySelector<HTMLElement>('span')
          : hit;
      if (!line) return;
      line.classList.remove('is-running');
      void line.offsetWidth; // restart the animation on repeated clicks
      line.classList.add('is-running');
      line.addEventListener('animationend', () => line.classList.remove('is-running'), { once: true });
    },
    true,
  );
}
