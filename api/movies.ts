import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

// Write-through persistence: every live upstream window we serve is also
// upserted into the Supabase `movies` cache, so client traffic itself
// fills the DB (previously only the daily cron wrote, and it capped small).
// Fire-and-forget: never blocks or fails the response.
// Adult-content guard: never fetch, persist, or serve upstream /adult items.
const ADULT_CATEGORY_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|nc-?17|xxx|hentai|jav|onlyfans|pornhub|xvideos|brazzers)\b|(?:^|\s)\+?18\s*\+|\+\s*18(?:\s|$)/i;
const ADULT_TITLE_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|nc-?17|hardcore|softcore|xxx|hentai|jav|nude|nudity|onlyfans|pornhub|xvideos|brazzers)\b|(?:^|\s)\+?18\s*\+|\+\s*18(?:\s|$)/i;

type AdultCandidate = {
  category_id?: unknown;
  category_name?: unknown;
  category?: unknown;
  genre?: unknown;
  title?: unknown;
  name?: unknown;
  is_adult?: unknown;
  adult?: unknown;
  source?: unknown;
  section?: unknown;
  endpoint?: unknown;
  url?: unknown;
};

function containsAdultCategory(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'string') {
    const text = value.toLowerCase();
    if (/(?:^|[/_-])adult(?:[/_-]|$)/.test(text)) return true;
    return ADULT_CATEGORY_PATTERN.test(text);
  }
  if (Array.isArray(value)) return value.some(containsAdultCategory);
  return false;
}

function hasAdultTitle(value: unknown): boolean {
  return typeof value === 'string' && ADULT_TITLE_PATTERN.test(value);
}

function isAdultContent(item: AdultCandidate | Record<string, unknown>): boolean {
  const candidate = item as AdultCandidate;
  if (candidate.is_adult === true || candidate.adult === true) return true;
  return [
    candidate.category_name,
    candidate.category,
    candidate.genre,
    candidate.source,
    candidate.section,
    candidate.endpoint,
    candidate.url,
  ].some(containsAdultCategory) || hasAdultTitle(candidate.title) || hasAdultTitle(candidate.name);
}

function filterAdultContent<T extends Record<string, unknown>>(items: T[]): T[] {
  return items.filter((item) => !isAdultContent(item));
}

