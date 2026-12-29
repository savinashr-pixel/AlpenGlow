// The wordmark: drawn letters, with the A as a lit peak.
import { svg } from './dom.js';
const G = {
  A: ['M4 100 40 6 76 100', 80], L: ['M9 0V91H56', 60], P: ['M9 100V9H46L58 20V46L46 57H9', 66], E: ['M57 9H9V91H57M9 50H49', 62],
  N: ['M9 100V0M59 100V0M7 6 61 94', 68], G: ['M60 28V20L49 9H20L9 20V80L20 91H49L60 80V55H36', 69], O: ['M20 9H49L60 20V80L49 91H20L9 80V20Z', 69], W: ['M5 0 23 90 42 34 61 90 79 0', 84],
};
export function logo() {
  let x = 0; const out = [];
  [...'ALPENGLOW'].forEach((c, i) => {
    const [d, w] = G[c];
    const g = svg('g', { transform: `translate(${x} 0)`, class: `lt ${i === 0 ? 'peak' : ''}` });
    g.style.setProperty('--i', i);
    if (i === 0) g.append(svg('path', { d: 'M-8 104 40-14 88 104 60 104 40 52 20 104z', class: 'pk' }), svg('path', { d: 'M40-14 63 42 54 50 47 40 40 52z', class: 'pk-shade' }), svg('path', { d: 'M40-14 57 28 49 34 41 26 33 36 24 25z', class: 'pk-snow' }));
    else g.append(svg('path', { d, class: 'st' }));
    out.push(g); x += w + (c === 'L' ? 8 : 13) + (i === 0 ? 4 : 0);
  });
  const gp = svg('g', { transform: `translate(${x - 134} 122)`, class: 'gp' }, svg('path', { d: 'M8 0H128L120 34H0z', class: 'slab' }),
    svg('g', { transform: 'translate(42 5.5) scale(.235)' }, svg('path', { d: G.G[0], class: 'st2' }), svg('path', { d: G.P[0], class: 'st2', transform: 'translate(108 0)' })));
  return svg('svg', { viewBox: `-24 -24 ${x + 40} 190`, class: 'logo', role: 'img', 'aria-label': 'Alpenglow GP' }, svg('g', { transform: 'skewX(-9)' }, out, svg('path', { d: `M0 139H${x - 150}`, class: 'rule' }), gp));
}
