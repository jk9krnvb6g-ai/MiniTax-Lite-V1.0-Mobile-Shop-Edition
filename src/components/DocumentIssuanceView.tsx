import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Download,
  Search,
  AlertCircle,
  FilePlus2,
  Loader2,
  Edit3,
  X,
  AlertTriangle,
  Settings2,
  Check,
} from 'lucide-react';
import {
  BranchType,
  Customer,
  CustomerType,
  DeviceIdentifier,
  DocumentEditOptions,
  DocumentItemInput,
  DocumentType,
  FinancialDocument,
  MasterSuggestion,
  PaymentMethod,
  PricingMode,
  ProductCategory,
  ReplaceDocumentOptions,
  SaveSuggestionInput,
  ShopSettings,
  SuggestionMutationResult,
  TaxTreatment,
} from '../types/minitax';
import { EditableCombobox } from './EditableCombobox';
import { ThaiDatePicker } from './ui/ThaiDatePicker';
import { isValidIsoDate, validateThaiDate } from '../utils/thaiDate';
import { findDuplicateCustomers } from '../utils/masterData';
import { buildDocumentSnapshotDiff } from '../utils/documentAudit';
import {
  bahtToSatang,
  calculateDocumentTotals,
  formatSatang,
  hasDisallowedWholeBahtChars,
  isValidThaiTaxIdFormat,
  normalizeTaxIdDigits,
  sanitizePhoneInput,
  sanitizeTaxIdInput,
  sanitizeWholeBahtDiscountInput,
  satangToBaht,
  validateDocumentForIssuance,
  validateFinalBillDiscount,
} from '../utils/finance';
import {
  buildIssuanceConfirmationSummary,
  buildIssuanceSuccessNotification,
  createCleanIssuanceFormState,
  executeSaveAndPrintPipeline,
  getTodayLocalIsoDate,
  IssuanceConfirmationSummary,
  IssuancePipelineStage,
} from '../utils/issuanceWorkflow';
import { IssueConfirmationDialog } from './ConfirmationDialog';
import { ToastVariant } from './ToastNotification';

const LAST_DOC_TYPE_STORAGE_KEY = 'MINITAX_LAST_ELIGIBLE_DOC_TYPE';

const COMMON_DOCUMENT_TYPES: Array<{
  type: DocumentType;
  label: string;
  requiresVat: boolean;
}> = [
  {
    type: 'TR',
    label: 'ใบกำกับภาษี / ใบเสร็จรับเงิน',
    requiresVat: true,
  },
  {
    type: 'TAX',
    label: 'ใบกำกับภาษีเต็มรูปแบบ',
    requiresVat: true,
  },
  {
    type: 'STAX',
    label: 'ใบกำกับภาษีอย่างย่อ',
    requiresVat: true,
  },
  {
    type: 'REC',
    label: 'ใบเสร็จรับเงิน',
    requiresVat: false,
  },
];

const COMMON_PAYMENT_METHODS: Array<{ label: string; value: PaymentMethod }> = [
  { label: 'เงินสด', value: 'เงินสด' },
  { label: 'เงินโอน', value: 'โอนเงิน' },
  { label: 'บัตรเครดิต', value: 'บัตรเครดิต' },
  { label: 'อื่น ๆ', value: 'อื่น ๆ' },
];

const PIPELINE_STAGE_LABELS_TH: Record<IssuancePipelineStage, string> = {
  SAVING: 'กำลังบันทึกเอกสารลงฐานข้อมูล...',
  VERIFYING: 'กำลังตรวจสอบความสมบูรณ์ของข้อมูลที่บันทึก...',
  GENERATING_PDF: 'กำลังสร้างไฟล์เอกสาร PDF...',
  PRINTING: 'กำลังเตรียมพิมพ์เอกสาร...',
};

export type RelatedDocumentMode =
  | 'FOLLOW_UP_RECEIPT'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'REPLACE_STAX_WITH_TAX'
  | 'COPY_AS_NEW'
  | 'EDIT_DRAFT'
  | 'EDIT_ISSUED_CORRECTION';

