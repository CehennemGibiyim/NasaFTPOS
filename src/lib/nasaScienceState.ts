import { NASA_MISSIONS } from "./nasaCatalog.ts";
import {
  NASA_DOMAINS,
  NASA_STATUS_LABEL,
  type NasaDomain,
  type NasaStatus,
} from "./nasaTypes.ts";

export const NASA_SCIENCE_SESSION_STORAGE_KEY = "nasaftpos-nasa-science-session-v1";

export type NasaScienceSessionState = {
  view: "missions" | "centers" | "media" | "live";
  query: string;
  domain: NasaDomain | "all";
  status: NasaStatus | "all";
  mediaQuery: string;
  mediaMissionId: string;
  liveQuery: string;
};

export type NasaScienceStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export const DEFAULT_NASA_SCIENCE_SESSION_STATE: NasaScienceSessionState = {
  view: "missions",
  query: "",
  domain: "all",
  status: "all",
  mediaQuery: "",
  mediaMissionId: "all",
  liveQuery: "hubble",
};

const VIEWS = new Set<string>(["missions", "centers", "media", "live"]);
const DOMAINS = new Set<string>(["all", ...NASA_DOMAINS.map(({ id }) => id)]);
const STATUSES = new Set<string>(["all", ...Object.keys(NASA_STATUS_LABEL)]);
const MISSION_IDS = new Set(NASA_MISSIONS.map(({ id }) => id));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function defaultState(): NasaScienceSessionState {
  return { ...DEFAULT_NASA_SCIENCE_SESSION_STATE };
}

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

export function parseNasaScienceSessionState(input: unknown): NasaScienceSessionState {
  const source = isRecord(input) ? input : {};
  const view = typeof source.view === "string" && VIEWS.has(source.view)
    ? source.view as NasaScienceSessionState["view"]
    : DEFAULT_NASA_SCIENCE_SESSION_STATE.view;
  const domain = typeof source.domain === "string" && DOMAINS.has(source.domain)
    ? source.domain as NasaDomain | "all"
    : DEFAULT_NASA_SCIENCE_SESSION_STATE.domain;
  const status = typeof source.status === "string" && STATUSES.has(source.status)
    ? source.status as NasaStatus | "all"
    : DEFAULT_NASA_SCIENCE_SESSION_STATE.status;
  const mediaMissionId = source.mediaMissionId === "all" ||
    (typeof source.mediaMissionId === "string" && MISSION_IDS.has(source.mediaMissionId))
    ? source.mediaMissionId
    : DEFAULT_NASA_SCIENCE_SESSION_STATE.mediaMissionId;
  return {
    view,
    query: text(source.query, DEFAULT_NASA_SCIENCE_SESSION_STATE.query),
    domain,
    status,
    mediaQuery: text(source.mediaQuery, DEFAULT_NASA_SCIENCE_SESSION_STATE.mediaQuery),
    mediaMissionId,
    liveQuery: text(source.liveQuery, DEFAULT_NASA_SCIENCE_SESSION_STATE.liveQuery),
  };
}

function browserStorage(): NasaScienceStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadNasaScienceSessionState(storage?: NasaScienceStorage): NasaScienceSessionState {
  try {
    const target = storage ?? browserStorage();
    if (!target) return defaultState();
    const raw = target.getItem(NASA_SCIENCE_SESSION_STORAGE_KEY);
    return raw ? parseNasaScienceSessionState(JSON.parse(raw)) : defaultState();
  } catch {
    return defaultState();
  }
}

export function saveNasaScienceSessionState(
  state: NasaScienceSessionState,
  storage?: NasaScienceStorage,
): void {
  try {
    const target = storage ?? browserStorage();
    target?.setItem(NASA_SCIENCE_SESSION_STORAGE_KEY, JSON.stringify(parseNasaScienceSessionState(state)));
  } catch {
    // Storage can be unavailable in private browsing or when quota is exhausted.
  }
}
