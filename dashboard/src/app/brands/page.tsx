"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Brand } from "@/lib";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { formatDate } from "@/lib/utils";
import { Plus, Pencil, Trash2, Tags } from "lucide-react";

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
      alert("Cannot delete the 'Unbranded' brand as it's used for generic products.");
      return;
    }
    if (!confirm("Are you sure you want to delete this brand?")) return;
    const { error } = await supabase.from("brands").delete().eq("id", id);
    if (error) {
      alert("Cannot delete brand. It may have items associated with it.");
      return;
    }
    fetchBrands();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">Brands</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage product brands
          </p>
        </div>
        <Button onClick={openCreateModal} size="sm">
          <Plus className="h-4 w-4" />
          Add Brand
        </Button>
      </div>

      <Card>
          <CardHeader className="pb-5">
          <SearchInput
            placeholder="Search brands..."
            onSearch={setSearch}
          />
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <Loading text="Loading brands..." />
          ) : filteredBrands.length === 0 ? (
            <EmptyState
              icon={Tags}
              title={search ? "No brands found" : "No brands yet"}
              description={search ? "Try a different search term." : "Add your first brand to get started."}
              className="py-12"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden sm:table-cell">Created</TableHead>
                  <TableHead className="w-20">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBrands.map((brand) => (
                  <TableRow key={brand.id}>
                    <TableCell className="font-medium">{brand.name}</TableCell>
                    <TableCell className="hidden sm:table-cell text-muted-foreground text-sm">
                      {formatDate(brand.created_at)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditModal(brand)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(brand.id, brand.name)}
                          disabled={brand.name === "Unbranded"}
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

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingBrand ? "Edit Brand" : "Add Brand"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., Pran, Nestle"
                required
              />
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
                {saving ? "Saving..." : editingBrand ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
