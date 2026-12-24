"use client";
import { createContext, useContext } from "react";

export type AppId =
  | "control"
  | "explorer"
  | "gallery"
  | "skyMap"
  | "missions"
  | "nasaScience"
  | "search"
  | "terminal"
  | "about"
  | "image"
  | "fits"
  | "text"
  | "pdf"
  | "info"
  | "programs"
  | "program"
  | "disk"
  | "package"
  | "monitor"
  | "scan"
  | "catalogs"
  | "web";

export type AppProps = { path?: string; size?: number | null; prog?: string };

export type Bookmark = { path: string; size: number | null };

export type DeskApi = {
  open: (app: AppId, props?: AppProps) => void;
  /** Klasörse gezginde, dosyaysa türüne uygun pencerede açar. */
  openPath: (path: string, size?: number | null) => void;
  bookmarks: Bookmark[];
  toggleBookmark: (path: string, size?: number | null) => void;
};

export const DeskContext = createContext<DeskApi | null>(null);

export type WinInfo = { id: number; title: string; min: boolean };
/** Pencere listesi ayrı bağlamdadır; sürükleme yalnızca izleyiciyi yeniden çizer. */
export const WindowsContext = createContext<{
  wins: WinInfo[];
  focus: (id: number) => void;
  close: (id: number) => void;
}>({ wins: [], focus: () => {}, close: () => {} });
export const useWindows = () => useContext(WindowsContext);

export function useDesk() {
  const d = useContext(DeskContext);
  if (!d) throw new Error("DeskContext yok");
  return d;
}
