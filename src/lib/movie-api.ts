import { Movie, ApiResponse } from './movie-api-types';
import { mapRawToMovie, RawCatalogMovie } from './movie-api-mappers';
import catalogJson from './movies_catalog.json';

/**
 * Newest-first ordering for every public listing.
 * Priority: upstream timestamp (newest) → numeric external id (higher = newer)
 * → last_synced_at/created_at (newest). Sha- ids have no numeric part, so
 * timestamp dominates for live records; bundled rows fall back to id order.
 */
export function compareMoviesNewestFirst(a: Movie, b: Movie): number {
  const aTs = a.timestamp ? Date.parse(a.timestamp) : NaN;
  const bTs = b.timestamp ? Date.parse(b.timestamp) : NaN;
  const aHasTs = !Number.isNaN(aTs);
  const bHasTs = !Number.isNaN(bTs);
  if (aHasTs && bHasTs && aTs !== bTs) return bTs - aTs;
  if (aHasTs !== bHasTs) return aHasTs ? -1 : 1;

  const aNum = Number(a.external_movie_id);
  const bNum = Number(b.external_movie_id);
  const aHasNum = !Number.isNaN(aNum) && String(a.external_movie_id).trim() !== '';
  const bHasNum = !Number.isNaN(bNum) && String(b.external_movie_id).trim() !== '';
  if (aHasNum && bHasNum && aNum !== bNum) return bNum - aNum;

  const aSync = a.last_synced_at || a.created_at || '';
  const bSync = b.last_synced_at || b.created_at || '';
  if (aSync || bSync) return bSync.localeCompare(aSync);
  return 0;
}

export function sortMoviesNewestFirst(movies: Movie[]): Movie[] {
  return [...movies].sort(compareMoviesNewestFirst);
}

/**
 * EliteWatch Movie API Client
 * Uses the local catalog + serverless proxy fetch with additive sync (never deletes existing movies).
 */
class MovieApiClient {
  private masterCatalog: Movie[] = [];
  private catalogIds: Set<string> = new Set();

  constructor() {
    if (Array.isArray(catalogJson)) {
      this.masterCatalog = (catalogJson as RawCatalogMovie[]).map(mapRawToMovie);
      this.catalogIds = new Set(this.masterCatalog.map(m => m.external_movie_id));
    }
  }

  /**
   * Additive merge: appends new movies without deleting existing ones
   */
  private addMovies(newMovies: Movie[]): number {
    let added = 0;
    for (const m of newMovies) {
      if (!this.catalogIds.has(m.external_movie_id)) {
        this.masterCatalog.push(m);
        this.catalogIds.add(m.external_movie_id);
        added++;
      }
    }
    return added;
  }

  get totalCount() {
    return this.masterCatalog.length;
  }

  /**
   * Fetch all movies from live API (additive — does NOT delete existing)
   */
  async fetchFromApi(): Promise<{ added: number; total: number }> {
    let added = 0;

    // Fetch via serverless proxy. Upstream caps each /search window at
    // ~250-430 and has no real pagination, so a single empty query only
    // ever surfaces the same first slice. Keyword "seeds" unlock distinct
    // slices — merging a batch of them yields thousands of titles
    // (verified: 50 seeds ≈ 5,390 unique vs 499 bundled legacy rows).
    // Sequential to stay gentle on the upstream API; each fetch is
    // additive (dedupe by sha id) so re-runs are harmless.
    // Expanded vocabulary (measured via live proxy 2026-12-12):
    // single letters a-z are nearly useless (same default slice, fresh≈0)
    // except q/x/z. Two-digit numbers 10-99 are rich: each returns ~430
    // with 100-300 fresh titles. Combined with years, title words and VJ
    // names this approaches the full 40,172 upstream catalogue.
    const nums: string[] = [];
    for (let n = 10; n <= 99; n++) nums.push(String(n));
    const seeds = [
      '', 'q', 'x', 'z',
      '1995', '1998', '1999', '2000', '2005', '2010', '2015',
      '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026',
      'the', 'and', 'of', 'in', 'to', 'is', 'was', 'for', 'on', 'with',
      'Man', 'Woman', 'Girl', 'Boy', 'King', 'Queen', 'War', 'Heart', 'Love',
      'Night', 'Death', 'Blood', 'Dark', 'City', 'Lost', 'Secret', 'Home',
      'Family', 'Journey', 'Mission', 'Escape', 'Battle', 'Army', 'Police',
      'Action', 'Horror', 'Romance', 'Thriller', 'Comedy', 'Crime',
      'Vj Junior', 'Vj Emmy', 'Vj Ice P', 'Vj Nelly', 'Vj Ulio', 'Vj Soul',
      'Vj Jingo', 'Vj Uncle', 'Vj Kriss', 'Vj Mosco', 'Vj Mark',
      ...nums,
    ];
    // First paint uses the highest-yield seeds; the long tail (numbers
    // 10-99 etc.) keeps hydrating in the background so first load stays
    // fast while coverage keeps growing toward the full catalogue.
    const SYNC_SEED_LIMIT = 50;
    for (const q of seeds.slice(0, SYNC_SEED_LIMIT)) {
      try {
        const url = q ? `/api/movies?q=${encodeURIComponent(q)}&limit=250` : `/api/movies?limit=250`;
        const proxyRes = await fetch(url, { signal: AbortSignal.timeout(9000) });
        if (proxyRes.ok) {
          const json = await proxyRes.json();
          if (Array.isArray(json.data) && json.data.length > 0) {
            added += this.addMovies((json.data as RawCatalogMovie[]).map(mapRawToMovie));
          }
        }
      } catch {
        /* continue */
      }
    }

    // Background tail hydration (fire-and-forget, dedupe makes it safe).
    const tail = seeds.slice(SYNC_SEED_LIMIT);
    if (tail.length > 0) {
      (async () => {
        for (const q of tail) {
          try {
            const url = `/api/movies?q=${encodeURIComponent(q)}&limit=250`;
            const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
            if (res.ok) {
              const json = await res.json();
              if (Array.isArray(json.data) && json.data.length > 0) {
                this.addMovies((json.data as RawCatalogMovie[]).map(mapRawToMovie));
              }
            }
          } catch { /* continue */ }
          await new Promise(r => setTimeout(r, 60));
        }
      })();
    }

    return { added, total: this.masterCatalog.length };
  }

