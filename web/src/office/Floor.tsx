export function Floor() {
  return (
    <svg className="floor" viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice" shapeRendering="crispEdges" aria-hidden="true">
      <rect width="640" height="420" fill="#c8b79a" />
      <g fill="#bfae90">
        {Array.from({ length: 14 }, (_, index) => <rect key={index} x={index * 48} width="2" height="420" />)}
      </g>
      <rect x="210" y="18" width="8" height="384" fill="#8d6b45" />
      <rect x="24" y="28" width="170" height="150" fill="#8d6b45" />
      <rect x="32" y="36" width="154" height="112" fill="#6ea0d4" />
      <rect x="24" y="168" width="170" height="12" fill="#f4efe4" />
      <rect x="250" y="36" width="86" height="54" fill="#d7c4a4" />
      <rect x="258" y="44" width="28" height="22" fill="#8ec8ef" />
      <rect x="292" y="44" width="28" height="22" fill="#8ec8ef" />
      <rect x="250" y="86" width="86" height="8" fill="#8a5a32" />
      <rect x="360" y="36" width="86" height="54" fill="#d7c4a4" />
      <rect x="368" y="44" width="28" height="22" fill="#8ec8ef" />
      <rect x="402" y="44" width="28" height="22" fill="#8ec8ef" />
      <rect x="360" y="86" width="86" height="8" fill="#8a5a32" />
      <rect x="470" y="36" width="86" height="54" fill="#d7c4a4" />
      <rect x="478" y="44" width="28" height="22" fill="#8ec8ef" />
      <rect x="512" y="44" width="28" height="22" fill="#8ec8ef" />
      <rect x="470" y="86" width="86" height="8" fill="#8a5a32" />
      <rect x="250" y="210" width="86" height="54" fill="#d7c4a4" />
      <rect x="258" y="218" width="28" height="22" fill="#8ec8ef" />
      <rect x="292" y="218" width="28" height="22" fill="#8ec8ef" />
      <rect x="250" y="260" width="86" height="8" fill="#8a5a32" />
      <rect x="360" y="210" width="86" height="54" fill="#d7c4a4" />
      <rect x="368" y="218" width="28" height="22" fill="#8ec8ef" />
      <rect x="402" y="218" width="28" height="22" fill="#8ec8ef" />
      <rect x="360" y="260" width="86" height="8" fill="#8a5a32" />
      <rect x="500" y="300" width="70" height="46" fill="#6b4a32" />
      <rect x="518" y="286" width="34" height="16" fill="#f7e27a" />
      <rect x="40" y="250" width="120" height="70" fill="#efe6d4" />
      <rect x="52" y="262" width="40" height="28" fill="#8ec8ef" />
    </svg>
  );
}
