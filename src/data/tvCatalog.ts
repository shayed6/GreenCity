import type { TvChannel } from '../types';

export const TV_CATEGORIES = [
  'খেলা',
  'মুভি',
  'নিউজ',
  'বাংলাদেশ',
  'আন্তর্জাতিক',
  'ইসলামিক',
  'অন্যান্য',
] as const;
export type TvCategory = (typeof TV_CATEGORIES)[number];

const ytChannelEmbed = (channelId: string) => `https://www.youtube.com/embed/live_stream?channel=${channelId}`;

const slugify = (s: string) =>
  `tv_${s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

interface CatalogSeed {
  title: string;
  category: TvCategory;
  emoji: string;
  channelId?: string; // ONLY Wikidata/web-verified official YouTube UC... IDs — never guessed!
  streamUrl?: string; // ONLY HTTP-200, #EXTM3U, CORS-enabled free legal HTTPS IPTV streams!
}

/**
 * Curated catalog combining:
 * 1) Live-verified free legal IPTV HLS (.m3u8) streams (Sports, Movies, News, Bangla)
 *    sourced from the open-source iptv-org & official FAST broadcasters.
 * 2) Verified official YouTube live embed channels.
 * All unverified placeholders remain hidden (`verified: false`, `isEnabled: false`)
 * until an Admin provides a valid link or imports them via CSV.
 */
const CATALOG_SEEDS: CatalogSeed[] = [
  // খেলা — Free legal IPTV Sports (live-verified 200 #EXTM3U CORS)
  {
    title: 'FIFA+ Live',
    category: 'খেলা',
    emoji: '⚽',
    streamUrl: 'https://d2w9q46ikgrcwx.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-of5cbk3sav3w5/v1/sysdata_s_p_a_fifa_7/samsungheadend_us/latest/main/hls/playlist.m3u8',
  },
  {
    title: 'DD Sports HD',
    category: 'খেলা',
    emoji: '🏏',
    streamUrl: 'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8',
  },
  {
    title: 'beIN SPORTS XTRA (ES)',
    category: 'খেলা',
    emoji: '⚽',
    streamUrl: 'https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8',
  },
  {
    title: 'NBC Sports NOW',
    category: 'খেলা',
    emoji: '🏆',
    streamUrl: 'https://d4whmvwm0rdvi.cloudfront.net/10007/99993008/hls/master.m3u8?ads.xumo_channelId=99993008',
  },
  {
    title: 'Fox Sports News',
    category: 'খেলা',
    emoji: '🏟️',
    streamUrl: 'https://skynewsau-live-premium.akamaized.net/hls/live/2105307/foxsportsnews/live_1080p.m3u8',
  },
  {
    title: 'Red Bull TV (IPTV)',
    category: 'খেলা',
    emoji: '🏎️',
    streamUrl: 'https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8',
  },
  {
    title: 'World of Freesports',
    category: 'খেলা',
    emoji: '🚵',
    streamUrl: 'https://mainstreammedia-worldoffreesportsintl-rakuten.amagi.tv/1080p-en/index.m3u8',
  },
  {
    title: 'Strongman Champions',
    category: 'খেলা',
    emoji: '🏋️',
    streamUrl: 'https://rightsboosterltd-scl-1-eu.rakuten.wurl.tv/3000.m3u8',
  },
  {
    title: 'Sports First TV',
    category: 'খেলা',
    emoji: '🏅',
    streamUrl: 'https://do5w74cshknmq.cloudfront.net/scheduler/scheduleMaster/442.m3u8',
  },
  {
    title: 'MTRSPT1 Racing',
    category: 'খেলা',
    emoji: '🏁',
    streamUrl: 'https://amg02873-kravemedia-mtrspt1-sportstribal-ajosc.amagi.tv/playlist/amg02873-kravemedia-mtrspt1-sportstribal/playlist.m3u8',
  },
  {
    title: 'SportsGrid',
    category: 'খেলা',
    emoji: '📊',
    streamUrl: 'https://sportsgrid-tribal.amagi.tv/playlist.m3u8',
  },

  // মুভি — Free legal IPTV Movies (live-verified 200 #EXTM3U CORS)
  {
    title: '24 Hour Free Movies',
    category: 'মুভি',
    emoji: '🎬',
    streamUrl: 'https://d1j2u714xk898n.cloudfront.net/scheduler/scheduleMaster/145.m3u8',
  },
  {
    title: 'AMC Thrillers',
    category: 'মুভি',
    emoji: '🍿',
    streamUrl: 'https://amc-rushbyamc-1-us.vizio.wurl.tv/playlist.m3u8',
  },
  {
    title: 'ARTFLIX Movie Classics',
    category: 'মুভি',
    emoji: '🎞️',
    streamUrl: 'https://amogonetworx-artflix-1-nl.samsung.wurl.tv/playlist.m3u8',
  },
  {
    title: 'B4U Kadak',
    category: 'মুভি',
    emoji: '🎥',
    streamUrl: 'https://cdn.pishow.tv/ott/live/227/master.m3u8',
  },
  {
    title: 'Cine Nanar',
    category: 'মুভি',
    emoji: '🎭',
    streamUrl: 'https://zylo-cinenanar-rakuten.amagi.tv/playlist.m3u8',
  },
  {
    title: 'ETV Cinema HD',
    category: 'মুভি',
    emoji: '🎬',
    streamUrl: 'https://d1z9okhs5q5o80.cloudfront.net/e8903f8e970841deb594cc7c7f11bc8a/etv6N316.m3u8',
  },
  {
    title: 'EBS Cinema',
    category: 'মুভি',
    emoji: '📽️',
    streamUrl: 'https://rpn.bozztv.com/ebstv/ebscinema/index.m3u8',
  },

  // নিউজ — Free legal IPTV News (live-verified 200 #EXTM3U CORS)
  {
    title: 'ABP Ananda (বাংলা)',
    category: 'নিউজ',
    emoji: '🗞️',
    streamUrl: 'https://d2l4ar6y3mrs4k.cloudfront.net/live-streaming/ananda-livetv/master.m3u8',
  },
  {
    title: 'DD Bangla (বাংলা)',
    category: 'নিউজ',
    emoji: '📡',
    streamUrl: 'https://cdn.pishow.tv/ott/live/37/master.m3u8',
  },
  {
    title: 'BBC News (South Asia)',
    category: 'নিউজ',
    emoji: '🌐',
    streamUrl: 'https://mumbai-edge.smartplaytv.in/BBCNews/index.m3u8',
  },
  {
    title: 'ABC News Australia (IPTV)',
    category: 'নিউজ',
    emoji: '📰',
    streamUrl: 'https://abc-news-dmd-streams-1.akamaized.net/out/v1/701126012d044971b3fa89406a440133/index.m3u8',
  },
  {
    title: 'ABC News Live (US)',
    category: 'নিউজ',
    emoji: '🇺🇸',
    streamUrl: 'https://abcnews-livestreams.akamaized.net/out/v1/42a9b78d0a1f4b6599bbdfb1ae512bc4/abcn-live-01-cmaf-manifest/abcn-live-01-index.m3u8',
  },
  {
    title: 'CBS News',
    category: 'নিউজ',
    emoji: '🗞️',
    streamUrl: 'https://cbsn-sf.cbsnstream.cbsnews.com/out/v1/dac63c1abb3f4a2dac9f508f44bb072a/master.m3u8',
  },
  {
    title: 'Bloomberg TV (IPTV)',
    category: 'নিউজ',
    emoji: '💹',
    streamUrl: 'https://www.bloomberg.com/media-manifest/streams/phoenix-us.m3u8',
  },
  {
    title: 'DW News English (IPTV)',
    category: 'নিউজ',
    emoji: '🌍',
    streamUrl: 'https://dwamdstream107.akamaized.net/hls/live/2017968/dwstream107/stream05/streamPlaylist.m3u8',
  },
  {
    title: 'France 24 English (IPTV)',
    category: 'নিউজ',
    emoji: '🇫🇷',
    streamUrl: 'https://live.france24.com/hls/live/2037218/F24_EN_HI_HLS/master_5000.m3u8',
  },
  {
    title: 'Arirang TV',
    category: 'নিউজ',
    emoji: '🌏',
    streamUrl: 'https://amdlive-ch04-ctnd-com.akamaized.net/arirang_4ch/smil:arirang_4ch.smil/playlist.m3u8',
  },

  // বাংলাদেশ (YouTube verified + live-verified Bangla IPTV)
  { title: 'Somoy TV', category: 'বাংলাদেশ', emoji: '📺', channelId: 'UCxHoBXkY88Tb8z1Ssj6CWsQ' },
  { title: 'Jamuna TV', category: 'বাংলাদেশ', emoji: '📺', channelId: 'UCN6sm8iHiPd0cnoUardDAnw' },
  { title: 'Independent TV', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'Channel 24', category: 'বাংলাদেশ', emoji: '📺', channelId: 'UCHLqIOMPk20w-6cFgkA90jw' },
  { title: 'DBC News', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'Ekattor TV', category: 'বাংলাদেশ', emoji: '📺', channelId: 'UC0ThmWmb7WQATrrDMLQph7Q' },
  { title: 'NTV', category: 'বাংলাদেশ', emoji: '📺', channelId: 'UC7ncoxY6bbd5UfPo6FdZNbA' },
  {
    title: 'Boishakhi TV',
    category: 'বাংলাদেশ',
    emoji: '📺',
    streamUrl: 'https://boishakhi.sonarbanglatv.com/boishakhi/boishakhitv/index.m3u8',
  },
  {
    title: 'Deshi TV',
    category: 'বাংলাদেশ',
    emoji: '📺',
    streamUrl: 'https://deshitv.deshitv24.net/live/myStream/playlist.m3u8',
  },
  { title: 'RTV', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'Channel i', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'ATN News', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'ATN Bangla', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'News24', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'Desh TV', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'Maasranga', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'Ekhon TV', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'BTV', category: 'বাংলাদেশ', emoji: '📺' },
  { title: 'Sangsad TV', category: 'বাংলাদেশ', emoji: '📺' },

  // আন্তর্জাতিক (YouTube verified)
  { title: 'Al Jazeera English', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCNye-wNBqNL5ZzHSJj3l8Bg' },
  { title: 'Al Jazeera Arabic', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCfiwzLy-8yKzIbsmZTzxDgw' },
  { title: 'DW News', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCknLrEdhRCp1aegoMqRaCZg' },
  { title: 'France 24 English', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCQfwfsi5VrQ8yKZ-UWmAEFg' },
  { title: 'France 24 Arabic', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCdTyuXgmJkG_O8_75eqej-w' },
  { title: 'Sky News', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCoMdktPbSTixAyNGwb-UYkQ' },
  { title: 'TRT World', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UC7fWeaHhqgM4Ry-RMpM2YYw' },
  { title: 'CNA', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UC83jt4dlz1Gjl58fzQrrKZg' },
  { title: 'WION', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'NDTV', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'India Today', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'ABC News', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'ABC News Australia', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'NBC News NOW', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'LiveNOW from FOX', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'Bloomberg', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'Yahoo Finance', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'Euronews', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCSrZ3UV4jOidv8ppoVuvW9Q' },
  { title: 'GB News', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'Africanews', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'Arirang', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'CGTN', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'NHK World', category: 'আন্তর্জাতিক', emoji: '🌍', channelId: 'UCSPEjw8F2nQDtmUKPFNF7_A' },
  { title: 'TaiwanPlus', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'Sky News Arabia', category: 'আন্তর্জাতিক', emoji: '🌍' },
  { title: 'Al Arabiya', category: 'আন্তর্জাতিক', emoji: '🌍' },

  // ইসলামিক
  { title: 'Saudi Quran TV', category: 'ইসলামিক', emoji: '🕌', channelId: 'UCos52azQNBgW63_9uDJoPDA' },
  { title: 'Saudi Sunnah TV', category: 'ইসলামিক', emoji: '🕌', channelId: 'UCROKYPep-UuODNwyipe6JMw' },
  { title: 'Makkah Live', category: 'ইসলামিক', emoji: '🕋' },

  // অন্যান্য
  { title: 'NASA', category: 'অন্যান্য', emoji: '🚀', channelId: 'UCLA_DiR1FfKNvjuUpBHmylQ' },
  { title: 'Red Bull TV', category: 'অন্যান্য', emoji: '🎬', channelId: 'UCblfuW_4rakIf2h6aqANefA' },
];

export const TV_CATALOG_DEFAULTS: TvChannel[] = CATALOG_SEEDS.map((s, idx) => {
  const isHls = Boolean(s.streamUrl);
  const isYt = Boolean(s.channelId);
  const verified = isHls || isYt;
  return {
    id: slugify(s.title),
    title: s.title,
    category: s.category,
    emoji: s.emoji,
    streamType: isHls ? 'hls' : 'youtube',
    streamUrl: s.streamUrl || null,
    channelId: s.channelId || null,
    youtubeEmbedUrl: s.channelId ? ytChannelEmbed(s.channelId) : null,
    isLive: verified,
    isEnabled: verified,
    verified,
    sortOrder: idx,
  };
});

export const VERIFIED_TV_SEEDS: TvChannel[] = TV_CATALOG_DEFAULTS.filter(
  (c) => c.verified && Boolean(c.youtubeEmbedUrl || c.streamUrl)
);

const YT_CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{20,26}$/;
const YT_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Strictly validates and normalizes an official YouTube URL (or bare UC channel ID)
 * into an official youtube.com/embed/... URL. Never accepts non-YouTube domains.
 */
export function parseOfficialYoutubeEmbedUrl(rawInput: string): {
  embedUrl: string;
  channelId: string | null;
} | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YT_CHANNEL_ID_RE.test(trimmed)) {
    return { embedUrl: ytChannelEmbed(trimmed), channelId: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();

  if (host === 'youtu.be') {
    const vid = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (YT_VIDEO_ID_RE.test(vid)) {
      return { embedUrl: `https://www.youtube.com/embed/${vid}`, channelId: null };
    }
    return null;
  }

  const isYtHost = host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com' || host === 'www.youtube-nocookie.com';
  if (!isYtHost) return null;

  if (parsed.pathname === '/embed/live_stream') {
    const ch = parsed.searchParams.get('channel') || '';
    if (YT_CHANNEL_ID_RE.test(ch)) {
      return { embedUrl: ytChannelEmbed(ch), channelId: ch };
    }
    return null;
  }

  if (parsed.pathname.startsWith('/embed/')) {
    const vid = parsed.pathname.slice('/embed/'.length).split('/')[0];
    if (YT_VIDEO_ID_RE.test(vid)) {
      return { embedUrl: `https://www.youtube.com/embed/${vid}`, channelId: null };
    }
    return null;
  }

  if (parsed.pathname === '/watch') {
    const vid = parsed.searchParams.get('v') || '';
    if (YT_VIDEO_ID_RE.test(vid)) {
      return { embedUrl: `https://www.youtube.com/embed/${vid}`, channelId: null };
    }
    return null;
  }

  if (parsed.pathname.startsWith('/live/')) {
    const vid = parsed.pathname.slice('/live/'.length).split('/')[0];
    if (YT_VIDEO_ID_RE.test(vid)) {
      return { embedUrl: `https://www.youtube.com/embed/${vid}`, channelId: null };
    }
    return null;
  }

  if (parsed.pathname.startsWith('/channel/')) {
    const ch = parsed.pathname.slice('/channel/'.length).split('/')[0];
    if (YT_CHANNEL_ID_RE.test(ch)) {
      return { embedUrl: ytChannelEmbed(ch), channelId: ch };
    }
    return null;
  }

  return null;
}

