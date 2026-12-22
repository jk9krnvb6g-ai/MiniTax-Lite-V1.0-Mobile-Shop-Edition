import type {
  BranchType,
  Customer,
  MasterSuggestion,
  MasterSuggestionCategory,
  ProductCategory,
} from '../types/minitax';

export const INITIAL_BRAND_SEEDS: readonly string[] = [
  'Apple',
  'Samsung',
  'Huawei',
  'realme',
  'OPPO',
  'vivo',
  'Xiaomi',
  'Redmi',
  'POCO',
  'HONOR',
  'Infinix',
  'TECNO',
  'Sony',
  'Sharp',
  'Nokia',
  'Motorola',
  'ASUS',
  'OnePlus',
  'Google',
  'Nothing',
];

export const INITIAL_RAM_SEEDS: readonly string[] = [
  '2GB',
  '3GB',
  '4GB',
  '6GB',
  '8GB',
  '12GB',
  '16GB',
  '24GB',
  '32GB',
];

export const INITIAL_STORAGE_SEEDS: readonly string[] = [
  '32GB',
  '64GB',
  '128GB',
  '256GB',
  '512GB',
  '1TB',
  '2TB',
];

export const MASTER_SEED_FLAGS = {
  BRANDS: 'seeded_brands_v1',
  RAM: 'seeded_ram_v1',
  STORAGE: 'seeded_storage_v1',
} as const;

export const THAI_FEEDBACK_MESSAGES = {
  ADD_SUCCESS: 'เพิ่มข้อมูลสำเร็จ',
  EDIT_SUCCESS: 'แก้ไขข้อมูลสำเร็จ',
  DELETE_SUCCESS: 'ลบข้อมูลสำเร็จ',
  DUPLICATE_FOUND: 'พบข้อมูลซ้ำ',
  MERGE_SUCCESS: 'รวมข้อมูลสำเร็จ',
  DELETE_FAILED: 'ไม่สามารถลบข้อมูลได้',
  SAVE_FAILED: 'ไม่สามารถบันทึกข้อมูลได้',
} as const;

export function normalizeSuggestionValue(value: string | undefined | null): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function cleanSuggestionValue(value: string | undefined | null): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function normalizeCustomerTaxId(taxId: string | undefined | null): string {
  return String(taxId ?? '').replace(/[^0-9]/g, '');
}

export function normalizeBranchCode(
  branchType: BranchType | string | undefined | null,
  branchCode: string | undefined | null
): string {
  const normalizedType = String(branchType || 'HEAD_OFFICE').toUpperCase();
  if (normalizedType !== 'BRANCH') return '00000';
  const digits = String(branchCode ?? '').replace(/[^0-9]/g, '');
  if (!digits) return '00000';
  return digits.padStart(5, '0').slice(-5);
}

export function normalizeCustomerPhone(phone: string | undefined | null): string {
  return String(phone ?? '').replace(/[^0-9]/g, '');
}

export function getCustomerDisplayName(customer: Pick<Customer, 'name' | 'companyName'>): string {
  const company = cleanSuggestionValue(customer.companyName);
  const name = cleanSuggestionValue(customer.name);
  return company || name;
}

export function findDuplicateCustomers(
  existingCustomers: Customer[],
  candidate: {
    id?: string;
    name?: string;
    companyName?: string;
    taxId?: string;
    address?: string;
    branchType?: BranchType;
    branchCode?: string;
    phone?: string;
  }
): Customer[] {
  const candidateTaxId = normalizeCustomerTaxId(candidate.taxId);
  const candidateBranch = normalizeBranchCode(candidate.branchType, candidate.branchCode);
  const candidateName = normalizeSuggestionValue(candidate.companyName || candidate.name);
  const candidatePhone = normalizeCustomerPhone(candidate.phone);
  const candidateAddress = normalizeSuggestionValue(candidate.address);

  return existingCustomers.filter((existing) => {
    if (candidate.id && existing.id === candidate.id) return false;

    const existingTaxId = normalizeCustomerTaxId(existing.taxId);
    const existingBranch = normalizeBranchCode(existing.branchType, existing.branchCode);

    // Case 1: Tax ID provided -> match normalized Tax ID + normalized Branch Code
    // Never treat different branch codes as duplicates!
    if (candidateTaxId) {
      if (!existingTaxId) return false;
      return existingTaxId === candidateTaxId && existingBranch === candidateBranch;
    }

    // Case 2: No Tax ID -> support matching non-tax-ID customers by display name + phone (or exact address if no phone)
    if (!candidateName) return false;
    const existingName = normalizeSuggestionValue(existing.companyName || existing.name);
    if (existingName !== candidateName) return false;

    // If existing has a Tax ID and candidate doesn't, only consider duplicate if phone matches closely
    const existingPhone = normalizeCustomerPhone(existing.phone);
    if (candidatePhone && existingPhone) {
      return candidatePhone === existingPhone;
    }
    if (!candidatePhone && !existingPhone) {
      const existingAddress = normalizeSuggestionValue(existing.address);
      if (candidateAddress && existingAddress) {
        return candidateAddress === existingAddress;
      }
      return true;
    }
    return false;
  });
}

