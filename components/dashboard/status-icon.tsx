import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  LoaderCircle,
} from "lucide-react";
import {
  FAILED_CONCLUSIONS,
  getStatusText,
  getStatusTextColor,
} from "@/lib/utils/github-helpers";
import type { GitHubWorkflowRun } from "@/types/github";
import { cn } from "@/lib/utils";

/** Status as shape and colour, with the status name for screen readers. */
export function StatusIcon({
  run,
  className,
}: {
  run: GitHubWorkflowRun;
  className?: string;
}) {
  const status = run.status ?? "";
  const text = getStatusText(status, run.conclusion);

  let Icon = CircleSlash;
  if (status === "in_progress") Icon = LoaderCircle;
  else if (status !== "completed") Icon = CircleDashed;
  else if (run.conclusion === "success") Icon = CircleCheck;
  else if (FAILED_CONCLUSIONS.has(run.conclusion ?? "")) Icon = CircleX;

  return (
    <span title={text} className={cn("shrink-0", className)}>
      <Icon
        aria-hidden
        className={cn(
          "h-4 w-4",
          getStatusTextColor(status, run.conclusion),
          status === "in_progress" && "animate-spin [animation-duration:2s]"
        )}
      />
      <span className="sr-only">{text}</span>
    </span>
  );
}
