/**
 * GST state codes (the first two digits of a GSTIN), as published for GST registration.
 * Retired codes are not listed: 25 (Daman and Diu, merged into 26 in 2020) and 28 (Andhra Pradesh
 * before 2014, now 37).
 */
export const GST_STATES: ReadonlyArray<{ code: string; name: string; unionTerritory: boolean; legislature: boolean }> = [
  { code: '01', name: 'Jammu and Kashmir', unionTerritory: true, legislature: true },
  { code: '02', name: 'Himachal Pradesh', unionTerritory: false, legislature: true },
  { code: '03', name: 'Punjab', unionTerritory: false, legislature: true },
  { code: '04', name: 'Chandigarh', unionTerritory: true, legislature: false },
  { code: '05', name: 'Uttarakhand', unionTerritory: false, legislature: true },
  { code: '06', name: 'Haryana', unionTerritory: false, legislature: true },
  { code: '07', name: 'Delhi', unionTerritory: true, legislature: true },
  { code: '08', name: 'Rajasthan', unionTerritory: false, legislature: true },
  { code: '09', name: 'Uttar Pradesh', unionTerritory: false, legislature: true },
  { code: '10', name: 'Bihar', unionTerritory: false, legislature: true },
  { code: '11', name: 'Sikkim', unionTerritory: false, legislature: true },
  { code: '12', name: 'Arunachal Pradesh', unionTerritory: false, legislature: true },
  { code: '13', name: 'Nagaland', unionTerritory: false, legislature: true },
  { code: '14', name: 'Manipur', unionTerritory: false, legislature: true },
  { code: '15', name: 'Mizoram', unionTerritory: false, legislature: true },
  { code: '16', name: 'Tripura', unionTerritory: false, legislature: true },
  { code: '17', name: 'Meghalaya', unionTerritory: false, legislature: true },
  { code: '18', name: 'Assam', unionTerritory: false, legislature: true },
  { code: '19', name: 'West Bengal', unionTerritory: false, legislature: true },
  { code: '20', name: 'Jharkhand', unionTerritory: false, legislature: true },
  { code: '21', name: 'Odisha', unionTerritory: false, legislature: true },
  { code: '22', name: 'Chhattisgarh', unionTerritory: false, legislature: true },
  { code: '23', name: 'Madhya Pradesh', unionTerritory: false, legislature: true },
  { code: '24', name: 'Gujarat', unionTerritory: false, legislature: true },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', unionTerritory: true, legislature: false },
  { code: '27', name: 'Maharashtra', unionTerritory: false, legislature: true },
  { code: '29', name: 'Karnataka', unionTerritory: false, legislature: true },
  { code: '30', name: 'Goa', unionTerritory: false, legislature: true },
  { code: '31', name: 'Lakshadweep', unionTerritory: true, legislature: false },
  { code: '32', name: 'Kerala', unionTerritory: false, legislature: true },
  { code: '33', name: 'Tamil Nadu', unionTerritory: false, legislature: true },
  { code: '34', name: 'Puducherry', unionTerritory: true, legislature: true },
  { code: '35', name: 'Andaman and Nicobar Islands', unionTerritory: true, legislature: false },
  { code: '36', name: 'Telangana', unionTerritory: false, legislature: true },
  { code: '37', name: 'Andhra Pradesh', unionTerritory: false, legislature: true },
  { code: '38', name: 'Ladakh', unionTerritory: true, legislature: false },
];

const ALIASES: Record<string, string> = {
  jk: '01', jammukashmir: '01', jammuandkashmir: '01',
  uttaranchal: '05',
  newdelhi: '07', nctofdelhi: '07', delhinct: '07', nationalcapitalterritoryofdelhi: '07',
  up: '09', orissa: '21',
  daman: '26', diu: '26', damananddiu: '26', dadranagarhaveli: '26', dadraandnagarhaveli: '26', dnhdd: '26',
  pondicherry: '34', andaman: '35', andamanandnicobar: '35', andamannicobar: '35', andamannicobarislands: '35',
  telengana: '36', ap: '37', tn: '33', mp: '23', wb: '19', hp: '02',
};

const key = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const BY_KEY = new Map<string, string>([
  ...GST_STATES.map((s) => [key(s.name), s.code] as [string, string]),
  ...Object.entries(ALIASES),
]);

/** GST state code for a state name or code as people type it; null when it cannot be told. */
export function stateCodeFor(input: string | null | undefined): string | null {
  if (!input) return null;
  const t = input.trim();
  if (/^\d{1,2}$/.test(t)) {
    const c = t.padStart(2, '0');
    return GST_STATES.some((s) => s.code === c) ? c : null;
  }
  return BY_KEY.get(key(t)) ?? null;
}

export function stateName(code: string): string | null {
  return GST_STATES.find((s) => s.code === code)?.name ?? null;
}

/** Union territories without a legislature charge UTGST instead of SGST. */
export function usesUtgst(code: string): boolean {
  const s = GST_STATES.find((x) => x.code === code);
  return Boolean(s?.unionTerritory && !s.legislature);
}
