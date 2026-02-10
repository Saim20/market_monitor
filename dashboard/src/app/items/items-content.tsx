"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { Source, MasterProduct } from "@/lib";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatPrice, formatDateTime } from "@/lib/utils";
import { Plus, Pencil, Trash2, Package, ExternalLink, Link2, Link2Off, Tag } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { Loading } from "@/components/ui/loading";

type ScrapedItemWithRelations = {
  id: string;
  url: string;
  raw_name: string | null;
  barcode: string | null;
  quantity_amount: number | null;
  quantity_unit: string | null;
  conversion_factor: number | null;
  latest_price: number | null;
  latest_mrp: number | null;
  latest_scraped_at: string | null;
  is_active: boolean | null;
  created_at: string | null;
  updated_at?: string | null;
  external_id?: string | null;
  content_hash?: string | null;
  source_id: string;
  master_product_id: string | null;
  sources: {
    id: string;
    name: string;
    base_url: string;
    spider_name: string;
  };
  master_products: (MasterProduct & {
    created_at: string | null;
    updated_at: string | null;
  }) | null;
};

type MasterProductWithRelations = MasterProduct & {
  brands: { name: string };
  subcategories: { name: string; categories: { id: string; name: string } };
};

type BaseUnitType = "kg" | "L" | "pcs" | "dozen" | "unit";

