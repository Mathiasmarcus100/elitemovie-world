export const CATEGORY_GENRE_MAP: Record<string, string[]> = {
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

const NON_GENRE_BUCKET_PATTERN =
  /^(?:latest(?:\s+on\s+ug\s+movie|\s+uploads)?|trending(?:\s+new\s+movies)?|tv\s*series|movies?|series|ug\s*movie)$/i;

const LATEST_BUCKET_PATTERN = /\b(latest|trending)\b/i;

const KEYWORD_GENRE_RULES: Array<[string, RegExp]> = [
  ['Action', /\b(action|assassin|mercenary|commando|agent|mission|revenge|avenger|fighter|kung\s*fu|martial\s*arts|ninja|samurai|hitman|bodyguard|extraction|raid|strike|tactical|bounty\s*hunter)\b/i],
  ['Horror', /\b(horror|haunted|ghost|demon|exorcist|curse|cursed|zombie|vampire|witch|tarot|conjuring|nightmare|terror|possession|slender|slasher|undead)\b/i],
  ['Sci Fi', /\b(sci[-\s]?fi|space|alien|galaxy|planet|robot|android|cyborg|future|time\s*travel|quantum|jurassic|apocalypse|multiverse|cyber|spaceship)\b/i],
  ['Romance', /\b(romance|love|wedding|bride|groom|heartbreak|kiss|affair|passion|marry|beloved|lagoon)\b/i],
  ['Comedy', /\b(comedy|hilarious|funny|laugh|parody|hangover|sitcom|prank|goofy)\b/i],
  ['Thriller', /\b(thriller|suspense|hostage|kidnap|conspiracy|stalker|psycho|buried\s*alive|survival|trapped)\b/i],
  ['Crime', /\b(crime|mafia|gangster|cartel|heist|robbery|detective|murder|killer|serial|narco|cop|police|prison)\b/i],
  ['Fantasy', /\b(fantasy|magic|wizard|dragon|sorcerer|enchanted|myth|gods|alchemist|supernatural|fairy)\b/i],
  ['Animation', /\b(animation|animated|anime|cartoon|pixar|disney)\b/i],
  ['Documentary', /\b(documentary|docuseries|true\s*story)\b/i],
  ['Drama', /\b(drama|tragedy|struggle|orphan|divorce)\b/i],
];

export function resolveMovieGenres(raw: {
  category_id?: unknown;
  category_name?: unknown;
  title?: unknown;
  description?: unknown;
  is_series?: unknown;
  type?: unknown;
  media_type?: unknown;
}): string[] {
  const catName = typeof raw.category_name === 'string' ? raw.category_name : '';
  const catId = raw.category_id !== undefined && raw.category_id !== null ? String(raw.category_id) : '';
  const isSeries = Boolean(
    raw.is_series ||
    String(raw.type || '').toLowerCase() === 'series' ||
    String(raw.media_type || '').toLowerCase() === 'series'
  );

  let genres: string[] = [];

  if (catName) {
    genres = catName
      .split(/[/&,]/)
      .map(s => s.trim())
      .filter(s => s.length > 0 && !NON_GENRE_BUCKET_PATTERN.test(s))
      .map(s => (/^sci[-\s]?fi$/i.test(s) ? 'Sci Fi' : s));
  }

  const isLatestBucket = LATEST_BUCKET_PATTERN.test(catName);
  if (genres.length === 0 && !isLatestBucket && catId && CATEGORY_GENRE_MAP[catId]) {
    genres = [...CATEGORY_GENRE_MAP[catId]];
  }

  const haystack = `${catName} ${String(raw.title || '')} ${String(raw.description || '')}`;

  if (genres.length === 0) {
    for (const [label, pattern] of KEYWORD_GENRE_RULES) {
      if (pattern.test(haystack)) {
        genres.push(label);
      }
    }
  }

  if (genres.length === 0) {
    genres = isSeries ? ['Drama', 'Series'] : ['General'];
  }

  if (/\b(war|battle|army|soldier|military|sniper|combat|wwii|ww2|platoon|marine|troops|warfare)\b/i.test(haystack) && !genres.includes('War')) {
    genres.push('War');
  }
  if (/\b(history|historical|ancient|empire|kingdom|dynasty|century|medieval|pharaoh|gladiator|viking|spartan|ottoman|colonial|independence)\b/i.test(haystack) && !genres.includes('History')) {
    genres.push('History');
  }

  return genres;
}
