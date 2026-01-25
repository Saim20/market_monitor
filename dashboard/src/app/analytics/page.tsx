"use client";

import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { formatPrice, formatDate } from "@/lib/utils";
import { Loader2, TrendingUp, TrendingDown, Minus } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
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

    // Fetch items with their relations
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

    // Calculate category-level and overall inflation
    await calculateInflation();

    setLoading(false);
  }

  async function calculateInflation() {
    // Get all price entries from the last 30 days and the 30 days before that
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

    // Group by category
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

    // Calculate inflation per category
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

    // Overall inflation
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
    { value: "7d", label: "Last 7 days" },
    { value: "30d", label: "Last 30 days" },
    { value: "90d", label: "Last 90 days" },
    { value: "all", label: "All time" },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
          Analytics
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Price trends and inflation analysis
        </p>
      </div>

      {/* Overall Inflation */}
      {overallInflation && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Overall Price Change (30-day comparison)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-4">
              <div className="flex-1">
                <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">
                  Previous Period
                </p>
                <p className="text-lg sm:text-xl font-bold">
                  {formatPrice(overallInflation.oldAvg)}
                </p>
              </div>
              <div className="flex-1">
                <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">
                  Current Period
                </p>
                <p className="text-lg sm:text-xl font-bold">
                  {formatPrice(overallInflation.newAvg)}
                </p>
              </div>
              <div className="flex-1 col-span-2 sm:col-span-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--border)]">
                <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">Change</p>
                <div className="flex items-center gap-2">
                  {overallInflation.changePercent > 0 ? (
                    <TrendingUp className="h-5 w-5 text-red-500" />
                  ) : overallInflation.changePercent < 0 ? (
                    <TrendingDown className="h-5 w-5 text-green-500" />
                  ) : (
                    <Minus className="h-5 w-5 text-gray-500" />
                  )}
                  <p
                    className={`text-lg sm:text-xl font-bold ${
                      overallInflation.changePercent > 0
                        ? "text-red-500"
                        : overallInflation.changePercent < 0
                        ? "text-green-500"
                        : ""
                    }`}
                  >
                    {overallInflation.changePercent > 0 ? "+" : ""}
                    {overallInflation.changePercent.toFixed(2)}%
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
          <CardTitle className="text-base sm:text-lg">Category Price Changes (30-day comparison)</CardTitle>
        </CardHeader>
        <CardContent>
          {categoryInflation.length === 0 ? (
            <p className="text-[var(--muted-foreground)] text-sm">
              Not enough data to calculate inflation. Need price data from at least 30 days.
            </p>
          ) : (
            <div className="space-y-2 sm:space-y-3">
              {categoryInflation.map((cat) => (
                <div
                  key={cat.name}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-[var(--muted)] gap-2"
                >
                  <span className="font-medium text-sm sm:text-base">{cat.name}</span>
                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <span className="text-xs sm:text-sm text-[var(--muted-foreground)]">
                      {formatPrice(cat.oldPrice)} → {formatPrice(cat.newPrice)}
                    </span>
                    <div className="flex items-center gap-1 min-w-[70px] sm:min-w-[80px] justify-end">
                      {cat.changePercent > 0 ? (
                        <TrendingUp className="h-4 w-4 text-red-500" />
                      ) : cat.changePercent < 0 ? (
                        <TrendingDown className="h-4 w-4 text-green-500" />
                      ) : (
                        <Minus className="h-4 w-4 text-gray-500" />
                      )}
                      <span
                        className={`font-medium text-sm ${
                          cat.changePercent > 0
                            ? "text-red-500"
                            : cat.changePercent < 0
                            ? "text-green-500"
                            : ""
                        }`}
                      >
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
          <div className="flex flex-col gap-4">
            <CardTitle className="text-base sm:text-lg">Price History</CardTitle>
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <Select
                options={itemOptions}
                value={selectedItem}
                onChange={(e) => setSelectedItem(e.target.value)}
                placeholder="Select an item"
                className="w-full sm:w-64"
              />
              <Select
                options={timeRangeOptions}
                value={timeRange}
                onChange={(e) =>
                  setTimeRange(e.target.value as "7d" | "30d" | "90d" | "all")
                }
                className="w-full sm:w-40"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {!selectedItem ? (
            <p className="text-[var(--muted-foreground)] text-center py-8 sm:py-12 text-sm">
              Select an item to view its price history
            </p>
          ) : priceLoading ? (
            <div className="flex items-center justify-center py-8 sm:py-12">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
            </div>
          ) : priceHistory.length === 0 ? (
            <p className="text-[var(--muted-foreground)] text-center py-8 sm:py-12 text-sm">
              No price data available for this item
            </p>
          ) : (
            <div className="h-64 sm:h-80 -mx-2 sm:mx-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={priceHistory} margin={{ left: -10, right: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="date"
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickMargin={8}
                  />
                  <YAxis
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickFormatter={(value) => `৳${value}`}
                    width={50}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                    formatter={(value: number) => [formatPrice(value), "Price"]}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Line
                    type="monotone"
                    dataKey="price"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    dot={{ fill: "var(--primary)", strokeWidth: 2, r: 3 }}
                    name="Normalized Price"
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
