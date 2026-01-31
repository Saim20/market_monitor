import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatPrice } from "@/lib/utils";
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
  Box,
  Link2,
  Link2Off,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";

async function getStats() {
  const [
    sources,
    brands,
    categories,
    subcategories,
    masterProducts,
    scrapedItems,
    recentLogs,
  ] = await Promise.all([
    supabase.from("sources").select("id", { count: "exact" }),
    supabase.from("brands").select("id", { count: "exact" }),
    supabase.from("categories").select("id", { count: "exact" }),
    supabase.from("subcategories").select("id", { count: "exact" }),
    supabase.from("master_products").select("id", { count: "exact" }),
    supabase.from("scraped_items").select("id, is_active, master_product_id, latest_price, latest_mrp", { count: "exact" }),
    supabase
      .from("scrape_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const activeItems = scrapedItems.data?.filter((i) => i.is_active).length || 0;
  const linkedItems = scrapedItems.data?.filter((i) => i.master_product_id !== null).length || 0;
  const unlinkedItems = scrapedItems.data?.filter((i) => i.master_product_id === null).length || 0;
  const onSaleItems = scrapedItems.data?.filter((i) => i.latest_price && i.latest_mrp && i.latest_price < i.latest_mrp).length || 0;

  return {
    sources: sources.count || 0,
    brands: brands.count || 0,
    categories: categories.count || 0,
    subcategories: subcategories.count || 0,
    masterProducts: masterProducts.count || 0,
    totalScrapedItems: scrapedItems.count || 0,
    activeItems,
    linkedItems,
    unlinkedItems,
    onSaleItems,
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
      href: "/sources",
    },
    {
      title: "Master Products",
      value: stats.masterProducts,
      icon: Box,
      href: "/products",
    },
    {
      title: "Scraped Items",
      value: stats.totalScrapedItems,
      subtitle: `${stats.activeItems} active`,
      icon: Package,
      href: "/items",
    },
    {
      title: "Tracked Brands",
      value: stats.brands,
      icon: Tags,
      href: "/brands",
    },
  ];

  const curationStats = [
    {
      title: "Linked Items",
      value: stats.linkedItems,
      icon: Link2,
      color: "text-green-500",
      description: "Items linked to master products",
    },
    {
      title: "Needs Curation",
      value: stats.unlinkedItems,
      icon: Link2Off,
      color: "text-amber-500",
      description: "Items awaiting manual linking",
    },
    {
      title: "On Sale",
      value: stats.onSaleItems,
      icon: Tags,
      color: "text-blue-500",
      description: "Items currently discounted",
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
        <p className="text-muted-foreground mt-1">
          Overview of your market scraping performance and data coverage.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {statCards.map((stat) => (
          <Link key={stat.title} href={stat.href}>
            <Card className="hover:bg-muted/50 transition-colors cursor-pointer">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {stat.title}
                </CardTitle>
                <stat.icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
                {stat.subtitle && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {stat.subtitle}
                  </p>
                )}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* Curation Status */}
      <Card>
        <CardHeader>
          <CardTitle>Curation Status</CardTitle>
          <CardDescription>
            Link scraped items to master products for accurate cross-source comparison
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {curationStats.map((stat) => (
              <div
                key={stat.title}
                className="flex items-center gap-4 p-4 rounded-lg bg-muted/30"
              >
                <div className={`h-10 w-10 rounded-full flex items-center justify-center bg-background ${stat.color}`}>
                  <stat.icon className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-2xl font-bold">{stat.value}</div>
                  <p className="text-xs text-muted-foreground">{stat.description}</p>
                </div>
              </div>
            ))}
          </div>
          {stats.unlinkedItems > 0 && (
            <div className="mt-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <p className="text-sm text-amber-500">
                <strong>{stats.unlinkedItems}</strong> scraped items need to be linked to master products.{" "}
                <Link href="/items?filter=unlinked" className="underline">
                  Start curation →
                </Link>
              </p>
            </div>
          )}
        </CardContent>
      </Card>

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
                        <p className="text-xs text-muted-foreground line-clamp-1 max-w-75">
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
            <Link href="/sources">
              <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 hover:bg-muted/50 transition-colors cursor-pointer group">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-md bg-blue-500/10 text-blue-500 flex items-center justify-center">
                    <Globe className="h-4 w-4" />
                  </div>
                  <div className="text-sm font-medium">Add New Source</div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
              </div>
            </Link>
            <Link href="/products">
              <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 hover:bg-muted/50 transition-colors cursor-pointer group">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-md bg-green-500/10 text-green-500 flex items-center justify-center">
                    <Box className="h-4 w-4" />
                  </div>
                  <div className="text-sm font-medium">Create Master Product</div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
              </div>
            </Link>
            <Link href="/items">
              <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 hover:bg-muted/50 transition-colors cursor-pointer group">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-md bg-purple-500/10 text-purple-500 flex items-center justify-center">
                    <Package className="h-4 w-4" />
                  </div>
                  <div className="text-sm font-medium">Manage Scraped Items</div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
              </div>
            </Link>
            <Link href="/analytics">
              <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 hover:bg-muted/50 transition-colors cursor-pointer group">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-md bg-orange-500/10 text-orange-500 flex items-center justify-center">
                    <Activity className="h-4 w-4" />
                  </div>
                  <div className="text-sm font-medium">View Analytics</div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
              </div>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
