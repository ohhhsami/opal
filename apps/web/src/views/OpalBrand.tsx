import { useId } from "react";
import { glowPalette } from "./Backdrop.tsx";

export function OpalBrand({ accent }: { accent: string }) {
  const clip = useId();
  const [base, violet, blue, pink] = glowPalette(accent);
  return (
    <span className="opal-brand">
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none">
        <defs><clipPath id={clip}><circle cx="12" cy="12" r="10" /></clipPath></defs>
        <g clipPath={`url(#${clip})`}>
          <circle cx="12" cy="12" r="10" fill={base} />
          <path d="M1 16C5 20 9 18 12 13S16 3 22 5V24H1Z" fill={violet} />
          <path d="M1 13C5 7 11 10 15 7S16 1 14 0H0Z" fill={blue} />
          <path d="M4 23C10 20 12 20 17 19S21 16 23 13V24H4Z" fill={pink} />
          <path d="M5.5 10.5C6.2 7.6 8.4 5.5 11.2 5" stroke="white" strokeOpacity=".76" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </svg>
      Opal
    </span>
  );
}
