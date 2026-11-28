import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { id } = req.query;

  if (!id || typeof id !== 'string') {
    return res.status(400).json({ success: false, message: 'Missing movie ID' });
  }

  // Simulated upstream fetch or database query
  return res.status(200).json({
    success: true,
    data: {
      id: 'em-1',
      external_movie_id: id,
      title: 'The Black Panther: Wakanda Forever',
      description: 'Queen Ramonda, Shuri, M\'Baku, Okoye and the Dora Milaje fight to protect their nation from intervening world powers in the wake of King T\'Challa\'s death.',
      poster_url: 'https://images.unsplash.com/photo-1626814026160-2237a95fc5a0?q=80&w=600&auto=format&fit=crop',
      backdrop_url: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?q=80&w=1600&auto=format&fit=crop',
      release_year: 2022,
      rating: 8.6,
      genre: ['Action', 'Sci-Fi', 'Adventure'],
      vj_name: 'VJ Junior',
      duration_minutes: 161,
      stream_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    }
  });
}
