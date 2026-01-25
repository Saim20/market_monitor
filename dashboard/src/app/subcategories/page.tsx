"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Subcategory } from "@/lib";
import type { Category } from "@/lib";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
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
import { Plus, Pencil, Trash2, Loader2, Search, Filter } from "lucide-react";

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
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
            Subcategories
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage product subcategories
          </p>
        </div>
        <Button onClick={openCreateModal} disabled={categories.length === 0} className="w-full sm:w-auto">
          <Plus className="h-4 w-4 mr-2" />
          Add Subcategory
        </Button>
      </div>

      {categories.length === 0 && !loading && (
        <Card>
          <CardContent className="p-6 sm:p-8 text-center text-[var(--muted-foreground)]">
            You need to create categories first before adding subcategories.
          </CardContent>
        </Card>
      )}

      {categories.length > 0 && (
        <Card>
          <CardContent className="p-3 sm:p-4 border-b border-[var(--border)]">
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted-foreground)]" />
                <input
                  type="text"
                  placeholder="Search subcategories..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
                />
              </div>
              <div className="relative">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted-foreground)]" />
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="w-full sm:w-auto pl-10 pr-8 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
          <CardContent className="p-0">
            {loading ? (
              <div className="flex items-center justify-center p-8 sm:p-12">
                <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
              </div>
            ) : filteredSubcategories.length === 0 ? (
              <p className="p-6 sm:p-8 text-center text-[var(--muted-foreground)]">
                {search || filterCategory
                  ? "No subcategories match your filters."
                  : "No subcategories yet."}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="hidden sm:table-cell">Created</TableHead>
                    <TableHead className="w-20 sm:w-24">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSubcategories.map((subcategory) => (
                    <TableRow key={subcategory.id}>
                      <TableCell className="font-medium">
                        {subcategory.name}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {subcategory.categories.name}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{formatDate(subcategory.created_at)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-0.5 sm:gap-1">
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
        title={editingSubcategory ? "Edit Subcategory" : "Add Subcategory"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Subcategory Name"
            id="name"
            value={formData.name}
            onChange={(e) =>
              setFormData({ ...formData, name: e.target.value })
            }
            placeholder="e.g., Rice"
            required
          />
          <Select
            label="Category"
            id="category_id"
            value={formData.category_id}
            onChange={(e) =>
              setFormData({ ...formData, category_id: e.target.value })
            }
            options={categoryOptions}
            placeholder="Select a category"
            required
          />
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
              {editingSubcategory ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
