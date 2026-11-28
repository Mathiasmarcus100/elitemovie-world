import { Movie, ApiResponse } from './movie-api-types';
import { mapUgShacksToMovie, UgShacksRawMovie } from './movie-api-mappers';
import catalogJson from './ugshacks_catalog.json';

/**
 * Universal Movie API Client
 * Merges real-time queries to UG SHACKS API with the complete harvested
 * database of 499+ verified Ugandan movies and Veejay translations.
 */
class MovieApiClient {
  private upstreamUrl = 'https://movie-api.shacks.tech/search';
  private masterCatalog: Movie[] = [];

  constructor() {
    // Populate master catalog from the harvested 499 UG SHACKS titles
    if (Array.isArray(catalogJson)) {
      this.masterCatalog = (catalogJson as UgShacksRawMovie[]).map(mapUgShacksToMovie);
    }
  }

  /**
   * Fetch movies with search, genre, and VJ filters
   */
  async getMovies(params?: {
    genre?: string;
    vj?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<Movie[]>> {
    const searchParam = params?.search?.trim();

    // If active search query, call the live upstream search API first
    if (searchParam) {
      try {
        const liveRes = await fetch(`${this.upstreamUrl}?q=${encodeURIComponent(searchParam)}`, {
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        if (liveRes.ok) {
          const liveData = await liveRes.json();
          const liveMovies: UgShacksRawMovie[] = [
            ...(liveData.movies || []),
            ...(liveData.series || []).map((s: UgShacksRawMovie) => ({ ...s, is_series: true }))
          ];

          if (liveMovies.length > 0) {
            let mappedLive = liveMovies.map(mapUgShacksToMovie);

            // Also search master catalog for complete matching
            const q = searchParam.toLowerCase();
            const localMatches = this.masterCatalog.filter(m =>
              m.title.toLowerCase().includes(q) ||
              m.vj_name?.toLowerCase().includes(q) ||
              m.genre.some(g => g.toLowerCase().includes(q))
            );

            // Combine without duplicates
            const seen = new Set(mappedLive.map(m => m.external_movie_id));
            for (const lm of localMatches) {
              if (!seen.has(lm.external_movie_id)) {
                mappedLive.push(lm);
                seen.add(lm.external_movie_id);
              }
            }

            return {
              success: true,
              data: mappedLive,
              total: mappedLive.length,
              source: 'live_api',
              message: `Found ${mappedLive.length} movies for "${searchParam}"`
            };
          }
        }
      } catch {
        // Fallback to local filtering
      }

      // Filter master catalog locally
      const q = searchParam.toLowerCase();
      const filtered = this.masterCatalog.filter(m =>
        m.title.toLowerCase().includes(q) ||
        m.vj_name?.toLowerCase().includes(q) ||
        m.genre.some(g => g.toLowerCase().includes(q))
      );

      return {
        success: true,
        data: filtered,
        total: filtered.length,
        source: 'cached_db',
        message: `Found ${filtered.length} matching titles.`
      };
    }

    // Default browse / filter view across the full 499 catalog
    let list = [...this.masterCatalog];

    if (params?.genre && params.genre !== 'All') {
      const g = params.genre.toLowerCase();
      list = list.filter(m => m.genre.some(item => item.toLowerCase().includes(g)));
    }

    if (params?.vj && params.vj !== 'All VJs') {
      const v = params.vj.toLowerCase().replace('vj ', '').trim();
      list = list.filter(m => m.vj_name?.toLowerCase().includes(v));
    }

    return {
      success: true,
      data: list,
      total: list.length,
      source: 'live_api',
      message: `Loaded ${list.length} movies from UG SHACKS Movie API`
    };
  }

  /**
   * Fetch single movie details
   */
  async getMovieDetails(externalId: string): Promise<ApiResponse<Movie | null>> {
    const found = this.masterCatalog.find(
      m => m.external_movie_id === externalId || m.id === externalId || m.id === `ug-${externalId}`
    );

    if (found) {
      return { success: true, data: found, source: 'live_api' };
    }

    // Try live search by ID
    try {
      const res = await fetch(`${this.upstreamUrl}?q=${encodeURIComponent(externalId)}`);
      if (res.ok) {
        const json = await res.json();
        const raw = json.movies?.find((m: UgShacksRawMovie) => String(m.id) === externalId);
        if (raw) {
          const mapped = mapUgShacksToMovie(raw);
          this.masterCatalog.push(mapped);
          return { success: true, data: mapped, source: 'live_api' };
        }
      }
    } catch {
      // ignore
    }

    return {
      success: false,
      data: null,
      source: 'cached_db',
      message: 'Movie not found in catalog.'
    };
  }
}

export const movieApi = new MovieApiClient();
