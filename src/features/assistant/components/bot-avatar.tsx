import { cn } from "cn";

import styles from "./bot-avatar.module.css";

export function BotAvatar({ className }: Readonly<{ className?: string }>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={cn(styles.float, className)}>
      <line x1="24" y1="7" x2="24" y2="13" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <circle className={styles.antenna} cx="24" cy="6" r="3" fill="currentColor" />
      <rect x="9" y="13" width="30" height="25" rx="10" fill="currentColor" />
      <rect x="14" y="19" width="20" height="12" rx="6" className="fill-primary" />
      <g className={styles.eyes}>
        <circle cx="20" cy="25" r="2.6" fill="currentColor" />
        <circle cx="28" cy="25" r="2.6" fill="currentColor" />
      </g>
      <rect x="4" y="22" width="3.5" height="9" rx="1.75" fill="currentColor" />
      <rect className={styles.arm} x="40.5" y="22" width="3.5" height="9" rx="1.75" fill="currentColor" />
      <path d="M18 42h12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function TypingDots() {
  return (
    <span className="flex items-center gap-1 py-1">
      <span className="sr-only">Checking the database</span>
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className={cn("bg-muted-foreground size-1.5 rounded-full", styles.dot)}
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
