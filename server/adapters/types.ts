export interface UnifiedCardItem {
  source: string;
  remoteId: string;
  name: string;
  author: string;
  tagline: string;
  description: string;
  firstMesPreview: string;
  tags: string[];
  tokenCount: number;
  hasLorebook: boolean;
  lorebookCount: number;
  firstMesLength: number;
  coverUrl: string;
  downloadFormat: "json" | "png" | "charx";
  likes?: number;
  updatedAt?: string;
  nsfw?: boolean;
  isEnglishLikely?: boolean;
  safetyReport?: {
    nsfwFlag: boolean;
    passedBlacklist: boolean;
    passedQualityGate: boolean;
  };
}

export interface DiscoverSearchParams {
  query: string;
  genre?: string;
  species?: string;
  gender?: string;
  language?: string;
  /** Dedicated Workshop community tag (e.g. "atelier-furry") */
  workshopTag?: string;
  sort: "depth" | "popular" | "latest" | "random";
  page: number;
  limit: number;
  requireLorebook: boolean;
  requireFurryOnly: boolean;
  styleStandard?: "asian_kemono" | "all_furry";
  minCraftTier?: "all" | "S" | "A" | "B";
  allowNsfw?: boolean;
  allowNsfl?: boolean;
  chubApiKey?: string;
  refresh?: boolean;
}

export interface DownloadedCardBinary {
  bytes: Uint8Array;
  filename: string;
  contentType: string;
  coverUrl?: string;
}

export interface CardSourceAdapter {
  readonly id: string;
  readonly label: string;
  search(params: DiscoverSearchParams): Promise<{
    items: UnifiedCardItem[];
    cached?: boolean;
    upstreamTotal?: number;
  }>;
  getDetail(remoteId: string): Promise<UnifiedCardItem>;
  downloadBinary(remoteId: string): Promise<DownloadedCardBinary>;
}

export interface DiscoverFilterConfig {
  minTokens: number;
  minFirstMesLength: number;
  requireLorebookDefault: boolean;
  requireFurryOnly: boolean;
  blockNsfw: boolean;
  blacklist: string[];
  nsfwAvoidList?: string[];
  chubApiKey?: string;
}
