import * as React from "react";
import { cn } from "../../lib/utils";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-[132px] w-full rounded-2xl border border-input bg-[#08101d] px-4 py-3 font-mono text-sm leading-7 text-foreground outline-none transition-all placeholder:text-muted-foreground focus-visible:ring-4 focus-visible:ring-ring/30",
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";

export { Textarea };
