import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, catchError, of } from 'rxjs';
import { AuthResponse } from '../models/auth-response';
import { User } from '../models/user';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly apiUrl = environment.apiUrl;
  private readonly tokenKey = 'classcatch_token';
  private readonly userKey = 'classcatch_user';
  private sessionToken: string | null = null;

  user = signal<User | null>(null);

  constructor(private readonly http: HttpClient) {
    this.restoreSession();
  }

  register(payload: {
    name: string;
    email: string;
    password: string;
    password_confirmation: string;
    role: 'teacher' | 'student';
  }): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/register`, payload)
      .pipe(tap((response) => this.setSession(response)));
  }

  login(payload: { email: string; password: string }): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/login`, payload)
      .pipe(tap((response) => this.setSession(response)));
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/logout`, {}).pipe(
      tap(() => this.clearSession()),
      catchError(() => {
        this.clearSession();
        return of(void 0);
      }),
    );
  }

  getUser(): Observable<User> {
    const token = this.getToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

    return this.http.get<User>(`${this.apiUrl}/user`, { headers }).pipe(
      tap((user) => this.user.set(user)),
    );
  }

  updateProfile(name: string): Observable<User> {
    const token = this.getToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
    return this.http.put<User>(`${this.apiUrl}/user`, { name }, { headers }).pipe(
      tap((user) => {
        this.user.set(user);
        try { localStorage.setItem(this.userKey, JSON.stringify(user)); } catch { /* Keep this tab's profile current. */ }
      }),
    );
  }

  getToken(): string | null {
    if (this.sessionToken) {
      return this.sessionToken;
    }

    try {
      return localStorage.getItem(this.tokenKey);
    } catch {
      return null;
    }
  }

  isLoggedIn(): boolean {
    return this.getToken() !== null;
  }

  clearSession(): void {
    this.sessionToken = null;

    try {
      localStorage.removeItem(this.tokenKey);
      localStorage.removeItem(this.userKey);
    } catch {
      // Keep logout usable when browser storage is unavailable.
    }

    this.user.set(null);
  }

  private setSession(response: AuthResponse): void {
    this.sessionToken = response.token;

    try {
      localStorage.setItem(this.tokenKey, response.token);
      localStorage.setItem(this.userKey, JSON.stringify(response.user));
    } catch {
      // Keep the current session usable for this tab when persistence is blocked.
    }

    this.user.set(response.user);
  }

  private restoreSession(): void {
    const token = this.getToken();
    if (!token) {
      return;
    }

    let storedUser: string | null;

    try {
      storedUser = localStorage.getItem(this.userKey);
    } catch {
      return;
    }

    if (storedUser) {
      try {
        const user: unknown = JSON.parse(storedUser);
        if (
          user &&
          typeof user === 'object' &&
          'id' in user && Number.isInteger(user.id) &&
          'name' in user && typeof user.name === 'string' &&
          'email' in user && typeof user.email === 'string' &&
          'role' in user && (user.role === 'teacher' || user.role === 'student')
        ) {
          this.user.set(user as User);
        } else {
          this.clearSession();
        }
      } catch {
        this.clearSession();
      }
    }
  }
}
