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
  subcategories: { name: string; categories: { name: string } };
};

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
            subcategories (name, categories (name))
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
    setIsModalOpen(true);
  }

  function openLinkModal(item: ScrapedItemWithRelations) {
    setLinkingItem(item);
    setLinkFormData({
      master_product_id: item.master_product_id || "",
      conversion_factor: item.conversion_factor?.toString() || "1",
    });
    setMasterProductSearch("");
    setIsLinkModalOpen(true);
  }

  async function handleSave() {
    if (!formData.url || !formData.source_id) {
      alert("URL and Source are required");
      return;
    }

    setSaving(true);
    try {
      const payload: any = {
        url: formData.url,
        raw_name: formData.raw_name || null,
        barcode: formData.barcode || null,
        quantity_amount: formData.quantity_amount ? parseFloat(formData.quantity_amount) : null,
        quantity_unit: formData.quantity_unit || null,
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
      alert(error.message || "Failed to save item");
    } finally {
      setSaving(false);
    }
  }

  async function handleLink() {
    if (!linkingItem || !linkFormData.master_product_id) {
      alert("Please select a master product");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("scraped_items")
        .update({
          master_product_id: linkFormData.master_product_id,
          conversion_factor: parseFloat(linkFormData.conversion_factor),
        })
        .eq("id", linkingItem.id);

      if (error) throw error;

      await loadData();
      setIsLinkModalOpen(false);
    } catch (error: any) {
      console.error("Error linking item:", error);
      alert(error.message || "Failed to link item");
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

  const filteredMasterProducts = masterProductSearch
    ? masterProducts.filter((mp) =>
        mp.name.toLowerCase().includes(masterProductSearch.toLowerCase()) ||
        mp.brands.name.toLowerCase().includes(masterProductSearch.toLowerCase())
      )
    : masterProducts;

  const linkedCount = items.filter((item) => item.master_product_id).length;
  const unlinkedCount = items.filter((item) => !item.master_product_id).length;
  const activeCount = items.filter((item) => item.is_active).length;
  const inactiveCount = items.filter((item) => !item.is_active).length;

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
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4 mr-2" />
          Add Item
        </Button>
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
                            {item.conversion_factor && item.conversion_factor !== 1 && (
                              <div className="text-xs text-muted-foreground">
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
                <Input
                  id="quantity_unit"
                  value={formData.quantity_unit}
                  onChange={(e) => setFormData({ ...formData, quantity_unit: e.target.value })}
                  placeholder="kg, L, pcs, etc."
                />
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
              <Select
                value={formData.master_product_id}
                onValueChange={(value) => setFormData({ ...formData, master_product_id: value })}
              >
                <SelectTrigger id="master_product">
                  <SelectValue placeholder="Select master product" />
                </SelectTrigger>
                <SelectContent>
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
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
                  Multiplier to convert to master product base unit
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
                  placeholder="Search by name or brand..."
                />
              </div>
              <div>
                <Label htmlFor="link_master_product">Master Product *</Label>
                <Select
                  value={linkFormData.master_product_id}
                  onValueChange={(value) =>
                    setLinkFormData({ ...linkFormData, master_product_id: value })
                  }
                >
                  <SelectTrigger id="link_master_product">
                    <SelectValue placeholder="Select master product" />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredMasterProducts.map((mp) => (
                      <SelectItem key={mp.id} value={mp.id}>
                        <div>
                          <div>{mp.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {mp.brands.name}
                            {mp.variety && ` • ${mp.variety}`}
                            {mp.processing && ` • ${mp.processing}`}
                            {` • ${mp.base_quantity} ${mp.base_unit}`}
                          </div>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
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
                  Multiplier to convert scraped quantity to master product base unit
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
    </div>
  );
}
