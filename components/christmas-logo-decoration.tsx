import { useId } from "react";

// These paths match the three tiers in public/logos/logo_sokna_color.svg.
const treeTiers = [
  "M720.87,64.57l-29.63,42.57c-.29.42,0,1,.52,1h59.98c.52,0,.82-.58.52-1l-29.63-42.57c-.43-.62-1.34-.62-1.77,0Z",
  "M720.87,32.07l-29.63,42.57c-.29.42,0,1,.52,1h59.98c.52,0,.82-.58.52-1l-29.63-42.57c-.43-.62-1.34-.62-1.77,0Z",
  "M720.87,1.37l-28.38,40.78c-.29.42,0,1,.52,1h57.49c.52,0,.82-.58.52-1l-28.38-40.78c-.43-.62-1.34-.62-1.77,0Z",
];

const ornaments = [
  [720, 17], [728, 29], [710, 35], [734, 39],
  [720, 48], [732, 56], [711, 62], [725, 66], [701, 71],
  [719, 81], [731, 92], [709, 97], [737, 101], [719, 103],
];

const baubleColors = {
  red: ["#ffe3d6", "#e76570", "#a32842"],
  gold: ["#fff4cb", "#f1c461", "#ad722d"],
  ice: ["#f8fdff", "#abd9ed", "#5284a0"],
};

const sceneBaubles = [
  { x: 722, y: 24, color: "red" },
  { x: 715, y: 52, color: "gold" },
  { x: 733, y: 65, color: "ice" },
  { x: 716, y: 84, color: "red" },
  { x: 706, y: 94, color: "ice" },
  { x: 730, y: 94, color: "gold" },
] as const;

function SceneBaubles() {
  const id = useId();

  return (
    <g>
      <defs>
        {Object.entries(baubleColors).map(([color, [shine, face, shade]]) => (
          <radialGradient key={color} id={`${id}-${color}`} cx="33%" cy="29%" r="75%">
            <stop stopColor={shine} />
            <stop offset=".43" stopColor={face} />
            <stop offset="1" stopColor={shade} />
          </radialGradient>
        ))}
      </defs>
      {sceneBaubles.map(({ x, y, color }) => (
        <g key={x}>
          <rect x={x - 1.45} y={y - 5.15} width="2.9" height="2.3" rx=".6" fill="#e3ca98" />
          <circle cx={x} cy={y} r="4" fill={`url(#${id}-${color})`} />
        </g>
      ))}
    </g>
  );
}

function ChristmasStar({ transform }: { transform: string }) {
  return (
    <path
      d="M0-24 6.4-8.4 23-7.4 10 3.4 14.5 20 0 10.8-14.5 20-10 3.4-23-7.4-6.4-8.4Z"
      fill="#ffc85a"
      stroke="#dd9b34"
      strokeWidth="1.4"
      strokeLinejoin="round"
      transform={transform}
    />
  );
}

export function ChristmasWordmarkDecoration() {
  return (
    <svg aria-hidden="true" viewBox="0 0 752.39 109.05" className="pointer-events-none absolute inset-0 size-full overflow-visible">
      <ChristmasStar transform="translate(721.75 -20) scale(1.05)" />
      <path d="M2-3C10-28 26-48 45-49c16-1 28 8 40 19l-9 10c-11-5-19-11-26-5l12 17Z" fill="#cf3146" />
      <path d="M49-9c-5-9-8-16-7-22 3 6 10 11 17 14l4 6Z" fill="#a91e32" />
      <path d="M5-7Q32-16 56-13c6 0 10 4 10 10 0 4-3 7-8 7Q33 3 8 10c-5 1-9-2-9-7 0-4 2-8 6-10Z" fill="#fffaf3" stroke="#dbcfc6" strokeWidth="2.5" />
      <circle cx="82" cy="-25" r="12" fill="#fffaf3" stroke="#dbcfc6" strokeWidth="2.5" />
    </svg>
  );
}

export function ChristmasTreeMark({ className, scene = false }: { className?: string; scene?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox={scene ? "690 -14 64 123" : "690 -23 64 132"} className={className}>
      {treeTiers.map((path) => <path key={path} d={path} fill="#6f985f" />)}
      <ChristmasStar transform={scene ? "translate(721.75 -3.4) scale(.39)" : "translate(721.75 -10) scale(.53)"} />
      {scene ? <SceneBaubles /> : ornaments.map(([x, y], index) => (
        <circle key={y} cx={x} cy={y} r="1.15" fill={["#ffe09a", "#fff8de", "#ff9d97"][index % 3]} />
      ))}
    </svg>
  );
}

export function SnowyAppTreeMark({ size }: { size: number }) {
  return (
    <svg width={size * .375} height={size * .65625} viewBox="690 0 64 109" aria-hidden="true">
      {treeTiers.map((path, index) => {
        const clipId = `snowy-app-tree-tier-${index}`;
        return (
          <g key={path}>
            <defs><clipPath id={clipId}><path d={path} /></clipPath></defs>
            <g clipPath={`url(#${clipId})`}>
              <rect x="690" width="64" height="109" fill="#f9faf6" />
              <path
                d="M690 30L700.18 31.09C709.22 34.12 712.89 33.08 722.7 29.82C730.3 27.31 733.97 34.42 743.28 31.03L754 30V46H690Z"
                fill="#344B39"
                transform={`translate(0 ${[63.2, 30.7, 0][index]})`}
              />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