/**
 * Strictly validates an HTTPS HLS IPTV stream URL (.m3u8).
 * Blocks http://, javascript:, localhost, and non-HLS links.
 */
export function parseSafeHlsUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 500) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
    return null;
  }
  if (!/\.m3u8($|\?)/i.test(parsed.pathname + parsed.search)) {
    return null;
  }
  return parsed.toString();
}

export interface ParsedTvStreamInput {
  streamType: 'youtube' | 'hls';
  youtubeEmbedUrl: string | null;
  streamUrl: string | null;
  channelId: string | null;
}

export function parseTvStreamInput(rawInput: string): ParsedTvStreamInput | null {
  const yt = parseOfficialYoutubeEmbedUrl(rawInput);
  if (yt) {
    return {
      streamType: 'youtube',
      youtubeEmbedUrl: yt.embedUrl,
      streamUrl: null,
      channelId: yt.channelId,
    };
  }
  const hls = parseSafeHlsUrl(rawInput);
  if (hls) {
    return {
      streamType: 'hls',
      youtubeEmbedUrl: null,
      streamUrl: hls,
      channelId: null,
    };
  }
  return null;
}

export interface ParsedTvCsvRow {
  lineNumber: number;
  id: string;
  title: string;
  category: string;
  emoji: string;
  streamType: 'youtube' | 'hls';
  youtubeEmbedUrl: string | null;
  streamUrl: string | null;
  channelId: string | null;
  isEnabled: boolean;
}

