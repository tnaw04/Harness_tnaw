export const HARNESS_LINUX_BRAND = {
  displayName: "Harness_tnaw",
  appId: "com.tnaw04.harness",
  executableName: "harness-tnaw",
  iconAsset: "assets/harness/pixel-mascot.png",
  scheme: "harness-tnaw",
} as const;

export function getHarnessLinuxScheme(isDevelopment: boolean): string {
  return isDevelopment ? `${HARNESS_LINUX_BRAND.scheme}-dev` : HARNESS_LINUX_BRAND.scheme;
}

export function toDesktopAppUrl(
  url: string,
  isDevelopment: boolean,
  internalScheme: string,
): string {
  const prefix = `${getHarnessLinuxScheme(isDevelopment)}:`;
  return url.toLowerCase().startsWith(prefix)
    ? `${internalScheme}:${url.slice(prefix.length)}`
    : url;
}
