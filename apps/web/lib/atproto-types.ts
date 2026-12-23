import type {
  AgiVerdictId,
  HarnessId,
  PromoLink,
  RecapPayloadV1,
} from "@agentrecap/shared";

export const COLLECTIONS = {
  recap: "dev.agentrecap.recap",
  unlisted: "dev.agentrecap.unlisted",
  featured: "dev.agentrecap.featured",
  hidden: "dev.agentrecap.hidden",
  rankTokens: "dev.agentrecap.rank.tokens",
  rankCurses: "dev.agentrecap.rank.curses",
  rankPolite: "dev.agentrecap.rank.polite",
  rankHarnesses: "dev.agentrecap.rank.harnesses",
  rankStreak: "dev.agentrecap.rank.streak",
  rankNightOwl: "dev.agentrecap.rank.nightowl",
} as const;

export type AtpCollection = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

export interface AtpPublicRecapRecord {
  $type: "dev.agentrecap.recap";
  schemaVersion: 1;
  year: number;
  createdAt: string;
  updatedAt: string;
  isFeatured: boolean;
  isPlausible: boolean;
  displayName: string;
  githubVerified: boolean;
  githubUsername?: string;
  githubAvatarUrl?: string;
  promoLinksJson: string; // JSON.stringify(PromoLink[])
  archetypeId: string;
  agiVerdictId: AgiVerdictId;
  primaryHarness: HarnessId;
  harnessIds: HarnessId[];
  harnessCount: number;
  totalPrompts: number;
  totalSessions: number;
  totalTokens: number;
  estimatedUsdCents: number; // Math.round(estimatedUsd * 100) — ATProto DAG-CBOR forbids floats
  curseCount: number;
  politeCount: number;
  apologyCount: number;
  sameRepoSwitches: number;
  longestStreak: number;
  nightOwlPct: number;
  hasQuote: boolean;
  highlightQuoteJson?: string; // JSON.stringify(HighlightQuote)
  badgeIds: string[];
  cliVersion: string;
  payloadJson: string; // JSON.stringify(RecapPayloadV1)
}

export interface UnlistedRecapEnvelope {
  schemaVersion: 1;
  year: number;
  createdAt: string;
  updatedAt: string;
  isPlausible: boolean;
  displayName: string | null;
  githubVerified: boolean;
  githubUsername: string | null;
  githubAvatarUrl: string | null;
  promoLinks: PromoLink[];
  cliVersion: string;
  payload: RecapPayloadV1;
  movedToPublicSlug?: string;
}

export interface AtpUnlistedRecapRecord {
  $type: "dev.agentrecap.unlisted";
  v: 1;
  year: number;
  iv: string; // base64url (12 bytes)
  tag: string; // base64url (16 bytes)
  ciphertext: string; // base64url (AES-128-GCM of deflated UnlistedRecapEnvelope JSON)
  createdAt: string;
}

export interface AtpHiddenRecapRecord {
  $type: "dev.agentrecap.hidden";
  v: 1;
  year: number;
  iv: string; // base64url (12 bytes)
  tag: string; // base64url (16 bytes)
  ciphertext: string; // base64url (AES-128-GCM of deflated AtpPublicRecapRecord JSON)
  hiddenAt: string;
}

export interface AtpGalleryCardRecord {
  $type: string; // collection NSID (featured or rank.*)
  slug: string; // canonical TID in dev.agentrecap.recap
  year: number;
  createdAt: string;
  isFeatured: boolean;
  displayName: string;
  githubVerified: boolean;
  githubUsername?: string;
  githubAvatarUrl?: string;
  promoLinksJson: string;
  archetypeId: string;
  agiVerdictId: AgiVerdictId;
  primaryHarness: HarnessId;
  harnessIds: HarnessId[];
  harnessCount: number;
  totalPrompts: number;
  totalSessions: number;
  totalTokens: number;
  estimatedUsdCents: number;
  curseCount: number;
  politeCount: number;
  apologyCount: number;
  sameRepoSwitches: number;
  longestStreak: number;
  nightOwlPct: number;
  hasQuote: boolean;
  highlightQuoteJson?: string;
  badgeIds: string[];
}
