import { FilterSpecification } from 'maplibre-gl';

/**
 * Replaces the condition owned by the SDK in a layer filter and keeps all other conditions.
 *
 * Owned conditions are recognized at the root or directly inside a top-level `all`.
 * Other expressions (including nested `any` and negation groups) are opaque and preserved.
 * The new condition is appended to the remaining ones. Without a new condition, the owned
 * condition is removed.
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
