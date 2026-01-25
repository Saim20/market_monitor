"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Brand } from "@/lib";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { Plus, Pencil, Trash2, Loader2, Search } from "lucide-react";

export default function BrandsPage() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [filteredBrands, setFilteredBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [formData, setFormData] = useState({ name: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchBrands();
  }, []);

  useEffect(() => {
    const filtered = brands.filter((brand) =>
      brand.name.toLowerCase().includes(search.toLowerCase())
    );
    setFilteredBrands(filtered);
  }, [brands, search]);

  async function fetchBrands() {
    setLoading(true);
    const { data } = await supabase.from("brands").select("*").order("name");
    setBrands(data || []);
    setLoading(false);
  }

  function openCreateModal() {
    setEditingBrand(null);
    setFormData({ name: "" });
    setIsModalOpen(true);
  }

  function openEditModal(brand: Brand) {
    setEditingBrand(brand);
    setFormData({ name: brand.name });
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    if (editingBrand) {
      await supabase
        .from("brands")
        .update(formData)
        .eq("id", editingBrand.id);
    } else {
      await supabase.from("brands").insert(formData);
    }

    setSaving(false);
    setIsModalOpen(false);
    fetchBrands();
  }

  async function handleDelete(id: string, name: string) {
    if (name === "Unbranded") {
      alert("Cannot delete the default 'Unbranded' brand.");
      return;
    }
    if (!confirm("Are you sure you want to delete this brand?")) return;
    
    const { error } = await supabase.from("brands").delete().eq("id", id);
    if (error) {
      alert("Cannot delete brand. It may be in use by items.");
      return;
    }
    fetchBrands();
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
            Brands
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage product brands
          </p>
        </div>
        <Button onClick={openCreateModal} className="w-full sm:w-auto">
          <Plus className="h-4 w-4 mr-2" />
          Add Brand
        </Button>
      </div>

      <Card>
        <CardContent className="p-3 sm:p-4 border-b border-[var(--border)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted-foreground)]" />
            <input
              type="text"
              placeholder="Search brands..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
            />
          </div>
        </CardContent>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center p-8 sm:p-12">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
            </div>
          ) : filteredBrands.length === 0 ? (
            <p className="p-6 sm:p-8 text-center text-[var(--muted-foreground)]">
              {search ? "No brands match your search." : "No brands yet."}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBrands.map((brand) => (
                  <TableRow key={brand.id}>
                    <TableCell className="font-medium">{brand.name}</TableCell>
                    <TableCell>{formatDate(brand.created_at)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-0.5 sm:gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditModal(brand)}
                          disabled={brand.name === "Unbranded"}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(brand.id, brand.name)}
                          disabled={brand.name === "Unbranded"}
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

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingBrand ? "Edit Brand" : "Add Brand"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Brand Name"
            id="name"
            value={formData.name}
            onChange={(e) => setFormData({ name: e.target.value })}
            placeholder="e.g., Rupchanda"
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
              {editingBrand ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
