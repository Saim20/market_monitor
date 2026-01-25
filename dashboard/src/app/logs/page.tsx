"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { ScrapeLog } from "@/lib";
import type { Source } from "@/lib";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { Loader2, Search, Filter, CheckCircle, XCircle, AlertCircle, RefreshCw } from "lucide-react";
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
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
            Scrape Logs
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            View scraping activity and errors
          </p>
        </div>
        <Button variant="outline" onClick={fetchData} disabled={loading} className="w-full sm:w-auto">
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-3 sm:p-4 text-center">
            <p className="text-xl sm:text-2xl font-bold text-[var(--foreground)]">
              {stats.total}
            </p>
            <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">Total Logs</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4 text-center">
            <p className="text-xl sm:text-2xl font-bold text-green-600">{stats.success}</p>
            <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">Success</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4 text-center">
            <p className="text-xl sm:text-2xl font-bold text-red-600">{stats.error}</p>
            <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">Errors</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4 text-center">
            <p className="text-xl sm:text-2xl font-bold text-yellow-600">{stats.skipped}</p>
            <p className="text-xs sm:text-sm text-[var(--muted-foreground)]">Skipped</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-3 sm:p-4 border-b border-[var(--border)]">
          <div className="flex flex-col gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted-foreground)]" />
              <input
                type="text"
                placeholder="Search logs..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-3">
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
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full sm:w-auto px-3 py-2.5 rounded-lg border border-[var(--input)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] text-base sm:text-sm"
              >
                <option value="">All Status</option>
                <option value="success">Success</option>
                <option value="error">Error</option>
                <option value="skipped">Skipped</option>
              </select>
            </div>
          </div>
        </CardContent>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center p-8 sm:p-12">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
            </div>
          ) : filteredLogs.length === 0 ? (
            <p className="p-6 sm:p-8 text-center text-[var(--muted-foreground)]">
              {search || filterSource || filterStatus
                ? "No logs match your filters."
                : "No scrape logs yet. Run a scraper to see activity here."}
            </p>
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
                        <CheckCircle className="h-5 w-5 text-green-500" />
                      ) : log.status === "error" ? (
                        <XCircle className="h-5 w-5 text-red-500" />
                      ) : (
                        <AlertCircle className="h-5 w-5 text-yellow-500" />
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {log.sources ? (
                        <Badge variant="outline">{log.sources.name}</Badge>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="truncate max-w-[200px] sm:max-w-[300px]">
                          {log.message || "-"}
                        </p>
                        <div className="sm:hidden text-xs text-[var(--muted-foreground)] mt-0.5">
                          {log.sources?.name || "-"} • {formatDateTime(log.created_at)}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {log.url ? (
                        <a
                          href={log.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--primary)] hover:underline text-sm truncate block max-w-[200px]"
                        >
                          {log.url}
                        </a>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">-</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell whitespace-nowrap">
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
