// Types for OpenKara Community Source plugins, apiVersion 1.

export type LocalizedText = Record<string, string>;

export type Capability = "search" | "collections";

export interface AuthMethod {
  id: string;
  kind: "qr" | "secret";
  label: LocalizedText;
  placeholder?: string;
}

export interface Manifest {
  apiVersion: 1;
  id: string;
  name: LocalizedText;
  icon?: string;
  capabilities: Capability[];
  auth?: {
    required: boolean;
    methods: AuthMethod[];
  };
}

export interface SourceContext {
  /** A writable folder that only this source uses. */
  dataDir: string;
  /** Writes to the OpenKara log. Never log secrets. */
  log: (level: "debug" | "info" | "warn" | "error" | string, message: string) => void;
  /** OpenKara version. */
  version: string;
}

/** The object a source returned from sign-in. OpenKara stores it in the system credential store. */
export type Session = Record<string, unknown>;

export type AuthStep =
  | { state: "done"; session: Session; account: { name: string } }
  | {
      state: "pending";
      flow: string;
      /** data:image/ URI, for kind "qr". */
      image?: string;
      message?: string;
      scanned?: boolean;
      /** Default 2000, clamped to [1000, 10000]. */
      pollMs?: number;
    }
  | { state: "expired"; message?: string };

export interface Track {
  id: string;
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  /** https only. */
  coverUrl?: string;
  /** false: shown, not downloadable. */
  available?: boolean;
  /** Short badge, for example "VIP". */
  note?: string;
}

export interface TrackPage {
  tracks: Track[];
  hasMore: boolean;
}

/**
 * A result of search, collectionTracks, or resolve may carry `session`.
 * OpenKara then replaces the saved session with it, for example after the
 * service rotated a cookie.
 */
export interface SessionRefresh {
  session?: Session;
}

export interface Collection {
  id: string;
  name: string;
  trackCount?: number;
  kind?: "liked" | "playlist" | "album";
}

export type AudioExtension = "mp3" | "flac" | "m4a" | "aac" | "ogg" | "opus" | "wav";

/** One of url or file is required. */
export interface Resolved {
  /** https only. OpenKara downloads it. */
  url?: string;
  headers?: Record<string, string>;
  /** An absolute path inside `dir` that the plugin wrote. */
  file?: string;
  /** Required with url. */
  ext?: AudioExtension | string;
  /** LRC text to embed. */
  lyrics?: string;
}

export type SourceErrorCode = "auth_required" | "session_expired" | "refused" | "network";

/** Throw an Error with a `code`. Codes outside SourceErrorCode count as internal failures. */
export type SourceError = Error & { code: SourceErrorCode | string };

/** Every call receives `locale`, the OpenKara UI language, for example "zh-CN". */
export interface CallArgs {
  locale: string;
}

export interface SourcePlugin {
  signIn?(args: CallArgs & { method: string; input?: string }): Promise<AuthStep>;
  pollSignIn?(args: CallArgs & { method: string; flow: string }): Promise<AuthStep>;
  account?(args: CallArgs & { session: Session | null }): Promise<{ name: string }>;
  search?(args: CallArgs & { session: Session | null; query: string; page: number }): Promise<TrackPage & SessionRefresh>;
  /** The result is an array, so it cannot carry a refreshed session. */
  collections?(args: CallArgs & { session: Session | null }): Promise<Collection[]>;
  collectionTracks?(
    args: CallArgs & { session: Session | null; collectionId: string; page: number },
  ): Promise<TrackPage & SessionRefresh>;
  resolve?(args: CallArgs & { session: Session | null; track: Track; dir: string }): Promise<Resolved & SessionRefresh>;
}

/** The module's default export. */
export type SourceModule = SourcePlugin | ((ctx: SourceContext) => SourcePlugin | Promise<SourcePlugin>);
