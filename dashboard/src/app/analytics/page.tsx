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
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/ui/search-input";
import { Label } from "@/components/ui/label";
import { formatPrice, formatDate } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus, BarChart3, ShoppingCart, Package } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend,
} from "recharts";

type MasterProductOption = {
  id: string;
  label: string;
  subcategory_name: string;
  category_name: string;
  brand_name: string;
  base_unit: string;
  variety: string | null;
  processing: string | null;
  base_quantity: number | null;
};

type ScrapedItemOption = {
  id: string;
  label: string;
  master_product_id: string | null;
  source_name: string;
};

type PriceEntry = {
  date: string;
  price: number;
  mrp: number;
  source?: string;
};

type CategoryInflation = {
  name: string;
  oldPrice: number;
  newPrice: number;
  change: number;
  changePercent: number;
};

type CrossSourcePrice = {
  source_name: string;
  price: number;
  mrp: number;
  normalized_price: number; // Price per base unit for fair comparison
  is_on_sale: boolean;
  scraped_at: string;
  scraped_item_id: string;
};

type PriceMover = {
  master_product_id: string;
  product_name: string;
  brand_name: string;
  category_name: string;
  old_price: number;
  new_price: number;
  change_percent: number;
  source_count: number;
};

type SourceComparison = {
  source_name: string;
  avg_price: number;
  product_count: number;
  avg_discount: number;
};

