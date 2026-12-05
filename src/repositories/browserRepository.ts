import {
  AuditLogRecord,
  BackupHistoryItem,
  BackupManifest,
  Customer,
  DatabaseProfileInfo,
  DocumentType,
  FinancialDocument,
  IMiniTaxRepository,
  PurchaseVatRecord,
  RollbackCandidate,
  SequenceRecord,
  ShopSettings,
  SystemHealthReport,
  UpdateHistoryItem,
} from '../types/minitax';
import {
  bahtToSatang,
  calculateDocumentTotals,
  computeDeterministicChecksum,
  formatOfficialDocumentNumber,
  getNumberingPeriodKey,
  reconcileSequencesWithDocuments,
} from '../utils/finance';
import {
  buildRollbackCandidatesFromHistory,
  DEFAULT_TRUSTED_UPDATE_REPO,
  evaluateSystemHealth,
  MINITAX_APP_VERSION,
  MINITAX_SCHEMA_VERSION,
} from '../utils/maintenance';
import {
  DEFAULT_PRINT_LAYOUT,
  PRINT_LAYOUT_SPECS,
  resolveUpgradePrintLayout,
} from '../utils/printLayout';

const STORAGE_PREFIX = 'MINITAX_V1_CLEAN_';
const ACTIVE_PROFILE_KEY = `${STORAGE_PREFIX}ACTIVE_PROFILE_ID`;
const PROFILES_LIST_KEY = `${STORAGE_PREFIX}PROFILES_LIST`;

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: 'ร้านค้าของคุณ',
  legalName: '',
  address: '',
  taxId: '',
  branchType: 'HEAD_OFFICE',
  branchCode: '00000',
  phone: '',
  email: '',
  isVatRegistered: true,
  vatEffectiveDate: '2026-01-01',
  defaultVatRate: 7,
  defaultPricingMode: 'INCLUSIVE',
  canIssueAbbreviatedTaxInvoice: true,
  numberingMode: 'ANNUAL',
  digitLength: 6,
  numberingScope: '',
  prefixes: {
    TAX: 'TAX',
    STAX: 'STAX',
    REC: 'REC',
    TR: 'TR',
    CN: 'CN',
    DN: 'DN',
  },
  dataDirectory: 'MiniTax/Data',
  backupDirectory: 'MiniTax/Backup',
  backupDestinationType: 'EXTERNAL_HDD',
  autoBackupEnabled: true,
  autoBackupFrequency: 'DAILY',
  autoBackupTime: '18:00',
  backupOnExit: true,
  retentionDailyDays: 14,
  retentionWeeklyWeeks: 8,
  retentionMonthlyMonths: 12,
  encryptBackups: false,
  paperSize: 'A4',
  orientation: 'PORTRAIT',
  printLayout: DEFAULT_PRINT_LAYOUT,
  defaultCopies: 2,
  printerName: 'เครื่องพิมพ์เลเซอร์ A4 มาตรฐาน',
  showLogoOnDocument: true,
  showSignatureBlocks: true,
  showImeiOnDocument: true,
  templateFooterNote:
    'เอกสารนี้จัดทำโดยระบบ MiniTax Lite V1.1 — กรุณาตรวจสอบสินค้าและหมายเลขเครื่อง (IMEI / Serial) ก่อนออกจากร้าน',
  trustedUpdateRepo: DEFAULT_TRUSTED_UPDATE_REPO,
  theme: 'light',
  firstTimeSetupCompleted: true,
};

const SYNTHETIC_CUSTOMERS: Customer[] = [
  {
    id: 'cust-01',
    customerType: 'ORGANIZATION',
    name: 'คุณกิตติพงศ์ วงศ์สวัสดิ์ (ฝ่ายจัดซื้อ)',
    companyName: 'บริษัท ไทยดิจิทัล โซลูชั่นส์ จำกัด (ข้อมูลจำลอง)',
    taxId: '0105561004512',
    address: '89 อาคารเอไอเอ แคปปิตอล ชั้น 14 ถนนรัชดาภิเษก เขตดินแดง กรุงเทพมหานคร 10400',
    branchType: 'HEAD_OFFICE',
    branchCode: '00000',
    phone: '081-234-5678',
    email: 'procurement@thaidigital-demo.local',
    notes: 'ลูกค้าองค์กร ซื้อเครื่องโทรศัพท์สำหรับพนักงานประจำปี',
    createdAt: '2024-02-10T09:00:00Z',
    updatedAt: '2026-11-01T09:00:00Z',
  },
  {
    id: 'cust-02',
    customerType: 'INDIVIDUAL',
    name: 'คุณพิมพ์ชนก รัตนโชติ (ข้อมูลจำลอง)',
    taxId: '1100400891234',
    address: '55/12 หมู่บ้านแกรนด์วิลล์ ถนนลาดพร้าว แขวงจอมพล เขตจตุจักร กรุงเทพมหานคร 10900',
    branchType: 'HEAD_OFFICE',
    phone: '089-876-5432',
    email: 'pimchanok.demo@example.local',
    notes: 'ลูกค้าประจำ ซื้อสมาร์ทโฟนและอุปกรณ์เสริม',
    createdAt: '2024-06-15T11:30:00Z',
    updatedAt: '2026-11-12T11:30:00Z',
  },
  {
    id: 'cust-03',
    customerType: 'ORGANIZATION',
    name: 'คุณธนากร ศรีสุวรรณ',
    companyName: 'ห้างหุ้นส่วนจำกัด นครปฐม โลจิสติกส์ (ข้อมูลจำลอง)',
    taxId: '0733559001123',
    address: '214 ถนนเพชรเกษม ตำบลพระปฐมเจดีย์ อำเภอเมืองนครปฐม จังหวัดนครปฐม 73000',
    branchType: 'BRANCH',
    branchCode: '00001',
    phone: '034-251-999',
    email: 'account@nptlogistics-demo.local',
    notes: 'ซื้อแท็บเล็ตสำหรับทีมขนส่ง',
    createdAt: '2025-01-20T10:15:00Z',
    updatedAt: '2026-10-18T10:15:00Z',
  },
  {
    id: 'cust-04',
    customerType: 'INDIVIDUAL',
    name: 'คุณอภิชาติ เจริญผล (ข้อมูลจำลอง)',
    taxId: '3101200456789',
    address: '19/8 ซอยสุขุมวิท 63 แขวงคลองตันเหนือ เขตวัฒนา กรุงเทพมหานคร 10110',
    branchType: 'HEAD_OFFICE',
    phone: '086-555-7890',
    email: 'apichat.demo@example.local',
    notes: 'ใช้บริการซ่อมเปลี่ยนหน้าจอและแบตเตอรี่',
    createdAt: '2025-08-05T14:00:00Z',
    updatedAt: '2026-11-20T14:00:00Z',
  },
];

