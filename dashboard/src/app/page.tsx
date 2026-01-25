import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import {
  Package,
  Tags,
  FolderTree,
  Globe,
  CheckCircle,
  XCircle,
  AlertCircle,
} from "lucide-react";

async function getStats() {
  const [sources, brands, categories, subcategories, items, recentLogs] =
    await Promise.all([
      supabase.from("sources").select("id", { count: "exact" }),
      supabase.from("brands").select("id", { count: "exact" }),
      supabase.from("categories").select("id", { count: "exact" }),
      supabase.from("subcategories").select("id", { count: "exact" }),
      supabase.from("items").select("id, is_active", { count: "exact" }),
      supabase
        .from("scrape_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

  const activeItems = items.data?.filter((i) => i.is_active).length || 0;
  const totalItems = items.count || 0;

  return {
    sources: sources.count || 0,
    brands: brands.count || 0,
    categories: categories.count || 0,
    subcategories: subcategories.count || 0,
    totalItems,
    activeItems,
    recentLogs: recentLogs.data || [],
  };
}

export default async function DashboardPage() {
  const stats = await getStats();

  const statCards = [
    {
      title: "Sources",
      value: stats.sources,
      icon: Globe,
      color: "text-blue-500",
    },
    {
      title: "Brands",
      value: stats.brands,
      icon: Tags,
      color: "text-purple-500",
    },
    {
      title: "Categories",
      value: stats.categories,
      icon: FolderTree,
      color: "text-green-500",
    },
    {
      title: "Active Items",
      value: `${stats.activeItems}/${stats.totalItems}`,
      icon: Package,
      color: "text-orange-500",
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
          Dashboard
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Overview of your market monitoring system
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((stat) => (
          <Card key={stat.title}>
            <CardContent className="flex items-center gap-3 sm:gap-4 p-4 sm:p-6">
              <div
                className={`p-2 sm:p-3 rounded-lg bg-[var(--muted)] ${stat.color}`}
              >
                <stat.icon className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>
              <div>
                <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">
                  {stat.title}
                </p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
                  {stat.value}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Recent Scrape Logs */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">Recent Scrape Activity</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {stats.recentLogs.length === 0 ? (
            <p className="p-4 sm:p-6 text-sm text-[var(--muted-foreground)]">
              No scrape logs yet. Run a scraper to see activity here.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {stats.recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center gap-3 sm:gap-4 px-4 sm:px-6 py-3"
                >
                  {log.status === "success" ? (
                    <CheckCircle className="h-4 w-4 sm:h-5 sm:w-5 text-green-500 flex-shrink-0" />
                  ) : log.status === "error" ? (
                    <XCircle className="h-4 w-4 sm:h-5 sm:w-5 text-red-500 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-500 flex-shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-[var(--foreground)] truncate">
                      {log.message || log.url || "No message"}
                    </p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {formatDateTime(log.created_at)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      log.status === "success"
                        ? "success"
                        : log.status === "error"
                        ? "destructive"
                        : "warning"
                    }
                    className="text-xs hidden sm:inline-flex"
                  >
                    {log.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
