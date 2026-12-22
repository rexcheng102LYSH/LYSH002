import React from 'react';
import { getArtUrl } from '../../data/artManifest';
import type { RelicDefinition } from '../../engine/types';
import type { ArtStyle } from '../../services/settings';

interface RelicEmblemProps {
  relic: RelicDefinition;
  artStyle: ArtStyle;
  size?: 'sm' | 'lg';
}

function renderRelicVector(id: string) {
  switch (id) {
    case 'brass_spur':
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 28 C18 60, 56 60, 56 28" />
          <line x1="37" y1="52" x2="37" y2="66" />
          <circle cx="37" cy="70" r="8" />
          <line x1="37" y1="58" x2="37" y2="82" />
          <line x1="25" y1="70" x2="49" y2="70" />
        </g>
      );
    case 'spiked_collar':
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="44" cy="48" rx="24" ry="14" />
          <path d="M22 40 L14 34 L20 46" />
          <path d="M66 40 L74 34 L68 46" />
          <path d="M44 62 L40 72 L48 72 Z" />
          <path d="M32 60 L26 68 L35 66" />
          <path d="M56 60 L62 68 L53 66" />
        </g>
      );
    case 'silver_cylinder':
      return (
        <g strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="44" cy="44" r="24" />
          <circle cx="44" cy="44" r="5" />
          <circle cx="44" cy="28" r="4.5" />
          <circle cx="58" cy="36" r="4.5" />
          <circle cx="58" cy="52" r="4.5" />
          <circle cx="44" cy="60" r="4.5" />
          <circle cx="30" cy="52" r="4.5" />
          <circle cx="30" cy="36" r="4.5" />
        </g>
      );
    case 'canteen_whiskey':
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="38" y="16" width="12" height="10" rx="2" />
          <path d="M26 30 L62 30 L66 68 C66 74, 22 74, 22 68 Z" />
          <rect x="30" y="42" width="28" height="16" rx="2" />
          <line x1="36" y1="50" x2="52" y2="50" />
        </g>
      );
    case 'hound_whistle':
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M26 24 C36 22, 58 46, 62 72 C48 64, 30 46, 26 24 Z" />
          <circle cx="34" cy="32" r="3" />
          <path d="M56 26 C64 24, 68 30, 68 36" />
          <path d="M62 20 C72 18, 76 26, 76 34" />
        </g>
      );
    case 'worn_ledger':
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="24" y="18" width="40" height="52" rx="3" />
          <line x1="31" y1="18" x2="31" y2="70" />
          <line x1="38" y1="32" x2="56" y2="32" />
          <line x1="38" y1="42" x2="56" y2="42" />
          <line x1="38" y1="52" x2="50" y2="52" />
        </g>
      );
    case 'black_powder_pouch':
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M36 20 L52 20 L48 30 L40 30 Z" />
          <path d="M40 30 C24 36, 20 68, 44 70 C68 68, 64 36, 48 30 Z" />
          <path d="M44 42 L48 50 L42 50 L46 58" />
        </g>
      );
    case 'tattered_bandana':
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 30 L70 30 L44 68 Z" />
          <path d="M26 38 L62 38" strokeDasharray="3 3" />
          <circle cx="44" cy="48" r="5" />
        </g>
      );
    default:
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="44,16 68,36 58,68 30,68 20,36" />
          <circle cx="44" cy="44" r="9" />
        </g>
      );
  }
}

export const RelicEmblem: React.FC<RelicEmblemProps> = ({
  relic,
  artStyle,
  size = 'lg',
}) => {
  const customArt = getArtUrl(`relic_${relic.id}`);

  if (customArt) {
    return (
      <div className={`cdx-relic-emblem cdx-relic-emblem--${artStyle} cdx-relic-emblem--${size} is-raster`}>
        <img src={customArt} alt={relic.name} draggable={false} />
      </div>
    );
  }

  return (
    <div
      className={`cdx-relic-emblem cdx-relic-emblem--${artStyle} cdx-relic-emblem--${size}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 88 88" className="cdx-relic-emblem__svg">
        {renderRelicVector(relic.id)}
      </svg>
      <span className="cdx-relic-emblem__icon">{relic.icon}</span>
    </div>
  );
};
