import { Movie } from './movie-api-types';

export interface RawCatalogMovie {
  id?: number | string;
  external_movie_id?: string;
  series_code?: string;
  slug?: string;
  title: string;
  vj?: string;
  vj_name?: string;
  category_id?: string | number;
  category_name?: string;
  genre?: string[] | string;
  duration?: string;
  duration_minutes?: number;
  size?: string;
  image?: string;
  poster_url?: string;
  backdrop?: string;
  backdrop_url?: string;
  playingurl?: string;
  streamurl?: string;
  stream_url?: string;
  release_year?: number;
  rating?: number;
  description?: string;
  type?: string;
  media_type?: string;
  is_series?: boolean;
  is_featured?: boolean;
  is_trending?: boolean;
  quality?: string;
  timestamp?: string;
  last_synced_at?: string;
  created_at?: string;
  episodes?: Array<{ playingurl?: string; streamurl?: string; stream_url?: string }>;
}

const CATEGORY_GENRE_MAP: Record<string, string[]> = {
  '1': ['Action'],
  '2': ['Horror'],
  '5': ['Thriller', 'Mystery'],
  '7': ['Fantasy', 'Adventure'],
  '9': ['Comedy'],
  '12': ['Crime', 'Mystery'],
  '13': ['Adventure', 'Family'],
  '14': ['Sci Fi'],
  '15': ['Romance'],
  '17': ['Drama'],
  '18': ['Biography', 'Drama'],
  '19': ['Thriller', 'Action'],
  '20': ['Animation'],
  '25': ['Drama'],
  '26': ['Documentary'],
};

function inferReleaseYear(raw: RawCatalogMovie): number {
  if (raw.timestamp) {
    const y = parseInt(raw.timestamp.substring(0, 4), 10);
    if (!isNaN(y) && y >= 1990 && y <= new Date().getFullYear()) return y;
  }

  const titleYearMatch = raw.title?.match(/\b(19\d{2}|20[0-2]\d)\b/);
  if (titleYearMatch) {
    const ty = parseInt(titleYearMatch[1], 10);
    if (ty >= 1990 && ty <= new Date().getFullYear()) return ty;
  }

  const numId = Number(raw.id);
  if (!isNaN(numId) && numId > 0) {
    if (numId >= 67000) return 2026;
    if (numId >= 65000) return 2025;
    if (numId >= 60000) return 2024;
    if (numId >= 50000) return 2023;
    if (numId >= 35000) return 2022;
    if (numId >= 20000) return 2021;
    if (numId >= 10000) return 2020;
    return 2019;
  }

  if (raw.last_synced_at) {
    const sy = parseInt(raw.last_synced_at.substring(0, 4), 10);
    if (!isNaN(sy) && sy >= 1990 && sy <= new Date().getFullYear()) return sy;
  }

  return new Date().getFullYear();
}

function stableNumericHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Normalizes raw catalog records to standard EliteWatch platform structure
 */
