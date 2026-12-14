import { Component, OnInit, ViewChild, ElementRef, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PropertyService } from '../../../../core/services/property.service';
import { AuthService } from '../../../../core/services/auth.service';
import { AiSearchService, AiHighlight, AiChatTurn } from '../../../../core/services/ai-search.service';
import { Property } from '../../../../core/models/property.model';
import { PropertyCardComponent } from '../../../home/components/property-card/property-card.component';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  highlights?: AiHighlight[];
  matchedProperties?: Property[];
  followUps?: string[];
  provider?: string;
  cached?: boolean;
  timestamp: number;
}

export interface AiChatSession {
  id: string;
  title: string;
  updatedAt: number;
  messages: AiChatMessage[];
}

const STORAGE_KEY = 'fap_ai_chat_sessions_v1';

@Component({
  selector: 'app-ai-search-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PropertyCardComponent],
  templateUrl: './ai-search-page.component.html',
  styleUrls: ['./ai-search-page.component.css']
})
export class AiSearchPageComponent implements OnInit {
  readonly propertyService = inject(PropertyService);
  readonly authService = inject(AuthService);
  private readonly aiSearchService = inject(AiSearchService);

  @ViewChild('chatScrollAnchor') private chatScrollAnchor?: ElementRef<HTMLDivElement>;
  @ViewChild('composerInput') private composerInput?: ElementRef<HTMLTextAreaElement>;

  readonly isSidebarOpen = signal<boolean>(true);
  readonly isLoading = signal<boolean>(false);
  readonly isListening = signal<boolean>(false);
  readonly geminiConfigured = signal<boolean>(false);
  readonly activeCategory = signal<'all' | 'plots' | 'resale-plots' | 'apartments'>('all');
  readonly sessions = signal<AiChatSession[]>([]);
  readonly activeSessionId = signal<string | null>(null);

  draftQuery = '';

  readonly starterPrompts: Array<{ label: string; prompt: string; tone: 'sage' | 'gold' | 'terracotta' }> = [
    {
      label: '2 BHK Ready Flat',
      prompt: '2 BHK ready-to-move flat in Adyar or Chromepet under 1.3 Cr, direct owner',
      tone: 'terracotta'
    },
    {
      label: 'Resale Plot < 50L',
      prompt: 'Direct owner resale plot in Oragadam under 50L with clear patta',
      tone: 'gold'
    },
    {
      label: 'CMDA Gated Plots',
      prompt: 'Compare verified CMDA gated plot projects and show best price per sq.ft',
      tone: 'sage'
    },
    {
      label: 'Apartments & UDS',
      prompt: 'Compare 2 BHK and 3 BHK apartments in Medavakkam, Porur or OMR with UDS details',
      tone: 'terracotta'
    }
  ];

  readonly activeSession = computed(() => {
    if (!this.authService.isLoggedIn()) return null;
    const id = this.activeSessionId();
    return this.sessions().find(s => s.id === id) ?? null;
  });

  readonly activeMessages = computed(() => this.activeSession()?.messages ?? []);
  readonly hasConversation = computed(() => this.activeMessages().length > 0);

  readonly speechSupported = typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  ngOnInit(): void {
    if (typeof window !== 'undefined' && window.innerWidth < 960) {
      this.isSidebarOpen.set(false);
    }

    this.restoreSessions();
    this.aiSearchService.checkStatus().subscribe(status => {
      this.geminiConfigured.set(!!status?.geminiConfigured);
    });

    if (this.propertyService.allProperties().length === 0) {
      this.propertyService.loadPropertiesFromApi({ limit: 100 });
    }
  }

  toggleSidebar(): void {
    this.isSidebarOpen.update(v => !v);
  }

  setCategory(cat: 'all' | 'plots' | 'resale-plots' | 'apartments'): void {
    this.activeCategory.set(cat);
  }

  startNewChat(): void {
    this.activeSessionId.set(null);
    this.draftQuery = '';
    setTimeout(() => this.composerInput?.nativeElement?.focus(), 40);
  }

  selectSession(sessionId: string): void {
    this.activeSessionId.set(sessionId);
    if (typeof window !== 'undefined' && window.innerWidth < 960) {
      this.isSidebarOpen.set(false);
    }
    this.scrollToBottom();
  }

  deleteSession(sessionId: string, event: Event): void {
    event.stopPropagation();
    const updated = this.sessions().filter(s => s.id !== sessionId);
    this.sessions.set(updated);
    if (this.activeSessionId() === sessionId) {
      this.activeSessionId.set(updated[0]?.id ?? null);
    }
    this.persistSessions();
  }

  onComposerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.submitQuery();
    }
  }

  openSignIn(): void {
    this.authService.openOtpModal();
  }

  submitQuery(overrideText?: string): void {
    if (!this.authService.isLoggedIn()) {
      this.authService.openOtpModal();
      return;
    }

    const text = (overrideText ?? this.draftQuery).trim();
    if (!text || this.isLoading()) return;

    this.draftQuery = '';

    // Ensure a session exists
    let sessionId = this.activeSessionId();
    if (!sessionId) {
      sessionId = 'chat_' + Date.now();
      const newSession: AiChatSession = {
        id: sessionId,
        title: text.length > 42 ? text.slice(0, 42) + '...' : text,
        updatedAt: Date.now(),
        messages: []
      };
      this.sessions.update(list => [newSession, ...list].slice(0, 20));
      this.activeSessionId.set(sessionId);
    }

    const userMsg: AiChatMessage = {
      id: 'u_' + Date.now(),
      role: 'user',
      text,
      timestamp: Date.now()
    };

    const priorTurns: AiChatTurn[] = (this.activeSession()?.messages ?? [])
      .slice(-6)
      .map(m => ({ role: m.role, text: m.text }));

    this.appendMessage(sessionId, userMsg);
    this.isLoading.set(true);
    this.scrollToBottom();

    const inventory = this.propertyService.allProperties();

    this.aiSearchService.ask(text, this.activeCategory(), priorTurns, inventory).subscribe({
      next: res => {
        const idMap = new Map(inventory.map(p => [p.id, p]));
        const matchedProperties = (res.matchedPropertyIds || [])
          .map(id => idMap.get(id))
          .filter((p): p is Property => !!p);

        const aiMsg: AiChatMessage = {
          id: 'a_' + Date.now(),
          role: 'assistant',
          text: res.answer || 'Here are the closest verified matches from our registry.',
          highlights: res.highlights || [],
          matchedProperties,
          followUps: res.followUps || [],
          provider: res.provider,
          cached: res.cached,
          timestamp: Date.now()
        };
        this.appendMessage(sessionId!, aiMsg);
        this.isLoading.set(false);
        this.scrollToBottom();
      },
      error: () => {
        const aiMsg: AiChatMessage = {
          id: 'a_' + Date.now(),
          role: 'assistant',
          text: 'Unable to reach the AI search service right now. Please try again in a moment or use standard filters on the Search page.',
          followUps: ['Retry search', 'Show 2 BHK flats', 'Show resale plots'],
          timestamp: Date.now()
        };
        this.appendMessage(sessionId!, aiMsg);
        this.isLoading.set(false);
        this.scrollToBottom();
      }
    });
  }

  toggleVoiceInput(): void {
    if (!this.authService.isLoggedIn()) {
      this.authService.openOtpModal();
      return;
    }
    if (!this.speechSupported || this.isListening()) return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    this.isListening.set(true);
    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        this.draftQuery = this.draftQuery ? `${this.draftQuery} ${transcript}` : transcript;
      }
      this.isListening.set(false);
    };
    recognition.onerror = () => this.isListening.set(false);
    recognition.onend = () => this.isListening.set(false);
    recognition.start();
  }

  getPropertyTitleById(id: string): string {
    return this.propertyService.allProperties().find(p => p.id === id)?.title || 'Verified Property';
  }

  formatAnswerLines(text: string): string[] {
    return (text || '')
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean);
  }

  private appendMessage(sessionId: string, msg: AiChatMessage): void {
    this.sessions.update(list =>
      list.map(s =>
        s.id === sessionId
          ? { ...s, updatedAt: Date.now(), messages: [...s.messages, msg] }
          : s
      )
    );
    this.persistSessions();
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      this.chatScrollAnchor?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
  }

  private persistSessions(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      // Strip full Property objects before storing to keep localStorage lightweight
      const compact = this.sessions().slice(0, 15).map(s => ({
        ...s,
        messages: s.messages.map(m => ({
          ...m,
          matchedPropertyIds: m.matchedProperties?.map(p => p.id) || [],
          matchedProperties: undefined
        }))
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {}
  }

  private restoreSessions(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const inventoryMap = new Map(this.propertyService.allProperties().map(p => [p.id, p]));
      const restored: AiChatSession[] = parsed.map((s: any) => ({
        id: String(s.id),
        title: String(s.title || 'Property Search'),
        updatedAt: Number(s.updatedAt || Date.now()),
        messages: Array.isArray(s.messages)
          ? s.messages.map((m: any) => ({
              ...m,
              matchedProperties: Array.isArray(m.matchedPropertyIds)
                ? m.matchedPropertyIds.map((id: string) => inventoryMap.get(id)).filter((p: Property | undefined): p is Property => !!p)
                : []
            }))
          : []
      }));
      this.sessions.set(restored);
    } catch {}
  }
}
