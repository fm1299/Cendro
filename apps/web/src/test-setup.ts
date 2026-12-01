import * as matchers from '@testing-library/jest-dom/matchers';
import { cleanup } from '@testing-library/react';
import { afterEach, expect } from 'vitest';

// Registered here rather than by `@testing-library/jest-dom/vitest`, which would extend its own copy of `expect`.
expect.extend(matchers);

afterEach(() => {
  cleanup();
});
