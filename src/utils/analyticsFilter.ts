import {
  Customer,
  DocumentStatus,
  DocumentType,
  FinancialDocument,
  PaymentMethod,
} from '../types/minitax';
import { aggregateSalesAndVatMetrics } from './finance';

export type AnalyticsDatePreset =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_WEEK'
  | 'LAST_WEEK'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_QUARTER'
  | 'THIS_YEAR'
  | 'LAST_YEAR'
  | 'ALL'
  | 'CUSTOM';

export type DeletedVisibilityFilter = 'ALL' | 'VISIBLE_ONLY' | 'DELETED_ONLY';

export interface SmartDocumentFilter {
  searchText?: string;
  datePreset?: AnalyticsDatePreset;
  startDate?: string;
  endDate?: string;
  documentTypes?: DocumentType[];
  statuses?: DocumentStatus[];
  deletedMode?: DeletedVisibilityFilter;
  customerName?: string;
  brand?: string;
  model?: string;
  ram?: string;
  storage?: string;
  color?: string;
  imeiOrSerial?: string;
  paymentMethods?: PaymentMethod[];
  minAmountBaht?: number | null;
  maxAmountBaht?: number | null;
  hasCancelReason?: boolean;
  hasDeleteReason?: boolean;
  productDescription?: string;
}

export interface ActiveFilterChip {
  id: string;
  label: string;
  valueLabel: string;
}

export type SortDirection = 'asc' | 'desc';

export type DocumentSortField =
  | 'issueDate'
  | 'documentNumber'
  | 'buyerName'
  | 'grandTotalSatang'
  | 'vatAmountSatang'
  | 'status';

export interface TopProductMetric {
  name: string;
  brand?: string;
  qty: number;
  docCount: number;
  totalSatang: number;
}

export interface TopBrandMetric {
  brand: string;
  qty: number;
  docCount: number;
  totalSatang: number;
}

export interface TopCustomerMetric {
  key: string;
  name: string;
  phone?: string;
  docCount: number;
  totalSatang: number;
}

export interface PaginatedResult<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  startIndex: number;
  endIndex: number;
}

export const DATE_PRESET_LABELS_TH: Record<AnalyticsDatePreset, string> = {
  TODAY: 'วันนี้',
  YESTERDAY: 'เมื่อวาน',
  THIS_WEEK: 'สัปดาห์นี้',
  LAST_WEEK: 'สัปดาห์ก่อน',
  THIS_MONTH: 'เดือนนี้',
  LAST_MONTH: 'เดือนก่อน',
  THIS_QUARTER: 'ไตรมาสนี้',
  THIS_YEAR: 'ปีนี้',
  LAST_YEAR: 'ปีก่อน',
  ALL: 'ทั้งหมด',
  CUSTOM: 'กำหนดช่วงเอง',
};

