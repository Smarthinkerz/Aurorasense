import { describe, expect, it } from 'vitest';
import { detectFormat } from '../lib/detectFormat';

describe('detectFormat', () => {
  it('recognizes JSON arrays and objects that parse', () => {
    expect(detectFormat('[{"a":1},{"a":2}]')).toBe('json');
    expect(detectFormat('  {"rows": []}\n')).toBe('json');
  });

  it('does not call broken JSON JSON', () => {
    expect(detectFormat('[not json')).toBe('text');
  });

  it('recognizes comma separated rows with a steady column count', () => {
    expect(detectFormat('month,revenue\nJan,120\nFeb,95')).toBe('csv');
    expect(detectFormat('a,b\r\n1,2\r\n\r\n3,4\r\n')).toBe('csv');
  });

  it('recognizes tab, semicolon and pipe separated rows', () => {
    expect(detectFormat('month\trevenue\nJan\t120\nFeb\t95')).toBe('csv');
    expect(detectFormat('month;revenue\nJan;120\nFeb;95')).toBe('csv');
    expect(detectFormat('month|revenue\nJan|120\nFeb|95')).toBe('csv');
  });

  it('skips an Excel style sep= first line', () => {
    expect(detectFormat('sep=;\ncity;temp;wind\nMuscat;31,5;12\nOslo;-2,25;30')).toBe('csv');
    expect(detectFormat('"sep=|"\r\na|b|c\r\n1|2|3')).toBe('csv');
    // Only the first line is a hint; a later sep= line is data.
    expect(detectFormat('a;b;c\n1;2;3\nsep=;')).toBe('text');
  });

  it('treats prose, single lines, ragged rows and empty input as text', () => {
    expect(detectFormat('Sales rose in March, then fell.')).toBe('text');
    expect(detectFormat('a,b,c')).toBe('text');
    expect(detectFormat('a,b\n1,2,3\n4')).toBe('text');
    expect(detectFormat('   ')).toBe('text');
  });
});
