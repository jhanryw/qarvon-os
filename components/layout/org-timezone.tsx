"use client";

import { createContext, useContext } from "react";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";

const OrgTimezone = createContext(DEFAULT_TIMEZONE);

export function OrgTimezoneProvider({ timezone, children }: { timezone: string; children: React.ReactNode }) {
  return <OrgTimezone.Provider value={timezone}>{children}</OrgTimezone.Provider>;
}

// "Hoje" da organização (não o do navegador nem o do servidor).
export function useOrgToday(): string {
  return dateInTimezone(useContext(OrgTimezone));
}
