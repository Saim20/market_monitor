import { cn } from "@/lib/utils";
import { ButtonHTMLAttributes, forwardRef } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "destructive" | "ghost" | "outline";
  size?: "sm" | "md" | "lg" | "icon";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]",
          {
            "bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary)]/90 focus:ring-[var(--primary)]":
              variant === "primary",
            "bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:bg-[var(--secondary)]/80 focus:ring-[var(--secondary)]":
              variant === "secondary",
            "bg-[var(--destructive)] text-[var(--destructive-foreground)] hover:bg-[var(--destructive)]/90 focus:ring-[var(--destructive)]":
              variant === "destructive",
            "hover:bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]":
              variant === "ghost",
            "border border-[var(--border)] bg-transparent hover:bg-[var(--muted)] text-[var(--foreground)]":
              variant === "outline",
          },
          {
            "text-xs px-2.5 py-1.5 h-8": size === "sm",
            "text-sm px-4 py-2 h-10": size === "md",
            "text-base px-6 py-3 h-12": size === "lg",
            "p-2 h-9 w-9": size === "icon",
          },
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