export function ScrapedItemsContent() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("id");

  const [items, setItems] = useState<ScrapedItemWithRelations[]>([]);
  const [filteredItems, setFilteredItems] = useState<ScrapedItemWithRelations[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [masterProducts, setMasterProducts] = useState<MasterProductWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterSource, setFilterSource] = useState("all");
  const [filterLinked, setFilterLinked] = useState<string>("all");
  const [filterActive, setFilterActive] = useState<string>("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ScrapedItemWithRelations | null>(null);
  const [linkingItem, setLinkingItem] = useState<ScrapedItemWithRelations | null>(null);
  const [formData, setFormData] = useState({
    url: "",
    raw_name: "",
    barcode: "",
    quantity_amount: "",
    quantity_unit: "",
    source_id: "",
    is_active: true,
    master_product_id: "none",
    conversion_factor: "1",
  });
  const [linkFormData, setLinkFormData] = useState({
    master_product_id: "",
    conversion_factor: "1",
  });
  const [aiFormData, setAiFormData] = useState({
    url: "",
    raw_name: "",
    test_mode: true,
  });
  const [aiResult, setAiResult] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [aiProcessing, setAiProcessing] = useState(false);
  const [masterProductSearch, setMasterProductSearch] = useState("");
  const [masterProductCategoryFilter, setMasterProductCategoryFilter] = useState("all");
  const [formMasterProductSearch, setFormMasterProductSearch] = useState("");
  const [formMasterProductCategoryFilter, setFormMasterProductCategoryFilter] = useState("all");

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [items, search, filterSource, filterLinked, filterActive]);

  useEffect(() => {
    if (highlightId && items.length > 0) {
      const element = document.getElementById(`item-${highlightId}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
        element.classList.add("bg-yellow-50", "dark:bg-yellow-900/20");
        setTimeout(() => {
          element.classList.remove("bg-yellow-50", "dark:bg-yellow-900/20");
        }, 3000);
      }
    }
  }, [highlightId, items]);

  async function loadData() {
    try {
      const [itemsData, sourcesData, masterProductsData] = await Promise.all([
        supabase
          .from("scraped_items")
          .select(`
            *,
            sources (id, name, base_url, spider_name),
            master_products (
              id,
              name,
              brand_id,
              subcategory_id,
              variety,
              processing,
              origin,
              base_unit,
              base_quantity,
              variant_label,
              barcode,
              created_at,
              updated_at
            )
          `)
          .order("created_at", { ascending: false }),
        supabase.from("sources").select("*").order("name"),
        supabase
          .from("master_products")
          .select(`
            *,
            brands (name),
            subcategories (name, categories (id, name))
          `)
          .order("name"),
      ]);

      if (itemsData.error) throw itemsData.error;
      if (sourcesData.error) throw sourcesData.error;
      if (masterProductsData.error) throw masterProductsData.error;

      setItems(itemsData.data || []);
      setSources(sourcesData.data || []);
      setMasterProducts(masterProductsData.data || []);
    } catch (error) {
      console.error("Error loading data:", error);
    } finally {
      setLoading(false);
    }
  }

  function applyFilters() {
    let filtered = items;

    if (search) {
      const searchLower = search.toLowerCase();
      filtered = filtered.filter((item) =>
        item.raw_name?.toLowerCase().includes(searchLower) ||
        item.url?.toLowerCase().includes(searchLower) ||
        item.barcode?.toLowerCase().includes(searchLower) ||
        item.master_products?.name?.toLowerCase().includes(searchLower)
      );
    }

    if (filterSource && filterSource !== "all") {
      filtered = filtered.filter((item) => item.source_id === filterSource);
    }

    if (filterLinked === "linked") {
      filtered = filtered.filter((item) => item.master_product_id !== null);
    } else if (filterLinked === "unlinked") {
      filtered = filtered.filter((item) => item.master_product_id === null);
    }

    if (filterActive === "active") {
      filtered = filtered.filter((item) => item.is_active);
    } else if (filterActive === "inactive") {
      filtered = filtered.filter((item) => !item.is_active);
    }

    setFilteredItems(filtered);
  }

  function openCreateModal() {
    setEditingItem(null);
    setFormData({
      url: "",
      raw_name: "",
      barcode: "",
      quantity_amount: "",
      quantity_unit: "",
      source_id: sources[0]?.id || "",
      is_active: true,
      master_product_id: "none",
      conversion_factor: "1",
    });
    setFormMasterProductSearch("");
    setFormMasterProductCategoryFilter("all");
    setIsModalOpen(true);
  }

  function openEditModal(item: ScrapedItemWithRelations) {
    setEditingItem(item);
    setFormData({
      url: item.url || "",
      raw_name: item.raw_name || "",
      barcode: item.barcode || "",
      quantity_amount: item.quantity_amount?.toString() || "",
      quantity_unit: item.quantity_unit || "",
      source_id: item.source_id,
      is_active: item.is_active ?? true,
      master_product_id: item.master_product_id || "none",
      conversion_factor: item.conversion_factor?.toString() || "1",
    });
    setFormMasterProductSearch("");
    setFormMasterProductCategoryFilter("all");
    setIsModalOpen(true);
  }

  function openLinkModal(item: ScrapedItemWithRelations) {
    setLinkingItem(item);
    setLinkFormData({
      master_product_id: item.master_product_id || "",
      conversion_factor: item.conversion_factor?.toString() || "1",
    });
    setMasterProductSearch("");
    setMasterProductCategoryFilter("all");
    setIsLinkModalOpen(true);
  }

  function openAiModal() {
    setAiFormData({
      url: "",
      raw_name: "",
      test_mode: true,
    });
    setAiResult(null);
    setIsAiModalOpen(true);
  }

  async function handleAiProcess() {
    if (!aiFormData.url || !aiFormData.url.trim()) {
      alert("URL is required");
      return;
    }

    setAiProcessing(true);
    setAiResult(null);

    try {
      // Call through API route (required for HTTPS sites to access HTTP backend)
      const response = await fetch("/api/ai-create-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: aiFormData.url,
          raw_name: aiFormData.raw_name || undefined,
          test_mode: aiFormData.test_mode,
        }),
      });

      // Check if response is JSON before parsing
      const contentType = response.headers.get("content-type");
      if (!contentType?.includes("application/json")) {
        const text = await response.text();
        throw new Error(`Server returned non-JSON response. This usually means the AI agent service is unavailable or the route doesn't exist. Response: ${text.slice(0, 100)}`);
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to process URL");
      }

      setAiResult(data.data);

      // If not in test mode and successful, reload items
      if (!aiFormData.test_mode) {
        await loadData();
      }
    } catch (error: any) {
      console.error("AI processing error:", error);
      alert(`Error: ${error.message}`);
    } finally {
      setAiProcessing(false);
    }
  }

  async function handleSave() {
    // Validate required fields
    if (!formData.url || !formData.url.trim()) {
      alert("URL is required");
      return;
    }

    if (!formData.source_id) {
      alert("Source is required");
      return;
    }

    // Validate URL format
    try {
      new URL(formData.url);
    } catch {
      alert("Please enter a valid URL");
      return;
    }

    // Validate quantity fields
    if (formData.quantity_amount && !formData.quantity_unit) {
      alert("Quantity unit is required when quantity amount is provided");
      return;
    }

    if (formData.quantity_unit && !formData.quantity_amount) {
      alert("Quantity amount is required when quantity unit is provided");
      return;
    }

    setSaving(true);
    try {
      const payload: any = {
        url: formData.url.trim(),
        raw_name: formData.raw_name?.trim() || null,
        barcode: formData.barcode?.trim() || null,
        quantity_amount: formData.quantity_amount ? parseFloat(formData.quantity_amount) : null,
        quantity_unit: formData.quantity_unit?.trim() || null,
        source_id: formData.source_id,
        is_active: formData.is_active,
        master_product_id: formData.master_product_id === "none" ? null : formData.master_product_id,
        conversion_factor: formData.conversion_factor ? parseFloat(formData.conversion_factor) : null,
      };

      if (editingItem) {
        const { error } = await supabase
          .from("scraped_items")
          .update(payload)
          .eq("id", editingItem.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("scraped_items")
          .insert([payload]);
        if (error) throw error;
      }

      await loadData();
      setIsModalOpen(false);
    } catch (error: any) {
      console.error("Error saving item:", error);
      alert(`Failed to save item: ${error.message || "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleLink() {
    if (!linkingItem || !linkFormData.master_product_id) {
      alert("Please select a master product");
      return;
    }

    // Validate conversion factor
    const conversionFactor = parseFloat(linkFormData.conversion_factor);
    if (isNaN(conversionFactor) || conversionFactor <= 0) {
      alert("Conversion factor must be a positive number");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("scraped_items")
        .update({
          master_product_id: linkFormData.master_product_id,
          conversion_factor: conversionFactor,
        })
        .eq("id", linkingItem.id);

      if (error) throw error;

      await loadData();
      setIsLinkModalOpen(false);
    } catch (error: any) {
      console.error("Error linking item:", error);
      alert(`Failed to link item: ${error.message || "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleUnlink(item: ScrapedItemWithRelations) {
    if (!confirm("Are you sure you want to unlink this item from its master product?")) {
      return;
    }

    try {
      const { error } = await supabase
        .from("scraped_items")
        .update({
          master_product_id: null,
          conversion_factor: null,
        })
        .eq("id", item.id);

      if (error) throw error;
      await loadData();
    } catch (error: any) {
      console.error("Error unlinking item:", error);
      alert(error.message || "Failed to unlink item");
    }
  }

  async function handleDelete(item: ScrapedItemWithRelations) {
    if (!confirm(`Are you sure you want to delete "${item.raw_name || item.url}"?`)) {
      return;
    }

    try {
      const { error } = await supabase
        .from("scraped_items")
        .delete()
        .eq("id", item.id);

      if (error) throw error;
      await loadData();
    } catch (error: any) {
      console.error("Error deleting item:", error);
      alert(error.message || "Failed to delete item");
    }
  }

  const filteredMasterProducts = masterProducts.filter((mp) => {
    if (masterProductSearch) {
      const searchLower = masterProductSearch.toLowerCase();
      const matchesSearch =
        mp.name.toLowerCase().includes(searchLower) ||
        mp.brands.name.toLowerCase().includes(searchLower) ||
        mp.subcategories.name.toLowerCase().includes(searchLower) ||
        mp.subcategories.categories.name.toLowerCase().includes(searchLower);
      if (!matchesSearch) return false;
    }

    if (masterProductCategoryFilter && masterProductCategoryFilter !== "all") {
      return mp.subcategories.categories.id === masterProductCategoryFilter;
    }

    return true;
  });

  // Extract unique categories from master products
  const masterProductCategories = Array.from(
    new Set(masterProducts.map((mp) => mp.subcategories.categories.id))
  ).map((id) => {
    const mp = masterProducts.find((p) => p.subcategories.categories.id === id);
    return mp ? { id, name: mp.subcategories.categories.name } : null;
  }).filter(Boolean) as { id: string; name: string }[];
  masterProductCategories.sort((a, b) => a.name.localeCompare(b.name));

  // Filtered master products for the form dropdown
  const filteredFormMasterProducts = masterProducts.filter((mp) => {
    if (formMasterProductSearch) {
      const searchLower = formMasterProductSearch.toLowerCase();
      const matchesSearch =
        mp.name.toLowerCase().includes(searchLower) ||
        mp.brands.name.toLowerCase().includes(searchLower) ||
        mp.subcategories.name.toLowerCase().includes(searchLower) ||
        mp.subcategories.categories.name.toLowerCase().includes(searchLower);
      if (!matchesSearch) return false;
    }

    if (formMasterProductCategoryFilter && formMasterProductCategoryFilter !== "all") {
      return mp.subcategories.categories.id === formMasterProductCategoryFilter;
    }

    return true;
  });

  const linkedCount = items.filter((item) => item.master_product_id).length;
  const unlinkedCount = items.filter((item) => !item.master_product_id).length;
  const activeCount = items.filter((item) => item.is_active).length;
  const inactiveCount = items.filter((item) => !item.is_active).length;

  const baseUnitOptions: { value: BaseUnitType; label: string }[] = [
    { value: "kg", label: "Kilogram (kg)" },
    { value: "L", label: "Liter (L)" },
    { value: "pcs", label: "Pieces (pcs)" },
    { value: "dozen", label: "Dozen" },
    { value: "unit", label: "Unit" },
  ];

  if (loading) {
    return <Loading text="Loading scraped items..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Scraped Items</h1>
          <p className="text-muted-foreground mt-1">
            Source-specific product URLs ({items.length} total, {linkedCount} linked, {unlinkedCount} unlinked)
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={openAiModal} variant="outline">
            <Tag className="h-4 w-4 mr-2" />
            AI Create
          </Button>
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4 mr-2" />
            Add Item
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <SearchInput
                value={search}
                onSearch={setSearch}
                placeholder="Search by name, URL, barcode, or master product..."
              />
            </div>
            <Select value={filterSource} onValueChange={setFilterSource}>
              <SelectTrigger className="w-full sm:w-50">
                <SelectValue placeholder="All Sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sources</SelectItem>
                {sources.map((source) => (
                  <SelectItem key={source.id} value={source.id}>
                    {source.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterLinked} onValueChange={setFilterLinked}>
              <SelectTrigger className="w-full sm:w-50">
                <SelectValue placeholder="Link Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Items</SelectItem>
                <SelectItem value="linked">Linked ({linkedCount})</SelectItem>
                <SelectItem value="unlinked">Unlinked ({unlinkedCount})</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterActive} onValueChange={setFilterActive}>
              <SelectTrigger className="w-full sm:w-50">
                <SelectValue placeholder="Active Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Items</SelectItem>
                <SelectItem value="active">Active ({activeCount})</SelectItem>
                <SelectItem value="inactive">Inactive ({inactiveCount})</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {filteredItems.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No scraped items found"
              description={
                search || filterSource || filterLinked !== "all" || filterActive !== "all"
                  ? "Try adjusting your filters"
                  : "Add your first scraped item to get started"
              }
              action={
                !search && !filterSource && filterLinked === "all" && filterActive === "all" ? (
                  <Button onClick={openCreateModal}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add First Item
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Raw Name</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Master Product</TableHead>
                    <TableHead>Quantity</TableHead>
                    <TableHead>Latest Price</TableHead>
                    <TableHead>Barcode</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last Scraped</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => (
                    <TableRow
                      key={item.id}
                      id={`item-${item.id}`}
                      className="transition-colors"
                    >
                      <TableCell>
                        <div className="space-y-1">
                          <div className="font-medium">{item.raw_name || "—"}</div>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                          >
                            <ExternalLink className="h-3 w-3" />
                            View on site
                          </a>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{item.sources.name}</Badge>
                      </TableCell>
                      <TableCell>
                        {item.master_products ? (
                          <div className="space-y-1">
                            <div className="font-medium text-sm">{item.master_products.name}</div>
                            <div className="text-xs text-muted-foreground space-y-0.5">
                              <div>Brand: {masterProducts.find(mp => mp.id === item.master_product_id)?.brands.name || "—"}</div>
                              <div>
                                {masterProducts.find(mp => mp.id === item.master_product_id)?.subcategories.categories.name} → {" "}
                                {masterProducts.find(mp => mp.id === item.master_product_id)?.subcategories.name}
                              </div>
                              <div>Base: {item.master_products.base_quantity} {item.master_products.base_unit}</div>
                              <div className="flex items-center gap-1">
                                Origin:
                                <Badge variant={item.master_products.origin === "local" ? "default" : "secondary"} className="text-[10px] py-0 h-4">
                                  {item.master_products.origin === "local" ? "Local" : "Foreign"}
                                </Badge>
                              </div>
                            </div>
                            {item.conversion_factor && item.conversion_factor !== 1 && (
                              <div className="text-xs text-amber-600 font-medium">
                                ×{item.conversion_factor} conversion
                              </div>
                            )}
                          </div>
                        ) : (
                          <Badge variant="secondary">
                            <Link2Off className="h-3 w-3 mr-1" />
                            Unlinked
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {item.quantity_amount && item.quantity_unit
                          ? `${item.quantity_amount} ${item.quantity_unit}`
                          : "—"}
                      </TableCell>
                      <TableCell>
                        {item.latest_price ? (
                          <div className="space-y-1">
                            <div className="font-medium">{formatPrice(item.latest_price)}</div>
                            {item.latest_mrp && item.latest_mrp > item.latest_price && (
                              <div className="text-xs text-muted-foreground line-through">
                                {formatPrice(item.latest_mrp)}
                              </div>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {item.barcode ? (
                          <div className="flex items-center gap-1 text-xs">
                            <Tag className="h-3 w-3" />
                            {item.barcode}
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={item.is_active ? "default" : "secondary"}>
                          {item.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {item.latest_scraped_at
                          ? formatDateTime(item.latest_scraped_at)
                          : "Never"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openLinkModal(item)}
                            title={item.master_product_id ? "Change link" : "Link to master product"}
                          >
                            {item.master_product_id ? (
                              <Link2 className="h-4 w-4" />
                            ) : (
                              <Link2Off className="h-4 w-4" />
                            )}
                          </Button>
                          {item.master_product_id && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleUnlink(item)}
                              title="Unlink from master product"
                            >
                              <Link2Off className="h-4 w-4 text-orange-600" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(item)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(item)}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingItem ? "Edit Scraped Item" : "Add Scraped Item"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="url">URL *</Label>
              <Input
                id="url"
                value={formData.url}
                onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                placeholder="https://example.com/product/123"
              />
            </div>
            <div>
              <Label htmlFor="raw_name">Raw Name</Label>
              <Input
                id="raw_name"
                value={formData.raw_name}
                onChange={(e) => setFormData({ ...formData, raw_name: e.target.value })}
                placeholder="Product name as shown on site"
              />
            </div>
            <div>
              <Label htmlFor="barcode">Barcode</Label>
              <Input
                id="barcode"
                value={formData.barcode}
                onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                placeholder="EAN/GTIN/UPC"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="quantity_amount">Quantity Amount</Label>
                <Input
                  id="quantity_amount"
                  type="number"
                  step="0.01"
                  value={formData.quantity_amount}
                  onChange={(e) => setFormData({ ...formData, quantity_amount: e.target.value })}
                  placeholder="5.0"
                />
              </div>
              <div>
                <Label htmlFor="quantity_unit">Quantity Unit</Label>
                <Select
                  value={formData.quantity_unit}
                  onValueChange={(val) => setFormData({ ...formData, quantity_unit: val })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select unit" />
                  </SelectTrigger>
                  <SelectContent>
                    {baseUnitOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="source">Source *</Label>
              <Select
                value={formData.source_id}
                onValueChange={(value) => setFormData({ ...formData, source_id: value })}
              >
                <SelectTrigger id="source">
                  <SelectValue placeholder="Select source" />
                </SelectTrigger>
                <SelectContent>
                  {sources.map((source) => (
                    <SelectItem key={source.id} value={source.id}>
                      {source.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="master_product_search_main">Search Master Products</Label>
              <SearchInput
                value={masterProductSearch}
                onSearch={setMasterProductSearch}
                placeholder="Search by name or brand..."
              />
            </div>
            <div>
              <Label htmlFor="master_product">Master Product (Optional)</Label>
              {formData.master_product_id !== "none" && (
                <>
                  <div className="mb-2">
                    <SearchInput
                      value={formMasterProductSearch}
                      onSearch={setFormMasterProductSearch}
                      placeholder="Search master products..."
                    />
                  </div>
                  <div className="mb-2">
                    <Select
                      value={formMasterProductCategoryFilter}
                      onValueChange={setFormMasterProductCategoryFilter}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All Categories" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Categories</SelectItem>
                        {masterProductCategories.map((cat) => (
                          <SelectItem key={cat.id} value={cat.id}>
                            {cat.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
              <Select
                value={formData.master_product_id}
                onValueChange={(value) => setFormData({ ...formData, master_product_id: value })}
              >
                <SelectTrigger id="master_product">
                  <SelectValue placeholder="Select master product" />
                </SelectTrigger>
                <SelectContent className="max-h-75">
                  <SelectItem value="none">None (unlinked)</SelectItem>
                  {filteredMasterProducts.map((mp) => (
                    <SelectItem key={mp.id} value={mp.id}>
                      <div>
                        <div>{mp.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {mp.brands.name}
                          {mp.variety && ` • ${mp.variety}`}
                          {mp.processing && ` • ${mp.processing}`}
                          {` • ${mp.base_quantity} ${mp.base_unit}`}
                          {` • ${mp.origin === "local" ? "🇧🇩 Local" : "🌍 Foreign"}`}
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formData.master_product_id !== "none" && filteredFormMasterProducts.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  No products match your search. Try adjusting filters.
                </p>
              )}
            </div>
            {formData.master_product_id !== "none" && (
              <div>
                <Label htmlFor="conversion_factor">Conversion Factor</Label>
                <Input
                  id="conversion_factor"
                  type="number"
                  step="0.01"
                  value={formData.conversion_factor}
                  onChange={(e) => setFormData({ ...formData, conversion_factor: e.target.value })}
                  placeholder="1.0"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Quantity of this item in base units (e.g., 500g = 0.5 for kg base). Price ÷ this = price per base unit.
                </p>
              </div>
            )}
            <div className="flex items-center space-x-2">
              <Switch
                id="is_active"
                checked={formData.is_active}
                onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
              />
              <Label htmlFor="is_active">Active (will be scraped)</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : editingItem ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isLinkModalOpen} onOpenChange={setIsLinkModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Link to Master Product</DialogTitle>
          </DialogHeader>
          {linkingItem && (
            <div className="space-y-4">
              <div className="p-3 bg-muted rounded-lg">
                <div className="font-medium">{linkingItem.raw_name || "Unnamed item"}</div>
                <div className="text-sm text-muted-foreground">{linkingItem.sources.name}</div>
                {linkingItem.quantity_amount && linkingItem.quantity_unit && (
                  <div className="text-sm text-muted-foreground">
                    Quantity: {linkingItem.quantity_amount} {linkingItem.quantity_unit}
                  </div>
                )}
              </div>
              <div>
                <Label htmlFor="master_product_search">Search Master Products</Label>
                <SearchInput
                  value={masterProductSearch}
                  onSearch={setMasterProductSearch}
                  placeholder="Search by name, brand, or category..."
                />
              </div>
              <div>
                <Label htmlFor="master_product_category">Filter by Category</Label>
                <Select
                  value={masterProductCategoryFilter}
                  onValueChange={setMasterProductCategoryFilter}
                >
                  <SelectTrigger id="master_product_category">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {masterProductCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="link_master_product">Master Product * ({filteredMasterProducts.length} available)</Label>
                <Select
                  value={linkFormData.master_product_id}
                  onValueChange={(value) =>
                    setLinkFormData({ ...linkFormData, master_product_id: value })
                  }
                >
                  <SelectTrigger id="link_master_product">
                    <SelectValue placeholder="Select master product" />
                  </SelectTrigger>
                  <SelectContent className="max-h-75">
                    {filteredMasterProducts.map((mp) => (
                      <SelectItem key={mp.id} value={mp.id}>
                        <div className="py-1">
                          <div className="font-medium">{mp.name}</div>
                          <div className="text-xs text-muted-foreground mt-0.5">
                            {mp.brands.name} • {mp.subcategories.categories.name} → {mp.subcategories.name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {mp.brands.name}
                            {mp.variety && ` • ${mp.variety}`}
                            {mp.processing && ` • ${mp.processing}`}
                            {` • ${mp.base_quantity} ${mp.base_unit}`}
                            {` • ${mp.origin === "local" ? "🇧🇩 Local" : "🌍 Foreign"}`}
                          </div>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {linkFormData.master_product_id && (
                <div className="p-3 bg-primary/5 border border-primary/20 rounded-lg">
                  <div className="text-sm font-medium text-primary mb-2">Selected Master Product:</div>
                  {(() => {
                    const selected = masterProducts.find((mp) => mp.id === linkFormData.master_product_id);
                    return selected ? (
                      <div className="space-y-1 text-sm">
                        <div><span className="font-medium">{selected.name}</span></div>
                        <div className="text-muted-foreground">
                          <span className="font-medium">Brand:</span> {selected.brands.name}
                        </div>
                        <div className="text-muted-foreground">
                          <span className="font-medium">Category:</span> {selected.subcategories.categories.name} → {selected.subcategories.name}
                        </div>
                        <div className="text-muted-foreground">
                          <span className="font-medium">Base Unit:</span> {selected.base_quantity} {selected.base_unit}
                        </div>
                        <div className="text-muted-foreground">
                          <span className="font-medium">Origin:</span>{" "}
                          <Badge variant={selected.origin === "local" ? "default" : "secondary"} className="text-xs">
                            {selected.origin === "local" ? "Local" : "Foreign"}
                          </Badge>
                        </div>
                        {selected.variety && (
                          <div className="text-muted-foreground">
                            <span className="font-medium">Variety:</span> {selected.variety}
                          </div>
                        )}
                        {selected.processing && (
                          <div className="text-muted-foreground">
                            <span className="font-medium">Processing:</span> {selected.processing}
                          </div>
                        )}
                      </div>
                    ) : null;
                  })()}
                </div>
              )}
              <div>
                <Label htmlFor="link_conversion_factor">Conversion Factor</Label>
                <Input
                  id="link_conversion_factor"
                  type="number"
                  step="0.01"
                  value={linkFormData.conversion_factor}
                  onChange={(e) =>
                    setLinkFormData({ ...linkFormData, conversion_factor: e.target.value })
                  }
                  placeholder="1.0"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Quantity of this item in base units (e.g., 500g = 0.5 for kg base). Price ÷ this = price per base unit.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsLinkModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleLink} disabled={saving}>
              {saving ? "Linking..." : "Link"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AI Create Modal */}
      <Dialog open={isAiModalOpen} onOpenChange={setIsAiModalOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl">AI-Powered Item Creation</DialogTitle>
            <p className="text-sm text-muted-foreground mt-2">
              Automatically extract product data from URLs and intelligently link to master products using AI analysis.
            </p>
          </DialogHeader>

          <div className="space-y-6">
            {/* URL Input */}
            <div className="space-y-2">
              <Label htmlFor="ai_url" className="text-sm font-medium">Product URL *</Label>
              <Input
                id="ai_url"
                type="url"
                value={aiFormData.url}
                onChange={(e) => setAiFormData({ ...aiFormData, url: e.target.value })}
                placeholder="https://chaldal.com/product-name or https://shwapno.com/product-name"
                className="font-mono text-sm h-11"
              />
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <span className="font-medium">Supported sources:</span> Chaldal, Shwapno
              </p>
            </div>

            {/* Raw Name Override (Optional) */}
            <div className="space-y-2">
              <Label htmlFor="ai_raw_name" className="text-sm font-medium">Product Name (Optional)</Label>
              <Input
                id="ai_raw_name"
                type="text"
                value={aiFormData.raw_name}
                onChange={(e) => setAiFormData({ ...aiFormData, raw_name: e.target.value })}
                placeholder="Leave empty to auto-extract from page"
                className="h-11"
              />
              <p className="text-xs text-muted-foreground">
                Manually specify the product name if automatic extraction fails
              </p>
            </div>

            {/* Test Mode Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-lg">
              <div className="flex-1">
                <Label htmlFor="ai_test_mode" className="text-sm font-medium cursor-pointer">Test Mode</Label>
                <p className="text-xs text-muted-foreground mt-1">
                  Preview extraction results without saving to database
                </p>
              </div>
              <Switch
                id="ai_test_mode"
                checked={aiFormData.test_mode}
                className="m-2"
                onCheckedChange={(checked) => setAiFormData({ ...aiFormData, test_mode: checked })}
              />
            </div>

            {/* Process Button */}
            <Button
              onClick={handleAiProcess}
              disabled={aiProcessing || !aiFormData.url}
              className="w-full h-11 text-base font-medium"
              size="lg"
            >
              {aiProcessing ? (
                <>
                  <svg className="animate-spin -ml-1 mr-2 h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Processing URL...
                </>
              ) : "Process URL"}
            </Button>

            {/* Result Display */}
            {aiResult && (
              <div className="mt-6 space-y-4 p-5 bg-muted rounded-lg border">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <h3 className="text-lg font-semibold">Extraction Result</h3>
                  <div className="flex gap-2">
                    <Badge variant="default" className="w-fit">
                      Success
                    </Badge>
                    {aiResult.test_mode && (
                      <Badge variant="outline" className="bg-amber-100 dark:bg-amber-900 text-amber-900 dark:text-amber-100 w-fit">
                        Test Mode
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Analysis Results */}
                <div className="space-y-3 text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="font-medium">Brand:</span> {aiResult.analysis.brand}
                    </div>
                    <div>
                      <span className="font-medium">Category:</span> {aiResult.analysis.category}
                    </div>
                    <div>
                      <span className="font-medium">Subcategory:</span> {aiResult.analysis.subcategory}
                    </div>
                    <div>
                      <span className="font-medium">Base Unit:</span> {aiResult.analysis.base_quantity} {aiResult.analysis.base_unit}
                    </div>
                    {aiResult.analysis.variety && (
                      <div>
                        <span className="font-medium">Variety:</span> {aiResult.analysis.variety}
                      </div>
                    )}
                    {aiResult.analysis.processing && (
                      <div>
                        <span className="font-medium">Processing:</span> {aiResult.analysis.processing}
                      </div>
                    )}
                    <div>
                      <span className="font-medium">Origin:</span>{" "}
                      <Badge variant={aiResult.analysis.origin === "local" ? "default" : "secondary"}>
                        {aiResult.analysis.origin}
                      </Badge>
                    </div>
                    <div>
                      <span className="font-medium">Quantity:</span> {aiResult.quantity}
                    </div>
                  </div>

                  <div className="pt-2 border-t">
                    <div className="font-medium">Suggested Master Product Name:</div>
                    <div className="text-lg font-semibold text-primary">{aiResult.analysis.suggested_name}</div>
                  </div>

                  <div className="pt-3 border-t">
                    <div className="font-medium mb-1">Price Information:</div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-base font-semibold">৳{aiResult.price}</span>
                      {aiResult.mrp && aiResult.mrp > aiResult.price && (
                        <span className="text-sm text-muted-foreground line-through">
                          ৳{aiResult.mrp}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t">
                    <div className="font-medium mb-2">Master Product Status:</div>
                    <div>
                      {aiResult.created_new_master ? (
                        <Badge variant="default" className="bg-green-600">New Master Created</Badge>
                      ) : aiResult.master_product_id ? (
                        <Badge variant="secondary">Linked to Existing</Badge>
                      ) : (
                        <Badge variant="destructive">No Master Product Found</Badge>
                      )}
                    </div>
                  </div>

                  {!aiResult.test_mode && (
                    <div className="pt-3 border-t">
                      <div className="font-medium mb-2">Database IDs:</div>
                      <div className="space-y-1">
                        <div className="flex flex-col sm:flex-row sm:gap-2 text-xs">
                          <span className="text-muted-foreground">Scraped Item:</span>
                          <code className="font-mono break-all">{aiResult.scraped_item_id}</code>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:gap-2 text-xs">
                          <span className="text-muted-foreground">Master Product:</span>
                          <code className="font-mono break-all">{aiResult.master_product_id}</code>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                {aiResult.test_mode && (
                  <div className="pt-4 border-t">
                    <Button
                      onClick={() => {
                        setAiFormData({ ...aiFormData, test_mode: false });
                        handleAiProcess();
                      }}
                      className="w-full h-11 bg-green-600 hover:bg-green-700 font-medium"
                      size="lg"
                    >
                      Looks Good! Save to Database
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setIsAiModalOpen(false);
              setAiResult(null);
            }}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
