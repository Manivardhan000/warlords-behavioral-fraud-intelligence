"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400 active:scale-[0.99]",
        violet:
          "bg-violet-500 text-white shadow-lg shadow-violet-500/20 hover:bg-violet-400 active:scale-[0.99]",
        emerald:
          "bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-400/20 hover:bg-emerald-300 active:scale-[0.99]",
        outline:
          "border border-white/12 bg-white/[0.03] text-slate-200 hover:border-white/25 hover:bg-white/[0.06]",
        ghost: "text-slate-400 hover:bg-white/[0.06] hover:text-slate-100",
        danger:
          "border border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20",
        success:
          "border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-8 rounded-lg px-3 text-xs",
        lg: "h-12 rounded-2xl px-6 text-[15px]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  ),
);
Button.displayName = "Button";

export { buttonVariants };
