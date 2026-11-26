import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Eye,
  Save,
  CheckCircle2,
  Printer,
  UserPlus,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  BranchType,
  Customer,
  CustomerType,
  DeviceIdentifier,
  DocumentItemInput,
  DocumentType,
  FinancialDocument,
  PaymentMethod,
  PricingMode,
  ProductCategory,
  ShopSettings,
  TaxTreatment,
} from '../types/minitax';
import {
  bahtToSatang,
  calculateDocumentTotals,
  formatSatang,
  satangToBaht,
  validateDocumentForIssuance,
} from '../utils/finance';

const DOCUMENT_TYPE_CARDS: Array<{
  type: DocumentType;
  title: string;
  code: string;
  desc: string;
  requiresVat: boolean;
}> = [
  {
    type: 'TR',
    title: 'ใบกำกับภาษี / ใบเสร็จรับเงิน',
    code: 'TR',
    desc: 'ขายหน้าร้านพร้อมรับชำระเงินทันที (นิยมที่สุด)',
    requiresVat: true,
  },
  {
    type: 'TAX',
    title: 'ใบกำกับภาษีเต็มรูปแบบ',
    code: 'TAX',
    desc: 'ขายเชื่อหรือส่งมอบสินค้าให้ลูกค้าองค์กร (มาตรา 86/4)',
    requiresVat: true,
  },
  {
    type: 'STAX',
    title: 'ใบกำกับภาษีอย่างย่อ',
    code: 'STAX',
    desc: 'ขายปลีกเงินสด ไม่ต้องระบุชื่อและเลขผู้เสียภาษีผู้ซื้อ (มาตรา 86/6)',
    requiresVat: true,
  },
  {
    type: 'REC',
    title: 'ใบเสร็จรับเงิน',
    code: 'REC',
    desc: 'หลักฐานการรับชำระเงิน (หรือรับชำระตามใบกำกับภาษีเดิม)',
    requiresVat: false,
  },
  {
    type: 'CN',
    title: 'ใบลดหนี้ / ใบกำกับภาษี',
    code: 'CN',
    desc: 'ลดหนี้อ้างอิงใบกำกับภาษีเดิมตามเหตุที่กฎหมายกำหนด',
    requiresVat: true,
  },
  {
    type: 'DN',
    title: 'ใบเพิ่มหนี้ / ใบกำกับภาษี',
    code: 'DN',
    desc: 'เพิ่มหนี้อ้างอิงใบกำกับภาษีเดิมตามเหตุที่กฎหมายกำหนด',
    requiresVat: true,
  },
];

const PRODUCT_CATEGORIES: ProductCategory[] = [
  'โทรศัพท์มือถือ',
  'แท็บเล็ต',
  'อุปกรณ์เสริม',
  'อะไหล่',
  'บริการซ่อม',
  'บริการอื่น ๆ',
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'เงินสด',
  'โอนเงิน',
  'QR Code',
  'บัตรเครดิต',
  'ผ่อนชำระ',
  'ขายเชื่อ',
  'อื่น ๆ',
  'ยังไม่ระบุ',
];