function isAdultUpstreamUrl(input: string | URL): boolean {
  try {
    const url = typeof input === 'string' ? new URL(input) : input;
    const path = decodeURIComponent(url.pathname).toLowerCase();
    return path === '/adult' || path.startsWith('/adult/') || path.includes('/adult/');
  } catch {
    return /(?:^|\/)adult(?:[/ ?#]|$)/i.test(String(input));
  }
}
async function persistMovies(movies: Array<Record<string, any>>): Promise<number> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey || movies.length === 0) return 0;
  try {
    const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
    const CATGENRE: Record<string, string[]> = { '1': ['Action'], '2': ['Horror'], '5': ['Thriller', 'Mystery'], '7': ['Fantasy', 'Adventure'], '9': ['Comedy'], '12': ['Crime', 'Mystery'], '13': ['Adventure', 'Family'], '14': ['Sci Fi'], '15': ['Romance'], '17': ['Drama'], '18': ['Biography', 'Drama'], '19': ['Thriller', 'Action'], '20': ['Animation'], '25': ['Drama'], '26': ['Documentary'] };

    const baseNowMs = Date.now();
    const rows = movies.filter((m: any) => !isAdultContent(m)).map((m: any, idx: number) => {
      const catId = m.category_id !== undefined ? String(m.category_id) : '';
      let genre: string[] = CATGENRE[catId] || [];
      if (genre.length === 0 && m.category_name) {
        genre = String(m.category_name).split(/[/&,]/).map((s: string) => s.trim()).filter(Boolean);
      }
      if (genre.length === 0) genre = m.is_series ? ['Drama', 'Series'] : ['Action'];
      const genreHaystack = `${m.category_name || ''} ${m.title || ''} ${m.description || ''}`;
      if (/\b(war|battle|army|soldier|military|sniper|combat|wwii|ww2|platoon|marine|troops|warfare)\b/i.test(genreHaystack) && !genre.includes('War')) {
        genre.push('War');
      }
      if (/\b(history|historical|ancient|empire|kingdom|dynasty|century|medieval|pharaoh|gladiator|viking|spartan|ottoman|colonial|independence)\b/i.test(genreHaystack) && !genre.includes('History')) {
        genre.push('History');
      }
      let durMins: number | null = null;
      if (m.duration) {
        const h = parseInt(String(m.duration).match(/(\d+)\s*h/i)?.[1] || '0', 10);
        const mn = parseInt(String(m.duration).match(/(\d+)\s*m/i)?.[1] || '0', 10);
        if (h > 0 || mn > 0) durMins = h * 60 + mn;
      }
      const isSeries = !!(m.is_series || String(m.type || '').toLowerCase() === 'series' || String(m.media_type || '').toLowerCase() === 'series');
      let releaseYear = new Date().getFullYear();
      if (m.timestamp) {
        const y = parseInt(String(m.timestamp).slice(0, 4), 10);
        if (!isNaN(y) && y >= 1990 && y <= releaseYear) releaseYear = y;
      } else if (m.title) {
        const tm = String(m.title).match(/\b(19\d{2}|20[0-2]\d)\b/);
        if (tm) releaseYear = parseInt(tm[1], 10);
      } else if (m.release_year && Number(m.release_year) >= 1990) {
        releaseYear = Number(m.release_year);
      }
      return {
        external_movie_id: String(m.id || m.series_code || ''),
        title: m.title || 'Untitled',
        description: m.description || '',
        poster_url: m.image || m.poster_url || '',
        backdrop_url: m.backdrop || m.backdrop_url || m.image || m.poster_url || '',
        release_year: releaseYear,
        genre,
        vj_name: m.vj || m.vj_name || 'VJ Junior',
        duration_minutes: durMins,
        stream_url: m.playingurl || m.streamurl || m.stream_url || '',
        type: isSeries ? 'series' : 'movie',
        last_synced_at: new Date(baseNowMs - idx * 100).toISOString(),
      };
    }).filter(r => r.external_movie_id && r.title);
    if (rows.length === 0) return 0;
    // AWAITED chunked upsert. The previous fire-and-forget IIFE was killed
    // when the serverless function returned, so harvested titles never
    // landed in the catalogue (sync added 0 despite 199 live searches).
    let saved = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from('movies').upsert(rows.slice(i, i + 500), { onConflict: 'external_movie_id', ignoreDuplicates: false });
      if (!error) saved += Math.min(500, rows.length - i);
      else console.error('[persistMovies] upsert failed:', error.message);
    }
    return saved;
  } catch (e) { console.error('[persistMovies] failed:', e); return 0; }
}