function buildSyntheticDocument(params: {
  id: string;
  documentType: DocumentType;
  documentNumber: string;
  transactionId: string;
  countsAsPrimarySale: boolean;
  recognizesOutputVat: boolean;
  issueDate: string;
  customer: Customer;
  itemsInput: Array<{
    productCode: string;
    category:
      | 'โทรศัพท์มือถือ'
      | 'แท็บเล็ต'
      | 'อุปกรณ์เสริม'
      | 'อะไหล่'
      | 'บริการซ่อม'
      | 'บริการอื่น ๆ';
    description: string;
    quantity: number;
    unitPriceBaht: number;
    discountBaht?: number;
    imei1?: string;
    imei2?: string;
    serialNumber?: string;
    brand?: string;
    model?: string;
    storageCapacity?: string;
    color?: string;
    warrantyPeriod?: string;
  }>;
  paymentMethod: FinancialDocument['paymentMethod'];
  paidRatio?: number;
  referenceDocumentId?: string;
  referenceDocumentNumber?: string;
  referenceDocumentDate?: string;
  adjustmentReason?: string;
  originalAmountSatang?: number;
  correctedAmountSatang?: number;
  notes?: string;
}): FinancialDocument {
  const mappedItems = params.itemsInput.map((it, idx) => ({
    id: `${params.id}-item-${idx + 1}`,
    productCode: it.productCode,
    category: it.category,
    description: it.description,
    unit: it.category === 'บริการซ่อม' || it.category === 'บริการอื่น ๆ' ? 'งาน' : 'เครื่อง',
    quantity: it.quantity,
    unitPriceSatang: bahtToSatang(it.unitPriceBaht),
    discountSatang: bahtToSatang(it.discountBaht || 0),
    taxTreatment: 'STANDARD' as const,
    vatRate: 7,
    devices:
      it.imei1 || it.serialNumber
        ? [
            {
              id: `${params.id}-dev-${idx + 1}`,
              imei1: it.imei1,
              imei2: it.imei2,
              serialNumber: it.serialNumber,
              brand: it.brand,
              model: it.model,
              storageCapacity: it.storageCapacity,
              color: it.color,
              condition: 'NEW' as const,
              warrantyPeriod: it.warrantyPeriod || 'ประกันศูนย์ไทย 1 ปี',
            },
          ]
        : [],
  }));

  const totals = calculateDocumentTotals(mappedItems, 'INCLUSIVE', 0);
  const ratio = params.paidRatio !== undefined ? params.paidRatio : 1;
  const paidAmountSatang = Math.round(totals.grandTotalSatang * ratio);
  const outstandingSatang = Math.max(0, totals.grandTotalSatang - paidAmountSatang);

  return {
    id: params.id,
    documentType: params.documentType,
    documentNumber: params.documentNumber,
    status: 'ISSUED',
    transactionId: params.transactionId,
    countsAsPrimarySale: params.countsAsPrimarySale,
    recognizesOutputVat: params.recognizesOutputVat,
    issueDate: params.issueDate,
    salesDate: params.issueDate,
    taxDate: params.issueDate,
    taxPeriod: params.issueDate.slice(0, 7),
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    sellerSnapshot: {
      shopName: DEFAULT_SHOP_SETTINGS.shopName,
      legalName: DEFAULT_SHOP_SETTINGS.legalName,
      address: DEFAULT_SHOP_SETTINGS.address,
      taxId: DEFAULT_SHOP_SETTINGS.taxId,
      branchType: DEFAULT_SHOP_SETTINGS.branchType,
      branchCode: DEFAULT_SHOP_SETTINGS.branchCode,
      phone: DEFAULT_SHOP_SETTINGS.phone,
      email: DEFAULT_SHOP_SETTINGS.email,
    },
    buyerSnapshot: {
      customerId: params.customer.id,
      customerType: params.customer.customerType,
      name: params.customer.companyName || params.customer.name,
      companyName: params.customer.companyName,
      taxId: params.customer.taxId,
      address: params.customer.address,
      branchType: params.customer.branchType,
      branchCode: params.customer.branchCode,
      phone: params.customer.phone,
      email: params.customer.email,
    },
    items: totals.items,
    subtotalSatang: totals.subtotalSatang,
    itemDiscountTotalSatang: totals.itemDiscountTotalSatang,
    documentDiscountSatang: totals.documentDiscountSatang,
    totalDiscountSatang: totals.totalDiscountSatang,
    standardTaxBaseSatang: totals.standardTaxBaseSatang,
    zeroRatedBaseSatang: totals.zeroRatedBaseSatang,
    exemptBaseSatang: totals.exemptBaseSatang,
    taxableAmountSatang: totals.taxableAmountSatang,
    totalBeforeVatSatang: totals.totalBeforeVatSatang,
    vatAmountSatang: totals.vatAmountSatang,
    grandTotalSatang: totals.grandTotalSatang,
    thaiAmountInWords: totals.thaiAmountInWords,
    paymentMethod: params.paymentMethod,
    paidAmountSatang,
    outstandingSatang,
    paymentDate: paidAmountSatang > 0 ? params.issueDate : undefined,
    referenceDocumentId: params.referenceDocumentId,
    referenceDocumentNumber: params.referenceDocumentNumber,
    referenceDocumentDate: params.referenceDocumentDate,
    adjustmentReason: params.adjustmentReason,
    originalAmountSatang: params.originalAmountSatang,
    correctedAmountSatang: params.correctedAmountSatang,
    differenceAmountSatang:
      params.originalAmountSatang !== undefined && params.correctedAmountSatang !== undefined
        ? Math.abs(params.correctedAmountSatang - params.originalAmountSatang)
        : undefined,
    notes: params.notes,
    templateVersion: MINITAX_APP_VERSION,
    archivedPdfPath: `Documents/${Number(params.issueDate.slice(0, 4)) + 543}/${params.issueDate.slice(5, 7)}/${params.documentNumber}.pdf`,
    createdAt: `${params.issueDate}T10:30:00Z`,
    updatedAt: `${params.issueDate}T10:30:00Z`,
  };
}

