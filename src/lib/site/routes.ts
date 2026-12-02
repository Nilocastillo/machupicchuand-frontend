/** URL builders with no dependencies, so browser scripts can import them without pulling in server code. */
export function tourPath(slug: string): string {
  return `/tours/${encodeURIComponent(slug)}/`;
}

export function hotelDestinationPath(slug: string): string {
  return `/hotels/${encodeURIComponent(slug)}/`;
}