interface DocumentIssuanceViewProps {
  settings: ShopSettings;
  customers: Customer[];
  masterSuggestions?: MasterSuggestion[];
  existingDocuments: FinancialDocument[];
  initialRelationContext?: {
    mode: RelatedDocumentMode;
    sourceDocument: FinancialDocument;
  } | null;
  onClearRelationContext?: () => void;
  onSaveCustomer: (
    cust: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<Customer> | Customer;
  onDeleteCustomer?: (
    customerId: string
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onSaveSuggestion?: (
    input: SaveSuggestionInput
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onRenameSuggestion?: (
    id: string,
    newValue: string,
    parentBrand?: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onDeleteSuggestion?: (
    id: string
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeSuggestions?: (
    sourceId: string,
    targetId: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onSaveDraft: (doc: FinancialDocument, options?: DocumentEditOptions) => FinancialDocument;
  onIssueDocument: (
    doc: Omit<FinancialDocument, 'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'>,
    options?: ReplaceDocumentOptions
  ) => Promise<FinancialDocument> | FinancialDocument;
  onVerifyDocumentSaved?: (saved: FinancialDocument) => Promise<boolean> | boolean;
  onPrintDocument?: (doc: FinancialDocument) => Promise<{ ok: boolean; error?: string }>;
  onPreviewDocument: (doc: FinancialDocument) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onShowToast?: (
    toast: { variant: ToastVariant; title: string; description?: string },
    autoCloseMs?: number
  ) => string;
  onUpdateToast?: (
    id: string,
    patch: { variant: ToastVariant; title: string; description?: string },
    autoCloseMs?: number
  ) => void;
  onDismissToast?: (id: string) => void;
}

export const DocumentIssuanceView: React.FC<DocumentIssuanceViewProps> = ({
  settings,
  customers,
  masterSuggestions = [],
  existingDocuments,
  initialRelationContext,
  onClearRelationContext,
  onSaveCustomer,
  onDeleteCustomer,
  onSaveSuggestion,
  onRenameSuggestion,
  onDeleteSuggestion,
  onMergeSuggestions,
  onSaveDraft,
  onIssueDocument,
  onVerifyDocumentSaved,
  onPrintDocument,
  onPreviewDocument,
  onDirtyChange,
  onShowToast,
  onUpdateToast,
  onDismissToast,
}) => {
  // Determine eligible common document types for this shop
  const eligibleCommonDocTypes = useMemo(() => {
    return COMMON_DOCUMENT_TYPES.filter((dt) => {
      if (dt.requiresVat && !settings.isVatRegistered) return false;
      if (dt.type === 'STAX' && !settings.canIssueAbbreviatedTaxInvoice) return false;
      return true;
    });
  }, [settings.isVatRegistered, settings.canIssueAbbreviatedTaxInvoice]);

  const resolveInitialDocType = (): DocumentType => {
    if (
      initialRelationContext?.mode === 'COPY_AS_NEW' ||
      initialRelationContext?.mode === 'EDIT_DRAFT' ||
      initialRelationContext?.mode === 'EDIT_ISSUED_CORRECTION'
    ) {
      return initialRelationContext.sourceDocument.documentType;
    }
    if (initialRelationContext?.mode === 'CREDIT_NOTE') return 'CN';
    if (initialRelationContext?.mode === 'DEBIT_NOTE') return 'DN';
    if (initialRelationContext?.mode === 'FOLLOW_UP_RECEIPT') return 'REC';
    if (initialRelationContext?.mode === 'REPLACE_STAX_WITH_TAX') return 'TAX';
    if (!settings.isVatRegistered) return 'REC';

    const remembered = localStorage.getItem(LAST_DOC_TYPE_STORAGE_KEY) as DocumentType | null;
    if (
      remembered &&
      eligibleCommonDocTypes.some((d) => d.type === remembered)
    ) {
      return remembered;
    }
    return 'TR';
  };

  const [documentType, setDocumentType] = useState<DocumentType>(resolveInitialDocType);
  const [issueDate, setIssueDate] = useState<string>(() => getTodayLocalIsoDate());
  const [pricingMode, setPricingMode] = useState<PricingMode>(
    initialRelationContext?.sourceDocument.pricingMode || settings.defaultPricingMode
  );

  // Remember last used common document type
  useEffect(() => {
    if (['TR', 'TAX', 'STAX', 'REC'].includes(documentType)) {
      localStorage.setItem(LAST_DOC_TYPE_STORAGE_KEY, documentType);
    }
  }, [documentType]);

  // Customer search & fields
  const srcBuyer = initialRelationContext?.sourceDocument.buyerSnapshot;
  const [customerSearchText, setCustomerSearchText] = useState('');
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);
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
  const isCopyAsNew = initialRelationContext?.mode === 'COPY_AS_NEW';
  const isEditDraft = initialRelationContext?.mode === 'EDIT_DRAFT';
  const isEditIssuedCorrection = initialRelationContext?.mode === 'EDIT_ISSUED_CORRECTION';
  const [correctionAction, setCorrectionAction] = useState<'REPLACE' | 'CREDIT_NOTE' | 'DEBIT_NOTE'>('REPLACE');
  const [editDiffModal, setEditDiffModal] = useState<{
    kind: 'DRAFT' | 'ISSUED_CORRECTION';
    reason: string;
    openPrintAfter?: boolean;
  } | null>(null);
  const [contractNumber, setContractNumber] = useState<string>(
    isCopyAsNew ? '' : initialRelationContext?.sourceDocument.contractNumber || ''
  );
  const [saveCustomerToMaster, setSaveCustomerToMaster] = useState<boolean>(false);
  const [showOptionalStaxCustomer, setShowOptionalStaxCustomer] = useState<boolean>(false);

  // Inline customer management modals in search dropdown
  const [editingMasterCustomer, setEditingMasterCustomer] = useState<Customer | null>(null);
  const [editCustForm, setEditCustForm] = useState<{
    customerType: CustomerType;
    name: string;
    companyName: string;
    taxId: string;
    branchType: BranchType;
    branchCode: string;
    address: string;
    phone: string;
  } | null>(null);
  const [editCustError, setEditCustError] = useState('');
  const [deletingMasterCustomer, setDeletingMasterCustomer] = useState<Customer | null>(null);

  // Inline product suggestion manager modal (Section 3 — "จัดการรายการ")
  const [showProductManagerModal, setShowProductManagerModal] = useState(false);
  const [pmSearch, setPmSearch] = useState('');
  const [pmNewName, setPmNewName] = useState('');
  const [pmEditingId, setPmEditingId] = useState<string | null>(null);
  const [pmEditingValue, setPmEditingValue] = useState('');
  const [pmDeletingId, setPmDeletingId] = useState<string | null>(null);
  const [pmFeedback, setPmFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Reference document state (for CN, DN, Follow-up REC, or STAX replacement created from History)
  const [referenceDocId, setReferenceDocId] = useState<string>(
    isCopyAsNew || isEditDraft ? '' : initialRelationContext?.sourceDocument.id || ''
  );
  const [referenceDocNumber, setReferenceDocNumber] = useState<string>(
    isCopyAsNew || isEditDraft ? '' : initialRelationContext?.sourceDocument.documentNumber || ''
  );
  const [referenceDocDate, setReferenceDocDate] = useState<string>(
    isCopyAsNew || isEditDraft ? '' : initialRelationContext?.sourceDocument.issueDate || ''
  );
  const [adjustmentReason, setAdjustmentReason] = useState<string>(
    initialRelationContext?.mode === 'CREDIT_NOTE'
      ? 'รับคืนสินค้าหรือลดราคาเนื่องจากสินค้าชำรุด/ไม่ตรงตามข้อตกลง'
      : initialRelationContext?.mode === 'DEBIT_NOTE'
      ? 'คิดมูลค่าสินค้าหรือบริการเพิ่มเติมจากใบกำกับภาษีเดิม'
      : ''
  );
  const [isFollowUpReceiptForExistingSale, setIsFollowUpReceiptForExistingSale] = useState<boolean>(
    initialRelationContext?.mode === 'FOLLOW_UP_RECEIPT'
  );

  // Product items
  const createDefaultItem = (): DocumentItemInput => ({
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    category: 'โทรศัพท์มือถือ',
    description: '',
    unit: 'เครื่อง',
    quantity: 1,
    unitPriceSatang: 0,
    discountSatang: 0,
    taxTreatment: settings.isVatRegistered ? 'STANDARD' : 'EXEMPT',
    vatRate: settings.isVatRegistered ? settings.defaultVatRate : 0,
    devices: [],
  });

  const [items, setItems] = useState<DocumentItemInput[]>(() => {
    if (initialRelationContext?.sourceDocument) {
      const copying = initialRelationContext.mode === 'COPY_AS_NEW';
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
        devices: it.devices
          ? it.devices.map((d, idx) =>
              copying
                ? {
                    // Copy specs ONLY — strictly clear IMEI 1, IMEI 2, Serial Number, and dates!
                    id: `dev-copy-${Date.now()}-${idx}`,
                    brand: d.brand,
                    model: d.model,
                    ram: d.ram,
                    storageCapacity: d.storageCapacity,
                    color: d.color,
                    condition: d.condition,
                    warrantyPeriod: d.warrantyPeriod,
                    imei1: '',
                    imei2: '',
                    serialNumber: '',
                    warrantyExpireDate: '',
                    notes: '',
                  }
                : { ...d }
            )
          : [],
      }));
    }
    return [createDefaultItem()];
  });

  // Track which item rows have "รายละเอียดสินค้าเพิ่มเติม" expanded (collapsed by default per Section 9)
  const [expandedDeviceItemIds, setExpandedDeviceItemIds] = useState<Record<string, boolean>>({});

  // Payment & VAT state
  const [documentDiscountBahtStr, setDocumentDiscountBahtStr] = useState<string>(() => {
    if (
      (isEditDraft || isEditIssuedCorrection) &&
      initialRelationContext?.sourceDocument.documentDiscountSatang
    ) {
      return String(Math.round(initialRelationContext.sourceDocument.documentDiscountSatang / 100));
    }
    return '0';
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    (isEditDraft || isEditIssuedCorrection) && initialRelationContext?.sourceDocument.paymentMethod
      ? initialRelationContext.sourceDocument.paymentMethod
      : 'เงินสด'
  );
  const [isUnpaidOrPartial, setIsUnpaidOrPartial] = useState<boolean>(
    Boolean(
      (isEditDraft || isEditIssuedCorrection) &&
        initialRelationContext?.sourceDocument.outstandingSatang &&
        initialRelationContext.sourceDocument.outstandingSatang > 0
    )
  );
  const [customPaidBahtStr, setCustomPaidBahtStr] = useState<string>(() => {
    if (
      (isEditDraft || isEditIssuedCorrection) &&
      initialRelationContext?.sourceDocument.outstandingSatang &&
      initialRelationContext.sourceDocument.outstandingSatang > 0
    ) {
      return String((initialRelationContext.sourceDocument.paidAmountSatang || 0) / 100);
    }
    return '';
  });
  const [showAdvancedPaymentAndVat, setShowAdvancedPaymentAndVat] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>(
    isEditDraft || isEditIssuedCorrection ? initialRelationContext?.sourceDocument.notes || '' : ''
  );

  // Submission & validation states
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [invalidFieldIds, setInvalidFieldIds] = useState<Record<string, boolean>>({});
  const [draftStatusMsg, setDraftStatusMsg] = useState<string | null>(null);
  const [issuedSuccessDoc, setIssuedSuccessDoc] = useState<FinancialDocument | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submissionStageLabel, setSubmissionStageLabel] = useState<string>('');
  const submittingMutexRef = useRef<boolean>(false);
  const validationToastIdRef = useRef<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    openPrintAfter: boolean;
    summary: IssuanceConfirmationSummary;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );

  // Track unsaved changes so App navigation asks before discarding edits
  const hasUnsavedChanges = useMemo(() => {
    const hasBuyerInput = Boolean(
      customerSearchText.trim() ||
        buyerName.trim() ||
        buyerAddress.trim() ||
        buyerTaxId.trim() ||
        buyerPhone.trim() ||
        contractNumber.trim() ||
        notes.trim()
    );
    const hasItemInput =
      items.length > 1 ||
      items.some(
        (it) =>
          Boolean(it.description.trim()) ||
          it.unitPriceSatang > 0 ||
          it.discountSatang > 0 ||
          it.quantity !== 1 ||
          (it.devices &&
            it.devices.some(
              (d) =>
                Boolean(d.imei1?.trim()) ||
                Boolean(d.imei2?.trim()) ||
                Boolean(d.serialNumber?.trim()) ||
                Boolean(d.brand?.trim()) ||
                Boolean(d.model?.trim()) ||
                Boolean(d.notes?.trim())
            ))
      );
    const hasPaymentInput =
      paymentMethod !== 'เงินสด' ||
      isUnpaidOrPartial ||
      customPaidBahtStr.trim() !== '' ||
      (documentDiscountBahtStr.trim() !== '' && Number(documentDiscountBahtStr) > 0);
    return hasBuyerInput || hasItemInput || hasPaymentInput;
  }, [
    customerSearchText,
    buyerName,
    buyerAddress,
    buyerTaxId,
    buyerPhone,
    contractNumber,
    notes,
    items,
    paymentMethod,
    isUnpaidOrPartial,
    customPaidBahtStr,
    documentDiscountBahtStr,
  ]);

  useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges);
  }, [hasUnsavedChanges, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const clearFieldInvalid = (fieldId: string) => {
    setInvalidFieldIds((prev) => {
      if (!prev[fieldId]) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  const focusAndScrollToField = (fieldId: string) => {
    requestAnimationFrame(() => {
      const targetEl = document.getElementById(fieldId);
      if (!targetEl) return;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const focusable =
        typeof (targetEl as HTMLInputElement).focus === 'function' &&
        ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(targetEl.tagName)
          ? targetEl
          : (targetEl.querySelector('input, select, textarea, button') as HTMLElement | null);
      if (focusable && typeof focusable.focus === 'function') {
        try {
          focusable.focus({ preventScroll: true });
        } catch {
          focusable.focus();
        }
      }
    });
  };

  // Search existing customers by Name, Telephone number, or Tax ID (Section 8)
  const matchingCustomers = useMemo(() => {
    const q = customerSearchText.trim().toLowerCase();
    if (!q) return customers.slice(0, 6);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.companyName && c.companyName.toLowerCase().includes(q)) ||
          (c.phone && c.phone.toLowerCase().includes(q)) ||
          (c.taxId && c.taxId.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [customers, customerSearchText]);

  // Real-time duplicate detection when saving customer to master list
  const potentialDuplicateCustomers = useMemo(() => {
    if (!saveCustomerToMaster || !buyerName.trim()) return [];
    return findDuplicateCustomers(customers, {
      id: selectedCustomerId || undefined,
      name: buyerName.trim(),
      companyName: customerType === 'ORGANIZATION' ? buyerName.trim() : undefined,
      taxId: buyerTaxId.trim() || undefined,
      branchType: buyerBranchType,
      branchCode: buyerBranchType === 'HEAD_OFFICE' ? '00000' : buyerBranchCode.trim(),
      address: buyerAddress.trim() || undefined,
      phone: buyerPhone.trim() || undefined,
    });
  }, [
    saveCustomerToMaster,
    selectedCustomerId,
    customers,
    customerType,
    buyerName,
    buyerTaxId,
    buyerBranchType,
    buyerBranchCode,
    buyerAddress,
    buyerPhone,
  ]);

  // Active product name quick-reuse chips strictly from masterSuggestions (never resurrect deleted names from document history)
  const previousDescriptions = useMemo(() => {
    const seen = new Set<string>();
    const active: Array<{
      id: string;
      description: string;
      category: ProductCategory;
      unitPriceSatang: number;
    }> = [];
    const sorted = masterSuggestions
      .filter((s) => s.category === 'PRODUCT_NAME' && s.value.trim().length > 0)
      .slice()
      .sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0));

    for (const s of sorted) {
      const key = s.value.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      // Optionally look up last price for convenience, without ever resurrecting deleted names
      let lastCategory: ProductCategory = 'โทรศัพท์มือถือ';
      let lastPrice = 0;
      for (let i = existingDocuments.length - 1; i >= 0; i--) {
        const match = existingDocuments[i].items.find(
          (it) => it.description.trim().toLowerCase() === key
        );
        if (match) {
          lastCategory = match.category;
          lastPrice = match.unitPriceSatang;
          break;
        }
      }
      active.push({
        id: s.id,
        description: s.value,
        category: lastCategory,
        unitPriceSatang: lastPrice,
      });
    }
    return active;
  }, [masterSuggestions, existingDocuments]);

  const managedProductSuggestions = useMemo(() => {
    const q = pmSearch.trim().toLowerCase();
    return masterSuggestions
      .filter((s) => s.category === 'PRODUCT_NAME')
      .filter((s) => (!q ? true : s.value.toLowerCase().includes(q)))
      .slice()
      .sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0) || a.value.localeCompare(b.value, 'th'));
  }, [masterSuggestions, pmSearch]);

  const [discountInputNotice, setDiscountInputNotice] = useState<string | null>(null);
  const [phoneInputNotice, setPhoneInputNotice] = useState<string | null>(null);

  const discountableSubtotalSatang = useMemo(
    () =>
      items.reduce((acc, it) => {
        const qty = Math.max(0, Number(it.quantity) || 0);
        const unitPrice = Math.max(0, Math.round(it.unitPriceSatang || 0));
        const gross = Math.round(qty * unitPrice);
        const itemDisc = Math.min(gross, Math.max(0, Math.round(it.discountSatang || 0)));
        return acc + Math.max(0, gross - itemDisc);
      }, 0),
    [items]
  );

  const discountValidation = useMemo(
    () =>
      validateFinalBillDiscount({
        rawInput: documentDiscountBahtStr,
        maxDiscountableSatang: discountableSubtotalSatang,
      }),
    [documentDiscountBahtStr, discountableSubtotalSatang]
  );

  const docDiscountSatang = discountValidation.valid ? discountValidation.discountSatang : 0;
  const totals = useMemo(
    () => calculateDocumentTotals(items, pricingMode, docDiscountSatang),
    [items, pricingMode, docDiscountSatang]
  );

  const paidAmountSatang = useMemo(() => {
    if (paymentMethod === 'ขายเชื่อ' || paymentMethod === 'ยังไม่ระบุ') return 0;
    if (isUnpaidOrPartial && customPaidBahtStr.trim() !== '') {
      return Math.min(totals.grandTotalSatang, Math.max(0, bahtToSatang(customPaidBahtStr)));
    }
    if (isUnpaidOrPartial && customPaidBahtStr.trim() === '') {
      return 0;
    }
    return totals.grandTotalSatang;
  }, [paymentMethod, isUnpaidOrPartial, customPaidBahtStr, totals.grandTotalSatang]);

  const outstandingSatang = Math.max(0, totals.grandTotalSatang - paidAmountSatang);
  const requiresFullBuyerInfo = ['TAX', 'TR', 'CN', 'DN'].includes(documentType);

  const handleApplyCustomer = (found: Customer) => {
    setSelectedCustomerId(found.id);
    setCustomerType(found.customerType);
    setBuyerName(found.companyName || found.name);
    setBuyerTaxId(sanitizeTaxIdInput(found.taxId || ''));
    setBuyerAddress(found.address || '');
    setBuyerBranchType(found.branchType);
    setBuyerBranchCode(found.branchCode || '00000');
    setBuyerPhone(sanitizePhoneInput(found.phone || ''));
    setPhoneInputNotice(null);
    setCustomerSearchText(found.companyName || found.name);
    setShowCustomerSuggestions(false);
  };

  const handleAddItem = () => {
    const newId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev,
      {
        id: newId,
        category: 'โทรศัพท์มือถือ',
        description: '',
        unit: 'เครื่อง',
        quantity: 1,
        unitPriceSatang: 0,
        discountSatang: 0,
        taxTreatment: settings.isVatRegistered ? 'STANDARD' : 'EXEMPT',
        vatRate: settings.isVatRegistered ? settings.defaultVatRate : 0,
        devices: [],
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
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

  const toggleExpandItemDetails = (itemId: string) => {
    setExpandedDeviceItemIds((prev) => {
      const nextOpen = !prev[itemId];
      if (nextOpen) {
        // Ensure at least 1 device slot exists when expanded
        setItems((currItems) =>
          currItems.map((it) => {
            if (it.id !== itemId || (it.devices && it.devices.length > 0)) return it;
            return {
              ...it,
              devices: [
                {
                  id: `dev-${Date.now()}`,
                  condition: 'NEW',
                  warrantyPeriod: 'ประกันศูนย์ 1 ปี',
                },
              ],
            };
          })
        );
      }
      return { ...prev, [itemId]: nextOpen };
    });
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
          nextDevices[deviceIndex] = {
            id: `dev-${Date.now()}-${deviceIndex}`,
            condition: 'NEW',
          };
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
                  id: `dev-${Date.now()}-${(it.devices || []).length + 1}`,
                  condition: 'NEW',
                  warrantyPeriod: 'ประกันศูนย์ 1 ปี',
                },
              ],
            }
          : it
      )
    );
  };

  const removeDeviceSlotFromItem = (itemId: string, deviceIndex: number) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const next = (it.devices || []).filter((_, idx) => idx !== deviceIndex);
        return { ...it, devices: next };
      })
    );
  };

  const buildDocumentPayload = (): Omit<
    FinancialDocument,
    'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
  > => {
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

    // Filter out completely empty device slots so we only persist device info when filled
    const cleanedItems = totals.items.map((it) => ({
      ...it,
      devices: (it.devices || []).filter(
        (d) =>
          (d.imei1 && d.imei1.trim()) ||
          (d.imei2 && d.imei2.trim()) ||
          (d.serialNumber && d.serialNumber.trim()) ||
          (d.brand && d.brand.trim()) ||
          (d.model && d.model.trim()) ||
          (d.notes && d.notes.trim())
      ),
    }));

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
            ? 'ลูกค้าทั่วไป'
            : ''),
        companyName: customerType === 'ORGANIZATION' ? buyerName.trim() : undefined,
        taxId: normalizeTaxIdDigits(buyerTaxId) || undefined,
        address: buyerAddress.trim() || undefined,
        branchType: buyerBranchType,
        branchCode: buyerBranchType === 'HEAD_OFFICE' ? '00000' : buyerBranchCode.trim(),
        phone: sanitizePhoneInput(buyerPhone) || undefined,
      },
      contractNumber: contractNumber.trim() ? contractNumber.trim() : null,
      items: cleanedItems,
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
      paymentMethod: isUnpaidOrPartial && paidAmountSatang === 0 ? 'ขายเชื่อ' : paymentMethod,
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
      templateVersion: '2.0.0',
    };
  };

  const handlePreviewDraft = () => {
    const payload = buildDocumentPayload();
    onPreviewDocument({
      ...payload,
      id: 'preview-temp',
      documentNumber: 'ตัวอย่างก่อนออกบิล',
      status: 'DRAFT',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveAsDraft = () => {
    setValidationErrors([]);
    if (isEditDraft && initialRelationContext?.sourceDocument) {
      setEditDiffModal({
        kind: 'DRAFT',
        reason: 'ปรับปรุงข้อมูลฉบับร่าง',
      });
      return;
    }
    const payload = buildDocumentPayload();
    const saved = onSaveDraft({
      ...payload,
      id: `draft-${Date.now()}`,
      documentNumber: `DRAFT-${Date.now().toString().slice(-6)}`,
      status: 'DRAFT',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setDraftStatusMsg(`บันทึกร่าง ${saved.documentNumber} เรียบร้อยแล้ว (ยังไม่ใช้เลขที่บิลจริง)`);
  };

  const commitDraftEditWithReason = (reason: string) => {
    if (!initialRelationContext?.sourceDocument) return;
    const orig = initialRelationContext.sourceDocument;
    const payload = buildDocumentPayload();
    const saved = onSaveDraft(
      {
        ...payload,
        id: orig.id,
        documentNumber: orig.documentNumber,
        transactionId: orig.transactionId,
        status: 'DRAFT',
        createdAt: orig.createdAt,
        updatedAt: new Date().toISOString(),
      },
      { editReason: reason.trim() }
    );
    setEditDiffModal(null);
    setDraftStatusMsg(`แก้ไขฉบับร่าง ${saved.documentNumber} เรียบร้อยแล้ว`);
  };

  const handleRequestIssue = (openPrintAfter = false) => {
    if (submittingMutexRef.current || isSubmitting) return;
    setValidationErrors([]);
    setInvalidFieldIds({});
    setDraftStatusMsg(null);

    const issueDateErr = validateThaiDate(issueDate, { required: true, label: 'วันที่ออกเอกสาร' });
    if (issueDateErr || !isValidIsoDate(issueDate)) {
      const msg = issueDateErr || 'วันที่ออกเอกสารไม่ถูกต้อง กรุณาเลือกหรือกรอกในรูปแบบ วว/ดด/พ.ศ.';
      setValidationErrors([msg]);
      setInvalidFieldIds({ 'issue-date-input': true });
      if (onShowToast) {
        validationToastIdRef.current = onShowToast({
          variant: 'warning',
          title: 'วันที่ออกเอกสารไม่ถูกต้อง',
          description: msg,
        });
      }
      focusAndScrollToField('issue-date-input');
      return;
    }

    const effectivePaymentMethod =
      isUnpaidOrPartial && paidAmountSatang === 0 ? 'ขายเชื่อ' : paymentMethod;

    const validation = validateDocumentForIssuance({
      documentType,
      settings,
      buyerName,
      buyerAddress,
      buyerTaxId,
      buyerPhone,
      items,
      documentDiscountBahtStr,
      discountableSubtotalSatang,
      paymentMethod: effectivePaymentMethod,
      paidAmountSatang,
      grandTotalSatang: totals.grandTotalSatang,
      referenceDocumentNumber: referenceDocNumber,
      adjustmentReason,
    });

    if (!validation.valid) {
      setValidationErrors(validation.errors);
      const invalidMap: Record<string, boolean> = {};
      validation.fieldIssues.forEach((issue) => {
        invalidMap[issue.fieldId] = true;
      });
      setInvalidFieldIds(invalidMap);

      const firstIssue = validation.fieldIssues[0];
      const fieldNames = Array.from(
        new Set(validation.fieldIssues.map((issue) => issue.fieldLabelTh))
      );
      if (validationToastIdRef.current) {
        onDismissToast?.(validationToastIdRef.current);
      }
      if (onShowToast) {
        validationToastIdRef.current = onShowToast({
          variant: 'warning',
          title: `กรุณากรอกข้อมูลให้ครบถ้วน (${fieldNames.join(', ')})`,
          description: firstIssue?.message,
        });
      }
      if (firstIssue) {
        focusAndScrollToField(firstIssue.fieldId);
      }
      return;
    }

    if (validationToastIdRef.current) {
      onDismissToast?.(validationToastIdRef.current);
      validationToastIdRef.current = null;
    }

    const summary = buildIssuanceConfirmationSummary({
      documentType,
      buyerName,
      contractNumber,
      itemCount: items.length,
      beforeVatSatang: totals.totalBeforeVatSatang,
      vatSatang: totals.vatAmountSatang,
      grandTotalSatang: totals.grandTotalSatang,
      paymentMethod: effectivePaymentMethod,
      paidAmountSatang,
    });

    setPendingConfirmation({
      openPrintAfter,
      summary,
    });
  };

  const handleConfirmIssue = async (override?: {
    reasonOverride?: string;
    openPrintAfterOverride?: boolean;
  }) => {
    const hasOverride = override !== undefined;
    if (submittingMutexRef.current || isSubmitting || (!pendingConfirmation && !hasOverride)) return;

    const openPrintAfter = hasOverride
      ? Boolean(override.openPrintAfterOverride)
      : Boolean(pendingConfirmation?.openPrintAfter);
    submittingMutexRef.current = true;
    setIsSubmitting(true);
    setSubmissionStageLabel(PIPELINE_STAGE_LABELS_TH.SAVING);

    const toastId = onShowToast?.({
      variant: 'loading',
      title: openPrintAfter
        ? 'กำลังบันทึกและเตรียมพิมพ์เอกสาร...'
        : 'กำลังบันทึกและออกเอกสาร...',
      description: 'กรุณารอสักครู่ อย่าปิดหน้าต่างนี้',
    });

    try {
      const result = await executeSaveAndPrintPipeline({
        shouldPrint: openPrintAfter,
        onStageChange: (stage) => {
          const stageMsg = PIPELINE_STAGE_LABELS_TH[stage];
          setSubmissionStageLabel(stageMsg);
          if (toastId) {
            onUpdateToast?.(toastId, {
              variant: 'loading',
              title: stageMsg,
            });
          }
        },
        saveDocument: async () => {
          if (saveCustomerToMaster && buyerName.trim()) {
            // Avoid silently inserting duplicate customers; update only if explicitly matched via selectedCustomerId
            const dups = findDuplicateCustomers(customers, {
              id: selectedCustomerId || undefined,
              name: buyerName.trim(),
              companyName: customerType === 'ORGANIZATION' ? buyerName.trim() : undefined,
              taxId: normalizeTaxIdDigits(buyerTaxId) || undefined,
              branchType: buyerBranchType,
              branchCode:
                buyerBranchType === 'HEAD_OFFICE' ? '00000' : buyerBranchCode.trim(),
              address: buyerAddress.trim() || undefined,
              phone: sanitizePhoneInput(buyerPhone) || undefined,
            });
            if (dups.length === 0) {
              await onSaveCustomer({
                id: selectedCustomerId || undefined,
                customerType,
                name: buyerName.trim(),
                companyName: customerType === 'ORGANIZATION' ? buyerName.trim() : undefined,
                taxId: normalizeTaxIdDigits(buyerTaxId) || undefined,
                address: buyerAddress.trim() || undefined,
                branchType: buyerBranchType,
                branchCode:
                  buyerBranchType === 'HEAD_OFFICE' ? '00000' : buyerBranchCode.trim(),
                phone: sanitizePhoneInput(buyerPhone) || undefined,
              });
            }
          }
          const payload = buildDocumentPayload();
          if (isEditIssuedCorrection && initialRelationContext?.sourceDocument) {
            const orig = initialRelationContext.sourceDocument;
            const reasonText =
              override?.reasonOverride?.trim() ||
              editDiffModal?.reason?.trim() ||
              adjustmentReason.trim() ||
              'ออกเอกสารแก้ไข/ทดแทน';
            if (correctionAction === 'CREDIT_NOTE') {
              return await onIssueDocument({
                ...payload,
                documentType: 'CN',
                referenceDocumentId: orig.id,
                referenceDocumentNumber: orig.documentNumber,
                referenceDocumentDate: orig.issueDate,
                adjustmentReason: reasonText,
                originalAmountSatang: orig.grandTotalSatang,
              });
            }
            if (correctionAction === 'DEBIT_NOTE') {
              return await onIssueDocument({
                ...payload,
                documentType: 'DN',
                referenceDocumentId: orig.id,
                referenceDocumentNumber: orig.documentNumber,
                referenceDocumentDate: orig.issueDate,
                adjustmentReason: reasonText,
                originalAmountSatang: orig.grandTotalSatang,
              });
            }
            return await onIssueDocument(
              {
                ...payload,
                referenceDocumentId: orig.id,
                referenceDocumentNumber: orig.documentNumber,
                referenceDocumentDate: orig.issueDate,
                adjustmentReason: reasonText,
                originalAmountSatang: orig.grandTotalSatang,
              },
              {
                replaceOriginalDocumentId: orig.id,
                replacementReason: reasonText,
              }
            );
          }
          return await onIssueDocument(payload);
        },
        verifySaved: async (saved) => {
          if (onVerifyDocumentSaved) {
            return await onVerifyDocumentSaved(saved);
          }
          return Boolean(saved.id && saved.documentNumber);
        },
        generatePdf: async (saved) => {
          const { generateDocumentPdfBytes } = await import('../utils/pdfEngine');
          return await generateDocumentPdfBytes(saved, settings, 'ORIGINAL');
        },
        invokePrint: async (saved) => {
          if (onPrintDocument) {
            return await onPrintDocument(saved);
          }
          onPreviewDocument(saved);
          return { ok: true };
        },
      });

      const issuedSnapshot = result.document;
      setIssuedSuccessDoc(issuedSnapshot);
      resetFormAfterSuccessfulIssuance();
      if (onClearRelationContext) onClearRelationContext();

      // Scroll top cleanly so the user immediately sees the Post-Issuance Success Card & fresh form
      requestAnimationFrame(() => {
        document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      if (result.status === 'SAVED') {
        const notif = buildIssuanceSuccessNotification(issuedSnapshot, 'SAVED');
        if (toastId) {
          onUpdateToast?.(toastId, {
            variant: 'success',
            title: notif.title,
            description: notif.description,
          });
        } else {
          onShowToast?.({
            variant: 'success',
            title: notif.title,
            description: notif.description,
          });
        }
      } else if (result.status === 'SAVED_AND_PRINTED') {
        const notif = buildIssuanceSuccessNotification(issuedSnapshot, 'SAVED_AND_PRINTED');
        if (toastId) {
          onUpdateToast?.(toastId, {
            variant: 'success',
            title: notif.title,
            description: notif.description,
          });
        } else {
          onShowToast?.({
            variant: 'success',
            title: notif.title,
            description: notif.description,
          });
        }
      } else {
        const warnTitle =
          result.warningMessage ||
          'บันทึกเอกสารสำเร็จแล้ว แต่ไม่สามารถพิมพ์ได้ กรุณาลองพิมพ์อีกครั้ง';
        const warnDesc = `เลขที่เอกสาร ${issuedSnapshot.documentNumber} · ยอดรวม ฿${formatSatang(
          issuedSnapshot.grandTotalSatang
        )} — พร้อมออกเอกสารรายการถัดไป${
          result.printErrorDetail ? ` (${result.printErrorDetail})` : ''
        }`;
        if (toastId) {
          onUpdateToast?.(toastId, {
            variant: 'warning',
            title: warnTitle,
            description: warnDesc,
          });
        } else {
          onShowToast?.({
            variant: 'warning',
            title: warnTitle,
            description: warnDesc,
          });
        }
      }
    } catch (err) {
      const errorMsg =
        err instanceof Error && err.message ? err.message : 'ไม่สามารถออกเอกสารได้';
      setValidationErrors([errorMsg]);
      if (toastId) {
        onUpdateToast?.(toastId, {
          variant: 'error',
          title: 'ไม่สามารถออกเอกสารได้',
          description: errorMsg,
        });
      } else {
        onShowToast?.({
          variant: 'error',
          title: 'ไม่สามารถออกเอกสารได้',
          description: errorMsg,
        });
      }
    } finally {
      submittingMutexRef.current = false;
      setIsSubmitting(false);
      setSubmissionStageLabel('');
      setPendingConfirmation(null);
    }
  };

  const resetFormAfterSuccessfulIssuance = () => {
    const clean = createCleanIssuanceFormState({
      settings,
      preservedDocumentType: documentType,
      preservedPricingMode: pricingMode,
    });
    setDocumentType(clean.documentType);
    setIssueDate(clean.issueDate);
    setPricingMode(clean.pricingMode);
    setDraftStatusMsg(null);
    setValidationErrors([]);
    setInvalidFieldIds({});
    setPendingConfirmation(null);
    setSelectedCustomerId(clean.selectedCustomerId);
    setCustomerSearchText(clean.customerSearchText);
    setShowCustomerSuggestions(clean.showCustomerSuggestions);
    setCustomerType(clean.customerType);
    setBuyerName(clean.buyerName);
    setBuyerTaxId(clean.buyerTaxId);
    setBuyerAddress(clean.buyerAddress);
    setBuyerBranchType(clean.buyerBranchType);
    setBuyerBranchCode(clean.buyerBranchCode);
    setBuyerPhone(clean.buyerPhone);
    setContractNumber(clean.contractNumber);
    setSaveCustomerToMaster(clean.saveCustomerToMaster);
    setShowOptionalStaxCustomer(clean.showOptionalStaxCustomer);
    setNotes(clean.notes);
    setReferenceDocId(clean.referenceDocId);
    setReferenceDocNumber(clean.referenceDocNumber);
    setReferenceDocDate(clean.referenceDocDate);
    setAdjustmentReason(clean.adjustmentReason);
    setIsFollowUpReceiptForExistingSale(clean.isFollowUpReceiptForExistingSale);
    setItems([clean.defaultItem]);
    setExpandedDeviceItemIds({});
    setDocumentDiscountBahtStr(clean.documentDiscountBahtStr);
    setPaymentMethod(clean.paymentMethod);
    setIsUnpaidOrPartial(clean.isUnpaidOrPartial);
    setCustomPaidBahtStr(clean.customPaidBahtStr);
    setShowAdvancedPaymentAndVat(clean.showAdvancedPaymentAndVat);
    setIdempotencyKey(clean.idempotencyKey);
    onDirtyChange?.(false);
  };

  return (
    <div className="space-y-5">
      {/* Safe Editing Banner for Issued Document Correction (Section 04) */}
      {isEditIssuedCorrection && initialRelationContext?.sourceDocument && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950 space-y-1">
            <div className="font-bold text-sm flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              โหมดแก้ไขเอกสารที่ออกจริงแล้ว: {initialRelationContext.sourceDocument.documentNumber}
            </div>
            <p className="text-amber-900">
              ระบบจะ <strong>ไม่เขียนทับเอกสารทางภาษีต้นฉบับ</strong> กรุณาตรวจสอบข้อมูลและเลือกกระบวนการแก้ไขที่เหมาะสมก่อนออกเอกสารใหม่
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {([
              { id: 'REPLACE', label: 'ออกเอกสารทดแทน' },
              { id: 'CREDIT_NOTE', label: 'ออกใบลดหนี้ (CN)' },
              { id: 'DEBIT_NOTE', label: 'ออกใบเพิ่มหนี้ (DN)' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCorrectionAction(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  correctionAction === opt.id
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Post-Issuance Success Card (Immutable Document Snapshot + Auto-Reset Ready State) */}
      {issuedSuccessDoc && (
        <div
          id="post-issuance-success-card"
          role="status"
          className="p-6 bg-emerald-50 dark:bg-emerald-950/50 border-2 border-emerald-500 dark:border-emerald-700 rounded-xl space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
              <div>
                <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-100">
                  ออกเอกสารสำเร็จ — เลขที่ {issuedSuccessDoc.documentNumber}
                </h2>
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  พร้อมออกเอกสารรายการถัดไป · ลูกค้า: {issuedSuccessDoc.buyerSnapshot.name || '-'}
                </p>
                <p className="text-sm text-emerald-800 dark:text-emerald-300 font-mono tabular-nums mt-0.5">
                  ยอดชำระทั้งหมด: ฿{formatSatang(issuedSuccessDoc.grandTotalSatang)} ({issuedSuccessDoc.thaiAmountInWords})
                </p>
                {issuedSuccessDoc.contractNumber && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 font-mono mt-0.5">
                    เลขที่สัญญา: {issuedSuccessDoc.contractNumber}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                id="btn-reprint-issued-doc"
                type="button"
                onClick={() => onPreviewDocument(issuedSuccessDoc)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <Printer className="w-4 h-4" />
                พิมพ์เอกสาร
              </button>

              <button
                id="btn-pdf-issued-doc"
                type="button"
                onClick={async () => {
                  try {
                    const { downloadDocumentPdfFile } = await import('../utils/pdfEngine');
                    const fileName = await downloadDocumentPdfFile(
                      issuedSuccessDoc,
                      settings,
                      'ORIGINAL'
                    );
                    onShowToast?.({
                      variant: 'success',
                      title: `สร้างไฟล์ PDF สำเร็จ (${fileName})`,
                    });
                  } catch (err) {
                    onShowToast?.({
                      variant: 'error',
                      title: 'ไม่สามารถสร้างไฟล์ PDF ได้',
                      description: err instanceof Error ? err.message : undefined,
                    });
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 rounded-lg"
              >
                <Download className="w-4 h-4" />
                PDF
              </button>

              <button
                id="btn-dismiss-success-card"
                type="button"
                onClick={() => setIssuedSuccessDoc(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <FilePlus2 className="w-4 h-4" />
                + ออกบิลถัดไป
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Validation Errors */}
      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="p-4 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-800 dark:text-red-200 space-y-1"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>กรุณาตรวจสอบข้อมูลก่อนออกเอกสาร:</span>
          </div>
          <ul className="list-disc pl-6 space-y-0.5">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {draftStatusMsg && (
        <div
          role="status"
          className="p-3.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between"
        >
          <span className="font-semibold">{draftStatusMsg}</span>
          <button
            type="button"
            onClick={() => setDraftStatusMsg(null)}
            className="underline ml-3"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Step 1: Select Document Type (Simple Dropdown per Section 7) */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-7">
            <label
              htmlFor="doc-type-select"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              1. ประเภทเอกสาร
            </label>
            {documentType === 'CN' || documentType === 'DN' ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg text-sm font-bold text-amber-900 dark:text-amber-200">
                <span>
                  {documentType === 'CN'
                    ? `ใบลดหนี้ (อ้างอิงบิล ${referenceDocNumber})`
                    : `ใบเพิ่มหนี้ (อ้างอิงบิล ${referenceDocNumber})`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDocumentType('TR');
                    setReferenceDocId('');
                    setReferenceDocNumber('');
                    if (onClearRelationContext) onClearRelationContext();
                  }}
                  className="text-xs text-blue-600 underline font-normal"
                >
                  เปลี่ยนเป็นบิลขายปกติ
                </button>
              </div>
            ) : (
              <select
                id="doc-type-select"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                className="w-full px-3.5 py-2.5 text-sm font-semibold border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                {eligibleCommonDocTypes.map((dt) => (
                  <option key={dt.type} value={dt.type}>
                    {dt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="issue-date-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              วันที่ออกเอกสาร *
            </label>
            <ThaiDatePicker
              id="issue-date-input"
              dataTestId="issue-date-input"
              value={issueDate}
              onChange={(nextIso) => {
                setIssueDate(nextIso);
                clearFieldInvalid('issue-date-input');
              }}
              required
              error={
                invalidFieldIds['issue-date-input']
                  ? 'กรุณาระบุวันที่ออกเอกสารให้ถูกต้อง'
                  : null
              }
              ariaLabel="วันที่ออกเอกสาร"
            />
          </div>
        </div>

        {/* Reference Document Banner when creating CN, DN, Follow-up REC, or STAX replacement from History */}
        {(documentType === 'CN' ||
          documentType === 'DN' ||
          referenceDocNumber !== '') && (
          <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label
                htmlFor="reference-doc-number-input"
                className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                อ้างอิงเลขที่เอกสารเดิม *
              </label>
              <input
                id="reference-doc-number-input"
                type="text"
                aria-invalid={Boolean(invalidFieldIds['reference-doc-number-input'])}
                value={referenceDocNumber}
                onChange={(e) => {
                  setReferenceDocNumber(e.target.value);
                  clearFieldInvalid('reference-doc-number-input');
                }}
                placeholder="เช่น TR-2569-000001"
                className={`w-full px-3 py-2 font-mono rounded-lg bg-white dark:bg-slate-900 border ${
                  invalidFieldIds['reference-doc-number-input']
                    ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
            </div>
            {(documentType === 'CN' || documentType === 'DN') && (
              <div>
                <label
                  htmlFor="adjustment-reason-input"
                  className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  สาเหตุการออก{documentType === 'CN' ? 'ใบลดหนี้' : 'ใบเพิ่มหนี้'} *
                </label>
                <input
                  id="adjustment-reason-input"
                  type="text"
                  aria-invalid={Boolean(invalidFieldIds['adjustment-reason-input'])}
                  value={adjustmentReason}
                  onChange={(e) => {
                    setAdjustmentReason(e.target.value);
                    clearFieldInvalid('adjustment-reason-input');
                  }}
                  placeholder="ระบุสาเหตุ เช่น รับคืนสินค้าเนื่องจากเครื่องมีปัญหา"
                  className={`w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border ${
                    invalidFieldIds['adjustment-reason-input']
                      ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Step 2: Customer Information (Section 8) */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              2. ข้อมูลลูกค้า {requiresFullBuyerInfo ? '*' : '(ไม่บังคับสำหรับบิลอย่างย่อ)'}
            </h2>
          </div>

          {!requiresFullBuyerInfo && (
            <button
              type="button"
              onClick={() => setShowOptionalStaxCustomer((s) => !s)}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              {showOptionalStaxCustomer ? 'ซ่อนข้อมูลลูกค้า' : '+ ระบุชื่อหรือเบอร์โทรลูกค้า (ไม่บังคับ)'}
            </button>
          )}
        </div>

        {/* Optional Contract Number near Customer Info (always accessible, preserves leading zeros, hidden on print if empty) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-5">
            <label
              htmlFor="contract-number-input"
              className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              เลขที่สัญญา (ไม่บังคับ)
            </label>
            <input
              id="contract-number-input"
              type="text"
              placeholder="เช่น 00012345 (เว้นว่างได้หากไม่มี)"
              value={contractNumber}
              onChange={(e) => setContractNumber(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        {(requiresFullBuyerInfo || showOptionalStaxCustomer) && (
          <div className="space-y-4">
            {/* Search existing customer by Name, Phone, or Tax ID */}
            <div className="relative">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                ค้นหาลูกค้าเดิม (ชื่อ, เบอร์โทร, หรือเลขผู้เสียภาษี)
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={customerSearchText}
                  onFocus={() => setShowCustomerSuggestions(true)}
                  onChange={(e) => {
                    setCustomerSearchText(e.target.value);
                    setShowCustomerSuggestions(true);
                  }}
                  placeholder="พิมพ์ชื่อลูกค้า เบอร์โทร หรือเลขผู้เสียภาษีเพื่อดึงข้อมูลอัตโนมัติ..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>

              {showCustomerSuggestions && matchingCustomers.length > 0 && (
                <div className="mt-1 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg max-h-60 overflow-y-auto z-20 space-y-1">
                  {matchingCustomers.map((c) => (
                    <div
                      key={c.id}
                      className="w-full px-3 py-2 text-xs hover:bg-blue-50/70 dark:hover:bg-slate-800 rounded-md flex flex-wrap items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyCustomer(c)}
                        className="flex-1 min-w-[160px] text-left"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.companyName || c.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {c.phone ? `โทร: ${c.phone} ` : ''}
                          {c.taxId ? `· เลขภาษี: ${c.taxId}` : ''}
                          {c.branchType === 'BRANCH' ? ` · สาขา ${c.branchCode || '00001'}` : ''}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApplyCustomer(c)}
                          className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold"
                        >
                          เลือกใช้
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMasterCustomer(c);
                            setEditCustForm({
                              customerType: c.customerType,
                              name: c.name || '',
                              companyName: c.companyName || '',
                              taxId: c.taxId ? sanitizeTaxIdInput(c.taxId) : '',
                              branchType: c.branchType || 'HEAD_OFFICE',
                              branchCode: c.branchCode || '00000',
                              address: c.address || '',
                              phone: c.phone || '',
                            });
                            setEditCustError('');
                          }}
                          className="px-2 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 text-[11px] inline-flex items-center gap-0.5"
                        >
                          <Edit3 className="w-3 h-3" /> แก้ไข
                        </button>
                        {onDeleteCustomer && (
                          <button
                            type="button"
                            onClick={() => setDeletingMasterCustomer(c)}
                            className="px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] inline-flex items-center gap-0.5"
                          >
                            <Trash2 className="w-3 h-3" /> ลบ
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 text-right">
                    <button
                      type="button"
                      onClick={() => setShowCustomerSuggestions(false)}
                      className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800"
                    >
                      ปิดรายการค้นหา
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
              <div className="md:col-span-5">
                <label
                  htmlFor="customer-name-input"
                  className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  ชื่อลูกค้า / บริษัท {requiresFullBuyerInfo ? '*' : ''}
                </label>
                <input
                  id="customer-name-input"
                  type="text"
                  aria-invalid={Boolean(invalidFieldIds['customer-name-input'])}
                  placeholder="ชื่อ-นามสกุล หรือ ชื่อบริษัท"
                  value={buyerName}
                  onChange={(e) => {
                    setBuyerName(e.target.value);
                    clearFieldInvalid('customer-name-input');
                  }}
                  className={`w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border ${
                    invalidFieldIds['customer-name-input']
                      ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>

              <div className="md:col-span-4">
                <label
                  htmlFor="customer-phone-input"
                  className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  เบอร์โทรศัพท์
                </label>
                <input
                  id="customer-phone-input"
                  type="tel"
                  inputMode="tel"
                  aria-invalid={Boolean(invalidFieldIds['customer-phone-input'])}
                  placeholder="08X-XXX-XXXX"
                  value={buyerPhone}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (/[^0-9-]/.test(pasted)) {
                      setPhoneInputNotice('เบอร์โทรศัพท์อนุญาตเฉพาะตัวเลข 0–9 และขีดกลาง (-) เท่านั้น');
                    } else {
                      setPhoneInputNotice(null);
                    }
                  }}
                  onChange={(e) => {
                    const rawVal = e.target.value;
                    const sanitized = sanitizePhoneInput(rawVal);
                    if (rawVal !== sanitized) {
                      setPhoneInputNotice('อนุญาตเฉพาะตัวเลข 0–9 และขีดกลาง (-) เท่านั้น');
                    } else {
                      setPhoneInputNotice(null);
                    }
                    setBuyerPhone(sanitized);
                    clearFieldInvalid('customer-phone-input');
                  }}
                  className={`w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border ${
                    invalidFieldIds['customer-phone-input']
                      ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
                {phoneInputNotice && (
                  <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                    {phoneInputNotice}
                  </p>
                )}
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="customer-type-select"
                  className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  ประเภทลูกค้า
                </label>
                <select
                  id="customer-type-select"
                  value={customerType}
                  onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="INDIVIDUAL">บุคคลธรรมดา</option>
                  <option value="ORGANIZATION">นิติบุคคล / บริษัท</option>
                </select>
              </div>

              {requiresFullBuyerInfo && (
                <>
                  <div className="md:col-span-6">
                    <label
                      htmlFor="customer-address-input"
                      className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      ที่อยู่ *
                    </label>
                    <input
                      id="customer-address-input"
                      type="text"
                      aria-invalid={Boolean(invalidFieldIds['customer-address-input'])}
                      placeholder="เลขที่ ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด รหัสไปรษณีย์"
                      value={buyerAddress}
                      onChange={(e) => {
                        setBuyerAddress(e.target.value);
                        clearFieldInvalid('customer-address-input');
                      }}
                      className={`w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border ${
                        invalidFieldIds['customer-address-input']
                          ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label
                      htmlFor="customer-taxid-input"
                      className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      เลขประจำตัวผู้เสียภาษี (13 หลัก) *
                    </label>
                    <input
                      id="customer-taxid-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={17}
                      aria-invalid={Boolean(invalidFieldIds['customer-taxid-input'])}
                      placeholder="ตัวเลข 13 หลัก"
                      value={buyerTaxId}
                      onChange={(e) => {
                        setBuyerTaxId(sanitizeTaxIdInput(e.target.value));
                        clearFieldInvalid('customer-taxid-input');
                      }}
                      className={`w-full px-3 py-2 font-mono rounded-lg bg-white dark:bg-slate-950 border ${
                        invalidFieldIds['customer-taxid-input']
                          ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                    {buyerTaxId.length > 0 && !isValidThaiTaxIdFormat(buyerTaxId) && (
                      <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                        กรอกแล้ว {normalizeTaxIdDigits(buyerTaxId).length}/13 หลัก (ต้องครบ 13 หลัก)
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-3">
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      สาขา
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={buyerBranchType}
                        onChange={(e) => {
                          const val = e.target.value as BranchType;
                          setBuyerBranchType(val);
                          if (val === 'HEAD_OFFICE') setBuyerBranchCode('00000');
                        }}
                        className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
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
                </>
              )}
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={saveCustomerToMaster}
                onChange={(e) => setSaveCustomerToMaster(e.target.checked)}
              />
              <span>บันทึกข้อมูลลูกค้าไว้ใช้ครั้งต่อไป</span>
            </label>

            {potentialDuplicateCustomers.length > 0 && (
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">พบข้อมูลซ้ำในฐานข้อมูลลูกค้า</div>
                    <div className="text-[11px] text-amber-800 mt-0.5">
                      ตรงกับลูกค้า: <span className="font-semibold">{potentialDuplicateCustomers[0].companyName || potentialDuplicateCustomers[0].name}</span>
                      {potentialDuplicateCustomers[0].taxId ? ` (เลขภาษี ${potentialDuplicateCustomers[0].taxId})` : ''}
                      {potentialDuplicateCustomers[0].branchType === 'BRANCH'
                        ? ` สาขา ${potentialDuplicateCustomers[0].branchCode || '00001'}`
                        : ' สำนักงานใหญ่'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyCustomer(potentialDuplicateCustomers[0])}
                    className="px-2.5 py-1 rounded bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-semibold"
                  >
                    ใช้ข้อมูลเดิม
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const target = potentialDuplicateCustomers[0];
                      await onSaveCustomer({
                        id: target.id,
                        customerType,
                        name: buyerName.trim(),
                        companyName: customerType === 'ORGANIZATION' ? buyerName.trim() : undefined,
                        taxId: normalizeTaxIdDigits(buyerTaxId) || undefined,
                        address: buyerAddress.trim() || undefined,
                        branchType: buyerBranchType,
                        branchCode:
                          buyerBranchType === 'HEAD_OFFICE' ? '00000' : buyerBranchCode.trim(),
                        phone: sanitizePhoneInput(buyerPhone) || undefined,
                      });
                      setSelectedCustomerId(target.id);
                    }}
                    className="px-2.5 py-1 rounded bg-amber-600 text-white hover:bg-amber-700 font-semibold"
                  >
                    อัปเดตข้อมูลเดิม
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Step 3: Product Entry (Section 9 — Default 4 columns + Optional "รายละเอียดสินค้าเพิ่มเติม") */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            3. รายการสินค้า / บริการ
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            {(onSaveSuggestion || onRenameSuggestion || onDeleteSuggestion) && (
              <button
                id="manage-product-memory-btn"
                type="button"
                onClick={() => {
                  setPmFeedback(null);
                  setPmDeletingId(null);
                  setPmEditingId(null);
                  setShowProductManagerModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Settings2 className="w-3.5 h-3.5" />
                จัดการรายการ
              </button>
            )}
            <button
              id="add-item-btn"
              type="button"
              onClick={handleAddItem}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              เพิ่มรายการ
            </button>
          </div>
        </div>

        {/* Quick reuse of active master product descriptions */}
        {previousDescriptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 mr-1">เลือกซ้ำรายการเดิม:</span>
            {previousDescriptions.slice(0, 4).map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  const targetIdx = items.length - 1;
                  const targetId = items[targetIdx]?.id;
                  if (!targetId) return;
                  updateItemField(targetId, 'description', preset.description);
                  updateItemField(targetId, 'category', preset.category);
                  updateItemField(targetId, 'unitPriceSatang', preset.unitPriceSatang);
                  clearFieldInvalid(`item-desc-${targetIdx}`);
                  clearFieldInvalid(`item-price-${targetIdx}`);
                }}
                className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-md transition-colors truncate max-w-[220px]"
              >
                + {preset.description}
              </button>
            ))}
          </div>
        )}

        {/* Default 4-Column Product Rows */}
        <div className="space-y-3">
          {items.map((item, idx) => {
            const calcLine = totals.items[idx];
            const isExpanded = !!expandedDeviceItemIds[item.id];
            const lineTotalSatang = calcLine
              ? calcLine.lineGrandTotalSatang
              : item.quantity * item.unitPriceSatang;
            const descFieldId = `item-desc-${idx}`;
            const qtyFieldId = `item-qty-${idx}`;
            const priceFieldId = `item-price-${idx}`;

            return (
              <div
                key={item.id}
                className="p-4 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
                  <div className="md:col-span-5">
                    <label
                      htmlFor={descFieldId}
                      className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      ชื่อสินค้า / บริการ *
                    </label>
                    <EditableCombobox
                      value={item.description}
                      category="PRODUCT_NAME"
                      suggestions={masterSuggestions}
                      ariaLabel="ชื่อสินค้า / บริการ"
                      placeholder="เช่น iPhone 16 Pro 256GB หรือ เปลี่ยนหน้าจอ"
                      onChange={(nextVal) => {
                        updateItemField(item.id, 'description', nextVal);
                        clearFieldInvalid(descFieldId);
                      }}
                      onSelectSuggestion={(sug) => {
                        if (sug.defaultCategory) {
                          updateItemField(item.id, 'category', sug.defaultCategory);
                        }
                        if (sug.defaultUnitPriceSatang && item.unitPriceSatang === 0) {
                          updateItemField(item.id, 'unitPriceSatang', sug.defaultUnitPriceSatang);
                        }
                        clearFieldInvalid(descFieldId);
                      }}
                      onAddSuggestion={onSaveSuggestion}
                      onRenameSuggestion={onRenameSuggestion}
                      onDeleteSuggestion={onDeleteSuggestion}
                      onMergeSuggestions={onMergeSuggestions}
                      inputClassName={`w-full px-3 py-2 pr-7 rounded-lg bg-white dark:bg-slate-900 border ${
                        invalidFieldIds[descFieldId]
                          ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label
                      htmlFor={qtyFieldId}
                      className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      จำนวน
                    </label>
                    <input
                      id={qtyFieldId}
                      type="number"
                      min={1}
                      aria-invalid={Boolean(invalidFieldIds[qtyFieldId])}
                      value={item.quantity}
                      onChange={(e) => {
                        updateItemField(
                          item.id,
                          'quantity',
                          Math.max(1, Number(e.target.value) || 1)
                        );
                        clearFieldInvalid(qtyFieldId);
                      }}
                      className={`w-full px-3 py-2 font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border ${
                        invalidFieldIds[qtyFieldId]
                          ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label
                      htmlFor={priceFieldId}
                      className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      ราคาต่อหน่วย
                    </label>
                    <input
                      id={priceFieldId}
                      type="number"
                      min={0}
                      step="0.01"
                      aria-invalid={Boolean(invalidFieldIds[priceFieldId])}
                      value={satangToBaht(item.unitPriceSatang)}
                      onChange={(e) => {
                        updateItemField(
                          item.id,
                          'unitPriceSatang',
                          bahtToSatang(e.target.value)
                        );
                        clearFieldInvalid(priceFieldId);
                      }}
                      className={`w-full px-3 py-2 font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border ${
                        invalidFieldIds[priceFieldId]
                          ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <span className="block font-medium text-slate-500 mb-1">ยอดรวม</span>
                    <div className="px-3 py-2 font-mono font-bold tabular-nums text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-right">
                      ฿{formatSatang(lineTotalSatang)}
                    </div>
                  </div>

                  <div className="md:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => handleRemoveItem(item.id)}
                      aria-label={`ลบรายการที่ ${idx + 1}`}
                      className="p-2 text-slate-400 hover:text-red-600 disabled:opacity-30 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Expandable section: "รายละเอียดสินค้าเพิ่มเติม" */}
                <div className="pt-1 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => toggleExpandItemDetails(item.id)}
                    aria-expanded={isExpanded}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>รายละเอียดสินค้าเพิ่มเติม</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {item.devices &&
                    item.devices.some((d) => d.imei1 || d.serialNumber) && (
                      <span className="text-[11px] font-mono text-slate-500">
                        ระบุ IMEI/SN แล้ว{' '}
                        {
                          item.devices.filter((d) => d.imei1 || d.serialNumber)
                            .length
                        }{' '}
                        เครื่อง
                      </span>
                    )}
                </div>

                {isExpanded && (
                  <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3 text-xs">
                    {(item.devices && item.devices.length > 0
                      ? item.devices
                      : [{ id: `dev-0`, condition: 'NEW' as const }]
                    ).map((dev, devIdx) => (
                      <div
                        key={dev.id || devIdx}
                        className="space-y-2.5 pb-3 border-b border-slate-100 dark:border-slate-800 last:border-none last:pb-0"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            ข้อมูลเครื่องที่ {devIdx + 1} (ไม่บังคับ)
                          </span>
                          {(item.devices || []).length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeDeviceSlotFromItem(item.id, devIdx)}
                              className="text-red-600 hover:underline text-[11px]"
                            >
                              ลบเครื่องนี้
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-slate-500 mb-1">ยี่ห้อ (Brand)</label>
                            <EditableCombobox
                              value={dev.brand || ''}
                              category="BRAND"
                              suggestions={masterSuggestions}
                              ariaLabel="ยี่ห้อ"
                              placeholder="เช่น Apple, Samsung"
                              onChange={(val) => updateDeviceField(item.id, devIdx, 'brand', val)}
                              onAddSuggestion={onSaveSuggestion}
                              onRenameSuggestion={onRenameSuggestion}
                              onDeleteSuggestion={onDeleteSuggestion}
                              onMergeSuggestions={onMergeSuggestions}
                              inputClassName="w-full px-2.5 py-1.5 pr-7 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">รุ่น (Model)</label>
                            <EditableCombobox
                              value={dev.model || ''}
                              category="MODEL"
                              parentBrand={dev.brand || ''}
                              suggestions={masterSuggestions}
                              ariaLabel="รุ่น"
                              placeholder="เช่น iPhone 16 Pro"
                              onChange={(val) => updateDeviceField(item.id, devIdx, 'model', val)}
                              onAddSuggestion={onSaveSuggestion}
                              onRenameSuggestion={onRenameSuggestion}
                              onDeleteSuggestion={onDeleteSuggestion}
                              onMergeSuggestions={onMergeSuggestions}
                              inputClassName="w-full px-2.5 py-1.5 pr-7 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">RAM</label>
                            <EditableCombobox
                              value={dev.ram || ''}
                              category="RAM"
                              suggestions={masterSuggestions}
                              ariaLabel="RAM"
                              placeholder="เช่น 8GB, 12GB"
                              onChange={(val) => updateDeviceField(item.id, devIdx, 'ram', val)}
                              onAddSuggestion={onSaveSuggestion}
                              onRenameSuggestion={onRenameSuggestion}
                              onDeleteSuggestion={onDeleteSuggestion}
                              onMergeSuggestions={onMergeSuggestions}
                              inputClassName="w-full px-2.5 py-1.5 pr-7 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">ความจุ (Storage)</label>
                            <EditableCombobox
                              value={dev.storageCapacity || ''}
                              category="STORAGE"
                              suggestions={masterSuggestions}
                              ariaLabel="ความจุ"
                              placeholder="เช่น 256GB, 1TB"
                              onChange={(val) =>
                                updateDeviceField(item.id, devIdx, 'storageCapacity', val)
                              }
                              onAddSuggestion={onSaveSuggestion}
                              onRenameSuggestion={onRenameSuggestion}
                              onDeleteSuggestion={onDeleteSuggestion}
                              onMergeSuggestions={onMergeSuggestions}
                              inputClassName="w-full px-2.5 py-1.5 pr-7 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">สี (Color)</label>
                            <EditableCombobox
                              value={dev.color || ''}
                              category="COLOR"
                              suggestions={masterSuggestions}
                              ariaLabel="สี"
                              placeholder="เช่น Natural Titanium"
                              onChange={(val) => updateDeviceField(item.id, devIdx, 'color', val)}
                              onAddSuggestion={onSaveSuggestion}
                              onRenameSuggestion={onRenameSuggestion}
                              onDeleteSuggestion={onDeleteSuggestion}
                              onMergeSuggestions={onMergeSuggestions}
                              inputClassName="w-full px-2.5 py-1.5 pr-7 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">สภาพสินค้า</label>
                            <select
                              value={dev.condition || 'NEW'}
                              onChange={(e) =>
                                updateDeviceField(
                                  item.id,
                                  devIdx,
                                  'condition',
                                  e.target.value as 'NEW' | 'USED'
                                )
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            >
                              <option value="NEW">เครื่องใหม่ (มือ 1)</option>
                              <option value="USED">เครื่องมือสอง</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5">
                          <div>
                            <label className="block text-slate-500 mb-1">IMEI 1</label>
                            <input
                              type="text"
                              placeholder="เลข IMEI 15 หลัก"
                              value={dev.imei1 || ''}
                              onChange={(e) =>
                                updateDeviceField(item.id, devIdx, 'imei1', e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">IMEI 2</label>
                            <input
                              type="text"
                              placeholder="ถ้ามี"
                              value={dev.imei2 || ''}
                              onChange={(e) =>
                                updateDeviceField(item.id, devIdx, 'imei2', e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">Serial Number</label>
                            <input
                              type="text"
                              placeholder="หมายเลขเครื่อง S/N"
                              value={dev.serialNumber || ''}
                              onChange={(e) =>
                                updateDeviceField(item.id, devIdx, 'serialNumber', e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">การรับประกัน</label>
                            <EditableCombobox
                              value={dev.warrantyPeriod || ''}
                              category="WARRANTY"
                              suggestions={masterSuggestions}
                              ariaLabel="การรับประกัน"
                              placeholder="เช่น ประกันศูนย์ 1 ปี"
                              onChange={(val) =>
                                updateDeviceField(item.id, devIdx, 'warrantyPeriod', val)
                              }
                              onAddSuggestion={onSaveSuggestion}
                              onRenameSuggestion={onRenameSuggestion}
                              onDeleteSuggestion={onDeleteSuggestion}
                              onMergeSuggestions={onMergeSuggestions}
                              inputClassName="w-full px-2.5 py-1.5 pr-7 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 mb-1">หมายเหตุเครื่อง</label>
                            <input
                              type="text"
                              placeholder="เพิ่มเติม (ถ้ามี)"
                              value={dev.notes || ''}
                              onChange={(e) =>
                                updateDeviceField(item.id, devIdx, 'notes', e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                          </div>
                        </div>
                      </div>
                    ))}

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => addDeviceSlotToItem(item.id)}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        + เพิ่มหมายเลขเครื่อง (กรณีขายหลายเครื่องในรายการเดียว)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Step 4: Payment and VAT Summary (Section 10) */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Common Payment Methods & Collapsible Advanced Options */}
          <div className="lg:col-span-7 space-y-4">
            <div
              id="payment-method-section"
              className={`rounded-xl transition-colors ${
                invalidFieldIds['payment-method-section']
                  ? 'p-2.5 border border-red-400 bg-red-50/40 dark:bg-red-950/20'
                  : ''
              }`}
            >
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">
                4. วิธีชำระเงิน
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {COMMON_PAYMENT_METHODS.map((pm) => {
                  const active = !isUnpaidOrPartial && paymentMethod === pm.value;
                  return (
                    <button
                      key={pm.label}
                      type="button"
                      onClick={() => {
                        setIsUnpaidOrPartial(false);
                        setPaymentMethod(pm.value);
                        clearFieldInvalid('payment-method-section');
                      }}
                      className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {pm.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Discount Field */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label
                  htmlFor="document-discount-input"
                  className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  ส่วนลดท้ายบิล (บาท)
                </label>
                <input
                  id="document-discount-input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-invalid={Boolean(
                    invalidFieldIds['document-discount-input'] || !discountValidation.valid
                  )}
                  value={documentDiscountBahtStr}
                  onKeyDown={(e) => {
                    if (e.ctrlKey || e.metaKey || e.altKey) return;
                    if (e.key.length === 1 && !/^[0-9]$/.test(e.key)) {
                      e.preventDefault();
                      setDiscountInputNotice(
                        'ส่วนลดท้ายบิลอนุญาตเฉพาะตัวเลข 0–9 (จำนวนเต็มบาท) เท่านั้น ไม่รองรับ - . e/E หรือตัวอักษร'
                      );
                    }
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text').trim();
                    if (hasDisallowedWholeBahtChars(pasted)) {
                      e.preventDefault();
                      setDiscountInputNotice(
                        'ไม่อนุญาตให้วางค่าที่มีจุดทศนิยม (-) ช่องว่าง ตัวอักษร หรือ e/E กรุณาระบุเฉพาะตัวเลขจำนวนเต็มบาท (0–9)'
                      );
                    } else {
                      setDiscountInputNotice(null);
                    }
                  }}
                  onChange={(e) => {
                    const rawVal = e.target.value;
                    if (rawVal !== '' && hasDisallowedWholeBahtChars(rawVal)) {
                      setDiscountInputNotice(
                        'ส่วนลดท้ายบิลอนุญาตเฉพาะตัวเลข 0–9 (จำนวนเต็มบาท) เท่านั้น'
                      );
                      return;
                    }
                    setDiscountInputNotice(null);
                    setDocumentDiscountBahtStr(sanitizeWholeBahtDiscountInput(rawVal));
                    clearFieldInvalid('document-discount-input');
                  }}
                  onBlur={() => {
                    if (documentDiscountBahtStr.trim() === '') {
                      setDocumentDiscountBahtStr('0');
                    }
                  }}
                  className={`w-full px-3 py-2 font-mono tabular-nums border rounded-lg bg-white dark:bg-slate-950 ${
                    invalidFieldIds['document-discount-input'] || !discountValidation.valid
                      ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/60'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
                {(!discountValidation.valid || discountInputNotice) && (
                  <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                    {!discountValidation.valid ? discountValidation.error : discountInputNotice}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  หมายเหตุท้ายบิล (ถ้ามี)
                </label>
                <input
                  type="text"
                  placeholder="ระบุข้อความเพิ่มเติมบนบิล"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {/* Collapsed Advanced Tax & Payment Options */}
            <div>
              <button
                type="button"
                onClick={() => setShowAdvancedPaymentAndVat((s) => !s)}
                aria-expanded={showAdvancedPaymentAndVat}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <span>ตัวเลือกภาษีและการชำระเงินเพิ่มเติม</span>
                {showAdvancedPaymentAndVat ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showAdvancedPaymentAndVat && (
                <div className="mt-2 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      วิธีคำนวณราคาสินค้า
                    </label>
                    <select
                      value={pricingMode}
                      onChange={(e) => setPricingMode(e.target.value as PricingMode)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                    >
                      <option value="INCLUSIVE">ราคารวม VAT แล้ว (ค่าเริ่มต้น)</option>
                      <option value="EXCLUSIVE">ราคาแยก VAT</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                      ประเภทภาษีมูลค่าเพิ่ม
                    </label>
                    <select
                      value={items[0]?.taxTreatment || 'STANDARD'}
                      onChange={(e) => {
                        const val = e.target.value as TaxTreatment;
                        setItems((prev) =>
                          prev.map((it) => ({
                            ...it,
                            taxTreatment: val,
                            vatRate: val === 'STANDARD' ? settings.defaultVatRate : 0,
                          }))
                        );
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                    >
                      <option value="STANDARD">VAT {settings.defaultVatRate}% ปกติ</option>
                      <option value="ZERO_RATED">VAT 0%</option>
                      <option value="EXEMPT">ยกเว้น VAT</option>
                    </select>
                  </div>

                  {documentType === 'TAX' && (
                    <div className="sm:col-span-2 space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isUnpaidOrPartial}
                          onChange={(e) => setIsUnpaidOrPartial(e.target.checked)}
                        />
                        <span>รายการขายเชื่อ / ค้างชำระ (หรือชำระบางส่วน)</span>
                      </label>
                      {isUnpaidOrPartial && (
                        <div>
                          <label className="block text-slate-500 mb-1">
                            ยอดที่รับชำระแล้ว (บาท) — เว้นว่างหรือใส่ 0 หากค้างชำระเต็มจำนวน
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={customPaidBahtStr}
                            onChange={(e) => setCustomPaidBahtStr(e.target.value)}
                            className="w-48 px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: Simple 3-Line Financial Summary */}
          <div className="lg:col-span-5 p-5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>ราคาก่อน VAT</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                ฿{formatSatang(totals.totalBeforeVatSatang)}
              </span>
            </div>

            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>ภาษีมูลค่าเพิ่ม ({settings.isVatRegistered ? `${settings.defaultVatRate}%` : '0%'})</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                ฿{formatSatang(totals.vatAmountSatang)}
              </span>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between items-baseline">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                ยอดชำระทั้งหมด
              </span>
              <span className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                ฿{formatSatang(totals.grandTotalSatang)}
              </span>
            </div>

            <p className="text-right text-xs text-slate-500">
              ({totals.thaiAmountInWords})
            </p>
          </div>
        </div>

        {/* Step 5: Document Actions (Section 11) */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {isSubmitting && (
            <div
              role="status"
              className="px-3.5 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-2"
            >
              <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
              <span>
                {submissionStageLabel || 'กำลังบันทึกเอกสาร...'} (ปิดปุ่มกดชั่วคราวเพื่อป้องกันการออกเลขซ้ำ)
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handlePreviewDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#334155] bg-[#F1F5F9] hover:bg-slate-200 border border-[#E2E8F0] rounded-xl transition-colors disabled:opacity-50"
              >
                <Eye className="w-4 h-4" />
                ดูตัวอย่าง
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveAsDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#D97706] bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                บันทึกร่าง
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                id="btn-save-issue-doc"
                type="button"
                disabled={isSubmitting}
                title={isSubmitting ? submissionStageLabel || 'กำลังบันทึกเอกสาร...' : undefined}
                onClick={() => handleRequestIssue(false)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-[#059669] hover:bg-emerald-700 rounded-xl shadow-sm shadow-emerald-600/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-white" />
                )}
                {isSubmitting ? 'กำลังบันทึก...' : 'บันทึกและออกเอกสาร'}
              </button>

              <button
                id="btn-save-issue-and-print"
                type="button"
                disabled={isSubmitting}
                title={isSubmitting ? submissionStageLabel || 'กำลังดำเนินการ...' : undefined}
                onClick={() => handleRequestIssue(true)}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 text-xs font-bold text-white bg-[#2563EB] hover:bg-blue-700 rounded-xl shadow-sm shadow-blue-600/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Printer className="w-4 h-4" />
                )}
                {isSubmitting ? 'กำลังดำเนินการ...' : 'ออกเอกสารและพิมพ์'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Inline Edit Customer Modal */}
      {editingMasterCustomer && editCustForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">แก้ไขข้อมูลลูกค้า</h4>
              <button
                type="button"
                onClick={() => {
                  setEditingMasterCustomer(null);
                  setEditCustForm(null);
                }}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {editCustError && (
              <div className="p-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded">
                {editCustError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">ประเภท</label>
                <select
                  value={editCustForm.customerType}
                  onChange={(e) =>
                    setEditCustForm((p) =>
                      p ? { ...p, customerType: e.target.value as CustomerType } : p
                    )
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                >
                  <option value="INDIVIDUAL">บุคคลธรรมดา</option>
                  <option value="ORGANIZATION">นิติบุคคล</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">ชื่อ-นามสกุล / ผู้ติดต่อ</label>
                <input
                  type="text"
                  value={editCustForm.name}
                  onChange={(e) =>
                    setEditCustForm((p) => (p ? { ...p, name: e.target.value } : p))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">ชื่อบริษัท / ร้านค้า</label>
                <input
                  type="text"
                  value={editCustForm.companyName}
                  onChange={(e) =>
                    setEditCustForm((p) => (p ? { ...p, companyName: e.target.value } : p))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
                <input
                  type="text"
                  value={editCustForm.phone}
                  onChange={(e) =>
                    setEditCustForm((p) =>
                      p ? { ...p, phone: sanitizePhoneInput(e.target.value) } : p
                    )
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">เลขประจำตัวผู้เสียภาษี</label>
                <input
                  type="text"
                  value={editCustForm.taxId}
                  onChange={(e) =>
                    setEditCustForm((p) =>
                      p ? { ...p, taxId: sanitizeTaxIdInput(e.target.value) } : p
                    )
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">สำนักงาน/สาขา</label>
                <div className="flex gap-1.5">
                  <select
                    value={editCustForm.branchType}
                    onChange={(e) =>
                      setEditCustForm((p) =>
                        p ? { ...p, branchType: e.target.value as BranchType } : p
                      )
                    }
                    className="flex-1 px-2 py-1.5 border border-slate-300 rounded-lg"
                  >
                    <option value="HEAD_OFFICE">สำนักงานใหญ่</option>
                    <option value="BRANCH">สาขา</option>
                  </select>
                  {editCustForm.branchType === 'BRANCH' && (
                    <input
                      type="text"
                      value={editCustForm.branchCode}
                      onChange={(e) =>
                        setEditCustForm((p) =>
                          p
                            ? { ...p, branchCode: e.target.value.replace(/[^0-9]/g, '').slice(0, 5) }
                            : p
                        )
                      }
                      className="w-20 px-2 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  )}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">ที่อยู่</label>
                <textarea
                  rows={2}
                  value={editCustForm.address}
                  onChange={(e) =>
                    setEditCustForm((p) => (p ? { ...p, address: e.target.value } : p))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingMasterCustomer(null);
                  setEditCustForm(null);
                }}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!editCustForm.name.trim() && !editCustForm.companyName.trim()) {
                    setEditCustError('กรุณากรอกชื่อลูกค้าหรือชื่อบริษัท');
                    return;
                  }
                  if (editCustForm.taxId && !isValidThaiTaxIdFormat(editCustForm.taxId)) {
                    setEditCustError('เลขประจำตัวผู้เสียภาษีอากรต้องครบ 13 หลัก');
                    return;
                  }
                  const updated = await onSaveCustomer({
                    id: editingMasterCustomer.id,
                    customerType: editCustForm.customerType,
                    name: editCustForm.name.trim() || editCustForm.companyName.trim(),
                    companyName: editCustForm.companyName.trim() || undefined,
                    taxId: normalizeTaxIdDigits(editCustForm.taxId) || undefined,
                    branchType: editCustForm.branchType,
                    branchCode:
                      editCustForm.branchType === 'BRANCH'
                        ? editCustForm.branchCode.trim() || '00001'
                        : '00000',
                    address: editCustForm.address.trim() || undefined,
                    phone: sanitizePhoneInput(editCustForm.phone) || undefined,
                  });
                  if (selectedCustomerId === updated.id) {
                    handleApplyCustomer(updated);
                  }
                  setEditingMasterCustomer(null);
                  setEditCustForm(null);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                บันทึกการแก้ไข
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Delete Customer Confirmation Modal */}
      {deletingMasterCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-xl">
            <h4 className="text-sm font-bold text-slate-900">ยืนยันลบข้อมูลลูกค้าถาวร</h4>
            <p className="text-xs text-slate-600">
              ต้องการลบลูกค้า &ldquo;{deletingMasterCustomer.companyName || deletingMasterCustomer.name}&rdquo; ออกจากฐานข้อมูลถาวรใช่หรือไม่?
              เอกสารที่ออกไปแล้วจะยังเก็บสำเนาผู้ซื้อและไฟล์ PDF ไว้อย่างครบถ้วน
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingMasterCustomer(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = deletingMasterCustomer.id;
                  setDeletingMasterCustomer(null);
                  const res = await onDeleteCustomer?.(id);
                  if (res?.ok && selectedCustomerId === id) {
                    setSelectedCustomerId('');
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> ยืนยันลบถาวร
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Before / After Diff & Reason Modal for Editing Draft or Issued Document Correction */}
      {editDiffModal && initialRelationContext?.sourceDocument && (() => {
        const beforeDoc = initialRelationContext.sourceDocument;
        const afterDoc = buildDocumentPayload();
        const diffs = buildDocumentSnapshotDiff(beforeDoc, afterDoc);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-xl w-full border border-slate-200 shadow-xl overflow-hidden">
              <div className="px-5 py-4 bg-blue-50 border-b border-blue-200 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm text-blue-950">
                    {editDiffModal.kind === 'DRAFT'
                      ? `ยืนยันแก้ไขฉบับร่าง ${beforeDoc.documentNumber}`
                      : `ยืนยัน${correctionAction === 'CREDIT_NOTE' ? 'ออกใบลดหนี้' : correctionAction === 'DEBIT_NOTE' ? 'ออกใบเพิ่มหนี้' : 'ออกเอกสารทดแทน'} อ้างอิง ${beforeDoc.documentNumber}`}
                  </h3>
                  <p className="text-[11px] text-blue-800 mt-0.5">
                    ตรวจสอบเปรียบเทียบข้อมูลเดิมและข้อมูลใหม่ก่อนบันทึก
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditDiffModal(null)}
                  className="text-blue-500 hover:text-blue-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                {diffs.length === 0 ? (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                    ไม่พบความเปลี่ยนแปลงของฟิลด์หลักจากเอกสารต้นฉบับ
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">รายการข้อมูล</th>
                          <th className="py-2 px-3 text-rose-700">ข้อมูลเดิม</th>
                          <th className="py-2 px-3 text-emerald-700">ข้อมูลใหม่</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {diffs.map((d) => (
                          <tr key={d.key}>
                            <td className="py-2 px-3 font-medium text-slate-700">{d.labelTh}</td>
                            <td className="py-2 px-3 text-slate-600 break-words">{d.before}</td>
                            <td className="py-2 px-3 font-semibold text-emerald-800 break-words">{d.after}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    เหตุผลการแก้ไข *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={editDiffModal.reason}
                    onChange={(e) => setEditDiffModal({ ...editDiffModal, reason: e.target.value })}
                    placeholder="ระบุเหตุผลการแก้ไขเอกสาร"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditDiffModal(null)}
                    className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    disabled={!editDiffModal.reason.trim() || isSubmitting}
                    onClick={() => {
                      if (editDiffModal.kind === 'DRAFT') {
                        commitDraftEditWithReason(editDiffModal.reason);
                      } else {
                        const confirmedReason = editDiffModal.reason.trim();
                        const openPrint = Boolean(editDiffModal.openPrintAfter);
                        setAdjustmentReason(confirmedReason);
                        setEditDiffModal(null);
                        setPendingConfirmation(null);
                        void handleConfirmIssue({
                          reasonOverride: confirmedReason,
                          openPrintAfterOverride: openPrint,
                        });
                      }
                    }}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                  >
                    {editDiffModal.kind === 'DRAFT' ? 'บันทึกการแก้ไขฉบับร่าง' : 'ยืนยันดำเนินการตามหลักภาษี'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Pre-Issuance Thai Confirmation Dialog */}
      {pendingConfirmation && (
        <IssueConfirmationDialog
          open={true}
          summary={pendingConfirmation.summary}
          openPrintAfter={pendingConfirmation.openPrintAfter}
          isSubmitting={isSubmitting}
          onCancel={() => {
            if (!isSubmitting) setPendingConfirmation(null);
          }}
          onConfirm={() => {
            if (isEditIssuedCorrection && initialRelationContext?.sourceDocument) {
              setEditDiffModal({
                kind: 'ISSUED_CORRECTION',
                reason: adjustmentReason.trim() || 'แก้ไขข้อมูลเอกสารออกฉบับทดแทน',
                openPrintAfter: pendingConfirmation.openPrintAfter,
              });
              setPendingConfirmation(null);
              return;
            }
            void handleConfirmIssue();
          }}
        />
      )}

      {/* Product Memory Management Modal (reuses existing master_suggestions CRUD; no new main menu) */}
      {showProductManagerModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="จัดการรายการสินค้าที่บันทึกไว้"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                  จัดการรายการสินค้าที่บันทึกไว้
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  เพิ่ม แก้ไข หรือลบชื่อสินค้าที่ใช้แนะนำอัตโนมัติ (ไม่กระทบใบกำกับภาษีที่ออกแล้ว)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProductManagerModal(false)}
                aria-label="ปิดหน้าต่างจัดการรายการสินค้า"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {pmFeedback && (
                <div
                  className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                    pmFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {pmFeedback.text}
                </div>
              )}

              {onSaveSuggestion && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const cleaned = pmNewName.trim();
                    if (!cleaned) return;
                    const res = await onSaveSuggestion({ category: 'PRODUCT_NAME', value: cleaned });
                    if (res.ok) {
                      setPmNewName('');
                      setPmFeedback({ type: 'ok', text: res.messageTh || 'เพิ่มรายการสำเร็จ' });
                    } else {
                      setPmFeedback({ type: 'err', text: res.messageTh || 'ไม่สามารถเพิ่มรายการได้' });
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={pmNewName}
                    onChange={(e) => setPmNewName(e.target.value)}
                    placeholder="เพิ่มชื่อสินค้า / บริการใหม่..."
                    className="flex-1 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={!pmNewName.trim()}
                    className="inline-flex items-center gap-1 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    เพิ่ม
                  </button>
                </form>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={pmSearch}
                  onChange={(e) => setPmSearch(e.target.value)}
                  placeholder="ค้นหาชื่อสินค้าที่บันทึกไว้..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-slate-50 dark:bg-slate-800"
                />
              </div>

              <div className="border border-slate-200 dark:border-slate-700 rounded-xl max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {managedProductSuggestions.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    ไม่พบรายการชื่อสินค้าที่บันทึกไว้
                  </div>
                ) : (
                  managedProductSuggestions.map((s) => {
                    const isEditing = pmEditingId === s.id;
                    const isDeleting = pmDeletingId === s.id;
                    return (
                      <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        {isEditing ? (
                          <div className="flex-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={pmEditingValue}
                              onChange={(e) => setPmEditingValue(e.target.value)}
                              className="flex-1 px-2.5 py-1 border border-blue-400 rounded-lg text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (!onRenameSuggestion || !pmEditingValue.trim()) return;
                                const res = await onRenameSuggestion(s.id, pmEditingValue.trim());
                                if (res.ok) {
                                  setPmEditingId(null);
                                  setPmFeedback({ type: 'ok', text: res.messageTh || 'แก้ไขชื่อสินค้าแล้ว' });
                                } else {
                                  setPmFeedback({ type: 'err', text: res.messageTh || 'แก้ไขไม่สำเร็จ' });
                                }
                              }}
                              className="p-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                              title="บันทึกการแก้ไข"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPmEditingId(null)}
                              className="p-1.5 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300"
                              title="ยกเลิก"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {s.value}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              ใช้งาน {s.usageCount || 0} ครั้ง
                            </div>
                          </div>
                        )}

                        {!isEditing && (
                          <div className="flex items-center gap-1 shrink-0">
                            {isDeleting ? (
                              <>
                                <span className="text-[11px] font-semibold text-rose-700 mr-1">ยืนยันลบ?</span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!onDeleteSuggestion) return;
                                    const res = await onDeleteSuggestion(s.id);
                                    if (res.ok) {
                                      setPmDeletingId(null);
                                      setPmFeedback({ type: 'ok', text: res.messageTh || 'ลบรายการสำเร็จ' });
                                    } else {
                                      setPmFeedback({ type: 'err', text: res.messageTh || 'ลบรายการไม่สำเร็จ' });
                                    }
                                  }}
                                  className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold"
                                >
                                  ลบ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPmDeletingId(null)}
                                  className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg"
                                >
                                  ยกเลิก
                                </button>
                              </>
                            ) : (
                              <>
                                {onRenameSuggestion && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPmDeletingId(null);
                                      setPmEditingId(s.id);
                                      setPmEditingValue(s.value);
                                    }}
                                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                                    title="แก้ไขชื่อ"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {onDeleteSuggestion && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPmEditingId(null);
                                      setPmDeletingId(s.id);
                                    }}
                                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                                    title="ลบออกจากรายการแนะนำ"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowProductManagerModal(false)}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
