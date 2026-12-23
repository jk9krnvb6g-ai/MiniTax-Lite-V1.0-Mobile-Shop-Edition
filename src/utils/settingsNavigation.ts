import type { MasterSuggestionCategory } from '../types/minitax';

/**
 * Single source of truth for the 8 Settings cards and their rendered sections.
 * Each card maps 1-to-1 to a unique SettingsSectionId so Active Color and
 * rendered content can never drift out of sync.
 */
export type SettingsSectionId =
  | 'SHOP_INFO'
  | 'CUSTOMERS'
  | 'PRODUCTS_BRANDS'
  | 'PRINTING'
  | 'DATABASE'
  | 'BACKUP_RESTORE'
  | 'APP_UPDATE'
  | 'ABOUT';

export const SETTINGS_SECTION_IDS: readonly SettingsSectionId[] = [
  'SHOP_INFO',
  'CUSTOMERS',
  'PRODUCTS_BRANDS',
  'PRINTING',
  'DATABASE',
  'BACKUP_RESTORE',
  'APP_UPDATE',
  'ABOUT',
] as const;

const SETTINGS_SECTION_SET = new Set<string>(SETTINGS_SECTION_IDS);

export function resolveSettingsSection(value: unknown): SettingsSectionId {
  if (typeof value === 'string' && SETTINGS_SECTION_SET.has(value)) {
    return value as SettingsSectionId;
  }
  return 'SHOP_INFO';
}

/**
 * Exact 7 separated categories under "จัดการสินค้าและแบรนด์".
 * - Brand and Model are separate tabs (preserving parentBrand relationship).
 * - RAM and Storage are separate tabs.
 * - No Customer tab appears inside Product Management.
 */
export type ProductMasterTabId = Extract<
  MasterSuggestionCategory,
  'PRODUCT_NAME' | 'BRAND' | 'MODEL' | 'RAM' | 'STORAGE' | 'COLOR' | 'WARRANTY'
>;

export interface ProductMasterTabMeta {
  id: ProductMasterTabId;
  label: string;
  heading: string;
  placeholder: string;
}

export const PRODUCT_MASTER_TABS: readonly ProductMasterTabMeta[] = [
  {
    id: 'PRODUCT_NAME',
    label: 'ชื่อสินค้า/บริการ',
    heading: 'ชื่อสินค้า / บริการ',
    placeholder: 'เช่น iPhone 16 Pro Max, ฟิล์มกระจก, ค่าบริการเปลี่ยนแบต...',
  },
  {
    id: 'BRAND',
    label: 'ยี่ห้อ',
    heading: 'ยี่ห้อ (Brand)',
    placeholder: 'เช่น Apple, Samsung, Xiaomi, OPPO...',
  },
  {
    id: 'MODEL',
    label: 'รุ่น',
    heading: 'รุ่น (Model)',
    placeholder: 'เช่น iPhone 16 Pro Max, Galaxy S25 Ultra...',
  },
  {
    id: 'RAM',
    label: 'RAM',
    heading: 'RAM',
    placeholder: 'เช่น 8GB, 12GB, 16GB...',
  },
  {
    id: 'STORAGE',
    label: 'ความจุ',
    heading: 'ความจุ (Storage)',
    placeholder: 'เช่น 128GB, 256GB, 512GB, 1TB...',
  },
  {
    id: 'COLOR',
    label: 'สี',
    heading: 'สี (Color)',
    placeholder: 'เช่น Black Titanium, Desert Titanium, ขาว...',
  },
  {
    id: 'WARRANTY',
    label: 'การรับประกัน',
    heading: 'การรับประกัน (Warranty)',
    placeholder: 'เช่น ประกันศูนย์ 1 ปี, ประกันร้าน 3 เดือน...',
  },
] as const;

const PRODUCT_MASTER_TAB_SET = new Set<string>(PRODUCT_MASTER_TABS.map((t) => t.id));

export function resolveProductMasterTab(value: unknown): ProductMasterTabId {
  if (typeof value === 'string' && PRODUCT_MASTER_TAB_SET.has(value)) {
    return value as ProductMasterTabId;
  }
  return 'PRODUCT_NAME';
}

export function getProductMasterTabMeta(id: ProductMasterTabId): ProductMasterTabMeta {
  return PRODUCT_MASTER_TABS.find((t) => t.id === id) || PRODUCT_MASTER_TABS[0];
}
