import type { VercelRequest, VercelResponse } from '@vercel/node';

// Fallback high-quality Ugandan curated movie catalog
const FALLBACK_MOVIES = [
  {
    id: 'em-1',
    external_movie_id: 'ug-shacks-101',
    title: 'The Black Panther: Wakanda Forever',
    description: 'Queen Ramonda, Shuri, M\'Baku, Okoye and the Dora Milaje fight to protect their nation from intervening world powers in the wake of King T\'Challa\'s death.',
    poster_url: 'https://images.unsplash.com/photo-1626814026160-2237a95fc5a0?q=80&w=600&auto=format&fit=crop',
    backdrop_url: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?q=80&w=1600&auto=format&fit=crop',
    release_year: 2022,
    rating: 8.6,
    genre: ['Action', 'Sci-Fi', 'Adventure'],
    vj_name: 'VJ Junior',
    duration_minutes: 161,
    trailer_url: 'https://www.youtube.com/watch?v=_Z3QKfv30tU',
    stream_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    is_featured: true,
    is_trending: true,
  },
  {
    id: 'em-2',
    external_movie_id: 'ug-shacks-102',
    title: 'Extraction 2 (Luganda Translation)',
    description: 'Back from the brink of death, commando Tyler Rake embarks on a dangerous mission to save a ruthless gangster\'s imprisoned family with full Luganda voiceover.',
    poster_url: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=600&auto=format&fit=crop',
    backdrop_url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?q=80&w=1600&auto=format&fit=crop',
    release_year: 2023,
    rating: 8.9,
    genre: ['Action', 'Thriller'],
    vj_name: 'VJ Emmy',
    duration_minutes: 122,
    trailer_url: 'https://www.youtube.com/watch?v=Y274jZs5s7s',
    stream_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    is_featured: true,
    is_trending: true,
  },
  {
    id: 'em-3',
    external_movie_id: 'ug-shacks-103',
    title: 'John Wick: Chapter 4',
    description: 'John Wick uncovers a path to defeating The High Table. But before he can earn his freedom, Wick must face off against a new enemy with powerful alliances across the globe.',
    poster_url: 'https://images.unsplash.com/photo-1594909122845-11baa439b7bf?q=80&w=600&auto=format&fit=crop',
    backdrop_url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1600&auto=format&fit=crop',
    release_year: 2023,
    rating: 9.1,
    genre: ['Action', 'Crime', 'Thriller'],
    vj_name: 'VJ Jingo',
    duration_minutes: 169,
    trailer_url: 'https://www.youtube.com/watch?v=qEVUtrk8_B4',
    stream_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    is_featured: false,
    is_trending: true,
  }
];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { genre, vj, q } = req.query;
  const baseUrl = process.env.MOVIE_API_BASE_URL || 'https://movie-api.shacks.tech/';
  const apiKey = process.env.MOVIE_API_KEY;

  try {
    const headers: Record<string, string> = {
      'User-Agent': 'EliteMovie/1.0',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    // Attempt live upstream call
    const upstreamRes = await fetch(`${baseUrl}movies`, {
      headers,
      signal: AbortSignal.timeout(4000)
    });

    if (upstreamRes.ok) {
      const data = await upstreamRes.json();
      return res.status(200).json({
        success: true,
        source: 'live_api',
        data,
      });
    }
  } catch {
    // Upstream unavailable or blocked (403 WAF) - safely fallback
  }

  // Filter resilient catalog
  let results = [...FALLBACK_MOVIES];

  if (genre && typeof genre === 'string' && genre !== 'All') {
    results = results.filter(m => m.genre.some(g => g.toLowerCase() === genre.toLowerCase()));
  }

  if (vj && typeof vj === 'string' && vj !== 'All VJs') {
    results = results.filter(m => m.vj_name?.toLowerCase() === vj.toLowerCase());
  }

  if (q && typeof q === 'string') {
    const query = q.toLowerCase();
    results = results.filter(m => 
      m.title.toLowerCase().includes(query) || 
      m.description.toLowerCase().includes(query) ||
      m.vj_name?.toLowerCase().includes(query)
    );
  }

  return res.status(200).json({
    success: true,
    source: 'cached_db',
    total: results.length,
    data: results,
  });
}
