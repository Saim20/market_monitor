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
  Cell,
  Legend,
} from "recharts";

// Consistent color mapping for sources across all charts
const SOURCE_COLORS: Record<string, string> = {
  "Chaldal": "hsl(200, 70%, 50%)",
  "Shwapno": "hsl(340, 70%, 50%)",
  "Meena Bazar": "hsl(150, 70%, 50%)",
  "Khaas Food": "hsl(30, 70%, 50%)",
  "Swapno": "hsl(270, 70%, 50%)",
};

function getSourceColor(sourceName: string, index: number): string {
  return SOURCE_COLORS[sourceName] || `hsl(${index * 137.5}, 70%, 50%)`;
}

// Utility function to calculate normalized price (price per base unit)
function calculateNormalizedPrice(price: number, conversionFactor: number | null): number {
  return conversionFactor && conversionFactor > 0 ? price / conversionFactor : price;
}

// Utility function to calculate average discount percentage
function calculateAvgDiscount(items: Array<{latest_price: number | null, latest_mrp: number | null}>): number {
  const discountedItems = items.filter(item => 
    item.latest_price !== null && 
    item.latest_mrp !== null && 
    item.latest_price < item.latest_mrp
  );
  if (discountedItems.length === 0) return 0;
  
  return discountedItems.reduce((sum, item) => {
    const mrp = item.latest_mrp!;
    const price = item.latest_price!;
    return sum + ((mrp - price) / mrp * 100);
  }, 0) / discountedItems.length;
}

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
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [selectedBrand, setSelectedBrand] = useState<string>("all");
  const [brandedSourceComparison, setBrandedSourceComparison] = useState<SourceComparison[]>([]);
  const [unbrandedSourceComparison, setUnbrandedSourceComparison] = useState<SourceComparison[]>([]);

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

    // Fetch all initial data in parallel for better performance
    const [categoriesRes, brandsRes, masterProductsRes, scrapedItemsRes] = await Promise.all([
      supabase.from("categories").select("id, name").order("name"),
      supabase.from("brands").select("id, name").order("name"),
      supabase.from("master_products").select(`
        id,
        name,
        base_unit,
        base_quantity,
        variety,
        processing,
        brands!inner(id, name),
        subcategories!inner(name, categories!inner(id, name))
      `).order("name"),
      supabase.from("scraped_items").select(`
        id,
        raw_name,
        master_product_id,
        sources!inner(name)
      `).eq("is_active", true).order("raw_name"),
    ]);

    setCategories(categoriesRes.data || []);
    setBrands(brandsRes.data || []);

    const formattedMasterProducts: MasterProductOption[] = (masterProductsRes.data || []).map((mp: any) => ({
      id: mp.id,
      label: `${mp.brands?.name || 'Unknown'} - ${mp.name}`,
      subcategory_name: mp.subcategories?.name || 'Unknown',
      category_name: mp.subcategories?.categories?.name || 'Unknown',
      brand_name: mp.brands?.name || 'Unknown',
      base_unit: mp.base_unit || 'unit',
      variety: mp.variety,
      processing: mp.processing,
      base_quantity: mp.base_quantity,
    }));

    const formattedScrapedItems: ScrapedItemOption[] = (scrapedItemsRes.data || []).map((item: any) => ({
      id: item.id,
      label: `${item.raw_name || "Unnamed"} (${item.sources?.name || 'Unknown'})`,
      master_product_id: item.master_product_id,
      source_name: item.sources?.name || 'Unknown',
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

    // Fetch both old and recent prices in a single query for better performance
    const { data: allPrices } = await supabase
      .from("price_history")
      .select(`
        mrp,
        scraped_at,
        scraped_items!inner(
          master_products!inner(
            subcategories!inner(
              categories!inner(id, name)
            )
          )
        )
      `)
      .gte("scraped_at", sixtyDaysAgo.toISOString())
      .not("mrp", "is", null);

    const recentByCategory: Record<string, number[]> = {};
    const oldByCategory: Record<string, number[]> = {};

    (allPrices || []).forEach((entry: any) => {
      const catName = entry.scraped_items?.master_products?.subcategories?.categories?.name;
      if (!catName || !entry.mrp) return;

      const scrapedAt = new Date(entry.scraped_at);
      if (scrapedAt >= thirtyDaysAgo) {
        if (!recentByCategory[catName]) recentByCategory[catName] = [];
        recentByCategory[catName].push(entry.mrp);
      } else {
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
        sources!inner(name)
      `)
      .eq("master_product_id", masterProductId)
      .eq("is_active", true)
      .not("latest_price", "is", null)
      .not("conversion_factor", "is", null);

    const formatted: CrossSourcePrice[] = (currentPrices || []).map((item: any) => {
      const normalized_price = calculateNormalizedPrice(item.latest_price, item.conversion_factor);
      
      return {
        source_name: item.sources?.name || 'Unknown',
        price: item.latest_price,
        mrp: item.latest_mrp,
        normalized_price,
        is_on_sale: item.latest_price < item.latest_mrp,
        scraped_at: item.latest_scraped_at,
        scraped_item_id: item.id,
      };
    });
    setCrossSourcePrices(formatted);

    // Get historical price data with source names in single query
    let historyQuery = supabase
      .from("price_history")
      .select(`
        price, 
        mrp, 
        normalized_price, 
        scraped_at,
        scraped_items!inner(
          id,
          master_product_id,
          is_active,
          sources!inner(name)
        )
      `)
      .eq("scraped_items.master_product_id", masterProductId)
      .eq("scraped_items.is_active", true)
      .order("scraped_at", { ascending: true });

    if (timeRange !== "all") {
      const days = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 90;
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      historyQuery = historyQuery.gte("scraped_at", startDate.toISOString());
    }

    const { data: historyData } = await historyQuery;

    // Use normalized_price from database for fair comparison across different package sizes
    const history: PriceEntry[] = (historyData || []).map((entry: any) => ({
      date: formatDate(entry.scraped_at),
      price: entry.normalized_price || entry.price,  // Use normalized price if available
      mrp: entry.mrp || 0,
      source: entry.scraped_items?.sources?.name || "Unknown",
    }));

    setCrossSourceHistory(history);
    setPriceLoading(false);
  }

  async function fetchPriceMovers() {
    const now = new Date();
    const days = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : timeRange === "90d" ? 90 : 365;
    const startDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const midDate = new Date(now.getTime() - (days / 2) * 24 * 60 * 60 * 1000);

    // Get all price history data with master product info in single query
    let historyQuery = supabase
      .from("price_history")
      .select(`
        mrp,
        scraped_at,
        scraped_items!inner(
          master_product_id,
          is_active,
          master_products!inner(
            id,
            name,
            brands!inner(id, name),
            subcategories!inner(
              name,
              categories!inner(id, name)
            )
          )
        )
      `)
      .gte("scraped_at", startDate.toISOString())
      .not("mrp", "is", null)
      .eq("scraped_items.is_active", true);

    const { data: allPrices } = await historyQuery;

    if (!allPrices || allPrices.length === 0) {
      setPriceMovers([]);
      return;
    }

    // Group prices by master product
    const pricesByProduct = new Map<string, {
      masterProduct: any;
      oldPrices: number[];
      newPrices: number[];
      sourceCount: Set<string>;
    }>();

    allPrices.forEach((entry: any) => {
      const mp = entry.scraped_items?.master_products;
      if (!mp) return;

      // Apply filters
      if (selectedCategory !== "all" && mp.subcategories?.categories?.id !== selectedCategory) return;
      if (selectedBrand !== "all" && mp.brands?.id !== selectedBrand) return;

      const mpId = mp.id;
      if (!pricesByProduct.has(mpId)) {
        pricesByProduct.set(mpId, {
          masterProduct: mp,
          oldPrices: [],
          newPrices: [],
          sourceCount: new Set(),
        });
      }

      const product = pricesByProduct.get(mpId)!;
      const scrapedAt = new Date(entry.scraped_at);
      
      if (scrapedAt < new Date(midDate)) {
        product.oldPrices.push(entry.mrp);
      } else {
        product.newPrices.push(entry.mrp);
      }
      
      product.sourceCount.add(entry.scraped_items.master_product_id);
    });

    // Calculate movers
    const movers: PriceMover[] = [];
    pricesByProduct.forEach((product) => {
      if (product.oldPrices.length > 0 && product.newPrices.length > 0) {
        const oldAvg = product.oldPrices.reduce((sum, p) => sum + p, 0) / product.oldPrices.length;
        const newAvg = product.newPrices.reduce((sum, p) => sum + p, 0) / product.newPrices.length;
        const changePercent = ((newAvg - oldAvg) / oldAvg) * 100;

        movers.push({
          master_product_id: product.masterProduct.id,
          product_name: product.masterProduct.name,
          brand_name: product.masterProduct.brands?.name || 'Unknown',
          category_name: product.masterProduct.subcategories?.categories?.name || 'Unknown',
          old_price: oldAvg,
          new_price: newAvg,
          change_percent: changePercent,
          source_count: product.sourceCount.size,
        });
      }
    });

    // Sort by absolute change percent
    movers.sort((a, b) => Math.abs(b.change_percent) - Math.abs(a.change_percent));
    setPriceMovers(movers.slice(0, 10)); // Top 10
  }

  async function fetchSourceComparison() {
    // Get "Unbranded" brand ID first
    const { data: unbrandedBrand } = await supabase
      .from("brands")
      .select("id")
      .eq("name", "Unbranded")
      .single();

    // Fetch all items with source and master product info in single query
    const { data: allItems } = await supabase
      .from("scraped_items")
      .select(`
        latest_price,
        latest_mrp,
        conversion_factor,
        sources!inner(id, name),
        master_products!inner(
          brand_id,
          subcategories(categories(id))
        )
      `)
      .eq("is_active", true)
      .not("latest_price", "is", null)
      .not("master_product_id", "is", null)
      .not("conversion_factor", "is", null);

    if (!allItems || allItems.length === 0) {
      setBrandedSourceComparison([]);
      setUnbrandedSourceComparison([]);
      return;
    }

    // Group by source and brand type
    const sourceStats = new Map<string, {
      brandedItems: Array<any>;
      unbrandedItems: Array<any>;
    }>();

    allItems.forEach((item: any) => {
      const sourceName = item.sources?.name;
      if (!sourceName) return;

      if (!sourceStats.has(sourceName)) {
        sourceStats.set(sourceName, { brandedItems: [], unbrandedItems: [] });
      }

      const stats = sourceStats.get(sourceName)!;
      const isUnbranded = unbrandedBrand && item.master_products?.brand_id === unbrandedBrand.id;
      
      if (isUnbranded) {
        stats.unbrandedItems.push(item);
      } else {
        stats.brandedItems.push(item);
      }
    });

    // Calculate comparisons
    const brandedComparisons: SourceComparison[] = [];
    const unbrandedComparisons: SourceComparison[] = [];

    sourceStats.forEach((stats, sourceName) => {
      // Branded items
      if (stats.brandedItems.length > 0) {
        const normalizedPrices = stats.brandedItems.map(item => 
          calculateNormalizedPrice(item.latest_price, item.conversion_factor)
        );
        const avgPrice = normalizedPrices.reduce((sum, p) => sum + p, 0) / normalizedPrices.length;
        const avgDiscount = calculateAvgDiscount(stats.brandedItems);

        brandedComparisons.push({
          source_name: sourceName,
          avg_price: avgPrice,
          product_count: stats.brandedItems.length,
          avg_discount: avgDiscount,
        });
      }

      // Unbranded items
      if (stats.unbrandedItems.length > 0) {
        const normalizedPrices = stats.unbrandedItems.map(item => 
          calculateNormalizedPrice(item.latest_price, item.conversion_factor)
        );
        const avgPrice = normalizedPrices.reduce((sum, p) => sum + p, 0) / normalizedPrices.length;
        const avgDiscount = calculateAvgDiscount(stats.unbrandedItems);

        unbrandedComparisons.push({
          source_name: sourceName,
          avg_price: avgPrice,
          product_count: stats.unbrandedItems.length,
          avg_discount: avgDiscount,
        });
      }
    });

    setBrandedSourceComparison(brandedComparisons);
    setUnbrandedSourceComparison(unbrandedComparisons);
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
                            stroke={getSourceColor(source || '', idx)}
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

      {/* Source Comparison - Branded Items */}
      <Card>
        <CardHeader>
          <CardTitle>Source Comparison - Branded Items</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Comparison of branded products across sources (excludes generic/unbranded items)
          </p>
        </CardHeader>
        <CardContent>
          {brandedSourceComparison.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="No branded items"
              description="Need master products with branded items to compare sources."
              className="py-12"
            />
          ) : (
            <div className="space-y-6">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={brandedSourceComparison} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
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
                      formatter={(value: number, name: string, props: any) => {
                        const color = getSourceColor(props.payload.source_name, brandedSourceComparison.findIndex(s => s.source_name === props.payload.source_name));
                        return [
                          <span style={{ color, fontWeight: 600 }}>{formatPrice(value)}</span>,
                          <span style={{ color }}>{name}</span>
                        ];
                      }}
                      labelFormatter={(label: string) => (
                        <span style={{ fontWeight: 600, color: getSourceColor(label, brandedSourceComparison.findIndex(s => s.source_name === label)) }}>{label}</span>
                      )}
                    />
                    <Bar dataKey="avg_price" name="Avg Price">
                      {brandedSourceComparison.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={getSourceColor(entry.source_name, index)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {brandedSourceComparison.map((source) => (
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

      {/* Source Comparison - Unbranded Items */}
      <Card>
        <CardHeader>
          <CardTitle>Source Comparison - Unbranded Items</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Comparison of generic/unbranded products across sources (vegetables, loose items, etc.)
          </p>
        </CardHeader>
        <CardContent>
          {unbrandedSourceComparison.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="No unbranded items"
              description="Need master products with unbranded items to compare sources."
              className="py-12"
            />
          ) : (
            <div className="space-y-6">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={unbrandedSourceComparison} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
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
                      formatter={(value: number, name: string, props: any) => {
                        const color = getSourceColor(props.payload.source_name, unbrandedSourceComparison.findIndex(s => s.source_name === props.payload.source_name));
                        return [
                          <span style={{ color, fontWeight: 600 }}>{formatPrice(value)}</span>,
                          <span style={{ color }}>{name}</span>
                        ];
                      }}
                      labelFormatter={(label: string) => (
                        <span style={{ fontWeight: 600, color: getSourceColor(label, unbrandedSourceComparison.findIndex(s => s.source_name === label)) }}>{label}</span>
                      )}
                    />
                    <Bar dataKey="avg_price" name="Avg Price">
                      {unbrandedSourceComparison.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={getSourceColor(entry.source_name, index)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {unbrandedSourceComparison.map((source) => (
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