export function findDuplicateCustomerGroups(customers: Customer[]): Customer[][] {
  const visited = new Set<string>();
  const groups: Customer[][] = [];

  for (const customer of customers) {
    if (visited.has(customer.id)) continue;
    const matches = findDuplicateCustomers(customers, customer).filter((m) => !visited.has(m.id));
    if (matches.length > 0) {
      const group = [customer, ...matches];
      group.forEach((c) => visited.add(c.id));
      groups.push(group);
    }
  }

  return groups;
}

export function filterAndRankSuggestions(
  allSuggestions: MasterSuggestion[],
  category: MasterSuggestionCategory,
  query: string,
  options?: {
    parentBrand?: string;
    limit?: number;
  }
): MasterSuggestion[] {
  const normQuery = normalizeSuggestionValue(query);
  const normParentBrand = normalizeSuggestionValue(options?.parentBrand);
  const limit = options?.limit ?? 30;

  let pool = allSuggestions.filter((item) => item.category === category);

  if (category === 'MODEL' && normParentBrand) {
    pool = pool.filter((item) => normalizeSuggestionValue(item.parentBrand) === normParentBrand);
  }

  const scored: Array<{ item: MasterSuggestion; matchRank: number }> = [];

  for (const item of pool) {
    const normValue = normalizeSuggestionValue(item.value);
    if (!normQuery) {
      scored.push({ item, matchRank: 0 });
    } else if (normValue === normQuery) {
      scored.push({ item, matchRank: 0 });
    } else if (normValue.startsWith(normQuery)) {
      scored.push({ item, matchRank: 1 });
    } else if (normValue.includes(normQuery)) {
      scored.push({ item, matchRank: 2 });
    }
  }

  scored.sort((a, b) => {
    if (a.matchRank !== b.matchRank) return a.matchRank - b.matchRank;
    if (b.item.usageCount !== a.item.usageCount) return b.item.usageCount - a.item.usageCount;
    const lastA = a.item.lastUsedAt || '';
    const lastB = b.item.lastUsedAt || '';
    if (lastA !== lastB) return lastB.localeCompare(lastA);
    return a.item.value.localeCompare(b.item.value, 'th');
  });

  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Formats RAM + Storage for invoice display:
 * - "8GB" + "256GB" -> "8/256GB"
 * - "12GB" + "512GB" -> "12/512GB"
 * - "12GB" + "1TB" -> "12GB/1TB"
 * - "" + "256GB" -> "256GB"
 * - "8GB" + "" -> "RAM 8GB"
 * - "" + "" -> ""
 * Never emits undefined, null, or stray slashes.
 */
export function formatRamAndStorage(
  ram?: string | null,
  storage?: string | null
): string {
  const cleanRam = cleanSuggestionValue(ram);
  const cleanStorage = cleanSuggestionValue(storage);

  if (!cleanRam && !cleanStorage) return '';
  if (cleanRam && !cleanStorage) {
    return /^ram\b/i.test(cleanRam) ? cleanRam : `RAM ${cleanRam}`;
  }
  if (!cleanRam && cleanStorage) {
    return cleanStorage;
  }

  // Strip leading "RAM " if user typed it
  const ramNoPrefix = cleanRam.replace(/^ram\s+/i, '').trim();
  const ramMatch = /^(\d+(?:\.\d+)?)\s*(GB|TB|MB)?$/i.exec(ramNoPrefix);
  const storageMatch = /^(\d+(?:\.\d+)?)\s*(GB|TB|MB)?$/i.exec(cleanStorage);

  if (ramMatch && storageMatch) {
    const ramNum = ramMatch[1];
    const ramUnit = (ramMatch[2] || '').toUpperCase();
    const storageNum = storageMatch[1];
    const storageUnit = (storageMatch[2] || '').toUpperCase();

    if (ramUnit && storageUnit && ramUnit === storageUnit) {
      return `${ramNum}/${storageNum}${storageUnit}`;
    }
    if (!ramUnit && storageUnit) {
      return `${ramNum}/${storageNum}${storageUnit}`;
    }
    if (ramUnit && storageUnit && ramUnit !== storageUnit) {
      return `${ramNum}${ramUnit}/${storageNum}${storageUnit}`;
    }
  }

  return `${ramNoPrefix}/${cleanStorage}`;
}

export function buildSeedSuggestions(nowIso: string): MasterSuggestion[] {
  const rows: MasterSuggestion[] = [];
  const push = (category: MasterSuggestionCategory, value: string, index: number) => {
    const norm = normalizeSuggestionValue(value);
    rows.push({
      id: `seed-${category.toLowerCase()}-${norm.replace(/[^a-z0-9]+/g, '-')}-${index}`,
      category,
      value,
      normalizedValue: norm,
      parentBrand: '',
      normalizedParentBrand: '',
      usageCount: 0,
      lastUsedAt: undefined,
      isSeed: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  };

  INITIAL_BRAND_SEEDS.forEach((b, i) => push('BRAND', b, i));
  INITIAL_RAM_SEEDS.forEach((r, i) => push('RAM', r, i));
  INITIAL_STORAGE_SEEDS.forEach((s, i) => push('STORAGE', s, i));

  return rows;
}

export interface ProductSuggestionInput {
  category: ProductCategory;
  description: string;
  unitPriceSatang?: number;
}
