import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Eye, FileText, Users } from 'lucide-react';
import { Customer, FinancialDocument, ShopSettings } from '../../types/minitax';
import { formatBuddhistDate, formatSatang } from '../../utils/finance';
import { DOCUMENT_TYPE_LABELS_TH } from '../../utils/documentLabels';
import {
  DocumentSortField,
  filterDocumentsSmart,
  paginateItems,
  sortDocuments,
  SortDirection,
  summarizeCustomersActivity,
  summarizeDocumentSet,
} from '../../utils/analyticsFilter';
import { EmptyState, SearchInput, StatusBadge } from './DesignSystem';
import { DetailModal, ExportButton, Pagination } from './InteractiveAnalytics';

export interface DocumentDrilldownModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  badgeText?: string;
  documents: FinancialDocument[];
  settings: ShopSettings;
  exportFilePrefix?: string;
  onClose: () => void;
  onViewDocument: (doc: FinancialDocument) => void;
}

export const DocumentDrilldownModal: React.FC<DocumentDrilldownModalProps> = ({
  open,
  title,
  subtitle,
  badgeText,
  documents,
  settings,
  exportFilePrefix = 'MiniTax_Detail',
  onClose,
  onViewDocument,
}) => {
  const [searchText, setSearchText] = useState('');
  const [sortField, setSortField] = useState<DocumentSortField>('issueDate');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const filteredDocs = useMemo(() => {
    if (!searchText.trim()) return documents;
    return filterDocumentsSmart(documents, { searchText });
  }, [documents, searchText]);

  const sortedDocs = useMemo(
    () => sortDocuments(filteredDocs, sortField, sortDir),
    [filteredDocs, sortField, sortDir]
  );

  const paginated = useMemo(
    () => paginateItems(sortedDocs, page, pageSize),
    [sortedDocs, page, pageSize]
  );

  const summary = useMemo(() => summarizeDocumentSet(filteredDocs), [filteredDocs]);

  const toggleSort = (field: DocumentSortField) => {
    setPage(1);
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'issueDate' || field === 'grandTotalSatang' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (field: DocumentSortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 opacity-45" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#2563EB]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#2563EB]" />
    );
  };

  const handleExportExcel = async () => {
    if (sortedDocs.length === 0) return;
    setExportingExcel(true);
    setExportError(null);
    try {
      const { exportDocumentsToExcel } = await import('../../utils/exportEngine');
      await exportDocumentsToExcel(
        settings,
        sortedDocs,
        `${exportFilePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`,
        subtitle || title
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'ไม่สามารถส่งออกไฟล์ Excel ได้');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (sortedDocs.length === 0) return;
    setExportingPdf(true);
    setExportError(null);
    try {
      const { downloadSalesSummaryReportPdf } = await import('../../utils/reportEngine');
      await downloadSalesSummaryReportPdf({
        settings,
        documents: sortedDocs,
        periodLabel: subtitle || title,
        reportTitle: title,
        fileName: `${exportFilePrefix}_${new Date().toISOString().slice(0, 10)}.pdf`,
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'ไม่สามารถส่งออกรายงาน PDF ได้');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <DetailModal
      open={open}
      title={title}
      subtitle={subtitle}
      badgeText={badgeText || `${filteredDocs.length} รายการ`}
      onClose={() => {
        setSearchText('');
        setPage(1);
        onClose();
      }}
      summaryBar={
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3 py-2">
            <div className="text-[11px] font-semibold text-[#64748B]">จำนวนเอกสาร</div>
            <div className="text-sm font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">
              {filteredDocs.length.toLocaleString('th-TH')} ฉบับ
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3 py-2">
            <div className="text-[11px] font-semibold text-[#64748B]">ยอดขายสุทธิ (เฉพาะปกติ)</div>
            <div className="text-sm font-bold font-mono tabular-nums text-[#2563EB] mt-0.5">
              ฿{formatSatang(summary.grossSalesSatang)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3 py-2">
            <div className="text-[11px] font-semibold text-[#64748B]">มูลค่าก่อน VAT</div>
            <div className="text-sm font-bold font-mono tabular-nums text-[#0891B2] mt-0.5">
              ฿{formatSatang(summary.salesExclVatSatang)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3 py-2">
            <div className="text-[11px] font-semibold text-[#64748B]">ภาษีขาย (Output VAT)</div>
            <div className="text-sm font-bold font-mono tabular-nums text-[#7C3AED] mt-0.5">
              ฿{formatSatang(summary.outputVatSatang)}
            </div>
          </div>
        </div>
      }
      toolbar={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <SearchInput
            value={searchText}
            onChange={(val) => {
              setSearchText(val);
              setPage(1);
            }}
            placeholder="ค้นหาเลขที่บิล, สัญญา, ชื่อลูกค้า, เบอร์โทร, IMEI..."
            className="flex-1 min-w-[220px] max-w-md"
          />
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
            <span>ปกติ {summary.issuedActiveCount}</span>
            <span>·</span>
            <span>ยกเลิก {summary.cancelledCount}</span>
            <span>·</span>
            <span>ซ่อน {summary.hiddenDeletedCount}</span>
            <span>·</span>
            <span>ร่าง {summary.draftCount}</span>
          </div>
        </div>
      }
      footerLeft={
        <div className="space-y-1">
          <span className="tabular-nums block">
            ยอดรวมชุดที่กรอง ({filteredDocs.length} ฉบับ):{' '}
            <strong className="font-mono text-[#0F172A]">฿{formatSatang(summary.grossSalesSatang)}</strong>{' '}
            · VAT:{' '}
            <strong className="font-mono text-[#7C3AED]">฿{formatSatang(summary.outputVatSatang)}</strong>
          </span>
          {exportError && (
            <span className="block text-[11px] font-medium text-rose-700">{exportError}</span>
          )}
        </div>
      }
      footerRight={
        <>
          <ExportButton
            format="excel"
            label={`ส่งออก Excel (${filteredDocs.length})`}
            disabled={filteredDocs.length === 0}
            loading={exportingExcel}
            onClick={() => void handleExportExcel()}
          />
          <ExportButton
            format="pdf"
            label={`ส่งออก PDF (${filteredDocs.length})`}
            disabled={filteredDocs.length === 0}
            loading={exportingPdf}
            onClick={() => void handleExportPdf()}
          />
        </>
      }
    >
      {filteredDocs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="ไม่พบรายการเอกสารที่ตรงกับเงื่อนไข"
          description="ลองล้างคำค้นหาหรือปรับช่วงเวลาในหน้าหลัก"
        />
      ) : (
        <>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] font-semibold sticky top-0 z-10">
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('documentNumber')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    เลขที่เอกสาร {renderSortIcon('documentNumber')}
                  </button>
                </th>
                <th className="py-2.5 px-3">ประเภท</th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('issueDate')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    วันที่ {renderSortIcon('issueDate')}
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('buyerName')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    ลูกค้า / สินค้า {renderSortIcon('buyerName')}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('vatAmountSatang')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] ml-auto"
                  >
                    VAT {renderSortIcon('vatAmountSatang')}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('grandTotalSatang')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] ml-auto"
                  >
                    ยอดรวม {renderSortIcon('grandTotalSatang')}
                  </button>
                </th>
                <th className="py-2.5 px-3 text-center">สถานะ</th>
                <th className="py-2.5 px-4 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.items.map((doc) => {
                const firstItem = doc.items[0]?.description || '';
                const extraCount = Math.max(0, doc.items.length - 1);
                return (
                  <tr
                    key={doc.id}
                    onClick={() => onViewDocument(doc)}
                    className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono font-bold text-[#2563EB] whitespace-nowrap">
                      {doc.documentNumber}
                      {doc.contractNumber && (
                        <div className="text-[10px] font-normal text-[#64748B]">
                          สัญญา: {doc.contractNumber}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[#475569]">
                      {DOCUMENT_TYPE_LABELS_TH[doc.documentType]?.shortLabel || doc.documentType}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-[#64748B]">
                      {formatBuddhistDate(doc.issueDate)}
                    </td>
                    <td className="py-2.5 px-3 max-w-[260px]">
                      <div className="font-semibold text-[#0F172A] truncate">
                        {doc.buyerSnapshot?.name || 'ลูกค้าทั่วไป'}
                      </div>
                      {firstItem && (
                        <div className="text-[11px] text-[#64748B] truncate">
                          {firstItem}
                          {extraCount > 0 ? ` (+${extraCount})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#7C3AED] whitespace-nowrap">
                      ฿{formatSatang(doc.vatAmountSatang)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-[#0F172A] whitespace-nowrap">
                      ฿{formatSatang(doc.grandTotalSatang)}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center justify-center gap-1">
                        {doc.status === 'ISSUED' && <StatusBadge label="ปกติ" tone="emerald" />}
                        {doc.status === 'CANCELLED' && <StatusBadge label="ยกเลิก" tone="red" />}
                        {doc.status === 'REPLACED' && <StatusBadge label="แทนที่แล้ว" tone="purple" />}
                        {doc.status === 'DRAFT' && <StatusBadge label="ร่าง" tone="amber" />}
                        {doc.isDeleted && <StatusBadge label="ซ่อนอยู่" tone="orange" />}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewDocument(doc);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-[11px] font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        เปิดดู
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pagination
            currentPage={paginated.currentPage}
            totalPages={paginated.totalPages}
            totalItems={paginated.totalItems}
            startIndex={paginated.startIndex}
            endIndex={paginated.endIndex}
            pageSize={paginated.pageSize}
            onPageChange={setPage}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </>
      )}
    </DetailModal>
  );
};

export interface CustomerDrilldownModalProps {
  open: boolean;
  customers: Customer[];
  documents: FinancialDocument[];
  onClose: () => void;
  onSelectCustomerDocs: (customerName: string) => void;
}

export const CustomerDrilldownModal: React.FC<CustomerDrilldownModalProps> = ({
  open,
  customers,
  documents,
  onClose,
  onSelectCustomerDocs,
}) => {
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const summaries = useMemo(
    () =>
      summarizeCustomersActivity(customers, documents).sort(
        (a, b) => b.totalSpentSatang - a.totalSpentSatang
      ),
    [customers, documents]
  );

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter(({ customer }) =>
      [customer.name, customer.companyName, customer.phone, customer.taxId]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [summaries, searchText]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page]
  );

  return (
    <DetailModal
      open={open}
      size="lg"
      title="รายชื่อลูกค้าทั้งหมดในระบบ"
      subtitle="คลิกที่ชื่อลูกค้าเพื่อดูประวัติบิลและยอดซื้อจริง"
      badgeText={`${customers.length} ราย`}
      onClose={() => {
        setSearchText('');
        setPage(1);
        onClose();
      }}
      toolbar={
        <SearchInput
          value={searchText}
          onChange={(val) => {
            setSearchText(val);
            setPage(1);
          }}
          placeholder="ค้นหาชื่อลูกค้า, บริษัท, เบอร์โทร, เลขผู้เสียภาษี..."
          className="max-w-md"
        />
      }
      footerLeft={
        <span className="tabular-nums">
          พบลูกค้า <strong>{filtered.length}</strong> ราย จากทั้งหมด {customers.length} ราย
        </span>
      }
    >
      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="ไม่พบรายชื่อลูกค้า"
          description="ยังไม่มีข้อมูลลูกค้าที่บันทึกไว้ หรือลองเปลี่ยนคำค้นหา"
        />
      ) : (
        <>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569] font-semibold">
                <th className="py-2.5 px-4">ชื่อลูกค้า / บริษัท</th>
                <th className="py-2.5 px-3">เบอร์โทร</th>
                <th className="py-2.5 px-3">เลขผู้เสียภาษี</th>
                <th className="py-2.5 px-3 text-right">จำนวนบิลปกติ</th>
                <th className="py-2.5 px-3 text-right">ยอดซื้อสะสม</th>
                <th className="py-2.5 px-4 text-right">บิลล่าสุด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.items.map(({ customer, docCount, totalSpentSatang, lastIssueDate }) => (
                <tr
                  key={customer.id}
                  onClick={() => onSelectCustomerDocs(customer.name)}
                  className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                >
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-[#0F172A]">{customer.name}</div>
                    {customer.companyName && customer.companyName !== customer.name && (
                      <div className="text-[11px] text-[#64748B]">{customer.companyName}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#475569] whitespace-nowrap">
                    {customer.phone || '-'}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#475569] whitespace-nowrap">
                    {customer.taxId || '-'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2563EB] font-semibold">
                    {docCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#0F172A] whitespace-nowrap">
                    ฿{formatSatang(totalSpentSatang)}
                  </td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-[#64748B] whitespace-nowrap">
                    {lastIssueDate ? formatBuddhistDate(lastIssueDate) : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            currentPage={paginated.currentPage}
            totalPages={paginated.totalPages}
            totalItems={paginated.totalItems}
            startIndex={paginated.startIndex}
            endIndex={paginated.endIndex}
            pageSize={paginated.pageSize}
            onPageChange={setPage}
          />
        </>
      )}
    </DetailModal>
  );
};
