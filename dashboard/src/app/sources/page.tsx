"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Source } from "@/lib";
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
import { Plus, Pencil, Trash2, Globe } from "lucide-react";

export default function SourcesPage() {
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<Source | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    base_url: "",
    spider_name: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchSources();
  }, []);

  async function fetchSources() {
    setLoading(true);
    const { data } = await supabase
      .from("sources")
      .select("*")
      .order("name");
    setSources(data || []);
    setLoading(false);
  }

  function openCreateModal() {
    setEditingSource(null);
    setFormData({ name: "", base_url: "", spider_name: "" });
    setIsModalOpen(true);
  }

  function openEditModal(source: Source) {
    setEditingSource(source);
    setFormData({
      name: source.name,
      base_url: source.base_url,
      spider_name: source.spider_name,
    });
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    if (editingSource) {
      await supabase
        .from("sources")
        .update(formData)
        .eq("id", editingSource.id);
    } else {
      await supabase.from("sources").insert(formData);
    }

    setSaving(false);
    setIsModalOpen(false);
    fetchSources();
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this source?")) return;
    await supabase.from("sources").delete().eq("id", id);
    fetchSources();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">Sources</h1>
          <p className="text-sm text-muted-foreground">
            Manage e-commerce sources for scraping
          </p>
        </div>
        <Button onClick={openCreateModal} size="sm">
          <Plus className="h-4 w-4" />
          Add Source
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <Loading text="Loading sources..." />
          ) : sources.length === 0 ? (
            <EmptyState
              icon={Globe}
              title="No sources yet"
              description="Add your first source to start scraping."
              className="py-12"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Base URL</TableHead>
                  <TableHead className="hidden sm:table-cell">Spider</TableHead>
                  <TableHead className="hidden md:table-cell">Created</TableHead>
                  <TableHead className="w-20">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sources.map((source) => (
                  <TableRow key={source.id}>
                    <TableCell className="font-medium">{source.name}</TableCell>
                    <TableCell>
                      <a
                        href={source.base_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline text-sm truncate block max-w-[150px]"
                      >
                        {source.base_url}
                      </a>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <code className="text-xs text-muted-foreground">
                        {source.spider_name}
                      </code>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground text-sm">
                      {formatDate(source.created_at)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditModal(source)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(source.id)}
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
            <DialogTitle>{editingSource ? "Edit Source" : "Add Source"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                placeholder="e.g., Chaldal"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="base_url">Base URL</Label>
              <Input
                id="base_url"
                value={formData.base_url}
                onChange={(e) =>
                  setFormData({ ...formData, base_url: e.target.value })
                }
                placeholder="e.g., https://chaldal.com"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="spider_name">Spider Name</Label>
              <Input
                id="spider_name"
                value={formData.spider_name}
                onChange={(e) =>
                  setFormData({ ...formData, spider_name: e.target.value })
                }
                placeholder="e.g., chaldal"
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
                {saving ? "Saving..." : editingSource ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
