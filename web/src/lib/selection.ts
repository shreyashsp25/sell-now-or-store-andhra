// The farmer's current crop / district / storage, shared by the screens and remembered on the phone.
import { useEffect, useState } from "react";

export interface Selection { crop: string; district: string; storage: string; qty: number; moneyWeeks: number; varieties: Record<string, string>; units: Record<string, { u: string; kg?: number }>;
  place: string;                       // current district (LGD code) the farmer chose; kept when the crop changes
  markets: Record<string, string>;     // chosen mandi per district (market id), "" = any mandi in the district
  recentPlaces: string[]; favMarkets: string[] }
const KEY = "selection";
const read = (): Partial<Selection> => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };

export function useSelection(): [Partial<Selection>, (s: Partial<Selection>) => void] {
  const [sel, setSel] = useState<Partial<Selection>>(read);
  useEffect(() => {
    const on = () => setSel(read());
    addEventListener("selection", on);
    return () => removeEventListener("selection", on);
  }, []);
  const update = (s: Partial<Selection>) => {
    const next = { ...read(), ...s };
    localStorage.setItem(KEY, JSON.stringify(next));
    setSel(next);
    dispatchEvent(new Event("selection"));
  };
  return [sel, update];
}
