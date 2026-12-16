import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('mobile build identity', () => {
  it('stops before changing the build number when iOS publishing identity is missing', () => {
    const script = resolve('mobile/scripts/build.js');
    const version = resolve('mobile/versions/version.json');
    const before = readFileSync(version, 'utf8');
    const result = spawnSync(process.execPath, [script, '--profile', 'development', '--platform', 'ios', '--local'], {
      env: { ...process.env, EXPO_APPLE_TEAM_ID: '', EXPO_APPLE_ID: '' },
      encoding: 'utf8',
      timeout: 5000,
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Set EXPO_APPLE_TEAM_ID and EXPO_APPLE_ID');
    expect(readFileSync(version, 'utf8')).toBe(before);
  });
});
