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
  is_active: boolean;
  created_at: string;
  source_id: string;
  master_product_id: string | null;
  sources: Source;
  master_products: MasterProduct | null;
};

type MasterProductWithRelations = MasterProduct & {
  brands: { name: string };
  subcategories: { name: string; categories: { name: string } };
};

export default function ScrapedItemsPage() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("id");
  
  const [items, setItems] = useState<ScrapedItemWithRelations[]>([]);
  const [filteredItems, setFilteredItems] = useState<ScrapedItemWithRelations[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [masterProducts, setMasterProducts] = useState<MasterProductWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterSource, setFilterSource] = useState("");
  const [filterLinked, setFilterLinked] = useState<string>("all");
  const [filterActive, setFilterActive] = useState<string>("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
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
  const [saving, setSaving] = useState(false);
  const [masterProductSearch, setMasterProductSearch] = useState("");

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    let filtered = items;

    // If coming from logs with an ID, filter to show only that item
    if (highlightId) {
      filtered = filtered.filter((item) => item.id === highlightId);
      // Auto-expand search to show the item even if other filters are set
      if (filtered.length > 0) {
        setSearch("");
        setFilterSource(filtered[0].source_id);
      }
    } else {
      // Normal filtering
      if (search) {
        filtered = filtered.filter(
          (item) =>
            item.url.toLowerCase().includes(search.toLowerCase()) ||
            item.raw_name?.toLowerCase().includes(search.toLowerCase()) ||
            item.barcode?.toLowerCase().includes(search.toLowerCase()) ||
            item.master_products?.name?.toLowerCase().includes(search.toLowerCase())
        );
      }

      if (filterSource) {
        filtered = filtered.filter((item) => item.source_id === filterSource);
      }

      if (filterLinked === "linked") {
        filtered = filtered.filter((item) => item.master_product_id !== null);
      } else if (filterLinked === "unlinked") {
        filtered = filtered.filter((item) => item.master_product_id === null);
      }

      if (filterActive !== "all") {
        filtered = filtered.filter(
          (item) => item.is_active === (filterActive === "active")
        );
      }
    }

    setFilteredItems(filtered);
  }, [items, search, filterSource, filterLinked, filterActive, highlightId]);

  async function fetchData() {
    setLoading(true);

    const [
      { data: itemsData },
      { data: sourcesData },
      { data: masterProductsData },
    ] = await Promise.all([
      supabase
        .from("scraped_items")
        .select("*, sources(*), master_products(*)")
        .order("created_at", { ascending: false }),
      supabase.from("sources").select("*").order("name"),
      supabase
        .from("master_products")
        .select("*, brands(name), subcategories(name, categories(name))")
        .order("name"),
    ]);

    setItems((itemsData as ScrapedItemWithRelations[]) || []);
    setSources(sourcesData || []);
    setMasterProducts((masterProductsData as MasterProductWithRelations[]) || []);
    setLoading(false);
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
    setMasterProductSearch("");
    setIsModalOpen(true);
  }

  function openEditModal(item: ScrapedItemWithRelations) {
    setEditingItem(item);
    setFormData({
      url: item.url,
      raw_name: item.raw_name || "",
      barcode: item.barcode || "",
      quantity_amount: item.quantity_amount?.toString() || "",
      quantity_unit: item.quantity_unit || "",
      source_id: item.source_id,
      is_active: item.is_active,
      master_product_id: item.master_product_id || "none",
      conversion_factor: item.conversion_factor?.toString() || "1",
    });
    setMasterProductSearch("");
    setIsModalOpen(true);
  }

  function openLinkModal(item: ScrapedItemWithRelations) {
    setLinkingItem(item);
    setLinkFormData({
      master_product_id: item.master_product_id || "none",
      conversion_factor: item.conversion_factor?.toString() || "1",
    });
    setIsLinkModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    const data = {
      url: formData.url,
      raw_name: formData.raw_name || null,
      barcode: formData.barcode || null,
      quantity_amount: formData.quantity_amount ? parseFloat(formData.quantity_amount) : null,
      quantity_unit: formData.quantity_unit || null,
      source_id: formData.source_id,
      is_active: formData.is_active,
      master_product_id: formData.master_product_id && formData.master_product_id !== "none" 
        ? formData.master_product_id 
        : null,
      conversion_factor: formData.master_product_id && formData.master_product_id !== "none"
        ? parseFloat(formData.conversion_factor) || 1
        : null,
    };

    if (editingItem) {
      await supabase.from("scraped_items").update(data).eq("id", editingItem.id);
    } else {
      await supabase.from("scraped_items").insert(data);
    }

    setSaving(false);
    setIsModalOpen(false);
    fetchData();
  }

  async function handleLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!linkingItem) return;
    setSaving(true);

    const data = {
      master_product_id: linkFormData.master_product_id && linkFormData.master_product_id !== "none" 
        ? linkFormData.master_product_id 
        : null,
      conversion_factor: linkFormData.master_product_id && linkFormData.master_product_id !== "none"
        ? parseFloat(linkFormData.conversion_factor) || 1
        : null,
    };

    await supabase.from("scraped_items").update(data).eq("id", linkingItem.id);

    setSaving(false);
    setIsLinkModalOpen(false);
    fetchData();
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this scraped item? This will also delete all price history.")) return;

    const { error } = await supabase.from("scraped_items").delete().eq("id", id);
    if (error) {
      alert("Cannot delete item: " + error.message);
      return;
    }
    fetchData();
  }

  async function handleToggleActive(id: string, currentStatus: boolean) {
    await supabase.from("scraped_items").update({ is_active: !currentStatus }).eq("id", id);
    setItems(
      items.map((item) =>
        item.id === id ? { ...item, is_active: !currentStatus } : item
      )
    );
  }

  const sourceOptions = sources.map((s) => ({ value: s.id, label: s.name }));
  const masterProductOptions = masterProducts.map((mp) => ({
    value: mp.id,
    label: `${mp.brands.name} - ${mp.name} (${mp.subcategories.categories.name} → ${mp.subcategories.name})`,
  }));

  // Filter master products based on search
  const filteredMasterProductOptions = masterProductSearch
    ? masterProductOptions.filter((opt) =>
        opt.label.toLowerCase().includes(masterProductSearch.toLowerCase())
      )
    : masterProductOptions;

  const stats = {
    total: items.length,
    linked: items.filter((i) => i.master_product_id !== null).length,
    unlinked: items.filter((i) => i.master_product_id === null).length,
    active: items.filter((i) => i.is_active).length,
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">Scraped Items</h1>
          <p className="text-sm text-muted-foreground">
            Manage URLs to scrape and link them to master products
          </p>
        </div>
        <Button onClick={openCreateModal} disabled={sources.length === 0} size="sm">
          <Plus className="h-4 w-4" />
          Add Scraped Item
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4">
            <div className="text-2xl font-bold">{stats.total}</div>
            <p className="text-xs text-muted-foreground">Total Items</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-2xl font-bold text-green-500">{stats.linked}</div>
            <p className="text-xs text-muted-foreground">Linked</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-2xl font-bold text-amber-500">{stats.unlinked}</div>
            <p className="text-xs text-muted-foreground">Needs Curation</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-2xl font-bold text-blue-500">{stats.active}</div>
            <p className="text-xs text-muted-foreground">Active</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-5">
          <div className="flex flex-col gap-4">
            <SearchInput
              placeholder="Search by URL, name, barcode, or master product..."
              onSearch={setSearch}
              className="w-full"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">All Sources</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={filterLinked}
                onChange={(e) => setFilterLinked(e.target.value)}
                className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="all">All Items</option>
                <option value="linked">Linked to Master Product</option>
                <option value="unlinked">Needs Curation</option>
              </select>
              <select
                value={filterActive}
                onChange={(e) => setFilterActive(e.target.value)}
                className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Loading text="Loading scraped items..." />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={Package}
              title={search || filterSource || filterLinked !== "all" ? "No items match your filters" : "No scraped items yet"}
              description={search || filterSource || filterLinked !== "all" ? "Try adjusting your filters." : "Add URLs to start scraping prices."}
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Active</TableHead>
                    <TableHead>Product Info</TableHead>
                    <TableHead className="hidden md:table-cell">Master Product</TableHead>
                    <TableHead className="hidden lg:table-cell">Latest Price</TableHead>
                    <TableHead className="hidden sm:table-cell">Source</TableHead>
                    <TableHead className="w-32">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => {
                    const isHighlighted = highlightId === item.id;
                    
                    return (
                      <TableRow 
                        key={item.id}
                        className={isHighlighted ? "bg-orange-500/10 border-l-4 border-orange-500 animate-pulse" : ""}
                      >
                      <TableCell>
                        <Switch
                          checked={item.is_active}
                          onCheckedChange={() => handleToggleActive(item.id, item.is_active)}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <div className="font-medium text-sm line-clamp-1">
                            {item.raw_name || "No name"}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            {item.quantity_amount && item.quantity_unit && (
                              <Badge variant="outline" className="text-xs">
                                {item.quantity_amount} {item.quantity_unit}
                              </Badge>
                            )}
                            {item.barcode && (
                              <span className="flex items-center gap-1">
                                <Tag className="h-3 w-3" />
                                {item.barcode}
                              </span>
                            )}
                          </div>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-primary hover:underline text-xs max-w-50 truncate"
                          >
                            <ExternalLink className="h-3 w-3 shrink-0" />
                            <span className="truncate">{item.url}</span>
                          </a>
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {item.master_products ? (
                          <div className="space-y-1">
                            <div className="font-medium text-sm flex items-center gap-1">
                              <Link2 className="h-3 w-3 text-green-500" />
                              {item.master_products.name}
                            </div>
                            {item.conversion_factor && item.conversion_factor !== 1 && (
                              <Badge variant="secondary" className="text-xs">
                                ×{item.conversion_factor}
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <Badge variant="outline" className="text-amber-500 border-amber-500">
                            <Link2Off className="h-3 w-3 mr-1" />
                            Not Linked
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {item.latest_price ? (
                          <div className="space-y-1">
                            <div className="font-medium">
                              {formatPrice(item.latest_price)}
                            </div>
                            {item.latest_mrp && item.latest_price < item.latest_mrp && (
                              <div className="text-xs text-muted-foreground line-through">
                                {formatPrice(item.latest_mrp)}
                              </div>
                            )}
                            {item.latest_scraped_at && (
                              <div className="text-xs text-muted-foreground">
                                {formatDateTime(item.latest_scraped_at)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="secondary">{item.sources.name}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openLinkModal(item)}
                            title="Link to Master Product"
                          >
                            <Link2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditModal(item)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(item.id)}
                          >
                            <Trash2 className="h-4 w-4 text-red-400" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create/Edit Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto max-w-[calc(100vw-2rem)] sm:max-w-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>{editingItem ? "Edit Scraped Item" : "Add Scraped Item"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="url">Product URL *</Label>
              <Input
                id="url"
                value={formData.url}
                onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                placeholder="https://chaldal.com/product/..."
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="source_id">Source *</Label>
              <Select
                value={formData.source_id}
                onValueChange={(val) => setFormData({ ...formData, source_id: val })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select source" />
                </SelectTrigger>
                <SelectContent>
                  {sourceOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="raw_name">Product Name (from site)</Label>
              <Input
                id="raw_name"
                value={formData.raw_name}
                onChange={(e) => setFormData({ ...formData, raw_name: e.target.value })}
                placeholder="Product name as shown on site"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="quantity_amount">Quantity</Label>
                <Input
                  id="quantity_amount"
                  type="number"
                  step="0.001"
                  value={formData.quantity_amount}
                  onChange={(e) => setFormData({ ...formData, quantity_amount: e.target.value })}
                  placeholder="5"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quantity_unit">Unit</Label>
                <Input
                  id="quantity_unit"
                  value={formData.quantity_unit}
                  onChange={(e) => setFormData({ ...formData, quantity_unit: e.target.value })}
                  placeholder="kg, gm, L, ml, pcs"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="barcode">Barcode (EAN/GTIN)</Label>
              <Input
                id="barcode"
                value={formData.barcode}
                onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                placeholder="1234567890123"
              />
            </div>

            {/* Master Product Linking Section */}
            <div className="space-y-3 p-4 rounded-lg border border-border bg-muted/20">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Link2 className="h-4 w-4" />
                Master Product Link (Optional)
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="master_product_search">Search Master Products</Label>
                <div className="w-full min-w-0">
                  <SearchInput
                    placeholder="Search by brand, name, or category..."
                    onSearch={setMasterProductSearch}
                  />
                </div>
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="master_product_id">Master Product</Label>
                <Select
                  value={formData.master_product_id}
                  onValueChange={(val) => setFormData({ ...formData, master_product_id: val })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select master product (optional)" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-4rem)]">
                    <SelectItem value="none">-- No Link --</SelectItem>
                    {filteredMasterProductOptions.length > 0 ? (
                      filteredMasterProductOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="max-w-full">
                          <span className="truncate block">{opt.label}</span>
                        </SelectItem>
                      ))
                    ) : (
                      <div className="p-2 text-sm text-muted-foreground">
                        No master products found
                      </div>
                    )}
                  </SelectContent>
                </Select>
              </div>
              {formData.master_product_id && formData.master_product_id !== "none" && (
                <div className="space-y-2">
                  <Label htmlFor="conversion_factor">Conversion Factor</Label>
                  <Input
                    id="conversion_factor"
                    type="number"
                    step="0.000001"
                    value={formData.conversion_factor}
                    onChange={(e) => setFormData({ ...formData, conversion_factor: e.target.value })}
                    placeholder="1.0"
                  />
                  <p className="text-xs text-muted-foreground">
                    E.g., if this is 500gm and master is 1kg, use 0.5
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30">
              <Switch
                checked={formData.is_active}
                onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
              />
              <div className="pl-4">
                <label className="text-sm font-medium text-foreground">
                  {formData.is_active ? "Active" : "Inactive"}
                </label>
                <p className="text-xs text-muted-foreground">
                  {formData.is_active ? "Item will be scraped." : "Item will be skipped."}
                </p>
              </div>
            </div>
            <DialogFooter className="flex-col sm:flex-row gap-2">
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                {saving ? "Saving..." : editingItem ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Link to Master Product Modal */}
      <Dialog open={isLinkModalOpen} onOpenChange={setIsLinkModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto max-w-[calc(100vw-2rem)] sm:max-w-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Link to Master Product</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleLinkSubmit} className="space-y-4">
            {linkingItem && (
              <div className="p-3 rounded-lg bg-muted/30 space-y-1">
                <div className="font-medium text-sm">{linkingItem.raw_name || "Unnamed Item"}</div>
                <div className="text-xs text-muted-foreground truncate">{linkingItem.url}</div>
                {linkingItem.quantity_amount && linkingItem.quantity_unit && (
                  <Badge variant="outline" className="text-xs">
                    {linkingItem.quantity_amount} {linkingItem.quantity_unit}
                  </Badge>
                )}
              </div>
            )}
            <div className="space-y-2 min-w-0">
              <Label htmlFor="link_master_product_search">Search Master Products</Label>
              <div className="w-full min-w-0">
                <SearchInput
                  placeholder="Search by brand, name, or category..."
                  onSearch={setMasterProductSearch}
                />
              </div>
            </div>
            <div className="space-y-2 min-w-0">
              <Label htmlFor="master_product_id">Master Product</Label>
              <Select
                value={linkFormData.master_product_id || "none"}
                onValueChange={(val) => setLinkFormData({ ...linkFormData, master_product_id: val })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select master product (or leave empty to unlink)" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-4rem)]">
                  <SelectItem value="none">-- No Link (Unlink) --</SelectItem>
                  {filteredMasterProductOptions.length > 0 ? (
                    filteredMasterProductOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="max-w-full">
                        <span className="truncate block">{opt.label}</span>
                      </SelectItem>
                    ))
                  ) : (
                    <div className="p-2 text-sm text-muted-foreground">
                      No master products found
                    </div>
                  )}
                </SelectContent>
              </Select>
            </div>
            {linkFormData.master_product_id && linkFormData.master_product_id !== "none" && (
              <div className="space-y-2">
                <Label htmlFor="conversion_factor">Conversion Factor</Label>
                <Input
                  id="conversion_factor"
                  type="number"
                  step="0.000001"
                  value={linkFormData.conversion_factor}
                  onChange={(e) => setLinkFormData({ ...linkFormData, conversion_factor: e.target.value })}
                  placeholder="1"
                />
                <p className="text-xs text-muted-foreground">
                  Multiplier to convert this item&apos;s quantity to master product&apos;s base unit.
                  E.g., if master is kg and this item is 500gm, use 0.5
                </p>
              </div>
            )}
            <DialogFooter className="flex-col sm:flex-row gap-2">
              <Button type="button" variant="outline" onClick={() => setIsLinkModalOpen(false)} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                {saving ? "Saving..." : linkFormData.master_product_id ? "Link" : "Unlink"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
