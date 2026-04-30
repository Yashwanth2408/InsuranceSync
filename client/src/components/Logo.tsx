import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  size?: number;
  showWordmark?: boolean;
  ariaLabel?: string;
}

/**
 * InsureSync mark — two interlocking arcs symbolising the AI extraction loop
 * closing back through the HITL human-review gate. Monochrome, currentColor.
 */
export function Logo({ className, size = 28, showWordmark = true, ariaLabel = "InsureSync" }: LogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5", className)} aria-label={ariaLabel}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Outer ring — claim lifecycle */}
        <path d="M16 4 a12 12 0 0 1 0 24" />
        <path d="M16 28 a12 12 0 0 1 0 -24" strokeDasharray="2 3" opacity="0.55" />
        {/* Inner mark — schema lock + HITL gate (a small square inside an arc) */}
        <rect x="11.5" y="11.5" width="9" height="9" rx="1.25" />
        <path d="M16 11.5 v-3" />
        <path d="M16 23.5 v-3" />
      </svg>
      {showWordmark && (
        <span className="font-display font-semibold text-[15px] tracking-tight">
          InsureSync
        </span>
      )}
    </div>
  );
}
