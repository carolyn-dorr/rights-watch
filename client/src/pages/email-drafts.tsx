import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest, API_BASE } from "@/lib/queryClient";
import { useUser } from "@/lib/user-context";
import { Link } from "wouter";
import {
  Mail,
  Send,
  ChevronDown,
  ChevronUp,
  User,
  Leaf,
  Check,
  Pencil,
  X,
  MapPin,
  ExternalLink,
  Globe,
  Copy,
} from "lucide-react";
import type { EmailDraft, Article } from "@shared/schema";
import { REPRESENTATIVES, USER_SIGNATURE } from "@shared/schema";
import {
  inferRepRole,
  getRelevantRoles,
  ROLE_LABELS,
  ROLE_BADGE_CLASSES,
  type RepRole,
} from "@shared/rep-routing";

interface RecipientItem {
  email: string;
  name: string;
  title: string;
  party?: string;
  level: string;
  role: RepRole;
  contactUrl?: string;
}

export default function EmailDrafts() {
  const { toast } = useToast();
  const { settings, getSignature, representatives, recordSentEmail } = useUser();
  const [expandedDraft, setExpandedDraft] = useState<number | null>(null);
  const [selectedRecipients, setSelectedRecipients] = useState<Record<number, string[]>>({});
  const [editingDraft, setEditingDraft] = useState<number | null>(null);
  const [editBody, setEditBody] = useState("");

  const hasCustomReps = representatives.length > 0;

  // Build the FULL list of reps with inferred government roles; per-draft routing filters below
  const allReps = useMemo<RecipientItem[]>(() => {
    if (hasCustomReps) {
      return representatives.map((r) => ({
        email: r.email || "",
        name: r.name,
        title: r.title,
        party: r.party,
        level: r.level,
        role: inferRepRole({ role: (r as any).role, title: r.title, level: r.level }),
        contactUrl: r.contactUrl || "",
      }));
    }
    return REPRESENTATIVES.map((r) => ({
      email: r.email,
      name: r.name,
      title: r.title,
      level: r.level,
      role: inferRepRole({ role: r.role, title: r.title, level: r.level }),
      contactUrl: "contactUrl" in r ? r.contactUrl : "",
    }));
  }, [hasCustomReps, representatives]);

  // Compute role-filtered recipients for a specific draft based on its article's category & scope
  function getRecipientsForDraft(draft: EmailDraft) {
    const article = articles.find((a) => a.id === draft.articleId);
    const { roles, summary } = getRelevantRoles(article);
    const scoped = allReps.filter((r) => roles.has(r.role));
    return {
      emailRecipients: scoped.filter((r) => r.email),
      formRecipients: scoped.filter((r) => r.contactUrl),
      routingSummary: summary,
    };
  }

  // For legacy stats/badges that don't have a specific draft context, fall back to all
  const emailRecipients = allReps.filter((r) => r.email);
  const formRecipients = allReps.filter((r) => r.contactUrl);

  const { data: drafts = [], isLoading } = useQuery<EmailDraft[]>({
    queryKey: ["/api/drafts", "draft"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/drafts?status=draft`);
      return res.json();
    },
  });

  const { data: articles = [] } = useQuery<Article[]>({
    queryKey: ["/api/articles"],
  });

  const sendMutation = useMutation({
    mutationFn: async ({ id, recipients, personalizedBody, draft }: { id: number; recipients: string[]; personalizedBody: string; draft: EmailDraft }) => {
      const res = await apiRequest("POST", `/api/drafts/${id}/send`, { recipients, personalizedBody });
      const json = await res.json();
      return { ...json, _draft: draft, _recipients: recipients, _body: personalizedBody };
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/drafts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      const result = data?.sendResult;
      // Record to persistent sent history
      if (result?.succeeded > 0 && data._draft) {
        recordSentEmail({
          id: `draft-${data._draft.id}-${Date.now()}`,
          subject: data._draft.subject,
          body: data._body || data._draft.body,
          sentTo: (data._recipients || []).join(", "),
          sentAt: new Date().toISOString(),
          articleId: data._draft.articleId,
          tone: data._draft.tone,
        });
      }
      if (result?.failed > 0) {
        toast({
          title: `Sent to ${result.succeeded} of ${result.succeeded + result.failed} recipients`,
          description: `${result.failed} email(s) failed to deliver. Check your Gmail connection.`,
        });
      } else {
        const count = result?.succeeded || "your";
        toast({
          title: "Emails sent! 💌",
          description: `${count} individual letters delivered to your representatives.`,
        });
      }
    },
    onError: (err: any) => {
      toast({
        title: "Failed to send",
        description: err.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: string }) => {
      return apiRequest("PUT", `/api/drafts/${id}`, { body });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/drafts"] });
      setEditingDraft(null);
      toast({
        title: "Draft updated! ✨",
        description: "Your edits have been saved.",
      });
    },
  });

  function toggleRecipient(draftId: number, email: string) {
    setSelectedRecipients((prev) => {
      const draft = drafts.find((d) => d.id === draftId);
      const defaultEmails = draft
        ? getRecipientsForDraft(draft).emailRecipients.map((r) => r.email)
        : emailRecipients.map((r) => r.email);
      const current = prev[draftId] || defaultEmails;
      if (current.includes(email)) {
        return { ...prev, [draftId]: current.filter((e) => e !== email) };
      }
      return { ...prev, [draftId]: [...current, email] };
    });
  }

  function getSelectedEmails(draftId: number) {
    if (selectedRecipients[draftId]) return selectedRecipients[draftId];
    // Default: filter by category jurisdiction for that specific draft
    const draft = drafts.find(d => d.id === draftId);
    if (draft) {
      return getRecipientsForDraft(draft).emailRecipients.map((r) => r.email);
    }
    return emailRecipients.map((r) => r.email);
  }

  function getArticleForDraft(draft: EmailDraft) {
    return articles.find((a) => a.id === draft.articleId);
  }

  function personalizeBody(body: string): string {
    if (!settings.isConfigured) return body;
    return body.replace(USER_SIGNATURE, getSignature());
  }

  function handleSend(draft: EmailDraft, emails: string[]) {
    if (emails.length === 0) {
      toast({
        title: "No recipients selected",
        description: "Select at least one representative to send to.",
        variant: "destructive",
      });
      return;
    }
    const body = personalizeBody(draft.body);

    if (settings.sendMode === "gmail") {
      // Direct API send (configured Gmail connector)
      sendMutation.mutate({ id: draft.id, recipients: emails, personalizedBody: body, draft });
    } else {
      // Mailto mode: open email client for each recipient
      handleMailtoSend(draft, emails, body);
    }
  }

  function handleMailtoSend(draft: EmailDraft, emails: string[], body: string) {
    const subject = encodeURIComponent(draft.subject);
    const bodyEncoded = encodeURIComponent(body);

    // Open mailto for each recipient with a slight delay so the browser handles multiple opens
    let opened = 0;
    emails.forEach((email, i) => {
      setTimeout(() => {
        const mailtoUrl = `mailto:${email}?subject=${subject}&body=${bodyEncoded}`;
        window.open(mailtoUrl, "_blank");
        opened++;
        if (opened === emails.length) {
          // Record to sent history
          recordSentEmail({
            id: `mailto-${draft.id}-${Date.now()}`,
            subject: draft.subject,
            body,
            sentTo: emails.join(", "),
            sentAt: new Date().toISOString(),
            articleId: draft.articleId,
            tone: draft.tone,
          });
          toast({
            title: `Opened ${emails.length} email${emails.length > 1 ? "s" : ""} in your email app`,
            description: "Review and hit send in each email window to deliver your letters.",
          });
        }
      }, i * 500); // 500ms delay between each to prevent popup blocking
    });
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text).then(() => {
      toast({ title: "Copied to clipboard", description: "Paste the message into the contact form." });
    }).catch(() => {
      // fallback
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      toast({ title: "Copied to clipboard", description: "Paste the message into the contact form." });
    });
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-teal-50/60 to-emerald-50/30 dark:from-teal-950/15 dark:to-emerald-950/8">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">Email Drafts</h1>
              <span className="text-lg">💌</span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Auto-generated letters to your representatives — review, edit & send
            </p>
          </div>
          <Badge variant="secondary" className="text-xs px-3 py-1">
            {drafts.length} pending
          </Badge>
        </div>
      </div>

      {/* Setup Banners */}
      {!settings.isConfigured && (
        <div className="mx-6 mt-4 flex items-start gap-3 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/30">
          <Mail className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium">Personalize your signature</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Add your name and details in Your Info so emails include your personalized signature.
            </p>
          </div>
          <Link href="/settings">
            <Button size="sm" variant="outline" className="text-xs h-7 shrink-0">
              Set Up
            </Button>
          </Link>
        </div>
      )}

      {hasCustomReps && (
        <div className="mx-6 mt-4 flex items-start gap-3 p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/30">
          <MapPin className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium">
              Sending to your reps in {settings.stateName || "your area"}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {emailRecipients.length > 0
                ? `${emailRecipients.length} with direct email`
                : "No direct email addresses available"}
              {formRecipients.length > 0 &&
                ` · ${formRecipients.length} via contact form`}
            </p>
          </div>
          <Link href="/settings">
            <Button size="sm" variant="ghost" className="text-xs h-7 shrink-0">
              Change
            </Button>
          </Link>
        </div>
      )}

      {/* Drafts List */}
      <ScrollArea className="flex-1">
        <div className="p-6 space-y-3">
          {isLoading ? (
            Array(4).fill(0).map((_, i) => (
              <Card key={i} className="border border-border/50">
                <CardContent className="p-4 space-y-3">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-20 w-full" />
                </CardContent>
              </Card>
            ))
          ) : drafts.length === 0 ? (
            <div className="text-center py-16">
              <Leaf className="w-12 h-12 text-emerald-300 mx-auto mb-3" />
              <h3 className="text-lg font-semibold mb-1">All caught up!</h3>
              <p className="text-sm text-muted-foreground">
                No pending drafts — you've sent everything. Check the Sent tab to see your history.
              </p>
            </div>
          ) : (
            drafts.map((draft) => {
              const article = getArticleForDraft(draft);
              const isExpanded = expandedDraft === draft.id;
              const isEditing = editingDraft === draft.id;
              // Per-draft role-based recipient filter — only reps whose office has jurisdiction
              const { emailRecipients, formRecipients, routingSummary } = getRecipientsForDraft(draft);
              const selectedEmails = getSelectedEmails(draft.id);

              return (
                <Card
                  key={draft.id}
                  data-testid={`card-draft-${draft.id}`}
                  className="border border-border/50 hover:border-emerald-200/60 dark:hover:border-emerald-800/40 transition-all"
                >
                  <CardContent className="p-0">
                    {/* Draft Header */}
                    <button
                      data-testid={`button-expand-draft-${draft.id}`}
                      onClick={() => setExpandedDraft(isExpanded ? null : draft.id)}
                      className="w-full text-left p-4 flex items-start gap-3"
                    >
                      <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shrink-0 shadow-sm">
                        <Mail className="w-4 h-4 text-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <Badge
                            variant="outline"
                            className={`text-[10px] px-1.5 py-0 ${
                              draft.tone === "supportive"
                                ? "bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-800"
                                : "bg-red-50 text-red-600 border-red-200 dark:bg-red-950 dark:text-red-400 dark:border-red-800"
                            }`}
                          >
                            {draft.tone === "supportive" ? "💚 Support" : "🚨 Oppose"}
                          </Badge>
                          {article && (
                            <span className="text-[10px] text-muted-foreground">
                              re: {article.category}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold leading-snug line-clamp-1">
                          {draft.subject}
                        </h3>
                        <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                          {draft.body.slice(0, 100)}...
                        </p>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                      )}
                    </button>

                    {/* Expanded Content */}
                    {isExpanded && (
                      <div className="px-4 pb-4 border-t border-border">
                        {/* Direct Email Recipients */}
                        {emailRecipients.length > 0 && (
                          <div className="mt-4 mb-4">
                            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                              <div className="flex items-center gap-1.5">
                                <Mail className="w-3.5 h-3.5 text-emerald-500" />
                                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                                  Direct Email ({selectedEmails.length} selected)
                                </span>
                              </div>
                              <span className="text-[10px] text-muted-foreground">
                                Routed to: {routingSummary}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {emailRecipients.map((rep) => (
                                <label
                                  key={rep.email}
                                  className="flex items-center gap-2 p-2 rounded-lg border border-border hover:border-emerald-200 dark:hover:border-emerald-800 transition-colors cursor-pointer text-xs"
                                >
                                  <Checkbox
                                    checked={selectedEmails.includes(rep.email)}
                                    onCheckedChange={() => toggleRecipient(draft.id, rep.email)}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-medium truncate">{rep.name}</span>
                                      {rep.party && (
                                        <span className={`text-[9px] font-bold shrink-0 ${
                                          rep.party === "Democrat" ? "text-blue-500" : rep.party === "Republican" ? "text-red-500" : "text-gray-500"
                                        }`}>
                                          ({rep.party === "Democrat" ? "D" : rep.party === "Republican" ? "R" : "I"})
                                        </span>
                                      )}
                                      <span className={`text-[9px] font-medium px-1.5 py-0 rounded border shrink-0 ${ROLE_BADGE_CLASSES[rep.role]}`}>
                                        {ROLE_LABELS[rep.role]}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-muted-foreground truncate">
                                      {rep.title}
                                    </div>
                                  </div>
                                </label>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Contact Form Recipients */}
                        {formRecipients.length > 0 && (
                          <div className="mt-4 mb-4">
                            <div className="flex items-center gap-1.5 mb-2">
                              <Globe className="w-3.5 h-3.5 text-amber-500" />
                              <span className="text-xs font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                                Contact via Web Form ({formRecipients.length})
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground mb-2">
                              {formRecipients.some(r => r.contactUrl?.includes("cornyn"))
                                ? "Cornyn's form will be auto-filled and submitted. Others require a CAPTCHA — click to copy your message and open the form."
                                : "Click each rep to copy your message and open their contact form. Just paste and submit."}
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              {formRecipients.map((rep) => {
                                const canAutoFill = rep.contactUrl?.includes("cornyn");
                                return (
                                  <button
                                    key={rep.contactUrl}
                                    data-testid={`button-form-${rep.name.replace(/\s/g, "-")}`}
                                    onClick={async () => {
                                      const body = personalizeBody(draft.body);
                                      const article = getArticleForDraft(draft);

                                      if (canAutoFill && settings.isConfigured) {
                                        // Auto-fill via server Playwright
                                        toast({ title: `Submitting to ${rep.name}...`, description: "Filling out the contact form automatically..." });
                                        try {
                                          const nameParts = (settings.name || "").split(" ");
                                          const addressParts = (settings.address || "").split(",").map(s => s.trim());
                                          const res = await apiRequest("POST", "/api/fill-form", {
                                            repName: rep.name,
                                            contactUrl: rep.contactUrl,
                                            subject: draft.subject,
                                            body,
                                            userInfo: {
                                              firstName: nameParts[0] || "",
                                              lastName: nameParts.slice(1).join(" ") || "",
                                              email: settings.email || "",
                                              phone: settings.phone || "",
                                              address: addressParts[0] || settings.address || "",
                                              city: addressParts[1] || "",
                                              zip: settings.zip || "",
                                              state: settings.state || "",
                                              category: article?.category || "",
                                            },
                                          });
                                          const result = await res.json();
                                          toast({
                                            title: result.submitted ? `Submitted to ${rep.name}` : `Sent to ${rep.name}`,
                                            description: result.message,
                                          });
                                        } catch (err: any) {
                                          toast({ title: "Auto-fill failed", description: `Falling back to copy & open. ${err.message}`, variant: "destructive" });
                                          // Fallback to copy + open
                                          const fullMsg = `Subject: ${draft.subject}\n\n${body}`;
                                          try { await navigator.clipboard.writeText(fullMsg); } catch {}
                                          window.open(rep.contactUrl, "_blank");
                                        }
                                      } else {
                                        // Copy + open for CAPTCHA forms
                                        const fullMessage = `Subject: ${draft.subject}\n\n${body}`;
                                        try {
                                          await navigator.clipboard.writeText(fullMessage);
                                        } catch {
                                          const ta = document.createElement("textarea");
                                          ta.value = fullMessage;
                                          document.body.appendChild(ta);
                                          ta.select();
                                          document.execCommand("copy");
                                          document.body.removeChild(ta);
                                        }
                                        window.open(rep.contactUrl, "_blank");
                                        toast({
                                          title: `Message copied for ${rep.name}`,
                                          description: "Your letter is on the clipboard. Paste it into the message field on their contact form and hit submit.",
                                        });
                                      }
                                    }}
                                    className={`flex items-center gap-2 p-2 rounded-lg border transition-colors text-xs group text-left cursor-pointer ${
                                      canAutoFill
                                        ? "border-emerald-200/60 dark:border-emerald-800/40 bg-emerald-50/30 dark:bg-emerald-950/10 hover:bg-emerald-100/60 dark:hover:bg-emerald-950/30"
                                        : "border-amber-200/60 dark:border-amber-800/40 bg-amber-50/30 dark:bg-amber-950/10 hover:bg-amber-100/60 dark:hover:bg-amber-950/30"
                                    }`}
                                  >
                                    <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 shadow-sm ${
                                      canAutoFill
                                        ? "bg-gradient-to-br from-emerald-400 to-teal-500"
                                        : "bg-gradient-to-br from-amber-400 to-orange-500"
                                    }`}>
                                      {canAutoFill
                                        ? <Send className="w-3 h-3 text-white" />
                                        : <Copy className="w-3 h-3 text-white" />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-medium truncate">{rep.name}</span>
                                        {rep.party && (
                                          <span className={`text-[9px] font-bold shrink-0 ${
                                            rep.party === "Democrat" ? "text-blue-500" : rep.party === "Republican" ? "text-red-500" : "text-gray-500"
                                          }`}>
                                            ({rep.party === "Democrat" ? "D" : rep.party === "Republican" ? "R" : "I"})
                                          </span>
                                        )}
                                        <span className={`text-[9px] font-medium px-1.5 py-0 rounded border shrink-0 ${ROLE_BADGE_CLASSES[rep.role]}`}>
                                          {ROLE_LABELS[rep.role]}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-muted-foreground truncate">
                                        {rep.title} · {canAutoFill ? "Auto-Submit" : "Copy & Open Form"}
                                      </div>
                                    </div>
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0 group-hover:text-emerald-600 text-muted-foreground" />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* No recipients at all */}
                        {emailRecipients.length === 0 && formRecipients.length === 0 && (
                          <div className="mt-4 mb-4 p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/15 border border-amber-200/50 text-center">
                            <p className="text-sm font-medium mb-1">No representatives found</p>
                            <p className="text-xs text-muted-foreground">
                              Go to Your Info and enter your zip code to find your representatives.
                            </p>
                            <Link href="/settings">
                              <Button size="sm" variant="outline" className="mt-2 text-xs h-7">
                                Set Up
                              </Button>
                            </Link>
                          </div>
                        )}

                        {/* Email Body */}
                        <div className="mb-4">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                              Email Preview
                            </span>
                            <div className="flex gap-1">
                              {formRecipients.length > 0 && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    const body = personalizeBody(draft.body);
                                    copyToClipboard(`Subject: ${draft.subject}\n\n${body}`);
                                  }}
                                  className="h-7 text-xs gap-1 text-amber-600 dark:text-amber-400 hover:text-amber-700"
                                >
                                  <Copy className="w-3 h-3" /> Copy for Forms
                                </Button>
                              )}
                              {!isEditing && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  data-testid={`button-edit-draft-${draft.id}`}
                                  onClick={() => {
                                    setEditingDraft(draft.id);
                                    setEditBody(draft.body);
                                  }}
                                  className="h-7 text-xs gap-1 text-muted-foreground"
                                >
                                  <Pencil className="w-3 h-3" /> Edit
                                </Button>
                              )}
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2">
                              <Textarea
                                value={editBody}
                                onChange={(e) => setEditBody(e.target.value)}
                                className="min-h-[300px] text-xs leading-relaxed font-mono"
                              />
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  data-testid={`button-save-draft-${draft.id}`}
                                  onClick={() =>
                                    updateMutation.mutate({ id: draft.id, body: editBody })
                                  }
                                  disabled={updateMutation.isPending}
                                  className="h-7 text-xs gap-1 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600"
                                >
                                  <Check className="w-3 h-3" /> Save
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditingDraft(null)}
                                  className="h-7 text-xs gap-1"
                                >
                                  <X className="w-3 h-3" /> Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="bg-accent/30 rounded-xl p-4 text-xs leading-relaxed whitespace-pre-wrap border border-border/50 max-h-[300px] overflow-y-auto">
                              <div className="mb-2 pb-2 border-b border-border">
                                <span className="font-semibold">Subject:</span> {draft.subject}
                              </div>
                              {personalizeBody(draft.body)}
                            </div>
                          )}
                        </div>

                        {/* Send Button (only for email recipients) */}
                        {emailRecipients.length > 0 && (
                          <Button
                            data-testid={`button-send-draft-${draft.id}`}
                            onClick={() => handleSend(draft, selectedEmails)}
                            disabled={(settings.sendMode === "gmail" && sendMutation.isPending) || selectedEmails.length === 0}
                            className={`w-full text-white shadow-md gap-2 ${
                              settings.sendMode === "gmail"
                                ? "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600"
                                : "bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600"
                            }`}
                          >
                            {sendMutation.isPending && settings.sendMode === "gmail" ? (
                              <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                Sending...
                              </>
                            ) : settings.sendMode === "gmail" ? (
                              <>
                                <Send className="w-4 h-4" />
                                Send to {selectedEmails.length} recipient{selectedEmails.length !== 1 ? "s" : ""}
                              </>
                            ) : (
                              <>
                                <Mail className="w-4 h-4" />
                                Open {selectedEmails.length} email{selectedEmails.length !== 1 ? "s" : ""} in your email app
                              </>
                            )}
                          </Button>
                        )}

                        {/* If only form recipients exist, show copy+form guidance */}
                        {emailRecipients.length === 0 && formRecipients.length > 0 && (
                          <Button
                            onClick={() => {
                              const body = personalizeBody(draft.body);
                              copyToClipboard(`Subject: ${draft.subject}\n\n${body}`);
                            }}
                            className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-md gap-2"
                          >
                            <Copy className="w-4 h-4" />
                            Copy Message & Use Contact Forms Above
                          </Button>
                        )}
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
