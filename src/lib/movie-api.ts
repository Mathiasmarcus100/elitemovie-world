import { Movie, ApiResponse } from './movie-api-types';
import { mapRawToMovie, RawCatalogMovie, isAdultMovieRecord } from './movie-api-mappers';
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
  private liveLatest: Movie[] = [];

  constructor() {
    if (Array.isArray(catalogJson)) {
      this.masterCatalog = (catalogJson as RawCatalogMovie[])
        .filter(raw => !isAdultMovieRecord(raw))
        .map(mapRawToMovie)
        .filter(m => !isAdultMovieRecord(m));
      this.catalogIds = new Set(this.masterCatalog.map(m => m.external_movie_id));
    }
  }

  /**
   * Additive merge + update: inserts new movies and updates existing ones
   * when newer metadata (timestamp or stream_url) arrives from live API.
   */
  private addMovies(newMovies: Movie[]): number {
    let added = 0;
    for (const m of newMovies) {
      if (isAdultMovieRecord(m)) continue;
      if (!this.catalogIds.has(m.external_movie_id)) {
        this.masterCatalog.push(m);
        this.catalogIds.add(m.external_movie_id);
        added++;
      } else {
        const idx = this.masterCatalog.findIndex(x => x.external_movie_id === m.external_movie_id);
        if (idx !== -1) {
          const existing = this.masterCatalog[idx];
          const mTs = m.timestamp ? Date.parse(m.timestamp) : NaN;
          const eTs = existing.timestamp ? Date.parse(existing.timestamp) : NaN;
          const nextTs =
            m.timestamp && (!existing.timestamp || (!Number.isNaN(mTs) && !Number.isNaN(eTs) && mTs > eTs))
              ? m.timestamp
              : existing.timestamp;
          const nextStream = m.stream_url && (!existing.stream_url || /shacks\.tech/i.test(existing.stream_url))
            ? m.stream_url
            : existing.stream_url;
          if (nextTs !== existing.timestamp || nextStream !== existing.stream_url) {
            this.masterCatalog[idx] = { ...existing, timestamp: nextTs, stream_url: nextStream };
          }
        }
      }
    }
    return added;
  }

  /** True catalogue size in the DB (set from the cache API's `total`).
   *  masterCatalog.length is only this device's loaded subset and varies
   *  per visit — never display it as the catalogue total. */
  dbTotal = 0;
  get totalCount() {
    return this.dbTotal > 0 ? this.dbTotal : this.masterCatalog.length;
  }

  /**
   * Fetch all movies from live API (additive — does NOT delete existing)
   */
  // Local persistence: repeat visits render instantly from localStorage;
  // the server cache (source=cache) refreshes in as few requests as possible.
  private static LS_KEY = 'ew_catalog_v7';
  private static LS_MAX = 4000; // keep under typical 5MB quota with descriptions trimmed

  private persistLocal() {
    try {
      const slim = this.masterCatalog.slice(0, MovieApiClient.LS_MAX).map(m => ({
        external_movie_id: m.external_movie_id, title: m.title, description: (m.description || '').slice(0, 240),
        poster_url: m.poster_url, backdrop_url: m.backdrop_url, release_year: m.release_year, rating: m.rating,
        genre: m.genre, vj_name: m.vj_name, duration_minutes: m.duration_minutes, stream_url: m.stream_url,
        type: m.type, timestamp: m.timestamp,
      }));
      localStorage.setItem(MovieApiClient.LS_KEY, JSON.stringify(slim));
    } catch { /* quota/unavailable — ignore */ }
  }

  private loadLocal(): number {
    try {
      const raw = localStorage.getItem(MovieApiClient.LS_KEY);
      if (!raw) return 0;
      const arr = JSON.parse(raw) as Movie[];
      if (!Array.isArray(arr)) return 0;
      return this.addMovies(arr);
    } catch { return 0; }
  }

  /**
   * Fast load path (replaces the old 150-seed sequential crawl):
   *  1. localStorage snapshot (if any) — instant
   *  2. ONE source=cache page from Supabase via /api/movies (DB-backed, paged)
   *  3. Background: a small rotating slice of live seeds (2-3 per load,
   *     persisted server-side by the proxy's write-through upsert) so the
   *     DB cache keeps growing without blocking first paint.
   */
  private backgroundSynced = false;

  async fetchFromApi(): Promise<{ added: number; total: number }> {
    let added = this.loadLocal();

    const [cacheRes, liveRes] = await Promise.allSettled([
      fetch('/api/movies?source=cache&limit=1000&page=1', { signal: AbortSignal.timeout(8000) }),
      fetch('/api/movies?limit=250', { signal: AbortSignal.timeout(12000) }),
    ]);

    if (cacheRes.status === 'fulfilled' && cacheRes.value.ok) {
      try {
        const json = await cacheRes.value.json();
        if (typeof json.total === 'number' && json.total > 0) this.dbTotal = json.total;
        if (Array.isArray(json.data) && json.data.length > 0) {
          added += this.addMovies((json.data as RawCatalogMovie[]).map(mapRawToMovie));
        }
      } catch { /* ignore */ }
    }

    if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
      try {
        const json = await liveRes.value.json();
        if (Array.isArray(json.data) && json.data.length > 0) {
          const baseMs = Date.now();
          const mappedLive = (json.data as RawCatalogMovie[]).map((raw, idx) => {
            const m = mapRawToMovie(raw);
            // Preserve upstream newest-first order even when an item omits `timestamp`
            if (!m.timestamp) {
              m.timestamp = new Date(baseMs - idx * 1000).toISOString();
            }
            return m;
          });
          this.liveLatest = mappedLive;
          added += this.addMovies(mappedLive);
        }
      } catch { /* ignore */ }
    }

    this.persistLocal();

    if (this.backgroundSynced) {
      return { added, total: this.masterCatalog.length };
    }
    this.backgroundSynced = true;

    // Background cache fill (capped at 3 pages, once per session)
    (async () => {
      const PAGE = 1000;
      for (let page = 2; page <= 4; page++) {
        try {
          const r = await fetch(`/api/movies?source=cache&limit=${PAGE}&page=${page}`, { signal: AbortSignal.timeout(8000) });
          if (!r.ok) break;
          const j = await r.json();
          if (typeof j.total === 'number' && j.total > 0) this.dbTotal = j.total;
          if (!Array.isArray(j.data) || j.data.length === 0) break;
          const n = this.addMovies((j.data as RawCatalogMovie[]).map(mapRawToMovie));
          this.persistLocal();
          if (j.data.length < PAGE && n === 0) break;
          if (this.dbTotal > 0 && this.masterCatalog.length >= this.dbTotal) break;
        } catch { break; }
        await new Promise(r2 => setTimeout(r2, 150));
      }
      this.persistLocal();
    })();

    // Background refresh: rotate through seeds by day so repeated visits
    // gradually widen coverage. Rotating index = day-of-year % seeds.length.
    (async () => {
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
      const day = Math.floor(Date.now() / 86400000);
      const start = (day * 3) % seeds.length;
      const batch = [0, 1, 2].map(i => seeds[(start + i) % seeds.length]);
      let dirty = false;
      for (const q of batch) {
        try {
          const url = q ? `/api/movies?q=${encodeURIComponent(q)}&limit=250` : `/api/movies?limit=250`;
          const r = await fetch(url, { signal: AbortSignal.timeout(9000) });
          if (r.ok) {
            const j = await r.json();
            if (Array.isArray(j.data) && j.data.length > 0) {
              this.addMovies((j.data as RawCatalogMovie[]).map(mapRawToMovie));
              dirty = true;
            }
          }
        } catch { /* continue */ }
        await new Promise(r2 => setTimeout(r2, 80));
      }
      if (dirty) this.persistLocal();
    })();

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

    // Browse / filter view — SERVER-paged: fetch only the page being viewed
    // from the DB cache (source=cache carries filters + exact filtered
    // total), so browsing reaches the WHOLE catalogue instead of ending
    // when this device's locally loaded subset runs out. Falls back to
    // filtering the local catalog if the server page is empty/unreachable.
    {
      const page = Math.max(1, params?.page ?? 1);
      const limit = params?.limit && params.limit > 0 ? params.limit : 60;
      const qs = new URLSearchParams({ source: 'cache', limit: String(limit), page: String(page) });
      if (params?.genre && params.genre !== 'All') qs.set('genre', params.genre);
      if (params?.vj && params.vj !== 'All VJs') qs.set('vj', params.vj);
      if (params?.type && params.type !== 'all') qs.set('type', params.type);
      try {
        const r = await fetch(`/api/movies?${qs.toString()}`, { signal: AbortSignal.timeout(12000) });
        if (r.ok) {
          const j = await r.json();
          const rows: RawCatalogMovie[] = Array.isArray(j.data) ? j.data : [];
          const total = typeof j.total === 'number' ? j.total : rows.length;
          if (rows.length > 0) {
            const mapped = rows.map(mapRawToMovie);
            this.addMovies(mapped);
            return {
              success: true,
              data: mapped,
              total,
              page,
              page_size: limit,
              source: 'cached_db' as const,
              message: `Loaded page ${page} (${mapped.length} of ${total})`,
            };
          }
          // If page 1 returned 0 for a genre/vj filter (e.g. War/History), try live search by genre before local fallback
          if (page === 1 && params?.genre && params.genre !== 'All') {
            const liveGenreRes = await fetch(`/api/movies?q=${encodeURIComponent(params.genre)}&limit=120`, { signal: AbortSignal.timeout(8000) });
            if (liveGenreRes.ok) {
              const lj = await liveGenreRes.json();
              const liveRows: RawCatalogMovie[] = Array.isArray(lj.data) ? lj.data : [];
              if (liveRows.length > 0) {
                const mappedLive = liveRows.map(mapRawToMovie);
                this.addMovies(mappedLive);
                return {
                  success: true,
                  data: mappedLive,
                  total: mappedLive.length,
                  page: 1,
                  page_size: limit,
                  source: 'live_api' as const,
                  message: `Loaded ${mappedLive.length} ${params.genre} titles`,
                };
              }
            }
          }
        }
      } catch { /* fall through to local filtering */ }
    }

    // Local fallback (offline / cache miss): filter the in-memory catalog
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
    const isLegacyUrl = (u?: string) =>
      !u || /\/stream\/\d+(?:[/?#]|$)/.test(u) || /movie-api\.shacks\.tech/i.test(u);
    if (!isLegacyUrl(movie.stream_url)) return movie;

    // 1. Try exact ID lookup on /api/movie-details first
    try {
      const detRes = await fetch(`/api/movie-details?id=${encodeURIComponent(movie.external_movie_id)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (detRes.ok) {
        const detJson = await detRes.json();
        if (detJson.data && detJson.data.title) {
          const mapped = mapRawToMovie(detJson.data as RawCatalogMovie);
          if (!isLegacyUrl(mapped.stream_url)) {
            return { ...movie, ...mapped, id: movie.id, external_movie_id: movie.external_movie_id };
          }
        }
      }
    } catch { /* fall through to title search */ }

    // 2. Fallback: search by title on the live proxy
    try {
      const res = await fetch(`/api/movies?q=${encodeURIComponent(movie.title)}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const json = await res.json();
        const rawList: RawCatalogMovie[] = Array.isArray(json.data) ? json.data : [];
        const raw =
          rawList.find(m => (m.title || '').toLowerCase() === movie.title.toLowerCase()) ||
          rawList.find(m => (m.title || '').toLowerCase().includes(movie.title.toLowerCase())) ||
          rawList[0];
        if (raw) {
          const mapped = mapRawToMovie(raw);
          if (!isLegacyUrl(mapped.stream_url)) {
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
          }
        }
      }
    } catch { /* ignore */ }

    // Never return a dead shacks.tech URL to the player
    return { ...movie, stream_url: '' };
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
   * Get latest movies (prioritizing newest uploads from the live API,
   * and capping repeated episodes/parts of a single series so one upload
   * batch cannot monopolize the entire row).
   */
  getLatest(limit = 40): Movie[] {
    const combined: Movie[] = [];
    const seenIds = new Set<string>();

    for (const m of this.liveLatest) {
      if (!seenIds.has(m.external_movie_id)) {
        combined.push(m);
        seenIds.add(m.external_movie_id);
      }
    }
    for (const m of sortMoviesNewestFirst(this.masterCatalog)) {
      if (!seenIds.has(m.external_movie_id)) {
        combined.push(m);
        seenIds.add(m.external_movie_id);
      }
    }

    const seriesKey = (title: string) =>
      title
        .toLowerCase()
        .replace(/\b(season|episode|ep|part|pt|vol)\s*\d+\b/gi, '')
        .replace(/\bs\d+\s*e\d+\b/gi, '')
        .replace(/\s+\d+$/, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const counts = new Map<string, number>();
    const picked: Movie[] = [];
    for (const m of combined) {
      const key = seriesKey(m.title) || m.external_movie_id;
      const seen = counts.get(key) || 0;
      if (seen >= 2) continue;
      counts.set(key, seen + 1);
      picked.push(m);
      if (picked.length >= limit) break;
    }
    return picked;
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
    const isSports = g === 'sports' || g === 'football';
    if (isSports) {
      const sixHoursAgo = Date.now() - 6 * 60 * 60 * 1000;
      return this.masterCatalog
        .filter(m => m.genre.some(item => item.toLowerCase().includes(g)))
        .filter(m => {
          if (!m.last_synced_at) return true; // no timestamp — keep (channels/tv rows)
          return new Date(m.last_synced_at).getTime() >= sixHoursAgo;
        })
        .sort(compareMoviesNewestFirst)
        .slice(0, limit);
    }
    return this.masterCatalog
      .filter(m => m.genre.some(item => item.toLowerCase().includes(g)))
      .sort(compareMoviesNewestFirst)
      .slice(0, limit);
  }
}

export const movieApi = new MovieApiClient();
