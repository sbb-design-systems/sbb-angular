import { FilterSpecification } from 'maplibre-gl';

/**
 * Category used by the initial filter of the pin layer in the legacy style,
 * which is `['in', 'subCategory', 'park_rail']`.
 */
const LEGACY_STYLE_DEFAULT_CATEGORY = 'park_rail';

/**
 * Replaces the condition owned by the SDK in a layer filter and keeps all other conditions.
 *
 * Owned conditions are recognized at the root or directly inside a top-level `all`.
 * Other expressions (including nested `any` and negation groups) are opaque and preserved.
 * The new condition is appended to the remaining ones. Without a new condition, the owned
 * condition is removed.
 *
 * @param currentFilter The current layer filter, if any.
 * @param isOwnedCondition Predicate that recognizes the condition owned by the SDK.
 * @param newCondition The condition to add. If omitted, owned conditions are only removed.
 * @returns The new layer filter, or `null` if no condition remains.
 */
export function replaceFilterCondition(
  currentFilter: FilterSpecification | null | undefined,
  isOwnedCondition: (condition: any) => boolean,
  newCondition?: FilterSpecification,
): FilterSpecification | null {
  const hasCurrentFilter = currentFilter !== null && currentFilter !== undefined;
  const conditions: any[] = !hasCurrentFilter
    ? []
    : Array.isArray(currentFilter) && currentFilter[0] === 'all'
      ? currentFilter.slice(1).filter((condition) => !isOwnedCondition(condition))
      : isOwnedCondition(currentFilter)
        ? []
        : [currentFilter];

  if (newCondition) {
    conditions.push(newCondition);
  }

  return conditions.length > 1
    ? (['all', ...conditions] as FilterSpecification)
    : ((conditions[0] as FilterSpecification | undefined) ?? null);
}

/**
 * Recognizes the legacy category condition `['in', 'subCategory', 'park_rail']` that the
 * style ships with. It is a legacy-syntax filter and must not be mixed with expressions.
 */
export function isLegacyStyleCategoryCondition(condition: any): boolean {
  return (
    Array.isArray(condition) &&
    condition.length === 3 &&
    condition[0] === 'in' &&
    condition[1] === 'subCategory' &&
    condition[2] === LEGACY_STYLE_DEFAULT_CATEGORY
  );
}
