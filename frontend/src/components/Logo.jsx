// The amoNHa logo, drawn as inline SVG so it is sharp at any size and takes its colours from the page.
// The drop is outlined in the logo yellow with a white face; the name is one path per letter.

const DROP = 'M112 14C88 52 34 92 34 134C34 168 64 190 100 188C138 186 166 160 164 124C163 102 150 84 138 68';
const SMILE = 'M84 148q16 16 32 0';

// [x offset, path] for a, m, o, N, H, a. The font units are y-up, so the group is flipped when drawn.
const LETTERS = [
  [0, 'M274 566Q333 566 377.5 542.0Q422 518 446 479V558H617V0H446V79Q421 40 376.5 16.0Q332 -8 273 -8Q205 -8 149.0 27.5Q93 63 60.5 128.5Q28 194 28 280Q28 366 60.5 431.0Q93 496 149.0 531.0Q205 566 274 566ZM324 417Q273 417 237.5 380.5Q202 344 202 280Q202 216 237.5 178.5Q273 141 324 141Q375 141 410.5 178.0Q446 215 446 279Q446 343 410.5 380.0Q375 417 324 417Z'],
  [679, 'M1001 326V0H831V303Q831 357 802.5 386.5Q774 416 724 416Q674 416 645.5 386.5Q617 357 617 303V0H447V303Q447 357 418.5 386.5Q390 416 340 416Q290 416 261.5 386.5Q233 357 233 303V0H62V558H233V488Q259 523 301.0 543.5Q343 564 396 564Q459 564 508.5 537.0Q558 510 586 460Q615 506 665.0 535.0Q715 564 774 564Q878 564 939.5 501.0Q1001 438 1001 326Z'],
  [1738, 'M28 279Q28 365 66.0 430.5Q104 496 170.0 531.0Q236 566 318 566Q400 566 466.0 531.0Q532 496 570.0 430.5Q608 365 608 279Q608 193 569.5 127.5Q531 62 464.5 27.0Q398 -8 316 -8Q234 -8 168.5 27.0Q103 62 65.5 127.0Q28 192 28 279ZM434 279Q434 346 400.5 382.0Q367 418 318 418Q268 418 235.0 382.5Q202 347 202 279Q202 212 234.5 176.0Q267 140 316 140Q365 140 399.5 176.0Q434 212 434 279Z'],
  [2375, 'M690 0H519L233 433V0H62V702H233L519 267V702H690Z'],
  [3127, 'M670 702V0H499V289H233V0H62V702H233V427H499V702Z'],
  [3858, 'M274 566Q333 566 377.5 542.0Q422 518 446 479V558H617V0H446V79Q421 40 376.5 16.0Q332 -8 273 -8Q205 -8 149.0 27.5Q93 63 60.5 128.5Q28 194 28 280Q28 366 60.5 431.0Q93 496 149.0 531.0Q205 566 274 566ZM324 417Q273 417 237.5 380.5Q202 344 202 280Q202 216 237.5 178.5Q273 141 324 141Q375 141 410.5 178.0Q446 215 446 279Q446 343 410.5 380.0Q375 417 324 417Z'],
];

// The smiling drop. Meant for a blue background (the tile in the header, the tab icon).
export function LogoMark({ className = '' }) {
  return (
    <svg viewBox="20 0 158 202" className={className} fill="none" aria-hidden="true" focusable="false">
      <path d={DROP} stroke="var(--color-sun)" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="80" cy="122" r="10" fill="#fff" />
      <circle cx="120" cy="122" r="10" fill="#fff" />
      <path d={SMILE} stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The name "amoNHa". It uses the text colour of its parent, so it works on white and on blue.
export function Wordmark({ label, className = '' }) {
  return (
    <svg viewBox="20 -710 4465 720" className={className} fill="currentColor" role="img" aria-label={label}>
      <g transform="scale(1 -1)">
        {LETTERS.map(([x, d]) => (
          <path key={x} transform={`translate(${x} 0)`} d={d} />
        ))}
      </g>
    </svg>
  );
}
