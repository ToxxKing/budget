/** Décor de l'accueil : le soleil se lève à mesure que la paie approche. */
export function SunsetSky({ days }) {
  // 0 = la paie est loin, le soleil dépasse à peine des collines ; 1 = jour de paie, il est levé.
  const near = 1 - Math.min(1, days / 31);
  const y = 210 - near * 70;
  return (
    <div className="sunset-sky" aria-hidden="true">
      <svg viewBox="0 0 390 330" preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id="sunset-glow"><stop offset="0" stopColor="#ffb457" stopOpacity=".95" /><stop offset=".45" stopColor="#ff8a4a" stopOpacity=".5" /><stop offset="1" stopColor="#ee5a44" stopOpacity="0" /></radialGradient>
          <linearGradient id="sunset-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff0b8" /><stop offset="1" stopColor="#ffc24a" /></linearGradient>
          <linearGradient id="sunset-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#123c55" /><stop offset="1" stopColor="#0b2438" /></linearGradient>
        </defs>
        <circle cx="320" cy={y} r={125 + near * 40} fill="url(#sunset-glow)" />
        <circle cx="320" cy={y} r="44" fill="url(#sunset-sun)" />
        <path d="M0 192 C40 182 62 160 96 164 S150 194 186 188 S246 164 282 178 S350 190 390 168 V330 H0Z" fill="#a8433f" />
        <path d="M0 222 C50 198 92 200 132 214 S214 234 258 214 S340 194 390 212 V330 H0Z" fill="#733d52" />
        <path d="M0 248 C70 228 118 252 176 256 S300 226 390 244 V330 H0Z" fill="#2c4260" />
        <path d="M0 282 C80 258 150 276 220 278 S340 262 390 272 V330 H0Z" fill="url(#sunset-ground)" />
      </svg>
    </div>
  );
}