export function mapRawToMovie(raw: RawCatalogMovie): Movie {
  const catId = raw.category_id !== undefined ? String(raw.category_id) : '';
  let genres: string[] = [];

  if (catId && CATEGORY_GENRE_MAP[catId]) {
    genres = [...CATEGORY_GENRE_MAP[catId]];
  } else if (
    raw.category_name &&
    raw.category_name.toLowerCase() !== 'movies' &&
    raw.category_name.toLowerCase() !== 'series'
  ) {
    genres = raw.category_name
      .split(/[/&,]/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  if (genres.length === 0) {
    genres = raw.is_series ? ['Drama', 'Series'] : ['Action'];
  }

  let durationMins = 110;
  if (raw.duration) {
    const hoursMatch = raw.duration.match(/(\d+)\s*h/i);
    const minsMatch = raw.duration.match(/(\d+)\s*m/i);
    const h = hoursMatch ? parseInt(hoursMatch[1], 10) : 0;
    const m = minsMatch ? parseInt(minsMatch[1], 10) : 0;
    if (h > 0 || m > 0) durationMins = h * 60 + m;
  }

  const rawId = raw.id ?? raw.external_movie_id ?? raw.series_code ?? raw.slug ?? stableNumericHash(raw.title || 'movie');
  const extId = String(rawId);
  const numForRating = !isNaN(Number(rawId)) ? Number(rawId) : stableNumericHash(extId);
  const year = inferReleaseYear(raw);

  const firstEpUrl = raw.episodes?.[0]?.playingurl || raw.episodes?.[0]?.streamurl || raw.episodes?.[0]?.stream_url;
  const streamUrl = raw.playingurl || raw.streamurl || raw.stream_url || firstEpUrl;

  const fallbackPoster = 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=600&auto=format&fit=crop';

  // Cached DB rows carry genre[]/release_year/rating/duration_minutes directly.
  const dbGenres = Array.isArray(raw.genre) ? raw.genre : (typeof raw.genre === 'string' ? raw.genre.split(/[,/]/).map(s => s.trim()).filter(Boolean) : []);
  const finalGenres = dbGenres.length > 0 ? [...dbGenres] : [...genres];
  const genreHaystack = `${raw.category_name || ''} ${raw.title || ''} ${raw.description || ''}`;
  if (/\b(war|battle|army|soldier|military|sniper|combat|wwii|ww2|platoon|marine|troops|warfare)\b/i.test(genreHaystack) && !finalGenres.some(g => g.toLowerCase() === 'war')) {
    finalGenres.push('War');
  }
  if (/\b(history|historical|ancient|empire|kingdom|dynasty|century|medieval|pharaoh|gladiator|viking|spartan|ottoman|colonial|independence)\b/i.test(genreHaystack) && !finalGenres.some(g => g.toLowerCase() === 'history')) {
    finalGenres.push('History');
  }

  return {
    id: `ew-${extId}`,
    external_movie_id: extId,
    title: raw.title || 'Untitled Translation',
    description:
      raw.description ||
      `High-energy Luganda translation spiced up by ${raw.vj || raw.vj_name || 'Ugandan VJ'} on EliteWatch.`,
    poster_url: raw.image || raw.poster_url || fallbackPoster,
    backdrop_url: raw.backdrop || raw.backdrop_url || raw.image || raw.poster_url || fallbackPoster,
    release_year: (() => {
      if (raw.timestamp) {
        const ty = parseInt(raw.timestamp.substring(0, 4), 10);
        if (!isNaN(ty) && ty >= 1990 && ty <= new Date().getFullYear()) return ty;
      }
      if (raw.release_year && raw.release_year >= 1990) {
        return raw.release_year === 2024 && year > 2024 ? year : raw.release_year;
      }
      return year;
    })(),
    rating: typeof raw.rating === 'number' && raw.rating > 0 ? raw.rating : parseFloat((7.4 + (numForRating % 25) / 10).toFixed(1)),
    genre: finalGenres,
    vj_name: raw.vj || raw.vj_name || 'VJ Junior',
    duration_minutes: raw.duration_minutes && raw.duration_minutes > 0 ? raw.duration_minutes : durationMins,
    stream_url: streamUrl,
    type: raw.is_series || raw.type?.toLowerCase() === 'series' || raw.media_type?.toLowerCase() === 'series' || Boolean(raw.episodes?.length) ? 'series' : 'movie',
    is_featured: typeof raw.is_featured === 'boolean' ? raw.is_featured : numForRating % 5 === 0,
    is_trending: typeof raw.is_trending === 'boolean' ? raw.is_trending : true,
    timestamp: raw.timestamp,
    external_metadata: raw.size ? { size: raw.size, quality: raw.quality } : undefined,
  };
}

const ADULT_TEXT_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|nc-?17|hardcore|softcore|xxx|hentai|jav|nude|nudity|onlyfans|pornhub|xvideos|brazzers)\b|(?:^|\s)\+?18\s*\+|\+\s*18(?:\s|$)/i;

export function isAdultMovieRecord(raw: {
  category_id?: unknown;
  category_name?: unknown;
  category?: unknown;
  genre?: unknown;
  title?: unknown;
  name?: unknown;
  description?: unknown;
  is_adult?: unknown;
  adult?: unknown;
  poster_url?: unknown;
  image?: unknown;
  stream_url?: unknown;
  streamurl?: unknown;
  playingurl?: unknown;
}): boolean {
  if (raw.is_adult === true || raw.adult === true) return true;
  const fields = [
    raw.category_name,
    raw.category,
    raw.title,
    raw.name,
    raw.description,
    raw.poster_url,
    raw.image,
    raw.stream_url,
    raw.streamurl,
    raw.playingurl,
  ];
  for (const f of fields) {
    if (typeof f === 'string' && ADULT_TEXT_PATTERN.test(f)) return true;
  }
  if (Array.isArray(raw.genre)) {
    if (raw.genre.some(g => typeof g === 'string' && ADULT_TEXT_PATTERN.test(g))) return true;
  } else if (typeof raw.genre === 'string' && ADULT_TEXT_PATTERN.test(raw.genre)) {
    return true;
  }
  return false;
}

export const GENRES_LIST = [
  'All',
  'Action',
  'Drama',
  'Sci Fi',
  'Thriller',
  'Horror',
  'Romance',
  'Comedy',
  'Crime',
  'Adventure',
  'Fantasy',
  'Mystery',
  'Animation',
  'Documentary',
  'Family',
  'Biography',
  'War',
  'History',
];

export const VJ_LIST = [
  'All VJs',
  'VJ Junior',
  'VJ Emmy',
  'VJ Uncle T',
  'VJ Ulio',
  'VJ Ice P',
  'VJ Mosco',
  'VJ Kevin',
  'VJ Jingo',
  'VJ Mark',
  'VJ Omutaka',
];

export const FAVOURITE_GENRES = [
  'Action',
  'Drama',
  'Romance',
  'Sci Fi',
  'Horror',
  'Comedy',
  'Thriller',
  'Crime',
  'Adventure',
  'Fantasy',
  'Animation',
  'Mystery',
  'Family',
  'Documentary',
];
