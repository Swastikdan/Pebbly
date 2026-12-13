// Small original poster illustrations keep the empty state independent of catalog access.
export function PosterStack() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 176 100"
      className="mx-auto mb-5 w-36 sm:w-44"
    >
      <g transform="rotate(-15 54 78)">
        <rect x="22" y="12" width="57" height="80" rx="5" fill="#ebaa65" />
        <circle cx="43" cy="35" r="13" fill="#fae6b8" />
        <path
          fill="#c76445"
          d="M22 64 43 42l8 9 13-17 15 22v31q0 5-5 5H27q-5 0-5-5Z"
        />
        <path fill="#65303a" d="M22 72 49 57l30 16v14q0 5-5 5H27q-5 0-5-5Z" />
      </g>
      <g transform="rotate(15 122 78)">
        <rect x="97" y="12" width="57" height="80" rx="5" fill="#7cbeb3" />
        <circle cx="134" cy="42" r="13" fill="#f6dbab" />
        <path
          fill="#235d64"
          d="M97 71q20-16 38-13t19-10v39q0 5-5 5h-47q-5 0-5-5Z"
        />
        <path fill="#142f40" d="M97 75q24 8 57-7v19q0 5-5 5h-47q-5 0-5-5Z" />
        <path
          fill="none"
          stroke="#235d64"
          strokeWidth="1.5"
          d="M124 25q4 0 5 3 2-3 5-3m2 5q3 0 4 2 1-2 4-2"
        />
      </g>
      <rect
        x="56"
        y="4"
        width="64"
        height="90"
        rx="6"
        fill="#262446"
        className="stroke-background"
        strokeWidth="3"
      />
      <circle cx="89" cy="41" r="17" fill="#dad3f5" />
      <path fill="#9187cf" d="M75 51q16-6 30-17a17 17 0 0 1-30 17Z" />
      <ellipse
        cx="89"
        cy="41"
        rx="27"
        ry="5"
        transform="rotate(-24 89 41)"
        stroke="#f6be80"
        strokeWidth="2"
        fill="none"
      />
      <path
        d="m70 17 1 4 4 1-4 1-1 4-1-4-4-1 4-1Zm35 38 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"
        fill="#fff"
      />
      <path fill="#625b97" d="M58 76 75 66l21 10 22-7v18H58Z" />
      <path fill="#17172f" d="M58 82 76 74l18 5 24-5v13q0 5-5 5H63q-5 0-5-5Z" />
      <path fill="#ffe4bd" d="M83 72h10v2H83Zm-6 4h22v2H77Zm-4 5h30v2H73Z" />
    </svg>
  );
}
