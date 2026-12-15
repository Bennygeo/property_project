import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { Property } from '../models/property.model';
import { parsePriceToNumber } from '../utils/price-helper';

export interface AiHighlight {
  propertyId: string;
  tag: string;
  tagTone: 'sage' | 'gold' | 'terracotta';
  reason: string;
}

export interface AiSearchResponse {
  answer: string;
  highlights: AiHighlight[];
  matchedPropertyIds: string[];
  followUps: string[];
  model: string;
  provider: 'gemini_live' | 'local_smart_fallback' | string;
  cached?: boolean;
}

export interface AiStatusResponse {
  model: string;
  geminiConfigured: boolean;
  mode: string;
}

export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiInventoryItem {
  id: string;
  title: string;
  propertyType: string;
  listingOrigin: string;
  locality: string;
  city: string;
  district: string;
  price: string;
  priceNum: number;
  pricePerSqFt: string;
  sqft: string;
  bhkBadge: string;
  facingOrView: string;
  sellerType: string;
  possessionStatus: string;
  developerName: string;
  rera: string;
  isNegotiable: boolean;
  highlights: string[];
  latitude?: number | null;
  longitude?: number | null;
}

@Injectable({
  providedIn: 'root'
})
export class AiSearchService {
  private http = inject(HttpClient);
  private endpoint = `${environment.apiUrl}/ai/search.php`;

  checkStatus(): Observable<AiStatusResponse> {
    return this.http.get<{ success: boolean; data: AiStatusResponse }>(`${this.endpoint}?action=status`).pipe(
      map(res => res.data),
      catchError(() => of({
        model: 'gemini-3.5-flash-lite',
        geminiConfigured: false,
        mode: 'local_smart_fallback'
      }))
    );
  }

  toInventoryPayload(properties: Property[]): AiInventoryItem[] {
    return properties.slice(0, 80).map(p => ({
      id: p.id,
      title: p.title,
      propertyType: p.propertyType,
      listingOrigin: p.listingOrigin || 'new_project',
      locality: p.locality,
      city: p.city,
      district: p.district || '',
      price: p.price,
      priceNum: parsePriceToNumber(p.price),
      pricePerSqFt: p.pricePerSqFt,
      sqft: p.sqft,
      bhkBadge: p.bhkBadge || '',
      facingOrView: p.facingOrView || '',
      sellerType: p.sellerType || 'developer',
      possessionStatus: p.possessionStatus || '',
      developerName: p.developerName || '',
      rera: p.badges?.rera || '',
      isNegotiable: !!p.isNegotiable,
      highlights: (p.highlights || []).slice(0, 4),
      latitude: p.latitude ?? null,
      longitude: p.longitude ?? null
    }));
  }

  ask(
    query: string,
    categoryFilter: string,
    history: AiChatTurn[],
    properties: Property[]
  ): Observable<AiSearchResponse> {
    return this.http.post<{ success: boolean; data: AiSearchResponse }>(this.endpoint, {
      query,
      categoryFilter,
      history: history.slice(-6),
      inventory: this.toInventoryPayload(properties)
    }).pipe(
      map(res => res.data)
    );
  }
}
