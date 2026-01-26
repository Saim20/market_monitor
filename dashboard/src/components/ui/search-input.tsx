"use client";

import { cn } from "@/lib/utils";
import { Search, X } from "lucide-react";
import { InputHTMLAttributes, forwardRef, useEffect, useRef, useState } from "react";

interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
    onSearch: (value: string) => void;
    onClear?: () => void;
    debounceMs?: number;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
    ({ className, onSearch, onClear, debounceMs = 300, value: controlledValue, ...props }, ref) => {
        const [internalValue, setInternalValue] = useState(controlledValue || "");
        const timeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

        useEffect(() => {
            return () => {
                if (timeoutRef.current) {
                    clearTimeout(timeoutRef.current);
                }
            };
        }, []);

        const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
            const newValue = e.target.value;
            setInternalValue(newValue);

            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }

            timeoutRef.current = setTimeout(() => {
                onSearch(newValue);
            }, debounceMs);
        };

        const handleClear = () => {
            setInternalValue("");
            onSearch("");
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
            if (onClear) {
                onClear();
            }
        };

        return (
            <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <input
                    ref={ref}
                    type="text"
                    value={internalValue}
                    onChange={handleChange}
                    className={cn(
                        "w-full h-10 rounded-lg bg-input pl-10 pr-10 py-2",
                        "text-sm text-foreground placeholder:text-muted-foreground",
                        "focus:outline-none focus:ring-2 focus:ring-ring focus:bg-input-hover",
                        "hover:bg-input-hover transition-all duration-200 shadow-sm",
                        "disabled:cursor-not-allowed disabled:opacity-50",
                        className
                    )}
                    style={{ boxShadow: 'var(--shadow-sm)' }}
                    {...props}
                />
                {internalValue && (
                    <button
                        type="button"
                        onClick={handleClear}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all duration-200"
                        aria-label="Clear search"
                    >
                        <X className="h-4 w-4" />
                    </button>
                )}
            </div>
        );
    }
);

SearchInput.displayName = "SearchInput";