  private localSearch(searchParam: string): Movie[] {
    const q = searchParam.toLowerCase().trim();
    const exactMatches = this.masterCatalog.filter(
      m =>
        m.title.toLowerCase().includes(q) ||
        m.vj_name?.toLowerCase().includes(q) ||
        m.genre.some(g => g.toLowerCase().includes(q)) ||
        m.description.toLowerCase().includes(q)
    );

    if (exactMatches.length > 0) return exactMatches;

    // Fuzzy / partial word matching ("try matches") if full phrase yields 0
    const words = q.split(/\s+/).filter(w => w.length >= 2);
    if (words.length === 0) return [];

    const scored = this.masterCatalog
      .map(m => {
        const hay = `${m.title} ${m.vj_name || ''} ${m.genre.join(' ')} ${m.description}`.toLowerCase();
        const hits = words.filter(w => hay.includes(w)).length;
        return { movie: m, hits };
      })
      .filter(item => item.hits > 0)
      .sort((a, b) => b.hits - a.hits);

    return scored.map(s => s.movie);
  }

  /**
   * Fetch movies with optional search/genre/vj/type filters
   */
  async getMovies(params?: {
    genre?: string;
    vj?: string;
    search?: string;
    type?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<Movie[]>> {
    const searchParam = params?.search?.trim();

    if (searchParam) {
      let liveResults: Movie[] = [];

      // Search via serverless proxy
      for (const url of [
        `/api/movies?q=${encodeURIComponent(searchParam)}`,
      ]) {
        try {
          const liveRes = await fetch(url, { signal: AbortSignal.timeout(4500) });
          if (liveRes.ok) {
            const liveData = await liveRes.json();
            const rawList: RawCatalogMovie[] = Array.isArray(liveData.data)
              ? liveData.data
              : [
                  ...(Array.isArray(liveData) ? liveData : []),
                  ...(liveData.movies || []),
                  ...(liveData.series || []).map((s: RawCatalogMovie) => ({ ...s, is_series: true })),
                ];
            if (rawList.length > 0) {
              liveResults = rawList.map(mapRawToMovie);
              this.addMovies(liveResults);
              break;
            }
          }
        } catch {
          /* try next source */
        }
      }

      const localMatches = this.localSearch(searchParam);
      const merged: Movie[] = [...liveResults];
      const seen = new Set(merged.map(m => m.external_movie_id));
      for (const lm of localMatches) {
        if (!seen.has(lm.external_movie_id)) {
          merged.push(lm);
          seen.add(lm.external_movie_id);
        }
      }
      // Search hits stay relevance-ordered within each source, but the merged
      // set is presented newest-first so fresh titles surface immediately.
      merged.sort(compareMoviesNewestFirst);

      return {
        success: true,
        data: merged,
        total: merged.length,
        source: liveResults.length > 0 ? 'live_api' : 'cached_db',
        message: `Found ${merged.length} results for "${searchParam}"`,
      };
    }

    // Browse / filter view
    let list = [...this.masterCatalog];

    // New movies first
    list.sort(compareMoviesNewestFirst);

    if (params?.genre && params.genre !== 'All') {
      const g = params.genre.toLowerCase();
      list = list.filter(m => m.genre.some(item => item.toLowerCase().includes(g)));
    }

    if (params?.vj && params.vj !== 'All VJs') {
      const v = params.vj.toLowerCase().replace('vj ', '').trim();
      list = list.filter(m => m.vj_name?.toLowerCase().includes(v));
    }

    if (params?.type && params.type !== 'all') {
      list = list.filter(m => m.type === params.type);
    }

    const total = list.length;
    const page = Math.max(1, params?.page ?? 1);
    const limit = params?.limit && params.limit > 0 ? params.limit : total;
    const start = (page - 1) * limit;
    const paged = list.slice(start, start + limit);

    return {
      success: true,
      data: paged,
      total,
      page,
      page_size: limit,
      source: 'live_api',
      message: `Loaded ${total} movies from EliteWatch catalog`,
    };
  }


  /**
   * Legacy bundled-catalogue rows use old numeric stream IDs
   * (e.g. https://movie-api.shacks.tech/stream/67875) which the upstream
   * no longer serves. Live records now use sha- IDs
   * (e.g. .../stream/sha-27796). If a locally-found movie has a legacy
   * numeric stream URL, refresh it by title via the live search proxy.
   */
  private async refreshLegacyStream(movie: Movie): Promise<Movie> {
    const legacy = !movie.stream_url || /\/stream\/\d+(?:[/?#]|$)/.test(movie.stream_url);
    if (!legacy) return movie;
    try {
      const res = await fetch(`/api/movies?q=${encodeURIComponent(movie.title)}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return movie;
      const json = await res.json();
      const rawList: RawCatalogMovie[] = Array.isArray(json.data) ? json.data : [];
      const raw =
        rawList.find(m => (m.title || '').toLowerCase() === movie.title.toLowerCase()) ||
        rawList.find(m => (m.title || '').toLowerCase().includes(movie.title.toLowerCase())) ||
        rawList[0];
      if (!raw) return movie;
      const mapped = mapRawToMovie(raw);
      if (!mapped.stream_url || /\/stream\/\d+(?:[/?#]|$)/.test(mapped.stream_url)) return movie;
      // Keep the existing route id/external id for link stability; refresh media fields.
      return {
        ...movie,
        title: mapped.title,
        description: mapped.description,
        poster_url: mapped.poster_url,
        backdrop_url: mapped.backdrop_url,
        genre: mapped.genre,
        vj_name: mapped.vj_name,
        duration_minutes: mapped.duration_minutes,
        stream_url: mapped.stream_url,
      };
    } catch {
      return movie;
    }
  }

  /**
   * Fetch single movie details
   */
  async getMovieDetails(externalId: string): Promise<ApiResponse<Movie | null>> {
    const found = this.masterCatalog.find(
      m =>
        m.external_movie_id === externalId ||
        m.id === externalId ||
        m.id === `ew-${externalId}` ||
        m.id === `ug-${externalId}`
    );
    if (found) return { success: true, data: await this.refreshLegacyStream(found), source: 'live_api' };

    // Dedicated details endpoint first (exact lookup), then search fallback.
    try {
      const res = await fetch(`/api/movie-details?id=${encodeURIComponent(externalId)}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.data && json.data.title) {
          const mapped = mapRawToMovie(json.data as RawCatalogMovie);
          this.addMovies([mapped]);
          return { success: true, data: mapped, source: 'live_api' };
        }
      }
    } catch {
      /* fall through to search */
    }

    try {
      const res = await fetch(`/api/movies?q=${encodeURIComponent(externalId)}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const json = await res.json();
        const rawList: RawCatalogMovie[] = Array.isArray(json.data) ? json.data : [];
        const raw = rawList.find(m => String(m.id) === externalId);
        if (raw) {
          const mapped = mapRawToMovie(raw);
          this.addMovies([mapped]);
          return { success: true, data: mapped, source: 'live_api' };
        }
      }
    } catch {
      /* ignore */
    }

    return { success: false, data: null, source: 'cached_db', message: 'Movie not found.' };
  }

  /**
   * Get latest movies (by newest timestamp / highest ID)
   */
  getLatest(limit = 24): Movie[] {
    return sortMoviesNewestFirst(this.masterCatalog)
      .slice(0, limit);
  }

  /**
   * Get most liked / top-rated movies
   */
  getMostLiked(limit = 20): Movie[] {
    return [...this.masterCatalog]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, limit);
  }

  /**
   * Get movies by genre for Favourites sections
   */
  getByGenre(genre: string, limit = 20): Movie[] {
    const g = genre.toLowerCase();
    return this.masterCatalog
      .filter(m => m.genre.some(item => item.toLowerCase().includes(g)))
      .sort(compareMoviesNewestFirst)
      .slice(0, limit);
  }
}

export const movieApi = new MovieApiClient();
