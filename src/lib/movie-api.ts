import { Movie, ApiResponse } from './movie-api-types';
import { mapRawToMovie, RawCatalogMovie } from './movie-api-mappers';
import catalogJson from './ugshacks_catalog.json';

const UPSTREAM_API_BASE = 'https://movie-api.shacks.tech';

/**
 * EliteWatch Movie API Client
 * Uses the local catalog + live API fetch with additive sync (never deletes existing movies).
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

    // 1. Try serverless proxy first
    try {
      const proxyRes = await fetch('/api/movies', { signal: AbortSignal.timeout(5000) });
      if (proxyRes.ok) {
        const json = await proxyRes.json();
        if (Array.isArray(json.data) && json.data.length > 0) {
          added += this.addMovies((json.data as RawCatalogMovie[]).map(mapRawToMovie));
        }
      }
    } catch {
      /* continue */
    }

    // 2. Try direct upstream endpoints
    for (const path of ['/movies', '/latest']) {
      try {
        const res = await fetch(`${UPSTREAM_API_BASE}${path}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 EliteWatch/1.0' },
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = await res.json();
          const raw: RawCatalogMovie[] = [
            ...(Array.isArray(data) ? data : []),
            ...(data.movies || []),
            ...(data.latest || []),
            ...(data.series || []).map((s: RawCatalogMovie) => ({ ...s, is_series: true })),
          ];
          added += this.addMovies(raw.map(mapRawToMovie));
        }
      } catch {
        /* silent */
      }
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

      // Try serverless proxy search first, then direct upstream search
      for (const url of [
        `/api/movies?q=${encodeURIComponent(searchParam)}`,
        `${UPSTREAM_API_BASE}/search?q=${encodeURIComponent(searchParam)}`,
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

    // Sort newest first (by timestamp or numeric external_movie_id)
    list.sort((a, b) => {
      if (a.timestamp && b.timestamp) return b.timestamp.localeCompare(a.timestamp);
      const aNum = Number(a.external_movie_id) || 0;
      const bNum = Number(b.external_movie_id) || 0;
      return bNum - aNum;
    });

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

    return {
      success: true,
      data: list,
      total: list.length,
      source: 'live_api',
      message: `Loaded ${list.length} movies from EliteWatch catalog`,
    };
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
    if (found) return { success: true, data: found, source: 'live_api' };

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
    return [...this.masterCatalog]
      .sort((a, b) => {
        if (a.timestamp && b.timestamp) return b.timestamp.localeCompare(a.timestamp);
        const aNum = Number(a.external_movie_id) || 0;
        const bNum = Number(b.external_movie_id) || 0;
        return bNum - aNum;
      })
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
      .slice(0, limit);
  }
}

export const movieApi = new MovieApiClient();