export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function getLastDayOfMonth(year: number, month1To12: number): string {
  const dt = new Date(year, month1To12, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Resolve any date preset into inclusive YYYY-MM-DD bounds.
 */
export function resolveDatePresetRange(
  preset: AnalyticsDatePreset,
  referenceToday: string = getLocalTodayIso(),
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string; label: string } {
  const [yNum, mNum, dNum] = referenceToday.split('-').map(Number);
  const refDate = new Date(yNum || 2026, (mNum || 1) - 1, dNum || 1);
  const year = refDate.getFullYear();
  const month = refDate.getMonth() + 1;

  switch (preset) {
    case 'TODAY':
      return { startDate: referenceToday, endDate: referenceToday, label: DATE_PRESET_LABELS_TH.TODAY };
    case 'YESTERDAY': {
      const yDay = addDaysIso(referenceToday, -1);
      return { startDate: yDay, endDate: yDay, label: DATE_PRESET_LABELS_TH.YESTERDAY };
    }
    case 'THIS_WEEK': {
      // Monday-start week
      const dayOfWeek = refDate.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const start = addDaysIso(referenceToday, diffToMonday);
      const end = addDaysIso(start, 6);
      return { startDate: start, endDate: end, label: DATE_PRESET_LABELS_TH.THIS_WEEK };
    }
    case 'LAST_WEEK': {
      const dayOfWeek = refDate.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const thisMonday = addDaysIso(referenceToday, diffToMonday);
      const start = addDaysIso(thisMonday, -7);
      const end = addDaysIso(thisMonday, -1);
      return { startDate: start, endDate: end, label: DATE_PRESET_LABELS_TH.LAST_WEEK };
    }
    case 'THIS_MONTH': {
      const prefix = `${year}-${String(month).padStart(2, '0')}`;
      return {
        startDate: `${prefix}-01`,
        endDate: getLastDayOfMonth(year, month),
        label: DATE_PRESET_LABELS_TH.THIS_MONTH,
      };
    }
    case 'LAST_MONTH': {
      const prevYear = month === 1 ? year - 1 : year;
      const prevMonth = month === 1 ? 12 : month - 1;
      const prefix = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
      return {
        startDate: `${prefix}-01`,
        endDate: getLastDayOfMonth(prevYear, prevMonth),
        label: DATE_PRESET_LABELS_TH.LAST_MONTH,
      };
    }
    case 'THIS_QUARTER': {
      const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
      const qEndMonth = qStartMonth + 2;
      return {
        startDate: `${year}-${String(qStartMonth).padStart(2, '0')}-01`,
        endDate: getLastDayOfMonth(year, qEndMonth),
        label: DATE_PRESET_LABELS_TH.THIS_QUARTER,
      };
    }
    case 'THIS_YEAR':
      return {
        startDate: `${year}-01-01`,
        endDate: `${year}-12-31`,
        label: DATE_PRESET_LABELS_TH.THIS_YEAR,
      };
    case 'LAST_YEAR': {
      const prevYear = year - 1;
      return {
        startDate: `${prevYear}-01-01`,
        endDate: `${prevYear}-12-31`,
        label: DATE_PRESET_LABELS_TH.LAST_YEAR,
      };
    }
    case 'CUSTOM':
      return {
        startDate: customStart || '',
        endDate: customEnd || '',
        label: DATE_PRESET_LABELS_TH.CUSTOM,
      };
    case 'ALL':
    default:
      return { startDate: '', endDate: '', label: DATE_PRESET_LABELS_TH.ALL };
  }
}

const BRAND_KEYWORDS: Array<{ brand: string; tokens: string[] }> = [
  { brand: 'Apple', tokens: ['apple', 'iphone', 'ipad', 'macbook', 'airpods', 'watch'] },
  { brand: 'Samsung', tokens: ['samsung', 'galaxy'] },
  { brand: 'OPPO', tokens: ['oppo', 'reno'] },
  { brand: 'vivo', tokens: ['vivo', 'iqoo'] },
  { brand: 'Xiaomi', tokens: ['xiaomi', 'redmi', 'poco'] },
  { brand: 'realme', tokens: ['realme'] },
  { brand: 'HONOR', tokens: ['honor'] },
  { brand: 'Huawei', tokens: ['huawei'] },
  { brand: 'OnePlus', tokens: ['oneplus'] },
  { brand: 'Google', tokens: ['pixel'] },
  { brand: 'Nokia', tokens: ['nokia'] },
  { brand: 'Infinix', tokens: ['infinix'] },
  { brand: 'TECNO', tokens: ['tecno'] },
];

/**
 * Resolve brand name for an item using structured device.brand first,
 * falling back cleanly to explicit keyword matching in item description.
 */
export function inferItemBrand(item: {
  description?: string;
  devices?: Array<{ brand?: string }>;
}): string {
  const structuredBrand = item.devices?.find((d) => d.brand && d.brand.trim())?.brand?.trim();
  if (structuredBrand) {
    const lower = structuredBrand.toLowerCase();
    const matched = BRAND_KEYWORDS.find((entry) => entry.brand.toLowerCase() === lower);
    return matched ? matched.brand : structuredBrand;
  }
  const descLower = (item.description || '').toLowerCase();
  for (const entry of BRAND_KEYWORDS) {
    if (entry.tokens.some((tok) => descLower.includes(tok))) {
      return entry.brand;
    }
  }
  return 'ไม่ระบุแบรนด์';
}

export function normalizeText(value?: string | null): string {
  return String(value ?? '').trim().toLowerCase();
}

/**
 * Collect distinct facet values from real documents for Smart Filter dropdowns.
 */
export function extractDocumentFilterFacets(documents: FinancialDocument[]) {
  const brands = new Set<string>();
  const models = new Set<string>();
  const rams = new Set<string>();
  const storages = new Set<string>();
  const colors = new Set<string>();
  const customers = new Set<string>();
  const paymentMethods = new Set<PaymentMethod>();

  for (const doc of documents) {
    if (doc.buyerSnapshot?.name?.trim()) {
      customers.add(doc.buyerSnapshot.name.trim());
    }
    if (doc.paymentMethod) {
      paymentMethods.add(doc.paymentMethod);
    }
    for (const item of doc.items || []) {
      const b = inferItemBrand(item);
      if (b && b !== 'ไม่ระบุแบรนด์') brands.add(b);
      for (const dev of item.devices || []) {
        if (dev.brand?.trim()) brands.add(dev.brand.trim());
        if (dev.model?.trim()) models.add(dev.model.trim());
        if (dev.ram?.trim()) rams.add(dev.ram.trim());
        if (dev.storageCapacity?.trim()) storages.add(dev.storageCapacity.trim());
        if (dev.color?.trim()) colors.add(dev.color.trim());
      }
    }
  }

  const sortAlpha = (set: Set<string>) =>
    Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));

  return {
    brands: sortAlpha(brands),
    models: sortAlpha(models),
    rams: sortAlpha(rams),
    storages: sortAlpha(storages),
    colors: sortAlpha(colors),
    customers: sortAlpha(customers),
    paymentMethods: Array.from(paymentMethods),
  };
}

