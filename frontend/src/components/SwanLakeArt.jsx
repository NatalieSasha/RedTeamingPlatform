export default function SwanLakeArt({ className = "", title }) {
  return (
    <svg
      viewBox="0 0 320 260"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : "true"}
    >
      {title ? <title>{title}</title> : null}

      <g opacity="0.55">
        <path d="M250 34a22 22 0 1 0 12 38 26 26 0 0 1-12-38Z" />
        <circle cx="214" cy="52" r="1.4" />
        <circle cx="230" cy="26" r="1" />
        <circle cx="272" cy="24" r="1.2" />
        <circle cx="288" cy="64" r="1" />
        <circle cx="196" cy="84" r="1" />
      </g>

      <g opacity="0.9">
        <path d="M126 186c-24 1-40-8-45-22-5-15 6-31 30-38 25-8 54-3 69 12 13 13 12 29-3 38-15 10-35 10-51 10Z" />
        <path d="M126 136c-7-14-6-29 4-40 8-9 20-12 26-5 6 7 1 15-7 19-7 4-9 11-4 18" />
        <path d="M149 94c-5-3-10-2-13 2-3 5 0 10 5 11 5 1 9-3 8-8" />
        <path d="M144 91l-12-3 9 7" />
        <path d="M133 160c13-9 32-10 48-3-8 11-28 16-48 3Z" />
        <path d="M94 164c-8 4-15 10-20 17M86 176c-7 3-12 7-16 12" opacity="0.7" />
        <path d="M186 181c9 0 18 3 25 8" opacity="0.55" />
      </g>

      <g opacity="0.5">
        <path d="M40 204c26-6 52-6 78 0s52 6 78 0 52-6 78 0" />
        <path d="M58 216c22-4 44-4 66 0s44 4 66 0 44-4 66 0" opacity="0.7" />
        <path d="M82 228c18-3 36-3 54 0s36 3 54 0 36-3 54 0" opacity="0.45" />
      </g>

      <g opacity="0.5">
        <path d="M36 228c2-14 3-28 8-40M44 228c1-11 5-20 11-28M30 228c0-9-2-18-6-25" />
        <path d="M48 200c-6-2-10-6-12-11M54 207c7-3 11-7 13-13" />
      </g>

      <g opacity="0.7">
        <path d="M228 226c3-11 8-21 15-29M236 226c2-8 5-15 10-20M244 226c4-7 9-12 15-15" />
      </g>
    </svg>
  );
}