export interface ParsedTvCsvResult {
  valid: ParsedTvCsvRow[];
  errors: string[];
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseTvCsv(csvText: string): ParsedTvCsvResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const valid: ParsedTvCsvRow[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    const cols = splitCsvLine(line);
    if (idx === 0 && /^(title|name|চ্যানেল)/i.test(cols[0] || '')) {
      return;
    }
    const lineNumber = idx + 1;
    const title = (cols[0] || '').trim().slice(0, 80);
    const rawCat = (cols[1] || 'অন্যান্য').trim();
    const rawUrl = (cols[2] || '').trim();
    const emoji = (cols[3] || '📺').trim().slice(0, 8) || '📺';
    const rawEnabled = (cols[4] || 'true').trim().toLowerCase();

    if (!title) {
      errors.push(`লাইন ${lineNumber}: চ্যানেলের নাম ফাঁকা।`);
      return;
    }
    const parsedStream = parseTvStreamInput(rawUrl);
    if (!parsedStream) {
      errors.push(`লাইন ${lineNumber} (${title}): বৈধ YouTube লিংক বা HTTPS .m3u8 IPTV লিংক নয়।`);
      return;
    }
    const category = TV_CATEGORIES.includes(rawCat as TvCategory) ? rawCat : 'অন্যান্য';
    const isEnabled = !['false', '0', 'no', 'off', 'বন্ধ'].includes(rawEnabled);

    valid.push({
      lineNumber,
      id: slugify(title),
      title,
      category,
      emoji,
      streamType: parsedStream.streamType,
      youtubeEmbedUrl: parsedStream.youtubeEmbedUrl,
      streamUrl: parsedStream.streamUrl,
      channelId: parsedStream.channelId,
      isEnabled,
    });
  });

  return { valid, errors };
}

export function makeTvChannelId(title: string): string {
  return slugify(title) || `tv_${Date.now()}`;
}
