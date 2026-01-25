"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Source } from "@/lib";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Plus, Pencil, Trash2, Loader2 } from "lucide-react";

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
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
            Sources
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage e-commerce sources for scraping
          </p>
        </div>
        <Button onClick={openCreateModal} className="w-full sm:w-auto">
          <Plus className="h-4 w-4 mr-2" />
          Add Source
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center p-8 sm:p-12">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
            </div>
          ) : sources.length === 0 ? (
            <p className="p-6 sm:p-8 text-center text-[var(--muted-foreground)]">
              No sources yet. Add one to get started.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Base URL</TableHead>
                  <TableHead>Spider Name</TableHead>
                  <TableHead className="hidden sm:table-cell">Created</TableHead>
                  <TableHead className="w-20 sm:w-24">Actions</TableHead>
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
                        className="text-[var(--primary)] hover:underline text-sm truncate block max-w-[150px] sm:max-w-none"
                      >
                        {source.base_url}
                      </a>
                    </TableCell>
                    <TableCell>
                      <code className="px-2 py-0.5 bg-[var(--muted)] rounded text-xs sm:text-sm">
                        {source.spider_name}
                      </code>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{formatDate(source.created_at)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-0.5 sm:gap-1">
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
        title={editingSource ? "Edit Source" : "Add Source"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Name"
            id="name"
            value={formData.name}
            onChange={(e) =>
              setFormData({ ...formData, name: e.target.value })
            }
            placeholder="e.g., Chaldal"
            required
          />
          <Input
            label="Base URL"
            id="base_url"
            value={formData.base_url}
            onChange={(e) =>
              setFormData({ ...formData, base_url: e.target.value })
            }
            placeholder="e.g., https://chaldal.com"
            required
          />
          <Input
            label="Spider Name"
            id="spider_name"
            value={formData.spider_name}
            onChange={(e) =>
              setFormData({ ...formData, spider_name: e.target.value })
            }
            placeholder="e.g., chaldal"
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
              {editingSource ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
