"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Brand, Subcategory, Category } from "@/lib";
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
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Trash2, Box, Tag, Link2 } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { Loading } from "@/components/ui/loading";

type BaseUnitType = "kg" | "L" | "pcs" | "dozen" | "unit";

type MasterProductWithRelations = {
  id: string;
  name: string;
  brand_id: string;
  subcategory_id: string;
  variety: string | null;
  processing: string | null;
  origin: string;
  base_unit: BaseUnitType;
  base_quantity: number | null;
  variant_label: string | null;
  barcode: string | null;
  created_at: string;
  brands: Brand;
  subcategories: Subcategory & { categories: Category };
};

type SubcategoryWithCategory = Subcategory & { categories: Category };

export default function MasterProductsPage() {
  const [products, setProducts] = useState<MasterProductWithRelations[]>([]);
  const [filteredProducts, setFilteredProducts] = useState<MasterProductWithRelations[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<SubcategoryWithCategory[]>([]);
  const [linkedItemCounts, setLinkedItemCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterBrand, setFilterBrand] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterOrigin, setFilterOrigin] = useState<string>("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<MasterProductWithRelations | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    brand_id: "",
    category_id: "",
    subcategory_id: "",
    variety: "",
    processing: "",
    origin: "local",
    base_unit: "kg" as BaseUnitType,
    base_quantity: "",
    variant_label: "",
    barcode: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    let filtered = products;

    if (search) {
      filtered = filtered.filter(
        (product) =>
          product.name.toLowerCase().includes(search.toLowerCase()) ||
          product.variety?.toLowerCase().includes(search.toLowerCase()) ||
          product.brands.name.toLowerCase().includes(search.toLowerCase()) ||
          product.barcode?.toLowerCase().includes(search.toLowerCase())
      );
    }

    if (filterBrand) {
      filtered = filtered.filter((product) => product.brand_id === filterBrand);
    }

    if (filterCategory) {
      filtered = filtered.filter(
        (product) => product.subcategories.categories.id === filterCategory
      );
    }

    if (filterOrigin !== "all") {
      filtered = filtered.filter((product) => product.origin === filterOrigin);
    }

    setFilteredProducts(filtered);
  }, [products, search, filterBrand, filterCategory, filterOrigin]);

  async function fetchData() {
    setLoading(true);

    const [
      { data: productsData },
      { data: brandsData },
      { data: categoriesData },
      { data: subcategoriesData },
      { data: linkedCounts },
    ] = await Promise.all([
      supabase
        .from("master_products")
        .select("*, brands(*), subcategories(*, categories(*))")
        .order("name"),
      supabase.from("brands").select("*").order("name"),
      supabase.from("categories").select("*").order("name"),
      supabase.from("subcategories").select("*, categories(*)").order("name"),
      supabase
        .from("scraped_items")
        .select("master_product_id")
        .not("master_product_id", "is", null),
    ]);

    setProducts((productsData as MasterProductWithRelations[]) || []);
    setBrands(brandsData || []);
    setCategories(categoriesData || []);
    setSubcategories((subcategoriesData as SubcategoryWithCategory[]) || []);

    // Count linked items per master product
    const counts: Record<string, number> = {};
    (linkedCounts || []).forEach((item) => {
      if (item.master_product_id) {
        counts[item.master_product_id] = (counts[item.master_product_id] || 0) + 1;
      }
    });
    setLinkedItemCounts(counts);

    setLoading(false);
  }

  function openCreateModal() {
    setEditingProduct(null);
    setFormData({
      name: "",
      brand_id: brands[0]?.id || "",
      category_id: categories[0]?.id || "",
      subcategory_id: subcategories[0]?.id || "",
      variety: "",
      processing: "",
      origin: "local",
      base_unit: "kg",
      base_quantity: "",
      variant_label: "",
      barcode: "",
    });
    setIsModalOpen(true);
  }

  function openEditModal(product: MasterProductWithRelations) {
    setEditingProduct(product);
    setFormData({
      name: product.name,
      brand_id: product.brand_id,
      category_id: product.subcategories.categories.id,
      subcategory_id: product.subcategory_id,
      variety: product.variety || "",
      processing: product.processing || "",
      origin: product.origin,
      base_unit: product.base_unit,
      base_quantity: product.base_quantity?.toString() || "",
      variant_label: product.variant_label || "",
      barcode: product.barcode || "",
    });
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    
    // Validate required fields
    if (!formData.name || !formData.name.trim()) {
      alert("Product name is required");
      return;
    }
    
    if (!formData.brand_id) {
      alert("Brand is required");
      return;
    }
    
    if (!formData.category_id) {
      alert("Category is required");
      return;
    }
    
    if (!formData.subcategory_id) {
      alert("Subcategory is required");
      return;
    }
    
    if (!formData.base_quantity || parseFloat(formData.base_quantity) <= 0) {
      alert("Base quantity must be a positive number");
      return;
    }
    
    setSaving(true);

    const data = {
      name: formData.name.trim(),
      brand_id: formData.brand_id,
      subcategory_id: formData.subcategory_id,
      variety: formData.variety?.trim() || null,
      processing: formData.processing?.trim() || null,
      origin: formData.origin,
      base_unit: formData.base_unit,
      base_quantity: parseFloat(formData.base_quantity),
      variant_label: formData.variant_label?.trim() || null,
      barcode: formData.barcode?.trim() || null,
    };

    try {
      let error;
      if (editingProduct) {
        ({ error } = await supabase.from("master_products").update(data).eq("id", editingProduct.id));
      } else {
        ({ error } = await supabase.from("master_products").insert(data));
      }
      
      if (error) throw error;

      setIsModalOpen(false);
      fetchData();
    } catch (error: any) {
      console.error("Error saving product:", error);
      alert(`Failed to save product: ${error.message || "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const linkedCount = linkedItemCounts[id] || 0;
    if (linkedCount > 0) {
      alert(`Cannot delete: ${linkedCount} scraped item(s) are linked to this master product. Unlink them first.`);
      return;
    }

    if (!confirm("Are you sure you want to delete this master product?")) return;

    const { error } = await supabase.from("master_products").delete().eq("id", id);
    if (error) {
      alert("Cannot delete master product: " + error.message);
      return;
    }
    fetchData();
  }

  const brandOptions = brands.map((b) => ({ value: b.id, label: b.name }));
  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));
  
  // Filter subcategories by selected category
  const filteredSubcategoriesForForm = formData.category_id
    ? subcategories.filter((s) => s.categories.id === formData.category_id)
    : subcategories;
    
  const subcategoryOptions = filteredSubcategoriesForForm.map((s) => ({
    value: s.id,
    label: s.name,
  }));

  const canCreate = brands.length > 0 && subcategories.length > 0;

  const baseUnitOptions: { value: BaseUnitType; label: string }[] = [
    { value: "kg", label: "Kilogram (kg)" },
    { value: "L", label: "Liter (L)" },
    { value: "pcs", label: "Pieces (pcs)" },
    { value: "dozen", label: "Dozen" },
    { value: "unit", label: "Unit" },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">Master Products</h1>
          <p className="text-sm text-muted-foreground">
            Define canonical products for cross-source price tracking
          </p>
        </div>
        <Button onClick={openCreateModal} disabled={!canCreate} size="sm">
          <Plus className="h-4 w-4" />
          Add Master Product
        </Button>
      </div>

      {!canCreate && !loading && (
        <Card>
          <CardContent>
            <EmptyState
              icon={Box}
              title="Setup Required"
              description="You need to create brands and subcategories before adding master products."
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
                placeholder="Search by name, brand, variety, or barcode..."
                onSearch={setSearch}
                className="w-full"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={filterBrand}
                  onChange={(e) => setFilterBrand(e.target.value)}
                  className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">All Brands</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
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
                  className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All Origins</option>
                  <option value="local">Local</option>
                  <option value="foreign">Foreign</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Loading text="Loading master products..." />
            ) : filteredProducts.length === 0 ? (
              <EmptyState
                icon={Box}
                title={search || filterBrand || filterCategory ? "No products match your filters" : "No master products yet"}
                description={search || filterBrand || filterCategory ? "Try adjusting your filters." : "Create master products to track prices across sources."}
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Product Name</TableHead>
                      <TableHead className="hidden md:table-cell">Brand</TableHead>
                      <TableHead className="hidden lg:table-cell">Category</TableHead>
                      <TableHead className="hidden sm:table-cell">Packaging</TableHead>
                      <TableHead className="hidden xl:table-cell">Origin</TableHead>
                      <TableHead className="hidden md:table-cell">Linked</TableHead>
                      <TableHead className="w-24">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProducts.map((product) => (
                      <TableRow key={product.id}>
                        <TableCell>
                          <div className="space-y-1">
                            <div className="font-medium">{product.name}</div>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              {product.variety && (
                                <Badge variant="outline" className="text-xs">
                                  {product.variety}
                                </Badge>
                              )}
                              {product.processing && (
                                <Badge variant="secondary" className="text-xs">
                                  {product.processing}
                                </Badge>
                              )}
                            </div>
                            {product.barcode && (
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Tag className="h-3 w-3" />
                                {product.barcode}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {product.brands.name}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <span className="text-muted-foreground text-sm">
                            {product.subcategories.categories.name} → {product.subcategories.name}
                          </span>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <Badge variant="outline">
                            {product.base_quantity} {product.base_unit}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">
                          <Badge
                            variant={product.origin === "local" ? "default" : "secondary"}
                            className={product.origin === "local" ? "bg-green-600" : "bg-blue-600"}
                          >
                            {product.origin === "local" ? "Local" : "Foreign"}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <div className="flex items-center gap-1 text-sm">
                            <Link2 className="h-3 w-3 text-muted-foreground" />
                            <span className={linkedItemCounts[product.id] ? "text-green-500" : "text-muted-foreground"}>
                              {linkedItemCounts[product.id] || 0} items
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openEditModal(product)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(product.id)}
                            >
                              <Trash2 className="h-4 w-4 text-red-400" />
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
      )}

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingProduct ? "Edit Master Product" : "Add Master Product"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Product Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., ACI Pure Miniket Rice 5kg"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="brand_id">Brand *</Label>
                <Select
                  value={formData.brand_id}
                  onValueChange={(val) => setFormData({ ...formData, brand_id: val })}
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
                <Label htmlFor="category_id">Category *</Label>
                <Select
                  value={formData.category_id}
                  onValueChange={(val) => {
                    setFormData({ ...formData, category_id: val, subcategory_id: "" });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categoryOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subcategory_id">Subcategory *</Label>
              <Select
                value={formData.subcategory_id}
                onValueChange={(val) => setFormData({ ...formData, subcategory_id: val })}
                disabled={!formData.category_id}
              >
                <SelectTrigger>
                  <SelectValue placeholder={formData.category_id ? "Select subcategory" : "Select a category first"} />
                </SelectTrigger>
                <SelectContent>
                  {subcategoryOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formData.category_id && subcategoryOptions.length === 0 && (
                <p className="text-xs text-amber-600">
                  No subcategories found for this category. Create one first.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="variety">Variety</Label>
                <Input
                  id="variety"
                  value={formData.variety}
                  onChange={(e) => setFormData({ ...formData, variety: e.target.value })}
                  placeholder="e.g., Miniket, Basmati, Hilsa"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="processing">Processing</Label>
                <Input
                  id="processing"
                  value={formData.processing}
                  onChange={(e) => setFormData({ ...formData, processing: e.target.value })}
                  placeholder="e.g., Cut, Whole, Filleted"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="base_quantity">Quantity *</Label>
                <Input
                  id="base_quantity"
                  type="number"
                  step="0.001"
                  value={formData.base_quantity}
                  onChange={(e) => setFormData({ ...formData, base_quantity: e.target.value })}
                  placeholder="5"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="base_unit">Unit *</Label>
                <Select
                  value={formData.base_unit}
                  onValueChange={(val) => setFormData({ ...formData, base_unit: val as BaseUnitType })}
                >
                  <SelectTrigger>
                    <SelectValue />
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
              <div className="space-y-2">
                <Label htmlFor="origin">Origin *</Label>
                <Select
                  value={formData.origin}
                  onValueChange={(val) => setFormData({ ...formData, origin: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="local">Local</SelectItem>
                    <SelectItem value="foreign">Foreign</SelectItem>
                  </SelectContent>
                </Select>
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
              <p className="text-xs text-muted-foreground">
                Golden key for automatic cross-source matching
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="variant_label">Variant Label</Label>
              <Input
                id="variant_label"
                value={formData.variant_label}
                onChange={(e) => setFormData({ ...formData, variant_label: e.target.value })}
                placeholder="e.g., Premium Pack, Economy"
              />
              <p className="text-xs text-muted-foreground">
                Escape hatch for edge cases
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editingProduct ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
