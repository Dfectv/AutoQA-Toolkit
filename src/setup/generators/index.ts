import { createGeneratorRegistry } from '../registry.ts';
import { vitestGenerator } from './vitest.ts';
import { pytestGenerator } from './pytest.ts';

/**
 * Registry containing all built-in infrastructure generators.
 *
 * Additional testing frameworks can be registered here without
 * changing the setup planner or execution engine.
 */
export const builtInGeneratorRegistry = createGeneratorRegistry([
  vitestGenerator,
  pytestGenerator,
]);