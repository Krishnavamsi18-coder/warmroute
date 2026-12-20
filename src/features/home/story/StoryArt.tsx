import { useTranslation } from 'react-i18next';

/**
 * The story's world in one SVG (1600×900). Flat, warm silhouettes; no faces. Every animated part
 * has an `st-*` class that buildStoryTimeline targets inside the stage's scope.
 * Key action stays inside x 450–1150 so phones (which crop the sides) never lose it.
 */

// Deterministic star field and skyline windows (no Math.random: same picture every render).
const STARS = Array.from({ length: 46 }, (_, i) => ({ x: (i * 337) % 1600, y: 30 + ((i * 151) % 380), r: i % 7 === 0 ? 2.2 : 1.2 }));
const BLOCKS = [
  { x: 40, w: 90, h: 90 }, { x: 330, w: 110, h: 120 }, { x: 560, w: 70, h: 150 }, { x: 640, w: 120, h: 95 },
  { x: 770, w: 90, h: 130 }, { x: 1130, w: 120, h: 110 }, { x: 1460, w: 120, h: 140 },
];
const WINDOWS = BLOCKS.flatMap((b, bi) =>
  Array.from({ length: Math.floor(b.w / 22) * Math.floor((b.h - 20) / 26) }, (_, i) => {
    const cols = Math.floor(b.w / 22);
    return { x: b.x + 8 + (i % cols) * 22, y: 600 - b.h + 12 + Math.floor(i / cols) * 26, k: `${bi}-${i}` };
  }).filter((_, i) => (i * 7 + bi) % 3 !== 0),
);

const SIL = '#1E2C48';     // figure silhouette
const SIL_DARK = '#16223A';

