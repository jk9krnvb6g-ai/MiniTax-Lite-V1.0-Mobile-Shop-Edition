import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Edit3, Plus, Trash2, X, AlertTriangle, GitMerge } from 'lucide-react';
import type {
  MasterSuggestion,
  MasterSuggestionCategory,
  SaveSuggestionInput,
  SuggestionMutationResult,
} from '../types/minitax';
import {
  cleanSuggestionValue,
  filterAndRankSuggestions,
  normalizeSuggestionValue,
} from '../utils/masterData';

interface EditableComboboxProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSelectSuggestion?: (suggestion: MasterSuggestion) => void;
  category: MasterSuggestionCategory;
  suggestions: MasterSuggestion[];
  parentBrand?: string;
  placeholder?: string;
  inputClassName?: string;
  ariaLabel?: string;
  onAddSuggestion?: (input: SaveSuggestionInput) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onRenameSuggestion?: (
    id: string,
    newValue: string,
    parentBrand?: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onDeleteSuggestion?: (id: string) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeSuggestions?: (
    sourceId: string,
    targetId: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
}

export const EditableCombobox: React.FC<EditableComboboxProps> = ({
  value,
  onChange,
  onSelectSuggestion,
  category,
  suggestions,
  parentBrand,
  placeholder,
  inputClassName,
  ariaLabel,
  onAddSuggestion,
  onRenameSuggestion,
  onDeleteSuggestion,
  onMergeSuggestions,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [duplicateConflict, setDuplicateConflict] = useState<{
    sourceId: string;
    sourceLabel: string;
    target: MasterSuggestion;
  } | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<MasterSuggestion | null>(null);

  const filtered = useMemo(
    () =>
      filterAndRankSuggestions(suggestions, category, value, {
        parentBrand,
        limit: 40,
      }),
    [suggestions, category, value, parentBrand]
  );

  const trimmedQuery = cleanSuggestionValue(value);
  const normQuery = normalizeSuggestionValue(value);
  const exactExists = useMemo(() => {
    if (!normQuery) return true;
    const normParent = category === 'MODEL' ? normalizeSuggestionValue(parentBrand) : '';
    return suggestions.some(
      (s) =>
        s.category === category &&
        normalizeSuggestionValue(s.parentBrand) === normParent &&
        normalizeSuggestionValue(s.value) === normQuery
    );
  }, [suggestions, category, normQuery, parentBrand]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setEditingId(null);
        setConfirmDeleteItem(null);
        setDuplicateConflict(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value, open, parentBrand]);

  const handleSelect = (item: MasterSuggestion) => {
    onChange(item.value);
    if (onSelectSuggestion) {
      onSelectSuggestion(item);
    }
    setOpen(false);
    setEditingId(null);
    setConfirmDeleteItem(null);
    setDuplicateConflict(null);
  };

  const handleStartEdit = (e: React.MouseEvent, item: MasterSuggestion) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDeleteItem(null);
    setDuplicateConflict(null);
    setEditingId(item.id);
    setEditingText(item.value);
  };

  const handleSaveEdit = async (e: React.MouseEvent | React.KeyboardEvent, item: MasterSuggestion) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onRenameSuggestion) return;
    const nextText = cleanSuggestionValue(editingText);
    if (!nextText) return;
    const res = await onRenameSuggestion(item.id, nextText, category === 'MODEL' ? parentBrand : undefined);
    if (!res.ok && res.duplicateWith) {
      setDuplicateConflict({
        sourceId: item.id,
        sourceLabel: item.value,
        target: res.duplicateWith,
      });
      return;
    }
    if (res.ok) {
      if (normalizeSuggestionValue(value) === normalizeSuggestionValue(item.value)) {
        onChange(nextText);
      }
      setEditingId(null);
      setDuplicateConflict(null);
    }
  };

  const handleConfirmMerge = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!duplicateConflict || !onMergeSuggestions) return;
    const res = await onMergeSuggestions(duplicateConflict.sourceId, duplicateConflict.target.id);
    if (res.ok) {
      if (normalizeSuggestionValue(value) === normalizeSuggestionValue(duplicateConflict.sourceLabel)) {
        onChange(duplicateConflict.target.value);
      }
      setEditingId(null);
      setDuplicateConflict(null);
    }
  };

  const handleConfirmDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirmDeleteItem || !onDeleteSuggestion) return;
    const deletedVal = confirmDeleteItem.value;
    const res = await onDeleteSuggestion(confirmDeleteItem.id);
    if (res.ok && normalizeSuggestionValue(value) === normalizeSuggestionValue(deletedVal)) {
      onChange('');
    }
    setConfirmDeleteItem(null);
  };

  const handleQuickAdd = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onAddSuggestion || !trimmedQuery) return;
    const res = await onAddSuggestion({
      category,
      value: trimmedQuery,
      parentBrand: category === 'MODEL' ? parentBrand : undefined,
    });
    if (res.ok && res.suggestion) {
      onChange(res.suggestion.value);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (editingId || confirmDeleteItem) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(filtered.length > 0 ? 0 : -1);
      } else {
        setActiveIndex((prev) => (filtered.length === 0 ? -1 : (prev + 1) % filtered.length));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && filtered.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? filtered.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      if (open && activeIndex >= 0 && activeIndex < filtered.length) {
        e.preventDefault();
        handleSelect(filtered[activeIndex]);
      } else if (open) {
        setOpen(false);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel || placeholder}
          aria-autocomplete="list"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={
            inputClassName ||
            'w-full px-2.5 py-1.5 pr-7 border border-slate-300 rounded-lg text-sm bg-white focus:border-blue-500 outline-none'
          }
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="เปิดรายการแนะนำ"
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((prev) => !prev);
          }}
          className="absolute right-1.5 p-1 text-slate-400 hover:text-slate-600 rounded"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute z-40 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          {onAddSuggestion && trimmedQuery && !exactExists && (
            <button
              type="button"
              onMouseDown={handleQuickAdd}
              className="w-full px-3 py-2 text-left text-xs font-medium text-blue-700 bg-blue-50/70 hover:bg-blue-100 border-b border-blue-100 flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่ม &ldquo;{trimmedQuery}&rdquo; เป็นรายการแนะนำ
            </button>
          )}

          {duplicateConflict && (
            <div className="p-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 space-y-2">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">พบข้อมูลซ้ำ: &ldquo;{duplicateConflict.target.value}&rdquo;</div>
                  <div className="text-[11px] text-amber-800">
                    ต้องการรวม &ldquo;{duplicateConflict.sourceLabel}&rdquo; เข้ากับรายการที่มีอยู่แล้วหรือไม่?
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 justify-end">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDuplicateConflict(null);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                {onMergeSuggestions && (
                  <button
                    type="button"
                    onMouseDown={handleConfirmMerge}
                    className="px-2 py-1 rounded bg-amber-600 text-white hover:bg-amber-700 inline-flex items-center gap-1"
                  >
                    <GitMerge className="w-3 h-3" /> รวมข้อมูล
                  </button>
                )}
              </div>
            </div>
          )}

          {confirmDeleteItem && (
            <div className="p-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-900 space-y-2">
              <div className="font-semibold">
                ยืนยันลบถาวร &ldquo;{confirmDeleteItem.value}&rdquo; ?
              </div>
              <div className="text-[11px] text-rose-700">
                รายการจะถูกลบออกจากฐานข้อมูลถาวร และไม่กลับมาอีกหลังเปิดโปรแกรมใหม่ (ไม่กระทบเอกสารเก่า)
              </div>
              <div className="flex items-center gap-1.5 justify-end">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setConfirmDeleteItem(null);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onMouseDown={handleConfirmDelete}
                  className="px-2 py-1 rounded bg-rose-600 text-white hover:bg-rose-700 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> ยืนยันลบถาวร
                </button>
              </div>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-400">
              {category === 'MODEL' && parentBrand
                ? `ยังไม่มีรุ่นที่บันทึกไว้สำหรับ ${parentBrand}`
                : 'ยังไม่มีรายการแนะนำที่ตรงกัน (พิมพ์ค่าใหม่ได้ทันที)'}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isEditing = editingId === item.id;
              const isActive = idx === activeIndex;
              return (
                <div
                  key={item.id}
                  role="option"
                  aria-selected={isActive}
                  onMouseDown={(e) => {
                    if (isEditing) return;
                    e.preventDefault();
                    handleSelect(item);
                  }}
                  className={`px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 border-b last:border-b-0 border-slate-100 cursor-pointer ${
                    isActive ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  {isEditing ? (
                    <div
                      className="flex items-center gap-1.5 w-full"
                      onMouseDown={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit(e, item);
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingId(null);
                            setDuplicateConflict(null);
                          }
                        }}
                        className="flex-1 px-2 py-1 border border-blue-400 rounded text-xs outline-none bg-white"
                      />
                      <button
                        type="button"
                        title="บันทึก"
                        onMouseDown={(e) => handleSaveEdit(e, item)}
                        className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="ยกเลิก"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingId(null);
                          setDuplicateConflict(null);
                        }}
                        className="p-1 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <span className="font-medium truncate block">{item.value}</span>
                        {item.category === 'MODEL' && item.parentBrand && !parentBrand && (
                          <span className="text-[10px] text-slate-400">{item.parentBrand}</span>
                        )}
                      </div>
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleSelect(item);
                          }}
                          className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-[10px] font-medium"
                        >
                          เลือกใช้
                        </button>
                        {onRenameSuggestion && (
                          <button
                            type="button"
                            title="แก้ไข"
                            onMouseDown={(e) => handleStartEdit(e, item)}
                            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 text-[10px] inline-flex items-center gap-0.5"
                          >
                            <Edit3 className="w-2.5 h-2.5" /> แก้ไข
                          </button>
                        )}
                        {onDeleteSuggestion && (
                          <button
                            type="button"
                            title="ลบ"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditingId(null);
                              setDuplicateConflict(null);
                              setConfirmDeleteItem(item);
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 text-[10px] inline-flex items-center gap-0.5"
                          >
                            <Trash2 className="w-2.5 h-2.5" /> ลบ
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
