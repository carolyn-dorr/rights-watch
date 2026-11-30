import { useQuery, useMutation } from "@tanstack/react-query";
import { API_BASE, apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useUser } from "@/lib/user-context";
import type { SentEmailRecord } from "@/lib/user-context";
import {
  CheckCircle2,
  Clock,
  Sparkles,
  Heart,
  ChevronDown,
  ChevronUp,
  User,
  Undo2,
  Archive,
} from "lucide-react";
import { useState, useMemo } from "react";
import type { EmailDraft } from "@shared/schema";

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function SentEmails() {
  const [expandedEmail, setExpandedEmail] = useState<string | null>(null);
  const { toast } = useToast();
  const { sentHistory, removeSentEmail, isLoaded } = useUser();

  // Also fetch in-memory sent drafts (from current session) as fallback
  const { data: sessionSentEmails = [] } = useQuery<EmailDraft[]>({
    queryKey: ["/api/drafts", "sent"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/drafts?status=sent`);
      return res.json();
    },
  });

  // Merge persistent history with session data (dedup by subject+sentAt proximity)
  const allSentEmails = useMemo(() => {
    // Start with persistent history
    const persistentIds = new Set(sentHistory.map(e => e.id));
    const merged: Array<SentEmailRecord> = [...sentHistory];

    // Add session-only emails that aren't in persistent history
    for (const sessionEmail of sessionSentEmails) {
      const alreadyPersisted = sentHistory.some(
        pe => pe.subject === sessionEmail.subject && pe.sentTo === sessionEmail.sentTo
      );
      if (!alreadyPersisted) {
        merged.push({
          id: `session-${sessionEmail.id}`,
          subject: sessionEmail.subject,
          body: sessionEmail.body,
          sentTo: sessionEmail.sentTo || "",
          sentAt: sessionEmail.sentAt || new Date().toISOString(),
          articleId: sessionEmail.articleId,
          tone: sessionEmail.tone,
        });
      }
    }

    // Sort newest first
    return merged.sort(
      (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime()
    );
  }, [sentHistory, sessionSentEmails]);

  const unsendMutation = useMutation({
    mutationFn: async (email: SentEmailRecord) => {
      // If it's a session email, also unsend from in-memory storage
      if (email.id.startsWith("session-")) {
        const sessionId = parseInt(email.id.replace("session-", ""));
        await apiRequest("POST", `/api/drafts/${sessionId}/unsend`);
      }
      // Remove from persistent history
      removeSentEmail(email.id);
      return email;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/drafts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({
        title: "Removed from sent history",
        description: "The email has been removed from your history.",
      });
    },
  });

  if (!isLoaded) {
    return (
      <div className="h-full flex flex-col">
        <div className="px-6 py-4 border-b border-border">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64 mt-2" />
        </div>
        <div className="p-6 space-y-3">
          {Array(3).fill(0).map((_, i) => (
            <Card key={i} className="border border-border/50">
              <CardContent className="p-4 space-y-3">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-16 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-emerald-50/80 to-teal-50/50 dark:from-emerald-950/20 dark:to-teal-950/10">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">Sent Emails</h1>
              <span className="text-lg">✨</span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Your complete advocacy history — every voice raised makes a difference
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-xs px-3 py-1">
              <Archive className="w-3 h-3 mr-1" />
              {allSentEmails.length} total
            </Badge>
          </div>
        </div>
      </div>

      {/* Sent Emails List */}
      <ScrollArea className="flex-1">
        <div className="p-6 space-y-3">
          {allSentEmails.length === 0 ? (
            <div className="text-center py-16">
              <Heart className="w-12 h-12 text-emerald-300 mx-auto mb-3" />
              <h3 className="text-lg font-semibold mb-1">No emails sent yet</h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                Head to the Email Drafts tab to review and send letters to your representatives. Every email counts.
              </p>
            </div>
          ) : (
            allSentEmails.map((email) => {
              const isExpanded = expandedEmail === email.id;
              const recipientCount = email.sentTo
                ? email.sentTo.split(",").filter(Boolean).length
                : 0;

              return (
                <Card
                  key={email.id}
                  data-testid={`card-sent-${email.id}`}
                  className="border border-border/50"
                >
                  <CardContent className="p-0">
                    <button
                      data-testid={`button-expand-sent-${email.id}`}
                      onClick={() => setExpandedEmail(isExpanded ? null : email.id)}
                      className="w-full text-left p-4 flex items-start gap-3"
                    >
                      <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-green-400 to-emerald-500 flex items-center justify-center shrink-0 shadow-sm">
                        <CheckCircle2 className="w-4 h-4 text-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold leading-snug line-clamp-1">
                          {email.subject}
                        </h3>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {timeAgo(email.sentAt)}
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            <User className="w-2.5 h-2.5" />
                            {recipientCount} recipient{recipientCount !== 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 bg-green-50 text-green-600 border-green-200 dark:bg-green-950 dark:text-green-400 dark:border-green-800 shrink-0"
                      >
                        ✓ Sent
                      </Badge>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-4 border-t border-border">
                        {/* Recipients */}
                        {email.sentTo && (
                          <div className="mt-3 mb-3">
                            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider block mb-1.5">
                              Sent to
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {email.sentTo.split(",").map((e) => (
                                <Badge
                                  key={e.trim()}
                                  variant="secondary"
                                  className="text-[10px] px-2 py-0.5"
                                >
                                  {e.trim()}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Email Body */}
                        <div className="bg-accent/30 rounded-xl p-4 text-xs leading-relaxed whitespace-pre-wrap border border-border/50 max-h-[300px] overflow-y-auto">
                          <div className="mb-2 pb-2 border-b border-border">
                            <span className="font-semibold">Subject:</span> {email.subject}
                          </div>
                          {email.body}
                        </div>

                        <div className="flex items-center justify-between mt-3">
                          <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-emerald-400" />
                            Sent on {formatDate(email.sentAt)}
                          </div>
                          <Button
                            data-testid={`button-unsend-${email.id}`}
                            variant="outline"
                            size="sm"
                            onClick={() => unsendMutation.mutate(email)}
                            disabled={unsendMutation.isPending}
                            className="text-xs gap-1.5 h-7"
                          >
                            <Undo2 className="w-3 h-3" />
                            {unsendMutation.isPending ? "Removing..." : "Remove from History"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