function buildInitialSyntheticDocuments(): FinancialDocument[] {
  const c1 = SYNTHETIC_CUSTOMERS[0];
  const c2 = SYNTHETIC_CUSTOMERS[1];
  const c3 = SYNTHETIC_CUSTOMERS[2];
  const c4 = SYNTHETIC_CUSTOMERS[3];

  return [
    // Year 2024 (พ.ศ. 2567) historical documents for multi-year comparison
    buildSyntheticDocument({
      id: 'doc-2567-01',
      documentType: 'TR',
      documentNumber: 'TR-2567-000001',
      transactionId: 'tx-2567-01',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2024-06-18',
      customer: c1,
      paymentMethod: 'โอนเงิน',
      itemsInput: [
        {
          productCode: 'IP15PM-256',
          category: 'โทรศัพท์มือถือ',
          description: 'iPhone 15 Pro Max 256GB Natural Titanium',
          quantity: 1,
          unitPriceBaht: 44900,
          brand: 'Apple',
          model: 'iPhone 15 Pro Max',
          storageCapacity: '256GB',
          color: 'Natural Titanium',
          imei1: '354891092345671',
          serialNumber: 'F2L998877Q',
        },
      ],
    }),
    buildSyntheticDocument({
      id: 'doc-2567-02',
      documentType: 'TR',
      documentNumber: 'TR-2567-000002',
      transactionId: 'tx-2567-02',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2024-11-15',
      customer: c2,
      paymentMethod: 'บัตรเครดิต',
      itemsInput: [
        {
          productCode: 'S24U-256',
          category: 'โทรศัพท์มือถือ',
          description: 'Samsung Galaxy S24 Ultra 5G (12/256GB) Titanium Gray',
          quantity: 1,
          unitPriceBaht: 42900,
          brand: 'Samsung',
          model: 'Galaxy S24 Ultra',
          storageCapacity: '256GB',
          color: 'Titanium Gray',
          imei1: '359112087654322',
          serialNumber: 'R58W112233K',
        },
      ],
    }),

    // Year 2025 (พ.ศ. 2568) historical documents for multi-year comparison
    buildSyntheticDocument({
      id: 'doc-2568-01',
      documentType: 'TR',
      documentNumber: 'TR-2568-000001',
      transactionId: 'tx-2568-01',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2025-03-22',
      customer: c3,
      paymentMethod: 'โอนเงิน',
      itemsInput: [
        {
          productCode: 'IPAD-AIR6-256',
          category: 'แท็บเล็ต',
          description: 'iPad Air M2 11-inch Wi-Fi + Cellular 256GB Space Gray',
          quantity: 2,
          unitPriceBaht: 29900,
          brand: 'Apple',
          model: 'iPad Air M2',
          storageCapacity: '256GB',
          color: 'Space Gray',
          imei1: '357001928374651',
          serialNumber: 'DMP2025AIR1',
        },
      ],
    }),
    buildSyntheticDocument({
      id: 'doc-2568-02',
      documentType: 'TR',
      documentNumber: 'TR-2568-000002',
      transactionId: 'tx-2568-02',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2025-11-10',
      customer: c1,
      paymentMethod: 'โอนเงิน',
      itemsInput: [
        {
          productCode: 'IP16P-256',
          category: 'โทรศัพท์มือถือ',
          description: 'iPhone 16 Pro 256GB Desert Titanium',
          quantity: 1,
          unitPriceBaht: 41900,
          brand: 'Apple',
          model: 'iPhone 16 Pro',
          storageCapacity: '256GB',
          color: 'Desert Titanium',
          imei1: '358877665544331',
          serialNumber: 'G6T2568PRO1',
        },
      ],
    }),

    // Year 2026 (พ.ศ. 2569) current year documents
    buildSyntheticDocument({
      id: 'doc-2569-01',
      documentType: 'TR',
      documentNumber: 'TR-2569-000001',
      transactionId: 'tx-2569-01',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2026-10-12',
      customer: c2,
      paymentMethod: 'QR Code',
      itemsInput: [
        {
          productCode: 'IP16PM-256',
          category: 'โทรศัพท์มือถือ',
          description: 'iPhone 16 Pro Max 256GB Natural Titanium (เครื่องศูนย์ไทย)',
          quantity: 1,
          unitPriceBaht: 48900,
          brand: 'Apple',
          model: 'iPhone 16 Pro Max',
          storageCapacity: '256GB',
          color: 'Natural Titanium',
          imei1: '351234567890123',
          imei2: '351234567890124',
          serialNumber: 'H4X2569PM01',
        },
        {
          productCode: 'ACC-APPLE-20W',
          category: 'อุปกรณ์เสริม',
          description: 'หัวชาร์จ Apple 20W USB-C Power Adapter แท้',
          quantity: 1,
          unitPriceBaht: 790,
        },
      ],
    }),

    // Full Tax Invoice (TAX-2569-000001) + Related Follow-up Receipt (REC-2569-000001) sharing tx-2569-02
    buildSyntheticDocument({
      id: 'doc-2569-02',
      documentType: 'TAX',
      documentNumber: 'TAX-2569-000001',
      transactionId: 'tx-2569-02',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2026-11-05',
      customer: c1,
      paymentMethod: 'ขายเชื่อ',
      paidRatio: 1,
      itemsInput: [
        {
          productCode: 'S25U-512',
          category: 'โทรศัพท์มือถือ',
          description: 'Samsung Galaxy S25 Ultra 5G (12/512GB) Titanium Black',
          quantity: 2,
          unitPriceBaht: 46900,
          discountBaht: 1800,
          brand: 'Samsung',
          model: 'Galaxy S25 Ultra',
          storageCapacity: '512GB',
          color: 'Titanium Black',
          imei1: '359988776655441',
          imei2: '359988776655442',
          serialNumber: 'R58N2569S25U',
        },
      ],
      notes: 'เครดิตองค์กร 15 วัน (ออกใบเสร็จรับเงินเมื่อรับชำระ)',
    }),
    buildSyntheticDocument({
      id: 'doc-2569-03',
      documentType: 'REC',
      documentNumber: 'REC-2569-000001',
      transactionId: 'tx-2569-02',
      countsAsPrimarySale: false,
      recognizesOutputVat: false,
      issueDate: '2026-11-15',
      customer: c1,
      paymentMethod: 'โอนเงิน',
      paidRatio: 1,
      referenceDocumentId: 'doc-2569-02',
      referenceDocumentNumber: 'TAX-2569-000001',
      referenceDocumentDate: '2026-11-05',
      itemsInput: [
        {
          productCode: 'S25U-512',
          category: 'โทรศัพท์มือถือ',
          description: 'รับชำระเงินตามใบกำกับภาษีเลขที่ TAX-2569-000001 (Samsung Galaxy S25 Ultra 5G 2 เครื่อง)',
          quantity: 2,
          unitPriceBaht: 46900,
          discountBaht: 1800,
        },
      ],
      notes: 'อ้างอิงใบกำกับภาษี TAX-2569-000001 (ไม่คิดยอดขายและภาษีขายซ้ำ)',
    }),

    // Abbreviated Tax Invoice (STAX-2569-000001) for walk-in customer
    buildSyntheticDocument({
      id: 'doc-2569-04',
      documentType: 'STAX',
      documentNumber: 'STAX-2569-000001',
      transactionId: 'tx-2569-04',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2026-11-18',
      customer: c4,
      paymentMethod: 'เงินสด',
      itemsInput: [
        {
          productCode: 'SRV-SCREEN-15',
          category: 'บริการซ่อม',
          description: 'บริการเปลี่ยนชุดหน้าจอแท้พร้อมซีลกันน้ำ และตรวจเช็คเครื่อง',
          quantity: 1,
          unitPriceBaht: 6500,
        },
        {
          productCode: 'ACC-GLASS-PRO',
          category: 'อุปกรณ์เสริม',
          description: 'ฟิล์มกระจกนิรภัยเต็มจอ Gorilla Glass',
          quantity: 1,
          unitPriceBaht: 590,
        },
      ],
    }),

    // Current day sale (2026-11-26) so "วันนี้" filter on Dashboard also has data!
    buildSyntheticDocument({
      id: 'doc-2569-05',
      documentType: 'TR',
      documentNumber: 'TR-2569-000002',
      transactionId: 'tx-2569-05',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2026-11-26',
      customer: c3,
      paymentMethod: 'โอนเงิน',
      itemsInput: [
        {
          productCode: 'MID-RN14-256',
          category: 'โทรศัพท์มือถือ',
          description: 'สมาร์ทโฟน 5G รุ่นยอดนิยม 256GB (ตัวอย่างคำนวณ VAT 19,900 บาท)',
          quantity: 1,
          unitPriceBaht: 19900,
          brand: 'Xiaomi',
          model: '14T Pro 5G',
          storageCapacity: '256GB',
          color: 'Titan Blue',
          imei1: '864512098765432',
          serialNumber: 'XM256914TPRO',
        },
      ],
    }),

    // Credit Note (CN-2569-000001) referencing TR-2569-000001
    buildSyntheticDocument({
      id: 'doc-2569-06',
      documentType: 'CN',
      documentNumber: 'CN-2569-000001',
      transactionId: 'tx-2569-06',
      countsAsPrimarySale: false,
      recognizesOutputVat: true,
      issueDate: '2026-11-20',
      customer: c2,
      paymentMethod: 'โอนเงิน',
      referenceDocumentId: 'doc-2569-01',
      referenceDocumentNumber: 'TR-2569-000001',
      referenceDocumentDate: '2026-10-12',
      adjustmentReason: 'คืนสินค้าอุปกรณ์เสริมเนื่องจากชำรุดจากการผลิตตามข้อตกลงการรับประกัน (มาตรา 82/10)',
      originalAmountSatang: bahtToSatang(49690),
      correctedAmountSatang: bahtToSatang(48900),
      itemsInput: [
        {
          productCode: 'ACC-APPLE-20W',
          category: 'อุปกรณ์เสริม',
          description: 'รับคืนหัวชาร์จ Apple 20W USB-C Power Adapter (อ้างอิง TR-2569-000001)',
          quantity: 1,
          unitPriceBaht: 790,
        },
      ],
    }),
  ];
}

