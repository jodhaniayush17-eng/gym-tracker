/* Stylised front/back muscle map. Each figure is drawn as its right half
   (x >= 100) and mirrored, so every muscle path appears on both sides.
   ANATOMY.svg(primary[], secondary[]) returns an <svg> string. */

const ANATOMY = (() => {
  const SILHOUETTE =
    'M100,50 L108,50 L110,58 Q122,64 132,66 Q156,64 166,82 Q174,100 176,124 Q180,140 178,156 ' +
    'Q190,178 190,204 Q188,220 184,228 Q188,246 178,252 Q168,250 168,232 Q160,206 154,184 ' +
    'Q150,170 152,160 L148,128 Q146,160 142,194 Q150,212 152,236 Q156,276 148,314 Q144,330 142,340 ' +
    'Q146,372 140,404 Q140,414 146,424 Q142,434 122,432 Q114,426 116,414 Q110,380 110,346 ' +
    'Q106,336 106,326 Q102,300 101,276 L100,276 Z';

  const ARM = [
    ['forearms', 'M156,162 L170,160 Q184,176 186,202 Q184,216 180,226 L170,226 Q164,202 156,180 Z'],
  ];

  const FRONT = [
    ['traps', 'M106,56 Q118,64 130,68 L108,70 Z'],
    ['biceps', 'M154,100 Q166,104 170,122 Q172,142 166,158 L156,158 Q150,136 154,100 Z'],
    ['triceps', 'M168,110 Q178,126 176,150 L169,158 Q173,140 171,122 Z'],
    ['chest', 'M101,74 L128,72 Q146,74 152,90 Q150,110 132,118 Q114,121 101,118 Z'],
    ['shoulders', 'M130,68 Q152,64 162,80 Q168,98 162,112 Q156,102 152,90 Q146,74 130,68 Z'],
    ['abs', 'M101,122 L119,121 Q121,132 119,142 L101,143 Z'],
    ['abs', 'M101,146 L119,145 Q121,155 119,164 L101,165 Z'],
    ['abs', 'M101,168 L119,167 Q121,177 119,186 L101,187 Z'],
    ['abs', 'M101,190 L118,189 Q119,202 112,212 L101,214 Z'],
    ['obliques', 'M122,122 Q136,120 144,126 Q143,158 140,190 Q134,202 122,208 Q124,170 122,122 Z'],
    ...ARM,
    ['adductors', 'M101,216 Q113,218 115,232 Q111,256 104,272 L101,272 Z'],
    ['quads', 'M117,218 Q132,214 140,224 Q148,250 146,286 Q142,312 132,330 Q120,334 111,326 Q105,300 107,276 Q114,252 117,232 Z'],
    ['quads', 'M142,224 Q151,236 151,262 Q151,296 141,322 L135,327 Q144,306 147,286 Q149,250 142,224 Z'],
    ['calves', 'M112,346 Q122,338 130,342 Q136,364 134,390 Q130,404 124,408 Q116,396 114,372 Z'],
    ['calves', 'M132,343 Q141,348 141,372 Q139,394 133,404 Q137,378 132,343 Z'],
  ];

  const BACK = [
    ['traps', 'M101,52 Q112,56 118,64 Q136,68 148,74 Q128,80 118,98 Q108,116 101,130 Z'],
    ['upperback', 'M120,98 Q132,82 148,80 Q154,96 147,110 Q136,117 124,115 Q116,108 120,98 Z'],
    ['shoulders', 'M140,70 Q158,68 165,86 Q167,100 161,111 Q154,98 150,84 Q146,76 140,70 Z'],
    ['triceps', 'M153,104 Q166,104 172,122 Q174,144 166,158 L156,158 Q150,138 153,104 Z'],
    ['lats', 'M104,134 Q114,114 124,118 Q138,120 148,112 Q150,134 144,160 Q134,184 120,196 Q110,190 104,170 Z'],
    ['lowerback', 'M101,170 Q110,174 118,198 Q121,206 120,212 L101,214 Z'],
    ...ARM,
    ['glutes', 'M101,216 Q124,208 142,218 Q152,238 146,258 Q130,268 110,262 Q101,256 101,240 Z'],
    ['hamstrings', 'M104,266 Q116,270 123,269 Q126,300 122,330 Q110,322 106,300 Z'],
    ['hamstrings', 'M126,269 Q140,268 146,262 Q150,292 142,320 Q134,330 125,331 Q128,300 126,269 Z'],
    ['calves', 'M111,344 Q124,334 138,344 Q144,364 138,388 Q130,400 122,398 Q112,384 111,362 Z'],
  ];

  const MIRROR = 'matrix(-1 0 0 1 200 0)';

  function figure(parts, primary, secondary, offsetX, label) {
    const cls = (m) => (primary.includes(m) ? 'm hit' : secondary.includes(m) ? 'm sec' : 'm');
    const name = (m) => (typeof MUSCLES !== 'undefined' && MUSCLES[m]) || m;
    const paths = parts
      .map(([m, d]) => `<path class="${cls(m)}" data-m="${m}" d="${d}"><title>${name(m)}</title></path>`)
      .join('');
    return `<g transform="translate(${offsetX},0)">
      <ellipse class="body" cx="100" cy="30" rx="16" ry="20"/>
      <path class="body" d="${SILHOUETTE}"/>
      <path class="body" d="${SILHOUETTE}" transform="${MIRROR}"/>
      ${paths}
      <g transform="${MIRROR}">${paths}</g>
      <text class="fig-label" x="100" y="452" text-anchor="middle">${label}</text>
    </g>`;
  }

  function svg(primary = [], secondary = []) {
    const sec = secondary.filter((m) => !primary.includes(m));
    return `<svg class="anatomy" viewBox="0 0 420 462" role="img" aria-label="Muscle map">
      ${figure(FRONT, primary, sec, 0, 'FRONT')}
      ${figure(BACK, primary, sec, 220, 'BACK')}
    </svg>`;
  }

  return { svg };
})();
