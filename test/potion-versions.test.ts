import { describe, expect, test } from 'bun:test';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { createHash } from 'crypto';
import { tmpdir } from 'os';
import { join } from 'path';

import { loadPotionVersion } from '../scripts/lib/data/potions';

describe('potion version isolation', () => {
  test('new textures and potions do not change older catalogs', () => {
    const root = mkdtempSync(join(tmpdir(), 'potion-versions-'));
    const options = {
      versionDir: join(root, 'versions'),
      textureDir: join(root, 'textures'),
    };
    try {
      mkdirSync(options.versionDir);
      for (const version of ['26.2', '26.3']) {
        mkdirSync(join(options.textureDir, version, 'potions'), {
          recursive: true,
        });
        writeFileSync(
          join(options.textureDir, version, 'potions/healing.png'),
          version,
        );
      }
      const oldItem = {
        id: 'minecraft:potion',
        potion: 'minecraft:healing',
        readable: 'Healing',
        texture: '26.2/potions/healing.png',
      };
      const write = (version: string, items: (typeof oldItem)[]) =>
        writeFileSync(
          join(options.versionDir, `${version}.json`),
          JSON.stringify({ version, items }),
        );
      write('26.2', [oldItem]);
      const original = loadPotionVersion('26.2', options);
      write('26.3', [oldItem, { ...oldItem, potion: 'example:new_potion' }]);
      expect(loadPotionVersion('26.3', options).items).toEqual([
        oldItem,
        { ...oldItem, potion: 'example:new_potion' },
      ]);
      write('26.3', [{ ...oldItem, texture: '26.3/potions/healing.png' }]);
      expect(loadPotionVersion('26.3', options).items[0].texture).toBe(
        '26.3/potions/healing.png',
      );
      expect(loadPotionVersion('26.2', options)).toEqual(original);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('rejects unversioned, missing, future, and mismatched sources', () => {
    const root = mkdtempSync(join(tmpdir(), 'potion-invalid-'));
    const options = { versionDir: root, textureDir: join(root, 'textures') };
    try {
      for (const folder of ['potions', '26.3/potions']) {
        mkdirSync(join(options.textureDir, folder), { recursive: true });
        writeFileSync(
          join(options.textureDir, folder, 'healing.png'),
          'fixture',
        );
      }
      const write = (version: string, texture: string) =>
        writeFileSync(
          join(root, '26.2.json'),
          JSON.stringify({
            version,
            items: [{ id: 'minecraft:potion', readable: 'Healing', texture }],
          }),
        );
      write('26.2', 'potions/healing.png');
      expect(() => loadPotionVersion('26.2', options)).toThrow(
        /version folder/,
      );
      write('26.2', '26.2/potions/missing.png');
      expect(() => loadPotionVersion('26.2', options)).toThrow(
        /Missing texture/,
      );
      write('26.2', '26.3/potions/healing.png');
      expect(() => loadPotionVersion('26.2', options)).toThrow(
        /future texture/,
      );
      write('26.3', '26.3/potions/healing.png');
      expect(() => loadPotionVersion('26.2', options)).toThrow(
        /Version mismatch/,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

// Pin each released catalog and its image contents. Add a baseline for new
// catalog versions; changing a later version must not change an older digest.
test.each([
  ['1.12', '3127dd79dedc33093d469c273d1574295306fa6dbaccbbb989fa5776a53a588f'],
  ['1.13', 'a2acdd73d385c518c68def956d3389a0267052315c51f5dad965ae42df4d8f71'],
  ['1.14', 'c71a82b31a35e7bbe8564d9bc6d2231df36549cf14530eadc4a01356e4381f44'],
  [
    '1.19.4',
    'fbbead20413429fc94c24280f6e42cba488584044a15b56744bd23d25d0f29c5',
  ],
  ['1.20', '0617ed09dd7c1f20a2f1e6fb007866f810e14122d116b55c9fe1c9bcdaabc81f'],
  ['1.21', '659363e5df0faab12b600e368fd0f87c212d89695cbfeabf9f8c8635aa8b0c71'],
  ['26.2', '5c9ba8774ef2732a0f2988b77a3ad6c48c16637e984caeb5c405822c3cb963b5'],
  ['26.3', '8dbc67bb303bfcfdf9da0028d56e07bd3c5760a6661a8575b167c30e9d5537cf'],
  ['26.4', '39e6cce61f3fcfb36a6012c3577a7e27dfc04ec88899940508b7bcab8e0f0d81'],
])(
  '%s potion metadata and image contents remain unchanged',
  (version, digest) => {
    const catalog = loadPotionVersion(version);
    const hash = createHash('sha256').update(JSON.stringify(catalog));
    for (const item of catalog.items) {
      hash.update(
        new Uint8Array(readFileSync(join('data/textures', item.texture))),
      );
    }
    expect(hash.digest('hex')).toBe(digest);
  },
);

test('historical catalogs track artwork, colors, and potion availability', () => {
  const potion = (version: string, id: string) =>
    loadPotionVersion(version).items.find(
      (item) =>
        item.id === 'minecraft:potion' && item.potion === `minecraft:${id}`,
    );
  expect(potion('1.12', 'slow_falling')).toBeUndefined();
  expect(potion('1.13', 'slow_falling')).toBeDefined();
  expect(potion('1.20', 'wind_charged')).toBeUndefined();
  expect(potion('1.21', 'wind_charged')).toBeDefined();
  expect(potion('1.12', 'healing')?.texture).toBe(
    '1.12/potions/potion_healing.png',
  );
  expect(potion('1.14', 'healing')?.texture).toBe(
    '1.14/potions/potion_healing.png',
  );
  expect(potion('1.19.4', 'night_vision')?.texture).toBe(
    '1.19.4/potions/potion_night_vision.png',
  );
  expect(potion('1.20', 'slow_falling')?.texture).toBe(
    '1.20/potions/potion_slow_falling.png',
  );
  expect(potion('26.2', 'healing')?.texture).toBe(
    potion('1.19.4', 'healing')?.texture,
  );
  expect(potion('1.14', 'strength')?.tooltip).toEqual(['Strength (3:00)']);
  expect(potion('1.19.4', 'strength')?.tooltip).toEqual(['Strength (03:00)']);
});

test('rejects duplicate identities for either edition', () => {
  const root = mkdtempSync(join(tmpdir(), 'potion-identities-'));
  try {
    mkdirSync(join(root, '26.2'));
    writeFileSync(join(root, '26.2/healing.png'), 'fixture');
    const first = {
      id: 'minecraft:potion',
      readable: 'Healing',
      texture: '26.2/healing.png',
      potion: 'minecraft:healing',
      bedrockPotion: 'minecraft:healing',
    };
    const options = { versionDir: root, textureDir: root };
    for (const field of ['potion', 'bedrockPotion'] as const) {
      const second = {
        ...first,
        potion: 'example:other',
        bedrockPotion: 'example:other',
        [field]: first[field],
      };
      writeFileSync(
        join(root, '26.2.json'),
        JSON.stringify({ version: '26.2', items: [first, second] }),
      );
      expect(() => loadPotionVersion('26.2', options)).toThrow(
        `Duplicate ${field} identity`,
      );
    }
    writeFileSync(
      join(root, '26.2.json'),
      JSON.stringify({
        version: '26.2',
        items: [{ ...first, potion: undefined, bedrockPotion: undefined }],
      }),
    );
    expect(() => loadPotionVersion('26.2', options)).toThrow(/potion identity/);
    expect(() => loadPotionVersion('latest', options)).toThrow(
      /Invalid potion version/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('potion overlays share add, update, remove, and order behavior without losing metadata', () => {
  const root = mkdtempSync(join(tmpdir(), 'potion-overlays-'));
  try {
    for (const version of ['1.0', '1.1']) {
      mkdirSync(join(root, version));
      writeFileSync(join(root, version, 'potion.png'), version);
    }
    const healing = {
      id: 'minecraft:potion',
      potion: 'minecraft:healing',
      bedrockPotion: 'minecraft:healing',
      readable: 'Healing',
      texture: '1.0/potion.png',
      tooltip: ['Instant Health'],
    };
    const speed = {
      ...healing,
      potion: 'minecraft:swiftness',
      bedrockPotion: 'minecraft:swiftness',
    };
    const wither = {
      ...healing,
      potion: undefined,
      bedrockPotion: 'minecraft:wither',
    };
    const strength = {
      ...healing,
      potion: 'minecraft:strength',
      bedrockPotion: 'minecraft:strength',
    };
    const write = (version: string, data: object) =>
      writeFileSync(
        join(root, `${version}.json`),
        JSON.stringify({ version, ...data }),
      );
    write('1.0', { items: [healing, speed, wither] });
    const key = (potion: string) => `minecraft:potion|minecraft:${potion}`;
    const changes = {
      readable: 'Updated Healing',
      texture: '1.1/potion.png',
      tooltip: ['Updated effect'],
    };
    write('1.1', {
      extends: '1.0',
      add: [strength],
      update: { [key('healing')]: changes },
      remove: [key('wither')],
      order: [key('strength'), key('healing')],
    });
    const options = { versionDir: root, textureDir: root };
    expect(loadPotionVersion('1.1', options).items).toEqual([
      strength,
      { ...healing, ...changes },
      speed,
    ]);
    expect(loadPotionVersion('1.0', options).items[0]).toEqual(healing);
    write('1.1', {
      extends: '1.0',
      update: { [key('healing')]: { potion: 'minecraft:swiftness' } },
    });
    expect(() => loadPotionVersion('1.1', options)).toThrow(/duplicate id/);
    write('1.1', { extends: '1.0', add: [healing] });
    expect(() => loadPotionVersion('1.1', options)).toThrow(/inherited id/);
    write('1.1', { extends: '1.0' });
    write('1.0', { items: [{ ...healing, texture: '1.1/potion.png' }] });
    expect(() => loadPotionVersion('1.1', options)).toThrow(/future texture/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
