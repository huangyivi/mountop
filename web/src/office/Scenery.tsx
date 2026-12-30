export function Scenery({ tick }: { tick: number }) {
  const cloud = (tick % 240) / 2;
  return (
    <svg className="scenery" viewBox="0 0 640 420" preserveAspectRatio="xMidYMax slice" shapeRendering="crispEdges" aria-hidden="true">
      <rect width="640" height="250" fill="#79c7f2" />
      <rect y="250" width="640" height="170" fill="#7dce6a" />
      <rect y="300" width="640" height="40" fill="#68b85a" />
      <g className="cloud" style={{ transform: `translateX(${cloud - 40}px)` }}>
        <rect x="40" y="36" width="70" height="18" fill="#ffffff" />
        <rect x="52" y="24" width="36" height="16" fill="#ffffff" />
      </g>
      <g className="cloud" style={{ transform: `translateX(${(cloud * 0.6) % 280}px)` }}>
        <rect x="280" y="58" width="84" height="16" fill="#fff" />
        <rect x="296" y="46" width="40" height="16" fill="#fff" />
      </g>
      <g fill="#3fa34d">
        <rect x="18" y="168" width="46" height="46" rx="4" />
        <rect x="28" y="150" width="28" height="28" />
        <rect x="34" y="210" width="8" height="28" fill="#8a5a32" />
        <rect x="150" y="132" width="70" height="62" />
        <rect x="166" y="108" width="40" height="34" />
        <rect x="176" y="190" width="10" height="36" fill="#8a5a32" />
        <rect x="520" y="150" width="58" height="52" />
        <rect x="534" y="128" width="30" height="30" />
        <rect x="544" y="198" width="8" height="30" fill="#8a5a32" />
      </g>
      <g>
        <rect x="430" y="92" width="150" height="90" fill="#8fd0f5" />
        <rect x="450" y="70" width="110" height="40" fill="#d7f3ff" />
        <rect x="470" y="150" width="70" height="28" fill="#9aa7b2" />
      </g>
      <rect x="70" y="286" width="500" height="16" fill="#c9844a" />
      <rect x="86" y="246" width="150" height="56" fill="#f4e2c4" />
      <rect x="96" y="230" width="130" height="20" fill="#e25b4a" />
      <rect x="108" y="262" width="28" height="24" fill="#7ec8f0" />
      <rect x="150" y="262" width="28" height="24" fill="#7ec8f0" />
      <rect x="250" y="258" width="92" height="44" fill="#efe6d4" />
      <rect x="262" y="270" width="22" height="18" fill="#87c8ea" />
      <rect x="360" y="250" width="120" height="52" fill="#f7f1e4" />
      <rect x="372" y="262" width="24" height="20" fill="#87c8ea" />
      <rect x="408" y="262" width="24" height="20" fill="#87c8ea" />
      <rect x="300" y="292" width="28" height="18" fill="#6b4a32" />
      <rect x="306" y="286" width="16" height="8" fill="#d7deea" />
    </svg>
  );
}
