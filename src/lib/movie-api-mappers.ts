import { Movie } from './movie-api-types';

export interface UgShacksRawMovie {
  id: number | string;
  title: string;
  vj?: string;
  category_id?: string;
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
  series_code?: string;
  quality?: string;
  timestamp?: string;
}

/**
 * Normalizes UG SHACKS Movie API records to standard EliteMovie platform structure
 */
export function mapUgShacksToMovie(raw: UgShacksRawMovie): Movie {
  const genres = raw.category_name 
    ? raw.category_name.split(/[\/\&,]/).map(s => s.trim()).filter(Boolean)
    : ['Action', 'Translated'];

  // Parse duration if string like "01h 24m"
  let durationMins = 110;
  if (raw.duration) {
    const hoursMatch = raw.duration.match(/(\d+)\s*h/i);
    const minsMatch = raw.duration.match(/(\d+)\s*m/i);
    const h = hoursMatch ? parseInt(hoursMatch[1], 10) : 0;
    const m = minsMatch ? parseInt(minsMatch[1], 10) : 0;
    if (h > 0 || m > 0) durationMins = h * 60 + m;
  }

  // Parse release year from timestamp if available
  let year = 2023;
  if (raw.timestamp) {
    const y = parseInt(raw.timestamp.substring(0, 4), 10);
    if (!isNaN(y)) year = y;
  }

  return {
    id: `ug-${raw.id}`,
    external_movie_id: String(raw.id),
    title: raw.title || 'Untitled Translation',
    description: raw.description || `High-energy Luganda translation spiced up by ${raw.vj || 'Ugandan VJ'}.`,
    poster_url: raw.image || 'https://munowatch.com/media/images/mmw.jpg',
    backdrop_url: raw.backdrop || raw.image || 'https://munowatch.com/media/images/mmw.jpg',
    release_year: year,
    rating: 8.5 + (Number(raw.id) % 15) / 10,
    genre: genres.length > 0 ? genres : ['Action', 'Drama'],
    vj_name: raw.vj || 'VJ Junior',
    duration_minutes: durationMins,
    stream_url: raw.playingurl || raw.streamurl,
    type: raw.is_series ? 'series' : 'movie',
    is_featured: Number(raw.id) % 5 === 0,
    is_trending: true,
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
  'Adventure'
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
  'VJ Jingo'
];
