/**
 * Municipality options for the selected department.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { Department, Municipality } from '../../authentication/domain/registration';
import type { SelectOption } from '../../authentication/presentation/components/select-options-sheet';

// The repository returns the same immutable arrays for the lifetime of its snapshot.
// Re-entering admission must not repeat label construction or 1,120-row sorting.
const prepared = new WeakMap<
  readonly Municipality[],
  {
    readonly departments: readonly Department[];
    readonly options: readonly SelectOption<string>[];
  }
>();
const collator = new Intl.Collator('es-CO');

export function municipalityOptionsFor(
  departments: readonly Department[],
  municipalities: readonly Municipality[],
): readonly SelectOption<string>[] {
  const cached = prepared.get(municipalities);
  if (cached?.departments === departments) return cached.options;
  const names = new Map(departments.map((department) => [department.code, department.name]));
  const options = municipalities
    .map((municipality) => {
      const label = `${municipality.name} · ${names.get(municipality.departmentCode) ?? municipality.departmentCode} (${municipality.code})`;
      return { value: label, label };
    })
    .sort((a, b) => collator.compare(a.label, b.label));
  prepared.set(municipalities, { departments, options });
  return options;
}
