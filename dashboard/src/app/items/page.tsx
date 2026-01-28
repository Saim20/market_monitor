"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Subcategory } from "@/lib";
import type { Category } from "@/lib";
import type { Brand } from "@/lib";
import type { Source } from "@/lib";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatDate } from "@/lib/utils";
import { Plus, Pencil, Trash2, Package, ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { Loading } from "@/components/ui/loading";

type ItemWithRelations = {
  id: string;
  url: string;
  variety: string | null;
  processing: string | null;
  origin: string | null;
  source_id: string;
  brand_id: string;
  subcategory_id: string;
  is_active: boolean;
  created_at: string;
  sources: Source;
  brands: Brand;
  subcategories: Subcategory & { categories: Category };
};

type SubcategoryWithCategory = Subcategory & { categories: Category };

export default function ItemsPage() {
  const [items, setItems] = useState<ItemWithRelations[]>([]);
  const [filteredItems, setFilteredItems] = useState<ItemWithRelations[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<SubcategoryWithCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterSource, setFilterSource] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterActive, setFilterActive] = useState<string>("all");
  const [filterOrigin, setFilterOrigin] = useState<string>("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItemWithRelations | null>(null);
  const [formData, setFormData] = useState({
    url: "",
    variety: "",
    processing: "",
    origin: "local",
    source_id: "",
    brand_id: "",
    subcategory_id: "",
    is_active: true,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    let filtered = items;

    if (search) {
      filtered = filtered.filter(
        (item) =>
          item.url.toLowerCase().includes(search.toLowerCase()) ||
          item.variety?.toLowerCase().includes(search.toLowerCase()) ||
          item.processing?.toLowerCase().includes(search.toLowerCase()) ||
          item.brands.name.toLowerCase().includes(search.toLowerCase())
      );
    }

    if (filterSource) {
      filtered = filtered.filter((item) => item.source_id === filterSource);
    }

    if (filterCategory) {
      filtered = filtered.filter(
        (item) => item.subcategories.categories.id === filterCategory
      );
    }

    if (filterActive !== "all") {
      filtered = filtered.filter(
        (item) => item.is_active === (filterActive === "active")
      );
    }

    if (filterOrigin !== "all") {
      filtered = filtered.filter(
        (item) => item.origin === filterOrigin
      );
    }

    setFilteredItems(filtered);
  }, [items, search, filterSource, filterCategory, filterActive, filterOrigin]);

  async function fetchData() {
    setLoading(true);

    const [
      { data: itemsData },
      { data: sourcesData },
      { data: brandsData },
      { data: categoriesData },
      { data: subcategoriesData },
    ] = await Promise.all([
      supabase
        .from("items")
        .select("*, sources(*), brands(*), subcategories(*, categories(*))")
        .order("created_at", { ascending: false }),
      supabase.from("sources").select("*").order("name"),
      supabase.from("brands").select("*").order("name"),
      supabase.from("categories").select("*").order("name"),
      supabase.from("subcategories").select("*, categories(*)").order("name"),
    ]);

    setItems((itemsData as ItemWithRelations[]) || []);
    setSources(sourcesData || []);
    setBrands(brandsData || []);
    setCategories(categoriesData || []);
    setSubcategories((subcategoriesData as SubcategoryWithCategory[]) || []);
    setLoading(false);
  }

  function openCreateModal() {
    setEditingItem(null);
    setFormData({
      url: "",
      variety: "",
      processing: "",
      origin: "local",
      source_id: sources[0]?.id || "",
      brand_id: brands[0]?.id || "",
      subcategory_id: subcategories[0]?.id || "",
      is_active: true,
    });
    setIsModalOpen(true);
  }

  function openEditModal(item: ItemWithRelations) {
    setEditingItem(item);
    setFormData({
      url: item.url,
      variety: item.variety || "",
      processing: item.processing || "",
      origin: item.origin || "local",
      source_id: item.source_id,
      brand_id: item.brand_id,
      subcategory_id: item.subcategory_id,
      is_active: item.is_active,
    });
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    const data = {
      ...formData,
      variety: formData.variety || null,
      processing: formData.processing || null,
    };

    if (editingItem) {
      await supabase.from("items").update(data).eq("id", editingItem.id);
    } else {
      await supabase.from("items").insert(data);
    }

    setSaving(false);
    setIsModalOpen(false);
    fetchData();
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this item?")) return;

    const { error } = await supabase.from("items").delete().eq("id", id);
    if (error) {
      alert("Cannot delete item. It may have price entries.");
      return;
    }
    fetchData();
  }

  async function handleToggleActive(id: string, currentStatus: boolean) {
    await supabase.from("items").update({ is_active: !currentStatus }).eq("id", id);
    setItems(
      items.map((item) =>
        item.id === id ? { ...item, is_active: !currentStatus } : item
      )
    );
  }

  const sourceOptions = sources.map((s) => ({ value: s.id, label: s.name }));
  const brandOptions = brands.map((b) => ({ value: b.id, label: b.name }));
  const subcategoryOptions = subcategories.map((s) => ({
    value: s.id,
    label: `${s.categories.name} → ${s.name}`,
  }));

  const canCreate = sources.length > 0 && brands.length > 0 && subcategories.length > 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">Items</h1>
          <p className="text-sm text-muted-foreground">
            Manage products to scrape across all sources
          </p>
        </div>
        <Button onClick={openCreateModal} disabled={!canCreate} size="sm">
          <Plus className="h-4 w-4" />
          Add Item
        </Button>
      </div>

      {!canCreate && !loading && (
        <Card>
          <CardContent>
            <EmptyState
              icon={Package}
              title="Setup Required"
              description="You need to create sources, brands, and subcategories before adding items."
              className="py-12"
            />
          </CardContent>
        </Card>
      )}

      {canCreate && (
        <Card>
          <CardHeader className="pb-5">
            <div className="flex flex-col gap-4">
              <SearchInput
                placeholder="Search items..."
                onSearch={setSearch}
                className="w-full"
              />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={filterSource}
                  onChange={(e) => setFilterSource(e.target.value)}
                  className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:ring-offset-background"
                >
                  <option value="">All Sources</option>
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:ring-offset-background"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterOrigin}
                  onChange={(e) => setFilterOrigin(e.target.value)}
                  className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:ring-offset-background"
                >
                  <option value="all">All Origins</option>
                  <option value="local">Local</option>
                  <option value="foreign">Foreign</option>
                </select>
                <select
                  value={filterActive}
                  onChange={(e) => setFilterActive(e.target.value)}
                  className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:ring-offset-background"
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
              <Loading text="Loading items..." />
            ) : filteredItems.length === 0 ? (
              <EmptyState
                icon={Package}
                title={search || filterSource || filterCategory || filterActive !== "all" ? "No items match your filters" : "No items yet"}
                description={search || filterSource || filterCategory || filterActive !== "all" ? "Try adjusting your filters." : "Add your first item to get started."}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Active</TableHead>
                    <TableHead>Brand / Variety</TableHead>
                    <TableHead className="hidden lg:table-cell">Processing</TableHead>
                    <TableHead className="hidden xl:table-cell">Origin</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead className="hidden sm:table-cell">Source</TableHead>
                    <TableHead className="hidden 2xl:table-cell">URL</TableHead>
                    <TableHead className="w-20">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Switch
                          checked={item.is_active}
                          onCheckedChange={() =>
                            handleToggleActive(item.id, item.is_active)
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <div>
                          <span className="font-medium">{item.brands.name}</span>
                          {item.variety && (
                            <span className="text-muted-foreground"> ({item.variety})</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {item.processing ? (
                          <Badge variant="secondary">{item.processing}</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden xl:table-cell">
                        <Badge
                          variant={item.origin === "local" ? "default" : "secondary"}
                          className={item.origin === "local" ? "bg-green-600" : "bg-blue-600"}
                        >
                          {item.origin === "local" ? "Local" : "Foreign"}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <span className="text-muted-foreground text-sm">
                          {item.subcategories.categories.name} → {item.subcategories.name}
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="secondary">{item.sources.name}</Badge>
                      </TableCell>
                      <TableCell className="hidden 2xl:table-cell">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-primary hover:underline text-sm truncate max-w-[180px]"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="truncate">{item.url}</span>
                        </a>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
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
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingItem ? "Edit Item" : "Add Item"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="url">Product URL</Label>
              <Input
                id="url"
                value={formData.url}
                onChange={(e) =>
                  setFormData({ ...formData, url: e.target.value })
                }
                placeholder="https://chaldal.com/product/..."
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="source_id">Source</Label>
              <Select
                value={formData.source_id}
                onValueChange={(val) =>
                  setFormData({ ...formData, source_id: val })
                }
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
              <Label htmlFor="brand_id">Brand</Label>
              <Select
                value={formData.brand_id}
                onValueChange={(val) =>
                  setFormData({ ...formData, brand_id: val })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select brand" />
                </SelectTrigger>
                <SelectContent>
                  {brandOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subcategory_id">Subcategory</Label>
              <Select
                value={formData.subcategory_id}
                onValueChange={(val) =>
                  setFormData({ ...formData, subcategory_id: val })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select subcategory" />
                </SelectTrigger>
                <SelectContent>
                  {subcategoryOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="variety">Variety (optional)</Label>
              <Input
                id="variety"
                value={formData.variety}
                onChange={(e) =>
                  setFormData({ ...formData, variety: e.target.value })
                }
                placeholder="e.g., Hilsa, Rohu, Miniket"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="processing">Processing (optional)</Label>
              <Input
                id="processing"
                value={formData.processing}
                onChange={(e) =>
                  setFormData({ ...formData, processing: e.target.value })
                }
                placeholder="e.g., Cut, Whole, Filleted"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="origin">Origin</Label>
              <Select
                value={formData.origin}
                onValueChange={(val) =>
                  setFormData({ ...formData, origin: val })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select origin" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="local">Local (Bangladesh-produced)</SelectItem>
                  <SelectItem value="foreign">Foreign (Imported)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30">
              <Switch
                checked={formData.is_active}
                onCheckedChange={(checked) =>
                  setFormData({ ...formData, is_active: checked })
                }
              />
              <div className="pl-4">
                <label className="text-sm font-medium text-foreground">
                  {formData.is_active ? "Active" : "Inactive"}
                </label>
                <p className="text-xs text-muted-foreground">
                  {formData.is_active
                    ? "Item will be included in scraping."
                    : "Item will be excluded from scraping."}
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editingItem ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
