import type { WebProviderId } from '../../shared/types';

export function BrandMark() {
  return (
    <span className="st-brand-mark" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <path
          d="M6.5 8.5C6.5 6.567 8.067 5 10 5H15C16.933 5 18.5 6.567 18.5 8.5C18.5 10.433 16.933 12 15 12H9C7.067 12 5.5 13.567 5.5 15.5C5.5 17.433 7.067 19 9 19H14C15.933 19 17.5 17.433 17.5 15.5"
          stroke="url(#st-grad)"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="st-grad" x1="5" y1="5" x2="19" y2="19" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38BDF8" />
            <stop offset="0.5" stopColor="#818CF8" />
            <stop offset="1" stopColor="#C084FC" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}

export function ProviderIcon({ id, size = 15 }: { id: WebProviderId; size?: number }) {
  if (id === 'chatgpt') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9.5" stroke="#10A37F" strokeWidth="2" />
        <path
          d="M12 6.5V17.5M7.2 9.25L16.8 14.75M16.8 9.25L7.2 14.75"
          stroke="#10A37F"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (id === 'claude') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3.5L14.2 9.8L20.5 12L14.2 14.2L12 20.5L9.8 14.2L3.5 12L9.8 9.8L12 3.5Z"
          fill="#D97757"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path
        d="M12 3C12 8.2 15.8 12 21 12C15.8 12 12 15.8 12 21C12 15.8 8.2 12 3 12C8.2 12 12 8.2 12 3Z"
        fill="url(#gem-grad)"
      />
      <defs>
        <linearGradient id="gem-grad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4285F4" />
          <stop offset="1" stopColor="#A855F7" />
        </linearGradient>
      </defs>
    </svg>
  );
}
