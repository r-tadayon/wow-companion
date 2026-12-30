import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';

export const APP_VERSION = '0.1.0';
export const GITHUB_REPO = 'r-tadayon/wow-companion';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;

const UPDATE_CACHE_KEY = 'wow_companion_update_check_v1';
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

export type UpdateInfo = {
  latestVersion: string;
  releaseUrl: string;
  apkUrl?: string;
};

/**
 * Checks EAS Update for a silent Over-The-Air JS/UI update matching the current
 * native runtimeVersion. Downloads it in the background if available.
 * Returns true when an OTA update is downloaded and ready to reload.
 */
export async function checkAndFetchOtaUpdate(): Promise<boolean> {
  if (__DEV__ || !Updates.isEnabled) return false;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const fetched = await Updates.fetchUpdateAsync();
    return Boolean(fetched.isNew);
  } catch {
    return false;
  }
}

export async function applyOtaUpdate(): Promise<void> {
  try {
    await Updates.reloadAsync();
  } catch {}
}

function parseSemver(v: string): [number, number, number] {
  const clean = v.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const a = parseSemver(candidate);
  const b = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

/**
 * Checks GitHub Releases for a newer native APK version (used when native code,
 * permissions, or appVersion changes require downloading a new .apk).
 */
export async function checkForAppUpdate(): Promise<UpdateInfo | null> {
  try {
    const cachedRaw = await AsyncStorage.getItem(UPDATE_CACHE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw) as {
        checkedAt: number;
        info: UpdateInfo | null;
      };
      if (Date.now() - cached.checkedAt < CHECK_INTERVAL_MS) {
        return cached.info && isNewerVersion(cached.info.latestVersion, APP_VERSION)
          ? cached.info
          : null;
      }
    }

    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'WowForeverCompanion',
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tag = String(data?.tag_name || '').trim();
    if (!tag) return null;

    const assets: any[] = Array.isArray(data?.assets) ? data.assets : [];
    const apkAsset = assets.find((a) =>
      String(a?.name || '').toLowerCase().endsWith('.apk')
    );

    const info: UpdateInfo | null = isNewerVersion(tag, APP_VERSION)
      ? {
          latestVersion: tag.replace(/^v/i, ''),
          releaseUrl: String(data?.html_url || GITHUB_RELEASES_URL),
          apkUrl: apkAsset?.browser_download_url
            ? String(apkAsset.browser_download_url)
            : undefined,
        }
      : null;

    await AsyncStorage.setItem(
      UPDATE_CACHE_KEY,
      JSON.stringify({ checkedAt: Date.now(), info })
    );
    return info;
  } catch {
    return null;
  }
}
