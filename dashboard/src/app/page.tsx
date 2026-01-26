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
  Activity,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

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
      color: "text-blue-400",
    },
    {
      title: "Brands",
      value: stats.brands,
      icon: Tags,
      color: "text-purple-400",
    },
    {
      title: "Categories",
      value: stats.categories,
      icon: FolderTree,
      color: "text-emerald-400",
    },
    {
      title: "Active Items",
      value: `${stats.activeItems}/${stats.totalItems}`,
      icon: Package,
      color: "text-amber-400",
    },
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Overview of your market monitoring system
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {statCards.map((stat) => (
          <Card key={stat.title}>
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className={`p-3 rounded-lg bg-secondary/50 ${stat.color}`}>
                  <stat.icon className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-muted-foreground mb-1">{stat.title}</p>
                  <p className="text-2xl font-semibold text-foreground">{stat.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Recent Scrape Logs */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {stats.recentLogs.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No activity yet"
              description="Run a scraper to see activity logs here."
              className="py-12"
            />
          ) : (
            <div className="divide-y divide-muted/30">
              {stats.recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center gap-4 px-6 py-4 hover:bg-muted/30 transition-all duration-200"
                >
                  {log.status === "success" ? (
                    <CheckCircle className="h-4 w-4 text-green-400 shrink-0" />
                  ) : log.status === "error" ? (
                    <XCircle className="h-4 w-4 text-red-400 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">
                      {log.message || log.url || "No message"}
                    </p>
                    <p className="text-xs text-muted-foreground">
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
