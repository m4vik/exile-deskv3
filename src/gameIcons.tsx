import React from 'react';
import type {StepKind} from '../shared/campaignTracker';

export function StepKindIcon({kind, size = 18}: {kind: StepKind; size?: number}) {
  switch (kind) {
    case 'boss':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="step-kind-icon kind-boss">
          <path d="M12 3c4.2 0 7 3.1 7 7.1 0 2.6-1.3 4.6-3 5.7V19a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-3.2c-1.7-1.1-3-3.1-3-5.7C5 6.1 7.8 3 12 3Z" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="9.2" cy="10.5" r="1.4" fill="currentColor" />
          <circle cx="14.8" cy="10.5" r="1.4" fill="currentColor" />
          <path d="M10 16v3M14 16v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'town':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="step-kind-icon kind-town">
          <path d="M4 11.5 12 4l8 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6.5 10.5V19h11v-8.5" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M10 19v-4.5h4V19" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case 'waypoint':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="step-kind-icon kind-waypoint">
          <polygon points="12,3 21,12 12,21 3,12" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    case 'trial':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="step-kind-icon kind-trial">
          <path d="M12 3 19 7v5.5c0 4.2-2.9 7.2-7 8.5-4.1-1.3-7-4.3-7-8.5V7l7-4Z" stroke="currentColor" strokeWidth="1.7" />
          <path d="M9.5 12 11.2 13.8 14.8 9.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'quest':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="step-kind-icon kind-quest">
          <path d="M12 3.5 14.4 8.7 20 9.4 15.8 13.3 16.9 19 12 16.1 7.1 19 8.2 13.3 4 9.4 9.6 8.7 12 3.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="step-kind-icon kind-zone">
          <path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export function StepKindLabel(kind: StepKind): string {
  switch (kind) {
    case 'boss':
      return 'Босс';
    case 'town':
      return 'Город';
    case 'waypoint':
      return 'Переход';
    case 'trial':
      return 'Испытание';
    case 'quest':
      return 'Цель';
    default:
      return 'Локация';
  }
}

export function GoldIcon({size = 18}: {size?: number}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="inline-svg-icon">
      <circle cx="12" cy="12" r="8.5" fill="#3a2f15" stroke="#e5c165" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="5" stroke="#e5c165" strokeWidth="1.2" opacity="0.7" />
      <path d="M12 8.5v7M9.8 10.6c0-.8.9-1.4 2.2-1.4s2.2.6 2.2 1.4-.9 1.4-2.2 1.4-2.2.6-2.2 1.4.9 1.4 2.2 1.4 2.2-.6 2.2-1.4" stroke="#f5dc93" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