export function StoryArt() {
  const { t } = useTranslation();
  return (
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="st-night" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#03060E" /><stop offset="0.7" stopColor="#0B1426" /><stop offset="1" stopColor="#0F1B33" />
        </linearGradient>
        <linearGradient id="st-dawnsky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3A5A7A" /><stop offset="0.55" stopColor="#E9B394" /><stop offset="1" stopColor="#FBEFE6" />
        </linearGradient>
        <radialGradient id="st-lamp" cx="0.5" cy="0" r="1">
          <stop offset="0" stopColor="#FFC98A" stopOpacity="0.55" /><stop offset="1" stopColor="#FFC98A" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="st-moonglow"><stop offset="0" stopColor="#E3F0FF" stopOpacity="0.35" /><stop offset="1" stopColor="#E3F0FF" stopOpacity="0" /></radialGradient>
        <linearGradient id="st-blanket" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#F06A1F" /><stop offset="1" stopColor="#FF8A3D" />
        </linearGradient>
      </defs>

      <g className="st-world" transform="matrix(1,0,0,1,0,0)">
        <rect width="1600" height="900" fill="url(#st-night)" />
        <rect className="st-dawn" width="1600" height="900" fill="url(#st-dawnsky)" opacity="0" />
        <g className="st-stars" fill="#E3F0FF">
          {STARS.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={0.35 + (i % 4) * 0.15} />)}
        </g>
        <g className="st-moon">
          <circle cx="1240" cy="170" r="110" fill="url(#st-moonglow)" />
          <circle cx="1240" cy="170" r="36" fill="#E3F0FF" opacity="0.9" />
        </g>
        <circle className="st-sun" cx="800" cy="720" r="80" fill="#FFD9B8" opacity="0" />

        {/* Delhi skyline: India Gate, Qutub Minar, Jama Masjid, Lotus Temple, metro */}
        <g className="st-skyline" fill="#12203A">
          {BLOCKS.map((b, i) => <rect key={i} x={b.x} y={600 - b.h} width={b.w} height={b.h} />)}
          <path d="M160 600 V470 H176 V452 H284 V470 H300 V600 H262 V526 Q230 490 198 526 V600 Z" />
          <rect x="186" y="438" width="88" height="16" />
          <path d="M474 600 L482 330 L500 330 L508 600 Z" />
          <rect x="478" y="318" width="26" height="14" rx="3" />
          <path d="M890 600 V540 H1110 V600 Z" />
          <path d="M918 540 A32 32 0 0 1 982 540 Z M960 540 A40 44 0 0 1 1040 540 Z M1018 540 A32 32 0 0 1 1082 540 Z" />
          <rect x="884" y="452" width="14" height="148" /><rect x="1102" y="452" width="14" height="148" />
          <path d="M880 452 L891 432 L902 452 Z M1098 452 L1109 432 L1120 452 Z" />
          <path d="M1290 600 Q1318 530 1352 508 Q1386 530 1414 600 Z M1262 600 Q1290 556 1322 546 L1340 600 Z M1364 600 L1382 546 Q1414 556 1442 600 Z" />
        </g>
        <g className="st-windows" fill="#FFD39A">
          {WINDOWS.map((w) => <rect key={w.k} className="st-win" x={w.x} y={w.y} width="10" height="12" opacity="0.06" />)}
        </g>
        <g className="st-metro" fill="#16223A">
          <rect x="0" y="612" width="1600" height="10" />
          {Array.from({ length: 11 }, (_, i) => <rect key={i} x={40 + i * 160} y="622" width="12" height="60" />)}
          <g className="st-train">
            <rect x="0" y="590" width="280" height="22" rx="6" fill="#1D2E4E" />
            {Array.from({ length: 9 }, (_, i) => <rect key={i} x={14 + i * 30} y="595" width="18" height="9" rx="2" fill="#FFD39A" opacity="0.7" />)}
          </g>
        </g>

        {/* Street */}
        <rect y="680" width="1600" height="42" fill="#16233D" />
        <rect y="720" width="1600" height="6" fill="#22355A" />
        <rect y="726" width="1600" height="174" fill="#0A1222" />
        {Array.from({ length: 9 }, (_, i) => <rect key={i} x={30 + i * 190} y="808" width="90" height="6" rx="3" fill="#1D2B47" />)}

        {/* Rain basera */}
        <g className="st-shelter">
          <rect x="1236" y="548" width="220" height="134" fill="#1A2740" />
          <path d="M1220 552 L1346 486 L1472 552 Z" fill="#14203A" />
          <rect x="1262" y="560" width="168" height="26" rx="4" fill="#0F1B33" />
          <text x="1346" y="579" textAnchor="middle" fontSize="15" fontWeight="600" fill="#9CC9FF" letterSpacing="1">{t('story.shelterSign')}</text>
          <rect className="st-shelter-win" x="1388" y="604" width="44" height="40" rx="3" fill="#FFD39A" opacity="0.08" />
          <rect x="1272" y="606" width="58" height="76" fill="#0A1222" />
          <rect className="st-door" x="1272" y="606" width="58" height="76" fill="#2A3A5C" transform="matrix(0.05,0,0,1,1208.4,0)" />
        </g>

        {/* Streetlamp with a flickering cone */}
        <g className="st-lamp">
          <g className="st-cone-wrap"><polygon className="st-cone" points="694,432 586,690 806,690" fill="url(#st-lamp)" /></g>
          <rect x="616" y="420" width="8" height="262" fill="#27375A" />
          <path d="M620 424 Q640 404 690 420" stroke="#27375A" strokeWidth="7" fill="none" />
          <rect x="676" y="418" width="34" height="12" rx="6" fill="#FFD39A" />
        </g>

        {/* The person sleeping on the pavement, under a thin sheet */}
        <g className="st-sleeper">
          <rect x="694" y="676" width="196" height="8" rx="3" fill="#3A2E22" />
          <circle cx="716" cy="663" r="15" fill={SIL} />
          <path d="M728 680 Q744 650 790 652 Q850 652 878 676 L878 680 Z" fill={SIL} />
          <path className="st-sheet" d="M724 680 Q744 646 792 648 Q854 650 884 678 L884 682 L724 682 Z" fill="#8EA2BF" opacity="0.7" />
          <g className="st-breath" fill="#E3F0FF">
            <circle cx="698" cy="652" r="5" opacity="0.5" /><circle cx="688" cy="640" r="4" opacity="0.35" /><circle cx="680" cy="628" r="3" opacity="0.2" />
          </g>
          <g className="st-blanket" transform="matrix(0.001,0,0,1,721.28,0)">
            <path d="M722 682 Q738 640 792 642 Q858 644 890 680 L890 684 L722 684 Z" fill="url(#st-blanket)" />
            <path d="M760 646 L770 684 M800 643 L806 684 M840 650 L842 684" stroke="#FFD9B8" strokeWidth="3" opacity="0.5" />
          </g>
        </g>

        {/* The passer-by: scarf, bag, phone */}
        <g className="st-walker" transform="translate(-260 0)">
          <g className="st-legs" fill={SIL_DARK}>
            <rect className="st-leg-a" x="-10" y="620" width="10" height="66" rx="4" />
            <rect className="st-leg-b" x="2" y="620" width="10" height="66" rx="4" />
          </g>
          <path d="M-22 626 L-14 560 Q0 548 14 560 L22 626 Z" fill="#263A60" />
          <rect x="16" y="588" width="22" height="26" rx="4" fill="#1A2B4A" />
          <path d="M-12 560 Q0 568 12 560 L12 568 Q0 576 -12 568 Z" fill="#F06A1F" />
          <path d="M8 566 L16 604 L10 606 Z" fill="#F06A1F" />
          <g className="st-head" transform="matrix(1,0,0,1,0,0)">
            <circle cx="0" cy="538" r="16" fill={SIL} />
            <path d="M-16 536 Q-14 518 2 520 Q14 522 16 532 Q6 528 -4 532 Z" fill="#101A2E" />
          </g>
          <rect className="st-phone-dot" x="24" y="574" width="9" height="15" rx="2" fill="#9CC9FF" opacity="0" />
        </g>

        {/* Officer on a scooter, blanket bag on the back */}
        <g className="st-scooter" transform="translate(900 0)">
          <circle cx="930" cy="668" r="15" fill="#0A1222" stroke="#3A5A7A" strokeWidth="5" />
          <circle cx="1030" cy="668" r="15" fill="#0A1222" stroke="#3A5A7A" strokeWidth="5" />
          <path d="M920 662 Q930 636 960 640 L1012 640 Q1024 626 1034 610 L1040 612 Q1036 640 1040 662 Z" fill="#2B4A78" />
          <rect x="986" y="606" width="40" height="30" rx="6" fill="#F06A1F" />
          <path d="M962 640 L966 590 Q980 576 994 590 L996 640 Z" fill="#9CC9FF" />
          <circle cx="980" cy="566" r="14" fill={SIL} />
          <path d="M966 562 Q980 546 994 562 Z" fill="#9CC9FF" />
        </g>

        {/* Officer kneeling at a respectful distance */}
        <g className="st-kneeler" opacity="0">
          <path d="M936 682 L944 650 L966 650 L972 682 Z" fill={SIL_DARK} />
          <path d="M942 652 L946 604 Q958 594 970 604 L972 652 Z" fill="#9CC9FF" />
          <circle cx="958" cy="584" r="14" fill={SIL} />
          <path d="M944 580 Q958 564 972 580 Z" fill="#9CC9FF" />
          <rect x="976" y="644" width="34" height="34" rx="6" fill="#F06A1F" />
        </g>

        {/* Walking together to the shelter */}
        <g className="st-pair" opacity="0">
          <g>
            <rect x="836" y="626" width="10" height="56" rx="4" fill={SIL_DARK} /><rect x="850" y="626" width="10" height="56" rx="4" fill={SIL_DARK} />
            <path d="M826 632 Q830 584 848 576 Q866 584 870 632 Z" fill="url(#st-blanket)" />
            <circle cx="848" cy="560" r="15" fill={SIL} />
          </g>
          <g>
            <rect x="896" y="622" width="10" height="60" rx="4" fill={SIL_DARK} /><rect x="910" y="622" width="10" height="60" rx="4" fill={SIL_DARK} />
            <path d="M890 626 L894 574 Q908 564 922 574 L926 626 Z" fill="#9CC9FF" />
            <circle cx="908" cy="552" r="14" fill={SIL} />
            <path d="M894 548 Q908 532 922 548 Z" fill="#9CC9FF" />
          </g>
        </g>

        <rect className="st-warm" width="1600" height="900" fill="#FF8A3D" opacity="0" style={{ mixBlendMode: 'soft-light' }} />
      </g>
    </svg>
  );
}
