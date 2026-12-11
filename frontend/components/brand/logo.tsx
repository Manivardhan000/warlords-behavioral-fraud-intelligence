import { cn } from "@/lib/utils";

export function Logo({ className, showWord = true }: { className?: string; showWord?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="relative flex h-9 w-9 items-center justify-center">
        <svg viewBox="0 0 40 40" className="h-9 w-9 drop-shadow-[0_0_14px_rgba(56,189,248,0.35)]">
          <defs>
            <linearGradient id="warlords-mark" x1="0" y1="0" x2="40" y2="40">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="55%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
          <path
            d="M20 2.5 34.5 7v11.2c0 8.6-5.8 15.6-14.5 19.3C11.3 33.8 5.5 26.8 5.5 18.2V7L20 2.5Z"
            fill="url(#warlords-mark)"
            opacity="0.16"
          />
          <path
            d="M20 3.8 33.2 8v10.4c0 8-5.3 14.4-13.2 17.9-7.9-3.5-13.2-9.9-13.2-17.9V8L20 3.8Z"
            fill="none"
            stroke="url(#warlords-mark)"
            strokeWidth="1.4"
          />
          <path d="m12.8 13.5 2.7 9.8 2.6-6.4 2.5 6.4 2.7-9.8" fill="none" stroke="#e0f2fe" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="28.4" cy="12.6" r="1.6" fill="#22d3ee" />
        </svg>
      </div>
      {showWord ? (
        <div className="leading-none">
          <div className="font-display text-[15px] font-semibold tracking-[0.18em] text-white">WARLORDS</div>
          <div className="mt-1 text-[9px] font-medium uppercase tracking-[0.24em] text-slate-500">Fraud Intelligence</div>
        </div>
      ) : null}
    </div>
  );
}
