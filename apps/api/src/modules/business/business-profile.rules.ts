import { EntityManager } from 'typeorm';
import { BusinessAddress, GstRegistration, GstRegistrationStatus, GstRegistrationType } from '../../database/entities';
import { checkGstin } from '../taxation/gst-engine';
import { stateCodeFor, stateName } from '../taxation/gst-states';
import { isValidEmail, normalizeIndianMobile, usernameProblem } from '../verification/identity-rules';

export const CONSTITUTIONS = [
  'Proprietorship',
  'Partnership',
  'Limited Liability Partnership',
  'Private Limited Company',
  'Public Limited Company',
  'One Person Company',
  'Hindu Undivided Family',
  'Trust / Society',
  'Other',
] as const;

export interface BusinessDetailsInput {
  businessName: string;
  legalName?: string | null;
  username: string;
  constitution?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address: { line1: string; line2?: string | null; city: string; state: string; pincode: string };
  gstin?: string | null;
  website?: string | null;
}

export interface BusinessDetails {
  businessName: string;
  legalName: string;
  username: string;
  constitution: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: BusinessAddress;
  gstin: string | null;
  pan: string | null;
  website: string | null;
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** Checks and normalises business details (FR-BIZ-002). Every problem is listed at once. */
export function checkBusinessDetails(input: BusinessDetailsInput): { ok: true; value: BusinessDetails } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const businessName = clean(input.businessName, 200);
  if (businessName.length < 2) problems.push('Business name must be at least 2 characters');
  const legalName = clean(input.legalName, 200) || businessName;

  const username = clean(input.username, 60).toLowerCase();
  const uProblem = usernameProblem(username);
  if (uProblem) problems.push(uProblem);

  const constitution = clean(input.constitution, 60) || null;
  if (constitution && !(CONSTITUTIONS as readonly string[]).includes(constitution)) problems.push('Choose the type of business from the list');

  const contactEmail = clean(input.contactEmail, 255).toLowerCase() || null;
  if (contactEmail && !isValidEmail(contactEmail)) problems.push('Business email is not a valid email address');
  let contactPhone: string | null = null;
  if (clean(input.contactPhone, 30)) {
    contactPhone = normalizeIndianMobile(input.contactPhone);
    if (!contactPhone) problems.push('Business phone must be a 10-digit Indian mobile number');
  }

  const a = input.address ?? ({} as BusinessDetailsInput['address']);
  const line1 = clean(a.line1, 300);
  const line2 = clean(a.line2, 300) || null;
  const city = clean(a.city, 100);
  const stateCode = stateCodeFor(clean(a.state, 60));
  const pincode = clean(a.pincode, 10);
  if (line1.length < 3) problems.push('Enter the registered address');
  if (city.length < 2) problems.push('Enter the city');
  if (!stateCode) problems.push('Choose the state from the list');
  if (!/^[1-9]\d{5}$/.test(pincode)) problems.push('PIN code must be 6 digits');

  let gstin: string | null = null;
  let pan: string | null = null;
  if (clean(input.gstin, 20)) {
    const g = checkGstin(clean(input.gstin, 20));
    if (!g.ok) problems.push(g.problem);
    else {
      gstin = g.gstin;
      pan = g.pan;
      if (stateCode && g.stateCode !== stateCode) {
        problems.push(`This GSTIN is registered in ${stateName(g.stateCode) ?? g.stateCode}, but the address is in ${stateName(stateCode)}. Use the address on the GST certificate.`);
      }
    }
  }

  let website: string | null = clean(input.website, 255) || null;
  if (website) {
    if (!/^https?:\/\//i.test(website)) website = `https://${website}`;
    try {
      const u = new URL(website);
      if (!u.hostname.includes('.')) throw new Error();
    } catch {
      problems.push('Website must be a web address such as https://example.com');
    }
  }

  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    value: {
      businessName,
      legalName,
      username,
      constitution,
      contactEmail,
      contactPhone,
      address: { line1, line2, city, state: stateName(stateCode!) ?? clean(a.state, 60), stateCode, pincode, country: 'IN' },
      gstin,
      pan,
      website,
    },
  };
}

export function formatAddress(a: BusinessAddress): string {
  return [a.line1, a.line2, a.city, `${a.state} – ${a.pincode}`].filter(Boolean).join(', ');
}

/**
 * The business's GSTIN must have a GST registration (the tax engine reads registrations).
 * Creates it from the business details when missing; an existing one is left as it is.
 */
export async function ensureGstRegistration(m: EntityManager, d: BusinessDetails, adminId: string | null): Promise<GstRegistration | null> {
  if (!d.gstin) return null;
  const existing = await m.findOne(GstRegistration, { where: { gstin: d.gstin } });
  if (existing) return existing;
  return m.save(
    GstRegistration,
    m.create(GstRegistration, {
      gstin: d.gstin,
      pan: d.pan!,
      stateCode: d.gstin.slice(0, 2),
      legalName: d.legalName,
      tradeName: d.businessName !== d.legalName ? d.businessName : null,
      registeredAddress: formatAddress(d.address),
      constitution: d.constitution,
      registrationType: GstRegistrationType.REGULAR,
      status: GstRegistrationStatus.ACTIVE,
      updatedByAdminId: adminId,
    }),
  );
}
