"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface AutoRefreshToggleProps {
  isEnabled: boolean;
  onToggle: (enabled: boolean) => void;
}

export function AutoRefreshToggle({
  isEnabled,
  onToggle,
}: AutoRefreshToggleProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          role="switch"
          aria-checked={isEnabled}
          onClick={() => onToggle(!isEnabled)}
          className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          Auto-refresh
          <span
            className={cn(
              "flex h-4 w-7 items-center rounded-full p-0.5 transition-colors",
              isEnabled ? "bg-primary" : "bg-foreground/20"
            )}
          >
            <span
              className={cn(
                "h-3 w-3 rounded-full bg-background transition-transform",
                isEnabled && "translate-x-3"
              )}
            />
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        Every 15s while something is running, every 60s otherwise
      </TooltipContent>
    </Tooltip>
  );
}