export default function AnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [masterProducts, setMasterProducts] = useState<MasterProductOption[]>([]);
  const [scrapedItems, setScrapedItems] = useState<ScrapedItemOption[]>([]);
  const [selectedItem, setSelectedItem] = useState<string>("");
  const [selectedMasterProduct, setSelectedMasterProduct] = useState<string>("");
  const [masterProductSearch, setMasterProductSearch] = useState<string>("");
  const [priceHistory, setPriceHistory] = useState<PriceEntry[]>([]);
  const [crossSourceHistory, setCrossSourceHistory] = useState<PriceEntry[]>([]);
  const [crossSourcePrices, setCrossSourcePrices] = useState<CrossSourcePrice[]>([]);
  const [priceLoading, setPriceLoading] = useState(false);
  const [categoryInflation, setCategoryInflation] = useState<CategoryInflation[]>([]);
  const [overallInflation, setOverallInflation] = useState<{
    oldAvg: number;
    newAvg: number;
    change: number;
    changePercent: number;
  } | null>(null);
  const [timeRange, setTimeRange] = useState<"7d" | "30d" | "90d" | "all">("30d");
  const [priceMovers, setPriceMovers] = useState<PriceMover[]>([]);
  const [sourceComparison, setSourceComparison] = useState<SourceComparison[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [selectedBrand, setSelectedBrand] = useState<string>("all");

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (selectedItem) {
      fetchPriceHistory(selectedItem);
    }
  }, [selectedItem, timeRange]);

  useEffect(() => {
    if (selectedMasterProduct) {
      fetchCrossSourceData(selectedMasterProduct);
    }
  }, [selectedMasterProduct, timeRange]);

  useEffect(() => {
    fetchPriceMovers();
    fetchSourceComparison();
  }, [timeRange, selectedCategory, selectedBrand]);

  async function fetchInitialData() {
    setLoading(true);

    // Fetch categories for filter
    const { data: categoriesData } = await supabase
      .from("categories")
      .select("id, name")
      .order("name");
    setCategories(categoriesData || []);

    // Fetch brands for filter
    const { data: brandsData } = await supabase
      .from("brands")
      .select("id, name")
      .order("name");
    setBrands(brandsData || []);

    // Fetch master products for dropdown
    const { data: masterProductsData } = await supabase
      .from("master_products")
      .select(`
        id,
        name,
        base_unit,
        base_quantity,
        variety,
        processing,
        brands(id, name),
        subcategories(name, categories(id, name))
      `)
      .order("name");

    // Fetch scraped items for dropdown
    const { data: scrapedItemsData } = await supabase
      .from("scraped_items")
      .select(`
        id,
        raw_name,
        master_product_id,
        sources(name)
      `)
      .eq("is_active", true)
      .order("raw_name");

    const formattedMasterProducts: MasterProductOption[] = (masterProductsData || []).map((mp: any) => ({
      id: mp.id,
      label: `${mp.brands.name} - ${mp.name}`,
      subcategory_name: mp.subcategories.name,
      category_name: mp.subcategories.categories.name,
      brand_name: mp.brands.name,
      base_unit: mp.base_unit || 'unit',
      variety: mp.variety,
      processing: mp.processing,
      base_quantity: mp.base_quantity,
    }));

    const formattedScrapedItems: ScrapedItemOption[] = (scrapedItemsData || []).map((item: any) => ({
      id: item.id,
      label: `${item.raw_name || "Unnamed"} (${item.sources.name})`,
      master_product_id: item.master_product_id,
      source_name: item.sources.name,
    }));

    setMasterProducts(formattedMasterProducts);
    setScrapedItems(formattedScrapedItems);
    await calculateInflation();
    setLoading(false);
  }

  async function calculateInflation() {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    // Get recent prices with category info via scraped_items and master_products
    const { data: recentPrices } = await supabase
      .from("price_history")
      .select(`
        mrp,
        scraped_items(
          master_products(
            subcategories(categories(id, name))
          )
        )
      `)
      .gte("scraped_at", thirtyDaysAgo.toISOString())
      .not("mrp", "is", null);

    const { data: oldPrices } = await supabase
      .from("price_history")
      .select(`
        mrp,
        scraped_items(
          master_products(
            subcategories(categories(id, name))
          )
        )
      `)
      .gte("scraped_at", sixtyDaysAgo.toISOString())
      .lt("scraped_at", thirtyDaysAgo.toISOString())
      .not("mrp", "is", null);

    const recentByCategory: Record<string, number[]> = {};
    const oldByCategory: Record<string, number[]> = {};

    (recentPrices || []).forEach((entry: any) => {
      const catName = entry.scraped_items?.master_products?.subcategories?.categories?.name;
      if (catName && entry.mrp) {
        if (!recentByCategory[catName]) recentByCategory[catName] = [];
        recentByCategory[catName].push(entry.mrp);
      }
    });

    (oldPrices || []).forEach((entry: any) => {
      const catName = entry.scraped_items?.master_products?.subcategories?.categories?.name;
      if (catName && entry.mrp) {
        if (!oldByCategory[catName]) oldByCategory[catName] = [];
        oldByCategory[catName].push(entry.mrp);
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
      .from("price_history")
      .select("price, mrp, scraped_at")
      .eq("scraped_item_id", itemId)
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
      price: entry.price || 0,
      mrp: entry.mrp || 0,
    }));

    setPriceHistory(history);
    setPriceLoading(false);
  }

  async function fetchCrossSourceData(masterProductId: string) {
    setPriceLoading(true);

    // Get current prices for all sources WITH conversion_factor for proper normalization
    const { data: currentPrices } = await supabase
      .from("scraped_items")
      .select(`
        id,
        latest_price,
        latest_mrp,
        latest_scraped_at,
        conversion_factor,
        sources(name)
      `)
      .eq("master_product_id", masterProductId)
      .eq("is_active", true)
      .not("latest_price", "is", null)
      .not("conversion_factor", "is", null);

    const formatted: CrossSourcePrice[] = (currentPrices || []).map((item: any) => {
      // Calculate normalized price (price per base unit) for fair comparison
      // E.g., if item is ৳50 for 500gm (conversion_factor=0.5), normalized = ৳50/0.5 = ৳100/kg
      const normalized_price = item.conversion_factor > 0 
        ? item.latest_price / item.conversion_factor 
        : item.latest_price;
      
      return {
        source_name: item.sources.name,
        price: item.latest_price,
        mrp: item.latest_mrp,
        normalized_price: normalized_price,
        is_on_sale: item.latest_price < item.latest_mrp,
        scraped_at: item.latest_scraped_at,
        scraped_item_id: item.id,
      };
    });
    setCrossSourcePrices(formatted);

    // Get historical price data for all linked scraped items
    const { data: scrapedItems } = await supabase
      .from("scraped_items")
      .select("id, sources(name)")
      .eq("master_product_id", masterProductId)
      .eq("is_active", true);

    if (!scrapedItems || scrapedItems.length === 0) {
      setCrossSourceHistory([]);
      setPriceLoading(false);
      return;
    }

    const itemIds = scrapedItems.map((item: any) => item.id);
    let historyQuery = supabase
      .from("price_history")
      .select("price, mrp, normalized_price, scraped_at, scraped_item_id")
      .in("scraped_item_id", itemIds)
      .order("scraped_at", { ascending: true });

    if (timeRange !== "all") {
      const days = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 90;
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      historyQuery = historyQuery.gte("scraped_at", startDate.toISOString());
    }

    const { data: historyData } = await historyQuery;

    const itemIdToSource = new Map(
      scrapedItems.map((item: any) => [item.id, item.sources.name])
    );

    // Use normalized_price from database for fair comparison across different package sizes
    const history: PriceEntry[] = (historyData || []).map((entry: any) => ({
      date: formatDate(entry.scraped_at),
      price: entry.normalized_price || entry.price,  // Use normalized price if available
      mrp: entry.mrp || 0,
      source: itemIdToSource.get(entry.scraped_item_id) || "Unknown",
    }));

    setCrossSourceHistory(history);
    setPriceLoading(false);
  }

  async function fetchPriceMovers() {
    const now = new Date();
    const days = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : timeRange === "90d" ? 90 : 365;
    const startDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const midDate = new Date(now.getTime() - (days / 2) * 24 * 60 * 60 * 1000);

    // Get master products with linked scraped items
    let mpQuery = supabase
      .from("master_products")
      .select(`
        id,
        name,
        brands(name),
        subcategories(name, categories(name))
      `);

    if (selectedCategory !== "all") {
      mpQuery = mpQuery.eq("subcategories.categories.id", selectedCategory);
    }
    if (selectedBrand !== "all") {
      mpQuery = mpQuery.eq("brands.id", selectedBrand);
    }

    const { data: masterProductsData } = await mpQuery;

    if (!masterProductsData || masterProductsData.length === 0) {
      setPriceMovers([]);
      return;
    }

    const movers: PriceMover[] = [];

    for (const mp of masterProductsData) {
      // Get scraped items for this master product
      const { data: scrapedItems } = await supabase
        .from("scraped_items")
        .select("id")
        .eq("master_product_id", mp.id)
        .eq("is_active", true);

      if (!scrapedItems || scrapedItems.length === 0) continue;

      const itemIds = scrapedItems.map((item: any) => item.id);

      // Get old prices (first half of period)
      const { data: oldPrices } = await supabase
        .from("price_history")
        .select("mrp")
        .in("scraped_item_id", itemIds)
        .gte("scraped_at", startDate.toISOString())
        .lt("scraped_at", midDate.toISOString())
        .not("mrp", "is", null);

      // Get new prices (second half of period)
      const { data: newPrices } = await supabase
        .from("price_history")
        .select("mrp")
        .in("scraped_item_id", itemIds)
        .gte("scraped_at", midDate.toISOString())
        .not("mrp", "is", null);

      if (oldPrices && oldPrices.length > 0 && newPrices && newPrices.length > 0) {
        const oldAvg = oldPrices.reduce((sum, p) => sum + p.mrp, 0) / oldPrices.length;
        const newAvg = newPrices.reduce((sum, p) => sum + p.mrp, 0) / newPrices.length;
        const changePercent = ((newAvg - oldAvg) / oldAvg) * 100;

        movers.push({
          master_product_id: mp.id,
          product_name: mp.name,
          brand_name: mp.brands.name,
          category_name: mp.subcategories.categories.name,
          old_price: oldAvg,
          new_price: newAvg,
          change_percent: changePercent,
          source_count: itemIds.length,
        });
      }
    }

    // Sort by absolute change percent
    movers.sort((a, b) => Math.abs(b.change_percent) - Math.abs(a.change_percent));
    setPriceMovers(movers.slice(0, 10)); // Top 10
  }

  async function fetchSourceComparison() {
    // Get all sources
    const { data: sources } = await supabase
      .from("sources")
      .select("id, name")
      .order("name");

    if (!sources) {
      setSourceComparison([]);
      return;
    }

    const comparisons: SourceComparison[] = [];

    for (const source of sources) {
      let query = supabase
        .from("scraped_items")
        .select(`
          latest_price,
          latest_mrp,
          conversion_factor,
          master_products(
            subcategories(categories(id))
          )
        `)
        .eq("source_id", source.id)
        .eq("is_active", true)
        .not("latest_price", "is", null)
        .not("master_product_id", "is", null)
        .not("conversion_factor", "is", null);

      if (selectedCategory !== "all") {
        // Note: This is a simplified filter, may need adjustment
        // Supabase doesn't support nested where clauses easily
      }

      const { data: items } = await query;

      if (items && items.length > 0) {
        // Calculate normalized prices for fair comparison across different package sizes
        const normalizedPrices = items
          .filter(item => item.latest_price !== null && item.conversion_factor !== null)
          .map(item => {
            const normalized = item.conversion_factor! > 0 
              ? item.latest_price! / item.conversion_factor! 
              : item.latest_price!;
            return { ...item, normalized_price: normalized };
          });
        
        const avgPrice = normalizedPrices.reduce((sum, item) => sum + (item.normalized_price ?? 0), 0) / normalizedPrices.length;
        const discountedItems = items.filter(item => 
          item.latest_price !== null && 
          item.latest_mrp !== null && 
          item.latest_price < item.latest_mrp
        );
        const avgDiscount = discountedItems.length > 0
          ? (discountedItems.reduce((sum, item) => {
              const mrp = item.latest_mrp ?? 0;
              const price = item.latest_price ?? 0;
              return sum + ((mrp - price) / mrp * 100);
            }, 0) / discountedItems.length)
          : 0;

        comparisons.push({
          source_name: source.name,
          avg_price: avgPrice,
          product_count: items.length,
          avg_discount: avgDiscount,
        });
      }
    }

    setSourceComparison(comparisons);
  }

  const itemOptions = scrapedItems.map((item) => ({
    value: item.id,
    label: item.label,
  }));

  const filteredMasterProducts = masterProductSearch
    ? masterProducts.filter((mp) =>
        mp.label.toLowerCase().includes(masterProductSearch.toLowerCase()) ||
        mp.brand_name.toLowerCase().includes(masterProductSearch.toLowerCase()) ||
        mp.variety?.toLowerCase().includes(masterProductSearch.toLowerCase()) ||
        mp.category_name.toLowerCase().includes(masterProductSearch.toLowerCase())
      )
    : masterProducts;

  const masterProductOptions = filteredMasterProducts.map((mp) => ({
    value: mp.id,
    label: mp.label,
  }));

  const timeRangeOptions = [
    { value: "7d", label: "7 days" },
    { value: "30d", label: "30 days" },
    { value: "90d", label: "90 days" },
    { value: "all", label: "All time" },
  ];

  const categoryOptions = [
    { value: "all", label: "All Categories" },
    ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
  ];

  const brandOptions = [
    { value: "all", label: "All Brands" },
    ...brands.map((brand) => ({ value: brand.id, label: brand.name })),
  ];

  if (loading) {
    return <Loading text="Loading analytics..." />;
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-foreground">Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Price trends, inflation analysis, and cross-source comparisons
        </p>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Time Range</label>
              <Select value={timeRange} onValueChange={(val) => setTimeRange(val as "7d" | "30d" | "90d" | "all")}>
                <SelectTrigger>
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
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Category</label>
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Brand</label>
              <Select value={selectedBrand} onValueChange={setSelectedBrand}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {brandOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Master Product Cross-Source Comparison */}
      <Card>
        <CardHeader>
          <CardTitle>Master Product Cross-Source Comparison</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 mb-4">
            <div>
              <Label htmlFor="master_product_search">Search Master Products</Label>
              <SearchInput
                value={masterProductSearch}
                onSearch={setMasterProductSearch}
                placeholder="Search by name, brand, variety, or category..."
              />
            </div>
            <div>
              <Label htmlFor="master_product_select">Select Master Product</Label>
              <Select value={selectedMasterProduct} onValueChange={setSelectedMasterProduct}>
                <SelectTrigger id="master_product_select">
                  <SelectValue placeholder="Select a master product" />
                </SelectTrigger>
                <SelectContent>
                  {filteredMasterProducts.map((mp) => (
                    <SelectItem key={mp.id} value={mp.id}>
                      <div>
                        <div>{mp.label}</div>
                        <div className="text-xs text-muted-foreground">
                          {mp.category_name}
                          {mp.variety && ` • ${mp.variety}`}
                          {mp.processing && ` • ${mp.processing}`}
                          {mp.base_quantity && ` • ${mp.base_quantity} ${mp.base_unit}`}
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!selectedMasterProduct ? (
            <EmptyState
              icon={Package}
              title="Select a master product"
              description="Choose a master product to compare prices across different sources."
            />
          ) : priceLoading ? (
            <Loading text="Loading comparison data..." />
          ) : (
            <div className="space-y-6">
              {/* Current Prices Table */}
              {crossSourcePrices.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-3">Current Prices by Source</h3>
                  <div className="rounded-lg border overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-secondary/50">
                        <tr>
                          <th className="text-left p-3 font-medium">Source</th>
                          <th className="text-right p-3 font-medium">Shelf Price</th>
                          <th className="text-right p-3 font-medium">
                            Price per {masterProducts.find(mp => mp.id === selectedMasterProduct)?.base_unit || 'unit'}*
                          </th>
                          <th className="text-right p-3 font-medium">MRP</th>
                          <th className="text-center p-3 font-medium">Status</th>
                          <th className="text-right p-3 font-medium">Last Updated</th>
                        </tr>
                      </thead>
                      <tbody>
                        {crossSourcePrices.map((item, idx) => (
                          <tr key={idx} className="border-t hover:bg-secondary/20">
                            <td className="p-3 font-medium">{item.source_name}</td>
                            <td className="p-3 text-right">{formatPrice(item.price)}</td>
                            <td className="p-3 text-right font-semibold text-primary">{formatPrice(item.normalized_price)}</td>
                            <td className="p-3 text-right text-muted-foreground">{formatPrice(item.mrp)}</td>
                            <td className="p-3 text-center">
                              {item.is_on_sale ? (
                                <Badge className="bg-green-500/20 text-green-600 hover:bg-green-500/30">
                                  On Sale
                                </Badge>
                              ) : (
                                <Badge variant="secondary">Regular</Badge>
                              )}
                            </td>
                            <td className="p-3 text-right text-xs text-muted-foreground">
                              {formatDate(item.scraped_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">* Normalized price per base unit for fair comparison across different package sizes</p>
                  {crossSourcePrices.length > 1 && (
                    <div className="mt-3 p-3 bg-blue-500/10 rounded-lg">
                      <p className="text-sm text-blue-600">
                        <strong>Best Price (per unit):</strong>{" "}
                        {crossSourcePrices.sort((a, b) => a.normalized_price - b.normalized_price)[0].source_name} at{" "}
                        {formatPrice(crossSourcePrices.sort((a, b) => a.normalized_price - b.normalized_price)[0].normalized_price)}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Cross-Source Price History Chart */}
              {crossSourceHistory.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-3">Price Trends Across Sources</h3>
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={crossSourceHistory} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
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
                          formatter={(value: number) => formatPrice(value)}
                        />
                        <Legend />
                        {Array.from(new Set(crossSourceHistory.map(h => h.source))).map((source, idx) => (
                          <Line
                            key={source}
                            type="monotone"
                            dataKey="price"
                            data={crossSourceHistory.filter(h => h.source === source)}
                            stroke={`hsl(${idx * 137.5}, 70%, 50%)`}
                            strokeWidth={2}
                            dot={{ strokeWidth: 0, r: 3 }}
                            name={source}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {crossSourcePrices.length === 0 && crossSourceHistory.length === 0 && (
                <EmptyState
                  icon={Package}
                  title="No data available"
                  description="This master product has no linked scraped items with price data."
                />
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Top Price Movers */}
      <Card>
        <CardHeader>
          <CardTitle>Top Price Movers (Master Products)</CardTitle>
        </CardHeader>
        <CardContent>
          {priceMovers.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="Not enough data"
              description="Need price history for linked master products to calculate price changes."
              className="py-12"
            />
          ) : (
            <div className="space-y-2">
              {priceMovers.map((mover) => (
                <div
                  key={mover.master_product_id}
                  className="flex items-center justify-between p-4 rounded-lg bg-secondary/30 hover:bg-secondary/40 transition-all duration-200"
                >
                  <div className="flex-1">
                    <p className="font-medium text-sm">{mover.product_name}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {mover.brand_name} • {mover.category_name} • {mover.source_count} source{mover.source_count > 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground hidden sm:inline">
                      {formatPrice(mover.old_price)} → {formatPrice(mover.new_price)}
                    </span>
                    <div className="flex items-center gap-1 min-w-20 justify-end">
                      {mover.change_percent > 0 ? (
                        <TrendingUp className="h-4 w-4 text-red-400" />
                      ) : mover.change_percent < 0 ? (
                        <TrendingDown className="h-4 w-4 text-green-400" />
                      ) : (
                        <Minus className="h-4 w-4 text-muted-foreground" />
                      )}
                      <span className={`text-sm font-semibold ${
                        mover.change_percent > 0 ? "text-red-400" : 
                        mover.change_percent < 0 ? "text-green-400" : ""
                      }`}>
                        {mover.change_percent > 0 ? "+" : ""}
                        {mover.change_percent.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Source Comparison */}
      <Card>
        <CardHeader>
          <CardTitle>Source Comparison</CardTitle>
        </CardHeader>
        <CardContent>
          {sourceComparison.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="No data available"
              description="Need master products with linked items to compare sources."
              className="py-12"
            />
          ) : (
            <div className="space-y-6">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sourceComparison} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-border-secondary)" opacity={0.3} />
                    <XAxis
                      dataKey="source_name"
                      stroke="var(--theme-fg-secondary)"
                      fontSize={11}
                      tickMargin={8}
                    />
                    <YAxis
                      stroke="var(--theme-fg-secondary)"
                      fontSize={10}
                      tickFormatter={(value) => `৳${value}`}
                      width={50}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--theme-surface-primary)",
                        border: "1px solid var(--theme-border-primary)",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "var(--theme-fg-primary)",
                      }}
                      formatter={(value: number) => formatPrice(value)}
                    />
                    <Legend />
                    <Bar dataKey="avg_price" fill="var(--theme-primary-500)" name="Avg Price" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {sourceComparison.map((source) => (
                  <div key={source.source_name} className="p-4 rounded-lg bg-secondary/30">
                    <h4 className="font-medium mb-2">{source.source_name}</h4>
                    <div className="space-y-1 text-sm">
                      <p className="text-muted-foreground">
                        Avg Price: <span className="font-medium text-foreground">{formatPrice(source.avg_price)}</span>
                      </p>
                      <p className="text-muted-foreground">
                        Products: <span className="font-medium text-foreground">{source.product_count}</span>
                      </p>
                      <p className="text-muted-foreground">
                        Avg Discount: <span className="font-medium text-foreground">{source.avg_discount.toFixed(1)}%</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Overall Inflation */}
      {overallInflation && (
        <Card>
          <CardHeader>
            <CardTitle>Overall Price Change (MRP-based)</CardTitle>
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
              description="Need price data from linked master products over at least 30 days to calculate inflation."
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
                <SelectValue placeholder="Select a scraped item" />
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
              title="Select a scraped item"
              description="Choose a scraped item to view its price history."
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
                <LineChart data={priceHistory} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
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
                    formatter={(value: number, name: string) => [
                      formatPrice(value),
                      name === "price" ? "Sale Price" : "MRP"
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="mrp"
                    stroke="var(--theme-fg-secondary)"
                    strokeWidth={1}
                    strokeDasharray="5 5"
                    dot={false}
                    name="mrp"
                  />
                  <Line
                    type="monotone"
                    dataKey="price"
                    stroke="var(--theme-primary-500)"
                    strokeWidth={2}
                    dot={{ fill: "var(--theme-primary-500)", strokeWidth: 0, r: 3 }}
                    name="price"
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