interface DocumentIssuanceViewProps {
  settings: ShopSettings;
  customers: Customer[];
  existingDocuments: FinancialDocument[];
  initialRelationContext?: {
    mode: 'FOLLOW_UP_RECEIPT' | 'CREDIT_NOTE' | 'REPLACE_STAX_WITH_TAX';
    sourceDocument: FinancialDocument;
  } | null;
  onClearRelationContext?: () => void;
  onSaveCustomer: (
    cust: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Customer;
  onSaveDraft: (doc: FinancialDocument) => FinancialDocument;
  onIssueDocument: (
    doc: Omit<FinancialDocument, 'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'>,
    openPrintAfter?: boolean
  ) => FinancialDocument;
  onPreviewDocument: (doc: FinancialDocument) => void;
}

export const DocumentIssuanceView: React.FC<DocumentIssuanceViewProps> = ({
  settings,
  customers,
  existingDocuments,
  initialRelationContext,
  onClearRelationContext,
  onSaveCustomer,
  onSaveDraft,
  onIssueDocument,
  onPreviewDocument,
}) => {
  const defaultDocType: DocumentType = !settings.isVatRegistered
    ? 'REC'
    : initialRelationContext?.mode === 'FOLLOW_UP_RECEIPT'
    ? 'REC'
    : initialRelationContext?.mode === 'CREDIT_NOTE'
    ? 'CN'
    : initialRelationContext?.mode === 'REPLACE_STAX_WITH_TAX'
    ? 'TAX'
    : 'TR';

  const [documentType, setDocumentType] = useState<DocumentType>(defaultDocType);
  const [issueDate, setIssueDate] = useState<string>('2026-11-26');
  const [pricingMode, setPricingMode] = useState<PricingMode>(
    initialRelationContext?.sourceDocument.pricingMode || settings.defaultPricingMode
  );

  // Buyer fields
  const srcBuyer = initialRelationContext?.sourceDocument.buyerSnapshot;
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(srcBuyer?.customerId || '');
  const [customerType, setCustomerType] = useState<CustomerType>(
    srcBuyer?.customerType || 'INDIVIDUAL'
  );
  const [buyerName, setBuyerName] = useState<string>(srcBuyer?.name || '');
  const [buyerTaxId, setBuyerTaxId] = useState<string>(srcBuyer?.taxId || '');
  const [buyerAddress, setBuyerAddress] = useState<string>(srcBuyer?.address || '');
  const [buyerBranchType, setBuyerBranchType] = useState<BranchType>(
    srcBuyer?.branchType || 'HEAD_OFFICE'
  );
  const [buyerBranchCode, setBuyerBranchCode] = useState<string>(srcBuyer?.branchCode || '00000');
  const [buyerPhone, setBuyerPhone] = useState<string>(srcBuyer?.phone || '');
  const [buyerEmail, setBuyerEmail] = useState<string>(srcBuyer?.email || '');
  const [saveCustomerToMaster, setSaveCustomerToMaster] = useState<boolean>(false);

  // Reference document for CN / DN / Follow-up Receipt / STAX->TAX Replacement
  const [referenceDocId, setReferenceDocId] = useState<string>(
    initialRelationContext?.sourceDocument.id || ''
  );
  const [referenceDocNumber, setReferenceDocNumber] = useState<string>(
    initialRelationContext?.sourceDocument.documentNumber || ''
  );
  const [referenceDocDate, setReferenceDocDate] = useState<string>(
    initialRelationContext?.sourceDocument.issueDate || ''
  );
  const [adjustmentReason, setAdjustmentReason] = useState<string>(
    initialRelationContext?.mode === 'CREDIT_NOTE'
      ? 'รับคืนสินค้าหรือลดราคาเนื่องจากสินค้าชำรุด/ไม่ตรงตามข้อตกลง (มาตรา 82/10)'
      : ''
  );
  const [isFollowUpReceiptForExistingSale, setIsFollowUpReceiptForExistingSale] = useState<boolean>(
    initialRelationContext?.mode === 'FOLLOW_UP_RECEIPT'
  );

  // Line items
  const [items, setItems] = useState<DocumentItemInput[]>(() => {
    if (initialRelationContext?.sourceDocument) {
      return initialRelationContext.sourceDocument.items.map((it) => ({
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        productCode: it.productCode,
        category: it.category,
        description: it.description,
        unit: it.unit || 'เครื่อง',
        quantity: it.quantity,
        unitPriceSatang: it.unitPriceSatang,
        discountSatang: it.discountSatang,
        taxTreatment: it.taxTreatment,
        vatRate: it.vatRate,
        devices: it.devices ? [...it.devices] : [],
      }));
    }
    return [
      {
        id: 'item-initial-1',
        productCode: 'IP16PM-256',
        category: 'โทรศัพท์มือถือ',
        description: 'iPhone 16 Pro Max 256GB Natural Titanium (เครื่องศูนย์ไทย)',
        unit: 'เครื่อง',
        quantity: 1,
        unitPriceSatang: bahtToSatang(19900),
        discountSatang: 0,
        taxTreatment: settings.isVatRegistered ? 'STANDARD' : 'EXEMPT',
        vatRate: settings.isVatRegistered ? settings.defaultVatRate : 0,
        devices: [
          {
            id: 'dev-init-1',
            brand: 'Apple',
            model: 'iPhone 16 Pro Max',
            storageCapacity: '256GB',
            color: 'Natural Titanium',
            imei1: '',
            imei2: '',
            serialNumber: '',
            condition: 'NEW',
            warrantyPeriod: 'ประกันศูนย์ไทย 1 ปี',
          },
        ],
      },
    ];
  });

  const [expandedDeviceItemIds, setExpandedDeviceItemIds] = useState<Record<string, boolean>>({
    'item-initial-1': true,
  });

  const [documentDiscountBahtStr, setDocumentDiscountBahtStr] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('โอนเงิน');
  const [customPaidBahtStr, setCustomPaidBahtStr] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => `idem-${Date.now()}`);

  // Previously used product descriptions for quick autocomplete
  const previousDescriptions = useMemo(() => {
    const map = new Map<
      string,
      { description: string; category: ProductCategory; unitPriceSatang: number; productCode?: string }
    >();
    existingDocuments.forEach((doc) => {
      doc.items.forEach((it) => {
        if (!map.has(it.description)) {
          map.set(it.description, {
            description: it.description,
            category: it.category,
            unitPriceSatang: it.unitPriceSatang,
            productCode: it.productCode,
          });
        }
      });
    });
    return Array.from(map.values()).slice(0, 8);
  }, [existingDocuments]);