function normalizeCachedRow(row: Record<string, any>, baseUrl: string, apiKey?: string): Record<string, any> {
  const url = String(row.stream_url || '');
  if (!url || !/shacks\.tech/i.test(url)) return row;
  const shaMatch = url.match(/\/stream\/(sha-[^/?#]+)/i);
  if (shaMatch) {
    return {
      ...row,
      stream_url: `${baseUrl}/stream/${shaMatch[1]}${apiKey ? `?apikey=${apiKey}` : ''}`,
    };
  }
  return { ...row, stream_url: '' };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { q, search, genre, vj, type, limit, source } = req.query;
  const searchTerm = String(q || search || '').trim();
  if (
    (searchTerm && ADULT_TITLE_PATTERN.test(searchTerm)) ||
    (typeof genre === 'string' && ADULT_CATEGORY_PATTERN.test(genre))
  ) {
    return res.status(200).json({ success: true, source: 'filtered', total: 0, data: [] });
  }
  let baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movapi.ugbigbrands.com').replace(/\/+$/, '');
  if (isAdultUpstreamUrl(baseUrl)) baseUrl = 'https://movapi.ugbigbrands.com';

  const apiKey = process.env.MOVIE_API_KEY;
  const apiUsername = process.env.MOVIE_API_USERNAME;

  const headers: Record<string, string> = {
    // upstream 403s generic UA; use the browser-like UA the site itself uses
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    'Accept': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['x-api-key'] = apiKey;
  }
  if (apiUsername) {
    headers['X-Username'] = apiUsername;
  }

  // Live TV Channels (?source=channels) — kept inside api/movies.ts to stay within Vercel Hobby 12-function limit
  if (source === 'channels') {
    try {
      const upstream = await fetch(`${baseUrl}/api/channels`, {
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          success: false,
          message: `Upstream channels API returned ${upstream.status}`,
          data: [],
        });
      }
      const raw = await upstream.json();
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : Array.isArray(raw?.channels) ? raw.channels : [];
      const enabledChannels = list.filter((ch: Record<string, unknown>) => ch && ch.enabled !== false);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return res.status(200).json({ success: true, total: enabledChannels.length, data: enabledChannels });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load TV channels';
      return res.status(502).json({ success: false, message, data: [] });
    }
  }

  // Live Football & Fixtures (?source=football)
  if (source === 'football') {
    const normalizeTeam = (name: unknown) =>
      String(name || '')
        .toLowerCase()
        .replace(/\b(fc|cf|sc|ac|afc|ssc|cd|ud|rc|sd|us|as)\b/g, '')
        .replace(/[^a-z0-9]/g, '');

    try {
      const [upstreamResult, espnResult, channelsResult] = await Promise.allSettled([
        fetch(`${baseUrl}/api/football?_t=${Date.now()}`, {
          headers,
          cache: 'no-store',
          signal: AbortSignal.timeout(3500),
        }),
        fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?_t=${Date.now()}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(4500),
        }),
        fetch(`${baseUrl}/api/channels`, {
          headers,
          cache: 'no-store',
          signal: AbortSignal.timeout(4500),
        }),
      ]);

      // Extract live sports channels so live football matches always have working backup feeds
      let sportsChannels: Array<{ id: string; name: string; streamurl: string; category?: string }> = [];
      if (channelsResult.status === 'fulfilled' && channelsResult.value.ok) {
        try {
          const chJson = await channelsResult.value.json();
          const chList = Array.isArray(chJson) ? chJson : Array.isArray(chJson?.data) ? chJson.data : Array.isArray(chJson?.channels) ? chJson.channels : [];
          const candidates = chList
            .filter((ch: Record<string, unknown>) => {
              if (!ch || ch.enabled === false) return false;
              const hay = `${ch.name || ''} ${ch.category || ''}`.toLowerCase();
              const u = String(ch.streamurl || ch.playingurl || '');
              return Boolean(u) && /\b(sport|sports|football|soccer|fifa|bein|mutv|barca|madrid|premier|super\s*sport|espn|arena|eurosport)\b/i.test(hay);
            })
            .slice(0, 14)
            .map((ch: Record<string, unknown>) => ({
              id: String(ch.id || ''),
              name: String(ch.name || 'Sports TV'),
              streamurl: String(ch.streamurl || ch.playingurl || ''),
              category: String(ch.category || 'Sports'),
            }));

          // Quick parallel health check so offline (502) channels don't break playback
          const healthChecks = await Promise.allSettled(
            candidates.map(async (ch) => {
              const r = await fetch(ch.streamurl, {
                headers,
                signal: AbortSignal.timeout(2000),
              });
              return r.ok ? ch : null;
            })
          );
          const healthy = healthChecks
            .map((r) => (r.status === 'fulfilled' ? r.value : null))
            .filter((ch): ch is { id: string; name: string; streamurl: string; category?: string } => Boolean(ch));
          sportsChannels = (healthy.length > 0 ? healthy : candidates).slice(0, 8);
        } catch { /* ignore channel parse failure */ }
      }

      const upstreamRes = upstreamResult.status === 'fulfilled' ? upstreamResult.value : null;
      const data = upstreamRes && upstreamRes.ok ? await upstreamRes.json() : null;
      const rawMatches = Array.isArray(data?.matches) ? (data.matches as Array<Record<string, unknown>>) : [];
      const nowMs = Date.now();

      // Parse real-time ESPN scoreboard so match minutes & scores stay live even if upstream lags
      let espnMatches: Array<Record<string, any>> = [];
      if (espnResult.status === 'fulfilled' && espnResult.value.ok) {
        try {
          const espnJson = await espnResult.value.json();
          const events = Array.isArray(espnJson?.events) ? espnJson.events : [];
          espnMatches = events.map((ev: Record<string, any>) => {
            const comp = ev?.competitions?.[0];
            const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
            const home = competitors.find((c: any) => c.homeAway === 'home') || competitors[0] || {};
            const away = competitors.find((c: any) => c.homeAway === 'away') || competitors[1] || {};
            const state = String(ev?.status?.type?.state || 'pre');
            const isLive = state === 'in';
            const status = state === 'in' ? 'live' : state === 'post' ? 'finished' : 'upcoming';
            const shortDetail = String(ev?.status?.type?.shortDetail || ev?.status?.displayClock || (isLive ? 'LIVE' : 'Scheduled'));
            const rawLeague = String(comp?.league?.name || ev?.season?.slug || 'World Football')
              .replace(/^\d{4}(?:-\d{2,4})?-/i, '')
              .replace(/-/g, ' ')
              .trim();
            const league = /^regular season$/i.test(rawLeague) ? 'WORLD FOOTBALL' : rawLeague.toUpperCase();
            return {
              id: `espn-${ev.id}`,
              league,
              status,
              statusLabel: shortDetail,
              minute: ev?.status?.displayClock ? String(ev.status.displayClock) : undefined,
              homeTeam: String(home?.team?.displayName || home?.team?.name || 'Home'),
              homeShort: String(home?.team?.abbreviation || ''),
              homeScore: home?.score !== undefined ? Number(home.score) : null,
              homeLogo: home?.team?.logo || undefined,
              awayTeam: String(away?.team?.displayName || away?.team?.name || 'Away'),
              awayShort: String(away?.team?.abbreviation || ''),
              awayScore: away?.score !== undefined ? Number(away.score) : null,
              awayLogo: away?.team?.logo || undefined,
              headline: String(ev?.name || `${home?.team?.shortDisplayName || 'Home'} vs ${away?.team?.shortDisplayName || 'Away'}`),
              venue: comp?.venue?.fullName ? String(comp.venue.fullName) : undefined,
              kickoff: ev?.date ? String(ev.date) : undefined,
              isLive,
              scoreAvailable: state !== 'pre',
            };
          });
        } catch { /* ignore ESPN parse failure */ }
      }

      const matchedEspnIds = new Set<string>();

      // Sanitize stale upstream matches and merge live minutes/scores from ESPN
      let matches: Array<Record<string, any>> = rawMatches.map((m): Record<string, any> => {
        const mHome = normalizeTeam(m.homeTeam);
        const mAway = normalizeTeam(m.awayTeam);
        const espnHit = espnMatches.find((e) => {
          const eHome = normalizeTeam(e.homeTeam);
          const eAway = normalizeTeam(e.awayTeam);
          if (!mHome || !mAway || !eHome || !eAway) return false;
          return (
            (eHome.includes(mHome) || mHome.includes(eHome)) &&
            (eAway.includes(mAway) || mAway.includes(eAway))
          );
        });

        if (espnHit) {
          matchedEspnIds.add(String(espnHit.id));
          return {
            ...m,
            status: espnHit.status,
            statusLabel: espnHit.statusLabel,
            minute: espnHit.minute ?? m.minute,
            homeScore: espnHit.homeScore ?? m.homeScore,
            awayScore: espnHit.awayScore ?? m.awayScore,
            homeLogo: m.homeLogo || espnHit.homeLogo,
            awayLogo: m.awayLogo || espnHit.awayLogo,
            isLive: espnHit.isLive,
            scoreAvailable: espnHit.scoreAvailable || Boolean(m.scoreAvailable),
          };
        }

        const kickoffMs = m.kickoff ? Date.parse(String(m.kickoff)) : NaN;
        const isStaleLive = Boolean(m.isLive) && !Number.isNaN(kickoffMs) && nowMs - kickoffMs > 4 * 3600 * 1000;
        const isPastUpcoming = m.status === 'upcoming' && !Number.isNaN(kickoffMs) && nowMs - kickoffMs > 4 * 3600 * 1000;
        if (isStaleLive || isPastUpcoming) {
          return {
            ...m,
            isLive: false,
            status: 'finished',
            statusLabel: 'Ended',
          };
        }
        return m;
      });

      const extraEspn = espnMatches.filter((e) => !matchedEspnIds.has(String(e.id)));
      if (extraEspn.length > 0) {
        matches = [...matches, ...extraEspn];
      }

      // Ensure live matches without a direct stream still get working live sports TV feeds
      if (sportsChannels.length > 0) {
        matches = matches.map((m) => {
          const hasAnyStream = Boolean(
            m.streamurl ||
            m.embedurl ||
            (Array.isArray(m.streams) && m.streams.length > 0)
          );
          if (hasAnyStream || !m.isLive) return m;
          const backupFeeds = sportsChannels.slice(0, 6).map((ch) => ({
            name: ch.name,
            streamurl: ch.streamurl,
            kind: 'hls',
          }));
          return {
            ...m,
            hasDirectStream: true,
            channelName: m.channelName || backupFeeds[0].name,
            streamurl: backupFeeds[0].streamurl,
            streamkind: 'hls',
            streams: backupFeeds,
          };
        });
      }

      // Sort: Live first, then Upcoming (soonest first), then Finished (most recent first)
      matches.sort((a, b) => {
        const rank = (m: Record<string, unknown>) => (m.isLive ? 0 : m.status === 'upcoming' ? 1 : 2);
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        const ta = a.kickoff ? Date.parse(String(a.kickoff)) : 0;
        const tb = b.kickoff ? Date.parse(String(b.kickoff)) : 0;
        return ra === 1 ? ta - tb : tb - ta;
      });

      if (matches.length === 0 && upstreamRes && !upstreamRes.ok) {
        return res.status(upstreamRes.status).json({
          success: false,
          message: `Upstream football API returned ${upstreamRes.status}`,
          matches: [],
        });
      }

      const liveCount = matches.filter((m) => Boolean(m.isLive)).length;
      const upcomingCount = matches.filter((m) => m.status === 'upcoming').length;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return res.status(200).json({
        success: true,
        updatedAt: new Date().toISOString(),
        total: matches.length,
        liveCount,
        streamableLiveCount: matches.filter((m) => Boolean(m.isLive) && Boolean(m.hasDirectStream || m.streamurl)).length,
        upcomingCount,
        sportsChannels,
        matches,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load football matches';
      return res.status(502).json({ success: false, message, matches: [] });
    }
  }

  // Upstream real endpoint is /search (JSON). /movies returns the SPA HTML shell.
  // ?type=movie|series narrows server-side; limit is capped at 250 upstream.
  // offset/page are ignored upstream, so we only forward q/type/limit.
  const askedLimit = Number(limit);
  const upstreamLimit = Number.isFinite(askedLimit) && askedLimit > 0 ? Math.min(250, askedLimit) : 250;
  // ?source=cache — serve ONLY from Supabase (fast first paint). The client
  // uses this for its initial load, then refreshes live in the background.
  if (source === 'cache') {
    const cacheOnlyLimit = Number.isFinite(askedLimit) && askedLimit > 0 ? Math.min(10000, askedLimit) : 1000;
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
        const page = Math.max(1, Number(req.query.page) || 1);
        const from = (page - 1) * cacheOnlyLimit;
        let query = supabase.from('movies').select('*', { count: 'exact' }).order('last_synced_at', { ascending: false }).range(from, from + cacheOnlyLimit - 1);
        if (searchTerm) query = query.ilike('title', `%${searchTerm}%`);
        if (genre && typeof genre === 'string' && genre !== 'All') query = query.contains('genre', [genre]);
        // Sports freshness filter: the 1-min football sync updates live feeds,
        // but scheduled/legacy rows age out — only show Sports last synced < 6h.
        if (genre === 'Sports') query = query.gte('last_synced_at', new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString());
        if (vj && typeof vj === 'string' && vj !== 'All VJs') query = query.ilike('vj_name', `%${vj.replace(/^vj\s+/i, '')}%`);
        if (type && typeof type === 'string' && type !== 'all') query = query.eq('type', type);
        const { data, count } = await query;
        let finalData = data || [];
        let finalCount = count ?? finalData.length;
        // Fallback for genres like War / History that may not be tagged in genre[] yet
        if (finalData.length === 0 && page === 1 && genre && typeof genre === 'string' && genre !== 'All') {
          const kwMap: Record<string, string[]> = {
            War: ['war', 'battle', 'army', 'soldier', 'military', 'sniper'],
            History: ['history', 'empire', 'kingdom', 'ancient', 'viking', 'gladiator'],
          };
          const kws = kwMap[genre] || [genre.toLowerCase()];
          const orFilter = kws.map((k) => `title.ilike.%${k}%,description.ilike.%${k}%`).join(',');
          const kwQuery = await supabase
            .from('movies')
            .select('*', { count: 'exact' })
            .or(orFilter)
            .order('last_synced_at', { ascending: false })
            .range(0, cacheOnlyLimit - 1);
          if (kwQuery.data && kwQuery.data.length > 0) {
            finalData = kwQuery.data;
            finalCount = kwQuery.count ?? finalData.length;
          }
        }
        const safeData = finalData
          .filter((row: any) => !isAdultContent(row))
          .map((row: any) => normalizeCachedRow(row, baseUrl, apiKey));
        return res.status(200).json({ success: true, source: 'cached_db', total: finalCount, page, page_size: cacheOnlyLimit, data: safeData });
      } catch { /* fall through */ }
    }
    return res.status(200).json({ success: true, source: 'cached_db', total: 0, page: 1, page_size: cacheOnlyLimit, data: [] });
  }
  const typeParam = typeof type === 'string' && (type === 'movie' || type === 'series') ? type : '';

  const qs = new URLSearchParams();
  qs.set('q', searchTerm);
  if (typeParam) qs.set('type', typeParam);
  qs.set('limit', String(upstreamLimit));

  // 1. Live upstream search/browse proxy
  try {
    const [upstreamRes, dashRes] = await Promise.all([
      fetch(`${baseUrl}/search?${qs.toString()}`, {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
      !searchTerm && !typeParam
        ? fetch(`${baseUrl}/dashboard`, { headers, signal: AbortSignal.timeout(6000) }).catch(() => null)
        : Promise.resolve(null),
    ]);

    const dashItems: Array<Record<string, unknown>> = [];
    if (dashRes && dashRes.ok) {
      try {
        const dashJson = await dashRes.json();
        if (Array.isArray(dashJson?.sections)) {
          for (const sec of dashJson.sections) {
            if (Array.isArray(sec?.items)) dashItems.push(...sec.items);
          }
        }
      } catch { /* ignore */ }
    }

    if (upstreamRes.ok) {
      const data = await upstreamRes.json();
      // /search returns { items, movies, series } — items is the union.
      let movies: Array<Record<string, unknown>> = [
        ...dashItems,
        ...(Array.isArray(data)
          ? data
          : Array.isArray(data.items) && data.items.length > 0
            ? data.items
            : [
                ...(data.movies || []),
                ...(data.series || []).map((s: Record<string, unknown>) => ({ ...s, is_series: true })),
              ]),
      ];

      // dedupe by sha id
      const seen = new Set<string>();
      movies = movies.filter(m => {
        const id = String((m as any).id || '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });

      movies = movies.filter((m: any) => !isAdultContent(m));
      if (movies.length > 0) {
        await persistMovies(movies as Array<Record<string, any>>);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({
          success: true,
          source: 'live_api',
          total: typeof data.total === 'number' ? data.total : movies.length,
          data: movies,
        });
      }
    }
  } catch {
    // Fall through to Supabase cache
  }

  // 2. Supabase cached_db fallback
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseKey) {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const cacheLimit = Number.isFinite(askedLimit) && askedLimit > 0 ? Math.min(1000, askedLimit) : 1000;
    let query = supabase.from('movies').select('*').order('last_synced_at', { ascending: false }).limit(cacheLimit);

    if (searchTerm) {
      query = query.ilike('title', `%${searchTerm}%`);
    }
    if (genre && typeof genre === 'string' && genre !== 'All') {
      query = query.contains('genre', [genre]);
    }
    if (vj && typeof vj === 'string' && vj !== 'All VJs') {
      query = query.ilike('vj_name', `%${vj.replace(/^vj\s+/i, '')}%`);
    }
    if (type && typeof type === 'string' && type !== 'all') {
      query = query.eq('type', type);
    }

    const { data } = await query;
    const safeData = (data || [])
      .filter((row: any) => !isAdultContent(row))
      .map((row: any) => normalizeCachedRow(row, baseUrl, apiKey));
    if (safeData.length > 0) {
      return res.status(200).json({
        success: true,
        source: 'cached_db',
        total: safeData.length,
        data: safeData,
      });
    }
  }

  return res.status(200).json({
    success: true,
    source: 'cached_db',
    total: 0,
    data: [],
  });
}
