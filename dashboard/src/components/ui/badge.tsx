import { cn } from "@/lib/utils";

interface BadgeProps {
  children: React.ReactNode;
  variant?: "default" | "success" | "warning" | "destructive" | "secondary";
  className?: string;
}

export function Badge({ children, variant = "default", className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium shadow-sm transition-all duration-200",
        {
          "bg-primary/15 text-primary hover:bg-primary/20": variant === "default",
          "bg-green-500/15 text-green-400 hover:bg-green-500/20": variant === "success",
          "bg-amber-500/15 text-amber-400 hover:bg-amber-500/20": variant === "warning",
          "bg-red-500/15 text-red-400 hover:bg-red-500/20": variant === "destructive",
          "bg-muted text-muted-foreground hover:bg-muted/80": variant === "secondary",
        },
        className
      )}
      style={{ boxShadow: 'var(--shadow-sm)' }}
    >
      {children}
    </span>
  );
}
