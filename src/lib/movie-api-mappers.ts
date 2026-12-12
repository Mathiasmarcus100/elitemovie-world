import { Movie } from './movie-api-types';

export interface RawCatalogMovie {
  id?: number | string;
  series_code?: string;
  slug?: string;
  title: string;
  vj?: string;
  category_id?: string | number;
  category_name?: string;
  duration?: string;
  size?: string;
  image?: string;
  backdrop?: string;
  playingurl?: string;
  streamurl?: string;
  description?: string;
  type?: string;
  media_type?: string;
  is_series?: boolean;
  quality?: string;
  timestamp?: string;
  episodes?: Array<{ playingurl?: string; streamurl?: string }>;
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

  return 2024;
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

  const rawId = raw.id ?? raw.series_code ?? raw.slug ?? stableNumericHash(raw.title || 'movie');
  const extId = String(rawId);
  const numForRating = !isNaN(Number(rawId)) ? Number(rawId) : stableNumericHash(extId);
  const year = inferReleaseYear(raw);

  const firstEpUrl = raw.episodes?.[0]?.playingurl || raw.episodes?.[0]?.streamurl;
  const streamUrl = raw.playingurl || raw.streamurl || firstEpUrl;

  const fallbackPoster = 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=600&auto=format&fit=crop';

  return {
    id: `ew-${extId}`,
    external_movie_id: extId,
    title: raw.title || 'Untitled Translation',
    description:
      raw.description ||
      `High-energy Luganda translation spiced up by ${raw.vj || 'Ugandan VJ'} on EliteWatch.`,
    poster_url: raw.image || fallbackPoster,
    backdrop_url: raw.backdrop || raw.image || fallbackPoster,
    release_year: year,
    rating: parseFloat((7.4 + (numForRating % 25) / 10).toFixed(1)),
    genre: genres,
    vj_name: raw.vj || 'VJ Junior',
    duration_minutes: durationMins,
    stream_url: streamUrl,
    type: raw.is_series || raw.type?.toLowerCase() === 'series' || raw.media_type?.toLowerCase() === 'series' || Boolean(raw.episodes?.length) ? 'series' : 'movie',
    is_featured: numForRating % 5 === 0,
    is_trending: true,
    timestamp: raw.timestamp,
    external_metadata: raw.size ? { size: raw.size, quality: raw.quality } : undefined,
  };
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
  'Animation',
  'Documentary',
  'Family',
  'Biography',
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
  'Romance',
  'Sci Fi',
  'Action',
  'Horror',
  'Drama',
  'Comedy',
  'Thriller',
  'Crime',
];
