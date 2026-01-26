"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { ScrapeLog } from "@/lib";
import type { Source } from "@/lib";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/ui/search-input";
import { Loading } from "@/components/ui/spinner";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { CheckCircle, XCircle, AlertCircle, RefreshCw, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

type ScrapeLogWithSource = ScrapeLog & {
  sources: Source | null;
};

export default function LogsPage() {
  const [logs, setLogs] = useState<ScrapeLogWithSource[]>([]);
  const [filteredLogs, setFilteredLogs] = useState<ScrapeLogWithSource[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterSource, setFilterSource] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    let filtered = logs;

    if (search) {
      filtered = filtered.filter(
        (log) =>
          log.message?.toLowerCase().includes(search.toLowerCase()) ||
          log.url?.toLowerCase().includes(search.toLowerCase())
      );
    }

    if (filterSource) {
      filtered = filtered.filter((log) => log.source_id === filterSource);
    }

    if (filterStatus) {
      filtered = filtered.filter((log) => log.status === filterStatus);
    }

    setFilteredLogs(filtered);
  }, [logs, search, filterSource, filterStatus]);

  async function fetchData() {
    setLoading(true);

    const [{ data: logsData }, { data: sourcesData }] = await Promise.all([
      supabase
        .from("scrape_logs")
        .select("*, sources(*)")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase.from("sources").select("*").order("name"),
    ]);

    setLogs((logsData as ScrapeLogWithSource[]) || []);
    setSources(sourcesData || []);
    setLoading(false);
  }

  const stats = {
    total: logs.length,
    success: logs.filter((l) => l.status === "success").length,
    error: logs.filter((l) => l.status === "error").length,
    skipped: logs.filter((l) => l.status === "skipped").length,
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">Scrape Logs</h1>
          <p className="text-sm text-muted-foreground">
            View scraping activity and errors
          </p>
        </div>
        <Button variant="ghost" onClick={fetchData} disabled={loading} size="sm">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5 text-center">
            <p className="text-2xl font-semibold text-foreground mb-1">{stats.total}</p>
            <p className="text-sm text-muted-foreground">Total</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-center">
            <p className="text-2xl font-semibold text-green-400 mb-1">{stats.success}</p>
            <p className="text-sm text-muted-foreground">Success</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-center">
            <p className="text-2xl font-semibold text-red-400 mb-1">{stats.error}</p>
            <p className="text-sm text-muted-foreground">Errors</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-center">
            <p className="text-2xl font-semibold text-amber-400 mb-1">{stats.skipped}</p>
            <p className="text-sm text-muted-foreground">Skipped</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-5">
          <div className="flex flex-col gap-4">
            <SearchInput
              placeholder="Search logs..."
              onSearch={setSearch}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="flex h-9 w-full rounded-lg bg-input px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 focus:ring-offset-background"
              >
                <option value="">All Status</option>
                <option value="success">Success</option>
                <option value="error">Error</option>
                <option value="skipped">Skipped</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <Loading text="Loading logs..." />
          ) : filteredLogs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={search || filterSource || filterStatus ? "No logs found" : "No logs yet"}
              description={search || filterSource || filterStatus ? "Try different filters." : "Run a scraper to see activity."}
              className="py-12"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Source</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead className="hidden md:table-cell">URL</TableHead>
                  <TableHead className="hidden lg:table-cell">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>
                      {log.status === "success" ? (
                        <CheckCircle className="h-4 w-4 text-green-400" />
                      ) : log.status === "error" ? (
                        <XCircle className="h-4 w-4 text-red-400" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-amber-400" />
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {log.sources ? (
                        <Badge variant="secondary">{log.sources.name}</Badge>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <p className="truncate max-w-[200px] text-sm">
                        {log.message || "-"}
                      </p>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {log.url ? (
                        <a
                          href={log.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline text-sm truncate block max-w-[180px]"
                        >
                          {log.url}
                        </a>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-muted-foreground text-sm">
                      {formatDateTime(log.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
