// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { QUIZ_QUESTION_COUNT } from '../pages/Onboarding';

// The README states how long the onboarding quiz is; this keeps it in step with the
// questions the client actually asks. The server test checks the trait extraction side.
const readme = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../README.md'), 'utf8');

describe('README claims match the client', () => {
  it('states the number of quiz questions the onboarding page asks', () => {
    expect(readme).toContain(`take the ${QUIZ_QUESTION_COUNT}-question cognitive quiz`);
  });
});
