import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.14em]",
  {
    variants: {
      variant: {
        default: "bg-secondary text-secondary-foreground",
        added: "bg-emerald-500/15 text-emerald-300",
        removed: "bg-red-500/15 text-red-200",
        changed: "bg-amber-500/15 text-amber-200",
        unchanged: "bg-slate-500/15 text-slate-200",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({ className, variant, ...props }: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof badgeVariants>) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
