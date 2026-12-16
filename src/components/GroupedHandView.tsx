import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { CardView } from '@/components/CardView';
import { getLevelBadge } from '@/lib/cardLevel';
import { buildHandColumns, columnAccessibleName, HAND_SORT_LABELS } from '@/lib/handLayout';
import type { HandColumn, HandSortMode } from '@/lib/handLayout';
import type { Card, GameLevel } from '@/types/guandan';

/** 每张被叠在上面的牌顶部露出 26px（58 - 32 = 26），最下面一张完整 58px。 */
const STACK_OVERLAP_PX = 32;
const SORT_MODES: readonly HandSortMode[] = ['power', 'suit', 'natural'];

interface GroupedHandViewProps {
  cards: Card[];
  level: GameLevel;
  sortMode: HandSortMode;
  onSortChange?: (mode: HandSortMode) => void;
  customGroups?: string[][];
  selectedIds?: string[];
  disabledIds?: string[];
  onToggleCard?: (cardId: string) => void;
  onToggleColumn?: (cardIds: string[]) => void;
  /** 是否显示牌桌内理牌工具（理成一摞 / 拆散 / 恢复默认）。 */
  canGroup?: boolean;
  onGroupSelected?: () => void;
  onUngroupSelected?: () => void;
  onResetGroups?: () => void;
  onClearSelection?: () => void;
  /** 选中牌型实时预览等状态条。 */
  selectionPreview?: ReactNode;
  emptyText?: string;
}

function ColumnBadge({
  column,
  selectableIds,
  selectedSet,
  onToggleColumn,
}: {
  column: HandColumn;
  selectableIds: string[];
  selectedSet: Set<string>;
  onToggleColumn?: (cardIds: string[]) => void;
}) {
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedSet.has(id));
  const interactive = Boolean(onToggleColumn) && selectableIds.length > 0;
  const tagText = column.bombLabel
    ?? (column.isCustom ? column.label : column.isWildColumn ? '配' : column.suit ? column.label : column.cards.length >= 2 ? `×${column.cards.length}` : '');

  if (!tagText) return <div className="h-5 w-[44px]" aria-hidden="true" />;

  const isRedSuit = column.suit === 'hearts' || column.suit === 'diamonds';
  const badgeStyle = allSelected
    ? 'bg-yellow-400 text-yellow-950 font-bold'
    : column.bombLabel
      ? 'bg-amber-400/90 text-amber-950 font-bold'
      : column.isCustom
        ? 'bg-emerald-400/90 text-emerald-950 font-bold'
        : column.isWildColumn
          ? 'bg-yellow-400/90 text-yellow-950 font-bold'
          : isRedSuit
            ? 'text-red-300 font-semibold'
            : 'text-green-200/80 font-medium';

  if (!interactive) {
    return (
      <div
        aria-label={columnAccessibleName(column)}
        className={`flex h-5 w-[44px] items-center justify-center rounded-full px-1 text-[10px] leading-none ${badgeStyle}`}
      >
        <span className="truncate">{tagText}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={allSelected}
      aria-label={`${allSelected ? '取消整列选中：' : '整列选中：'}${columnAccessibleName(column)}`}
      onClick={() => onToggleColumn?.(selectableIds)}
      className={`flex h-5 w-[44px] items-center justify-center rounded-full px-1 text-[10px] leading-none transition-colors active:scale-95 ${badgeStyle}`}
    >
      <span className="truncate">{tagText}</span>
    </button>
  );
}

/**
 * 竖列叠放手牌组件：同点数（或按花色/自定义）竖列叠放，每列 44px 宽不跨行断开。
 * 统一手势：点单张只选单张，点列顶角标/标签整列选中或取消。
 */
