import { useQuery } from "@tanstack/react-query";
import { API_BASE } from "@/lib/queryClient";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  MapPin,
  Search,
  Clock,
  ExternalLink,
  AlertTriangle,
  TrendingUp,
  Users,
  Sparkles,
  Heart,
  Building2,
  TreePine,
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

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function ArticleCard({ article }: { article: Article }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Card
      data-testid={`card-local-${article.id}`}
      className="border border-border/50 hover:border-emerald-200/50 dark:hover:border-emerald-800/30 transition-all"
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-100 to-teal-100 dark:from-emerald-900/30 dark:to-teal-900/30 flex items-center justify-center shrink-0 text-base">
            {CATEGORY_EMOJI[article.category] || "📍"}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                {article.category}
              </Badge>
              <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                <MapPin className="w-2.5 h-2.5" />
                {article.region}
              </span>
              <span className="text-[10px] text-muted-foreground flex items-center gap-1 ml-auto">
                <Clock className="w-2.5 h-2.5" />
                {timeAgo(article.publishedAt)}
              </span>
            </div>
            <h3
              className="text-sm font-semibold leading-snug cursor-pointer hover:text-primary transition-colors"
              onClick={() => setExpanded(!expanded)}
            >
              {article.title}
            </h3>
            <p className={`text-xs text-muted-foreground leading-relaxed mt-1 ${expanded ? "" : "line-clamp-2"}`}>
              {article.summary}
            </p>

            {expanded && (
              <div className="mt-3 pt-3 border-t border-border space-y-2">
                {article.perpetrator && (
                  <div className="flex items-start gap-1.5 text-xs">
                    <AlertTriangle className="w-3 h-3 text-red-400 mt-0.5 shrink-0" />
                    <span>
                      <span className="font-medium">By:</span> {article.perpetrator}
                    </span>
                  </div>
                )}
                {article.affectedGroup && (
                  <div className="flex items-start gap-1.5 text-xs">
                    <Users className="w-3 h-3 text-purple-400 mt-0.5 shrink-0" />
                    <span>
                      <span className="font-medium">Affected:</span> {article.affectedGroup}
                    </span>
                  </div>
                )}
                {article.connections && (
                  <div className="flex items-start gap-1.5 text-xs">
                    <TrendingUp className="w-3 h-3 text-emerald-400 mt-0.5 shrink-0" />
                    <span>
                      <span className="font-medium">Connected to:</span> {article.connections}
                    </span>
                  </div>
                )}
                <a
                  href={article.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  Read full article <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            <div className="flex items-center gap-2 mt-2 text-[10px] text-muted-foreground">
              <span>{article.source}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function LocalPolitics() {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  const { data: localArticles = [], isLoading } = useQuery<Article[]>({
    queryKey: ["/api/articles", "local"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/articles?local=true`);
      return res.json();
    },
  });

  const { data: searchResults = [], isLoading: isSearching } = useQuery<Article[]>({
    queryKey: ["/api/articles", "search", searchQuery],
    queryFn: async () => {
      if (!searchQuery) return [];
      const res = await fetch(`${API_BASE}/api/articles?search=${encodeURIComponent(searchQuery)}`);
      return res.json();
    },
    enabled: searchQuery.length > 0,
  });

  function filterByRegion(articles: Article[], region: string) {
    if (region === "all") return articles;
    return articles.filter(
      (a) =>
        a.region.toLowerCase().includes(region.toLowerCase()) ||
        (a.country?.toLowerCase().includes("united states") && region === "california")
    );
  }

  const displayArticles = searchQuery
    ? searchResults.filter(a => a.isLocal)
    : filterByRegion(localArticles, activeTab);

  const regionTabs = [
    { id: "all", label: "All Local", emoji: "🏡", icon: Heart },
    { id: "san mateo", label: "San Mateo", emoji: "📍", icon: MapPin },
    { id: "san francisco", label: "San Francisco", emoji: "🌉", icon: Building2 },
    { id: "california", label: "California", emoji: "🐻", icon: TreePine },
  ];

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-emerald-50/80 to-teal-50/50 dark:from-emerald-950/20 dark:to-teal-950/10">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">Local Politics</h1>
              <span className="text-lg">🏡</span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Stay informed about what's happening in your own backyard
            </p>
          </div>
          <Badge variant="secondary" className="text-xs px-3 py-1">
            {localArticles.length} local stories
          </Badge>
        </div>
      </div>

      {/* Search */}
      <div className="px-6 py-3 border-b border-border">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-testid="input-local-search"
            placeholder="Search local politics (San Mateo, SF, California)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-accent/30 border-border focus:border-emerald-300 dark:focus:border-emerald-700"
          />
        </div>
      </div>

      {/* Region Tabs */}
      <div className="px-6 py-3">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="bg-accent/30 p-1">
            {regionTabs.map((tab) => (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                data-testid={`tab-${tab.id.replace(/\s/g, "-")}`}
                className="text-xs gap-1.5 data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-500 data-[state=active]:to-teal-500 data-[state=active]:text-white"
              >
                <span>{tab.emoji}</span>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Articles */}
      <ScrollArea className="flex-1">
        <div className="p-6 space-y-3">
          {isLoading || isSearching ? (
            Array(3)
              .fill(0)
              .map((_, i) => (
                <Card key={i} className="border border-border/50">
                  <CardContent className="p-4 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                    <Skeleton className="h-12 w-full" />
                  </CardContent>
                </Card>
              ))
          ) : displayArticles.length === 0 ? (
            <div className="text-center py-16">
              <Sparkles className="w-12 h-12 text-emerald-300 mx-auto mb-3" />
              <h3 className="text-lg font-semibold mb-1">
                {searchQuery ? "No results found" : "No local stories yet"}
              </h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                {searchQuery
                  ? `Try a different search term — we couldn't find anything matching "${searchQuery}".`
                  : "Local stories will appear here as they're reported."}
              </p>
            </div>
          ) : (
            displayArticles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
