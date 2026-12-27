export interface TvChannel {
  id: string;
  name: string;
  category: string;
  bitrate?: string;
  resolution?: string;
  currentShow?: string;
  vj?: string;
  viewers?: string;
  thumbnail?: string;
  playingurl?: string;
  streamurl?: string;
  playpage?: string;
  enabled?: boolean;
}

export interface FootballStream {
  name: string;
  streamurl?: string;
  playerurl?: string;
  kind?: 'hls' | 'dash' | string;
}

export interface FootballMatch {
  id: string;
  league: string;
  leagueSlug?: string;
  status: string;
  statusLabel: string;
  minute?: string;
  homeTeam: string;
  homeShort?: string;
  homeScore?: number | null;
  homeLogo?: string;
  awayTeam: string;
  awayShort?: string;
  awayScore?: number | null;
  awayLogo?: string;
  headline: string;
  summary?: string;
  venue?: string;
  kickoff?: string;
  isLive?: boolean;
  scoreAvailable?: boolean;
  hasDirectStream?: boolean;
  channelId?: string;
  channelName?: string;
  streamurl?: string;
  playerurl?: string;
  streamkind?: 'hls' | 'dash' | string;
  streams?: FootballStream[];
  embedurl?: string;
}

export interface SportsChannelSummary {
  id: string;
  name: string;
  streamurl: string;
  category?: string;
}

export interface FootballFeed {
  updatedAt: string;
  total: number;
  liveCount: number;
  streamableLiveCount: number;
  upcomingCount: number;
  sportsChannels?: SportsChannelSummary[];
  matches: FootballMatch[];
}

export async function fetchTvChannels(): Promise<TvChannel[]> {
  const res = await fetch(`/api/movies?source=channels&_t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Failed to load TV channels (HTTP ${res.status})`);
  const json = await res.json();
  return Array.isArray(json?.data) ? json.data : [];
}

export async function fetchFootballMatches(): Promise<FootballFeed> {
  const res = await fetch(`/api/movies?source=football&_t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Failed to load football matches (HTTP ${res.status})`);
  const json = await res.json();
  return {
    updatedAt: String(json?.updatedAt || new Date().toISOString()),
    total: Number(json?.total || 0),
    liveCount: Number(json?.liveCount || 0),
    streamableLiveCount: Number(json?.streamableLiveCount || 0),
    upcomingCount: Number(json?.upcomingCount || 0),
    sportsChannels: Array.isArray(json?.sportsChannels) ? json.sportsChannels : [],
    matches: Array.isArray(json?.matches) ? json.matches : [],
  };
}
