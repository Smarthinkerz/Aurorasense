import { describe, expect, it } from 'vitest';
import { parseCsv } from '../services/parser.js';
import { ENVIRONMENTS, defaultTraits, generateMapping } from '../services/synesthesia.js';

// Text the server writes that customers read in the Studio: environment descriptions
// (tooltips and screen reader descriptions) and the built in narrative.
const DASHES = /[‒–—―]/;
const BRITISH = /\b(colour|centre|visualis|personalis|organis|behaviour|analys(e|ing))/i;

describe('server copy customers read', () => {
  it('environment labels and descriptions use no dash characters or British spelling', () => {
    for (const env of ENVIRONMENTS) {
      expect(env.label, env.id).not.toMatch(DASHES);
      expect(env.description, env.id).not.toMatch(DASHES);
      expect(env.description, env.id).not.toMatch(BRITISH);
    }
  });

  it('the built in narrative uses American English, no dash characters, and words for ranges', () => {
    const parsed = parseCsv('city,sales,region\nMuscat,120,North\nSalalah,95,South\nSohar,80,North\n', 1000);
    for (const env of ENVIRONMENTS) {
      const mapping = generateMapping({
        environment: env.id,
        columns: parsed.columns,
        rows: parsed.rows,
        traits: defaultTraits(),
        datasetId: 'd-copy',
        userId: 'u-copy',
      });
      expect(mapping.narrative, env.id).not.toMatch(DASHES);
      expect(mapping.narrative, env.id).not.toMatch(BRITISH);
    }
    const mapping = generateMapping({
      environment: 'datascape',
      columns: parsed.columns,
      rows: parsed.rows,
      traits: defaultTraits(),
      datasetId: 'd-copy',
      userId: 'u-copy',
    });
    expect(mapping.narrative).toContain('"sales" ranges from 80.00 to 120 (mean 98.33).');
  });
});
