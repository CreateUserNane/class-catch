import { effect, Injectable, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';

export interface AppNotification { id: string; title: string; message: string; createdAt: string; read: boolean; }

@Injectable({ providedIn: 'root' })
export class NotificationCenterService {
  private readonly auth = inject(AuthService);
  readonly items = signal<AppNotification[]>(this.read());
  readonly unreadCount = signal(this.items().filter((item) => !item.read).length);

  constructor() {
    effect(() => {
      this.auth.user();
      const items = this.read();
      this.items.set(items);
      this.unreadCount.set(items.filter((item) => !item.read).length);
    });
  }

  add(item: Pick<AppNotification, 'id' | 'title' | 'message'>): void {
    const items = this.items();
    const existing = items.find((notification) => notification.id === item.id);
    if (existing) {
      if (existing.title === item.title && existing.message === item.message) return;
      this.items.set(items.map((notification) => notification.id === item.id
        ? { ...notification, title: item.title, message: item.message }
        : notification));
      this.persist();
      return;
    }
    this.items.set([{ ...item, createdAt: new Date().toISOString(), read: false }, ...items].slice(0, 40));
    this.persist();
  }
  markRead(id: string): void {
    this.items.update((items) => items.map((item) => item.id === id ? { ...item, read: true } : item));
    this.persist();
  }
  markAllRead(): void { this.items.update((items) => items.map((item) => ({ ...item, read: true }))); this.persist(); }
  private persist(): void {
    this.unreadCount.set(this.items().filter((item) => !item.read).length);
    try { localStorage.setItem(this.key(), JSON.stringify(this.items())); } catch { /* The in-memory inbox still works for this session. */ }
  }
  private read(): AppNotification[] {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(this.key()) ?? '[]');
      return Array.isArray(value) ? value.filter((item): item is AppNotification => !!item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.message === 'string' && typeof item.createdAt === 'string' && typeof item.read === 'boolean').slice(0, 40) : [];
    } catch { return []; }
  }
  private key(): string { return `classcatch_notifications_${this.auth.user()?.id ?? 'guest'}`; }
}
