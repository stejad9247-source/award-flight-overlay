/**
 * Static curated Amex Membership Rewards → airline transfer table (feature-flagged).
 * No live Amex / points.me calls. Transfers are generally irreversible.
 */

export interface AmexTransferPath {
  id: string;
  program: string;
  programDisplayName: string;
  ratioLabel: string;
  notes?: string;
}

export const AMEX_TRANSFER_FEATURE_ENABLED = true;

export const AMEX_TRANSFER_IRREVERSIBILITY_WARNING =
  'Transfers are generally irreversible. Confirm partner availability and transfer times before moving points.';

/** Curated mock/static paths — not live rates. */
export const AMEX_TRANSFER_TABLE: AmexTransferPath[] = [
  {
    id: 'amex-aa',
    program: 'aa_aadvantage',
    programDisplayName: 'American AAdvantage',
    ratioLabel: '1:1',
    notes: 'Static curated entry for MVP demos',
  },
  {
    id: 'amex-aeroplan',
    program: 'air_canada_aeroplan',
    programDisplayName: 'Air Canada Aeroplan',
    ratioLabel: '1:1',
  },
  {
    id: 'amex-delta',
    program: 'delta_skymiles',
    programDisplayName: 'Delta SkyMiles',
    ratioLabel: '1:1',
  },
  {
    id: 'amex-flyingblue',
    program: 'flying_blue',
    programDisplayName: 'Air France/KLM Flying Blue',
    ratioLabel: '1:1',
  },
];

export function transferPathsForProgram(program: string): AmexTransferPath[] {
  if (!AMEX_TRANSFER_FEATURE_ENABLED) return [];
  return AMEX_TRANSFER_TABLE.filter((row) => row.program === program);
}
