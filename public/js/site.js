/*
 * Website motion. Every animation shows something Kavach does:
 *  - hero: the sentence is "heard" word by word, then Mummy's phone buzzes
 *  - statistics count up when they come into view
 *  - "What she says": the steps light up in order as you scroll, along a line
 *  - languages: the "heard" highlight moves through the same sentence in each language
 *  - "Built so he never knows": her family's screen fills in while the locket stays dark
 * Nothing moves for visitors who ask for reduced motion; they see the final state.
 */
(function () {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  // Run fn once, the first time el is mostly on screen.
  function onView(el, fn, threshold) {
    if (!el) return;
    if (reduce || !('IntersectionObserver' in window)) { fn(true); return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { io.disconnect(); fn(false); }
    }, { threshold: threshold || 0.35 });
    io.observe(el);
  }

  // ---------------------------------------------------------------- hero
  const hero = $('.hero');
  const words = $$('.sentence .w');
  if (reduce) {
    hero.classList.add('heard', 'sent');
    words.forEach((w) => w.classList.add('on'));
  } else {
    hero.classList.add('listening');
    const start = 700, step = 300;
    words.forEach((w, i) => setTimeout(() => w.classList.add('on'), start + i * step));
    const done = start + words.length * step;
    setTimeout(() => hero.classList.add('heard'), done + 150);
    setTimeout(() => hero.classList.add('sent'), done + 900);
    setTimeout(() => hero.classList.add('buzz'), done + 1500);
  }

  // ---------------------------------------------------------------- statistics count up
  function format(n, decimals) {
    return decimals ? n.toFixed(decimals) : Math.round(n).toLocaleString('en-IN');
  }
  $$('.stat-n[data-count]').forEach((el) => {
    const target = parseFloat(el.dataset.count);
    const decimals = Number(el.dataset.decimals || 0);
    const suffix = el.dataset.suffix || '';
    onView(el, (instant) => {
      if (instant) { el.textContent = format(target, decimals) + suffix; return; }
      const t0 = performance.now(), dur = 1600;
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = format(target * eased, decimals) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      el.textContent = format(0, decimals) + suffix;
      requestAnimationFrame(tick);
    }, 0.6);
  });

  // ---------------------------------------------------------------- "What she says": steps light up in order
  const flow = $('.flow');
  if (flow) {
    const items = $$('li', flow);
    if (reduce) {
      items.forEach((li) => li.classList.add('on'));
      flow.style.setProperty('--progress', 1);
    } else {
      let ticking = false;
      const update = () => {
        ticking = false;
        const mark = window.innerHeight * 0.62;
        items.forEach((li) => li.classList.toggle('on', li.getBoundingClientRect().top < mark));
        const r = flow.getBoundingClientRect();
        const p = Math.max(0, Math.min(1, (mark - r.top) / r.height));
        flow.style.setProperty('--progress', p.toFixed(3));
      };
      window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
      window.addEventListener('resize', update);
      update();
    }
  }

  // ---------------------------------------------------------------- languages: the highlight moves line to line
  const langs = $$('.lang-lines li');
  if (langs.length) {
    langs[0].classList.add('is-heard');
    if (!reduce) {
      let i = 0, timer = null;
      const next = () => {
        langs[i].classList.remove('is-heard');
        i = (i + 1) % langs.length;
        langs[i].classList.add('is-heard');
      };
      const box = $('.lang-lines');
      new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting && !timer) timer = setInterval(next, 1900);
          if (!e.isIntersecting && timer) { clearInterval(timer); timer = null; }
        }
      }, { threshold: 0.4 }).observe(box);
    }
  }

  // ---------------------------------------------------------------- "Built so he never knows"
  const seen = $('.seen-split');
  onView(seen, () => seen.classList.add('live'), 0.45);
})();
