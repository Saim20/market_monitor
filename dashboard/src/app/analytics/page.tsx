"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Loading } from "@/components/ui/loading";
import { EmptyState } from "@/components/ui/empty-state";
import { formatPrice, formatDate } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus, BarChart3 } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

type ItemOption = {
  id: string;
  label: string;
  subcategory_id: string;
  category_name: string;
};

type PriceEntry = {
  date: string;
  price: number;
};

type CategoryInflation = {
  name: string;
  oldPrice: number;
  newPrice: number;
  change: number;
  changePercent: number;
};

export default function AnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [selectedItem, setSelectedItem] = useState<string>("");
  const [priceHistory, setPriceHistory] = useState<PriceEntry[]>([]);
  const [priceLoading, setPriceLoading] = useState(false);
  const [categoryInflation, setCategoryInflation] = useState<CategoryInflation[]>([]);
  const [overallInflation, setOverallInflation] = useState<{
    oldAvg: number;
    newAvg: number;
    change: number;
    changePercent: number;
  } | null>(null);
  const [timeRange, setTimeRange] = useState<"7d" | "30d" | "90d" | "all">("30d");

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (selectedItem) {
      fetchPriceHistory(selectedItem);
    }
  }, [selectedItem, timeRange]);

  async function fetchInitialData() {
    setLoading(true);

    const { data: itemsData } = await supabase
      .from("items")
      .select(`
        id,
        variety,
        brands(name),
        subcategories(id, name, categories(name))
      `)
      .eq("is_active", true)
      .order("created_at");

    const formattedItems: ItemOption[] = (itemsData || []).map((item: any) => ({
      id: item.id,
      label: `${item.brands.name}${item.variety ? ` (${item.variety})` : ""} - ${item.subcategories.name}`,
      subcategory_id: item.subcategories.id,
      category_name: item.subcategories.categories.name,
    }));

    setItems(formattedItems);
    await calculateInflation();
    setLoading(false);
  }

  async function calculateInflation() {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const { data: recentPrices } = await supabase
      .from("daily_entries")
      .select(`
        normalized_price,
        items(subcategories(categories(id, name)))
      `)
      .gte("scraped_at", thirtyDaysAgo.toISOString())
      .not("normalized_price", "is", null);

    const { data: oldPrices } = await supabase
      .from("daily_entries")
      .select(`
        normalized_price,
        items(subcategories(categories(id, name)))
      `)
      .gte("scraped_at", sixtyDaysAgo.toISOString())
      .lt("scraped_at", thirtyDaysAgo.toISOString())
      .not("normalized_price", "is", null);

    const recentByCategory: Record<string, number[]> = {};
    const oldByCategory: Record<string, number[]> = {};

    (recentPrices || []).forEach((entry: any) => {
      const catName = entry.items?.subcategories?.categories?.name;
      if (catName && entry.normalized_price) {
        if (!recentByCategory[catName]) recentByCategory[catName] = [];
        recentByCategory[catName].push(entry.normalized_price);
      }
    });

    (oldPrices || []).forEach((entry: any) => {
      const catName = entry.items?.subcategories?.categories?.name;
      if (catName && entry.normalized_price) {
        if (!oldByCategory[catName]) oldByCategory[catName] = [];
        oldByCategory[catName].push(entry.normalized_price);
      }
    });

    const inflation: CategoryInflation[] = [];
    const allCategories = new Set([
      ...Object.keys(recentByCategory),
      ...Object.keys(oldByCategory),
    ]);

    let totalOld = 0;
    let totalNew = 0;
    let totalOldCount = 0;
    let totalNewCount = 0;

    allCategories.forEach((catName) => {
      const recentPricesArr = recentByCategory[catName] || [];
      const oldPricesArr = oldByCategory[catName] || [];

      if (recentPricesArr.length > 0 && oldPricesArr.length > 0) {
        const recentAvg =
          recentPricesArr.reduce((a, b) => a + b, 0) / recentPricesArr.length;
        const oldAvg =
          oldPricesArr.reduce((a, b) => a + b, 0) / oldPricesArr.length;
        const change = recentAvg - oldAvg;
        const changePercent = ((change / oldAvg) * 100);

        inflation.push({
          name: catName,
          oldPrice: oldAvg,
          newPrice: recentAvg,
          change,
          changePercent,
        });

        totalOld += oldAvg;
        totalNew += recentAvg;
        totalOldCount++;
        totalNewCount++;
      }
    });

    inflation.sort((a, b) => b.changePercent - a.changePercent);
    setCategoryInflation(inflation);

    if (totalOldCount > 0 && totalNewCount > 0) {
      const oldAvg = totalOld / totalOldCount;
      const newAvg = totalNew / totalNewCount;
      setOverallInflation({
        oldAvg,
        newAvg,
        change: newAvg - oldAvg,
        changePercent: ((newAvg - oldAvg) / oldAvg) * 100,
      });
    }
  }

  async function fetchPriceHistory(itemId: string) {
    setPriceLoading(true);

    let query = supabase
      .from("daily_entries")
      .select("normalized_price, scraped_at")
      .eq("item_id", itemId)
      .not("normalized_price", "is", null)
      .order("scraped_at", { ascending: true });

    if (timeRange !== "all") {
      const days = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 90;
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      query = query.gte("scraped_at", startDate.toISOString());
    }

    const { data } = await query;

    const history: PriceEntry[] = (data || []).map((entry) => ({
      date: formatDate(entry.scraped_at),
      price: entry.normalized_price || 0,
    }));

    setPriceHistory(history);
    setPriceLoading(false);
  }

  const itemOptions = items.map((item) => ({
    value: item.id,
    label: item.label,
  }));

  const timeRangeOptions = [
    { value: "7d", label: "7 days" },
    { value: "30d", label: "30 days" },
    { value: "90d", label: "90 days" },
    { value: "all", label: "All time" },
  ];

  if (loading) {
    return <Loading text="Loading analytics..." />;
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-foreground">Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Price trends and inflation analysis
        </p>
      </div>

      {/* Overall Inflation */}
      {overallInflation && (
        <Card>
          <CardHeader>
            <CardTitle>Overall Price Change</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <p className="text-sm text-muted-foreground mb-2">Previous (30d ago)</p>
                <p className="text-2xl font-semibold">{formatPrice(overallInflation.oldAvg)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-2">Current (Last 30d)</p>
                <p className="text-2xl font-semibold">{formatPrice(overallInflation.newAvg)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-2">Change</p>
                <div className="flex items-center gap-1">
                  {overallInflation.changePercent > 0 ? (
                    <TrendingUp className="h-4 w-4 text-red-400" />
                  ) : overallInflation.changePercent < 0 ? (
                    <TrendingDown className="h-4 w-4 text-green-400" />
                  ) : (
                    <Minus className="h-4 w-4 text-muted-foreground" />
                  )}
                  <p className={`text-lg font-semibold ${
                    overallInflation.changePercent > 0 ? "text-red-400" : 
                    overallInflation.changePercent < 0 ? "text-green-400" : ""
                  }`}>
                    {overallInflation.changePercent > 0 ? "+" : ""}
                    {overallInflation.changePercent.toFixed(1)}%
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Category Inflation */}
      <Card>
        <CardHeader>
          <CardTitle>Category Price Changes</CardTitle>
        </CardHeader>
        <CardContent>
          {categoryInflation.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="Not enough data"
              description="Need price data from at least 30 days to calculate inflation."
              className="py-12"
            />
          ) : (
            <div className="space-y-3">
              {categoryInflation.map((cat) => (
                <div
                  key={cat.name}
                  className="flex items-center justify-between p-4 rounded-lg bg-secondary/30 hover:bg-secondary/40 transition-all duration-200"
                >
                  <span className="font-medium text-sm">{cat.name}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground hidden sm:inline">
                      {formatPrice(cat.oldPrice)} → {formatPrice(cat.newPrice)}
                    </span>
                    <div className="flex items-center gap-1 min-w-15 justify-end">
                      {cat.changePercent > 0 ? (
                        <TrendingUp className="h-3.5 w-3.5 text-red-400" />
                      ) : cat.changePercent < 0 ? (
                        <TrendingDown className="h-3.5 w-3.5 text-green-400" />
                      ) : (
                        <Minus className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                      <span className={`text-sm font-medium ${
                        cat.changePercent > 0 ? "text-red-400" : 
                        cat.changePercent < 0 ? "text-green-400" : ""
                      }`}>
                        {cat.changePercent > 0 ? "+" : ""}
                        {cat.changePercent.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Item Price History */}
      <Card>
        <CardHeader>
          <CardTitle>Price History</CardTitle>
          <div className="flex flex-col sm:flex-row gap-2 mt-3">
            <Select value={selectedItem} onValueChange={setSelectedItem}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Select an item" />
              </SelectTrigger>
              <SelectContent>
                {itemOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={timeRange} onValueChange={(val) => setTimeRange(val as "7d" | "30d" | "90d" | "all")}>
              <SelectTrigger className="w-full sm:w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {timeRangeOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {!selectedItem ? (
            <EmptyState
              icon={BarChart3}
              title="Select an item"
              description="Choose an item to view its price history."
            />
          ) : priceLoading ? (
            <Loading text="Loading price data..." />
          ) : priceHistory.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No price data"
              description="No price data available for this item."
            />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={priceHistory} margin={{ left: 0, right: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-border-secondary)" opacity={0.3} />
                  <XAxis
                    dataKey="date"
                    stroke="var(--theme-fg-secondary)"
                    fontSize={10}
                    tickMargin={8}
                  />
                  <YAxis
                    stroke="var(--theme-fg-secondary)"
                    fontSize={10}
                    tickFormatter={(value) => `৳${value}`}
                    width={45}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--theme-surface-primary)",
                      border: "1px solid var(--theme-border-primary)",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "var(--theme-fg-primary)",
                    }}
                    labelStyle={{ color: "var(--theme-fg-secondary)" }}
                    formatter={(value: number) => [formatPrice(value), "Price"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="price"
                    stroke="var(--theme-primary-500)"
                    strokeWidth={2}
                    dot={{ fill: "var(--theme-primary-500)", strokeWidth: 0, r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