  const docDiscountSatang = bahtToSatang(documentDiscountBahtStr || 0);
  const totals = useMemo(
    () => calculateDocumentTotals(items, pricingMode, docDiscountSatang),
    [items, pricingMode, docDiscountSatang]
  );

  const paidAmountSatang = useMemo(() => {
    if (paymentMethod === 'ขายเชื่อ' || paymentMethod === 'ยังไม่ระบุ') return 0;
    if (customPaidBahtStr.trim() !== '') {
      return Math.min(totals.grandTotalSatang, Math.max(0, bahtToSatang(customPaidBahtStr)));
    }
    return totals.grandTotalSatang;
  }, [paymentMethod, customPaidBahtStr, totals.grandTotalSatang]);

  const outstandingSatang = Math.max(0, totals.grandTotalSatang - paidAmountSatang);

  const requiresFullBuyerInfo = ['TAX', 'TR', 'CN', 'DN'].includes(documentType);

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerType(found.customerType);
      setBuyerName(found.companyName || found.name);
      setBuyerTaxId(found.taxId || '');
      setBuyerAddress(found.address || '');
      setBuyerBranchType(found.branchType);
      setBuyerBranchCode(found.branchCode || '00000');
      setBuyerPhone(found.phone || '');
      setBuyerEmail(found.email || '');
    }
  };

  const handleSelectReferenceDocument = (docId: string) => {
    setReferenceDocId(docId);
    const found = existingDocuments.find((d) => d.id === docId);
    if (found) {
      setReferenceDocNumber(found.documentNumber);
      setReferenceDocDate(found.issueDate);
      setBuyerName(found.buyerSnapshot.name);
      setBuyerTaxId(found.buyerSnapshot.taxId || '');
      setBuyerAddress(found.buyerSnapshot.address || '');
      setBuyerBranchType(found.buyerSnapshot.branchType);
      setBuyerBranchCode(found.buyerSnapshot.branchCode || '00000');
    }
  };

  const handleAddItem = () => {
    const newId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev,
      {
        id: newId,
        productCode: '',
        category: 'โทรศัพท์มือถือ',
        description: '',
        unit: 'เครื่อง',
        quantity: 1,
        unitPriceSatang: 0,
        discountSatang: 0,
        taxTreatment: settings.isVatRegistered ? 'STANDARD' : 'EXEMPT',
        vatRate: settings.isVatRegistered ? settings.defaultVatRate : 0,
        devices: [
          {
            id: `dev-${Date.now()}`,
            condition: 'NEW',
            warrantyPeriod: 'ประกันศูนย์ไทย 1 ปี',
          },
        ],
      },
    ]);
    setExpandedDeviceItemIds((prev) => ({ ...prev, [newId]: true }));
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const copy = [...items];
    const temp = copy[index];
    copy[index] = copy[targetIdx];
    copy[targetIdx] = temp;
    setItems(copy);
  };

  const updateItemField = <K extends keyof DocumentItemInput>(
    id: string,
    field: K,
    value: DocumentItemInput[K]
  ) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, [field]: value } : it))
    );
  };

  const updateDeviceField = <K extends keyof DeviceIdentifier>(
    itemId: string,
    deviceIndex: number,
    field: K,
    value: DeviceIdentifier[K]
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const nextDevices = [...(it.devices || [])];
        if (!nextDevices[deviceIndex]) {
          nextDevices[deviceIndex] = { id: `dev-${Date.now()}-${deviceIndex}` };
        }
        nextDevices[deviceIndex] = {
          ...nextDevices[deviceIndex],
          [field]: value,
        };
        return { ...it, devices: nextDevices };
      })
    );
  };

  const addDeviceSlotToItem = (itemId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              devices: [
                ...(it.devices || []),
                {
                  id: `dev-${Date.now()}-${it.devices.length + 1}`,
                  condition: 'NEW',
                  warrantyPeriod: 'ประกันศูนย์ไทย 1 ปี',
                },
              ],
            }
          : it
      )
    );
  };

  const buildDocumentPayload = (): Omit<
    FinancialDocument,
    'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
  > => {
    // Determine transaction linkage to prevent double counting
    const refDoc = existingDocuments.find((d) => d.id === referenceDocId);
    const linkedTransactionId =
      (documentType === 'REC' && isFollowUpReceiptForExistingSale && refDoc) ||
      (documentType === 'TAX' && refDoc && refDoc.documentType === 'STAX')
        ? refDoc.transactionId
        : `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const countsAsPrimarySale =
      documentType === 'CN' || documentType === 'DN'
        ? false
        : documentType === 'REC' && isFollowUpReceiptForExistingSale
        ? false
        : true;

    const recognizesOutputVat =
      !settings.isVatRegistered
        ? false
        : documentType === 'REC'
        ? false
        : ['TAX', 'STAX', 'TR', 'CN', 'DN'].includes(documentType);

    return {
      idempotencyKey,
      documentType,
      transactionId: linkedTransactionId,
      countsAsPrimarySale,
      recognizesOutputVat,
      issueDate,
      salesDate: issueDate,
      taxDate: issueDate,
      taxPeriod: issueDate.slice(0, 7),
      pricingMode,
      vatRate: settings.isVatRegistered ? settings.defaultVatRate : 0,
      sellerSnapshot: {
        shopName: settings.shopName,
        legalName: settings.legalName,
        address: settings.address,
        taxId: settings.taxId,
        branchType: settings.branchType,
        branchCode: settings.branchCode,
        phone: settings.phone,
        email: settings.email,
        logoDataUrl: settings.logoDataUrl,
      },
      buyerSnapshot: {
        customerId: selectedCustomerId || undefined,
        customerType,
        name:
          buyerName.trim() ||
          (documentType === 'STAX' || documentType === 'REC'
            ? 'ลูกค้าทั่วไป (ขายปลีก)'
            : ''),
        companyName: customerType === 'ORGANIZATION' ? buyerName.trim() : undefined,
        taxId: buyerTaxId.replace(/[\s-]/g, '').trim() || undefined,
        address: buyerAddress.trim() || undefined,
        branchType: buyerBranchType,
        branchCode: buyerBranchType === 'HEAD_OFFICE' ? '00000' : buyerBranchCode.trim(),
        phone: buyerPhone.trim() || undefined,
        email: buyerEmail.trim() || undefined,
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
      paymentMethod,
      paidAmountSatang,
      outstandingSatang,
      paymentDate: paidAmountSatang > 0 ? issueDate : undefined,
      referenceDocumentId: referenceDocId || undefined,
      referenceDocumentNumber: referenceDocNumber.trim() || undefined,
      referenceDocumentDate: referenceDocDate || undefined,
      adjustmentReason: adjustmentReason.trim() || undefined,
      originalAmountSatang: refDoc ? refDoc.grandTotalSatang : undefined,
      correctedAmountSatang:
        refDoc && documentType === 'CN'
          ? Math.max(0, refDoc.grandTotalSatang - totals.grandTotalSatang)
          : refDoc && documentType === 'DN'
          ? refDoc.grandTotalSatang + totals.grandTotalSatang
          : undefined,
      differenceAmountSatang:
        documentType === 'CN' || documentType === 'DN' ? totals.grandTotalSatang : undefined,
      notes: notes.trim() || undefined,
      templateVersion: '1.0.0',
    };
  };

  const handlePreviewDraft = () => {
    const payload = buildDocumentPayload();
    onPreviewDocument({
      ...payload,
      id: 'preview-temp',
      documentNumber: 'PREVIEW-DRAFT',
      status: 'DRAFT',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveAsDraft = () => {
    setValidationErrors([]);
    const payload = buildDocumentPayload();
    const saved = onSaveDraft({
      ...payload,
      id: `draft-${Date.now()}`,
      documentNumber: `DRAFT-${Date.now().toString().slice(-6)}`,
      status: 'DRAFT',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setStatusBanner(`บันทึกฉบับร่าง ${saved.documentNumber} เรียบร้อยแล้ว (ยังไม่ใช้เลขที่เอกสารทางการ)`);
  };

  const handleIssue = (openPrintAfter = false) => {
    setValidationErrors([]);
    setStatusBanner(null);

    const validation = validateDocumentForIssuance({
      documentType,
      settings,
      buyerName,
      buyerAddress,
      buyerTaxId,
      items,
      paymentMethod,
      paidAmountSatang,
      grandTotalSatang: totals.grandTotalSatang,
      referenceDocumentNumber: referenceDocNumber,
      adjustmentReason,
    });

    if (!validation.valid) {
      setValidationErrors(validation.errors);
      return;
    }

    if (saveCustomerToMaster && buyerName.trim()) {
      onSaveCustomer({
        customerType,
        name: buyerName.trim(),
        companyName: customerType === 'ORGANIZATION' ? buyerName.trim() : undefined,
        taxId: buyerTaxId.replace(/[\s-]/g, '').trim() || undefined,
        address: buyerAddress.trim() || undefined,
        branchType: buyerBranchType,
        branchCode: buyerBranchType === 'HEAD_OFFICE' ? '00000' : buyerBranchCode.trim(),
        phone: buyerPhone.trim() || undefined,
        email: buyerEmail.trim() || undefined,
      });
    }

    try {
      const payload = buildDocumentPayload();
      const issued = onIssueDocument(payload, openPrintAfter);
      setStatusBanner(
        `ออกเอกสารสำเร็จ: เลขที่ ${issued.documentNumber} ยอดรวม ฿${formatSatang(
          issued.grandTotalSatang
        )}`
      );
      setIdempotencyKey(`idem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      if (onClearRelationContext) onClearRelationContext();
    } catch (err) {
      setValidationErrors([err instanceof Error ? err.message : 'ไม่สามารถออกเอกสารได้']);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            ออกเอกสารภาษีและใบเสร็จรับเงินใหม่
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            กรอกเฉพาะช่องที่มีเครื่องหมายดอกจัน (*) ตามประเภทเอกสาร ข้อมูลเครื่องโทรศัพท์ (IMEI / Serial) เป็นข้อมูลทางเลือก
          </p>
        </div>
      </div>

      {/* Validation Errors or Success Banner */}
      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="p-4 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-800 dark:text-red-200 space-y-1"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>กรุณาตรวจสอบข้อมูลที่จำเป็นก่อนออกเอกสาร:</span>
          </div>
          <ul className="list-disc pl-6 space-y-0.5">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {statusBanner && (
        <div
          role="status"
          className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between"
        >
          <span className="font-semibold">{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-emerald-700 underline ml-4"
          >
            ปิดข้อความ
          </button>
        </div>
      )}

      {/* Section A — ประเภทเอกสาร */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            ส่วนที่ 1 — เลือกประเภทเอกสาร (Document Type) *
          </h2>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2">
              <span className="text-slate-500">วันที่ออกเอกสาร *:</span>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-slate-500">การคิดภาษี (Pricing Mode):</span>
              <select
                value={pricingMode}
                onChange={(e) => setPricingMode(e.target.value as PricingMode)}
                className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="INCLUSIVE">ราคาขายรวม VAT แล้ว (Inclusive)</option>
                <option value="EXCLUSIVE">ราคาขายแยก VAT (Exclusive)</option>
              </select>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {DOCUMENT_TYPE_CARDS.map((card) => {
            const disabled =
              (card.requiresVat && !settings.isVatRegistered) ||
              (card.type === 'STAX' && !settings.canIssueAbbreviatedTaxInvoice);
            const active = documentType === card.type;
            return (
              <button
                key={card.type}
                type="button"
                disabled={disabled}
                onClick={() => setDocumentType(card.type)}
                className={`p-3.5 text-left border rounded-xl transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {card.title}
                  </span>
                  <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                    {card.code}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{card.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Reference Document Section for CN / DN / Follow-up REC / STAX->TAX */}
        {(documentType === 'CN' ||
          documentType === 'DN' ||
          documentType === 'REC' ||
          documentType === 'TAX') && (
          <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {documentType === 'CN' || documentType === 'DN'
                  ? 'อ้างอิงใบกำกับภาษีเดิม * (จำเป็นสำหรับใบลดหนี้/ใบเพิ่มหนี้)'
                  : documentType === 'REC'
                  ? 'อ้างอิงใบกำกับภาษีขายเชื่อเดิม (กรณีรับชำระเงินตามใบกำกับภาษีที่ออกไว้แล้ว เพื่อไม่ให้นับยอดขายซ้ำ)'
                  : 'ออกใบกำกับภาษีเต็มรูปแบบแทนใบกำกับภาษีอย่างย่อ (STAX) เดิม (ถ้ามี)'}
              </span>

              {documentType === 'REC' && (
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFollowUpReceiptForExistingSale}
                    onChange={(e) => setIsFollowUpReceiptForExistingSale(e.target.checked)}
                  />
                  <span>เป็นใบเสร็จรับชำระตามใบกำกับภาษีเดิม (ไม่นับยอดขายซ้ำ)</span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">เลือกจากเอกสารที่ออกแล้ว</label>
                <select
                  value={referenceDocId}
                  onChange={(e) => handleSelectReferenceDocument(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                >
                  <option value="">-- ไม่ระบุ / พิมพ์เลขที่เอง --</option>
                  {existingDocuments
                    .filter((d) => d.status === 'ISSUED')
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.documentNumber} — {d.buyerSnapshot.name} (฿
                        {formatSatang(d.grandTotalSatang)})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">
                  เลขที่เอกสารเดิม {documentType === 'CN' || documentType === 'DN' ? '*' : ''}
                </label>
                <input
                  type="text"
                  placeholder="เช่น TAX-2569-000001"
                  value={referenceDocNumber}
                  onChange={(e) => setReferenceDocNumber(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                />
              </div>
              {(documentType === 'CN' || documentType === 'DN') && (
                <div>
                  <label className="block text-slate-500 mb-1">
                    สาเหตุการลดหนี้ / เพิ่มหนี้ตามกฎหมาย *
                  </label>
                  <input
                    type="text"
                    placeholder="ระบุสาเหตุตามมาตรา 82/9 หรือ 82/10"
                    value={adjustmentReason}
                    onChange={(e) => setAdjustmentReason(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section B — ข้อมูลลูกค้า */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ส่วนที่ 2 — ข้อมูลผู้ซื้อสินค้า / ผู้รับบริการ (Customer Information)
            </h2>
            <p className="text-xs text-slate-500">
              {requiresFullBuyerInfo
                ? 'เอกสารประเภทนี้บังคับระบุชื่อ ที่อยู่ และเลขประจำตัวผู้เสียภาษี 13 หลักของผู้ซื้อตามมาตรา 86/4'
                : 'ใบกำกับภาษีอย่างย่อ (STAX) และใบเสร็จรับเงิน (REC) ไม่บังคับกรอกข้อมูลผู้ซื้อ สามารถเว้นว่างได้'}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              aria-label="เลือกลูกค้าจากทะเบียน"
              value={selectedCustomerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="">-- เลือกลูกค้าเดิม หรือพิมพ์ใหม่ด้านล่าง --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName || c.name} {c.taxId ? `(${c.taxId})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-3">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              ประเภทลูกค้า
            </label>
            <select
              value={customerType}
              onChange={(e) => setCustomerType(e.target.value as CustomerType)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="INDIVIDUAL">บุคคลธรรมดา</option>
              <option value="ORGANIZATION">นิติบุคคล / บริษัท / หจก.</option>
            </select>
          </div>

          <div className="md:col-span-5">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              ชื่อลูกค้า / ชื่อบริษัท {requiresFullBuyerInfo ? '*' : '(ไม่บังคับ)'}
            </label>
            <input
              type="text"
              placeholder={
                requiresFullBuyerInfo
                  ? 'ระบุชื่อ-นามสกุล หรือชื่อบริษัท'
                  : 'เว้นว่างได้ (ระบบจะใช้ "ลูกค้าทั่วไป")'
              }
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              เลขประจำตัวผู้เสียภาษี 13 หลัก {requiresFullBuyerInfo ? '*' : '(ไม่บังคับ)'}
            </label>
            <input
              type="text"
              maxLength={13}
              placeholder="ตัวเลข 13 หลัก"
              value={buyerTaxId}
              onChange={(e) => setBuyerTaxId(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-6">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              ที่อยู่ผู้ซื้อ {requiresFullBuyerInfo ? '*' : '(ไม่บังคับ)'}
            </label>
            <input
              type="text"
              placeholder="บ้านเลขที่ ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด รหัสไปรษณีย์"
              value={buyerAddress}
              onChange={(e) => setBuyerAddress(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              สำนักงานใหญ่ / สาขา
            </label>
            <div className="flex gap-1.5">
              <select
                value={buyerBranchType}
                onChange={(e) => {
                  const val = e.target.value as BranchType;
                  setBuyerBranchType(val);
                  if (val === 'HEAD_OFFICE') setBuyerBranchCode('00000');
                }}
                className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="HEAD_OFFICE">สำนักงานใหญ่</option>
                <option value="BRANCH">สาขา</option>
              </select>
              {buyerBranchType === 'BRANCH' && (
                <input
                  type="text"
                  maxLength={5}
                  placeholder="00001"
                  value={buyerBranchCode}
                  onChange={(e) => setBuyerBranchCode(e.target.value)}
                  className="w-20 px-2 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              )}
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              เบอร์โทรศัพท์ (ไม่บังคับ)
            </label>
            <input
              type="text"
              placeholder="08X-XXX-XXXX"
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-1 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={saveCustomerToMaster}
              onChange={(e) => setSaveCustomerToMaster(e.target.checked)}
            />
            <UserPlus className="w-3.5 h-3.5 text-blue-600" />
            <span>บันทึกข้อมูลลูกค้ารายนี้เก็บไว้ในทะเบียนลูกค้าสำหรับใช้งานครั้งถัดไป</span>
          </label>
        </div>
      </section>

      {/* Section C — รายการสินค้าและรายละเอียดเครื่องโทรศัพท์ */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ส่วนที่ 3 — รายการสินค้า / บริการ และหมายเลขเครื่อง (IMEI / Serial Number) *
            </h2>
            <p className="text-xs text-slate-500">
              ระบุชื่อสินค้า จำนวน และราคาต่อหน่วย · คลิก &ldquo;ข้อมูลเครื่องโทรศัพท์ (IMEI / S/N)&rdquo; เพื่อบันทึก IMEI (เก็บเป็นข้อความ รักษาเลข 0 นำหน้า)
            </p>
          </div>

          <button
            type="button"
            onClick={handleAddItem}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            เพิ่มรายการสินค้า / บริการ
          </button>
        </div>

        {/* Quick reuse of previous product descriptions */}
        {previousDescriptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-500 mr-1">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              เลือกซ้ำรายการที่เคยขาย:
            </span>
            {previousDescriptions.slice(0, 4).map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  const targetId = items[items.length - 1]?.id;
                  if (!targetId) return;
                  updateItemField(targetId, 'description', preset.description);
                  updateItemField(targetId, 'category', preset.category);
                  updateItemField(targetId, 'unitPriceSatang', preset.unitPriceSatang);
                  if (preset.productCode) {
                    updateItemField(targetId, 'productCode', preset.productCode);
                  }
                }}
                className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-700 dark:text-slate-300 rounded-md transition-colors truncate max-w-[230px]"
              >
                + {preset.description}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-4">
          {items.map((item, idx) => {
            const calcLine = totals.items[idx];
            const isExpanded = !!expandedDeviceItemIds[item.id];

            return (
              <div
                key={item.id}
                className="p-4 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      หมวดหมู่สินค้า *
                    </label>
                    <select
                      value={item.category}
                      onChange={(e) =>
                        updateItemField(item.id, 'category', e.target.value as ProductCategory)
                      }
                      className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    >
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ชื่อสินค้า / บริการ (รายการที่ {idx + 1}) *
                    </label>
                    <input
                      type="text"
                      placeholder="เช่น iPhone 16 Pro Max 256GB หรือ บริการเปลี่ยนหน้าจอ"
                      value={item.description}
                      onChange={(e) => updateItemField(item.id, 'description', e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                  </div>

                  <div className="md:col-span-1">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      จำนวน *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) =>
                        updateItemField(item.id, 'quantity', Math.max(1, Number(e.target.value) || 1))
                      }
                      className="w-full px-2.5 py-2 font-mono text-right border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ราคา/หน่วย (บาท) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={satangToBaht(item.unitPriceSatang)}
                      onChange={(e) =>
                        updateItemField(item.id, 'unitPriceSatang', bahtToSatang(e.target.value))
                      }
                      className="w-full px-2.5 py-2 font-mono text-right border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                    />
                  </div>

                  <div className="md:col-span-1">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ส่วนลด (บาท)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={satangToBaht(item.discountSatang)}
                      onChange={(e) =>
                        updateItemField(item.id, 'discountSatang', bahtToSatang(e.target.value))
                      }
                      className="w-full px-2 py-2 font-mono text-right border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 tabular-nums"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ประเภทภาษี
                    </label>
                    <select
                      value={item.taxTreatment}
                      disabled={!settings.isVatRegistered}
                      onChange={(e) =>
                        updateItemField(item.id, 'taxTreatment', e.target.value as TaxTreatment)
                      }
                      className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    >
                      <option value="STANDARD">VAT {settings.defaultVatRate}%</option>
                      <option value="ZERO_RATED">VAT 0% (Zero-Rated)</option>
                      <option value="EXEMPT">ยกเว้น VAT (Exempt)</option>
                    </select>
                  </div>
                </div>

                {/* Action bar for line item: toggle optional IMEI section, reorder, remove */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedDeviceItemIds((prev) => ({
                        ...prev,
                        [item.id]: !prev[item.id],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-medium hover:underline"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>
                      ข้อมูลเครื่องโทรศัพท์ / IMEI / Serial / การรับประกัน (ไม่บังคับ)
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <div className="flex items-center gap-3">
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      ฐานภาษี: ฿{formatSatang(calcLine?.taxBaseSatang || 0)} · VAT: ฿
                      {formatSatang(calcLine?.vatAmountSatang || 0)} · รวม:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        ฿{formatSatang(calcLine?.lineGrandTotalSatang || 0)}
                      </strong>
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveItem(idx, -1)}
                        aria-label={`เลื่อนรายการที่ ${idx + 1} ขึ้น`}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => handleMoveItem(idx, 1)}
                        aria-label={`เลื่อนรายการที่ ${idx + 1} ลง`}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => handleRemoveItem(item.id)}
                        aria-label={`ลบรายการที่ ${idx + 1}`}
                        className="p-1 text-red-600 hover:text-red-700 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Collapsible Optional Mobile Device Details */}
                {isExpanded && (
                  <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        รายละเอียดเครื่องโทรศัพท์มือถือ / แท็บเล็ต (เว้นว่างได้สำหรับอุปกรณ์เสริมหรือบริการซ่อม)
                      </span>
                      <button
                        type="button"
                        onClick={() => addDeviceSlotToItem(item.id)}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        + เพิ่มหมายเลขเครื่อง (กรณีรายการเดียวมีหลายเครื่อง)
                      </button>
                    </div>

                    {(item.devices && item.devices.length > 0
                      ? item.devices
                      : [{ id: 'dev-0' }]
                    ).map((dev, devIdx) => (
                      <div
                        key={dev.id || devIdx}
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 first:border-none first:pt-0"
                      >
                        <div>
                          <label className="block text-slate-500 mb-0.5">
                            IMEI 1 (เครื่องที่ {devIdx + 1})
                          </label>
                          <input
                            type="text"
                            placeholder="เช่น 358901234567890"
                            value={dev.imei1 || ''}
                            onChange={(e) =>
                              updateDeviceField(item.id, devIdx, 'imei1', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 mb-0.5">IMEI 2 (ถ้ามี)</label>
                          <input
                            type="text"
                            placeholder="IMEI ซิม 2"
                            value={dev.imei2 || ''}
                            onChange={(e) =>
                              updateDeviceField(item.id, devIdx, 'imei2', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 mb-0.5">Serial Number (S/N)</label>
                          <input
                            type="text"
                            placeholder="หมายเลขซีเรียล"
                            value={dev.serialNumber || ''}
                            onChange={(e) =>
                              updateDeviceField(item.id, devIdx, 'serialNumber', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 mb-0.5">ยี่ห้อ / รุ่น</label>
                          <input
                            type="text"
                            placeholder="เช่น Apple iPhone 16"
                            value={dev.brand || ''}
                            onChange={(e) =>
                              updateDeviceField(item.id, devIdx, 'brand', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 mb-0.5">ความจุ / สี / สภาพ</label>
                          <input
                            type="text"
                            placeholder="256GB / Titanium / มือ 1"
                            value={dev.storageCapacity || ''}
                            onChange={(e) =>
                              updateDeviceField(item.id, devIdx, 'storageCapacity', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 mb-0.5">การรับประกัน</label>
                          <input
                            type="text"
                            placeholder="ประกันศูนย์ 1 ปี"
                            value={dev.warrantyPeriod || ''}
                            onChange={(e) =>
                              updateDeviceField(item.id, devIdx, 'warrantyPeriod', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section D & E — การชำระเงิน และ สรุปยอดเงิน */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            ส่วนที่ 4 — การชำระเงิน และหมายเหตุ (Payment & Notes)
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {PAYMENT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`py-2 px-3 rounded-lg border font-medium transition-colors whitespace-nowrap ${
                  paymentMethod === m
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                ยอดรับชำระจริง (บาท) — เว้นว่างเพื่อรับเต็มจำนวน
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder={satangToBaht(totals.grandTotalSatang).toFixed(2)}
                value={customPaidBahtStr}
                onChange={(e) => setCustomPaidBahtStr(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                ยอดค้างชำระ (Outstanding)
              </label>
              <input
                type="text"
                disabled
                value={`฿${formatSatang(outstandingSatang)}`}
                className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-100 dark:bg-slate-800 tabular-nums"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              หมายเหตุท้ายเอกสาร (ไม่บังคับ)
            </label>
            <input
              type="text"
              placeholder="เช่น แถมฟิล์มกระจกฟรี / รับประกันร้าน 30 วัน"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>
        </section>

        {/* Section E — สรุปยอดเงิน */}
        <section className="lg:col-span-6 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col justify-between space-y-4">
          <div className="space-y-2.5 text-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ส่วนที่ 5 — สรุปยอดเงินและภาษีมูลค่าเพิ่ม (Financial Summary)
            </h2>

            <div className="flex justify-between">
              <span className="text-slate-500">รวมเป็นเงินก่อนส่วนลด (Subtotal):</span>
              <span className="font-mono font-semibold tabular-nums">
                ฿{formatSatang(totals.subtotalSatang)}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">ส่วนลดท้ายบิลเพิ่มเติม (บาท):</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={documentDiscountBahtStr}
                onChange={(e) => setDocumentDiscountBahtStr(e.target.value)}
                className="w-28 px-2.5 py-1 text-right font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500">มูลค่าสินค้า/บริการคิดภาษี (Tax Base):</span>
              <span className="font-mono font-semibold tabular-nums">
                ฿{formatSatang(totals.totalBeforeVatSatang)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500">
                ภาษีมูลค่าเพิ่ม (VAT {settings.isVatRegistered ? settings.defaultVatRate : 0}%):
              </span>
              <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                ฿{formatSatang(totals.vatAmountSatang)}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                จำนวนเงินรวมทั้งสิ้น (Grand Total):
              </span>
              <span className="text-2xl font-bold font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                ฿{formatSatang(totals.grandTotalSatang)}
              </span>
            </div>

            <div className="p-2.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
              <span className="text-slate-500">ตัวอักษร: </span>
              <strong className="text-slate-900 dark:text-slate-100">
                ({totals.thaiAmountInWords})
              </strong>
            </div>
          </div>

          {/* Section F — Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleSaveAsDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              บันทึกฉบับร่าง
            </button>

            <button
              type="button"
              onClick={handlePreviewDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              ดูตัวอย่าง A4
            </button>

            <button
              type="button"
              onClick={() => handleIssue(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              ออกเอกสาร
            </button>

            <button
              type="button"
              onClick={() => handleIssue(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              บันทึกและพิมพ์ / PDF
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
