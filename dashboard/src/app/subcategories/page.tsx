"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Subcategory } from "@/lib";
import type { Category } from "@/lib";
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
import { SearchInput } from "@/components/ui/search-input";
import { Loading } from "@/components/ui/loading";
import { EmptyState } from "@/components/ui/empty-state";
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
import { Plus, Pencil, Trash2, Layers } from "lucide-react";

type SubcategoryWithCategory = Subcategory & {
  categories: Category;
};

export default function SubcategoriesPage() {
  const [subcategories, setSubcategories] = useState<SubcategoryWithCategory[]>([]);
  const [filteredSubcategories, setFilteredSubcategories] = useState<SubcategoryWithCategory[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubcategory, setEditingSubcategory] = useState<SubcategoryWithCategory | null>(null);
  const [formData, setFormData] = useState({ name: "", category_id: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    let filtered = subcategories;

    if (search) {
      filtered = filtered.filter((sub) =>
        sub.name.toLowerCase().includes(search.toLowerCase())
      );
    }

    if (filterCategory) {
      filtered = filtered.filter((sub) => sub.category_id === filterCategory);
    }

    setFilteredSubcategories(filtered);
  }, [subcategories, search, filterCategory]);

  async function fetchData() {
    setLoading(true);

    const [{ data: subs }, { data: cats }] = await Promise.all([
      supabase
        .from("subcategories")
        .select("*, categories(*)")
        .order("name"),
      supabase.from("categories").select("*").order("name"),
    ]);

    setSubcategories((subs as SubcategoryWithCategory[]) || []);
    setCategories(cats || []);
    setLoading(false);
  }

  function openCreateModal() {
    setEditingSubcategory(null);
    setFormData({ name: "", category_id: categories[0]?.id || "" });
    setIsModalOpen(true);
  }

  function openEditModal(subcategory: SubcategoryWithCategory) {
    setEditingSubcategory(subcategory);
    setFormData({
      name: subcategory.name,
      category_id: subcategory.category_id,
    });
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    if (editingSubcategory) {
      await supabase
        .from("subcategories")
        .update(formData)
        .eq("id", editingSubcategory.id);
    } else {
      await supabase.from("subcategories").insert(formData);
    }

    setSaving(false);
    setIsModalOpen(false);
    fetchData();
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this subcategory?")) return;

    const { error } = await supabase.from("subcategories").delete().eq("id", id);
    if (error) {
      alert("Cannot delete subcategory. It may be in use by items.");
      return;
    }
    fetchData();
  }

  const categoryOptions = categories.map((cat) => ({
    value: cat.id,
    label: cat.name,
  }));

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">Subcategories</h1>
          <p className="text-sm text-muted-foreground">
            Manage product subcategories
          </p>
        </div>
        <Button onClick={openCreateModal} disabled={categories.length === 0} size="sm">
          <Plus className="h-4 w-4" />
          Add Subcategory
        </Button>
      </div>

      {categories.length === 0 && !loading && (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={Layers}
              title="Create categories first"
              description="You need to create categories before adding subcategories."
              className="py-12" />
          </CardContent>
        </Card>
      )}

      {categories.length > 0 && (
        <Card>
          <CardHeader className="pb-5">
            <div className="flex flex-col sm:flex-row gap-4">
              <SearchInput
                placeholder="Search subcategories..."
                onSearch={setSearch}
                className="flex-1"
              />
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="flex h-9 w-full sm:w-auto rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:ring-offset-background"
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <Loading text="Loading subcategories..." />
            ) : filteredSubcategories.length === 0 ? (
              <EmptyState
                icon={Layers}
                title={search || filterCategory ? "No subcategories found" : "No subcategories yet"}
                description={search || filterCategory ? "Try different filters." : "Add your first subcategory."}
                className="py-12"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="hidden sm:table-cell">Created</TableHead>
                    <TableHead className="w-20">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSubcategories.map((subcategory) => (
                    <TableRow key={subcategory.id}>
                      <TableCell className="font-medium">
                        {subcategory.name}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {subcategory.categories.name}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-muted-foreground text-sm">
                        {formatDate(subcategory.created_at)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditModal(subcategory)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(subcategory.id)}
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
            <DialogTitle>{editingSubcategory ? "Edit Subcategory" : "Add Subcategory"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Subcategory Name</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., Fresh Fish, Local Rice"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="category_id">Category</Label>
              <Select
                value={formData.category_id}
                onValueChange={(val) => setFormData({ ...formData, category_id: val })}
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
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editingSubcategory ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
