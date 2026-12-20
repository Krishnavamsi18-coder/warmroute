import { gsap } from 'gsap';

export const SCENES = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'] as const;

/**
 * The whole story as one paused timeline with a label per scene. The caller decides what drives
 * it: ScrollTrigger scrub (home), plain playback (film block) or seeking (reduced motion).
 * `q` is a scoped selector (gsap.utils.selector) so nothing outside the stage is touched.
 */
/** Camera move: zoom by `s` keeping SVG point (px, py) fixed, always from origin 0 0 (no leftover offsets). */
const cam = (s: number, px: number, py: number) => ({ attr: { transform: `matrix(${s},0,0,${s},${px * (1 - s)},${py * (1 - s)})` } });

export function buildStoryTimeline(q: (sel: string) => Element[], tempEl: HTMLElement | null, etaEl: HTMLElement | null, etaText: (n: number) => string) {
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut', duration: 0.6 } });
  const cap = (n: number) => q(`.st-cap-${n}`);
  const temp = { v: 9 };
  const eta = { v: 8 };

  // Scene 1 — Midnight, 3 °C
  tl.addLabel('s1', 0)
    .fromTo(cap(1), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 0.05)
    .to(temp, { v: 3, duration: 1, ease: 'none', onUpdate: () => { if (tempEl) tempEl.textContent = `${Math.round(temp.v)}`; } }, 0.05);

  // Scene 2 — The passer-by slows, stops, looks back
  tl.addLabel('s2', 1.2)
    .to(cap(1), { autoAlpha: 0, y: -12, duration: 0.3 }, 's2')
    .fromTo(cap(2), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 's2+=0.2')
    .to(q('.st-walker'), { x: 560, duration: 1.1, ease: 'power2.out' }, 's2')
    .fromTo(q('.st-leg-a'), { rotate: -12, transformOrigin: '50% 0%' }, { rotate: 12, transformOrigin: '50% 0%', duration: 0.18, repeat: 5, yoyo: true, ease: 'sine.inOut' }, 's2')
    .fromTo(q('.st-leg-b'), { rotate: 12, transformOrigin: '50% 0%' }, { rotate: -12, transformOrigin: '50% 0%', duration: 0.18, repeat: 5, yoyo: true, ease: 'sine.inOut' }, 's2')
    .to(q('.st-leg-a'), { rotate: 0, transformOrigin: '50% 0%', duration: 0.2 }, 's2+=1.1')
    .to(q('.st-leg-b'), { rotate: 0, transformOrigin: '50% 0%', duration: 0.2 }, 's2+=1.1')
    .to(q('.st-head'), { attr: { transform: 'matrix(-1,0,0,1,0,0)' }, duration: 0.3 }, 's2+=1.2');

  // Scene 3 — The phone: camera pushes in, the real report UI plays inside it
  tl.addLabel('s3', 2.8)
    .to(cap(2), { autoAlpha: 0, y: -12, duration: 0.3 }, 's3')
    .fromTo(cap(3), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 's3+=0.2')
    .to(q('.st-phone-dot'), { opacity: 1, duration: 0.2 }, 's3')
    .fromTo(q('.st-world'), cam(1, 0, 0), { ...cam(2.6, 588, 580), duration: 0.9, ease: 'power3.inOut' }, 's3+=0.1')
    .fromTo(q('.st-phone'), { autoAlpha: 0, scale: 0.4, y: 40 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.6, ease: 'power3.out' }, 's3+=0.6')
    .fromTo(q('.st-pin'), { y: -36, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.3, ease: 'back.out(2)' }, 's3+=1.0')
    .fromTo(q('.st-chip'), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.25, stagger: 0.1 }, 's3+=1.2')
    .to(q('.st-send'), { scale: 0.95, duration: 0.1, yoyo: true, repeat: 1 }, 's3+=1.55')
    .fromTo(q('.st-finding'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, 's3+=1.7');

  // Scene 4 — Dispatch: officer leaves the NGO base, the route draws, ETA counts down
  tl.addLabel('s4', 4.8)
    .to(cap(3), { autoAlpha: 0, y: -12, duration: 0.3 }, 's4')
    .fromTo(cap(4), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 's4+=0.2')
    .to(q('.st-phone'), { autoAlpha: 0, scale: 0.9, duration: 0.4 }, 's4')
    .fromTo(q('.st-map'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 's4+=0.1')
    .fromTo(q('.st-route'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.2, ease: 'none' }, 's4+=0.5')
    .to(q('.st-officer-dot'), { motionPath: { path: q('.st-route')[0] as SVGPathElement, align: q('.st-route')[0] as SVGPathElement, alignOrigin: [0.5, 0.5] }, duration: 1.2, ease: 'none' }, 's4+=0.5')
    .to(eta, { v: 1, duration: 1.2, ease: 'none', onUpdate: () => { if (etaEl) etaEl.textContent = etaText(Math.max(1, Math.round(eta.v))); } }, 's4+=0.5');

  // Scene 5 — Arrival: scooter pulls in, officer kneels at a distance, two choices
  tl.addLabel('s5', 6.8)
    .to(cap(4), { autoAlpha: 0, y: -12, duration: 0.3 }, 's5')
    .fromTo(cap(5), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 's5+=0.2')
    .to(q('.st-map'), { autoAlpha: 0, duration: 0.4 }, 's5')
    .to(q('.st-world'), { ...cam(1.35, 820, 640), duration: 0.6 }, 's5')
    .to(q('.st-walker'), { autoAlpha: 0, duration: 0.3 }, 's5')
    .to(q('.st-scooter'), { x: 0, duration: 0.9, ease: 'power3.out' }, 's5+=0.2')
    .to(q('.st-scooter'), { autoAlpha: 0, duration: 0.3 }, 's5+=1.15')
    .to(q('.st-kneeler'), { autoAlpha: 1, duration: 0.3 }, 's5+=1.15')
    .fromTo(q('.st-option'), { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.12, ease: 'power3.out' }, 's5+=1.35');

  // Scene 6 — Warmth: blanket first, then the walk to a lit shelter
  tl.addLabel('s6', 8.6)
    .to(cap(5), { autoAlpha: 0, y: -12, duration: 0.3 }, 's6')
    .fromTo(cap(6), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 's6+=0.2')
    .to(q('.st-option'), { autoAlpha: 0, duration: 0.3 }, 's6')
    .to(q('.st-blanket'), { attr: { transform: 'matrix(1,0,0,1,0,0)' }, duration: 0.6, ease: 'power3.out' }, 's6+=0.1')
    .to(q('.st-sheet, .st-breath'), { autoAlpha: 0, duration: 0.3 }, 's6+=0.3')
    .to(q('.st-warm'), { opacity: 0.35, duration: 0.6 }, 's6+=0.3')
    .to(q('.st-world'), { ...cam(1, 0, 0), duration: 0.8 }, 's6+=0.7')
    .to(q('.st-sleeper, .st-kneeler'), { autoAlpha: 0, duration: 0.3 }, 's6+=1.0')
    .to(q('.st-pair'), { autoAlpha: 1, duration: 0.3 }, 's6+=1.0')
    .to(q('.st-pair'), { x: 420, duration: 0.9, ease: 'power1.inOut' }, 's6+=1.2')
    .to(q('.st-shelter-win'), { opacity: 1, duration: 0.3 }, 's6+=1.9')
    .to(q('.st-pair'), { autoAlpha: 0, duration: 0.2 }, 's6+=2.05')
    .to(q('.st-door'), { attr: { transform: 'matrix(1,0,0,1,0,0)' }, duration: 0.35, ease: 'power2.out' }, 's6+=2.1');

  // Scene 7 — Dawn over Delhi; the lamps come on; live numbers and the doorways
  tl.addLabel('s7', 11.0)
    .to(cap(6), { autoAlpha: 0, y: -12, duration: 0.3 }, 's7')
    .fromTo(cap(7), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 's7+=0.2')
    .to(q('.st-dawn'), { opacity: 1, duration: 1.2, ease: 'none' }, 's7')
    .to(q('.st-stars, .st-moon, .st-cone-wrap, .st-hud'), { autoAlpha: 0, duration: 0.6 }, 's7')
    .to(q('.st-warm'), { opacity: 0.1, duration: 0.6 }, 's7')
    .to(q('.st-sun'), { opacity: 1, attr: { cy: 560 }, duration: 1.2, ease: 'power2.out' }, 's7')
    .to(q('.st-win'), { opacity: 1, duration: 0.2, stagger: { each: 0.008, from: 'random' } }, 's7+=0.3')
    .fromTo(q('.st-dawn-ui'), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, 's7+=0.9')
    .addLabel('end', 13.2);

  return tl;
}

/** Loops that make the night feel alive; played only while the stage is on screen. */
export function buildAmbientLoops(q: (sel: string) => Element[]) {
  return [
    gsap.to(q('.st-cone'), { opacity: 0.55, duration: 0.08, repeat: -1, yoyo: true, repeatDelay: 2.6, ease: 'steps(1)', paused: true }),
    gsap.fromTo(q('.st-breath circle'), { y: 0, opacity: 0.5 }, { y: -18, opacity: 0, duration: 2.2, stagger: 0.5, repeat: -1, ease: 'sine.out', paused: true }),
    gsap.fromTo(q('.st-train'), { x: -320 }, { x: 1700, duration: 14, repeat: -1, ease: 'none', paused: true }),
  ];
}
