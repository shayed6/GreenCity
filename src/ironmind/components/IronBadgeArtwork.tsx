import type { LevelTier } from '../types';

interface Props {
  tier: LevelTier;
  size?: number;
}

export function IronBadgeArtwork({ tier, size = 48 }: Props) {
  const gradId = `iron_badge_${tier.type}`;
  const glowId = `iron_glow_${tier.type}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-label={`${tier.nameEn} badge`}
      style={{ flex: 'none' }}
    >
      <defs>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={tier.glowColor} />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
        <linearGradient id={gradId} x1="20%" y1="10%" x2="80%" y2="90%">
          <stop offset="0%" stopColor={tier.primaryColor} />
          <stop offset="55%" stopColor={tier.secondaryColor} />
          <stop offset="100%" stopColor="#16211c" />
        </linearGradient>
      </defs>

      <circle cx="50" cy="50" r="48" fill={`url(#${glowId})`} />
      <path
        d="M50 8 L86 22 L86 58 C86 76 64 89 50 95 C36 89 14 76 14 58 L14 22 Z"
        fill={`url(#${gradId})`}
        stroke={tier.primaryColor}
        strokeWidth="3.5"
      />
      {(tier.type === 'IRON' || tier.type === 'STEEL') && (
        <path
          d="M30 43 L50 59 L70 43"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.9"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {tier.type === 'SILVER' && (
        <>
          <path d="M28 38 L50 54 L72 38" fill="none" stroke="#ffffff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M34 51 L50 65 L66 51" fill="none" stroke="#ffffff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {tier.type === 'GOLD' && (
        <path
          d="M50 28 L56 44 L72 50 L56 56 L50 72 L44 56 L28 50 L44 44 Z"
          fill="#FFF8D6"
          stroke="#F5B800"
          strokeWidth="2"
        />
      )}
      {tier.type === 'DIAMOND' && (
        <>
          <path d="M50 27 L72 46 L50 72 L28 46 Z" fill="#E0F2FE" stroke="#0284C7" strokeWidth="2.5" />
          <line x1="28" y1="46" x2="72" y2="46" stroke="#ffffff" strokeWidth="3" />
        </>
      )}
      <path
        d="M24 27 Q50 14 76 27"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.35"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
