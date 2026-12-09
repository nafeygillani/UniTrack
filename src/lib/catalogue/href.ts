/** URL of a programme's detail page. Shared by the app and background jobs (no server-only imports). */
export function programmeHref(isoCode: string, universitySlug: string, programmeSlug: string): string {
  return `/explore/${isoCode.toLowerCase()}/${universitySlug}/${programmeSlug}`;
}
