import { cn } from "@/lib/utils";

interface ProgressBarProps {
  /** 0 to 1, or null when the end isn't known */
  value: number | null;
  label: string;
  className?: string;
  barClassName?: string;
}

export function ProgressBar({
  value,
  label,
  className,
  barClassName,
}: ProgressBarProps) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : Math.round(value * 100)}
      className={cn(
        "h-1 w-full overflow-hidden rounded-full bg-foreground/10",
        className
      )}
    >
      {value === null ? (
        <div
          className={cn(
            "h-full w-1/3 rounded-full bg-primary animate-progress-slide",
            barClassName
          )}
        />
      ) : (
        // Slides a full-width bar in rather than animating width: no layout
        <div
          className={cn(
            "h-full w-full rounded-full bg-primary transition-transform duration-1000 ease-linear",
            barClassName
          )}
          style={{ transform: `translateX(${(value - 1) * 100}%)` }}
        />
      )}
    </div>
  );
}
