import { isLegacyStyleCategoryCondition, replaceFilterCondition } from './filter-condition-util';

// Loosely typed to avoid excessive type instantiation depth of FilterSpecification in matchers.
const replace: (...args: any[]) => any = replaceFilterCondition;

describe('filter-condition-util', () => {
  const owned: any = ['==', ['get', 'owned'], 1];
  const other: any = ['>', ['get', 'floor'], 2];
  const isOwned = (condition: any) => JSON.stringify(condition) === JSON.stringify(owned);
  const replacement: any = ['==', ['get', 'owned'], 2];

  describe('replaceFilterCondition', () => {
    it('should return the new condition for an absent filter', () => {
      expect(replace(undefined, isOwned, replacement)).toEqual(replacement);
      expect(replace(null, isOwned, replacement)).toEqual(replacement);
    });

    it('should return null for an absent filter without new condition', () => {
      expect(replace(undefined, isOwned)).toBeNull();
    });

    it('should replace a standalone owned condition', () => {
      expect(replace(owned, isOwned, replacement)).toEqual(replacement);
    });

    it('should replace an owned condition inside a top-level all', () => {
      expect(replace(['all', owned, other], isOwned, replacement)).toEqual([
        'all',
        other,
        replacement,
      ]);
    });

    it('should append the new condition to a foreign filter', () => {
      expect(replace(other, isOwned, replacement)).toEqual(['all', other, replacement]);
    });

    it('should keep any and negation groups opaque', () => {
      const anyGroup: any = ['any', owned, other];
      const notGroup: any = ['!', owned];
      expect(replace(['all', anyGroup, notGroup, owned], isOwned, replacement)).toEqual([
        'all',
        anyGroup,
        notGroup,
        replacement,
      ]);
      expect(replace(anyGroup, isOwned, replacement)).toEqual(['all', anyGroup, replacement]);
    });

    it('should remove the owned condition without new condition', () => {
      expect(replace(owned, isOwned)).toBeNull();
      expect(replace(['all', owned, other], isOwned)).toEqual(other);
      expect(replace(['all', owned, other, other], isOwned)).toEqual(['all', other, other]);
    });
  });

  describe('isLegacyStyleCategoryCondition', () => {
    it('should recognize only the legacy park_rail style category', () => {
      expect(isLegacyStyleCategoryCondition(['in', 'subCategory', 'park_rail'])).toBeTrue();
      expect(isLegacyStyleCategoryCondition(['in', 'subCategory', 'atm'])).toBeFalse();
      expect(isLegacyStyleCategoryCondition(['in', 'other', 'park_rail'])).toBeFalse();
      expect(isLegacyStyleCategoryCondition(undefined)).toBeFalse();
    });
  });
});