/**
 * Filter documents strictly according to SmartDocumentFilter criteria.
 */
export function filterDocumentsSmart(
  documents: FinancialDocument[],
  filter: SmartDocumentFilter,
  referenceToday: string = getLocalTodayIso()
): FinancialDocument[] {
  const q = normalizeText(filter.searchText);
  const custFilter = normalizeText(filter.customerName);
  const brandFilter = normalizeText(filter.brand);
  const modelFilter = normalizeText(filter.model);
  const ramFilter = normalizeText(filter.ram);
  const storageFilter = normalizeText(filter.storage);
  const colorFilter = normalizeText(filter.color);
  const imeiFilter = normalizeText(filter.imeiOrSerial);
  const prodFilter = normalizeText(filter.productDescription);

  let effectiveStart = filter.startDate || '';
  let effectiveEnd = filter.endDate || '';
  if (filter.datePreset && filter.datePreset !== 'CUSTOM' && filter.datePreset !== 'ALL') {
    const resolved = resolveDatePresetRange(filter.datePreset, referenceToday);
    effectiveStart = resolved.startDate;
    effectiveEnd = resolved.endDate;
  }

  const minSatang =
    filter.minAmountBaht !== undefined && filter.minAmountBaht !== null && Number.isFinite(filter.minAmountBaht)
      ? Math.round(filter.minAmountBaht * 100)
      : null;
  const maxSatang =
    filter.maxAmountBaht !== undefined && filter.maxAmountBaht !== null && Number.isFinite(filter.maxAmountBaht)
      ? Math.round(filter.maxAmountBaht * 100)
      : null;

  return documents.filter((doc) => {
    // Deleted visibility
    const isDel = Boolean(doc.isDeleted);
    if (filter.deletedMode === 'VISIBLE_ONLY' && isDel) return false;
    if (filter.deletedMode === 'DELETED_ONLY' && !isDel) return false;

    // Status
    if (filter.statuses && filter.statuses.length > 0 && !filter.statuses.includes(doc.status)) {
      return false;
    }

    // Document type
    if (
      filter.documentTypes &&
      filter.documentTypes.length > 0 &&
      !filter.documentTypes.includes(doc.documentType)
    ) {
      return false;
    }

    // Date bounds (inclusive YYYY-MM-DD)
    if (effectiveStart && doc.issueDate < effectiveStart) return false;
    if (effectiveEnd && doc.issueDate > effectiveEnd) return false;

    // Payment method
    if (
      filter.paymentMethods &&
      filter.paymentMethods.length > 0 &&
      !filter.paymentMethods.includes(doc.paymentMethod)
    ) {
      return false;
    }

    // Amount range
    if (minSatang !== null && doc.grandTotalSatang < minSatang) return false;
    if (maxSatang !== null && doc.grandTotalSatang > maxSatang) return false;

    // Cancel / Delete reason presence
    if (filter.hasCancelReason && !(doc.cancellationReason && doc.cancellationReason.trim())) {
      return false;
    }
    if (filter.hasDeleteReason && !(doc.deletedReason && doc.deletedReason.trim())) {
      return false;
    }

    // Customer name exact/partial match
    if (custFilter && !normalizeText(doc.buyerSnapshot?.name).includes(custFilter)) {
      return false;
    }

    // Product description exact/partial match
    if (prodFilter) {
      const hasProd = (doc.items || []).some(
        (item) => normalizeText(item.description) === prodFilter || normalizeText(item.description).includes(prodFilter)
      );
      if (!hasProd) return false;
    }

    // Brand filter (matches structured brand or description keyword)
    if (brandFilter) {
      const hasBrand = (doc.items || []).some((item) => {
        const inferred = normalizeText(inferItemBrand(item));
        if (inferred === brandFilter || inferred.includes(brandFilter)) return true;
        return normalizeText(item.description).includes(brandFilter);
      });
      if (!hasBrand) return false;
    }

    // Device specs filters
    if (modelFilter || ramFilter || storageFilter || colorFilter || imeiFilter) {
      const matchSpec = (doc.items || []).some((item) => {
        const descNorm = normalizeText(item.description);
        const devices = item.devices || [];

        if (devices.length === 0) {
          // Fallback to description matching when no structured device rows exist
          if (modelFilter && !descNorm.includes(modelFilter)) return false;
          if (ramFilter && !descNorm.includes(ramFilter)) return false;
          if (storageFilter && !descNorm.includes(storageFilter)) return false;
          if (colorFilter && !descNorm.includes(colorFilter)) return false;
          if (imeiFilter) return false;
          return true;
        }

        return devices.some((dev) => {
          if (
            modelFilter &&
            !normalizeText(dev.model).includes(modelFilter) &&
            !descNorm.includes(modelFilter)
          ) {
            return false;
          }
          if (
            ramFilter &&
            !normalizeText(dev.ram).includes(ramFilter) &&
            !descNorm.includes(ramFilter)
          ) {
            return false;
          }
          if (
            storageFilter &&
            !normalizeText(dev.storageCapacity).includes(storageFilter) &&
            !descNorm.includes(storageFilter)
          ) {
            return false;
          }
          if (
            colorFilter &&
            !normalizeText(dev.color).includes(colorFilter) &&
            !descNorm.includes(colorFilter)
          ) {
            return false;
          }
          if (imeiFilter) {
            const hay = `${dev.imei1 || ''} ${dev.imei2 || ''} ${dev.serialNumber || ''}`.toLowerCase();
            if (!hay.includes(imeiFilter)) return false;
          }
          return true;
        });
      });
      if (!matchSpec) return false;
    }

    // Free-text global search
    if (q) {
      const hayParts: string[] = [
        doc.documentNumber,
        doc.contractNumber || '',
        doc.buyerSnapshot?.name || '',
        doc.buyerSnapshot?.phone || '',
        doc.buyerSnapshot?.taxId || '',
        doc.referenceDocumentNumber || '',
        doc.cancellationReason || '',
        doc.deletedReason || '',
        doc.notes || '',
      ];
      for (const item of doc.items || []) {
        hayParts.push(item.description || '');
        for (const dev of item.devices || []) {
          hayParts.push(
            dev.brand || '',
            dev.model || '',
            dev.imei1 || '',
            dev.imei2 || '',
            dev.serialNumber || '',
            dev.ram || '',
            dev.storageCapacity || '',
            dev.color || ''
          );
        }
      }
      if (!hayParts.join(' ').toLowerCase().includes(q)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Build human-readable Thai chips summarizing all active smart filters.
 */
export function buildActiveFilterChips(
  filter: SmartDocumentFilter,
  docTypeLabelFn?: (t: DocumentType) => string
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];

  if (filter.searchText?.trim()) {
    chips.push({ id: 'searchText', label: 'ค้นหา', valueLabel: filter.searchText.trim() });
  }
  if (filter.datePreset && filter.datePreset !== 'ALL') {
    const val =
      filter.datePreset === 'CUSTOM'
        ? `${filter.startDate || '...'} ถึง ${filter.endDate || '...'}`
        : DATE_PRESET_LABELS_TH[filter.datePreset];
    chips.push({ id: 'datePreset', label: 'ช่วงวันที่', valueLabel: val });
  }
  if (filter.documentTypes && filter.documentTypes.length > 0) {
    chips.push({
      id: 'documentTypes',
      label: 'ประเภท',
      valueLabel: filter.documentTypes
        .map((t) => (docTypeLabelFn ? docTypeLabelFn(t) : t))
        .join(', '),
    });
  }
  if (filter.statuses && filter.statuses.length > 0) {
    const statusMap: Record<DocumentStatus, string> = {
      ISSUED: 'ปกติ',
      CANCELLED: 'ยกเลิกแล้ว',
      REPLACED: 'ออกใบเต็มแทนแล้ว',
      DRAFT: 'ฉบับร่าง',
    };
    chips.push({
      id: 'statuses',
      label: 'สถานะ',
      valueLabel: filter.statuses.map((s) => statusMap[s] || s).join(', '),
    });
  }
  if (filter.deletedMode === 'DELETED_ONLY') {
    chips.push({ id: 'deletedMode', label: 'การแสดงผล', valueLabel: 'เฉพาะที่ซ่อน/ลบแล้ว' });
  } else if (filter.deletedMode === 'VISIBLE_ONLY') {
    chips.push({ id: 'deletedMode', label: 'การแสดงผล', valueLabel: 'เฉพาะที่แสดงปกติ' });
  }
  if (filter.brand?.trim()) {
    chips.push({ id: 'brand', label: 'แบรนด์', valueLabel: filter.brand.trim() });
  }
  if (filter.model?.trim()) {
    chips.push({ id: 'model', label: 'รุ่น', valueLabel: filter.model.trim() });
  }
  if (filter.ram?.trim()) {
    chips.push({ id: 'ram', label: 'RAM', valueLabel: filter.ram.trim() });
  }
  if (filter.storage?.trim()) {
    chips.push({ id: 'storage', label: 'ความจุ', valueLabel: filter.storage.trim() });
  }
  if (filter.color?.trim()) {
    chips.push({ id: 'color', label: 'สี', valueLabel: filter.color.trim() });
  }
  if (filter.imeiOrSerial?.trim()) {
    chips.push({ id: 'imeiOrSerial', label: 'IMEI/Serial', valueLabel: filter.imeiOrSerial.trim() });
  }
  if (filter.customerName?.trim()) {
    chips.push({ id: 'customerName', label: 'ลูกค้า', valueLabel: filter.customerName.trim() });
  }
  if (filter.productDescription?.trim()) {
    chips.push({ id: 'productDescription', label: 'สินค้า', valueLabel: filter.productDescription.trim() });
  }
  if (filter.paymentMethods && filter.paymentMethods.length > 0) {
    chips.push({
      id: 'paymentMethods',
      label: 'วิธีชำระเงิน',
      valueLabel: filter.paymentMethods.join(', '),
    });
  }
  if (filter.minAmountBaht !== undefined && filter.minAmountBaht !== null) {
    chips.push({
      id: 'minAmountBaht',
      label: 'ยอดขั้นต่ำ',
      valueLabel: `฿${filter.minAmountBaht.toLocaleString('th-TH')}`,
    });
  }
  if (filter.maxAmountBaht !== undefined && filter.maxAmountBaht !== null) {
    chips.push({
      id: 'maxAmountBaht',
      label: 'ยอดสูงสุด',
      valueLabel: `฿${filter.maxAmountBaht.toLocaleString('th-TH')}`,
    });
  }
  if (filter.hasCancelReason) {
    chips.push({ id: 'hasCancelReason', label: 'เงื่อนไข', valueLabel: 'มีเหตุผลยกเลิก' });
  }
  if (filter.hasDeleteReason) {
    chips.push({ id: 'hasDeleteReason', label: 'เงื่อนไข', valueLabel: 'มีเหตุผลการซ่อน' });
  }

  return chips;
}

/**
 * Compute consistent document lifecycle counts across any list.
 */
export function computeDocumentCounts(documents: FinancialDocument[]) {
  let issuedActiveCount = 0;
  let cancelledCount = 0;
  let replacedCount = 0;
  let hiddenDeletedCount = 0;
  let draftCount = 0;
  let nonDraftTotalCount = 0;

  for (const doc of documents) {
    if (doc.isDeleted) {
      hiddenDeletedCount++;
    }
    if (doc.status === 'DRAFT') {
      draftCount++;
      continue;
    }
    nonDraftTotalCount++;
    if (doc.status === 'ISSUED') issuedActiveCount++;
    else if (doc.status === 'CANCELLED') cancelledCount++;
    else if (doc.status === 'REPLACED') replacedCount++;
  }

  return {
    allCount: documents.length,
    nonDraftTotalCount,
    issuedActiveCount,
    cancelledCount,
    replacedCount,
    hiddenDeletedCount,
    draftCount,
  };
}

/**
 * Aggregate top-selling products respecting tax accuracy rules
 * (excludes DRAFT, CANCELLED, REPLACED; keeps soft-deleted ISSUED; subtracts CN).
 */
export function aggregateTopProducts(
  documents: FinancialDocument[],
  limit = 10
): TopProductMetric[] {
  const map = new Map<string, { name: string; brand: string; qty: number; docIds: Set<string>; totalSatang: number }>();

  for (const doc of documents) {
    if (doc.status !== 'ISSUED') continue;
    if (doc.documentType !== 'CN' && doc.documentType !== 'DN' && !doc.countsAsPrimarySale) {
      continue;
    }
    const sign = doc.documentType === 'CN' ? -1 : 1;
    for (const item of doc.items || []) {
      const key = (item.description || 'รายการสินค้า').trim();
      const cur = map.get(key) || {
        name: key,
        brand: inferItemBrand(item),
        qty: 0,
        docIds: new Set<string>(),
        totalSatang: 0,
      };
      cur.qty += item.quantity * sign;
      cur.docIds.add(doc.id);
      cur.totalSatang += item.lineGrandTotalSatang * sign;
      map.set(key, cur);
    }
  }

  return Array.from(map.values())
    .filter((p) => p.totalSatang > 0)
    .map((p) => ({
      name: p.name,
      brand: p.brand,
      qty: p.qty,
      docCount: p.docIds.size,
      totalSatang: p.totalSatang,
    }))
    .sort((a, b) => b.totalSatang - a.totalSatang)
    .slice(0, limit);
}

/**
 * Aggregate top-selling brands respecting tax accuracy rules
 * (excludes DRAFT, CANCELLED, REPLACED; keeps soft-deleted ISSUED; subtracts CN).
 */
export function aggregateTopBrands(
  documents: FinancialDocument[],
  limit = 10
): TopBrandMetric[] {
  const map = new Map<string, { brand: string; qty: number; docIds: Set<string>; totalSatang: number }>();

  for (const doc of documents) {
    if (doc.status !== 'ISSUED') continue;
    if (doc.documentType !== 'CN' && doc.documentType !== 'DN' && !doc.countsAsPrimarySale) {
      continue;
    }
    const sign = doc.documentType === 'CN' ? -1 : 1;
    for (const item of doc.items || []) {
      const brand = inferItemBrand(item);
      const cur = map.get(brand) || {
        brand,
        qty: 0,
        docIds: new Set<string>(),
        totalSatang: 0,
      };
      cur.qty += item.quantity * sign;
      cur.docIds.add(doc.id);
      cur.totalSatang += item.lineGrandTotalSatang * sign;
      map.set(brand, cur);
    }
  }

  return Array.from(map.values())
    .filter((b) => b.totalSatang > 0)
    .map((b) => ({
      brand: b.brand,
      qty: b.qty,
      docCount: b.docIds.size,
      totalSatang: b.totalSatang,
    }))
    .sort((a, b) => b.totalSatang - a.totalSatang)
    .slice(0, limit);
}

/**
 * Aggregate top customers respecting tax accuracy rules.
 */
export function aggregateTopCustomers(
  documents: FinancialDocument[],
  limit = 10
): TopCustomerMetric[] {
  const map = new Map<string, { key: string; name: string; phone?: string; docIds: Set<string>; totalSatang: number }>();

  for (const doc of documents) {
    if (doc.status !== 'ISSUED') continue;
    if (doc.documentType !== 'CN' && doc.documentType !== 'DN' && !doc.countsAsPrimarySale) {
      continue;
    }
    const sign = doc.documentType === 'CN' ? -1 : 1;
    const name = (doc.buyerSnapshot?.name || 'ลูกค้าทั่วไป').trim();
    const key = doc.buyerSnapshot?.customerId || name.toLowerCase();
    const cur = map.get(key) || {
      key,
      name,
      phone: doc.buyerSnapshot?.phone,
      docIds: new Set<string>(),
      totalSatang: 0,
    };
    cur.docIds.add(doc.id);
    cur.totalSatang += doc.grandTotalSatang * sign;
    map.set(key, cur);
  }

  return Array.from(map.values())
    .filter((c) => c.totalSatang > 0)
    .map((c) => ({
      key: c.key,
      name: c.name,
      phone: c.phone,
      docCount: c.docIds.size,
      totalSatang: c.totalSatang,
    }))
    .sort((a, b) => b.totalSatang - a.totalSatang)
    .slice(0, limit);
}

export function sortDocuments(
  documents: FinancialDocument[],
  field: DocumentSortField,
  direction: SortDirection
): FinancialDocument[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...documents].sort((a, b) => {
    switch (field) {
      case 'issueDate': {
        if (a.issueDate !== b.issueDate) {
          return a.issueDate.localeCompare(b.issueDate) * factor;
        }
        return a.createdAt.localeCompare(b.createdAt) * factor;
      }
      case 'documentNumber':
        return a.documentNumber.localeCompare(b.documentNumber, 'th') * factor;
      case 'buyerName':
        return (a.buyerSnapshot?.name || '').localeCompare(b.buyerSnapshot?.name || '', 'th') * factor;
      case 'grandTotalSatang':
        return (a.grandTotalSatang - b.grandTotalSatang) * factor;
      case 'vatAmountSatang':
        return (a.vatAmountSatang - b.vatAmountSatang) * factor;
      case 'status':
        return a.status.localeCompare(b.status) * factor;
      default:
        return 0;
    }
  });
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: number
): PaginatedResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentPage - 1) * safePageSize;
  const endIndex = Math.min(startIndex + safePageSize, totalItems);

  return {
    items: items.slice(startIndex, endIndex),
    totalItems,
    totalPages,
    currentPage,
    pageSize: safePageSize,
    startIndex,
    endIndex,
  };
}

/**
 * Re-export consistent sales/VAT summary helper so UI screens share one source of truth.
 */
export function summarizeDocumentSet(documents: FinancialDocument[]) {
  const sales = aggregateSalesAndVatMetrics(documents);
  const counts = computeDocumentCounts(documents);
  return {
    ...sales,
    ...counts,
  };
}

export interface CustomerActivitySummary {
  customer: Customer;
  docCount: number;
  totalSpentSatang: number;
  lastIssueDate?: string;
}

export function summarizeCustomersActivity(
  customers: Customer[],
  documents: FinancialDocument[]
): CustomerActivitySummary[] {
  const byId = new Map<string, { count: number; totalSatang: number; lastDate?: string }>();
  const byName = new Map<string, { count: number; totalSatang: number; lastDate?: string }>();

  for (const doc of documents) {
    if (doc.status !== 'ISSUED') continue;
    if (doc.documentType !== 'CN' && doc.documentType !== 'DN' && !doc.countsAsPrimarySale) {
      continue;
    }
    const sign = doc.documentType === 'CN' ? -1 : 1;
    const delta = doc.grandTotalSatang * sign;

    if (doc.buyerSnapshot?.customerId) {
      const cur = byId.get(doc.buyerSnapshot.customerId) || { count: 0, totalSatang: 0 };
      cur.count += 1;
      cur.totalSatang += delta;
      if (!cur.lastDate || doc.issueDate > cur.lastDate) cur.lastDate = doc.issueDate;
      byId.set(doc.buyerSnapshot.customerId, cur);
    }

    const nameKey = normalizeText(doc.buyerSnapshot?.name);
    if (nameKey) {
      const cur = byName.get(nameKey) || { count: 0, totalSatang: 0 };
      cur.count += 1;
      cur.totalSatang += delta;
      if (!cur.lastDate || doc.issueDate > cur.lastDate) cur.lastDate = doc.issueDate;
      byName.set(nameKey, cur);
    }
  }

  return customers.map((customer) => {
    const stat = byId.get(customer.id) || byName.get(normalizeText(customer.name));
    return {
      customer,
      docCount: stat?.count || 0,
      totalSpentSatang: stat?.totalSatang || 0,
      lastIssueDate: stat?.lastDate,
    };
  });
}
