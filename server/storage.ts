import type { Article, InsertArticle, EmailDraft, InsertEmailDraft } from "@shared/schema";

export interface IStorage {
  // Articles
  getArticles(category?: string, isLocal?: boolean): Promise<Article[]>;
  getArticle(id: number): Promise<Article | undefined>;
  createArticle(article: InsertArticle): Promise<Article>;
  getArticlesByCategory(category: string): Promise<Article[]>;
  searchArticles(query: string): Promise<Article[]>;

  // Email Drafts
  getEmailDrafts(status?: string): Promise<EmailDraft[]>;
  getEmailDraft(id: number): Promise<EmailDraft | undefined>;
  createEmailDraft(draft: InsertEmailDraft): Promise<EmailDraft>;
  updateEmailDraft(id: number, updates: Partial<EmailDraft>): Promise<EmailDraft | undefined>;
  deleteEmailDraft(id: number): Promise<void>;
}

export class MemStorage implements IStorage {
  private articles: Map<number, Article> = new Map();
  private emailDrafts: Map<number, EmailDraft> = new Map();
  private articleId = 1;
  private draftId = 1;

  async getArticles(category?: string, isLocal?: boolean): Promise<Article[]> {
    let results = Array.from(this.articles.values());
    if (category) {
      results = results.filter(a => a.category === category);
    }
    if (isLocal !== undefined) {
      results = results.filter(a => a.isLocal === isLocal);
    }
    return results.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  }

  async getArticle(id: number): Promise<Article | undefined> {
    return this.articles.get(id);
  }

  async createArticle(article: InsertArticle): Promise<Article> {
    const id = this.articleId++;
    const newArticle: Article = { ...article, id, isLocal: article.isLocal ?? false, country: article.country ?? null, lat: article.lat ?? null, lng: article.lng ?? null, perpetrator: article.perpetrator ?? null, affectedGroup: article.affectedGroup ?? null, connections: article.connections ?? null };
    this.articles.set(id, newArticle);
    return newArticle;
  }

  async getArticlesByCategory(category: string): Promise<Article[]> {
    return Array.from(this.articles.values())
      .filter(a => a.category === category)
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  }

  async searchArticles(query: string): Promise<Article[]> {
    const q = query.toLowerCase();
    return Array.from(this.articles.values())
      .filter(a => a.title.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q) || a.region.toLowerCase().includes(q))
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  }

  async getEmailDrafts(status?: string): Promise<EmailDraft[]> {
    let results = Array.from(this.emailDrafts.values());
    if (status) {
      results = results.filter(d => d.status === status);
    }
    return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async getEmailDraft(id: number): Promise<EmailDraft | undefined> {
    return this.emailDrafts.get(id);
  }

  async createEmailDraft(draft: InsertEmailDraft): Promise<EmailDraft> {
    const id = this.draftId++;
    const newDraft: EmailDraft = { ...draft, id, tone: draft.tone ?? "urgent", status: draft.status ?? "draft", sentTo: draft.sentTo ?? null, sentAt: draft.sentAt ?? null };
    this.emailDrafts.set(id, newDraft);
    return newDraft;
  }

  async updateEmailDraft(id: number, updates: Partial<EmailDraft>): Promise<EmailDraft | undefined> {
    const draft = this.emailDrafts.get(id);
    if (!draft) return undefined;
    const updated = { ...draft, ...updates };
    this.emailDrafts.set(id, updated);
    return updated;
  }

  async deleteEmailDraft(id: number): Promise<void> {
    this.emailDrafts.delete(id);
  }
}

export const storage = new MemStorage();
