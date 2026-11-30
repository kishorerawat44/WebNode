import { describe, expect, it } from 'vitest';
import { baseName, projectNameFromPath, PROJECT_FILE_SUFFIX, suggestedFileName } from './paths';

describe('baseName', () => {
  it.each([
    ['/home/ana/site.nodeweb.json', 'site.nodeweb.json'],
    ['C:\\Users\\Ana\\site.nodeweb.json', 'site.nodeweb.json'],
    ['\\\\server\\share\\site.json', 'site.json'],
    ['C:/mixed\\separators/site.json', 'site.json'],
    ['/trailing/slash/', 'slash'],
    ['plain.json', 'plain.json'],
  ])('%s → %s', (path, expected) => {
    expect(baseName(path)).toBe(expected);
  });
});

describe('projectNameFromPath', () => {
  it('strips the project suffix (case-insensitive) or a plain .json', () => {
    expect(projectNameFromPath('/a/My Site.nodeweb.json')).toBe('My Site');
    expect(projectNameFromPath('C:\\a\\My Site.NODEWEB.JSON')).toBe('My Site');
    expect(projectNameFromPath('/a/legacy.json')).toBe('legacy');
    expect(projectNameFromPath('/a/Ünïcödé 項目.nodeweb.json')).toBe('Ünïcödé 項目');
  });

  it('never returns an empty name', () => {
    expect(projectNameFromPath('/a/.nodeweb.json')).toBe('.nodeweb.json');
    expect(projectNameFromPath('/a/.json')).toBe('.json');
  });
});

describe('suggestedFileName', () => {
  it('appends the project suffix', () => {
    expect(PROJECT_FILE_SUFFIX).toBe('.nodeweb.json');
    expect(suggestedFileName('My Site')).toBe('My Site.nodeweb.json');
  });

  it('replaces characters that are illegal in Windows file names', () => {
    expect(suggestedFileName('a<b>c:d"e/f\\g|h?i*j')).toBe('a-b-c-d-e-f-g-h-i-j.nodeweb.json');
    expect(suggestedFileName('tab\there')).toBe('tab here.nodeweb.json');
  });

  it('avoids reserved device names and trailing dots/spaces', () => {
    expect(suggestedFileName('CON')).toBe('_CON.nodeweb.json');
    expect(suggestedFileName('lpt1')).toBe('_lpt1.nodeweb.json');
    expect(suggestedFileName('Site. . ')).toBe('Site.nodeweb.json');
  });

  it('falls back to a default for empty names and keeps Unicode', () => {
    expect(suggestedFileName('   ')).toBe('Untitled Project.nodeweb.json');
    expect(suggestedFileName('???')).toBe('Untitled Project.nodeweb.json');
    expect(suggestedFileName('Café 東京')).toBe('Café 東京.nodeweb.json');
  });

  it('limits very long names', () => {
    const name = suggestedFileName('x'.repeat(300));
    expect(name).toBe(`${'x'.repeat(80)}.nodeweb.json`);
  });
});