export function GroupedHandView({
  cards,
  level,
  sortMode,
  onSortChange,
  customGroups = [],
  selectedIds = [],
  disabledIds = [],
  onToggleCard,
  onToggleColumn,
  canGroup = false,
  onGroupSelected,
  onUngroupSelected,
  onResetGroups,
  onClearSelection,
  selectionPreview,
  emptyText = '手里没有牌了',
}: GroupedHandViewProps) {
  const columns = useMemo(
    () => buildHandColumns(cards, level, sortMode, customGroups),
    [cards, level, sortMode, customGroups],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const disabledSet = useMemo(() => new Set(disabledIds), [disabledIds]);
  const hasCustomGroups = columns.some((col) => col.isCustom);
  const canUngroup = useMemo(
    () => hasCustomGroups && columns.some((col) => col.isCustom && col.cards.some((card) => selectedSet.has(card.id ?? ''))),
    [hasCustomGroups, columns, selectedSet],
  );

  const showToolbar = Boolean(onSortChange || onClearSelection || canGroup);

  return (
    <div className="space-y-2">
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {onSortChange && (
            <div className="inline-flex rounded-lg bg-[#143521] p-0.5 border border-white/10" role="group" aria-label="手牌排序方式">
              {SORT_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={sortMode === mode}
                  onClick={() => onSortChange(mode)}
                  className={`min-h-11 rounded-md px-2.5 text-xs font-medium transition-colors ${
                    sortMode === mode ? 'bg-yellow-500 font-bold text-black' : 'text-gray-200 hover:bg-white/5'
                  }`}
                >
                  {HAND_SORT_LABELS[mode]}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {canGroup && (
              <>
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={onGroupSelected}
                  className="min-h-11 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white disabled:opacity-30"
                >
                  理成一摞
                </button>
                {hasCustomGroups && (
                  <>
                    <button
                      type="button"
                      disabled={!canUngroup}
                      onClick={onUngroupSelected}
                      className="min-h-11 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white disabled:opacity-30"
                    >
                      拆散
                    </button>
                    <button
                      type="button"
                      onClick={onResetGroups}
                      className="min-h-11 rounded-lg bg-white/10 px-2.5 text-xs text-gray-200"
                    >
                      恢复默认
                    </button>
                  </>
                )}
              </>
            )}
            {onClearSelection && (
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={onClearSelection}
                className="min-h-11 rounded-lg bg-white/10 px-2.5 text-xs text-gray-200 disabled:opacity-30"
              >
                清空
              </button>
            )}
          </div>
        </div>
      )}

      {selectionPreview}

      <div className="rounded-xl bg-[#1a472a] p-2 shadow-inner">
        {columns.length === 0 ? (
          <p className="py-4 text-center text-xs text-gray-300">{emptyText}</p>
        ) : (
          <div className="flex flex-wrap items-start justify-center gap-x-1 gap-y-2">
            {columns.map((column) => {
              const selectableIds = column.cards
                .map((card) => card.id ?? '')
                .filter((id) => Boolean(id) && !disabledSet.has(id));
              return (
                <div key={column.key} className="flex w-[44px] shrink-0 flex-col items-center gap-0.5">
                  <ColumnBadge
                    column={column}
                    selectableIds={selectableIds}
                    selectedSet={selectedSet}
                    onToggleColumn={onToggleColumn}
                  />
                  <div className="flex flex-col items-center">
                    {column.cards.map((card, index) => {
                      const id = card.id ?? '';
                      const isSelected = selectedSet.has(id);
                      const isDisabled = disabledSet.has(id);
                      return (
                        <div
                          key={id || `${column.key}-${index}`}
                          style={{
                            marginTop: index === 0 ? 0 : -STACK_OVERLAP_PX,
                            zIndex: index + 1,
                          }}
                          className="relative"
                        >
                          <CardView
                            card={card}
                            level={level}
                            size="sm"
                            layout="stack"
                            highlight={getLevelBadge(card, level) === 'wild'}
                            selected={isSelected}
                            disabled={isDisabled}
                            onClick={onToggleCard && id ? () => onToggleCard(id) : undefined}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
