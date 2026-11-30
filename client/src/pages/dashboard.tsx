import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect, useRef } from "react";
import { apiRequest, queryClient, API_BASE } from "@/lib/queryClient";
import { useUser } from "@/lib/user-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Globe,
  TrendingUp,
  FileText,
  Send,
  MapPin,
  Clock,
  ExternalLink,
  Filter,
  Leaf,
  AlertTriangle,
  Heart,
  Users,
  Landmark,
} from "lucide-react";
import type { Article } from "@shared/schema";

const CATEGORY_EMOJI: Record<string, string> = {
  "Immigration & ICE": "🚨",
  "LGBTQIA+ Rights": "🏳️‍🌈",
  "Women's Rights": "♀️",
  "Education": "📚",
  "Gun Violence": "🔫",
  "Racial Justice": "✊🏿",
  "Foreign Policy & War": "🕊️",
  "Environment & Land": "🌿",
  "Healthcare": "🏥",
  "Voting Rights": "🗳️",
  "Labor Rights": "⚒️",
  "Freedom of Press": "📰",
  "Indigenous Rights": "🪶",
  "Disability Rights": "♿",
  "Housing & Homelessness": "🏠",
};

const CATEGORY_COLORS: Record<string, string> = {
  "Immigration & ICE": "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 border-red-200 dark:border-red-800",
  "LGBTQIA+ Rights": "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300 border-violet-200 dark:border-violet-800",
  "Women's Rights": "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-200 dark:border-rose-800",
  "Education": "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-800",
  "Gun Violence": "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300 border-orange-200 dark:border-orange-800",
  "Racial Justice": "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-800",
  "Foreign Policy & War": "bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300 border-slate-200 dark:border-slate-700",
  "Environment & Land": "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
  "Healthcare": "bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800",
  "Voting Rights": "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
  "Labor Rights": "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800",
  "Freedom of Press": "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300 border-teal-200 dark:border-teal-800",
  "Indigenous Rights": "bg-stone-100 text-stone-700 dark:bg-stone-900 dark:text-stone-300 border-stone-200 dark:border-stone-700",
  "Disability Rights": "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border-purple-200 dark:border-purple-800",
  "Housing & Homelessness": "bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300 border-pink-200 dark:border-pink-800",
};

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function MapView({ articles, selectedCategory }: { articles: Article[]; selectedCategory: string | null }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersRef = useRef<any>(null);

  useEffect(() => {
    if (!mapRef.current) return;

    const loadMap = async () => {
      const L = await import("leaflet");

      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      if (!mapInstanceRef.current) {
        mapInstanceRef.current = L.map(mapRef.current!, {
          center: [20, 0],
          zoom: 2,
          zoomControl: false,
          attributionControl: false,
        });

        L.control.zoom({ position: "bottomright" }).addTo(mapInstanceRef.current);

        L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
          maxZoom: 16,
        }).addTo(mapInstanceRef.current);
        L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
          maxZoom: 16,
        }).addTo(mapInstanceRef.current);
      }

      if (markersRef.current) {
        markersRef.current.clearLayers();
      }

      const markerGroup = L.layerGroup();

      const filtered = selectedCategory
        ? articles.filter((a) => a.category === selectedCategory)
        : articles;

      filtered.forEach((article) => {
        if (article.lat && article.lng) {
          const lat = parseFloat(article.lat);
          const lng = parseFloat(article.lng);

          const sageIcon = L.divIcon({
            className: "custom-marker",
            html: `<div style="
              width: 28px; height: 28px; 
              background: linear-gradient(135deg, #6b9080, #a4c3b2); 
              border: 3px solid white; 
              border-radius: 50%; 
              box-shadow: 0 2px 8px rgba(107,144,128,0.4);
              display: flex; align-items: center; justify-content: center;
              font-size: 12px;
            ">${CATEGORY_EMOJI[article.category] || "📍"}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          });

          const marker = L.marker([lat, lng], { icon: sageIcon });
          marker.bindPopup(`
            <div style="max-width: 250px; font-family: 'Plus Jakarta Sans', sans-serif;">
              <div style="font-weight: 700; font-size: 13px; margin-bottom: 4px; color: #3a5a40;">${article.title}</div>
              <div style="font-size: 11px; color: #6b7280; margin-bottom: 6px;">${article.source} · ${timeAgo(article.publishedAt)}</div>
              <div style="font-size: 12px; color: #374151; line-height: 1.5;">${article.summary.slice(0, 150)}...</div>
              ${article.affectedGroup ? `<div style="font-size: 11px; color: #6b9080; margin-top: 6px;">🌿 Affected: ${article.affectedGroup}</div>` : ""}
            </div>
          `);
          markerGroup.addLayer(marker);
        }
      });

      markerGroup.addTo(mapInstanceRef.current);
      markersRef.current = markerGroup;
    };

    loadMap();
  }, [articles, selectedCategory]);

  return (
    <div ref={mapRef} className="w-full h-full rounded-xl" style={{ minHeight: "100%" }} />
  );
}

function StatCard({ icon: Icon, label, value, emoji, color }: { icon: any; label: string; value: string | number; emoji: string; color: string }) {
  return (
    <Card className="border border-border/50 hover:border-emerald-300/50 dark:hover:border-emerald-700/30 transition-all hover:shadow-md group">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-2">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${color}`}>
            <Icon className="w-4 h-4" />
          </div>
          <span className="text-lg">{emoji}</span>
        </div>
        <div className="text-2xl font-bold tracking-tight">{value}</div>
        <div className="text-xs text-muted-foreground mt-0.5">{label}</div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const { settings } = useUser();

  // Derive userId same way user-context does
  const uid = settings.email
    ? settings.email.replace(/[^a-zA-Z0-9]/g, "_")
    : settings.zip ? `zip_${settings.zip}` : "default";

  const { data: articles = [], isLoading: articlesLoading } = useQuery<Article[]>({
    queryKey: ["/api/articles"],
    refetchInterval: 300000,
  });

  const { data: categories = [] } = useQuery<{ name: string; count: number }[]>({
    queryKey: ["/api/categories"],
  });

  const { data: stats } = useQuery<{
    totalArticles: number;
    totalDrafts: number;
    totalSent: number;
    categoriesTracked: number;
    regionsAffected: number;
    lastUpdated: string;
  }>({
    queryKey: ["/api/stats", uid],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/stats?uid=${encodeURIComponent(uid)}`);
      return res.json();
    },
  });

  const { data: fetchStatus } = useQuery<{
    lastResult: { newArticles: number; totalFeeds: number; errors: number; timestamp: string } | null;
    totalFetched: number;
    intervalMs: number;
  }>({
    queryKey: ["/api/fetch-status"],
  });

  const refreshMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/refresh");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/categories"] });
      queryClient.invalidateQueries({ queryKey: ["/api/fetch-status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/drafts"] });
    },
  });

  const filteredArticles = selectedCategory
    ? articles.filter((a) => a.category === selectedCategory)
    : articles;

  const globalArticles = filteredArticles.filter((a) => !a.isLocal);

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-emerald-50/60 to-teal-50/30 dark:from-emerald-950/15 dark:to-teal-950/8">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">Global News Monitor</h1>
              <span className="text-lg">🌍</span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Tracking human rights issues worldwide — updated every 5 minutes
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              data-testid="button-refresh"
              onClick={() => refreshMutation.mutate()}
              disabled={refreshMutation.isPending}
              className="flex items-center gap-1.5 text-xs text-muted-foreground bg-background/80 px-3 py-1.5 rounded-full border border-border hover:border-emerald-300 hover:text-emerald-600 transition-all"
            >
              {refreshMutation.isPending ? (
                <div className="w-3 h-3 border-2 border-emerald-300/30 border-t-emerald-500 rounded-full animate-spin" />
              ) : (
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 2v6h-6M3 12a9 9 0 0115-6.7L21 8M3 22v-6h6M21 12a9 9 0 01-15 6.7L3 16"/></svg>
              )}
              {refreshMutation.isPending ? "Refreshing..." : "Refresh Now"}
            </button>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-background/80 px-3 py-1.5 rounded-full border border-border">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 live-dot" />
              {fetchStatus?.lastResult
                ? `${fetchStatus.lastResult.newArticles} new · ${timeAgo(fetchStatus.lastResult.timestamp)}`
                : stats?.lastUpdated
                ? `Updated ${timeAgo(stats.lastUpdated)}`
                : "Starting up..."}
            </div>
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="px-6 py-4">
        <div className="grid grid-cols-5 gap-3">
          <StatCard icon={Globe} label="Issues Tracked" value={stats?.totalArticles ?? 0} emoji="📊" color="bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400" />
          <StatCard icon={FileText} label="Email Drafts" value={stats?.totalDrafts ?? 0} emoji="💌" color="bg-teal-100 text-teal-600 dark:bg-teal-950 dark:text-teal-400" />
          <StatCard icon={Send} label="Emails Sent" value={stats?.totalSent ?? 0} emoji="✨" color="bg-green-100 text-green-600 dark:bg-green-950 dark:text-green-400" />
          <StatCard icon={Landmark} label="Categories" value={stats?.categoriesTracked ?? 0} emoji="🏛️" color="bg-sage-100 text-sage-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" />
          <StatCard icon={MapPin} label="Regions" value={stats?.regionsAffected ?? 0} emoji="🗺️" color="bg-cyan-100 text-cyan-600 dark:bg-cyan-950 dark:text-cyan-400" />
        </div>
      </div>

      {/* Category Filters */}
      <div className="px-6 pb-3">
        <div className="flex items-center gap-2 mb-2">
          <Filter className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Filter by category</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            data-testid="button-filter-all"
            onClick={() => setSelectedCategory(null)}
            className={`category-pill px-3 py-1 rounded-full text-xs font-medium border transition-all ${
              !selectedCategory
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-transparent shadow-sm"
                : "bg-background text-muted-foreground border-border hover:border-emerald-300 dark:hover:border-emerald-700"
            }`}
          >
            All {articles.length}
          </button>
          {categories.filter(c => c.count > 0).map((cat) => (
            <button
              key={cat.name}
              data-testid={`button-filter-${cat.name.toLowerCase().replace(/[^a-z]/g, "-")}`}
              onClick={() => setSelectedCategory(selectedCategory === cat.name ? null : cat.name)}
              className={`category-pill px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                selectedCategory === cat.name
                  ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-transparent shadow-sm"
                  : "bg-background text-muted-foreground border-border hover:border-emerald-300 dark:hover:border-emerald-700"
              }`}
            >
              {CATEGORY_EMOJI[cat.name]} {cat.name} {cat.count}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content: Map + Feed */}
      <div className="flex-1 px-6 pb-6 grid grid-cols-5 gap-4 min-h-0">
        {/* Map (3 cols) */}
        <div className="col-span-3 flex flex-col min-h-0">
          <Card className="flex-1 border border-border/50 overflow-hidden">
            <CardContent className="p-0 h-full">
              <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
              {articlesLoading ? (
                <div className="h-full flex items-center justify-center">
                  <Skeleton className="w-full h-full" />
                </div>
              ) : (
                <MapView articles={globalArticles} selectedCategory={selectedCategory} />
              )}
            </CardContent>
          </Card>
        </div>

        {/* Article Feed (2 cols) */}
        <div className="col-span-2 flex flex-col min-h-0">
          <Card className="flex-1 border border-border/50 flex flex-col min-h-0 overflow-hidden">
            <CardHeader className="py-3 px-4 border-b border-border shrink-0">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
                  <Leaf className="w-3.5 h-3.5 text-emerald-500" />
                  Latest Reports
                </CardTitle>
                <Badge variant="secondary" className="text-[10px] px-2 py-0.5">
                  {filteredArticles.length} stories
                </Badge>
              </div>
            </CardHeader>
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-2">
                {articlesLoading ? (
                  Array(5).fill(0).map((_, i) => (
                    <div key={i} className="p-3 space-y-2">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                      <Skeleton className="h-12 w-full" />
                    </div>
                  ))
                ) : filteredArticles.length === 0 ? (
                  <div className="p-8 text-center">
                    <Heart className="w-8 h-8 text-emerald-300 mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">No reports in this category yet</p>
                  </div>
                ) : (
                  filteredArticles.map((article) => (
                    <button
                      key={article.id}
                      data-testid={`card-article-${article.id}`}
                      onClick={() => setSelectedArticle(selectedArticle?.id === article.id ? null : article)}
                      className={`w-full text-left p-3 rounded-xl border transition-all hover:shadow-sm ${
                        selectedArticle?.id === article.id
                          ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20"
                          : "border-transparent hover:border-border hover:bg-accent/30"
                      }`}
                    >
                      <div className="flex items-start gap-2 mb-1.5">
                        <Badge
                          variant="outline"
                          className={`text-[10px] px-1.5 py-0 shrink-0 ${CATEGORY_COLORS[article.category] || ""}`}
                        >
                          {CATEGORY_EMOJI[article.category]} {article.category}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground ml-auto shrink-0 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {timeAgo(article.publishedAt)}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold leading-snug mb-1 line-clamp-2">
                        {article.title}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed mb-2">
                        {article.summary}
                      </p>
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span className="flex items-center gap-1">
                          📍 {article.region}
                        </span>
                        <span>·</span>
                        <span>{article.source}</span>
                        {article.affectedGroup && (
                          <>
                            <span>·</span>
                            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                              <Users className="w-2.5 h-2.5" />
                              {article.affectedGroup.length > 30
                                ? article.affectedGroup.slice(0, 30) + "..."
                                : article.affectedGroup}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Expanded details */}
                      {selectedArticle?.id === article.id && (
                        <div className="mt-3 pt-3 border-t border-border space-y-2">
                          <p className="text-xs text-foreground/80 leading-relaxed">
                            {article.summary}
                          </p>
                          {article.perpetrator && (
                            <div className="flex items-start gap-1.5 text-xs">
                              <AlertTriangle className="w-3 h-3 text-red-400 mt-0.5 shrink-0" />
                              <span><span className="font-medium">By:</span> {article.perpetrator}</span>
                            </div>
                          )}
                          {article.connections && (
                            <div className="flex items-start gap-1.5 text-xs">
                              <TrendingUp className="w-3 h-3 text-emerald-500 mt-0.5 shrink-0" />
                              <span><span className="font-medium">Connected to:</span> {article.connections}</span>
                            </div>
                          )}
                          <a
                            href={article.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1"
                          >
                            Read full article <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </button>
                  ))
                )}
              </div>
            </ScrollArea>
          </Card>
        </div>
      </div>
    </div>
  );
}
