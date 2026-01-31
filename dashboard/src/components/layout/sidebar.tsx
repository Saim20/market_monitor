"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Tags,
  FolderTree,
  Layers,
  Package,
  Globe,
  FileText,
  BarChart3,
  Box,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  { name: "Sources", href: "/sources", icon: Globe },
  { name: "Brands", href: "/brands", icon: Tags },
  { name: "Categories", href: "/categories", icon: FolderTree },
  { name: "Subcategories", href: "/subcategories", icon: Layers },
  { name: "Master Products", href: "/products", icon: Box },
  { name: "Scraped Items", href: "/items", icon: Package },
  { name: "Scrape Logs", href: "/logs", icon: FileText },
  { name: "Analytics", href: "/analytics", icon: BarChart3 },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 bg-surface-primary backdrop-blur-xl flex flex-col h-full">
      <div className="px-6 py-6">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md  text-primary-foreground">
            <BarChart3 className="h-5 w-5" />
          </div>
          <span className="font-semibold text-lg trackiang-tight">
            Market Monitor
          </span>
        </div>
      </div>

      <div className="flex-1 px-3 py-4 overflow-y-auto">
        <nav className="space-y-1">
          {navigation.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.name}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md transition-all duration-150",
                  isActive
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                )}
              >
                <item.icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground")} />
                {item.name}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-4">
        <div className="flex items-center gap-3 px-2 py-2 rounded-md bg-muted/50">
          <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <div className="flex flex-col">
            <span className="text-xs font-medium text-foreground">System Status</span>
            <span className="text-[10px] text-muted-foreground">All systems operational</span>
          </div>
        </div>
      </div>
    </aside>
  );
}