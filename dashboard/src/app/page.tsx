import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import {
  Package,
  Tags,
  FolderTree,
  Globe,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Activity,
  ArrowUpRight,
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
      title: "Active Sources",
      value: stats.sources,
      icon: Globe,
      trend: "+12%", // Placeholder for trend data
      trendUp: true,
    },
    {
      title: "Tracked Brands",
      value: stats.brands,
      icon: Tags,
      trend: "+4%",
      trendUp: true,
    },
    {
      title: "Categories",
      value: stats.categories,
      icon: FolderTree,
      trend: "0%",
      trendUp: null,
    },
    {
      title: "Total Items",
      value: stats.totalItems,
      active: stats.activeItems,
      icon: Package,
      trend: "+24%",
      trendUp: true,
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
        <p className="text-muted-foreground mt-1">
          Overview of your market scraping performance and coverage.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {statCards.map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                {stat.title}
              </CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
              {stat.active !== undefined && (
                <p className="text-xs text-muted-foreground mt-1">
                  {stat.active} active listings
                </p>
              )}
              {stat.trend && (
                <p className="text-xs text-muted-foreground mt-1 flex items-center">
                   <span className={stat.trendUp ? "text-emerald-500" : "text-red-500"}>
                     {stat.trend}
                   </span>
                   <span className="ml-1">from last month</span>
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>
              Latest scraping jobs and system events.
            </CardDescription>
          </CardHeader>
          <CardContent>
             {stats.recentLogs.length === 0 ? (
               <EmptyState
                 icon={Activity}
                 title="No activity yet"
                 description="Run a scraper to see activity logs here."
               />
             ) : (
               <div className="space-y-4">
                 {stats.recentLogs.map((log) => (
                   <div
                     key={log.id}
                     className="flex items-center justify-between border-b border-border pb-4 last:border-0 last:pb-0"
                   >
                     <div className="flex items-center gap-4">
                        <div className={`
                          flex h-9 w-9 items-center justify-center rounded-full border
                          ${log.status === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' : ''}
                          ${log.status === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-500' : ''}
                          ${log.status !== 'success' && log.status !== 'error' ? 'bg-amber-500/10 border-amber-500/20 text-amber-500' : ''}
                        `}>
                          {log.status === "success" ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : log.status === "error" ? (
                            <XCircle className="h-4 w-4" />
                          ) : (
                            <AlertCircle className="h-4 w-4" />
                          )}
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm font-medium leading-none">
                            {log.message || "System Log"}
                          </p>
                          <p className="text-xs text-muted-foreground line-clamp-1 max-w-[300px]">
                            {log.url || "No URL specified"}
                          </p>
                        </div>
                     </div>
                     <div className="flex items-center gap-4">
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatDateTime(log.created_at)}
                        </span>
                     </div>
                   </div>
                 ))}
               </div>
             )}
          </CardContent>
        </Card>
        <Card className="col-span-3">
          <CardHeader>
             <CardTitle>Quick Actions</CardTitle>
             <CardDescription>
                Common tasks and operations.
             </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
             <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 hover:bg-muted/50 transition-colors cursor-pointer group">
                <div className="flex items-center gap-3">
                   <div className="h-8 w-8 rounded-md bg-blue-500/10 text-blue-500 flex items-center justify-center">
                      <Globe className="h-4 w-4" />
                   </div>
                   <div className="text-sm font-medium">Add New Source</div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
             </div>
             <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 hover:bg-muted/50 transition-colors cursor-pointer group">
                <div className="flex items-center gap-3">
                   <div className="h-8 w-8 rounded-md bg-purple-500/10 text-purple-500 flex items-center justify-center">
                      <Package className="h-4 w-4" />
                   </div>
                   <div className="text-sm font-medium">Manage Items</div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
             </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}