"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Subcategory } from "@/lib";
import type { Category } from "@/lib";
import type { Brand } from "@/lib";
import type { Source } from "@/lib";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { Toggle } from "@/components/ui/toggle";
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
import { Plus, Pencil, Trash2, Loader2, Search, Filter, ExternalLink } from "lucide-react";

type ItemWithRelations = {
  id: string;
  url: string;
  variety: string | null;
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
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItemWithRelations | null>(null);
  const [formData, setFormData] = useState({
    url: "",
    variety: "",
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

    setFilteredItems(filtered);
  }, [items, search, filterSource, filterCategory, filterActive]);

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
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">Items</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage products to scrape
          </p>
        </div>
        <Button onClick={openCreateModal} disabled={!canCreate} className="w-full sm:w-auto">
          <Plus className="h-4 w-4 mr-2" />
          Add Item
        </Button>
      </div>

      {!canCreate && !loading && (
        <Card>
          <CardContent className="p-6 sm:p-8 text-center text-[var(--muted-foreground)]">
            You need to create sources, brands, and subcategories before adding items.
          </CardContent>
        </Card>
      )}

      {canCreate && (
        <Card>
          <CardContent className="p-3 sm:p-4 border-b border-[var(--border)]">
            <div className="flex flex-col gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted-foreground)]" />
                <input
                  type="text"
                  placeholder="Search items..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
                />
              </div>
              <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3">
                <select
                  value={filterSource}
                  onChange={(e) => setFilterSource(e.target.value)}
                  className="w-full sm:w-auto px-3 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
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
                  className="w-full sm:w-auto px-3 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterActive}
                  onChange={(e) => setFilterActive(e.target.value)}
                  className="w-full sm:w-auto col-span-2 sm:col-span-1 px-3 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          </CardContent>
          <CardContent className="p-0">
            {loading ? (
              <div className="flex items-center justify-center p-8 sm:p-12">
                <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
              </div>
            ) : filteredItems.length === 0 ? (
              <p className="p-6 sm:p-8 text-center text-[var(--muted-foreground)]">
                {search || filterSource || filterCategory || filterActive !== "all"
                  ? "No items match your filters."
                  : "No items yet."}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-14">Active</TableHead>
                    <TableHead>Brand / Variety</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead className="hidden sm:table-cell">Source</TableHead>
                    <TableHead className="hidden lg:table-cell">URL</TableHead>
                    <TableHead className="hidden xl:table-cell">Created</TableHead>
                    <TableHead className="w-20 sm:w-24">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Toggle
                          checked={item.is_active}
                          onChange={() =>
                            handleToggleActive(item.id, item.is_active)
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <div>
                          <span className="font-medium">{item.brands.name}</span>
                          {item.variety && (
                            <span className="text-[var(--muted-foreground)]">
                              {" "}
                              ({item.variety})
                            </span>
                          )}
                          <div className="md:hidden text-xs text-[var(--muted-foreground)] mt-0.5">
                            {item.subcategories.categories.name} → {item.subcategories.name}
                          </div>
                          <div className="sm:hidden text-xs mt-0.5">
                            <Badge variant="outline" className="text-xs">{item.sources.name}</Badge>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div className="text-sm">
                          <span className="text-[var(--muted-foreground)]">
                            {item.subcategories.categories.name}
                          </span>
                          <span className="mx-1">→</span>
                          <span>{item.subcategories.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="outline">{item.sources.name}</Badge>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-[var(--primary)] hover:underline text-sm truncate max-w-[200px]"
                        >
                          <ExternalLink className="h-3 w-3 flex-shrink-0" />
                          <span className="truncate">{item.url}</span>
                        </a>
                      </TableCell>
                      <TableCell className="hidden xl:table-cell">{formatDate(item.created_at)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-0.5 sm:gap-1">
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
                            <Trash2 className="h-4 w-4 text-[var(--destructive)]" />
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

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingItem ? "Edit Item" : "Add Item"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Product URL"
            id="url"
            value={formData.url}
            onChange={(e) =>
              setFormData({ ...formData, url: e.target.value })
            }
            placeholder="https://chaldal.com/product/..."
            required
          />
          <Select
            label="Source"
            id="source_id"
            value={formData.source_id}
            onChange={(e) =>
              setFormData({ ...formData, source_id: e.target.value })
            }
            options={sourceOptions}
            required
          />
          <Select
            label="Brand"
            id="brand_id"
            value={formData.brand_id}
            onChange={(e) =>
              setFormData({ ...formData, brand_id: e.target.value })
            }
            options={brandOptions}
            required
          />
          <Select
            label="Subcategory"
            id="subcategory_id"
            value={formData.subcategory_id}
            onChange={(e) =>
              setFormData({ ...formData, subcategory_id: e.target.value })
            }
            options={subcategoryOptions}
            required
          />
          <Input
            label="Variety (optional)"
            id="variety"
            value={formData.variety}
            onChange={(e) =>
              setFormData({ ...formData, variety: e.target.value })
            }
            placeholder="e.g., Miniket, Red, Brown"
          />
          <div className="flex items-center gap-3">
            <Toggle
              checked={formData.is_active}
              onChange={(checked) =>
                setFormData({ ...formData, is_active: checked })
              }
            />
            <label className="text-sm text-[var(--foreground)]">
              Active (will be scraped)
            </label>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsModalOpen(false)}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="w-full sm:w-auto">
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingItem ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