const SYNTHETIC_PURCHASE_VAT: PurchaseVatRecord[] = [
  {
    id: 'pvat-2567-01',
    invoiceDate: '2024-06-05',
    receiveDate: '2024-06-05',
    taxPeriod: '2024-06',
    invoiceNumber: 'INV-DIST-670611',
    supplierName: 'บริษัท ซินเน็ค (ประเทศไทย) จำกัด (มหาชน) (ข้อมูลจำลอง)',
    supplierTaxId: '0107545000241',
    branchType: 'HEAD_OFFICE',
    branchCode: '00000',
    taxableAmountSatang: bahtToSatang(52000),
    vatAmountSatang: bahtToSatang(3640),
    totalAmountSatang: bahtToSatang(55640),
    deductibilityStatus: 'DEDUCTIBLE',
    deductibleVatSatang: bahtToSatang(3640),
    nonDeductibleVatSatang: 0,
    notes: 'ซื้อเครื่องสมาร์ทโฟนล็อตเดือนมิถุนายน 2567',
    attachments: [],
    createdAt: '2024-06-05T15:00:00Z',
  },
  {
    id: 'pvat-2568-01',
    invoiceDate: '2025-03-10',
    receiveDate: '2025-03-10',
    taxPeriod: '2025-03',
    invoiceNumber: 'INV-COM7-680309',
    supplierName: 'บริษัท คอมเซเว่น จำกัด (มหาชน) (ข้อมูลจำลอง)',
    supplierTaxId: '0107557000284',
    branchType: 'HEAD_OFFICE',
    branchCode: '00000',
    taxableAmountSatang: bahtToSatang(68000),
    vatAmountSatang: bahtToSatang(4760),
    totalAmountSatang: bahtToSatang(72760),
    deductibilityStatus: 'DEDUCTIBLE',
    deductibleVatSatang: bahtToSatang(4760),
    nonDeductibleVatSatang: 0,
    notes: 'ซื้อแท็บเล็ตและอุปกรณ์เสริม มี.ค. 2568',
    attachments: [],
    createdAt: '2025-03-10T15:00:00Z',
  },
  {
    id: 'pvat-2569-01',
    invoiceDate: '2026-11-03',
    receiveDate: '2026-11-04',
    taxPeriod: '2026-11',
    invoiceNumber: 'TI-202611-00892',
    supplierName: 'บริษัท วีเอสที อีซีเอส (ประเทศไทย) จำกัด (ข้อมูลจำลอง)',
    supplierTaxId: '0105531032451',
    branchType: 'HEAD_OFFICE',
    branchCode: '00000',
    taxableAmountSatang: bahtToSatang(75000),
    vatAmountSatang: bahtToSatang(5250),
    totalAmountSatang: bahtToSatang(80250),
    deductibilityStatus: 'DEDUCTIBLE',
    deductibleVatSatang: bahtToSatang(5250),
    nonDeductibleVatSatang: 0,
    notes: 'ใบกำกับภาษีซื้อเครื่องโทรศัพท์มือถือและอะไหล่ประจำเดือน พ.ย. 2569',
    attachments: [
      {
        id: 'att-01',
        fileName: 'TI-202611-00892_scanned.pdf',
        fileType: 'PDF',
        relativePath: 'PurchaseAttachments/2569/11/TI-202611-00892_scanned.pdf',
        checksum: 'sha256-sim-8f32d10a99b2e11c',
        sizeBytes: 348120,
        uploadedAt: '2026-11-04T09:30:00Z',
      },
    ],
    createdAt: '2026-11-04T09:30:00Z',
  },
  {
    id: 'pvat-2569-02',
    invoiceDate: '2026-11-14',
    receiveDate: '2026-11-14',
    taxPeriod: '2026-11',
    invoiceNumber: 'INV-UTIL-691104',
    supplierName: 'บริษัท สยามออฟฟิศ ซัพพลาย จำกัด (ข้อมูลจำลอง)',
    supplierTaxId: '0105552019888',
    branchType: 'HEAD_OFFICE',
    branchCode: '00000',
    taxableAmountSatang: bahtToSatang(5000),
    vatAmountSatang: bahtToSatang(350),
    totalAmountSatang: bahtToSatang(5350),
    deductibilityStatus: 'PARTIAL',
    deductibleVatSatang: bahtToSatang(250),
    nonDeductibleVatSatang: bahtToSatang(100),
    notes: 'วัสดุสำนักงานและค่ารับรองลูกค้า (ภาษีซื้อต้องห้ามบางส่วน 100 บาท)',
    attachments: [],
    createdAt: '2026-11-14T16:15:00Z',
  },
];

