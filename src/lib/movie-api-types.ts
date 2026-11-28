export interface Movie {
  id: string;
  external_movie_id: string;
  title: string;
  description: string;
  poster_url: string;
  backdrop_url: string;
  release_year: number;
  rating: number;
  genre: string[];
  vj_name?: string | null;
  duration_minutes?: number;
  trailer_url?: string;
  stream_url?: string;
  is_featured?: boolean;
  is_trending?: boolean;
  type?: 'movie' | 'series';
  total_episodes?: number;
  external_metadata?: Record<string, unknown>;
  last_synced_at?: string;
  created_at?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  count?: number;
}

export interface UserProfile {
  id: string;
  username: string;
  full_name: string;
  avatar_url?: string;
  role: 'user' | 'admin';
  created_at?: string;
}

export interface WatchHistoryItem {
  id: string;
  user_id: string;
  external_movie_id: string;
  movie?: Movie;
  progress_seconds: number;
  duration_seconds: number;
  completed: boolean;
  last_watched_at: string;
}

export interface MyListItem {
  id: string;
  user_id: string;
  external_movie_id: string;
  movie?: Movie;
  created_at: string;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan: 'free' | 'premium_monthly' | 'premium_yearly';
  status: 'active' | 'expired' | 'canceled' | 'pending';
  amount: number;
  currency: 'UGX';
  starts_at: string;
  expires_at: string;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  user_id: string;
  provider: string;
  provider_transaction_id: string;
  amount: number;
  currency: 'UGX';
  status: 'pending' | 'verified' | 'failed';
  verified_at?: string | null;
  created_at: string;
}

export interface ApiSyncLog {
  id: string;
  task_name: string;
  status: 'success' | 'failed' | 'partial';
  records_processed: number;
  error_message?: string | null;
  started_at: string;
  completed_at: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  total?: number;
  page?: number;
  page_size?: number;
  source: 'live_api' | 'cached_db' | 'fallback_sample';
  message?: string;
}
