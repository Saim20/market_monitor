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
import type { LucideIcon } from "lucide-react";

export interface NavigationItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

export const navigation: NavigationItem[] = [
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