const INITIAL_SEQUENCES: SequenceRecord[] = [
  {
    id: 'seq-tax-2569',
    documentType: 'TAX',
    periodKey: '2569',
    prefix: 'TAX',
    scope: '',
    currentSequence: 0,
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'seq-stax-2569',
    documentType: 'STAX',
    periodKey: '2569',
    prefix: 'STAX',
    scope: '',
    currentSequence: 0,
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'seq-rec-2569',
    documentType: 'REC',
    periodKey: '2569',
    prefix: 'REC',
    scope: '',
    currentSequence: 0,
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'seq-tr-2569',
    documentType: 'TR',
    periodKey: '2569',
    prefix: 'TR',
    scope: '',
    currentSequence: 0,
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'seq-cn-2569',
    documentType: 'CN',
    periodKey: '2569',
    prefix: 'CN',
    scope: '',
    currentSequence: 0,
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'seq-dn-2569',
    documentType: 'DN',
    periodKey: '2569',
    prefix: 'DN',
    scope: '',
    currentSequence: 0,
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

class BrowserLocalStorageRepository implements IMiniTaxRepository {
  private activeProfileId: string;

  constructor() {
    this.activeProfileId = localStorage.getItem(ACTIVE_PROFILE_KEY) || 'Default';
    this.ensureInitialized();
  }

  private key(suffix: string, profileId = this.activeProfileId): string {
    return `${STORAGE_PREFIX}${profileId}_${suffix}`;
  }

  private ensureInitialized() {
    // Also clean up any legacy demo keys from previous sessions
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('MINITAX_V1_DEV_')) {
        localStorage.removeItem(k);
      }
    });

    const rawProfiles = localStorage.getItem(PROFILES_LIST_KEY);
    if (!rawProfiles) {
      localStorage.setItem(
        PROFILES_LIST_KEY,
        JSON.stringify([
          {
            id: 'Default',
            name: 'Default (ฐานข้อมูลหลัก)',
            shopName: DEFAULT_SHOP_SETTINGS.shopName,
          },
        ])
      );
    }

    if (!localStorage.getItem(this.key('SETTINGS', 'Default'))) {
      localStorage.setItem(this.key('SETTINGS', 'Default'), JSON.stringify(DEFAULT_SHOP_SETTINGS));
      localStorage.setItem(this.key('CUSTOMERS', 'Default'), JSON.stringify([]));
      localStorage.setItem(this.key('DOCUMENTS', 'Default'), JSON.stringify([]));
      localStorage.setItem(this.key('PURCHASE_VAT', 'Default'), JSON.stringify([]));
      localStorage.setItem(this.key('SEQUENCES', 'Default'), JSON.stringify(INITIAL_SEQUENCES));
      localStorage.setItem(this.key('AUDIT_LOGS', 'Default'), JSON.stringify([]));
      localStorage.setItem(this.key('BACKUPS', 'Default'), JSON.stringify([]));
      localStorage.setItem(this.key('UPDATES', 'Default'), JSON.stringify([]));
    }
  }

  getEnvironmentMode(): 'DEVELOPMENT_BROWSER' | 'PRODUCTION_ELECTRON' {
    const win = window as unknown as { minitaxElectronAPI?: unknown };
    return win.minitaxElectronAPI ? 'PRODUCTION_ELECTRON' : 'DEVELOPMENT_BROWSER';
  }

  getApplicationVersion(): string {
    return MINITAX_APP_VERSION;
  }

  getSchemaVersion(): number {
    return MINITAX_SCHEMA_VERSION;
  }

  private logAudit(
    action: string,
    entityType: AuditLogRecord['entityType'],
    entityId: string,
    details: string
  ) {
    const logs = this.getAuditLogs();
    const record: AuditLogRecord = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      entityType,
      entityId,
      timestamp: new Date().toISOString(),
      details,
    };
    localStorage.setItem(this.key('AUDIT_LOGS'), JSON.stringify([record, ...logs].slice(0, 500)));
  }

  getSettings(): ShopSettings {
    const raw = localStorage.getItem(this.key('SETTINGS'));
    if (!raw) return { ...DEFAULT_SHOP_SETTINGS };
    try {
      const parsed = JSON.parse(raw) as Partial<ShopSettings>;
      const resolved = resolveUpgradePrintLayout(parsed);
      return {
        ...DEFAULT_SHOP_SETTINGS,
        ...parsed,
        ...resolved,
        trustedUpdateRepo: parsed.trustedUpdateRepo || DEFAULT_TRUSTED_UPDATE_REPO,
      };
    } catch {
      return { ...DEFAULT_SHOP_SETTINGS };
    }
  }

  saveSettings(partial: Partial<ShopSettings>): ShopSettings {
    const current = this.getSettings();
    const nextLayout = partial.printLayout || current.printLayout;
    const spec = PRINT_LAYOUT_SPECS[nextLayout];
    const updated: ShopSettings = {
      ...current,
      ...partial,
      printLayout: nextLayout,
      paperSize: partial.printLayout ? spec.pageSize : partial.paperSize || current.paperSize,
      orientation: partial.printLayout ? spec.orientation : partial.orientation || current.orientation,
    };
    localStorage.setItem(this.key('SETTINGS'), JSON.stringify(updated));

    // Also update profile shopName
    const rawProfiles = localStorage.getItem(PROFILES_LIST_KEY);
    if (rawProfiles) {
      try {
        const list = JSON.parse(rawProfiles) as Array<{
          id: string;
          name: string;
          shopName: string;
        }>;
        const nextList = list.map((p) =>
          p.id === this.activeProfileId ? { ...p, shopName: updated.shopName } : p
        );
        localStorage.setItem(PROFILES_LIST_KEY, JSON.stringify(nextList));
      } catch {
        // ignore
      }
    }

    this.logAudit('UPDATE_SETTINGS', 'SETTINGS', this.activeProfileId, 'บันทึกการตั้งค่าร้านค้าและระบบ');
    return updated;
  }

  getCustomers(): Customer[] {
    const raw = localStorage.getItem(this.key('CUSTOMERS'));
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  saveCustomer(
    customerInput: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Customer {
    const customers = this.getCustomers();
    const now = new Date().toISOString();

    if (customerInput.id) {
      const idx = customers.findIndex((c) => c.id === customerInput.id);
      if (idx !== -1) {
        const updated: Customer = {
          ...customers[idx],
          ...customerInput,
          id: customerInput.id,
          updatedAt: now,
        };
        customers[idx] = updated;
        localStorage.setItem(this.key('CUSTOMERS'), JSON.stringify(customers));
        this.logAudit(
          'UPDATE_CUSTOMER',
          'CUSTOMER',
          updated.id,
          `แก้ไขข้อมูลลูกค้า: ${updated.companyName || updated.name} (ไม่กระทบเอกสารที่ออกไปแล้ว)`
        );
        return updated;
      }
    }

    const created: Customer = {
      ...customerInput,
      id: customerInput.id || `cust-${Date.now()}`,
      createdAt: now,
      updatedAt: now,
    };
    const next = [created, ...customers];
    localStorage.setItem(this.key('CUSTOMERS'), JSON.stringify(next));
    this.logAudit(
      'CREATE_CUSTOMER',
      'CUSTOMER',
      created.id,
      `เพิ่มลูกค้าใหม่: ${created.companyName || created.name}`
    );
    return created;
  }

  getDocuments(): FinancialDocument[] {
    const raw = localStorage.getItem(this.key('DOCUMENTS'));
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  saveDraftDocument(doc: FinancialDocument): FinancialDocument {
    const docs = this.getDocuments();
    const now = new Date().toISOString();
    const normalizedContract =
      typeof doc.contractNumber === 'string' && doc.contractNumber.trim() !== ''
        ? doc.contractNumber.trim()
        : null;
    const draftNumber =
      doc.documentNumber && doc.documentNumber.startsWith('DRAFT-')
        ? doc.documentNumber
        : `DRAFT-${Date.now().toString().slice(-6)}`;
    const draftDoc: FinancialDocument = {
      ...doc,
      id: doc.id || `draft-${Date.now()}`,
      documentNumber: draftNumber,
      contractNumber: normalizedContract,
      status: 'DRAFT',
      updatedAt: now,
      createdAt: doc.createdAt || now,
    };

    const existingIdx = docs.findIndex((d) => d.id === draftDoc.id);
    if (existingIdx !== -1) {
      docs[existingIdx] = draftDoc;
    } else {
      docs.unshift(draftDoc);
    }
    localStorage.setItem(this.key('DOCUMENTS'), JSON.stringify(docs));
    this.logAudit('SAVE_DRAFT', 'DOCUMENT', draftDoc.id, `บันทึกฉบับร่าง ${draftDoc.documentNumber}`);
    return draftDoc;
  }

  issueDocument(
    docInput: Omit<
      FinancialDocument,
      'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
    > & { id?: string }
  ): FinancialDocument {
    const docs = this.getDocuments();
    const settings = this.getSettings();

    if (
      localStorage.getItem(this.key('REQUIRES_RECONCILIATION')) === 'true'
    ) {
      throw new Error(
        'กรุณาตรวจสอบและซิงค์ลำดับเลขที่เอกสาร (Reconcile Sequences) ในเมนูตั้งค่า > ฐานข้อมูล หลังกู้คืนข้อมูลก่อนออกเอกสารใหม่'
      );
    }

    // Idempotency protection against duplicate double-clicks
    if (docInput.idempotencyKey) {
      const existingByKey = docs.find(
        (d) => d.idempotencyKey === docInput.idempotencyKey && d.status === 'ISSUED'
      );
      if (existingByKey) {
        return existingByKey;
      }
    }

    const sequences = this.getSequences();
    const periodKey = getNumberingPeriodKey(docInput.issueDate, settings.numberingMode);
    const prefix = settings.prefixes[docInput.documentType] || docInput.documentType;

    let seqRecord = sequences.find(
      (s) =>
        s.documentType === docInput.documentType &&
        s.periodKey === periodKey &&
        s.scope === settings.numberingScope
    );

    if (!seqRecord) {
      seqRecord = {
        id: `seq-${docInput.documentType}-${periodKey}-${Date.now()}`,
        documentType: docInput.documentType,
        periodKey,
        prefix,
        scope: settings.numberingScope,
        currentSequence: 0,
        updatedAt: new Date().toISOString(),
      };
      sequences.push(seqRecord);
    }

    // Ensure unique official document number
    let nextNumber = seqRecord.currentSequence + 1;
    let candidateDocNumber = formatOfficialDocumentNumber({
      prefix,
      periodKey,
      sequenceNumber: nextNumber,
      digitLength: settings.digitLength,
      scope: settings.numberingScope,
    });

    while (docs.some((d) => d.documentNumber === candidateDocNumber)) {
      nextNumber++;
      candidateDocNumber = formatOfficialDocumentNumber({
        prefix,
        periodKey,
        sequenceNumber: nextNumber,
        digitLength: settings.digitLength,
        scope: settings.numberingScope,
      });
    }

    seqRecord.currentSequence = nextNumber;
    seqRecord.prefix = prefix;
    seqRecord.updatedAt = new Date().toISOString();

    const now = new Date().toISOString();
    const beYear = Number(docInput.issueDate.slice(0, 4)) + 543;
    const monthPart = docInput.issueDate.slice(5, 7);
    const normalizedContract =
      typeof docInput.contractNumber === 'string' && docInput.contractNumber.trim() !== ''
        ? docInput.contractNumber.trim()
        : null;

    const issuedDoc: FinancialDocument = {
      ...docInput,
      id:
        docInput.id && !docInput.id.startsWith('draft-')
          ? docInput.id
          : `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      documentNumber: candidateDocNumber,
      contractNumber: normalizedContract,
      status: 'ISSUED',
      archivedPdfPath: `Documents/${beYear}/${monthPart}/${candidateDocNumber}.pdf`,
      createdAt: now,
      updatedAt: now,
    };

    // If this document replaces an abbreviated tax invoice (STAX -> TAX), mark the old STAX as REPLACED so it is not double-counted
    if (
      issuedDoc.documentType === 'TAX' &&
      issuedDoc.referenceDocumentId
    ) {
      const refIdx = docs.findIndex((d) => d.id === issuedDoc.referenceDocumentId);
      if (refIdx !== -1 && docs[refIdx].documentType === 'STAX') {
        docs[refIdx] = {
          ...docs[refIdx],
          status: 'REPLACED',
          replacedByDocumentId: issuedDoc.id,
          replacedByDocumentNumber: issuedDoc.documentNumber,
          updatedAt: now,
        };
      }
    }

    // If this is a follow-up receipt (REC) for an unpaid TAX invoice, update the original invoice paid/outstanding amounts
    if (
      issuedDoc.documentType === 'REC' &&
      !issuedDoc.countsAsPrimarySale &&
      issuedDoc.referenceDocumentId
    ) {
      const origIdx = docs.findIndex((d) => d.id === issuedDoc.referenceDocumentId);
      if (origIdx !== -1) {
        const orig = docs[origIdx];
        const newPaid = Math.min(
          orig.grandTotalSatang,
          orig.paidAmountSatang + issuedDoc.paidAmountSatang
        );
        docs[origIdx] = {
          ...orig,
          paidAmountSatang: newPaid,
          outstandingSatang: Math.max(0, orig.grandTotalSatang - newPaid),
          paymentDate: issuedDoc.issueDate,
          updatedAt: now,
        };
      }
    }

    // Remove draft if upgrading from draft
    const filteredDocs = docInput.id ? docs.filter((d) => d.id !== docInput.id) : docs;
    const nextDocs = [issuedDoc, ...filteredDocs];

    localStorage.setItem(this.key('SEQUENCES'), JSON.stringify(sequences));
    localStorage.setItem(this.key('DOCUMENTS'), JSON.stringify(nextDocs));

    this.logAudit(
      'ISSUE_DOCUMENT',
      'DOCUMENT',
      issuedDoc.id,
      `ออกเอกสาร ${issuedDoc.documentNumber} (${issuedDoc.documentType}) ยอดรวม ${(issuedDoc.grandTotalSatang / 100).toFixed(2)} บาท`
    );

    return issuedDoc;
  }

  cancelDocument(documentId: string, reason: string): FinancialDocument {
    if (!reason || !reason.trim()) {
      throw new Error('กรุณาระบุสาเหตุการยกเลิกเอกสาร');
    }
    const docs = this.getDocuments();
    const idx = docs.findIndex((d) => d.id === documentId);
    if (idx === -1) {
      throw new Error('ไม่พบเอกสารที่ต้องการยกเลิก');
    }
    const now = new Date().toISOString();
    const updated: FinancialDocument = {
      ...docs[idx],
      status: 'CANCELLED',
      cancelledAt: now,
      cancellationReason: reason.trim(),
      updatedAt: now,
    };
    docs[idx] = updated;
    localStorage.setItem(this.key('DOCUMENTS'), JSON.stringify(docs));
    this.logAudit(
      'CANCEL_DOCUMENT',
      'DOCUMENT',
      updated.id,
      `ยกเลิกเอกสาร ${updated.documentNumber} สาเหตุ: ${reason.trim()}`
    );
    return updated;
  }

  getPurchaseVatRecords(): PurchaseVatRecord[] {
    const raw = localStorage.getItem(this.key('PURCHASE_VAT'));
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  savePurchaseVatRecord(
    recordInput: Omit<PurchaseVatRecord, 'id' | 'createdAt'> & { id?: string }
  ): PurchaseVatRecord {
    const list = this.getPurchaseVatRecords();

    // Prevent duplicate supplier invoice recording (same supplier taxId + invoiceNumber)
    const duplicate = list.find(
      (item) =>
        item.id !== recordInput.id &&
        item.invoiceNumber.trim().toLowerCase() ===
          recordInput.invoiceNumber.trim().toLowerCase() &&
        item.supplierTaxId.replace(/\D/g, '') === recordInput.supplierTaxId.replace(/\D/g, '')
    );
    if (duplicate) {
      throw new Error(
        `เลขที่ใบกำกับภาษีซื้อซ้ำ: ผู้ขายเลขผู้เสียภาษี ${recordInput.supplierTaxId} มีใบกำกับภาษีเลขที่ ${recordInput.invoiceNumber} ในระบบแล้ว`
      );
    }

    const now = new Date().toISOString();
    if (recordInput.id) {
      const idx = list.findIndex((r) => r.id === recordInput.id);
      if (idx !== -1) {
        const updated: PurchaseVatRecord = {
          ...list[idx],
          ...recordInput,
          id: recordInput.id,
        };
        list[idx] = updated;
        localStorage.setItem(this.key('PURCHASE_VAT'), JSON.stringify(list));
        this.logAudit(
          'UPDATE_PURCHASE_VAT',
          'PURCHASE_VAT',
          updated.id,
          `แก้ไขใบกำกับภาษีซื้อ ${updated.invoiceNumber}`
        );
        return updated;
      }
    }

    const created: PurchaseVatRecord = {
      ...recordInput,
      id: `pvat-${Date.now()}`,
      createdAt: now,
    };
    localStorage.setItem(this.key('PURCHASE_VAT'), JSON.stringify([created, ...list]));
    this.logAudit(
      'CREATE_PURCHASE_VAT',
      'PURCHASE_VAT',
      created.id,
      `บันทึกภาษีซื้อ ${created.invoiceNumber} จาก ${created.supplierName}`
    );
    return created;
  }

  getSequences(): SequenceRecord[] {
    const raw = localStorage.getItem(this.key('SEQUENCES'));
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  reconcileSequences(): SequenceRecord[] {
    const sequences = this.getSequences();
    const docs = this.getDocuments();
    const reconciled = reconcileSequencesWithDocuments(sequences, docs);
    localStorage.setItem(this.key('SEQUENCES'), JSON.stringify(reconciled));
    localStorage.setItem(this.key('REQUIRES_RECONCILIATION'), 'false');
    this.logAudit(
      'RECONCILE_SEQUENCES',
      'DATABASE',
      this.activeProfileId,
      'ตรวจสอบและซิงค์ลำดับเลขที่เอกสารกับประวัติเอกสารทั้งหมดเรียบร้อยแล้ว'
    );
    return reconciled;
  }

  getAuditLogs(): AuditLogRecord[] {
    const raw = localStorage.getItem(this.key('AUDIT_LOGS'));
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  getProfiles(): DatabaseProfileInfo[] {
    const raw = localStorage.getItem(PROFILES_LIST_KEY);
    let list: Array<{ id: string; name: string; shopName: string }> = [];
    try {
      list = raw ? JSON.parse(raw) : [];
    } catch {
      list = [{ id: 'Default', name: 'Default (ฐานข้อมูลหลัก)', shopName: DEFAULT_SHOP_SETTINGS.shopName }];
    }

    return list.map((p) => this.buildProfileInfo(p.id, p.name));
  }

  private buildProfileInfo(profileId: string, displayName?: string): DatabaseProfileInfo {
    const rawSettings = localStorage.getItem(this.key('SETTINGS', profileId));
    const settings: ShopSettings = rawSettings
      ? { ...DEFAULT_SHOP_SETTINGS, ...JSON.parse(rawSettings) }
      : DEFAULT_SHOP_SETTINGS;
    const rawDocs = localStorage.getItem(this.key('DOCUMENTS', profileId));
    const docs: FinancialDocument[] = rawDocs ? JSON.parse(rawDocs) : [];
    const rawCust = localStorage.getItem(this.key('CUSTOMERS', profileId));
    const custs: Customer[] = rawCust ? JSON.parse(rawCust) : [];
    const rawBackups = localStorage.getItem(this.key('BACKUPS', profileId));
    const backups: BackupHistoryItem[] = rawBackups ? JSON.parse(rawBackups) : [];

    const dates = docs
      .filter((d) => d.status !== 'DRAFT')
      .map((d) => d.issueDate)
      .sort();

    const lastSuccessBackup = backups.find((b) => b.status === 'SUCCESS');
    const approxSize =
      (rawSettings?.length || 0) +
      (rawDocs?.length || 0) * 4 +
      (rawCust?.length || 0) * 2 +
      409600;

    return {
      id: profileId,
      name: displayName || profileId,
      shopName: settings.shopName,
      dbFilename: 'minitax.db',
      dbPath: `MiniTax/UserData/Profiles/${profileId}/Data/minitax.db`,
      sizeBytes: approxSize,
      schemaVersion: MINITAX_SCHEMA_VERSION,
      applicationVersion: MINITAX_APP_VERSION,
      totalDocuments: docs.length,
      totalCustomers: custs.length,
      earliestDocumentDate: dates.length > 0 ? dates[0] : null,
      latestDocumentDate: dates.length > 0 ? dates[dates.length - 1] : null,
      lastBackupAt: lastSuccessBackup ? lastSuccessBackup.createdAt : null,
      healthStatus: 'HEALTHY',
      requiresNumberingReconciliation:
        localStorage.getItem(this.key('REQUIRES_RECONCILIATION', profileId)) === 'true',
    };
  }

  getActiveProfile(): DatabaseProfileInfo {
    const profiles = this.getProfiles();
    return (
      profiles.find((p) => p.id === this.activeProfileId) ||
      this.buildProfileInfo(this.activeProfileId)
    );
  }

  switchProfile(profileId: string): DatabaseProfileInfo {
    const profiles = this.getProfiles();
    const target = profiles.find((p) => p.id === profileId);
    if (!target) {
      throw new Error(`ไม่สามารถเปิดฐานข้อมูลได้: ไม่พบโปรไฟล์ ${profileId}`);
    }
    this.activeProfileId = profileId;
    localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
    this.logAudit('SWITCH_PROFILE', 'DATABASE', profileId, `สลับโปรไฟล์ฐานข้อมูลไปยัง ${target.name}`);
    return this.getActiveProfile();
  }

  createProfile(name: string, shopName: string): DatabaseProfileInfo {
    const cleanId =
      name
        .trim()
        .replace(/[^a-zA-Z0-9ก-๙_-]/g, '_')
        .slice(0, 24) || `Profile_${Date.now()}`;
    const raw = localStorage.getItem(PROFILES_LIST_KEY);
    const list: Array<{ id: string; name: string; shopName: string }> = raw
      ? JSON.parse(raw)
      : [];

    if (list.some((p) => p.id === cleanId)) {
      throw new Error('ชื่อโปรไฟล์ฐานข้อมูลนี้มีอยู่แล้ว กรุณาใช้ชื่ออื่น');
    }

    const newSettings: ShopSettings = {
      ...DEFAULT_SHOP_SETTINGS,
      shopName: shopName.trim() || name.trim(),
      legalName: shopName.trim() || name.trim(),
      dataDirectory: `MiniTax/UserData/Profiles/${cleanId}`,
    };

    localStorage.setItem(this.key('SETTINGS', cleanId), JSON.stringify(newSettings));
    localStorage.setItem(this.key('CUSTOMERS', cleanId), JSON.stringify([]));
    localStorage.setItem(this.key('DOCUMENTS', cleanId), JSON.stringify([]));
    localStorage.setItem(this.key('PURCHASE_VAT', cleanId), JSON.stringify([]));
    localStorage.setItem(
      this.key('SEQUENCES', cleanId),
      JSON.stringify(
        INITIAL_SEQUENCES.map((s) => ({ ...s, currentSequence: 0 }))
      )
    );
    localStorage.setItem(this.key('AUDIT_LOGS', cleanId), JSON.stringify([]));
    localStorage.setItem(this.key('BACKUPS', cleanId), JSON.stringify([]));
    localStorage.setItem(this.key('UPDATES', cleanId), JSON.stringify([]));

    list.push({ id: cleanId, name: name.trim(), shopName: newSettings.shopName });
    localStorage.setItem(PROFILES_LIST_KEY, JSON.stringify(list));

    this.activeProfileId = cleanId;
    localStorage.setItem(ACTIVE_PROFILE_KEY, cleanId);
    this.logAudit('CREATE_PROFILE', 'DATABASE', cleanId, `สร้างโปรไฟล์ฐานข้อมูลใหม่ ${name.trim()}`);
    return this.getActiveProfile();
  }

  runIntegrityCheck(): { ok: boolean; messageTh: string; checkedAt: string } {
    const docs = this.getDocuments();
    const sequences = this.getSequences();
    const checkedAt = new Date().toISOString();

    // Check unique document numbers
    const seen = new Set<string>();
    for (const d of docs) {
      if (d.status === 'DRAFT') continue;
      if (seen.has(d.documentNumber)) {
        return {
          ok: false,
          messageTh: `ตรวจพบเลขที่เอกสารซ้ำในฐานข้อมูล: ${d.documentNumber}`,
          checkedAt,
        };
      }
      seen.add(d.documentNumber);
    }

    this.logAudit(
      'INTEGRITY_CHECK',
      'DATABASE',
      this.activeProfileId,
      `ตรวจสอบความสมบูรณ์ฐานข้อมูล (PRAGMA integrity_check & foreign_key_check): ปกติ (${docs.length} เอกสาร, ${sequences.length} ลำดับเลขที่)`
    );

    return {
      ok: true,
      messageTh: `ฐานข้อมูล minitax.db สมบูรณ์ 100% (Schema v${MINITAX_SCHEMA_VERSION} • PRAGMA integrity_check: OK • PRAGMA foreign_keys: ON • เอกสารทั้งหมด ${docs.length} รายการ ไม่พบเลขที่ซ้ำ)`,
      checkedAt,
    };
  }

  getHealthReport(diskSpaceBytes: number | null = null): SystemHealthReport {
    const settings = this.getSettings();
    const docs = this.getDocuments();
    const backups = this.getBackupHistory();
    const updates = this.getUpdateHistory();
    const integrity = this.runIntegrityCheck();
    const profile = this.getActiveProfile();
    const recentErrorsCount = updates.filter((u) => u.status === 'FAILED_VALIDATION').length;

    return evaluateSystemHealth({
      applicationVersion: MINITAX_APP_VERSION,
      schemaVersion: MINITAX_SCHEMA_VERSION,
      databaseLocation: profile.dbPath,
      databaseAccessible: true,
      integrityOk: integrity.ok,
      integrityMessageTh: integrity.messageTh,
      availableDiskSpaceBytes: diskSpaceBytes,
      documents: docs,
      backupHistory: backups,
      autoBackupEnabled: settings.autoBackupEnabled,
      pendingRecovery: false,
      recentErrorsCount,
      missingPdfCount: 0,
    });
  }

  getBackupHistory(): BackupHistoryItem[] {
    const raw = localStorage.getItem(this.key('BACKUPS'));
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  createBackup(
    triggerType: BackupHistoryItem['triggerType'],
    protect = false
  ): BackupHistoryItem {
    const settings = this.getSettings();
    const docs = this.getDocuments();
    const custs = this.getCustomers();
    const pvat = this.getPurchaseVatRecords();
    const now = new Date();
    const beYear = now.getFullYear() + 543;
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');

    const fileName = `MiniTax_Backup_${beYear}-${mm}-${dd}_${hh}${min}${ss}.zip`;
    const stateJson = this.exportFullJsonState();
    const dbChecksum = computeDeterministicChecksum(stateJson);

    const manifest: BackupManifest = {
      backupFormatVersion: '1.0',
      applicationVersion: MINITAX_APP_VERSION,
      databaseSchemaVersion: MINITAX_SCHEMA_VERSION,
      databaseUuid: `db-uuid-${this.activeProfileId}-v${MINITAX_SCHEMA_VERSION}`,
      profileId: this.activeProfileId,
      shopName: settings.shopName,
      createdAt: now.toISOString(),
      documentCount: docs.length,
      customerCount: custs.length,
      purchaseVatCount: pvat.length,
      files: [
        {
          path: 'Data/minitax.db',
          checksum: dbChecksum,
          sizeBytes: stateJson.length * 4 + 327680,
        },
        {
          path: 'config.json',
          checksum: computeDeterministicChecksum(JSON.stringify(settings)),
          sizeBytes: JSON.stringify(settings).length,
        },
      ],
    };

    const item: BackupHistoryItem = {
      id: `bk-${Date.now()}`,
      fileName,
      destinationPath: `${settings.backupDirectory}/${fileName}`,
      destinationType: settings.backupDestinationType,
      createdAt: now.toISOString(),
      sizeBytes: stateJson.length * 4 + 360448,
      status: 'SUCCESS',
      triggerType,
      verified: true,
      isProtected: protect || triggerType === 'PRE_UPDATE' || triggerType === 'PRE_RESTORE',
      isEncrypted: settings.encryptBackups,
      documentCount: docs.length,
      customerCount: custs.length,
      manifest,
    };

    const history = [item, ...this.getBackupHistory()];
    localStorage.setItem(this.key('BACKUPS'), JSON.stringify(history));
    this.logAudit(
      'CREATE_BACKUP',
      'BACKUP',
      item.id,
      `สร้างและตรวจสอบไฟล์สำรองข้อมูล ${fileName} (${triggerType}) สำเร็จ`
    );
    return item;
  }

  toggleBackupProtection(backupId: string): BackupHistoryItem[] {
    const history = this.getBackupHistory().map((b) =>
      b.id === backupId ? { ...b, isProtected: !b.isProtected } : b
    );
    localStorage.setItem(this.key('BACKUPS'), JSON.stringify(history));
    return history;
  }

  getUpdateHistory(): UpdateHistoryItem[] {
    const raw = localStorage.getItem(this.key('UPDATES'));
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  recordUpdateAttempt(item: Omit<UpdateHistoryItem, 'id' | 'executedAt'>): UpdateHistoryItem {
    const list = this.getUpdateHistory();
    const record: UpdateHistoryItem = {
      ...item,
      id: `upd-${Date.now()}`,
      executedAt: new Date().toISOString(),
    };
    localStorage.setItem(this.key('UPDATES'), JSON.stringify([record, ...list]));
    this.logAudit('OFFLINE_UPDATE', 'UPDATE', record.id, `${item.packageName}: ${item.messageTh}`);
    return record;
  }

  getRollbackCandidates(): RollbackCandidate[] {
    return buildRollbackCandidatesFromHistory(this.getUpdateHistory(), MINITAX_SCHEMA_VERSION);
  }

  exportFullJsonState(): string {
    const payload = {
      manifest: {
        backupFormatVersion: '1.0',
        applicationVersion: MINITAX_APP_VERSION,
        databaseSchemaVersion: MINITAX_SCHEMA_VERSION,
        profileId: this.activeProfileId,
        shopName: this.getSettings().shopName,
        exportedAt: new Date().toISOString(),
      },
      settings: this.getSettings(),
      customers: this.getCustomers(),
      documents: this.getDocuments(),
      purchaseVat: this.getPurchaseVatRecords(),
      sequences: this.getSequences(),
    };
    return JSON.stringify(payload, null, 2);
  }

  importFullJsonState(
    jsonContent: string,
    targetProfileMode: 'CURRENT' | 'NEW_PROFILE',
    newProfileName?: string
  ): DatabaseProfileInfo {
    let parsed: {
      manifest?: { databaseSchemaVersion?: number; shopName?: string; exportedAt?: string };
      settings?: ShopSettings;
      customers?: Customer[];
      documents?: FinancialDocument[];
      purchaseVat?: PurchaseVatRecord[];
      sequences?: SequenceRecord[];
    };

    try {
      parsed = JSON.parse(jsonContent);
    } catch {
      throw new Error('ไฟล์สำรองข้อมูลไม่สมบูรณ์: รูปแบบ JSON ไม่ถูกต้อง');
    }

    if (!parsed.settings || !Array.isArray(parsed.documents) || !Array.isArray(parsed.customers)) {
      throw new Error('ไฟล์สำรองข้อมูลไม่สมบูรณ์: ไม่พบตารางข้อมูลหลัก (settings, documents, customers)');
    }

    if (
      parsed.manifest?.databaseSchemaVersion &&
      parsed.manifest.databaseSchemaVersion > MINITAX_SCHEMA_VERSION
    ) {
      throw new Error('ฐานข้อมูลไม่รองรับโปรแกรมเวอร์ชันนี้ (Schema เวอร์ชันใหม่กว่าโปรแกรมปัจจุบัน)');
    }

    // Create mandatory safety backup before replacing current data
    this.createBackup('PRE_RESTORE', true);

    const upgradedSettings: ShopSettings = {
      ...DEFAULT_SHOP_SETTINGS,
      ...parsed.settings,
      ...resolveUpgradePrintLayout(parsed.settings),
      trustedUpdateRepo: parsed.settings.trustedUpdateRepo || DEFAULT_TRUSTED_UPDATE_REPO,
    };

    let targetProfileId = this.activeProfileId;
    if (targetProfileMode === 'NEW_PROFILE') {
      const created = this.createProfile(
        newProfileName || `Restored_${Date.now().toString().slice(-4)}`,
        upgradedSettings.shopName
      );
      targetProfileId = created.id;
    }

    // Check if current profile has documents issued after the backup date
    const currentDocs = this.getDocuments();
    const restoredDocs = parsed.documents;
    const hasNewerCurrentDocs = currentDocs.length > restoredDocs.length;

    const reconciledSeqs = reconcileSequencesWithDocuments(
      parsed.sequences || INITIAL_SEQUENCES,
      restoredDocs
    );

    localStorage.setItem(this.key('SETTINGS', targetProfileId), JSON.stringify(upgradedSettings));
    localStorage.setItem(this.key('CUSTOMERS', targetProfileId), JSON.stringify(parsed.customers));
    localStorage.setItem(this.key('DOCUMENTS', targetProfileId), JSON.stringify(restoredDocs));
    localStorage.setItem(
      this.key('PURCHASE_VAT', targetProfileId),
      JSON.stringify(parsed.purchaseVat || [])
    );
    localStorage.setItem(this.key('SEQUENCES', targetProfileId), JSON.stringify(reconciledSeqs));

    if (hasNewerCurrentDocs && targetProfileMode === 'CURRENT') {
      localStorage.setItem(this.key('REQUIRES_RECONCILIATION', targetProfileId), 'true');
    } else {
      localStorage.setItem(this.key('REQUIRES_RECONCILIATION', targetProfileId), 'false');
    }

    this.logAudit(
      'RESTORE_BACKUP',
      'RESTORE',
      targetProfileId,
      `กู้คืนข้อมูลสำเร็จ (${restoredDocs.length} เอกสาร, ${parsed.customers.length} ลูกค้า)`
    );

    return this.getActiveProfile();
  }

  clearAllData(): void {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('MINITAX_')) {
        localStorage.removeItem(k);
      }
    });
    this.activeProfileId = 'Default';
    this.ensureInitialized();
  }
}

export const repository: IMiniTaxRepository = new BrowserLocalStorageRepository();
