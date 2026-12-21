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
  timestamp?: string;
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
  phone?: string;
  country_code?: string;
  email?: string;
  avatar_url?: string;
  role: 'user' | 'admin';
  created_at?: string;
  last_sign_in_at?: string | null;
  last_checked_in_at?: string | null;
  email_confirmed_at?: string | null;
  free_access?: boolean;
  free_access_granted_at?: string;
  active_plan?: string;
  active_amount?: number | null;
  active_granted_by_admin?: boolean;
  has_active_free_grant?: boolean;
  active_free_grants?: Array<{ plan: string; amount: number; granted_by_admin: boolean; expires_at?: string | null }>;
  subscription_expires_at?: string | null;
}

export interface WatchHistoryItem {
  id: string;
  user_id: string;
  external_movie_id: string;
  title?: string;
  poster_url?: string;
  movie?: Movie;
  progress_seconds: number;
  duration_seconds: number;
  completed: boolean;
  last_watched_at: string;
}

export interface DownloadHistoryItem {
  id: string;
  user_id: string;
  external_movie_id: string;
  title: string;
  poster_url: string;
  downloaded_at: string;
  file_size?: string;
}

export interface MyListItem {
  id: string;
  user_id: string;
  external_movie_id: string;
  movie?: Movie;
  created_at: string;
}

export type SubscriptionPlan = 'free' | 'daily' | 'weekly' | 'monthly';

export interface Subscription {
  id: string;
  user_id: string;
  plan: SubscriptionPlan;
  status: 'active' | 'expired' | 'canceled' | 'pending';
  amount: number;
  currency: 'UGX';
  starts_at: string;
  expires_at: string;
  created_at: string;
  granted_by_admin?: boolean;
}

export interface SubscriptionPlanConfig {
  key: SubscriptionPlan;
  name: string;
  price: number;
  period: string;
  durationDays: number;
  enabled: boolean;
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

export interface Notification {
  id: string;
  user_id: string | 'all';
  title: string;
  message: string;
  read: boolean;
  created_at: string;
  sent_by_admin?: string;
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
